import {
  RULESET_VERSION,
  SCHEMA_VERSION,
  TAXONOMY_VERSION,
} from "../contracts";
import type {
  AdvisorDiagnostics,
  CompactSignalCounts,
  DailyAdvisorContext,
  DailyScenarioBadge,
  LocalizedTextRef,
  RecommendationActionItem,
} from "../types";
import type { UrgencyContext } from "../urgency";
import {
  EMPTY_STAGE_PATCH,
  type StageContext,
  type StagePatch,
} from "./mealAnalysisStage";

export const buildMicroAndHistoryPatch = (ctx: StageContext): StagePatch => {
  const recommendations: RecommendationActionItem[] = [];
  const priorityGap = ctx.microCriticalLow[0] ?? ctx.microAttentionLow[0];

  if (priorityGap && !ctx.isMeaningfullyOverCalories) {
    recommendations.push({
      id: `micro_gap_${priorityGap.id}`,
      priority: priorityGap.status === "critical_low" ? "high" : "medium",
      category: "micronutrients",
      title: {
        key: "aiRecommendation.recs.microGapTitle",
        params: { nutrientKey: priorityGap.nameKey },
      },
      body: {
        key: "aiRecommendation.recs.microGapBody",
        params: {
          nutrientKey: priorityGap.nameKey,
          intake: priorityGap.evaluatedIntake ?? 0,
          target: priorityGap.personalizedTarget,
          unit: priorityGap.unit,
        },
      },
      actionTip: { key: priorityGap.foodSourcesKey },
      evidenceSource: "IOM / DRI",
    });
  }

  const actionableMicroHigh = ctx.isOverSodium
    ? ctx.microHigh.filter((item) => item.id !== "sodium")
    : ctx.microHigh;
  if (actionableMicroHigh.length > 0) {
    const firstHigh = actionableMicroHigh[0];
    recommendations.push({
      id: `micro_high_${firstHigh.id}`,
      priority: firstHigh.status === "critical_high" ? "high" : "medium",
      category: "micronutrients",
      title: {
        key: "aiRecommendation.recs.microHighTitle",
        params: { nutrientKey: firstHigh.nameKey },
      },
      body: {
        key: "aiRecommendation.recs.microHighBody",
        params: {
          nutrientKey: firstHigh.nameKey,
          intake: firstHigh.evaluatedIntake ?? 0,
          ul: firstHigh.ul ?? firstHigh.personalizedTarget,
          unit: firstHigh.unit,
        },
      },
      actionTip: { key: "aiRecommendation.recs.microHighAction" },
      evidenceSource: "IOM / NASEM UL",
    });
  }

  if (ctx.input.micronutrientAnalysis.interactions.length > 0) {
    const firstInteraction = ctx.input.micronutrientAnalysis.interactions[0];
    recommendations.push({
      id: `micro_interaction_${firstInteraction.id}`,
      priority: firstInteraction.severity === "warning" ? "medium" : "info",
      category: "micronutrients",
      title: { key: firstInteraction.titleKey },
      body: { key: firstInteraction.bodyKey },
      actionTip: { key: "aiRecommendation.recs.microInteractionAction" },
      evidenceSource: "NIH / ODS",
    });
  }

  const { historyInsights } = ctx;
  if (historyInsights.recentDaysCount >= 2) {
    if (historyInsights.ultraProcessedSharePct >= 35) {
      recommendations.push({
        id: "history_processed_pattern",
        priority: "medium",
        category: "history",
        title: { key: "aiRecommendation.recs.historyProcessedTitle" },
        body: {
          key: "aiRecommendation.recs.historyProcessedBody",
          params: {
            pct: historyInsights.ultraProcessedSharePct,
            days: historyInsights.recentDaysCount,
          },
        },
        actionTip: { key: "aiRecommendation.recs.historyProcessedAction" },
        evidenceSource: "NIH / WHO",
      });
    } else if (
      !historyInsights.hasFishInHistory &&
      historyInsights.recentEntriesCount >= 6
    ) {
      recommendations.push({
        id: "history_omega3_pattern",
        priority: "info",
        category: "history",
        title: { key: "aiRecommendation.recs.historyOmega3Title" },
        body: {
          key: "aiRecommendation.recs.historyOmega3Body",
          params: { days: historyInsights.recentDaysCount },
        },
        actionTip: {
          key: ctx.input.isPlantBased
            ? "aiRecommendation.recs.historyOmega3PlantAction"
            : "aiRecommendation.recs.historyOmega3Action",
        },
        evidenceSource: "AHA",
      });
    } else if (historyInsights.lowProduceDaysCount >= 2) {
      recommendations.push({
        id: "history_low_produce_pattern",
        priority: "medium",
        category: "history",
        title: { key: "aiRecommendation.recs.historyProduceTitle" },
        body: {
          key: "aiRecommendation.recs.historyProduceBody",
          params: {
            lowDays: historyInsights.lowProduceDaysCount,
            days: historyInsights.recentDaysCount,
          },
        },
        actionTip: { key: "aiRecommendation.recs.historyProduceAction" },
        evidenceSource: "WHO",
      });
    }
  }

  return { activeScenarios: [], recommendations, suppressedCaveats: [] };
};

