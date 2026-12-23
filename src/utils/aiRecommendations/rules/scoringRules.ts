import type { summarizeFoodQuality } from "../foodQualityAnalyzer";
import type {
  AdvisorTimeOfDay,
  BudgetState,
  MealPacingStatus,
  MealSpacingPattern,
  TargetsSnapshot,
  TimeOfDayPhase,
} from "../types";
import type { NutritionGoal } from "@/src/types/nutritionSystem";

export interface ScoreBreakdownParams {
  timeOfDayPhase: TimeOfDayPhase;
  timeOfDay: AdvisorTimeOfDay;
  timeBindingApplied: boolean;
  targets: TargetsSnapshot;
  budgetState: BudgetState;
  remainingBudgetRatio: number | null;
  expectedRemainingMeals: number;
  isFirstMealOfDay: boolean;
  lateMealCalories: number;
  lateMealFat: number;
  userGoal: NutritionGoal;
  eveningWorkout: boolean;
  giRefluxOrIbs: boolean;
  nightShift: boolean;
  ramadanFasting: boolean;
  heavyLateDinnerNote: boolean;
  foodCount: number;
  foodSummary: ReturnType<typeof summarizeFoodQuality>;
  micronutrientItemsCount: number;
  microOptimalCount: number;
  microAttentionLow: number;
  microCriticalLow: number;
  microCriticalHigh: number;
  waterTargetMl: number;
  waterConsumedMl: number;
  dailySweatMinutes: number;
  sleepHours: number | null;
  sleepQuality: number | null;
  poorSleep: boolean;
  lateCaffeine: boolean;
  highStress: boolean;
  missedTraining: boolean;
  hypertension: boolean;
  dyslipidemia: boolean;
  diabetesOrIR: boolean;
  spacingPattern: MealSpacingPattern;
  pacingStatus: MealPacingStatus;
}

export interface ScoringRule<TCtx> {
  id: string;
  when: (ctx: TCtx) => boolean;
  delta: number | ((ctx: TCtx) => number);
}

export interface ScoringRuleGroup<TCtx> {
  id: string;
  mode: "all" | "first_match";
  rules: readonly ScoringRule<TCtx>[];
}

export interface FoodQualityRuleContext {
  foodSummary: ReturnType<typeof summarizeFoodQuality>;
  caloriesConsumed: number;
  hypertension: boolean;
  dyslipidemia: boolean;
  diabetesOrIR: boolean;
  sodiumCeiling: number;
}

export interface RecoveryRuleContext {
  params: ScoreBreakdownParams;
  isTrueLateHeavyMeal: boolean;
}

export const PILLAR_WEIGHTS = Object.freeze({
  macroAlignment: 0.26,
  foodQuality: 0.28,
  hydration: 0.16,
  micronutrients: 0.14,
  recoveryAndTiming: 0.16,
});

export const MACRO_PACING_PENALTY: Partial<Record<MealPacingStatus, number>> = {
  front_loaded: -1.1,
  late_low_budget: -1.2,
};

export const SPACING_RECOVERY_PENALTY: Partial<
  Record<MealSpacingPattern, number>
> = {
  clustered: -0.8,
  long_gap: -0.6,
};

