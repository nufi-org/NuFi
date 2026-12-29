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

const ISO_DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/;

interface IsoDateParts {
  year: number;
  month: number;
  day: number;
}

const areValidDateParts = ({ year, month, day }: IsoDateParts): boolean => {
  if (![year, month, day].every((value) => Number.isFinite(value))) return false;
  if (month < 1 || month > 12) return false;
  return day >= 1 && day <= 31;
};

const parseIsoDateParts = (isoDate?: string): IsoDateParts | null => {
  if (!isoDate || !ISO_DATE_PREFIX.test(isoDate)) return null;
  const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
  const parts = { year, month, day };
  return areValidDateParts(parts) ? parts : null;
};

const dayOfWeekFromDate = (date: Date): DayOfWeek =>
  JS_DAY_INDEX_TO_DAY_OF_WEEK[date.getDay()] ?? DAYS_OF_WEEK[0];

export const parseIsoDateToDayOfWeek = (isoDate?: string): DayOfWeek => {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) return dayOfWeekFromDate(new Date());
  return dayOfWeekFromDate(new Date(parts.year, parts.month - 1, parts.day));
};

export const getDayOfWeekFromIsoDate = parseIsoDateToDayOfWeek;

const resolveConfiguredHydration = (
  state: NutritionSystemState,
  fallbackMl: number,
): number => {
  const configured = state.profile.dailyWaterTargetMl;
  return typeof configured === "number" && configured > 0 ? configured : fallbackMl;
};

const resolveAdvancedTargets = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  dayOfWeek: DayOfWeek,
): ActiveDailyTargets => {
  const dayMacro = plan.macros.days[dayOfWeek];
  const dayEnergy = plan.energy.days[dayOfWeek];
  return {
    tier: "advanced",
    targetCalories: dayMacro.targetKcal,
    tdeeKcal: dayEnergy.totalDayTdeeKcal,
    bmrKcal: plan.energy.combinedBmrKcal,
    proteinGrams: dayMacro.proteinGrams,
    carbsGrams: dayMacro.carbsGrams,
    fatGrams: dayMacro.fatGrams,
    fiberGrams: dayMacro.fiberGrams,
    saturatedFatCapGrams: plan.macros.fatBreakdown.saturatedCapGrams,
    hydrationTargetMl: resolveConfiguredHydration(
      state,
      plan.micronutrients.recommendedHydrationMl,
    ),
    dayOfWeek,
    isDayAdjusted: true,
  };
};

const resolveRecommendedTargets = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  dayOfWeek: DayOfWeek,
): ActiveDailyTargets => ({
  tier: "recommended",
  targetCalories: plan.recommended.targetCalories,
  tdeeKcal: plan.recommended.tdeeKcal,
  bmrKcal: plan.recommended.combinedBmrKcal,
  proteinGrams: plan.recommended.proteinGrams,
  carbsGrams: plan.recommended.carbsGrams,
  fatGrams: plan.recommended.fatGrams,
  fiberGrams: plan.recommended.fiberGrams,
  saturatedFatCapGrams: plan.recommended.saturatedCapGrams,
  hydrationTargetMl: resolveConfiguredHydration(
    state,
    plan.recommended.recommendedHydrationMl,
  ),
  dayOfWeek,
  isDayAdjusted: false,
});

const hasPrecisionMacrosCapability = (
  evaluation?: CapabilityEvaluationResult,
): boolean =>
  Boolean(
    evaluation?.unlockedCapabilities.some(
      (capability) => capability.id === "precision_macros_and_fiber",
    ),
  );

const resolveStandardMacros = (
  plan: IntegratedNutritionPlan,
  precisionMacrosUnlocked: boolean,
): Pick<ActiveDailyTargets, "proteinGrams" | "carbsGrams" | "fatGrams"> => {
  if (!precisionMacrosUnlocked) {
    return {
      proteinGrams: plan.standard.proteinGrams,
      carbsGrams: plan.standard.carbsGrams,
      fatGrams: plan.standard.fatGrams,
    };
  }
  const stdTarget = plan.standard.targetCalories;
  const recTarget = Math.max(1, plan.recommended.targetCalories);
  const scale = stdTarget / recTarget;
  const proteinGrams = Math.round(plan.recommended.proteinGrams * scale);
  const fatGrams = Math.round(plan.recommended.fatGrams * scale);
  const carbsGrams = Math.max(
    0,
    Math.round((stdTarget - proteinGrams * 4 - fatGrams * 9) / 4),
  );
  return { proteinGrams, carbsGrams, fatGrams };
};

export const resolveActiveDailyTargets = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  isoDate?: string,
  evaluation?: CapabilityEvaluationResult,
): ActiveDailyTargets => {
  const dayOfWeek = parseIsoDateToDayOfWeek(isoDate);
  const tier = state.systemTier;
  if (tier === "advanced") {
    return resolveAdvancedTargets(state, plan, dayOfWeek);
  }
  if (tier === "recommended") {
    return resolveRecommendedTargets(state, plan, dayOfWeek);
  }
  const precisionMacrosUnlocked = hasPrecisionMacrosCapability(evaluation);
  const macros = resolveStandardMacros(plan, precisionMacrosUnlocked);
  const hydrationTargetMl =
    state.profile.dailyWaterTargetMl > 0
      ? state.profile.dailyWaterTargetMl
      : plan.recommended.recommendedHydrationMl;
  return {
    tier,
    targetCalories: plan.standard.targetCalories,
    tdeeKcal: plan.standard.tdeeKcal,
    bmrKcal: plan.standard.bmrKcal,
    ...macros,
    fiberGrams: plan.recommended.fiberGrams,
    saturatedFatCapGrams: plan.recommended.saturatedCapGrams,
    hydrationTargetMl,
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
