import type {
  CorePhysiologyProfile,
  DayExertionTier,
  DayOfWeek,
  DayScheduleEntry,
  IntegratedNutritionPlan,
  NutritionSystemMode,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import { computeBodyComposition } from "./bodyComposition";
import { computeCalibration } from "./calibration";
import { computeEnergyExpenditure, DAYS_OF_WEEK } from "./energyExpenditure";
import { computeMacrosAndFiber } from "./macrosAndFiber";
import { computeMicronutrients } from "./micronutrientsModel";
import { computeRecommendedTierSummary } from "./recommendedTier";
import {
  DRIS_VERSION,
  formatLocalIsoDate,
  NUTRITION_RULES_VERSION,
  SEMANTIC_PARSER_VERSION,
} from "./semanticParser";
import { computeStandardTierSummary } from "./standardTier";

export * from "./bodyComposition";
export * from "./energyExpenditure";
export * from "./macrosAndFiber";
export * from "./micronutrientsModel";
export * from "./micronutrientAnalysis";
export * from "./calibration";
export * from "./standardTier";
export * from "./recommendedTier";
export * from "./tierSync";
export * from "./capabilities";
export * from "./activeTargets";
export * from "./supplementUtils";
export * from "./mealSlots";
export * from "./drinkFoodFilter";
export * from "./semanticParser";
export * from "./liveMealSnapshot";

const TRAINING_DAYS = new Set<DayOfWeek>([
  "saturday",
  "monday",
  "wednesday",
  "thursday",
]);

const resolveDerivedExertionTier = (
  day: DayOfWeek,
  overrides: Partial<DayScheduleEntry>,
): DayExertionTier => {
  if (overrides.exertionTier) return overrides.exertionTier;
  if (overrides.hasTraining === true) return "moderate";
  if (overrides.hasTraining === false) return "rest";
  return TRAINING_DAYS.has(day) ? "moderate" : "rest";
};

const buildDefaultExecutionLog = (): DayScheduleEntry["executionLog"] => ({
  adherenceStatus: "as_planned",
  adjustmentNotes: "",
  stateTags: [],
  sleepHours: null,
  sleepQuality: null,
  wakeFeeling: null,
  energyLevel: null,
  mealsCompleted: null,
  headachesOrSymptoms: "",
  overallDayQuality: null,
  caffeineTiming: "",
  mealTimingNotes: "",
  menstrualCyclePhase: "not_applicable",
});

export const createDefaultDayScheduleEntry = (
  day: DayOfWeek,
  overrides: Partial<DayScheduleEntry> = {},
): DayScheduleEntry => {
  const derivedTier = resolveDerivedExertionTier(day, overrides);
  const tierHasTraining =
    derivedTier === "moderate" || derivedTier === "high";
  return {
    day,
    exertionTier: derivedTier,
    workMovement: "sedentary",
    nonExerciseSteps: null,
    mandatoryWalkingMinutes: null,
    walkingPace: "brisk",
    hasTraining: overrides.hasTraining ?? tierHasTraining,
    sportType: "",
    targetMuscles: "",
    effortMethod: tierHasTraining ? "near_failure" : "controlled_endurance",
    setsCount: null,
    trainingDurationMinutes: null,
    workoutTiming: tierHasTraining ? "afternoon" : "none",
    executionLog: buildDefaultExecutionLog(),
    ...overrides,
  };
};

export const createDefaultWeeklySchedule = (): Record<
  DayOfWeek,
  DayScheduleEntry
> => {
  const schedule = {} as Record<DayOfWeek, DayScheduleEntry>;
  for (const day of DAYS_OF_WEEK) {
    schedule[day] = createDefaultDayScheduleEntry(day);
  }
  return schedule;
};

const buildDefaultPhysiologyProfile = (
  seed: Partial<CorePhysiologyProfile>,
): CorePhysiologyProfile => ({
  sex: seed.sex ?? "male",
  age: seed.age ?? 28,
  heightCm: seed.heightCm ?? 175,
  weightKg: seed.weightKg ?? 75,
  goal: seed.goal ?? "maintain",
  goalPace: seed.goalPace ?? "moderate",
  physiologicalStatus: seed.physiologicalStatus ?? "standard",
  healthConditions: seed.healthConditions ?? "",
  medications: seed.medications ?? "",
  labResults: seed.labResults ?? "",
  bodyFatMethod:
    seed.directBodyFatPct !== undefined && seed.directBodyFatPct !== null
      ? "direct"
      : "circumference",
  directBodyFatPct: seed.directBodyFatPct ?? null,
  circumferences: seed.circumferences ?? {
    neck: [null, null],
    waist: [null, null],
    hip: [null, null],
    chest: null,
    thigh: null,
  },
  visualAssessmentNotes: seed.visualAssessmentNotes ?? "",
  performanceNotes: seed.performanceNotes ?? "",
  foodSources: seed.foodSources ?? {
    dietaryPattern: "omnivore",
    proteinSources: ["chicken", "eggs", "greek_yogurt", "legumes"],
    fatSources: ["olive_oil", "nuts", "fatty_fish"],
    fiberSources: ["oats", "vegetables", "berries", "lentils"],
    notes: "",
  },
  sunExposure: seed.sunExposure ?? "moderate",
  dailyWaterTargetMl: seed.dailyWaterTargetMl ?? 0,
  dailyWaterLoggedMl: seed.dailyWaterLoggedMl ?? 2000,
  waterConsistencyDays: seed.waterConsistencyDays ?? 5,
  mealsPerDay: seed.mealsPerDay ?? 3,
  mainMealOrder: seed.mainMealOrder,
  takesSupplements: seed.takesSupplements ?? false,
  showWorkoutMeals: seed.showWorkoutMeals ?? false,
  showDrinkShortcut: true,
  allergies: seed.allergies ?? [],
  religiousDietaryRules: seed.religiousDietaryRules ?? [],
  ingredientBans: seed.ingredientBans ?? [],
  practicalConstraints: seed.practicalConstraints ?? [],
  highMuscleMassAthlete: seed.highMuscleMassAthlete ?? false,
  standardActivityLevel: seed.standardActivityLevel ?? "moderate",
  healthStatusConfirmed: seed.healthStatusConfirmed ?? false,
  doesExercise: seed.doesExercise ?? true,
  exerciseType: seed.exerciseType ?? "mixed",
  exerciseIntensity: seed.exerciseIntensity ?? "moderate",
  dailyWorkLevel: seed.dailyWorkLevel ?? "desk",
  currentEatingHabit: seed.currentEatingHabit ?? "typical_mixed",
});

export const createDefaultNutritionSystemState = (
  seed: Partial<CorePhysiologyProfile> = {},
  todayIso = formatLocalIsoDate(),
  systemTier: NutritionSystemMode = "standard",
): NutritionSystemState => ({
  systemTier,
  profile: buildDefaultPhysiologyProfile(seed),
  weeklySchedule: createDefaultWeeklySchedule(),
  checkIns: [],
  calibration: {
    programStartDate: todayIso,
    weeksInDeficit: 0,
    lastComprehensiveReviewDate: todayIso,
    manualCalorieAdjustmentKcal: 0,
  },
  progressionMeta: {
    initialTier: systemTier,
    earlySwitchTier: null,
    dismissedNudges: {},
  },
  schemaVersion: NUTRITION_RULES_VERSION,
  parserVersion: SEMANTIC_PARSER_VERSION,
  rulesVersion: NUTRITION_RULES_VERSION,
  drisVersion: DRIS_VERSION,
  semanticParsingEnabled: true,
  migratedFromLegacy: false,
  scheduleBaselineMode: "isolated",
  auditLog: [],
  updatedAt: new Date().toISOString(),
});

export const computeIntegratedNutritionPlan = (
  state: NutritionSystemState,
  referenceNowIso?: string,
): IntegratedNutritionPlan => {
  const manualAdj = state.calibration.manualCalorieAdjustmentKcal ?? 0;
  const standard = computeStandardTierSummary(state.profile, manualAdj);
  const bodyComposition = computeBodyComposition(state.profile);
  const recommended = computeRecommendedTierSummary(
    state.profile,
    bodyComposition,
    manualAdj,
  );
  const energy = computeEnergyExpenditure(
    state.profile,
    bodyComposition,
    state.weeklySchedule,
  );
  const macros = computeMacrosAndFiber(
    state.profile,
    bodyComposition,
    energy,
    state.weeklySchedule,
    state.calibration,
    { rebalanceWeek: state.scheduleBaselineMode === "rebalanced" },
  );
  const micronutrients = computeMicronutrients(
    state.profile,
    state.weeklySchedule,
  );
  const calibration = computeCalibration(
    state.profile,
    energy,
    macros,
    state.checkIns,
    state.calibration,
    referenceNowIso,
  );

  return {
    standard,
    recommended,
    bodyComposition,
    energy,
    macros,
    micronutrients,
    calibration,
  };
};