export const buildFallbackRecommendationPatch = (
  ctx: StageContext,
  existingCount: number,
): StagePatch => {
  if (existingCount > 0) return EMPTY_STAGE_PATCH;

  if (ctx.evaluationScope === "day_plan") {
    return {
      activeScenarios: [],
      recommendations: [
        {
          id: "opening_day_plan",
          priority: "info",
          category: "timing",
          title: { key: "aiRecommendation.recs.unverifiedPlanTitle" },
          body: {
            key: ctx.targetsConfigured
              ? "aiRecommendation.recs.unverifiedPlanBody"
              : "aiRecommendation.recs.unverifiedPlanQualitativeBody",
            params: ctx.targetsConfigured
              ? { calories: ctx.targetsSnapshot.caloriesTarget }
              : undefined,
          },
          actionTip: { key: "aiRecommendation.recs.unverifiedPlanAction" },
          evidenceSource: "WHO / AHA",
        },
      ],
      suppressedCaveats: [],
    };
  }

  return {
    activeScenarios: [],
    recommendations: [
      {
        id: "strong_daily_alignment",
        priority: "info",
        category: "food_quality",
        title: { key: "aiRecommendation.recs.strongDayTitle" },
        body: {
          key: "aiRecommendation.recs.strongDayBody",
          params: {
            calories: ctx.targetsSnapshot.caloriesConsumed,
            protein: ctx.targetsSnapshot.proteinConsumed,
            wholePct: ctx.foodQualitySummary.wholeCaloriesPct,
          },
        },
        actionTip: { key: "aiRecommendation.recs.strongDayAction" },
        evidenceSource: "WHO / ISSN",
      },
    ],
    suppressedCaveats: [],
  };
};

const buildNoMealsCommentsRef = (ctx: StageContext): LocalizedTextRef => {
  const roundedWater = Math.round(ctx.input.waterMl);
  const { caloriesTarget } = ctx.targetsSnapshot;

  if (ctx.nonMealKind === "water_only") {
    return ctx.targetsConfigured
      ? {
          key: "aiRecommendation.summary.waterOnly",
          params: {
            waterMl: roundedWater,
            waterTarget: ctx.waterTargetMl,
            caloriesTarget,
          },
        }
      : {
          key: "aiRecommendation.summary.waterOnlyQualitative",
          params: { waterMl: roundedWater },
        };
  }
  if (ctx.nonMealKind === "supplements_only") {
    return {
      key: "aiRecommendation.summary.supplementsOnly",
      params: { waterMl: roundedWater, caloriesTarget },
    };
  }
  if (ctx.nonMealKind === "recovery_only") {
    return {
      key: "aiRecommendation.summary.recoveryOnly",
      params: { caloriesTarget },
    };
  }
  if (ctx.nonMealKind === "non_meal_partial") {
    return {
      key: "aiRecommendation.summary.nonMealPartial",
      params: {
        waterMl: roundedWater,
        waterTarget: ctx.waterTargetMl,
        caloriesTarget,
      },
    };
  }
  if (ctx.targetsConfigured) {
    return {
      key: `aiRecommendation.summary.noFood.${ctx.input.timeOfDayPhase}`,
      params: {
        caloriesTarget,
        waterMl: roundedWater,
        waterTarget: ctx.waterTargetMl,
      },
    };
  }
  return {
    key: "aiRecommendation.summary.noFoodQualitative",
    params: { waterMl: roundedWater },
  };
};

