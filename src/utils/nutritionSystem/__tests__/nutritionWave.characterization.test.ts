import {
  areTier1RequiredFieldsComplete,
  areTier2RequiredFieldsComplete,
  evaluateNutritionCapabilities,
  type DailyTrackedNutritionTotals,
} from "../capabilities";
import { analyzeMicronutrients } from "../micronutrientAnalysis/analyzerPipeline";
import {
  buildTargetShiftReason,
  computeMicronutrients,
  computeMicronutrientsForLoad,
  type MicronutrientLoadOptions,
  type SportMicronutrientProfile,
} from "../micronutrientsModel";
import {
  MAX_PARSER_CACHE_SIZE,
  classifySportTypeSemantic,
  clearSemanticParserCache,
  detectPrecedenceConflicts,
  formatLocalIsoDate,
  getSemanticParserCacheStats,
  normalizeNutritionText,
  parseNutritionText,
} from "../semanticParser";
import {
  applyEventDrivenProfileSync,
  deriveProfileActivityFromSchedule,
  deriveStandardActivityFromTier2,
  deriveTier2FromStandardActivity,
  filterChangedCalibrationPatch,
  filterChangedExecutionLogPatch,
  filterChangedProfilePatch,
  filterChangedSchedulePatch,
  normalizePhysiologicalStatusForSex,
} from "../tierSync";
import {
  computeIntegratedNutritionPlan,
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
} from "../index";
import type {
  CorePhysiologyProfile,
  DayOfWeek,
  DayScheduleEntry,
  NutritionSystemState,
  Tier2ExerciseIntensity,
} from "@/src/types/nutritionSystem";

const makeProfile = (
  overrides: Partial<CorePhysiologyProfile> = {},
): CorePhysiologyProfile => ({
  ...createDefaultNutritionSystemState({}, "2026-12-01").profile,
  sex: "male",
  age: 29,
  heightCm: 178,
  weightKg: 76,
  goal: "cut",
  goalPace: "moderate",
  physiologicalStatus: "standard",
  standardActivityLevel: "moderate",
  dailyWorkLevel: "desk",
  doesExercise: true,
  exerciseType: "resistance",
  exerciseIntensity: "moderate",
  currentEatingHabit: "healthy_balanced",
  healthStatusConfirmed: true,
  ...overrides,
});

const makeState = (
  profileOverrides: Partial<CorePhysiologyProfile> = {},
  tier: NutritionSystemState["systemTier"] = "advanced",
): NutritionSystemState => {
  const base = createDefaultNutritionSystemState({}, "2026-12-01", tier);
  return {
    ...base,
    systemTier: tier,
    profile: makeProfile(profileOverrides),
  };
};

type LoadCase = [
  string,
  CorePhysiologyProfile,
  number,
  boolean | MicronutrientLoadOptions,
];

function caseAdultMale(): LoadCase {
  return ["adult_male_baseline", makeProfile({ doesExercise: false }), 0, false];
}

function caseVeganEndurance(): LoadCase {
  return [
    "adult_female_vegan_endurance_very_heavy_menstrual",
    makeProfile({
      sex: "female",
      age: 26,
      weightKg: 58,
      foodSources: {
        dietaryPattern: "vegan",
        proteinSources: ["legumes", "tofu"],
        fatSources: [],
        fiberSources: [],
        notes: "",
      },
    }),
    80,
    {
      sportProfile: "endurance",
      sportLabel: "Marathon Prep",
      workoutIntensity: "very_heavy",
      workIntensity: "heavy_physical",
      hasTrainingDay: true,
      menstrualPhaseActive: true,
      dailySweatMinutes: 80,
    },
  ];
}

function caseTeenPregnant(): LoadCase {
  return [
    "teen_pregnant_resistance_heavy",
    makeProfile({
      sex: "female",
      age: 17,
      weightKg: 60,
      physiologicalStatus: "pregnant",
    }),
    50,
    {
      sportProfile: "resistance",
      workoutIntensity: "heavy",
      workIntensity: "moderate_active",
      hasTrainingDay: true,
    },
  ];
}

