import {
  EXPECTED_WATER_FRACTION_BY_PHASE,
  clamp,
  round1,
} from "./primitives";
import {
  FOOD_QUALITY_RULE_GROUPS,
  MACRO_PACING_PENALTY,
  PILLAR_WEIGHTS,
  RECOVERY_RULE_GROUPS,
  type ScoreBreakdownParams,
  type ScoringRuleGroup,
} from "./rules/scoringRules";
import type { ScoreBreakdown } from "./types";

export type { ScoreBreakdownParams };

const evaluateRuleGroups = <TCtx>(
  groups: readonly ScoringRuleGroup<TCtx>[],
  ctx: TCtx,
): number => {
  let totalDelta = 0;
  for (const group of groups) {
    for (const rule of group.rules) {
      if (!rule.when(ctx)) continue;
      totalDelta +=
        typeof rule.delta === "function" ? rule.delta(ctx) : rule.delta;
      if (group.mode === "first_match") break;
    }
  }
  return totalDelta;
};

const isEarlyCalorieFlexible = (params: ScoreBreakdownParams): boolean => {
  if (!params.timeBindingApplied) return true;
  if (params.timeOfDayPhase === "unverified") return true;
  return params.isFirstMealOfDay;
};

const computeOverBudgetCalorieScore = (
  params: ScoreBreakdownParams,
): number => {
  const overRatio = Math.max(0, -(params.remainingBudgetRatio ?? 0));
  return clamp(9.4 - overRatio * 14, 1.5, 8.6);
};

const computeUnboundCalorieScore = ({
  calRatio,
}: {
  calRatio: number;
}): number => (calRatio >= 0.75 ? 9.6 : 8.9);

const isPastDayCalibration = (params: ScoreBreakdownParams): boolean => {
  if (params.timeOfDayPhase === "past_day") return true;
  return params.expectedRemainingMeals === 0;
};

const isCalRatioInTargetBand = ({ calRatio }: { calRatio: number }): boolean => {
  if (calRatio < 0.85) return false;
  if (calRatio > 1.1) return false;
  return true;
};

const computePastDayCalorieScore = ({
  calRatio,
}: {
  calRatio: number;
}): number => {
  if (isCalRatioInTargetBand({ calRatio })) return 9.7;
  if (calRatio < 0.55) return clamp(5.2 + calRatio * 5.0, 3.0, 8.2);
  return clamp(7.8 + calRatio * 2.0, 7.2, 9.5);
};

const computePacedCalorieScore = (params: ScoreBreakdownParams): number => {
  const perRemainingMealShare =
    Math.max(0, params.remainingBudgetRatio ?? 0) /
    Math.max(1, params.expectedRemainingMeals);
  if (perRemainingMealShare > 0.65) {
    return clamp((perRemainingMealShare - 0.65) * -3.0 + 8.4, 6.6, 8.5);
  }
  return 9.4;
};

const computeMacroCalorieScore = ({
  params,
  calRatio,
}: {
  params: ScoreBreakdownParams;
  calRatio: number;
}): number => {
  if (params.budgetState === "over_budget") {
    return computeOverBudgetCalorieScore(params);
  }
  if (isEarlyCalorieFlexible(params)) {
    return computeUnboundCalorieScore({ calRatio });
  }
  if (isPastDayCalibration(params)) {
    return computePastDayCalorieScore({ calRatio });
  }
  return computePacedCalorieScore(params);
};

const shouldUseBaselineProteinScore = (
  params: ScoreBreakdownParams,
): boolean => {
  if (!params.timeBindingApplied) return true;
  if (params.isFirstMealOfDay) return true;
  return params.expectedRemainingMeals >= 1;
};

const computeMacroProteinScore = ({
  params,
  proRatio,
}: {
  params: ScoreBreakdownParams;
  proRatio: number;
}): number => {
  if (proRatio > 1.5) return 7.8;
  if (proRatio >= 0.85) return 9.8;
  if (shouldUseBaselineProteinScore(params)) return 8.9;
  return clamp(5.8 + proRatio * 4.2, 3.5, 9.2);
};

