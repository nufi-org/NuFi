import {
  analyzeMicronutrients,
  classifySportType,
  computeMinPlausibleDayCalories,
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
  isDayUnderlogged,
} from "../index";
import type { DailyTrackedNutritionTotals } from "../capabilities";
import type {
  IntegratedNutritionPlan,
  StandardActivityLevel,
  Tier2DailyWorkLevel,
  Tier2ExerciseIntensity,
} from "@/src/types/nutritionSystem";

const buildCompleteLog = (
  date: string,
  overrides: Partial<DailyTrackedNutritionTotals> = {},
): DailyTrackedNutritionTotals => ({
  date,
  mealsCount: 3,
  foodMealsCount: 3,
  calories: 2150,
  proteinGrams: 135,
  carbsGrams: 225,
  fatGrams: 72,
  waterMl: 2500,
  hasMicronutrientData: true,
  hasFoodMicronutrientData: true,
  micronutrientTotals: {
    sodium: 1700,
    potassium: 3500,
    magnesium: 420,
    iron: 12,
    zinc: 12,
    vitamin_b1: 1.3,
    vitamin_b2: 1.4,
    vitamin_b3: 17,
    vitamin_b5: 5.5,
    vitamin_b6: 1.5,
    vitamin_b12: 3.0,
    vitamin_a: 950,
    vitamin_d: 16,
    vitamin_e: 16,
    vitamin_k: 130,
    vitamin_c: 95,
    folate: 420,
    calcium: 1050,
    phosphorus: 850,
    iodine: 160,
    selenium: 60,
    copper: 1000,
  },
  foodsWithMicroDataCount: 5,
  totalFoodsCount: 5,
  ...overrides,
});

const summarizeAnalysis = (
  result: ReturnType<typeof analyzeMicronutrients>,
) => ({
  selectedDate: result.selectedDate,
  dayOfWeek: result.dayOfWeek,
  tier: result.tier,
  evaluationMode: result.evaluationMode,
  dayContext: result.dayContext,
  targetDriverKeys: result.targetDriverKeys,
  recommendedHydrationMl: result.recommendedHydrationMl,
  todayWaterMl: result.todayWaterMl,
  completenessScore: result.completenessScore,
  missingInputKeys: result.missingInputKeys,
  activityFallbackNotices: result.activityFallbackNotices,
  windowDays: result.windowDays,
  loggedDaysCount: result.loggedDaysCount,
  microLoggedDaysCount: result.microLoggedDaysCount,
  supplementOnlyDaysCount: result.supplementOnlyDaysCount,
  unloggedDaysCount: result.unloggedDaysCount,
  waterOnlyDaysCount: result.waterOnlyDaysCount,
  macroOnlyDaysCount: result.macroOnlyDaysCount,
  todayHasFoodLog: result.todayHasFoodLog,
  todayHasMicroData: result.todayHasMicroData,
  todayHasSupplementData: result.todayHasSupplementData,
  dailyCalorieTarget: result.dailyCalorieTarget,
  minPlausibleDayCalories: result.minPlausibleDayCalories,
  selectedDayCalories: result.selectedDayCalories,
  isSelectedDayUnderlogged: result.isSelectedDayUnderlogged,
  underloggedWindowDates: result.underloggedWindowDates,
  countsByStatus: result.countsByStatus,
  interactions: result.interactions,
  requiresMedicalReview: result.requiresMedicalReview,
  clinicalNoticeKey: result.clinicalNoticeKey,
  items: result.items.map((item) => ({
    id: item.id,
    cadence: item.cadence,
    ulScope: item.ulScope,
    baseDri: item.baseDri,
    ear: item.ear,
    personalizedTarget: item.personalizedTarget,
    ul: item.ul,
    todayIntake: item.todayIntake,
    todayFoodIntake: item.todayFoodIntake,
    todaySupplementalIntake: item.todaySupplementalIntake,
    weeklyAverageIntake: item.weeklyAverageIntake,
    weeklyFoodAverageIntake: item.weeklyFoodAverageIntake,
    weeklySupplementalAverage: item.weeklySupplementalAverage,
    evaluatedIntake: item.evaluatedIntake,
    evaluatedFoodIntake: item.evaluatedFoodIntake,
    evaluatedSupplementalIntake: item.evaluatedSupplementalIntake,
    delta: item.delta,
    deltaPct: item.deltaPct,
    status: item.status,
    trendDirection: item.trendDirection,
    loggedDaysCount: item.loggedDaysCount,
    loggedZeroDays: item.loggedZeroDays,
    unloggedDaysCount: item.unloggedDaysCount,
    guidanceKey: item.guidanceKey,
    isIodineSparse: item.isIodineSparse,
    targetShiftReasonKey: item.targetShiftReasonKey,
    isShiftedFromBaseline: item.isShiftedFromBaseline,
    shiftDelta: item.shiftDelta,
    shiftPercent: item.shiftPercent,
  })),
});

