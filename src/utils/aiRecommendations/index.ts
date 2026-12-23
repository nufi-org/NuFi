import type {
  AIRecommendation,
  LocalizedTextRef,
  StructuredAIRecommendation,
} from "./types";

import { RULESET_VERSION, SCHEMA_VERSION, TAXONOMY_VERSION } from "./contracts";
import { safeTranslate } from "@/src/i18n/safeTranslate";

export * from "./types";
export * from "./contracts";
export * from "./circadianProfile";
export * from "./contextExtractors";
export * from "./referenceLookup";
export * from "./foodQualityAnalyzer";
export * from "./recommendationEngine";

export type TranslateFn = (
  key: string,
  options?: Record<string, unknown>,
) => string;

export const resolveLocalizedText = (
  ref: LocalizedTextRef,
  t: TranslateFn,
  language?: string,
): string => {
  if (!ref.params) {
    return safeTranslate(t, ref.key, undefined, { language });
  }

  const resolvedParams: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(ref.params)) {
    if (k === "nutrientKey" && typeof v === "string") {
      resolvedParams.nutrient = safeTranslate(t, v, undefined, { language });
    } else {
      resolvedParams[k] = v;
    }
  }

  return safeTranslate(t, ref.key, resolvedParams, { language });
};

export const localizeAIRecommendation = (
  structured: StructuredAIRecommendation,
  t: TranslateFn,
  language?: string,
): AIRecommendation => {
  const isAr = language?.startsWith("ar");

  const summaryText = resolveLocalizedText(structured.commentsRef, t, language);
  const sequenceFact = resolveLocalizedText(structured.sequenceFactRef, t, language);
  const extraComments = structured.extraCommentRefs.map((ref) =>
    resolveLocalizedText(ref, t, language),
  );
  const comments = [summaryText, sequenceFact, ...extraComments]
    .filter(Boolean)
    .join("\n\n");
  const suggestions = resolveLocalizedText(structured.suggestionsRef, t, language);

  const { summaryRef, ...historyWithoutRef } = structured.historyInsights;

  return {
    date: structured.date,
    timeOfDayPhase: structured.timeOfDayPhase,
    evaluationScope: structured.evaluationScope,
    schemaVersion: structured.schemaVersion ?? SCHEMA_VERSION,
    taxonomyVersion: structured.taxonomyVersion ?? TAXONOMY_VERSION,
    rulesetVersion: structured.rulesetVersion ?? RULESET_VERSION,
    dailyContext: structured.dailyContext,
    diagnostics: {
      ...structured.diagnostics,
      schemaVersion: structured.diagnostics.schemaVersion ?? SCHEMA_VERSION,
      taxonomyVersion: structured.diagnostics.taxonomyVersion ?? TAXONOMY_VERSION,
      rulesetVersion: structured.diagnostics.rulesetVersion ?? RULESET_VERSION,
    },
    comments,
    sequenceFact,
    "healthiness-point": structured["healthiness-point"],
    suggestions,
    scoreBreakdown: structured.scoreBreakdown,
    activeScenarios: structured.activeScenarios.map((badge) => {
      let title = resolveLocalizedText(badge.title, t, language);
      if (
        badge.id.startsWith("sport_") &&
        structured.sportContext.sportLabel &&
        structured.sportContext.sportLabel !== structured.sportContext.discipline
      ) {
        const suffix = structured.sportContext.targetMuscles
          ? `${structured.sportContext.sportLabel} · ${structured.sportContext.targetMuscles}`
          : structured.sportContext.sportLabel;
        title = `${title} (${suffix})`;
      }
      return {
        id: badge.id,
        tone: badge.tone,
        title,
      };
    }),
    foodImpacts: structured.foodImpacts.map((item) => ({
      id: item.id,
      name: isAr
        ? item.name_ar || item.name || item.name_en || ""
        : item.name_en || item.name || item.name_ar || "",
      mealTime: item.mealTime,
      mealSequenceIndex: item.mealSequenceIndex ?? null,
      timestampLocal: item.timestampLocal ?? null,
      qualityTier: item.qualityTier,
      impactTone: item.impactTone,
      lookupStatus: item.lookupStatus,
      groundingStatus: item.groundingStatus,
      novaGroup: item.novaGroup,
      lookupSource: item.lookupSource,
      sourceType: item.sourceType,
      matchConfidence: item.matchConfidence,
      nutrientSourceType: item.nutrientSourceType,
      nutrientMatchConfidence: item.nutrientMatchConfidence,
      lookupErrorReason: item.lookupErrorReason ?? null,
      lookupNote: resolveLocalizedText(item.lookupNoteRef, t, language),
      cookingAndNutrientNotes: item.cookingAndNutrientNoteRefs.map((ref) =>
        resolveLocalizedText(ref, t, language),
      ),
      positiveHighlights: item.positiveHighlightRefs.map((ref) =>
        resolveLocalizedText(ref, t, language),
      ),
      calories: Math.round(item.nutrients.calories),
      protein: Math.round(item.nutrients.protein),
      carbs: Math.round(item.nutrients.carbs),
      fat: Math.round(item.nutrients.fat),
      fiber: Math.round(item.nutrients.fiber * 10) / 10,
      sugars: Math.round(item.nutrients.sugars * 10) / 10,
      sodiumMg: Math.round(item.nutrients.sodiumMg),
      saturatedFat: Math.round(item.nutrients.saturatedFat * 10) / 10,
      qualityReasons: item.qualityReasons.map((r) =>
        resolveLocalizedText(r, t, language),
      ),
      personalImpact: resolveLocalizedText(item.personalImpact, t, language),
      ...(item.fdcId !== undefined ? { fdcId: item.fdcId } : {}),
      ...(item.dataType !== undefined ? { dataType: item.dataType } : {}),
      ...(item.ingredientsInspected !== undefined
        ? { ingredientsInspected: item.ingredientsInspected }
        : {}),
      ...(item.ingredientCompleteness !== undefined
        ? { ingredientCompleteness: item.ingredientCompleteness }
        : {}),
      ...(item.sourceSyncDate !== undefined
        ? { sourceSyncDate: item.sourceSyncDate }
        : {}),
      ...(item.preparationOrigin !== undefined
        ? { preparationOrigin: item.preparationOrigin }
        : {}),
      ...(item.recordGroundingStatus !== undefined
        ? { recordGroundingStatus: item.recordGroundingStatus }
        : {}),
      ...(item.referenceCitation !== undefined
        ? { referenceCitation: item.referenceCitation }
        : {}),
      ...(item.suppressVerifiedBadge !== undefined
        ? { suppressVerifiedBadge: item.suppressVerifiedBadge }
        : {}),
      ...(item.nutritionalCaveats !== undefined
        ? { nutritionalCaveats: item.nutritionalCaveats }
        : {}),
    })),
    foodQualitySummary: structured.foodQualitySummary,
    recommendations: structured.recommendations.map((rec) => ({
      id: rec.id,
      priority: rec.priority,
      category: rec.category,
      title: resolveLocalizedText(rec.title, t, language),
      body: resolveLocalizedText(rec.body, t, language),
      actionTip: resolveLocalizedText(rec.actionTip, t, language),
      evidenceSource: rec.evidenceSource,
    })),
    historySummary: resolveLocalizedText(summaryRef, t, language),
    historyInsights: historyWithoutRef,
    targetsSnapshot: structured.targetsSnapshot,
    inputsActiveCount: structured.inputsActiveCount,
    ...(structured.liveMealContext !== undefined
      ? { liveMealContext: structured.liveMealContext }
      : {}),
  };
};

