import type {
  AIRecommendation,
  LocalizedTextRef,
  StructuredAIRecommendation,
} from "./types";

export * from "./types";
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
): string => {
  if (!ref.params) {
    return String(t(ref.key));
  }

  const resolvedParams: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(ref.params)) {
    if (k === "nutrientKey" && typeof v === "string") {
      resolvedParams.nutrient = String(t(v));
    } else {
      resolvedParams[k] = v;
    }
  }

  return String(t(ref.key, resolvedParams));
};

export const localizeAIRecommendation = (
  structured: StructuredAIRecommendation,
  t: TranslateFn,
  language?: string,
): AIRecommendation => {
  const isAr = language?.startsWith("ar");

  const summaryText = resolveLocalizedText(structured.commentsRef, t);
  const extraComments = structured.extraCommentRefs.map((ref) =>
    resolveLocalizedText(ref, t),
  );
  const comments = [summaryText, ...extraComments].filter(Boolean).join("\n\n");
  const suggestions = resolveLocalizedText(structured.suggestionsRef, t);

  const { summaryRef, ...historyWithoutRef } = structured.historyInsights;

  return {
    date: structured.date,
    timeOfDayPhase: structured.timeOfDayPhase,
    dailyContext: structured.dailyContext,
    comments,
    "healthiness-point": structured["healthiness-point"],
    suggestions,
    scoreBreakdown: structured.scoreBreakdown,
    activeScenarios: structured.activeScenarios.map((badge) => {
      let title = resolveLocalizedText(badge.title, t);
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
      qualityTier: item.qualityTier,
      impactTone: item.impactTone,
      lookupStatus: item.lookupStatus,
      novaGroup: item.novaGroup,
      lookupSource: item.lookupSource,
      sourceType: item.sourceType,
      matchConfidence: item.matchConfidence,
      nutrientSourceType: item.nutrientSourceType,
      nutrientMatchConfidence: item.nutrientMatchConfidence,
      lookupErrorReason: item.lookupErrorReason ?? null,
      lookupNote: resolveLocalizedText(item.lookupNoteRef, t),
      cookingAndNutrientNotes: item.cookingAndNutrientNoteRefs.map((ref) =>
        resolveLocalizedText(ref, t),
      ),
      positiveHighlights: item.positiveHighlightRefs.map((ref) =>
        resolveLocalizedText(ref, t),
      ),
      calories: Math.round(item.nutrients.calories),
      protein: Math.round(item.nutrients.protein),
      carbs: Math.round(item.nutrients.carbs),
      fat: Math.round(item.nutrients.fat),
      fiber: Math.round(item.nutrients.fiber * 10) / 10,
      sugars: Math.round(item.nutrients.sugars * 10) / 10,
      sodiumMg: Math.round(item.nutrients.sodiumMg),
      saturatedFat: Math.round(item.nutrients.saturatedFat * 10) / 10,
      qualityReasons: item.qualityReasons.map((r) => resolveLocalizedText(r, t)),
      personalImpact: resolveLocalizedText(item.personalImpact, t),
    })),
    foodQualitySummary: structured.foodQualitySummary,
    recommendations: structured.recommendations.map((rec) => ({
      id: rec.id,
      priority: rec.priority,
      category: rec.category,
      title: resolveLocalizedText(rec.title, t),
      body: resolveLocalizedText(rec.body, t),
      actionTip: resolveLocalizedText(rec.actionTip, t),
      evidenceSource: rec.evidenceSource,
    })),
    historySummary: resolveLocalizedText(summaryRef, t),
    historyInsights: historyWithoutRef,
    targetsSnapshot: structured.targetsSnapshot,
    inputsActiveCount: structured.inputsActiveCount,
  };
};