const hasMacroAlignmentInputs = ({
  params,
  hasCaloricFood,
}: {
  params: ScoreBreakdownParams;
  hasCaloricFood: boolean;
}): boolean => {
  if (!hasCaloricFood) return false;
  if (params.budgetState === "unconfigured") return false;
  return params.remainingBudgetRatio !== null;
};

const computeMacroAlignment = ({
  params,
  hasCaloricFood,
}: {
  params: ScoreBreakdownParams;
  hasCaloricFood: boolean;
}): number | null => {
  if (!hasMacroAlignmentInputs({ params, hasCaloricFood })) return null;
  const calRatio =
    params.targets.caloriesConsumed / Math.max(1, params.targets.caloriesTarget);
  const proRatio =
    params.targets.proteinConsumed / Math.max(1, params.targets.proteinTarget);

  const calScore =
    computeMacroCalorieScore({ params, calRatio }) +
    (MACRO_PACING_PENALTY[params.pacingStatus] ?? 0);
  const proScore = computeMacroProteinScore({ params, proRatio });

  return round1(clamp(calScore * 0.55 + proScore * 0.45, 1, 10));
};

const computeFoodQuality = ({
  params,
  hasCaloricFood,
}: {
  params: ScoreBreakdownParams;
  hasCaloricFood: boolean;
}): number | null => {
  if (!hasCaloricFood) return null;
  const { foodSummary } = params;
  const base =
    7.8 +
    (foodSummary.wholeCaloriesPct / 100) * 1.8 -
    (foodSummary.processedCaloriesPct / 100) * 4.2;
  const delta = evaluateRuleGroups(FOOD_QUALITY_RULE_GROUPS, {
    foodSummary,
    caloriesConsumed: params.targets.caloriesConsumed,
    hypertension: params.hypertension,
    dyslipidemia: params.dyslipidemia,
    diabetesOrIR: params.diabetesOrIR,
    sodiumCeiling: params.hypertension ? 1500 : 2300,
  });
  return round1(clamp(base + delta, 1, 10));
};

const computeHydration = (params: ScoreBreakdownParams): number | null => {
  if (params.waterConsumedMl <= 0) return null;
  const expectedWaterRatio = !params.timeBindingApplied
    ? 0.5
    : Math.max(0.25, EXPECTED_WATER_FRACTION_BY_PHASE[params.timeOfDayPhase]);
  const adjustedWaterTargetForHour = Math.max(
    450,
    params.waterTargetMl * expectedWaterRatio,
  );
  const waterPaceRatio = params.waterConsumedMl / adjustedWaterTargetForHour;
  const baseScore = clamp(waterPaceRatio * 9.2, 1.5, 10);
  const needsSweatCap =
    params.timeBindingApplied &&
    params.dailySweatMinutes >= 45 &&
    params.waterConsumedMl < params.waterTargetMl * 0.45 &&
    params.timeOfDayPhase !== "morning";
  return round1(needsSweatCap ? Math.min(baseScore, 5.2) : baseScore);
};

const computeMicronutrients = (params: ScoreBreakdownParams): number | null => {
  if (params.micronutrientItemsCount <= 0) return null;
  const base =
    (params.microOptimalCount / Math.max(1, params.micronutrientItemsCount)) *
      9.5 +
    1.0;
  const penalty =
    params.microCriticalLow * 0.7 +
    params.microCriticalHigh * 0.9 +
    params.microAttentionLow * 0.25;
  return round1(clamp(base - penalty, 1.5, 10));
};

const isLateMealScoringDisabled = (params: ScoreBreakdownParams): boolean => {
  if (!params.timeBindingApplied) return true;
  if (params.nightShift) return true;
  return params.ramadanFasting;
};

const isLateNightWindow = (params: ScoreBreakdownParams): boolean => {
  if (params.timeOfDay === "late_night") return true;
  if (params.timeOfDay !== "evening") return false;
  return (
    params.lateMealCalories >=
    Math.max(700, params.targets.caloriesTarget * 0.48)
  );
};

const isLateWindowTriggered = (params: ScoreBreakdownParams): boolean => {
  if (isLateNightWindow(params)) return true;
  return params.heavyLateDinnerNote;
};