export const FOOD_QUALITY_RULE_GROUPS: readonly ScoringRuleGroup<FoodQualityRuleContext>[] = [
  {
    id: "additive_quality_signals",
    mode: "all",
    rules: [
      {
        id: "ultra_processed_multiple",
        when: (c) => c.foodSummary.ultraProcessedCount >= 2,
        delta: -1.0,
      },
      {
        id: "trans_fat_present",
        when: (c) => c.foodSummary.transFatGrams >= 0.5,
        delta: -1.5,
      },
      {
        id: "omega3_bonus",
        when: (c) => c.foodSummary.omega3G >= 0.5,
        delta: 0.4,
      },
      {
        id: "potassium_bonus",
        when: (c) => c.foodSummary.potassiumMg >= 2500,
        delta: 0.4,
      },
      {
        id: "alcohol_penalty",
        when: (c) => c.foodSummary.alcoholG > 0,
        delta: -1.0,
      },
    ],
  },
  {
    id: "free_sugar_bands",
    mode: "first_match",
    rules: [
      {
        id: "sugar_very_high",
        when: (c) => c.foodSummary.freeSugarPctOfEnergy >= 18,
        delta: -2.0,
      },
      {
        id: "sugar_high",
        when: (c) => c.foodSummary.freeSugarPctOfEnergy >= 10,
        delta: -1.2,
      },
      {
        id: "sugar_diabetes_caution",
        when: (c) => c.diabetesOrIR && c.foodSummary.freeSugarPctOfEnergy >= 6,
        delta: -0.9,
      },
    ],
  },
  {
    id: "saturated_fat_bands",
    mode: "first_match",
    rules: [
      {
        id: "sat_fat_very_high",
        when: (c) => c.foodSummary.satFatPctOfEnergy >= 14,
        delta: -1.6,
      },
      {
        id: "sat_fat_high",
        when: (c) => c.foodSummary.satFatPctOfEnergy >= 10,
        delta: -0.9,
      },
      {
        id: "sat_fat_dyslipidemia_caution",
        when: (c) => c.dyslipidemia && c.foodSummary.satFatPctOfEnergy >= 6.5,
        delta: -0.8,
      },
    ],
  },
  {
    id: "sodium_bands",
    mode: "first_match",
    rules: [
      {
        id: "sodium_very_high",
        when: (c) => c.foodSummary.sodiumMg > c.sodiumCeiling * 1.35,
        delta: -1.6,
      },
      {
        id: "sodium_above_ceiling",
        when: (c) => c.foodSummary.sodiumMg > c.sodiumCeiling,
        delta: -0.9,
      },
    ],
  },
  {
    id: "fiber_density_bands",
    mode: "first_match",
    rules: [
      {
        id: "fiber_optimal",
        when: (c) => c.foodSummary.fiberPer1000Kcal >= 14,
        delta: 1.0,
      },
      {
        id: "fiber_moderate",
        when: (c) => c.foodSummary.fiberPer1000Kcal >= 9,
        delta: 0.4,
      },
      {
        id: "fiber_low",
        when: (c) =>
          c.caloriesConsumed >= 500 && c.foodSummary.fiberPer1000Kcal < 5,
        delta: -0.9,
      },
    ],
  },
];

export const RECOVERY_RULE_GROUPS: readonly ScoringRuleGroup<RecoveryRuleContext>[] = [
  {
    id: "sleep_bands",
    mode: "first_match",
    rules: [
      {
        id: "sleep_poor_or_short",
        when: (c) =>
          c.params.poorSleep ||
          (c.params.sleepHours !== null && c.params.sleepHours < 6.5),
        delta: -2.2,
      },
      {
        id: "sleep_optimal",
        when: (c) =>
          c.params.sleepHours !== null &&
          c.params.sleepHours >= 7 &&
          c.params.sleepHours <= 9.5,
        delta: 0.7,
      },
    ],
  },
  {
    id: "recovery_additive_signals",
    mode: "all",
    rules: [
      {
        id: "late_caffeine",
        when: (c) => c.params.lateCaffeine,
        delta: -1.8,
      },
      {
        id: "caffeine_above_limit",
        when: (c) => c.params.targets.caffeineMg > c.params.targets.caffeineLimitMg,
        delta: -1.6,
      },
      {
        id: "high_stress",
        when: (c) => c.params.highStress,
        delta: -0.9,
      },
      {
        id: "missed_training",
        when: (c) => c.params.missedTraining,
        delta: -0.6,
      },
      {
        id: "spacing_penalty",
        when: (c) => c.params.spacingPattern in SPACING_RECOVERY_PENALTY,
        delta: (c) => SPACING_RECOVERY_PENALTY[c.params.spacingPattern] ?? 0,
      },
      {
        id: "late_low_budget_pacing",
        when: (c) => c.params.pacingStatus === "late_low_budget",
        delta: -1.0,
      },
    ],
  },
  {
    id: "late_heavy_meal_bands",
    mode: "first_match",
    rules: [
      {
        id: "late_heavy_post_evening_workout",
        when: (c) =>
          c.isTrueLateHeavyMeal &&
          c.params.eveningWorkout &&
          c.params.lateMealFat < 28 &&
          !c.params.giRefluxOrIbs &&
          !c.params.poorSleep,
        delta: -0.5,
      },
      {
        id: "late_heavy_sensitive_context",
        when: (c) =>
          c.isTrueLateHeavyMeal &&
          (c.params.giRefluxOrIbs ||
            c.params.poorSleep ||
            c.params.userGoal === "cut"),
        delta: -1.5,
      },
      {
        id: "late_heavy_default",
        when: (c) => c.isTrueLateHeavyMeal,
        delta: -1.2,
      },
    ],
  },
];