/**
 * Deterministic, rule-based fallback used when localization/generation or
 * external lookup transiently fails. Preserves Phase 3 scope, budget ratio,
 * timeBindingApplied, and precedence order without fabricating numbers,
 * citations, or emitting `final_day` on a single meal or unverified log.
 */
export const buildDeterministicAdvisorFallback = (params: {
  date: string;
  loggedMealsCount: number;
  timeBindingApplied?: boolean;
  timeBasis?: AIRecommendation["dailyContext"]["timeBasis"];
  remainingBudgetRatio?: number | null;
  budgetState?: AIRecommendation["dailyContext"]["budgetState"];
  targetsConfigured?: boolean;
  appliedPrecedenceOrder?: string[];
  language?: string;
  failureReason?: "transient_generation_error" | "lookup_unavailable";
}): AIRecommendation => {
  const isAr = params.language?.startsWith("ar");
  const count = Math.max(0, Math.floor(params.loggedMealsCount));
  const evaluationScope: AIRecommendation["evaluationScope"] =
    count === 0 ? "day_plan" : "partial_day";
  const timeBindingApplied = params.timeBindingApplied === true;
  const timeBasis = timeBindingApplied
    ? (params.timeBasis ?? "local_clock")
    : "time_unverified";
  const targetsConfigured = params.targetsConfigured === true;
  const budgetState = targetsConfigured
    ? (params.budgetState ?? "within_budget")
    : "unconfigured";
  const remainingBudgetRatio = targetsConfigured
    ? (params.remainingBudgetRatio ?? null)
    : null;
  const appliedPrecedenceOrder = params.appliedPrecedenceOrder ?? [
    "failure_safe_guardrail",
    ...(budgetState === "over_budget" ? ["over_budget_goal_guardrails"] : []),
    "first_meal_partial_day_framing",
  ];
  const failureReason = params.failureReason ?? "transient_generation_error";

  const comments = isAr
    ? count === 0
      ? "تعذّر إكمال التحليل التفصيلي حاليًا؛ يمكنك البدء بخطة يومك المتوازنة وتسجيل وجبتك الأولى دون فقدان البيانات."
      : "تعذّر الوصول لبعض تفاصيل التحليل أو المراجع؛ يستمر العرض كملخص جزئي متحفّظ دون إصدار حكم نهائي على اليوم."
    : count === 0
      ? "Detailed analysis is temporarily unavailable; your opening day plan remains active with no fabricated targets or citations."
      : "Some lookup or formatting details are temporarily unavailable; guidance remains a cautious partial-day summary with no final-day verdict.";

  const sequenceFact = isAr
    ? timeBindingApplied
      ? `عدد الوجبات المسجلة: ${count} (حالة التوقيت متحققة).`
      : `عدد الوجبات المسجلة: ${count} (التوقيت غير متحقق).`
    : timeBindingApplied
      ? `Logged meals: ${count} (timing verified).`
      : `Logged meals: ${count} (time unverified).`;

  return {
    date: params.date,
    timeOfDayPhase: timeBindingApplied ? "morning" : "unverified",
    evaluationScope,
    schemaVersion: SCHEMA_VERSION,
    taxonomyVersion: TAXONOMY_VERSION,
    rulesetVersion: RULESET_VERSION,
    dailyContext: {
      evaluationScope,
      verdictMode: count === 0 ? "opening_plan" : "provisional",
      timeBindingApplied,
      timeBasis,
      localTime: null,
      timezone: null,
      timeOfDay: timeBindingApplied ? "morning" : "unverified",
      firstMealLocalTime: null,
      hoursSinceLastMeal: null,
      loggedMealsCount: count,
      mealSequenceIndex: null,
      mealTimestampsLocal: [],
      mealSpacingHours: [],
      cumulativeCaloriesSoFar: 0,
      cumulativeMacrosSoFar: { calories: 0, protein: 0, carbs: 0, fat: 0 },
      remainingDayFraction: null,
      mealTimeline: {
        entries: [],
        mealTimestampsLocal: [],
        mealSpacingHours: [],
        lastMealSpacingHours: null,
        maxGapHours: null,
        minGapHours: null,
        spacingPattern: "unverified",
        pacingStatus: "unverified",
        cumulativeCaloriesSoFar: 0,
        cumulativeMacrosSoFar: { calories: 0, protein: 0, carbs: 0, fat: 0 },
        remainingDayFraction: null,
        consumedBudgetPct: null,
        hasVerifiedMealTimestamps: false,
        timezoneShiftDetected: false,
        detectedTimezoneOffsets: [],
        dayFitAdjusted: false,
        dayFitDelta: 0,
        sequenceFactRef: { key: "aiRecommendation.ui.timeUnverifiedBadge" },
      },
      isFirstMealOfDay: count === 1,
      isEarlyInDay: timeBindingApplied,
      suppressDayVerdict: true,
      targetsConfigured,
      remainingCalories: null,
      remainingMacros: null,
      remainingProtein: null,
      remainingCarbs: null,
      remainingFat: null,
      remainingBudgetRatio,
      budgetState,
      expectedRemainingMeals: count === 0 ? 3 : 2,
      timezoneShiftDetected: false,
      detectedTimezoneOffsets: [],
      appliedConflictPrecedence: appliedPrecedenceOrder,
      appliedPrecedenceOrder,
      suppressedCaveats: [],
      dataGapsSummary: {
        lookupFailureCount: failureReason === "lookup_unavailable" ? count : 0,
        unverifiedItemsCount: count,
        lowConfidenceCount: 0,
        missingTimestampCount: timeBindingApplied ? 0 : count,
        missingIngredientCount: 0,
        loqGapCount: 0,
        timezoneShiftDetected: false,
        targetsConfigured,
        hasAnyGap: true,
      },
      sourceBasisCaveats: [
        {
          dataType: "unknown",
          count: Math.max(1, count),
          noteKey:
            failureReason === "lookup_unavailable"
              ? "aiRecommendation.ui.degradedLookupNotice"
              : "aiRecommendation.lookup.unverifiedLimitNote",
          affectsPrecision: true,
        },
      ],
      signalCounts: {
        critical: 0,
        caution: 1,
        info: 0,
        dataGaps: 1,
        unverified: count,
      },
      stateFlags: {
        lateCaffeineFlag: false,
        ramadanFasting: false,
        nightShift: false,
        giRefluxOrIbs: false,
        poorSleep: false,
        lateNightCaveatActive: false,
        isFastingPattern: false,
      },
      circadianSchedule: null,
      hoursUntilBedtime: null,
      unmappedInputs: [failureReason],
    },
    diagnostics: {
      evaluationScope,
      verdictMode: count === 0 ? "opening_plan" : "provisional",
      timeBindingApplied,
      timeBasis,
      targetsConfigured,
      remainingBudgetRatio,
      budgetState,
      groundingStatus: "unverified",
      lookupFailureCount: failureReason === "lookup_unavailable" ? count : 0,
      unverifiedItemsCount: count,
      conflictPrecedence: appliedPrecedenceOrder,
      appliedPrecedenceOrder,
      suppressedCaveats: [],
      dataGapsSummary: {
        lookupFailureCount: failureReason === "lookup_unavailable" ? count : 0,
        unverifiedItemsCount: count,
        lowConfidenceCount: 0,
        missingTimestampCount: timeBindingApplied ? 0 : count,
        missingIngredientCount: 0,
        loqGapCount: 0,
        timezoneShiftDetected: false,
        targetsConfigured,
        hasAnyGap: true,
      },
      sourceBasisCaveats: [
        {
          dataType: "unknown",
          count: Math.max(1, count),
          noteKey:
            failureReason === "lookup_unavailable"
              ? "aiRecommendation.ui.degradedLookupNotice"
              : "aiRecommendation.lookup.unverifiedLimitNote",
          affectsPrecision: true,
        },
      ],
      signalCounts: {
        critical: 0,
        caution: 1,
        info: 0,
        dataGaps: 1,
        unverified: count,
      },
      timezoneShiftDetected: false,
      detectedTimezoneOffsets: [],
      mealSequenceCount: 0,
      mealSpacingHours: [],
      remainingDayFraction: null,
      pacingStatus: "unverified",
      spacingPattern: "unverified",
      sequenceVerified: false,
      dayFitDelta: 0,
      unmappedInputs: [failureReason],
      schemaVersion: SCHEMA_VERSION,
      taxonomyVersion: TAXONOMY_VERSION,
      rulesetVersion: RULESET_VERSION,
    },
    comments,
    sequenceFact,
    "healthiness-point": null,
    suggestions: comments,
    scoreBreakdown: {
      overall: null,
      macroAlignment: null,
      foodQuality: null,
      hydration: null,
      micronutrients: null,
      recoveryAndTiming: null,
    },
    activeScenarios: [],
    foodImpacts: [],
    foodQualitySummary: {
      totalFoodItems: 0,
      wholeCount: 0,
      moderateCount: 0,
      cautionCount: 0,
      ultraProcessedCount: 0,
      contextDependentCount: 0,
      lowConfidenceCount: 0,
      unverifiedCount: count,
      supplementCount: 0,
      groundingStatus: "unverified",
      wholeCaloriesPct: 0,
      moderateCaloriesPct: 0,
      processedCaloriesPct: 0,
      unverifiedCaloriesPct: 0,
      fiberPer1000Kcal: 0,
      freeSugarPctOfEnergy: 0,
      satFatPctOfEnergy: 0,
      transFatGrams: 0,
      sodiumMg: 0,
      potassiumMg: 0,
      caffeineMg: 0,
      alcoholG: 0,
      omega3G: 0,
    },
    recommendations: [],
    historySummary: sequenceFact,
    historyInsights: {
      recentDaysCount: 0,
      recentEntriesCount: 0,
      uniqueFoodsCount: 0,
      diversityCategoriesCount: 0,
      ultraProcessedDaysCount: 0,
      ultraProcessedSharePct: 0,
      lowProduceDaysCount: 0,
      hasFishInHistory: false,
      repeatedFoods: [],
    },
    targetsSnapshot: {
      caloriesTarget: 0,
      caloriesConsumed: 0,
      proteinTarget: 0,
      proteinConsumed: 0,
      carbsTarget: 0,
      carbsConsumed: 0,
      fatTarget: 0,
      fatConsumed: 0,
      fiberTarget: 0,
      fiberConsumed: 0,
      waterTargetMl: 0,
      waterConsumedMl: 0,
      caffeineLimitMg: 0,
      caffeineMg: 0,
    },
    inputsActiveCount: 0,
  };
};