function caseLactating(): LoadCase {
  return [
    "adult_lactating_explosive_moderate",
    makeProfile({
      sex: "female",
      age: 32,
      weightKg: 64,
      physiologicalStatus: "lactating",
      sunExposure: "minimal",
    }),
    35,
    {
      sportProfile: "explosive",
      workoutIntensity: "moderate",
      workIntensity: "light_movement",
      hasTrainingDay: true,
    },
  ];
}

function caseOlderFemale(): LoadCase {
  return [
    "older_female_72_mobility_rest",
    makeProfile({
      sex: "female",
      age: 72,
      weightKg: 62,
    }),
    15,
    {
      sportProfile: "mobility",
      workoutIntensity: "light",
      workIntensity: "standing",
      hasTrainingDay: true,
    },
  ];
}

function caseMixedSport(): LoadCase {
  return [
    "mixed_sport_vegan_override_boolean",
    makeProfile({
      sex: "male",
      age: 55,
      weightKg: 82,
      exerciseType: "mixed",
      exerciseIntensity: "heavy",
    }),
    60,
    true,
  ];
}

function caseRestHeavyWork(): LoadCase {
  return [
    "explicit_rest_day_heavy_work",
    makeProfile({
      sex: "male",
      age: 40,
      weightKg: 80,
      dailyWorkLevel: "heavy_physical",
    }),
    0,
    {
      isRestDay: true,
      hasTrainingDay: false,
      workIntensity: "heavy_physical",
    },
  ];
}

function buildLoadCases(): readonly LoadCase[] {
  return [
    caseAdultMale(),
    caseVeganEndurance(),
    caseTeenPregnant(),
    caseLactating(),
    caseOlderFemale(),
    caseMixedSport(),
    caseRestHeavyWork(),
  ];
}

function makeAnalyzerState(): NutritionSystemState {
  const state = makeState({
    sex: "female",
    age: 27,
    weightKg: 60,
    sunExposure: "minimal",
    foodSources: {
      dietaryPattern: "vegan",
      proteinSources: ["legumes"],
      fatSources: [],
      fiberSources: [],
      notes: "",
    },
  });
  state.weeklySchedule.thursday = createDefaultDayScheduleEntry("thursday", {
    hasTraining: true,
    exertionTier: "high",
    sportType: "running",
    trainingDurationMinutes: 65,
    executionLog: {
      ...createDefaultDayScheduleEntry("thursday").executionLog,
      menstrualCyclePhase: "menstrual",
    },
  });
  return state;
}

function analyzerDayFull(): DailyTrackedNutritionTotals {
  return {
    date: "2026-12-10",
    mealsCount: 3,
    foodMealsCount: 3,
    calories: 1850,
    proteinGrams: 110,
    carbsGrams: 220,
    fatGrams: 55,
    waterMl: 2200,
    caffeineMg: 220,
    hasMicronutrientData: true,
    hasFoodMicronutrientData: true,
    foodsWithMicroDataCount: 5,
    hasRetinolAssayData: true,
    preformedRetinolMcg: 1200,
    micronutrientTotals: {
      iron: 12,
      vitamin_c: 90,
      calcium: 650,
      zinc: 26,
      copper: 400,
      vitamin_d: 5,
      vitamin_b12: 1.0,
      folate: 500,
      vitamin_a: 1500,
      iodine: 0,
      sodium: 2100,
      potassium: 2400,
      magnesium: 280,
    },
    foodMicronutrientTotals: {
      iron: 8,
      vitamin_c: 90,
      calcium: 450,
      zinc: 10,
      copper: 400,
      vitamin_d: 5,
      vitamin_b12: 1.0,
      folate: 100,
      vitamin_a: 1500,
      iodine: 0,
      sodium: 2100,
      potassium: 2400,
      magnesium: 280,
    },
    supplementMicronutrientTotals: {
      iron: 4,
      calcium: 200,
      zinc: 16,
      folate: 400,
    },
    supplementedNutrientIds: ["iron", "calcium", "zinc", "folate"],
    coLoggedNutrientPairs: {
      iron_vitamin_c: true,
      iron_calcium: true,
      zinc_copper: true,
      vitamin_d_calcium: true,
      vitamin_b12_folate: true,
    },
  };
}

