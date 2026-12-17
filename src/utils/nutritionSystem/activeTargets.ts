import type {
  DayOfWeek,
  IntegratedNutritionPlan,
  NutritionSystemMode,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import type { CapabilityEvaluationResult } from "./capabilities";
import { DAYS_OF_WEEK } from "./energyExpenditure";

const JS_DAY_TO_DAY_OF_WEEK: readonly DayOfWeek[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

const ISO_DAY_REGEX = /^\d{4}-\d{2}-\d{2}/;

export const formatLocalDateKey = (date: Date = new Date()): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const getDayOfWeekFromIsoDate = (isoDate?: string): DayOfWeek => {
  if (isoDate && ISO_DAY_REGEX.test(isoDate)) {
    const [year, month, day] = isoDate.slice(0, 10).split("-").map(Number);
    const parsed = new Date(year, month - 1, day);
    if (
      !Number.isNaN(parsed.getTime()) &&
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return JS_DAY_TO_DAY_OF_WEEK[parsed.getDay()];
    }
  }
  return JS_DAY_TO_DAY_OF_WEEK[new Date().getDay()];
};

export interface ActiveDailyNutritionTargets {
  tier: NutritionSystemMode;
  dateKey: string;
  dayOfWeek: DayOfWeek;
  isDayAdjusted: boolean;
  bmrKcal: number;
  tdeeKcal: number;
  weeklyAvgTdeeKcal: number;
  targetCalories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  fiberGrams: number;
  saturatedFatCapGrams: number;
  hydrationTargetMl: number;
  recommendedHydrationMl: number;
  hasTrainingDay: boolean;
}

export const resolveActiveDailyTargets = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  dateIso?: string,
  evaluation?: Pick<CapabilityEvaluationResult, "unlockedCapabilities">,
): ActiveDailyNutritionTargets => {
  const resolvedDate =
    dateIso && ISO_DAY_REGEX.test(dateIso)
      ? dateIso.slice(0, 10)
      : formatLocalDateKey(new Date());
  const dayOfWeek = getDayOfWeekFromIsoDate(resolvedDate);
  const tier = state.systemTier;

  const unlockedSet = new Set(
    (evaluation?.unlockedCapabilities ?? []).map((item) => item.id),
  );
  const hydrationUnlocked =
    tier !== "standard" || unlockedSet.has("hydration_and_bioavailability");

  const hydrationTargetMl =
    tier === "recommended"
      ? plan.recommended.recommendedHydrationMl
      : tier === "advanced"
        ? plan.micronutrients.recommendedHydrationMl
        : hydrationUnlocked
          ? plan.recommended.recommendedHydrationMl
          : state.profile.dailyWaterTargetMl > 0
            ? state.profile.dailyWaterTargetMl
            : plan.recommended.recommendedHydrationMl;

  if (tier === "recommended") {
    return {
      tier,
      dateKey: resolvedDate,
      dayOfWeek,
      isDayAdjusted: false,
      bmrKcal: plan.recommended.combinedBmrKcal,
      tdeeKcal: plan.recommended.tdeeKcal,
      weeklyAvgTdeeKcal: plan.recommended.tdeeKcal,
      targetCalories: plan.recommended.targetCalories,
      proteinGrams: plan.recommended.proteinGrams,
      carbsGrams: plan.recommended.carbsGrams,
      fatGrams: plan.recommended.fatGrams,
      fiberGrams: plan.recommended.fiberGrams,
      saturatedFatCapGrams: plan.recommended.saturatedCapGrams,
      hydrationTargetMl,
      recommendedHydrationMl: plan.recommended.recommendedHydrationMl,
      hasTrainingDay: state.profile.doesExercise,
    };
  }

  if (tier === "advanced") {
    const dayMacro =
      plan.macros.days[dayOfWeek] ?? plan.macros.days[DAYS_OF_WEEK[0]];
    const dayEnergy =
      plan.energy.days[dayOfWeek] ?? plan.energy.days[DAYS_OF_WEEK[0]];
    const scheduleEntry =
      state.weeklySchedule[dayOfWeek] ?? state.weeklySchedule[DAYS_OF_WEEK[0]];

    return {
      tier,
      dateKey: resolvedDate,
      dayOfWeek,
      isDayAdjusted: true,
      bmrKcal: plan.energy.combinedBmrKcal,
      tdeeKcal: dayEnergy?.totalDayTdeeKcal ?? plan.energy.weeklyAverageTdeeKcal,
      weeklyAvgTdeeKcal: plan.energy.weeklyAverageTdeeKcal,
      targetCalories: dayMacro?.targetKcal ?? plan.macros.weeklyAverageTargetKcal,
      proteinGrams: dayMacro?.proteinGrams ?? plan.macros.proteinGramsPerDay,
      carbsGrams: dayMacro?.carbsGrams ?? plan.macros.weeklyAverageCarbsGrams,
      fatGrams: dayMacro?.fatGrams ?? plan.macros.fatBreakdown.totalGrams,
      fiberGrams: dayMacro?.fiberGrams ?? plan.macros.fiberTargetGrams,
      saturatedFatCapGrams: plan.macros.fatBreakdown.saturatedCapGrams,
      hydrationTargetMl,
      recommendedHydrationMl: plan.micronutrients.recommendedHydrationMl,
      hasTrainingDay: Boolean(scheduleEntry?.hasTraining),
    };
  }

  return {
    tier: "standard",
    dateKey: resolvedDate,
    dayOfWeek,
    isDayAdjusted: false,
    bmrKcal: plan.standard.bmrKcal,
    tdeeKcal: plan.standard.tdeeKcal,
    weeklyAvgTdeeKcal: plan.standard.tdeeKcal,
    targetCalories: plan.standard.targetCalories,
    proteinGrams: plan.standard.proteinGrams,
    carbsGrams: plan.standard.carbsGrams,
    fatGrams: plan.standard.fatGrams,
    fiberGrams: plan.recommended.fiberGrams,
    saturatedFatCapGrams: plan.macros.fatBreakdown.saturatedCapGrams,
    hydrationTargetMl,
    recommendedHydrationMl: plan.recommended.recommendedHydrationMl,
    hasTrainingDay: state.profile.doesExercise,
  };
};

export const computeMealCalorieTargets = (dailyTargetCalories: number) => {
  const safeCalories = Math.max(0, Math.round(dailyTargetCalories));
  return {
    breakfast: Math.round(safeCalories * 0.3),
    lunch: Math.round(safeCalories * 0.4),
    dinner: Math.round(safeCalories * 0.3),
  };
};
