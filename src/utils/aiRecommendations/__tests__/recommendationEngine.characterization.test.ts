import { MealTime, type Food } from "@/src/screens/home/types";
import type {
  IntegratedNutritionPlan,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import {
  analyzeMicronutrients,
  computeIntegratedNutritionPlan,
  createDefaultNutritionSystemState,
  createEmptyMealsByTime,
} from "@/src/utils/nutritionSystem";
import { generateStructuredAIRecommendation } from "@/src/utils/aiRecommendations/recommendationEngine";
import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import type {
  RecommendationEngineInput,
  StructuredAIRecommendation,
} from "@/src/utils/aiRecommendations/types";

type ScenarioInputOptions = {
  date?: string;
  now?: Date | null;
  timezone?: string | null;
  timeVerified?: boolean;
  meals?: Record<MealTime, Food[]>;
  mealTimestamps?: Partial<Record<MealTime, string>>;
  waterMl?: number;
  foodHistory?: FoodLogHistoryEntry[];
  liveMealContext?: RecommendationEngineInput["liveMealContext"];
  omitDailyLogs?: boolean;
  referenceLookup?: RecommendationEngineInput["referenceLookup"];
};

const FIXED_DATE = "2026-12-18";

const makeFood = (overrides: Partial<Food>): Food => ({
  id: overrides.id ?? "food-fixed-1",
  name: overrides.name ?? "Grilled Chicken",
  name_en: overrides.name_en ?? overrides.name ?? "Grilled Chicken",
  name_ar: overrides.name_ar ?? "دجاج مشوي",
  foodName: overrides.foodName ?? overrides.name ?? "Grilled Chicken",
  food_code: overrides.food_code ?? "1",
  category_description: overrides.category_description ?? "",
  main_food_description:
    overrides.main_food_description ?? overrides.name ?? "Grilled Chicken",
  highResImage: "",
  imageName: "",
  lowResImage: "",
  carbohydrate: overrides.carbohydrate ?? 10,
  protein: overrides.protein ?? 25,
  total_fat: overrides.total_fat ?? 6,
  fatty_acids: overrides.fatty_acids ?? 1.5,
  cholesterol: overrides.cholesterol ?? 50,
  energy: overrides.energy ?? 220,
  sugars_total: overrides.sugars_total ?? 1,
  fiber_total: overrides.fiber_total ?? 2,
  sodium: overrides.sodium ?? 180,
  potassium: overrides.potassium ?? 350,
  calcium: overrides.calcium ?? 40,
  iron: overrides.iron ?? 1.2,
  magnesium: overrides.magnesium ?? 30,
  phosphorus: overrides.phosphorus ?? 120,
  selenium: overrides.selenium ?? 15,
  zinc: overrides.zinc ?? 1.2,
  vitamin_a: overrides.vitamin_a ?? 20,
  vitamin_b_12: overrides.vitamin_b_12 ?? 0.4,
  vitamin_c: overrides.vitamin_c ?? 5,
  vitamin_d: overrides.vitamin_d ?? 0.5,
  vitamin_e: overrides.vitamin_e ?? 0.3,
  vitamin_k: overrides.vitamin_k ?? 5,
  water: overrides.water ?? 60,
  caffeine: overrides.caffeine ?? 0,
  alcohol: overrides.alcohol ?? 0,
  wweia_category_number: overrides.wweia_category_number ?? 11,
  multiplier: overrides.multiplier ?? 1,
  ...overrides,
});

const emptyMeals = (): Record<MealTime, Food[]> => createEmptyMealsByTime<Food>();

const buildInput = (
  mutateState?: (state: NutritionSystemState) => void,
  overrides?: ScenarioInputOptions,
): RecommendationEngineInput => {
  const date = overrides?.date ?? FIXED_DATE;
  const now =
    overrides && "now" in overrides
      ? overrides.now
      : new Date(`${date}T13:30:00Z`);
  const state = createDefaultNutritionSystemState({}, date, "advanced");
  if (mutateState) mutateState(state);
  const plan: IntegratedNutritionPlan = computeIntegratedNutritionPlan(state);
  const waterMl = overrides?.waterMl ?? 1200;
  const microAnalysis = analyzeMicronutrients({
    state,
    isoDate: date,
    appSignals: { todayWaterMl: waterMl, dailyLogs: [] },
  });

  const base: RecommendationEngineInput = {
    date,
    now,
    timezone:
      overrides && "timezone" in overrides ? overrides.timezone : "UTC",
    timeVerified:
      overrides && "timeVerified" in overrides ? overrides.timeVerified : true,
    meals: overrides?.meals ?? emptyMeals(),
    mealTimestamps: overrides?.mealTimestamps,
    waterMl,
    foodHistory: overrides?.foodHistory ?? [],
    nutritionState: state,
    nutritionPlan: plan,
    micronutrientAnalysis: microAnalysis,
    liveMealContext: overrides?.liveMealContext,
    referenceLookup: overrides?.referenceLookup,
  };
  if (!overrides?.omitDailyLogs) {
    base.dailyLogs = [];
  }
  return base;
};

const extractComparableProjection = (rec: StructuredAIRecommendation) => ({
  date: rec.date,
  dayOfWeek: rec.dayOfWeek,
  timeOfDayPhase: rec.timeOfDayPhase,
  evaluationScope: rec.evaluationScope,
  schemaVersion: rec.schemaVersion,
  taxonomyVersion: rec.taxonomyVersion,
  rulesetVersion: rec.rulesetVersion,
  goal: rec.goal,
  healthinessPoint: rec["healthiness-point"],
  scoreBreakdown: rec.scoreBreakdown,
  commentsRef: rec.commentsRef,
  sequenceFactRef: rec.sequenceFactRef,
  suggestionsRef: rec.suggestionsRef,
  extraCommentRefs: rec.extraCommentRefs,
  activeScenarios: rec.activeScenarios,
  recommendations: rec.recommendations,
  targetsSnapshot: rec.targetsSnapshot,
  inputsActiveCount: rec.inputsActiveCount,
  foodQualitySummary: rec.foodQualitySummary,
  foodImpactTimeline: rec.foodImpacts.map((fi) => ({
    id: fi.id,
    mealTime: fi.mealTime,
    qualityTier: fi.qualityTier,
    mealSequenceIndex: fi.mealSequenceIndex,
    timestampLocal: fi.timestampLocal,
    personalImpact: fi.personalImpact,
  })),
  dailyContextSummary: {
    evaluationScope: rec.dailyContext.evaluationScope,
    verdictMode: rec.dailyContext.verdictMode,
    timeBindingApplied: rec.dailyContext.timeBindingApplied,
    timeBasis: rec.dailyContext.timeBasis,
    timeOfDay: rec.dailyContext.timeOfDay,
    localTime: rec.dailyContext.localTime,
    timezone: rec.dailyContext.timezone,
    loggedMealsCount: rec.dailyContext.loggedMealsCount,
    isFirstMealOfDay: rec.dailyContext.isFirstMealOfDay,
    isEarlyInDay: rec.dailyContext.isEarlyInDay,
    suppressDayVerdict: rec.dailyContext.suppressDayVerdict,
    targetsConfigured: rec.dailyContext.targetsConfigured,
    remainingCalories: rec.dailyContext.remainingCalories,
    remainingMacros: rec.dailyContext.remainingMacros,
    remainingBudgetRatio: rec.dailyContext.remainingBudgetRatio,
    budgetState: rec.dailyContext.budgetState,
    expectedRemainingMeals: rec.dailyContext.expectedRemainingMeals,
    appliedConflictPrecedence: rec.dailyContext.appliedConflictPrecedence,
    appliedPrecedenceOrder: rec.dailyContext.appliedPrecedenceOrder,
    suppressedCaveats: rec.dailyContext.suppressedCaveats,
    dataGapsSummary: rec.dailyContext.dataGapsSummary,
    sourceBasisCaveats: rec.dailyContext.sourceBasisCaveats,
    signalCounts: rec.dailyContext.signalCounts,
    stateFlags: rec.dailyContext.stateFlags,
    unmappedInputs: rec.dailyContext.unmappedInputs,
    pacingStatus: rec.dailyContext.mealTimeline.pacingStatus,
    spacingPattern: rec.dailyContext.mealTimeline.spacingPattern,
    dayFitDelta: rec.dailyContext.mealTimeline.dayFitDelta,
    dayFitAdjusted: rec.dailyContext.mealTimeline.dayFitAdjusted,
  },
  diagnosticsSummary: {
    evaluationScope: rec.diagnostics.evaluationScope,
    verdictMode: rec.diagnostics.verdictMode,
    timeBindingApplied: rec.diagnostics.timeBindingApplied,
    budgetState: rec.diagnostics.budgetState,
    groundingStatus: rec.diagnostics.groundingStatus,
    lookupFailureCount: rec.diagnostics.lookupFailureCount,
    unverifiedItemsCount: rec.diagnostics.unverifiedItemsCount,
    conflictPrecedence: rec.diagnostics.conflictPrecedence,
    appliedPrecedenceOrder: rec.diagnostics.appliedPrecedenceOrder,
    dayFitDelta: rec.diagnostics.dayFitDelta,
    unmappedInputs: rec.diagnostics.unmappedInputs,
    surfaceScope: rec.diagnostics.surfaceScope,
  },
  stateSummary: rec.stateSummary,
  historyInsights: rec.historyInsights,
  liveMealContext: rec.liveMealContext,
});

const buildScenarios = (): [string, () => RecommendationEngineInput, string?][] => [
  [
    "empty_verified_morning",
    () =>
      buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T08:00:00Z`),
        waterMl: 0,
      }),
  ],
  [
    "empty_unverified_now_null",
    () =>
      buildInput(undefined, {
        now: null,
        waterMl: 0,
        omitDailyLogs: true,
      }),
  ],
  [
    "empty_past_day",
    () =>
      buildInput(undefined, {
        date: "2026-12-10",
        now: new Date(`${FIXED_DATE}T12:00:00Z`),
        waterMl: 0,
      }),
  ],
  [
    "empty_invalid_timezone",
    () =>
      buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T10:00:00Z`),
        timezone: "Invalid/Zone_Name",
        waterMl: 0,
      }),
  ],
  [
    "water_only_normal",
    () =>
      buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T14:00:00Z`),
        waterMl: 1200,
      }),
  ],
  [
    "water_only_overhydration",
    () =>
      buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T14:00:00Z`),
        waterMl: 5100,
      }),
  ],
  [
    "supplements_only",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Supplements] = [
        makeFood({
          id: "supp-d3",
          name: "Vitamin D3 Supplement",
          energy: 0,
          protein: 0,
          carbohydrate: 0,
          total_fat: 0,
          vitamin_d: 25,
        }),
      ];
      return buildInput(undefined, { meals, waterMl: 0 });
    },
  ],
  [
    "recovery_only_poor_sleep_stress",
    () =>
      buildInput(
        (s) => {
          const log = s.weeklySchedule.friday.executionLog;
          log.sleepHours = 5.2;
          log.sleepQuality = 2;
          log.wakeFeeling = "fatigued";
          log.energyLevel = 2;
          log.stateTags = ["poor_sleep", "high_stress", "low_energy"];
        },
        { waterMl: 0 },
      ),
  ],
  [
    "non_meal_partial_water_and_sleep",
    () =>
      buildInput(
        (s) => {
          s.weeklySchedule.friday.executionLog.sleepHours = 7.5;
        },
        { waterMl: 600 },
      ),
  ],
  [
    "single_whole_breakfast_first_meal_leniency",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "bf-oats",
          name: "Oats with berries",
          energy: 360,
          protein: 14,
          carbohydrate: 58,
          total_fat: 7,
          fiber_total: 9,
          loggedAt: `${FIXED_DATE}T08:15:00Z`,
        }),
      ];
      return buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T09:00:00Z`),
        meals,
        waterMl: 700,
      });
    },
  ],
  [
    "single_heavy_late_night_meal_overrides_leniency",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Dinner] = [
        makeFood({
          id: "dn-heavy",
          name: "Late pasta cream",
          energy: 920,
          protein: 28,
          carbohydrate: 95,
          total_fat: 38,
          fatty_acids: 16,
          consumedAt: `${FIXED_DATE}T23:10:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.goal = "cut";
        },
        {
          now: new Date(`${FIXED_DATE}T23:20:00Z`),
          meals,
          waterMl: 1800,
        },
      );
    },
  ],
  [
    "single_meal_over_budget_suppresses_whole_halo",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "ln-huge-whole",
          name: "Salmon quinoa bowl",
          energy: 2700,
          protein: 110,
          carbohydrate: 220,
          total_fat: 120,
          fiber_total: 25,
          potassium: 2800,
          loggedAt: `${FIXED_DATE}T12:30:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.goal = "cut";
        },
        {
          now: new Date(`${FIXED_DATE}T13:00:00Z`),
          meals,
          waterMl: 1000,
          referenceLookup: () => ({
            lookupStatus: "verified",
            novaGroup: 1,
            sourceName: "USDA Foundation",
            sourceNoteKey: "aiRecommendation.lookup.verifiedNote",
            isContextDependent: false,
            dataType: "foundation",
            ingredientsInspected: true,
            ingredientCompleteness: "complete",
            preparationOrigin: "whole_or_minimal",
            recordGroundingStatus: "verified_item",
            groundingStatus: "verified",
          }),
        },
      );
    },
  ],
  [
    "full_day_balanced_three_meals",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "bf-1",
          name: "Eggs and oats",
          energy: 520,
          protein: 32,
          carbohydrate: 54,
          total_fat: 16,
          fiber_total: 8,
          loggedAt: `${FIXED_DATE}T08:00:00Z`,
        }),
      ];
      meals[MealTime.Lunch] = [
        makeFood({
          id: "ln-1",
          name: "Chicken rice salad",
          energy: 680,
          protein: 52,
          carbohydrate: 72,
          total_fat: 16,
          fiber_total: 10,
          potassium: 1200,
          loggedAt: `${FIXED_DATE}T13:00:00Z`,
        }),
      ];
      meals[MealTime.Dinner] = [
        makeFood({
          id: "dn-1",
          name: "Grilled salmon veggies",
          energy: 620,
          protein: 45,
          carbohydrate: 46,
          total_fat: 24,
          fiber_total: 9,
          potassium: 1400,
          loggedAt: `${FIXED_DATE}T19:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.weeklySchedule.friday.executionLog.sleepHours = 8;
        },
        {
          now: new Date(`${FIXED_DATE}T20:00:00Z`),
          meals,
          waterMl: 2500,
        },
      );
    },
  ],
  [
    "clustered_meals_and_front_loaded",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "bf-c",
          name: "Big breakfast",
          energy: 950,
          protein: 45,
          carbohydrate: 110,
          total_fat: 35,
          loggedAt: `${FIXED_DATE}T10:00:00Z`,
        }),
      ];
      meals[MealTime.Lunch] = [
        makeFood({
          id: "ln-c",
          name: "Second big meal",
          energy: 900,
          protein: 42,
          carbohydrate: 95,
          total_fat: 34,
          loggedAt: `${FIXED_DATE}T10:45:00Z`,
        }),
      ];
      return buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T11:30:00Z`),
        meals,
        waterMl: 600,
      });
    },
  ],
  [
    "long_gap_meals_and_late_low_budget",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "bf-g",
          name: "Early meal",
          energy: 900,
          protein: 45,
          carbohydrate: 100,
          total_fat: 32,
          loggedAt: `${FIXED_DATE}T07:00:00Z`,
        }),
      ];
      meals[MealTime.Dinner] = [
        makeFood({
          id: "dn-g",
          name: "Late meal",
          energy: 1100,
          protein: 50,
          carbohydrate: 115,
          total_fat: 40,
          loggedAt: `${FIXED_DATE}T18:30:00Z`,
        }),
      ];
      return buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T19:00:00Z`),
        meals,
        waterMl: 1200,
      });
    },
  ],
  [
    "off_day_mode_pauses_calorie_surplus_alert",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "ln-off",
          name: "Feast lunch",
          energy: 2900,
          protein: 90,
          carbohydrate: 300,
          total_fat: 120,
          loggedAt: `${FIXED_DATE}T13:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.goal = "cut";
        },
        {
          meals,
          waterMl: 1500,
          liveMealContext: {
            offDayMode: true,
            mealsLoggedCount: 1,
            remainingCalories: 0,
            activeMealSlot: MealTime.Dinner,
          } as unknown as RecommendationEngineInput["liveMealContext"],
        },
      );
    },
  ],
  [
    "severe_undereating_evening_diabetes",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "ln-tiny",
          name: "Light soup",
          energy: 320,
          protein: 15,
          carbohydrate: 35,
          total_fat: 10,
          sugars_total: 12,
          loggedAt: `${FIXED_DATE}T13:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.healthConditions = "type 2 diabetes";
        },
        {
          now: new Date(`${FIXED_DATE}T20:30:00Z`),
          meals,
          waterMl: 1400,
        },
      );
    },
  ],
  [
    "over_protein_kidney_caution",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "ln-pro",
          name: "Double chicken steak",
          energy: 1400,
          protein: 260,
          carbohydrate: 20,
          total_fat: 30,
          sodium: 2600,
          loggedAt: `${FIXED_DATE}T13:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.healthConditions = "chronic kidney disease, hypertension";
        },
        { meals, waterMl: 1800 },
      );
    },
  ],
  [
    "ultra_processed_high_sugar_sat_alcohol",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "upf-1",
          name: "Fast food soda combo",
          energy: 900,
          protein: 20,
          carbohydrate: 110,
          total_fat: 42,
          fatty_acids: 18,
          sugars_total: 52,
          fiber_total: 1,
          sodium: 2900,
          caffeine: 480,
          alcohol: 18,
          loggedAt: `${FIXED_DATE}T13:00:00Z`,
        }),
        makeFood({
          id: "upf-2",
          name: "Packaged chips",
          energy: 420,
          protein: 5,
          carbohydrate: 45,
          total_fat: 25,
          fatty_acids: 10,
          fiber_total: 1,
          sodium: 700,
          loggedAt: `${FIXED_DATE}T15:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.healthConditions = "dyslipidemia";
        },
        {
          now: new Date(`${FIXED_DATE}T17:30:00Z`),
          meals,
          waterMl: 500,
          referenceLookup: () => ({
            lookupStatus: "verified",
            novaGroup: 4,
            sourceName: "Open Food Facts",
            sourceNoteKey: "aiRecommendation.lookup.verifiedNote",
            isContextDependent: false,
            dataType: "branded",
            ingredientsInspected: true,
            ingredientCompleteness: "complete",
            preparationOrigin: "commercial_ultra_processed",
            recordGroundingStatus: "verified_item",
            groundingStatus: "verified",
          }),
        },
      );
    },
  ],
  [
    "sport_endurance_long_session",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "sp-1",
          name: "Toast jam",
          energy: 300,
          protein: 8,
          carbohydrate: 58,
          total_fat: 4,
          loggedAt: `${FIXED_DATE}T07:30:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.weeklySchedule.friday.hasTraining = true;
          s.weeklySchedule.friday.sportType = "running";
          s.weeklySchedule.friday.trainingDurationMinutes = 75;
          s.weeklySchedule.friday.workoutTiming = "afternoon";
          s.weeklySchedule.friday.exertionTier = "high";
        },
        {
          now: new Date(`${FIXED_DATE}T11:00:00Z`),
          meals,
          waterMl: 700,
        },
      );
    },
  ],
  [
    "sport_missed_workout",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({ id: "m-1", name: "Wrap", energy: 450, protein: 25 }),
      ];
      return buildInput(
        (s) => {
          s.weeklySchedule.friday.hasTraining = true;
          s.weeklySchedule.friday.sportType = "gym";
          s.weeklySchedule.friday.executionLog.adherenceStatus = "missed";
        },
        { meals, waterMl: 1000 },
      );
    },
  ],
  [
    "sport_resistance_pre_workout",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({ id: "res-1", name: "Banana yogurt", energy: 280, protein: 16 }),
      ];
      return buildInput(
        (s) => {
          s.weeklySchedule.friday.hasTraining = true;
          s.weeklySchedule.friday.sportType = "weightlifting";
          s.weeklySchedule.friday.workoutTiming = "evening";
          s.weeklySchedule.friday.trainingDurationMinutes = 60;
        },
        { now: new Date(`${FIXED_DATE}T12:00:00Z`), meals, waterMl: 1200 },
      );
    },
  ],
  [
    "pregnant_cut_caffeine_alcohol_clinical",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "preg-1",
          name: "Espresso pastry wine",
          energy: 420,
          protein: 10,
          carbohydrate: 50,
          total_fat: 18,
          caffeine: 260,
          alcohol: 10,
          loggedAt: `${FIXED_DATE}T08:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.sex = "female";
          s.profile.physiologicalStatus = "pregnant";
          s.profile.goal = "cut";
        },
        { now: new Date(`${FIXED_DATE}T10:00:00Z`), meals, waterMl: 900 },
      );
    },
  ],
  [
    "teen_cut_plant_based_minimal_sun",
    () =>
      buildInput(
        (s) => {
          s.profile.age = 16;
          s.profile.goal = "cut";
          s.profile.sunExposure = "minimal";
          s.profile.foodSources = {
            ...s.profile.foodSources,
            dietaryPattern: "vegan",
          };
        },
        { waterMl: 800 },
      ),
  ],
  [
    "comprehensive_clinical_medications_pack",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "clin-gf",
          name: "Grapefruit and wheat bread",
          energy: 350,
          protein: 12,
          carbohydrate: 65,
          total_fat: 4,
          loggedAt: `${FIXED_DATE}T13:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.age = 68;
          s.profile.goal = "cut";
          s.profile.goalPace = "aggressive";
          s.profile.healthConditions =
            "heart failure, kidney stones, anemia, gout, gerd, pcos, fatty liver, celiac, lactose intolerance, osteoporosis, migraine, gallbladder, hypothyroidism, vitamin d deficiency";
          s.profile.medications =
            "warfarin, semaglutide, statin, prednisone, omeprazole, amoxicillin";
          s.auditLog = [
            {
              id: "audit-p1-1",
              code: "P1_SAFETY_CHECK",
              precedence: "P1",
              status: "needs_confirmation",
              messageKey: "aiRecommendation.recs.conflictNeedsConfirmationBody",
              detail: "Safety check requires user confirmation",
              parserVersion: "1.0.0",
              timestamp: `${FIXED_DATE}T12:00:00Z`,
            },
          ];
        },
        { meals, waterMl: 1100 },
      );
    },
  ],
  [
    "ramadan_legacy_regex_semantic_disabled",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Dinner] = [
        makeFood({
          id: "ram-1",
          name: "Iftar meal",
          energy: 850,
          protein: 45,
          carbohydrate: 90,
          total_fat: 30,
          loggedAt: `${FIXED_DATE}T19:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.semanticParsingEnabled = false;
          s.weeklySchedule.friday.executionLog.mealTimingNotes =
            "ramadan iftar and night shift, heavy late dinner";
          s.weeklySchedule.friday.executionLog.headachesOrSymptoms =
            "mild dizziness and dry mouth dehydration";
        },
        { now: new Date(`${FIXED_DATE}T21:00:00Z`), meals, waterMl: 1000 },
      );
    },
  ],
  [
    "history_patterns_processed_share",
    () =>
      buildInput(undefined, {
        foodHistory: [
          {
            id: "h1",
            name: "Instant noodles",
            day: "2026-12-17",
            timestamp: "2026-12-17T12:00:00Z",
            calories: 450,
            protein: 10,
            carbs: 60,
            fat: 18,
            categoryId: 1,
          } as unknown as FoodLogHistoryEntry,
          {
            id: "h2",
            name: "Chips",
            day: "2026-12-16",
            timestamp: "2026-12-16T15:00:00Z",
            calories: 320,
            protein: 4,
            carbs: 35,
            fat: 19,
            categoryId: 2,
          } as unknown as FoodLogHistoryEntry,
          {
            id: "h3",
            name: "Soda",
            day: "2026-12-16",
            timestamp: "2026-12-16T16:00:00Z",
            calories: 200,
            protein: 0,
            carbs: 50,
            fat: 0,
            categoryId: 3,
          } as unknown as FoodLogHistoryEntry,
        ],
        waterMl: 1200,
      }),
  ],
  [
    "unconfigured_targets_qualitative",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "unc-1",
          name: "Eggs",
          energy: 280,
          protein: 20,
          carbohydrate: 4,
          total_fat: 18,
          loggedAt: `${FIXED_DATE}T08:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.weightKg = 0;
          s.profile.heightCm = 0;
        },
        { meals, waterMl: 500 },
      );
    },
  ],
  [
    "arabic_locale_output_parity",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "ar-1",
          name: "Foul medames",
          name_ar: "فول مدمس",
          energy: 420,
          protein: 20,
          carbohydrate: 58,
          total_fat: 10,
          fiber_total: 12,
          loggedAt: `${FIXED_DATE}T08:30:00Z`,
        }),
      ];
      return buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T12:30:00Z`),
        meals,
        waterMl: 900,
      });
    },
    "ar",
  ],
  [
    "slot_timestamp_tie_breaking_and_bulk_under",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "z-item",
          name: "Rice",
          energy: 400,
          protein: 10,
          carbohydrate: 80,
          total_fat: 2,
        }),
        makeFood({
          id: "a-item",
          name: "Chicken",
          energy: 450,
          protein: 50,
          carbohydrate: 5,
          total_fat: 12,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.goal = "bulk";
        },
        {
          now: new Date(`${FIXED_DATE}T20:00:00Z`),
          meals,
          mealTimestamps: {
            [MealTime.Lunch]: `${FIXED_DATE}T13:00:00Z`,
          },
          waterMl: 2000,
        },
      );
    },
  ],
];

describe("recommendationEngine characterization (100% parity lock)", () => {
  for (const [name, factory, lang = "en"] of buildScenarios()) {
    it(`preserves exact output for scenario: ${name}`, () => {
      const rec = generateStructuredAIRecommendation(factory(), lang);
      expect(extractComparableProjection(rec)).toMatchSnapshot();
    });
  }
});