const hasHeavyLateMealLoad = (params: ScoreBreakdownParams): boolean => {
  if (
    params.lateMealCalories >=
    Math.max(550, params.targets.caloriesTarget * 0.3)
  ) {
    return true;
  }
  if (params.lateMealFat >= 22) return true;
  if (params.giRefluxOrIbs) return true;
  return params.poorSleep;
};

const isLateHeavyMealActive = (params: ScoreBreakdownParams): boolean => {
  if (isLateMealScoringDisabled(params)) return false;
  if (!isLateWindowTriggered(params)) return false;
  return hasHeavyLateMealLoad(params);
};

const hasSleepOrRecoverySignal = (params: ScoreBreakdownParams): boolean => {
  if (params.sleepHours !== null) return true;
  if (params.sleepQuality !== null) return true;
  return params.poorSleep;
};

const hasStimulantOrTrainingSignal = (
  params: ScoreBreakdownParams,
): boolean => {
  if (params.lateCaffeine) return true;
  if (params.targets.caffeineMg > 0) return true;
  if (params.highStress) return true;
  return params.missedTraining;
};

const hasRecoveryOrTimingData = ({
  params,
  hasCaloricFood,
}: {
  params: ScoreBreakdownParams;
  hasCaloricFood: boolean;
}): boolean => {
  if (hasSleepOrRecoverySignal(params)) return true;
  if (hasStimulantOrTrainingSignal(params)) return true;
  return hasCaloricFood;
};

const computeRecoveryAndTiming = ({
  params,
  hasCaloricFood,
}: {
  params: ScoreBreakdownParams;
  hasCaloricFood: boolean;
}): number | null => {
  if (!hasRecoveryOrTimingData({ params, hasCaloricFood })) return null;

  const delta = evaluateRuleGroups(RECOVERY_RULE_GROUPS, {
    params,
    isTrueLateHeavyMeal: isLateHeavyMealActive(params),
  });
  return round1(clamp(8.4 + delta, 1.5, 10));
};

const computeOverallScore = ({
  breakdown,
  hasCaloricFood,
}: {
  breakdown: Omit<ScoreBreakdown, "overall">;
  hasCaloricFood: boolean;
}): number | null => {
  if (!hasCaloricFood) return null;
  const weightedPillars: { value: number | null; weight: number }[] = [
    { value: breakdown.macroAlignment, weight: PILLAR_WEIGHTS.macroAlignment },
    { value: breakdown.foodQuality, weight: PILLAR_WEIGHTS.foodQuality },
    { value: breakdown.hydration, weight: PILLAR_WEIGHTS.hydration },
    { value: breakdown.micronutrients, weight: PILLAR_WEIGHTS.micronutrients },
    {
      value: breakdown.recoveryAndTiming,
      weight: PILLAR_WEIGHTS.recoveryAndTiming,
    },
  ];
  const activePillars = weightedPillars.filter(
    (pillar): pillar is { value: number; weight: number } =>
      pillar.value !== null,
  );
  if (activePillars.length === 0) return null;

  const weightedSum = activePillars.reduce(
    (sum, p) => sum + p.value * p.weight,
    0,
  );
  const weightTotal = activePillars.reduce((sum, p) => sum + p.weight, 0);
  return round1(clamp(weightedSum / weightTotal, 0, 10));
};

export const computeScoreBreakdown = (
  params: ScoreBreakdownParams,
): ScoreBreakdown => {
  const hasCaloricFood =
    params.foodCount > 0 && params.targets.caloriesConsumed > 0;
  const pillars: Omit<ScoreBreakdown, "overall"> = {
    macroAlignment: computeMacroAlignment({ params, hasCaloricFood }),
    foodQuality: computeFoodQuality({ params, hasCaloricFood }),
    hydration: computeHydration(params),
    micronutrients: computeMicronutrients(params),
    recoveryAndTiming: computeRecoveryAndTiming({ params, hasCaloricFood }),
  };

  return {
    overall: computeOverallScore({ breakdown: pillars, hasCaloricFood }),
    ...pillars,
  };
};

export const applyDayVerdictSuppression = (
  raw: ScoreBreakdown,
  suppressDayVerdict: boolean,
): ScoreBreakdown =>
  suppressDayVerdict ? { ...raw, overall: null, macroAlignment: null } : raw;
