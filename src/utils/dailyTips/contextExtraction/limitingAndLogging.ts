import type { TimeOfDayPhase } from "@/src/utils/aiRecommendations/types";
import type { mergeCoachFoodMetrics } from "../foodSignals";
import type { ResolvedNutritionTargets } from "../tipConflictsAndTargets";
import type { DailyTipsCoachSnapshot } from "../types";
import { isEveningOrNightPhase, isMiddayOrLaterPhase } from "./phaseAndTime";

const resolveTargetsSnapshot = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}) => {
  if (!aiRecommendation) return undefined;
  return aiRecommendation.targetsSnapshot;
};

const resolveHistoryInsights = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}) => {
  if (!aiRecommendation) return undefined;
  return aiRecommendation.historyInsights;
};

type TargetsSnapshot = NonNullable<ReturnType<typeof resolveTargetsSnapshot>>;

const resolveConsumedMaximum = ({
  snap,
  fallback,
  read,
}: {
  snap: TargetsSnapshot | undefined;
  fallback: number;
  read: (targets: TargetsSnapshot) => number | undefined;
}): number => {
  if (!snap) return fallback;
  const provided = read(snap);
  if (typeof provided !== "number") return fallback;
  return provided > fallback ? provided : fallback;
};

const resolveRecentDaysRaw = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}): number | undefined => {
  const history = resolveHistoryInsights({ aiRecommendation });
  if (!history) return undefined;
  if (typeof history.recentDaysCount !== "number") return undefined;
  return history.recentDaysCount;
};

const resolveProteinPerKg = ({
  proteinIntake,
  weightKg,
}: {
  proteinIntake: number;
  weightKg: number;
}): number => {
  const divisor = weightKg > 0 ? weightKg : 70;
  return proteinIntake / divisor;
};

const isCalorieSurplusOverLimit = ({
  target,
  caloriesConsumed,
}: {
  target: number;
  caloriesConsumed: number;
}): boolean => {
  if (target <= 0) return false;
  return caloriesConsumed >= target * 1.15;
};

const isExtremeProteinIntake = ({
  proteinIntake,
  proteinPerKg,
}: {
  proteinIntake: number;
  proteinPerKg: number;
}): boolean => {
  if (proteinIntake <= 0) return false;
  return proteinPerKg >= 2.6;
};

const isOverhydration = ({
  foods,
}: {
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
}): boolean => {
  if (foods.waterMl >= 4500) return true;
  if (foods.waterTargetMl <= 0) return false;
  const threshold = Math.max(3800, foods.waterTargetMl * 1.65);
  return foods.waterMl >= threshold;
};

const isNoMealsByMiddayOrLater = ({
  foods,
  phase,
  isPastDay,
}: {
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  phase: TimeOfDayPhase;
  isPastDay: boolean;
}): boolean => {
  if (isPastDay) return false;
  if (foods.totalItems !== 0) return false;
  return isMiddayOrLaterPhase(phase);
};

const isSupplementsOnlyDay = ({
  foods,
  takesSupplements,
}: {
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  takesSupplements: boolean;
}): boolean => {
  if (foods.totalItems <= 0) return false;
  if (foods.totalCalories >= 60) return false;
  return takesSupplements;
};

const isEveningUnderlogged = ({
  foods,
  targets,
  phase,
  isPastDay,
  caloriesConsumed,
}: {
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  targets: ResolvedNutritionTargets;
  phase: TimeOfDayPhase;
  isPastDay: boolean;
  caloriesConsumed: number;
}): boolean => {
  if (isPastDay) return false;
  if (!isEveningOrNightPhase(phase)) return false;
  if (foods.totalItems <= 0) return false;
  if (targets.effectiveCalorieTarget <= 0) return false;
  return caloriesConsumed < targets.effectiveCalorieTarget * 0.35;
};

const isSparseRecentHistory = ({
  rawRecentDays,
  recentLoggedDaysCount,
}: {
  rawRecentDays: number | undefined;
  recentLoggedDaysCount: number;
}): boolean => {
  if (typeof rawRecentDays !== "number") return false;
  if (recentLoggedDaysCount < 1) return false;
  return recentLoggedDaysCount <= 2;
};