function analyzerDayPartial(): DailyTrackedNutritionTotals {
  return {
    date: "2026-12-09",
    mealsCount: 2,
    foodMealsCount: 2,
    calories: 600,
    proteinGrams: 30,
    carbsGrams: 70,
    fatGrams: 20,
    waterMl: 1200,
    hasMicronutrientData: true,
    hasFoodMicronutrientData: true,
    foodsWithMicroDataCount: 3,
    hasRetinolAssayData: true,
    preformedRetinolMcg: 800,
    micronutrientTotals: {
      iron: 10,
      vitamin_c: 60,
      calcium: 520,
      zinc: 24,
      copper: 350,
      vitamin_d: 4,
      vitamin_b12: 0.8,
      folate: 450,
      vitamin_a: 1100,
      iodine: 0,
    },
    foodMicronutrientTotals: {
      iron: 10,
      vitamin_c: 60,
      calcium: 520,
      zinc: 24,
      copper: 350,
      vitamin_d: 4,
      vitamin_b12: 0.8,
      folate: 450,
      vitamin_a: 1100,
      iodine: 0,
    },
  };
}

function analyzerDaySupplementOnly(): DailyTrackedNutritionTotals {
  return {
    date: "2026-12-08",
    mealsCount: 0,
    foodMealsCount: 0,
    supplementEntriesCount: 1,
    hasSupplementData: true,
    supplementedNutrientIds: ["vitamin_d"],
    supplementMicronutrientTotals: { vitamin_d: 25 },
    calories: 0,
    proteinGrams: 0,
    carbsGrams: 0,
    fatGrams: 0,
    waterMl: 500,
    hasMicronutrientData: true,
    hasFoodMicronutrientData: false,
    micronutrientTotals: { vitamin_d: 25 },
  };
}

function analyzerDayEmptyMicros(): DailyTrackedNutritionTotals {
  return {
    date: "2026-12-07",
    mealsCount: 0,
    foodMealsCount: 0,
    calories: 0,
    proteinGrams: 0,
    carbsGrams: 0,
    fatGrams: 0,
    waterMl: 1500,
    hasMicronutrientData: false,
    micronutrientTotals: {},
  };
}

function analyzerDayNoMicros(): DailyTrackedNutritionTotals {
  return {
    date: "2026-12-06",
    mealsCount: 2,
    foodMealsCount: 2,
    calories: 1400,
    proteinGrams: 80,
    carbsGrams: 160,
    fatGrams: 45,
    waterMl: 1800,
    hasMicronutrientData: false,
    hasFoodMicronutrientData: false,
    micronutrientTotals: {},
  };
}

function makeAnalyzerDailyLogs(): DailyTrackedNutritionTotals[] {
  return [
    analyzerDayFull(),
    analyzerDayPartial(),
    analyzerDaySupplementOnly(),
    analyzerDayEmptyMicros(),
    analyzerDayNoMicros(),
  ];
}

function collectParsedSamples() {
  const samples = [
    {
      text: "T2D, HTN, GERD, vit D low, ramadan 16:8",
      opts: { field: "healthConditions" as const },
    },
    {
      text: "no diabetes, not allergic to peanuts, but lactose intolerant",
      opts: { field: "healthConditions" as const },
    },
    {
      text: "not without dairy allergy and لا الغي حساسيه الجلوتين",
      opts: { field: "healthConditions" as const },
    },
    {
      text: "dairy-free, بدون فول سوداني, add milk and add pork bacon",
      opts: {
        field: "adjustmentNotes" as const,
        activeAllergies: ["dairy", "peanut"],
        activeReligiousRules: ["halal"],
        dietaryPattern: "vegan" as const,
      },
    },
    {
      text: "empty stomach coffee late evening, م. ليلي",
      opts: { field: "mealTimingNotes" as const },
    },
    {
      text: "kidney issue without stones",
      opts: { field: "healthConditions" as const },
    },
    {
      text: "diabetese and hypertention with dehydrted feeling",
      opts: { field: "headachesOrSymptoms" as const },
    },
    {
      text: "disabled check",
      opts: { enabled: false, field: "general" as const },
    },
    { text: "   ", opts: { field: "general" as const } },
    {
      text: "٢١:٣٠  حَسَاسِيَّةُ الْجُلُوتِينْ",
      opts: { field: "healthConditions" as const },
    },
  ];

  return samples.map(({ text, opts }) => {
    const res = parseNutritionText(text, opts);
    return {
      ...res,
      conflicts: res.conflicts.map(({ timestamp: _ts, ...rest }) => rest),
    };
  });
}