describe("micronutrientAnalysis characterization tests", () => {
  describe("classifySportType", () => {
    it("matches exact profiles, empty inputs, EN/AR regexes, semantic fallback, and mixed default", () => {
      const inputs: [string | undefined, boolean][] = [
        [undefined, true],
        ["", true],
        ["   ", true],
        ["endurance", true],
        ["RESISTANCE", true],
        ["explosive", true],
        ["mixed", true],
        ["mobility", true],
        ["Marathon running", false],
        ["ركض طويل", false],
        ["padel match", false],
        ["HIIT Sprint Boxing", false],
        ["ملاكمة", false],
        ["Hypertrophy upper push gym", false],
        ["تمرين حديد وكمال أجسام", false],
        ["Yoga stretching recovery", false],
        ["يوجا ومرونة", false],
        ["casual frisbee park", false],
        ["Marathon running", true],
        ["سباحة حرة", true],
      ];

      const results = inputs.map(([raw, semantic]) => ({
        raw: raw ?? null,
        semantic,
        classified: classifySportType(raw, semantic),
      }));
      expect(results).toMatchSnapshot();
    });
  });

  describe("computeMinPlausibleDayCalories & isDayUnderlogged", () => {
    it("preserves threshold clamping and date/meal edge cases", () => {
      const targets = [NaN, -100, 0, 1000, 1250, 1750, 2000, 2250, 3000];
      expect(
        targets.map((t) => ({ target: t, min: computeMinPlausibleDayCalories(t) })),
      ).toMatchSnapshot();

      const cases = [
        {
          label: "past_underlogged",
          date: "2026-12-08",
          ref: "2026-12-10",
          log: buildCompleteLog("2026-12-08", { calories: 350, foodMealsCount: 1 }),
          target: 2000,
        },
        {
          label: "past_exact_boundary",
          date: "2026-12-08",
          ref: "2026-12-10",
          log: buildCompleteLog("2026-12-08", { calories: 800, foodMealsCount: 2 }),
          target: 2000,
        },
        {
          label: "today_exempt",
          date: "2026-12-10",
          ref: "2026-12-10",
          log: buildCompleteLog("2026-12-10", { calories: 100, foodMealsCount: 1 }),
          target: 2000,
        },
        {
          label: "future_exempt",
          date: "2026-12-12",
          ref: "2026-12-10",
          log: buildCompleteLog("2026-12-12", { calories: 50, foodMealsCount: 1 }),
          target: 2000,
        },
        {
          label: "invalid_date",
          date: "not-a-date",
          ref: "2026-12-10",
          log: buildCompleteLog("2026-12-08", { calories: 50, foodMealsCount: 1 }),
          target: 2000,
        },
        {
          label: "missing_log",
          date: "2026-12-08",
          ref: "2026-12-10",
          log: undefined,
          target: 2000,
        },
        {
          label: "supplement_only_exempt",
          date: "2026-12-08",
          ref: "2026-12-10",
          log: buildCompleteLog("2026-12-08", {
            mealsCount: 0,
            foodMealsCount: 0,
            supplementEntriesCount: 2,
            calories: 0,
          }),
          target: 2000,
        },
        {
          label: "fallback_meals_count_used_when_food_meals_undefined",
          date: "2026-12-08",
          ref: "2026-12-10",
          log: {
            ...buildCompleteLog("2026-12-08", { calories: 300, mealsCount: 1 }),
            foodMealsCount: undefined,
          },
          target: 2000,
        },
      ];

      expect(
        cases.map((c) => ({
          label: c.label,
          underlogged: isDayUnderlogged({
            date: c.date,
            referenceTodayIso: c.ref,
            dayLog: c.log,
            dailyTargetKcal: c.target,
          }),
        })),
      ).toMatchSnapshot();
    });
  });

  describe("analyzeMicronutrients full parity snapshots", () => {
    it("matches Tier 1 standard mode across activity levels, pregnancy, and sparse iodine", () => {
      const levels: StandardActivityLevel[] = ["sedentary", "very", "extra"];
      const results = levels.map((standardActivityLevel) => {
        const state = createDefaultNutritionSystemState(
          {
            sex: "female",
            age: standardActivityLevel === "extra" ? 13 : 29,
            weightKg: 64,
            standardActivityLevel,
            physiologicalStatus:
              standardActivityLevel === "very" ? "pregnant" : "standard",
            sunExposure: "minimal",
          },
          "2026-12-10",
          "standard",
        );
        return summarizeAnalysis(
          analyzeMicronutrients({
            state,
            isoDate: "2026-12-10",
            referenceTodayIso: "2026-12-10",
            appSignals: {
              todayWaterMl: 1800,
              dailyLogs: [
                buildCompleteLog("2026-12-09", {
                  waterMl: 0,
                  micronutrientTotals: {
                    ...buildCompleteLog("2026-12-09").micronutrientTotals,
                    iodine: 0,
                    sodium: 400,
                  },
                }),
                buildCompleteLog("2026-12-10", {
                  waterMl: 0,
                  micronutrientTotals: {
                    ...buildCompleteLog("2026-12-10").micronutrientTotals,
                    iodine: 0,
                    sodium: 400,
                  },
                }),
              ],
            },
          }),
        );
      });
      expect(results).toMatchSnapshot();
    });

    it("matches Tier 2 recommended mode with mobility, lactation, vegan diet, and interaction alerts", () => {
      const state = createDefaultNutritionSystemState(
        {
          sex: "female",
          age: 31,
          weightKg: 60,
          physiologicalStatus: "lactating",
          doesExercise: true,
          exerciseType: "mobility",
          exerciseIntensity: "moderate" as Tier2ExerciseIntensity,
          dailyWorkLevel: "moderate_active" as Tier2DailyWorkLevel,
          currentEatingHabit: "vegan_plant",
          sunExposure: "minimal",
        },
        "2026-12-10",
        "recommended",
      );

      const logs: DailyTrackedNutritionTotals[] = [
        buildCompleteLog("2026-12-05", {
          micronutrientTotals: {
            ...buildCompleteLog("2026-12-05").micronutrientTotals,
            iron: 5,
            vitamin_c: 90,
            vitamin_b12: 1.0,
            folate: 500,
            zinc: 26,
            copper: 450,
            calcium: 650,
            vitamin_d: 4,
            vitamin_b3: 32,
            vitamin_a: 3100,
            sodium: 2500,
            potassium: 1000,
            vitamin_k: 45,
          },
          addedOrSupplementTotals: {
            folate: 460,
            vitamin_b3: 30,
          },
          supplementMicronutrientTotals: {
            folate: 460,
            vitamin_b3: 30,
          },
          preformedRetinolMcg: 3050,
          hasRetinolAssayData: true,
        }),
        buildCompleteLog("2026-12-07", {
          micronutrientTotals: {
            ...buildCompleteLog("2026-12-07").micronutrientTotals,
            iron: 5,
            vitamin_c: 90,
            vitamin_b12: 1.0,
            folate: 500,
            zinc: 26,
            copper: 450,
            calcium: 650,
            vitamin_d: 4,
            vitamin_b3: 32,
            vitamin_a: 3100,
            sodium: 2500,
            potassium: 1000,
            vitamin_k: 45,
          },
          addedOrSupplementTotals: {
            folate: 460,
            vitamin_b3: 30,
          },
          supplementMicronutrientTotals: {
            folate: 460,
            vitamin_b3: 30,
          },
          preformedRetinolMcg: 3050,
          hasRetinolAssayData: true,
          caffeineMg: 200,
        }),
        buildCompleteLog("2026-12-08", {
          mealsCount: 2,
          foodMealsCount: 2,
          hasMicronutrientData: false,
          hasFoodMicronutrientData: false,
          hasSupplementData: true,
          supplementEntriesCount: 1,
          micronutrientTotals: { vitamin_d: 20 },
          supplementMicronutrientTotals: { vitamin_d: 20 },
          supplementedNutrientIds: ["vitamin_d"],
        }),
        buildCompleteLog("2026-12-10", {
          micronutrientTotals: {
            ...buildCompleteLog("2026-12-10").micronutrientTotals,
            iron: 5,
            vitamin_c: 90,
            vitamin_b12: 1.0,
            folate: 500,
            zinc: 26,
            copper: 450,
            calcium: 650,
            vitamin_d: 4,
            vitamin_b3: 32,
            vitamin_a: 3100,
            sodium: 2500,
            potassium: 1000,
            vitamin_k: 45,
          },
          addedOrSupplementTotals: {
            folate: 460,
            vitamin_b3: 30,
          },
          supplementMicronutrientTotals: {
            folate: 460,
            vitamin_b3: 30,
          },
          preformedRetinolMcg: 3050,
          hasRetinolAssayData: true,
          caffeineMg: 200,
        }),
      ];

      expect(
        summarizeAnalysis(
          analyzeMicronutrients({
            state,
            isoDate: "2026-12-10",
            referenceTodayIso: "2026-12-10",
            appSignals: { dailyLogs: logs },
          }),
        ),
      ).toMatchSnapshot();
    });

    it("matches Tier 3 advanced scheduled days (incline steps, explosive, adjusted, missed, rest, fallback)", () => {
      const baseState = createDefaultNutritionSystemState(
        {
          sex: "male",
          age: 28,
          weightKg: 78,
          doesExercise: true,
          exerciseType: "resistance",
          exerciseIntensity: "moderate",
          dailyWorkLevel: "standing",
          sunExposure: "moderate",
        },
        "2026-12-10",
        "advanced",
      );

      // Explosive + steps + incline + heavy physical work
      baseState.weeklySchedule.monday = createDefaultDayScheduleEntry("monday", {
        exertionTier: "high",
        hasTraining: true,
        sportType: "HIIT Boxing",
        effortMethod: "explosive",
        trainingDurationMinutes: 60,
        workMovement: "heavy_physical",
        nonExerciseSteps: 11000,
        walkingPace: "incline",
        executionLog: {
          ...createDefaultDayScheduleEntry("monday").executionLog,
          adherenceStatus: "adjusted",
        },
      });

      // Rest day with light walking and sedentary work
      baseState.weeklySchedule.tuesday = createDefaultDayScheduleEntry("tuesday", {
        exertionTier: "rest",
        hasTraining: false,
        workMovement: "sedentary",
        mandatoryWalkingMinutes: 20,
        walkingPace: "easy",
      });

      // Missing day entry triggers schedule_fallback
      delete (baseState.weeklySchedule as Record<string, unknown>).wednesday;

      // Near-failure resistance with menstrual shift tag on female athlete
      const femaleState = createDefaultNutritionSystemState(
        {
          sex: "female",
          age: 25,
          weightKg: 58,
          physiologicalStatus: "medical_condition",
        },
        "2026-12-10",
        "advanced",
      );
      femaleState.weeklySchedule.thursday = createDefaultDayScheduleEntry(
        "thursday",
        {
          exertionTier: "moderate",
          hasTraining: true,
          sportType: "Strength Lifting",
          effortMethod: "near_failure",
          executionLog: {
            ...createDefaultDayScheduleEntry("thursday").executionLog,
            adherenceStatus: "as_planned",
            stateTags: ["menstrual_shift"],
          },
        },
      );

      // Missed workout
      femaleState.weeklySchedule.friday = createDefaultDayScheduleEntry("friday", {
        exertionTier: "high",
        hasTraining: true,
        sportType: "Running",
        executionLog: {
          ...createDefaultDayScheduleEntry("friday").executionLog,
          adherenceStatus: "missed",
        },
      });

      const logs: DailyTrackedNutritionTotals[] = [
        buildCompleteLog("2026-12-06", {
          calories: 320,
          foodMealsCount: 1,
          micronutrientTotals: {
            ...buildCompleteLog("2026-12-06").micronutrientTotals,
            iron: 0,
            potassium: 0,
          },
        }),
        buildCompleteLog("2026-12-07", {
          micronutrientTotals: {
            ...buildCompleteLog("2026-12-07").micronutrientTotals,
            iron: 0,
            potassium: 0,
            vitamin_c: 150,
          },
        }),
        buildCompleteLog("2026-12-08", {
          micronutrientTotals: {
            ...buildCompleteLog("2026-12-08").micronutrientTotals,
            iron: 10,
            potassium: 0,
            vitamin_c: 80,
          },
        }),
        buildCompleteLog("2026-12-09", {
          micronutrientTotals: {
            ...buildCompleteLog("2026-12-09").micronutrientTotals,
            iron: 14,
            potassium: 0,
            vitamin_c: 82,
          },
        }),
        buildCompleteLog("2026-12-10", {
          micronutrientTotals: {
            ...buildCompleteLog("2026-12-10").micronutrientTotals,
            iron: 18,
            potassium: 0,
            vitamin_c: 81,
          },
        }),
      ];

      const snapshots = [
        summarizeAnalysis(
          analyzeMicronutrients({
            state: baseState,
            isoDate: "2026-12-07", // Monday
            referenceTodayIso: "2026-12-10",
            appSignals: { dailyLogs: logs },
          }),
        ),
        summarizeAnalysis(
          analyzeMicronutrients({
            state: baseState,
            isoDate: "2026-12-08", // Tuesday
            referenceTodayIso: "2026-12-10",
            appSignals: { dailyLogs: logs },
          }),
        ),
        summarizeAnalysis(
          analyzeMicronutrients({
            state: baseState,
            isoDate: "2026-12-09", // Wednesday (fallback)
            referenceTodayIso: "2026-12-10",
            appSignals: { dailyLogs: logs },
          }),
        ),
        summarizeAnalysis(
          analyzeMicronutrients({
            state: femaleState,
            isoDate: "2026-12-10", // Thursday (menstrual_shift + medical_condition)
            referenceTodayIso: "2026-12-10",
            appSignals: { dailyLogs: logs },
          }),
        ),
        summarizeAnalysis(
          analyzeMicronutrients({
            state: femaleState,
            isoDate: "2026-12-11", // Friday (missed)
            referenceTodayIso: "2026-12-12",
            appSignals: { dailyLogs: logs },
          }),
        ),
      ];
      expect(snapshots).toMatchSnapshot();
    });

    it("matches selected_day_only mode with zero/empty-week trend and supplement-only iodine", () => {
      const state = createDefaultNutritionSystemState(
        { sex: "male", age: 30, weightKg: 75 },
        "2026-12-10",
        "recommended",
      );

      const zeroWeekLogs: DailyTrackedNutritionTotals[] = [
        buildCompleteLog("2026-12-08", {
          micronutrientTotals: { iodine: 0, vitamin_c: 0 },
          foodsWithMicroDataCount: 2,
        }),
        buildCompleteLog("2026-12-09", {
          micronutrientTotals: { iodine: 0, vitamin_c: 0 },
          foodsWithMicroDataCount: 2,
        }),
        buildCompleteLog("2026-12-10", {
          micronutrientTotals: { iodine: 0, vitamin_c: 50 },
          foodsWithMicroDataCount: 2,
        }),
      ];

      // Also verify an empty-plan call with invalid isoDate fallback and invalid log date skipped
      const plan = undefined as unknown as IntegratedNutritionPlan | undefined;
      expect({
        selectedDayOnly: summarizeAnalysis(
          analyzeMicronutrients({
            state,
            plan,
            isoDate: "2026-12-10",
            referenceTodayIso: "2026-12-10",
            evaluationMode: "selected_day_only",
            appSignals: {
              dailyLogs: [
                ...zeroWeekLogs,
                buildCompleteLog("bad-date", { calories: 9999 }),
              ],
            },
          }),
        ),
        cadenceDefault: summarizeAnalysis(
          analyzeMicronutrients({
            state,
            plan,
            isoDate: "2026-12-10",
            referenceTodayIso: "2026-12-10",
            evaluationMode: "cadence_default",
            appSignals: { dailyLogs: zeroWeekLogs },
          }),
        ),
        emptyLogs: summarizeAnalysis(
          analyzeMicronutrients({
            state,
            isoDate: "2026-12-10",
            referenceTodayIso: "2026-12-10",
            appSignals: { dailyLogs: [] },
          }),
        ),
      }).toMatchSnapshot();
    });
  });
});
