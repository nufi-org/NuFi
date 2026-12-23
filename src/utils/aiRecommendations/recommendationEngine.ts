import {
  RULESET_VERSION,
  SCHEMA_VERSION,
  TAXONOMY_VERSION,
} from "./contracts";
import { countActiveInputs, normalizeInput } from "./inputs";
import { buildClinicalAndLifePatch } from "./stages/clinicalAndLifeStage";
import { buildHydrationAndRecoveryPatch } from "./stages/hydrationAndRecoveryStage";
import {
  buildAdvisorDiagnostics,
  buildFallbackRecommendationPatch,
  buildMicroAndHistoryPatch,
  buildSignalCounts,
  buildSummaryRefs,
  buildUrgencyContext,
} from "./stages/insightsAndSummaryStage";
import {
  mergeStagePatches,
  runMealAnalysisStage,
} from "./stages/mealAnalysisStage";
import { buildSportAndQualityPatch } from "./stages/sportAndQualityStage";
import { buildTimingAndNonMealPatch } from "./stages/timingAndNonMealStage";
import type {
  RecommendationEngineInput,
  StructuredAIRecommendation,
} from "./types";
import { prioritizeRecommendations } from "./urgency";

export const generateStructuredAIRecommendation = (
  input: RecommendationEngineInput,
  language?: string,
): StructuredAIRecommendation => {
  const normalized = normalizeInput(input, language);
  const ctx = runMealAnalysisStage(normalized);

  const combined = mergeStagePatches([
    buildTimingAndNonMealPatch(ctx),
    buildSportAndQualityPatch(ctx),
    buildHydrationAndRecoveryPatch(ctx),
    buildClinicalAndLifePatch(ctx),
    buildMicroAndHistoryPatch(ctx),
  ]);
  const fallback = buildFallbackRecommendationPatch(
    ctx,
    combined.recommendations.length,
  );
  const activeScenarios = [...combined.activeScenarios, ...fallback.activeScenarios];
  const allRecommendations = [
    ...combined.recommendations,
    ...fallback.recommendations,
  ];
  const suppressedCaveats = [
    ...ctx.initialSuppressedCaveats,
    ...combined.suppressedCaveats,
  ];

  const recommendations = prioritizeRecommendations(
    allRecommendations,
    buildUrgencyContext(ctx),
    {
      isOffDayMode: normalized.isOffDayMode,
      isMeaningfullyOverCalories: ctx.isMeaningfullyOverCalories,
    },
  );
  const { commentsRef, suggestionsRef, extraCommentRefs } = buildSummaryRefs(
    ctx,
    recommendations,
  );
  const signalCounts = buildSignalCounts(ctx, activeScenarios);
  const dailyContext = {
    ...ctx.dailyContext,
    suppressedCaveats,
    signalCounts,
  };
  const diagnostics = buildAdvisorDiagnostics(
    ctx,
    signalCounts,
    suppressedCaveats,
  );
  const inputsActiveCount = countActiveInputs({
    state: normalized.nutritionState,
    dayEntry: normalized.dayEntry,
    foodCount: ctx.foodQualitySummary.totalFoodItems,
    waterMl: normalized.waterMl,
    historyCount: ctx.historyInsights.recentEntriesCount,
  });

  return {
    date: normalized.cleanDate,
    dayOfWeek: normalized.dayOfWeek,
    timeOfDayPhase: normalized.timeOfDayPhase,
    evaluationScope: ctx.evaluationScope,
    schemaVersion: SCHEMA_VERSION,
    taxonomyVersion: TAXONOMY_VERSION,
    rulesetVersion: RULESET_VERSION,
    dailyContext,
    diagnostics,
    goal: normalized.nutritionState.profile.goal,
    "healthiness-point":
      ctx.scoreBreakdown.overall === null
        ? null
        : Math.max(0, Math.min(10, Math.round(ctx.scoreBreakdown.overall))),
    scoreBreakdown: ctx.scoreBreakdown,
    commentsRef,
    sequenceFactRef: ctx.mealTimeline.sequenceFactRef,
    suggestionsRef,
    extraCommentRefs,
    activeScenarios,
    foodImpacts: ctx.foodImpacts,
    foodQualitySummary: ctx.foodQualitySummary,
    recommendations,
    historyInsights: ctx.historyInsights,
    targetsSnapshot: ctx.targetsSnapshot,
    sportContext: normalized.sportContext,
    clinicalFlags: normalized.clinicalFlags,
    stateSummary: {
      sleepHours: normalized.sleepHours,
      sleepQuality: normalized.sleepQuality,
      wakeFeeling: normalized.wakeFeeling,
      energyLevel: normalized.energyLevel,
      menstrualPhase: normalized.menstrualPhase,
      stateTags: normalized.stateTags,
      lateCaffeineFlag: normalized.lateCaffeine,
    },
    inputsActiveCount,
    ...(normalized.liveMealContext !== undefined
      ? { liveMealContext: normalized.liveMealContext }
      : {}),
  };
};