function collectDirectConflicts() {
  const conflicts = detectPrecedenceConflicts(
    {
      request_add_dairy: true,
      request_add_gluten: true,
      request_add_peanuts: true,
      request_add_nuts: true,
      request_add_shellfish: true,
      request_add_pork: true,
    },
    "add dairy gluten peanuts nuts shellfish pork",
    {
      activeAllergies: ["dairy", "wheat", "peanut", "almond nut", "shrimp"],
      activeReligiousRules: ["halal"],
    },
  );
  return conflicts.map(({ timestamp: _ts, ...rest }) => rest);
}

function collectSports() {
  const inputs = [
    "running",
    "cycling",
    "swiming",
    "حديد",
    "تزيد",
    "يد",
    "كرة يد",
    "plyometrics",
    "stretching",
    "boxing",
    "padel",
    "يوجا",
    "unknownsport",
  ];
  return inputs.map((s) => [
    s,
    classifySportTypeSemantic(s),
    classifySportTypeSemantic(s, false),
  ]);
}

function buildStandardCapabilityState() {
  const stateStd = makeState({}, "standard");
  stateStd.progressionMeta = {
    initialTier: "standard",
    earlySwitchTier: null,
    dismissedNudges: {},
  };
  const planStd = computeIntegratedNutritionPlan(stateStd);
  return { stateStd, planStd };
}

function buildRecommendedCapabilityState(
  targetCalories: number,
  proteinGrams: number,
  carbsGrams: number,
  fatGrams: number,
) {
  const stateRec = makeState(
    {
      bodyFatMethod: "direct",
      directBodyFatPct: 16,
      circumferences: {
        neck: [38, null],
        waist: [82, null],
        hip: [96, null],
        chest: null,
        thigh: null,
      },
      dailyWaterLoggedMl: 2500,
      waterConsistencyDays: 6,
      sunExposure: "high",
    },
    "recommended",
  );
  stateRec.progressionMeta = {
    initialTier: "standard",
    earlySwitchTier: null,
    dismissedNudges: {},
  };
  stateRec.checkIns = [
    {
      id: "ck1",
      date: "2026-12-03",
      morningWeightKg: 76,
      waistCm: 82,
      caloriesLogged: targetCalories,
      adherencePct: 90,
      fastedMorningWeighIn: true,
      hydrationConsistent: true,
      sleepHours: 7.5,
      hasSymptomsOrDisruption: false,
    },
  ];
  void proteinGrams;
  void carbsGrams;
  void fatGrams;
  const planRec = computeIntegratedNutritionPlan(stateRec);
  return { stateRec, planRec };
}

function buildCapabilityDailyLogs(
  planRec: ReturnType<typeof computeIntegratedNutritionPlan>,
): DailyTrackedNutritionTotals[] {
  return ["2026-12-04", "2026-12-05", "2026-12-06"].map((date) => ({
    date,
    mealsCount: 3,
    foodMealsCount: 3,
    calories: planRec.recommended.targetCalories,
    proteinGrams: planRec.recommended.proteinGrams,
    carbsGrams: planRec.recommended.carbsGrams,
    fatGrams: planRec.recommended.fatGrams,
    waterMl: planRec.recommended.recommendedHydrationMl,
    hasMicronutrientData: true,
    hasFoodMicronutrientData: true,
    micronutrientTotals: { sodium: 1500, potassium: 3200, magnesium: 380 },
  }));
}

