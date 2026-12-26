import type {
  DayOfWeek,
  IntegratedNutritionPlan,
  NutritionSystemMode,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import type { CapabilityEvaluationResult } from "./capabilities";
import { DAYS_OF_WEEK } from "./energyExpenditure";

// JavaScript Date.getDay(): 0 = Sunday .. 6 = Saturday
const JS_DAY_INDEX_TO_DAY_OF_WEEK: readonly DayOfWeek[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

export const formatLocalDateKey = (date: Date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export interface ActiveDailyTargets {
  tier: NutritionSystemMode;
  targetCalories: number;
  tdeeKcal: number;
  bmrKcal: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number;
  saturatedFatCapGrams: number;
  hydrationTargetMl: number;
  dayOfWeek: DayOfWeek;
  isDayAdjusted: boolean;
}

export interface MealCalorieTargets {
  breakfast: number;
  lunch: number;
  dinner: number;
}

export const parseIsoDateToDayOfWeek = (isoDate?: string): DayOfWeek => {
  if (isoDate && /^\d{4}-\d{2}-\d{2}/.test(isoDate)) {
    const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
    if (
      Number.isFinite(y) &&
      Number.isFinite(m) &&
      Number.isFinite(d) &&
      m >= 1 &&
      m <= 12 &&
      d >= 1 &&
      d <= 31
    ) {
      const localDate = new Date(y, m - 1, d);
      return JS_DAY_INDEX_TO_DAY_OF_WEEK[localDate.getDay()] ?? DAYS_OF_WEEK[0];
    }
  }
  const now = new Date();
  return JS_DAY_INDEX_TO_DAY_OF_WEEK[now.getDay()] ?? DAYS_OF_WEEK[0];
};

export const getDayOfWeekFromIsoDate = parseIsoDateToDayOfWeek;

export const resolveActiveDailyTargets = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  isoDate?: string,
  evaluation?: CapabilityEvaluationResult,
): ActiveDailyTargets => {
  const dayOfWeek = parseIsoDateToDayOfWeek(isoDate);
  const tier = state.systemTier;

  if (tier === "advanced") {
    const dayMacro = plan.macros.days[dayOfWeek];
    const dayEnergy = plan.energy.days[dayOfWeek];
    const userHydration =
      typeof state.profile.dailyWaterTargetMl === "number" &&
      state.profile.dailyWaterTargetMl > 0
        ? state.profile.dailyWaterTargetMl
        : plan.micronutrients.recommendedHydrationMl;
    return {
      tier,
      targetCalories: dayMacro.targetKcal,
      tdeeKcal: dayEnergy.totalDayTdeeKcal,
      bmrKcal: plan.energy.combinedBmrKcal,
      proteinGrams: dayMacro.proteinGrams,
      carbsGrams: dayMacro.carbsGrams,
      fatGrams: dayMacro.fatGrams,
      fiberGrams: dayMacro.fiberGrams,
      saturatedFatCapGrams: plan.macros.fatBreakdown.saturatedCapGrams,
      hydrationTargetMl: userHydration,
      dayOfWeek,
      isDayAdjusted: true,
    };
  }

  if (tier === "recommended") {
    const userHydration =
      typeof state.profile.dailyWaterTargetMl === "number" &&
      state.profile.dailyWaterTargetMl > 0
        ? state.profile.dailyWaterTargetMl
        : plan.recommended.recommendedHydrationMl;
    return {
      tier,
      targetCalories: plan.recommended.targetCalories,
      tdeeKcal: plan.recommended.tdeeKcal,
      bmrKcal: plan.recommended.combinedBmrKcal,
      proteinGrams: plan.recommended.proteinGrams,
      carbsGrams: plan.recommended.carbsGrams,
      fatGrams: plan.recommended.fatGrams,
      fiberGrams: plan.recommended.fiberGrams,
      saturatedFatCapGrams: plan.recommended.saturatedCapGrams,
      hydrationTargetMl: userHydration,
      dayOfWeek,
      isDayAdjusted: false,
    };
  }

  const precisionMacrosUnlocked = Boolean(
    evaluation?.unlockedCapabilities.some(
      (c) => c.id === "precision_macros_and_fiber",
    ),
  );

  const fallbackWater =
    state.profile.dailyWaterTargetMl > 0
      ? state.profile.dailyWaterTargetMl
      : plan.recommended.recommendedHydrationMl;

  let proteinGrams = plan.standard.proteinGrams;
  let carbsGrams = plan.standard.carbsGrams;
  let fatGrams = plan.standard.fatGrams;

  if (precisionMacrosUnlocked) {
    const stdTarget = plan.standard.targetCalories;
    const recTarget = Math.max(1, plan.recommended.targetCalories);
    const scale = stdTarget / recTarget;
    proteinGrams = Math.round(plan.recommended.proteinGrams * scale);
    fatGrams = Math.round(plan.recommended.fatGrams * scale);
    carbsGrams = Math.max(
      0,
      Math.round((stdTarget - proteinGrams * 4 - fatGrams * 9) / 4),
    );
  }

  return {
    tier,
    targetCalories: plan.standard.targetCalories,
    tdeeKcal: plan.standard.tdeeKcal,
    bmrKcal: plan.standard.bmrKcal,
    proteinGrams,
    carbsGrams,
    fatGrams,
    fiberGrams: plan.recommended.fiberGrams,
    saturatedFatCapGrams: plan.recommended.saturatedCapGrams,
    hydrationTargetMl: fallbackWater,
    dayOfWeek,
    isDayAdjusted: false,
  };
};

export const computeMealCalorieTargets = (
  totalCalories: number,
): MealCalorieTargets => {
  const safeTotal =
    typeof totalCalories === "number" &&
    Number.isFinite(totalCalories) &&
    totalCalories > 0
      ? Math.round(totalCalories)
      : 0;
  if (safeTotal <= 0) {
    return { breakfast: 0, lunch: 0, dinner: 0 };
  }
  const breakfast = Math.round(safeTotal * 0.3);
  const lunch = Math.round(safeTotal * 0.4);
  const dinner = Math.max(0, safeTotal - breakfast - lunch);
  return { breakfast, lunch, dinner };
};