const buildSuppressedVerdictCommentsRef = (ctx: StageContext): LocalizedTextRef => {
  const { dailyContext, targetsSnapshot, input } = ctx;
  const hasRemaining =
    ctx.targetsConfigured &&
    dailyContext.remainingCalories !== null &&
    dailyContext.remainingProtein !== null;

  if (input.timeBindingApplied && dailyContext.localTime !== null) {
    return hasRemaining
      ? {
          key: "aiRecommendation.summary.earlyDayMealFocus",
          params: {
            localTime: dailyContext.localTime,
            mealsCount: dailyContext.loggedMealsCount,
            calories: targetsSnapshot.caloriesConsumed,
            targetCalories: targetsSnapshot.caloriesTarget,
            remainingCalories: dailyContext.remainingCalories as number,
            protein: targetsSnapshot.proteinConsumed,
            remainingProtein: dailyContext.remainingProtein as number,
          },
        }
      : {
          key: "aiRecommendation.summary.earlyDayMealFocusQualitative",
          params: {
            localTime: dailyContext.localTime,
            mealsCount: dailyContext.loggedMealsCount,
            calories: targetsSnapshot.caloriesConsumed,
            protein: targetsSnapshot.proteinConsumed,
          },
        };
  }

  return hasRemaining
    ? {
        key: "aiRecommendation.summary.timeUnverifiedMealFocus",
        params: {
          mealsCount: dailyContext.loggedMealsCount,
          calories: targetsSnapshot.caloriesConsumed,
          targetCalories: targetsSnapshot.caloriesTarget,
          remainingCalories: dailyContext.remainingCalories as number,
          remainingProtein: dailyContext.remainingProtein as number,
        },
      }
    : {
        key: "aiRecommendation.summary.timeUnverifiedMealFocusQualitative",
        params: {
          mealsCount: dailyContext.loggedMealsCount,
          calories: targetsSnapshot.caloriesConsumed,
          protein: targetsSnapshot.proteinConsumed,
        },
      };
};

export const buildSummaryRefs = (
  ctx: StageContext,
  finalRecommendations: readonly RecommendationActionItem[],
): {
  commentsRef: LocalizedTextRef;
  suggestionsRef: LocalizedTextRef;
  extraCommentRefs: LocalizedTextRef[];
} => {
  const { targetsSnapshot, foodQualitySummary } = ctx;
  const hasUnverified = foodQualitySummary.unverifiedCaloriesPct > 0;

  let commentsRef: LocalizedTextRef;
  if (ctx.hasNoMealsYet) {
    commentsRef = buildNoMealsCommentsRef(ctx);
  } else if (ctx.isOverCalories) {
    commentsRef = {
      key: "aiRecommendation.summary.loggedOverCalories",
      params: {
        over: Math.round(ctx.caloriesOver),
        calories: targetsSnapshot.caloriesConsumed,
        targetCalories: targetsSnapshot.caloriesTarget,
        protein: targetsSnapshot.proteinConsumed,
        proteinTarget: targetsSnapshot.proteinTarget,
      },
    };
  } else if (ctx.suppressDayVerdict) {
    commentsRef = buildSuppressedVerdictCommentsRef(ctx);
  } else if (ctx.targetsConfigured) {
    commentsRef = {
      key: hasUnverified
        ? "aiRecommendation.summary.loggedOverviewWithUnverified"
        : "aiRecommendation.summary.loggedOverview",
      params: {
        calories: targetsSnapshot.caloriesConsumed,
        targetCalories: targetsSnapshot.caloriesTarget,
        protein: targetsSnapshot.proteinConsumed,
        proteinTarget: targetsSnapshot.proteinTarget,
        wholePct: foodQualitySummary.wholeCaloriesPct,
        moderatePct: foodQualitySummary.moderateCaloriesPct,
        processedPct: foodQualitySummary.processedCaloriesPct,
        unverifiedPct: foodQualitySummary.unverifiedCaloriesPct,
      },
    };
  } else {
    commentsRef = {
      key: hasUnverified
        ? "aiRecommendation.summary.loggedOverviewQualitativeWithUnverified"
        : "aiRecommendation.summary.loggedOverviewQualitative",
      params: {
        calories: targetsSnapshot.caloriesConsumed,
        protein: targetsSnapshot.proteinConsumed,
        wholePct: foodQualitySummary.wholeCaloriesPct,
        moderatePct: foodQualitySummary.moderateCaloriesPct,
        processedPct: foodQualitySummary.processedCaloriesPct,
        unverifiedPct: foodQualitySummary.unverifiedCaloriesPct,
      },
    };
  }

  const topRec = finalRecommendations[0];
  const suggestionsRef: LocalizedTextRef = topRec
    ? topRec.actionTip
    : { key: "aiRecommendation.recs.strongDayAction" };
  const overviewExtraRecs = ctx.isOverCalories
    ? finalRecommendations.filter((r) => r.id !== "calorie_surplus_alert")
    : finalRecommendations;

  return {
    commentsRef,
    suggestionsRef,
    extraCommentRefs: overviewExtraRecs.slice(0, 2).map((r) => r.body),
  };
};