function buildHeavySchedule(
  schedule: NutritionSystemState["weeklySchedule"],
): Record<DayOfWeek, DayScheduleEntry> {
  const heavySchedule: Record<DayOfWeek, DayScheduleEntry> = { ...schedule };
  const heavyDays: DayOfWeek[] = [
    "saturday",
    "monday",
    "wednesday",
    "thursday",
    "friday",
  ];
  for (const day of heavyDays) {
    heavySchedule[day] = createDefaultDayScheduleEntry(day, {
      exertionTier: "high",
      workMovement: "heavy_physical",
      hasTraining: true,
    });
  }
  return heavySchedule;
}

function buildSyncCases(
  profile: CorePhysiologyProfile,
  schedule: NutritionSystemState["weeklySchedule"],
) {
  const syncFromStd = applyEventDrivenProfileSync(profile, schedule, {
    standardActivityLevel: "very",
  });
  const syncFromTier2 = applyEventDrivenProfileSync(profile, schedule, {
    doesExercise: true,
    exerciseIntensity: "very_heavy",
    dailyWorkLevel: "heavy_physical",
    currentEatingHabit: "vegan_plant",
  });
  const syncFromDiet = applyEventDrivenProfileSync(
    makeProfile({
      currentEatingHabit: "vegan_plant",
      foodSources: { ...profile.foodSources, dietaryPattern: "vegan" },
    }),
    schedule,
    {
      foodSources: { ...profile.foodSources, dietaryPattern: "omnivore" },
    },
  );
  const syncToMobility = applyEventDrivenProfileSync(
    profile,
    syncFromStd.nextSchedule,
    { exerciseType: "mobility" },
  );
  const syncNoExercise = applyEventDrivenProfileSync(
    profile,
    syncFromStd.nextSchedule,
    { doesExercise: false },
  );
  return {
    syncFromStd,
    syncFromTier2,
    syncFromDiet,
    syncToMobility,
    syncNoExercise,
  };
}

function buildPatchFilteringBase(profile: CorePhysiologyProfile) {
  const schedule = makeState().weeklySchedule;
  const dayEntry = schedule.monday;
  const log = dayEntry.executionLog;
  const cal = makeState().calibration;
  return {
    normMalePreg: normalizePhysiologicalStatusForSex("male", "pregnant"),
    normFemalePreg: normalizePhysiologicalStatusForSex("female", "pregnant"),
    profileNoop: filterChangedProfilePatch(profile, {
      age: profile.age,
      mainMealOrder: [...(profile.mainMealOrder ?? [])],
    }),
    profileDiff: filterChangedProfilePatch(profile, {
      sex: "male",
      physiologicalStatus: "lactating",
      circumferences: { ...profile.circumferences, waist: [85, null] },
      foodSources: { ...profile.foodSources, notes: "halal" },
      mainMealOrder: ["lunch", "dinner", "breakfast"],
    }),
    schedNoop: filterChangedSchedulePatch(dayEntry, {
      exertionTier: dayEntry.exertionTier,
    }),
    schedDiff: filterChangedSchedulePatch(dayEntry, {
      exertionTier: "high",
      day: "friday",
    }),
    logNoop: filterChangedExecutionLogPatch(log, {
      stateTags: [...log.stateTags],
    }),
    logDiff: filterChangedExecutionLogPatch(log, {
      stateTags: ["poor_sleep"],
      sleepHours: 5,
    }),
    calNoop: filterChangedCalibrationPatch(cal, {
      weeksInDeficit: cal.weeksInDeficit,
    }),
    calDiff: filterChangedCalibrationPatch(cal, { weeksInDeficit: 4 }),
    tier2FromStd: deriveTier2FromStandardActivity("extra"),
    stdFromTier2Mobility: deriveStandardActivityFromTier2({
      doesExercise: true,
      dailyWorkLevel: "desk",
      exerciseType: "mobility",
      exerciseIntensity: "heavy",
    }),
  };
}