const isPastDayUnderlogged = ({
  targets,
  isPastDay,
  caloriesConsumed,
}: {
  targets: ResolvedNutritionTargets;
  isPastDay: boolean;
  caloriesConsumed: number;
}): boolean => {
  if (!isPastDay) return false;
  if (targets.effectiveCalorieTarget <= 0) return false;
  if (caloriesConsumed <= 0) return false;
  return caloriesConsumed < targets.effectiveCalorieTarget * 0.45;
};

const resolveConsumedInputs = ({
  aiRecommendation,
  foods,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
}) => {
  const snap = resolveTargetsSnapshot({ aiRecommendation });
  return {
    caloriesConsumed: resolveConsumedMaximum({
      snap,
      fallback: foods.totalCalories,
      read: (targets) => targets.caloriesConsumed,
    }),
    proteinIntake: resolveConsumedMaximum({
      snap,
      fallback: foods.totalProtein,
      read: (targets) => targets.proteinConsumed,
    }),
  };
};

const resolveLoggingSignals = ({
  foods,
  targets,
  phase,
  isPastDay,
  takesSupplements,
  caloriesConsumed,
  rawRecentDays,
  recentLoggedDaysCount,
}: {
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  targets: ResolvedNutritionTargets;
  phase: TimeOfDayPhase;
  isPastDay: boolean;
  takesSupplements: boolean;
  caloriesConsumed: number;
  rawRecentDays: number | undefined;
  recentLoggedDaysCount: number;
}) => ({
  noMealsLoggedToday: foods.totalItems === 0,
  noMealsByMiddayOrLater: isNoMealsByMiddayOrLater({
    foods,
    phase,
    isPastDay,
  }),
  waterOnlyDay: foods.totalItems === 0 && foods.waterMl > 0,
  supplementsOnlyDay: isSupplementsOnlyDay({ foods, takesSupplements }),
  eveningUnderlogged: isEveningUnderlogged({
    foods,
    targets,
    phase,
    isPastDay,
    caloriesConsumed,
  }),
  recentLoggedDaysCount,
  hasSparseRecentHistory: isSparseRecentHistory({
    rawRecentDays,
    recentLoggedDaysCount,
  }),
  isPastDayUnderlogged: isPastDayUnderlogged({
    targets,
    isPastDay,
    caloriesConsumed,
  }),
});

export const resolveLimitingAndLoggingSignals = (params: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  foods: ReturnType<typeof mergeCoachFoodMetrics>;
  targets: ResolvedNutritionTargets;
  phase: TimeOfDayPhase;
  isPastDay: boolean;
  takesSupplements: boolean;
  weightKg: number;
}) => {
  const {
    aiRecommendation,
    foods,
    targets,
    phase,
    isPastDay,
    takesSupplements,
    weightKg,
  } = params;
  const { caloriesConsumed, proteinIntake } = resolveConsumedInputs({
    aiRecommendation,
    foods,
  });
  const proteinPerKg = resolveProteinPerKg({ proteinIntake, weightKg });
  const rawRecentDays = resolveRecentDaysRaw({ aiRecommendation });
  const recentLoggedDaysCount =
    typeof rawRecentDays === "number" ? rawRecentDays : 0;
  return {
    limits: {
      calorieTarget: targets.effectiveCalorieTarget,
      caloriesConsumed,
      isCalorieSurplusOverLimit: isCalorieSurplusOverLimit({
        target: targets.effectiveCalorieTarget,
        caloriesConsumed,
      }),
      proteinPerKg,
      isExtremeProteinIntake: isExtremeProteinIntake({
        proteinIntake,
        proteinPerKg,
      }),
      isOverhydration: isOverhydration({ foods }),
    },
    logging: resolveLoggingSignals({
      foods,
      targets,
      phase,
      isPastDay,
      takesSupplements,
      caloriesConsumed,
      rawRecentDays,
      recentLoggedDaysCount,
    }),
  };
};