export const buildUrgencyContext = (ctx: StageContext): UrgencyContext => {
  const { nutritionState, clinicalFlags, lifestyleFlags, userAge } = ctx.input;
  const { physiologicalStatus, goal, goalPace } = nutritionState.profile;
  return {
    caloriesOver: ctx.caloriesOver,
    isPregnantCut: physiologicalStatus === "pregnant" && goal === "cut",
    isPregnant: physiologicalStatus === "pregnant",
    isTeenCut: userAge < 18 && goal === "cut",
    isPostpartumCut: physiologicalStatus === "postpartum" && goal === "cut",
    isGallbladderAggressiveCut:
      clinicalFlags.gallbladderCare &&
      goal === "cut" &&
      goalPace === "aggressive",
    dizzinessSymptom: lifestyleFlags.dizzinessSymptom,
    isKidney: clinicalFlags.kidneyCaution,
    isHypertension: clinicalFlags.hypertension,
    isDiabetes: clinicalFlags.diabetesOrInsulinResistance,
    isHeartFailure: clinicalFlags.heartFailure,
  };
};

export const buildSignalCounts = (
  ctx: StageContext,
  activeScenarios: readonly DailyScenarioBadge[],
): CompactSignalCounts => ({
  critical: activeScenarios.filter((s) => s.tone === "critical").length,
  caution: activeScenarios.filter((s) => s.tone === "warning").length,
  info: activeScenarios.filter(
    (s) => s.tone === "info" || s.tone === "positive",
  ).length,
  dataGaps:
    (ctx.dataGapsSummary.lookupFailureCount > 0 ? 1 : 0) +
    (ctx.dataGapsSummary.missingTimestampCount > 0 ? 1 : 0) +
    (ctx.dataGapsSummary.timezoneShiftDetected ? 1 : 0) +
    (!ctx.dataGapsSummary.targetsConfigured ? 1 : 0) +
    (!ctx.input.timeBindingApplied ? 1 : 0),
  unverified: ctx.dataGapsSummary.unverifiedItemsCount,
});

export const buildAdvisorDiagnostics = (
  ctx: StageContext,
  signalCounts: CompactSignalCounts,
  suppressedCaveats: DailyAdvisorContext["suppressedCaveats"],
): AdvisorDiagnostics => {
  const lookupFailureCount = ctx.foodImpacts.filter(
    (item) => item.lookupErrorReason != null,
  ).length;

  return {
    evaluationScope: ctx.evaluationScope,
    verdictMode: ctx.verdictMode,
    timeBindingApplied: ctx.input.timeBindingApplied,
    timeBasis: ctx.input.timeBasis,
    targetsConfigured: ctx.targetsConfigured,
    remainingBudgetRatio: ctx.targetsConfigured ? ctx.remainingBudgetRatio : null,
    budgetState: ctx.budgetState,
    groundingStatus: ctx.foodQualitySummary.groundingStatus,
    lookupFailureCount,
    unverifiedItemsCount: ctx.foodQualitySummary.unverifiedCount,
    conflictPrecedence: ctx.appliedConflictPrecedence,
    appliedPrecedenceOrder: ctx.appliedPrecedenceOrder,
    suppressedCaveats,
    dataGapsSummary: ctx.dataGapsSummary,
    sourceBasisCaveats: ctx.sourceBasisCaveats,
    signalCounts,
    timezoneShiftDetected: ctx.mealTimeline.timezoneShiftDetected,
    detectedTimezoneOffsets: ctx.mealTimeline.detectedTimezoneOffsets,
    mealSequenceCount: ctx.mealTimeline.entries.length,
    mealSpacingHours: ctx.mealTimeline.mealSpacingHours,
    remainingDayFraction: ctx.mealTimeline.remainingDayFraction,
    pacingStatus: ctx.mealTimeline.pacingStatus,
    spacingPattern: ctx.mealTimeline.spacingPattern,
    sequenceVerified: ctx.mealTimeline.hasVerifiedMealTimestamps,
    dayFitDelta: ctx.mealTimeline.dayFitDelta,
    unmappedInputs: ctx.input.unmappedInputs,
    surfaceScope: ctx.input.surfaceScope,
    schemaVersion: SCHEMA_VERSION,
    taxonomyVersion: TAXONOMY_VERSION,
    rulesetVersion: RULESET_VERSION,
  };
};