function buildPatchFilteringSync(profile: CorePhysiologyProfile) {
  const schedule = makeState().weeklySchedule;
  const heavySchedule = buildHeavySchedule(schedule);
  return {
    ...buildSyncCases(profile, schedule),
    derivedFromHeavy: deriveProfileActivityFromSchedule(profile, heavySchedule),
    derivedNoop: deriveProfileActivityFromSchedule(
      makeProfile({
        doesExercise: true,
        dailyWorkLevel: "heavy_physical",
        exerciseIntensity: "very_heavy",
        standardActivityLevel: "extra",
      }),
      heavySchedule,
    ),
  };
}

describe("nutritionSystem wave characterization", () => {
  describe("micronutrientsModel", () => {
    it("matches load-based micronutrient computation across demographics, diets, sports, and UL caps", () => {
      const results = Object.fromEntries(
        buildLoadCases().map(([label, profile, exertion, opts]) => [
          label,
          computeMicronutrientsForLoad(profile, exertion, opts),
        ]),
      );
      expect(results).toMatchSnapshot();
    });

    it("matches computeMicronutrients weekly schedule aggregation", () => {
      const state = makeState({ sex: "female", age: 28, weightKg: 60 });
      state.weeklySchedule.monday = createDefaultDayScheduleEntry("monday", {
        exertionTier: "high",
        hasTraining: true,
        trainingDurationMinutes: 75,
        mandatoryWalkingMinutes: 25,
        executionLog: {
          ...createDefaultDayScheduleEntry("monday").executionLog,
          adherenceStatus: "adjusted",
          menstrualCyclePhase: "menstrual",
        },
      });
      state.weeklySchedule.tuesday = createDefaultDayScheduleEntry("tuesday", {
        exertionTier: "moderate",
        hasTraining: true,
        trainingDurationMinutes: 45,
        executionLog: {
          ...createDefaultDayScheduleEntry("tuesday").executionLog,
          adherenceStatus: "missed",
        },
      });
      expect(
        computeMicronutrients(state.profile, state.weeklySchedule),
      ).toMatchSnapshot();
    });

    it("matches buildTargetShiftReason across all shifted and unshifted branches", () => {
      const sports: SportMicronutrientProfile[] = [
        "none",
        "endurance",
        "resistance",
        "explosive",
        "mixed",
        "mobility",
      ];
      const intensities: Tier2ExerciseIntensity[] = ["light", "very_heavy"];
      const out: Record<string, unknown> = {};

      for (const sportProfile of sports) {
        for (const nutrientId of ["sodium", "iron", "zinc"]) {
          out[`${nutrientId}_${sportProfile}_unshifted`] = buildTargetShiftReason(
            nutrientId,
            10,
            10,
            "mg",
            {
              sportProfile,
              sportLabel: null,
              workoutIntensity: "light",
              workIntensity: "desk",
              hasTrainingDay: sportProfile !== "none",
              isRestDay: sportProfile === "none",
              isPlantFocused: false,
              menstrualPhaseActive: false,
            },
          );
          for (const workoutIntensity of intensities) {
            out[`${nutrientId}_${sportProfile}_${workoutIntensity}`] =
              buildTargetShiftReason(nutrientId, 10, 12.4, "mg", {
                sportProfile,
                sportLabel: "Custom",
                workoutIntensity,
                workIntensity:
                  workoutIntensity === "very_heavy" ? "heavy_physical" : "desk",
                hasTrainingDay: sportProfile !== "none",
                isRestDay: sportProfile === "none",
                isPlantFocused:
                  nutrientId !== "sodium" && workoutIntensity === "very_heavy",
                menstrualPhaseActive: nutrientId === "iron",
              });
          }
        }
      }
      out.non_exertional = buildTargetShiftReason("vitamin_a", 900, 900, "mcg", {
        sportProfile: "endurance",
        sportLabel: null,
        workoutIntensity: "heavy",
        workIntensity: "desk",
        hasTrainingDay: true,
        isRestDay: false,
        isPlantFocused: false,
        menstrualPhaseActive: false,
        isNonExertional: true,
      });
      out.heavy_work_only = buildTargetShiftReason("magnesium", 400, 420, "mg", {
        sportProfile: "none",
        sportLabel: null,
        workoutIntensity: "light",
        workIntensity: "heavy_physical",
        hasTrainingDay: false,
        isRestDay: true,
        isPlantFocused: false,
        menstrualPhaseActive: false,
      });
      expect(out).toMatchSnapshot();
    });
  });

  describe("micronutrientAnalysis analyzerPipeline", () => {
    it("matches window aggregation, interactions, iodine sparsity, completeness, and underlogging", () => {
      const state = makeAnalyzerState();
      const dailyLogs = makeAnalyzerDailyLogs();
      const cadence = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        referenceTodayIso: "2026-12-10",
        evaluationMode: "cadence_default",
        appSignals: { dailyLogs },
      });
      const singleDay = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        referenceTodayIso: "2026-12-10",
        evaluationMode: "selected_day_only",
        appSignals: { dailyLogs },
      });
      expect({ cadence, singleDay }).toMatchSnapshot();
    });
  });

  describe("semanticParser", () => {
    beforeEach(() => {
      clearSemanticParserCache();
    });

    it("matches normalization, clause polarity, exclusions, conflicts, and sport classification", () => {
      expect({
        normalized: normalizeNutritionText("T2D / vit   D  مِنْ حَلِيبٍ ١٢٣"),
        localDate: formatLocalIsoDate(new Date(2026, 11, 10, 23, 59, 0)),
        parsed: collectParsedSamples(),
        directConflicts: collectDirectConflicts(),
        sports: collectSports(),
      }).toMatchSnapshot();
    });

    it("enforces bounded LRU cache hits, refresh, and eviction", () => {
      clearSemanticParserCache();
      expect(getSemanticParserCacheStats()).toEqual({
        size: 0,
        maxSize: MAX_PARSER_CACHE_SIZE,
        hits: 0,
        misses: 0,
      });

      const first = parseNutritionText("diabetes test 0", { field: "general" });
      expect(first.cacheHit).toBe(false);
      const second = parseNutritionText("diabetes test 0", { field: "general" });
      expect(second.cacheHit).toBe(true);

      for (let i = 1; i <= MAX_PARSER_CACHE_SIZE; i += 1) {
        parseNutritionText(`hypertension entry ${i}`, { field: "general" });
      }
      const stats = getSemanticParserCacheStats();
      expect(stats.size).toBe(MAX_PARSER_CACHE_SIZE);
      expect(stats.hits).toBe(1);
      expect(stats.misses).toBe(MAX_PARSER_CACHE_SIZE + 1);

      // Evicted oldest entry should miss again
      const afterEvict = parseNutritionText("diabetes test 0", {
        field: "general",
      });
      expect(afterEvict.cacheHit).toBe(false);
    });
  });

  describe("capabilities & tierSync", () => {
    it("matches capability evaluation, adherence scoring, and progression nudges", () => {
      const { stateStd, planStd } = buildStandardCapabilityState();
      const { stateRec, planRec } = buildRecommendedCapabilityState(
        planStd.recommended.targetCalories,
        planStd.recommended.proteinGrams,
        planStd.recommended.carbsGrams,
        planStd.recommended.fatGrams,
      );
      const dailyLogs = buildCapabilityDailyLogs(planRec);

      expect({
        tier1Ok: areTier1RequiredFieldsComplete(stateStd.profile),
        tier1Bad: areTier1RequiredFieldsComplete(makeProfile({ age: 5 })),
        tier2Ok: areTier2RequiredFieldsComplete(
          stateRec.profile,
          planRec.bodyComposition,
        ),
        tier2Bad: areTier2RequiredFieldsComplete(
          stateStd.profile,
          planStd.bodyComposition,
        ),
        evalStd: evaluateNutritionCapabilities(stateStd, planStd, "2026-12-10", {
          dailyLogs,
        }),
        evalRec: evaluateNutritionCapabilities(stateRec, planRec, "2026-12-10", {
          dailyLogs,
        }),
      }).toMatchSnapshot();
    });

    it("matches patch filtering, cross-tier sync, and schedule derivation", () => {
      const profile = makeProfile();
      expect({
        ...buildPatchFilteringBase(profile),
        ...buildPatchFilteringSync(profile),
      }).toMatchSnapshot();
    });
  });
});
