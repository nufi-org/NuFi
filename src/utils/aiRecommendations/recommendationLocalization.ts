import type {
  AIRecommendation,
  LocalizedTextRef,
  StructuredAIRecommendation,
} from "./types";
import { RULESET_VERSION, SCHEMA_VERSION, TAXONOMY_VERSION } from "./contracts";
import { safeTranslate } from "@/src/i18n/safeTranslate";

type StructuredFoodImpact = StructuredAIRecommendation["foodImpacts"][number];
type StructuredRecommendationItem = StructuredAIRecommendation["recommendations"][number];
type StructuredScenarioBadge = StructuredAIRecommendation["activeScenarios"][number];

export type TranslateFn = (
  key: string,
  options?: Record<string, unknown>,
) => string;

const NEUTRAL_EMPTY_FALLBACK = {
  en: "Pending review",
  ar: "قيد المراجعة",
} as const;

export const scrubUnresolvedPlaceholders = (
  value: string,
  language?: string,
): string => {
  if (!value.includes("{{")) return value;
  let cleaned = value;
  while (cleaned.includes("{{")) {
    const start = cleaned.indexOf("{{");
    const end = cleaned.indexOf("}}", start + 2);
    if (end < 0) break;
    cleaned = `${cleaned.slice(0, start)}${cleaned.slice(end + 2)}`;
  }
  let normalized = "";
  let whitespacePending = false;
  for (const character of cleaned) {
    if (/\s/.test(character)) {
      whitespacePending = normalized.length > 0;
    } else {
      if (whitespacePending && !",.;:،؛".includes(character)) normalized += " ";
      normalized += character;
      whitespacePending = false;
    }
  }
  cleaned = normalized.trim();
  if (cleaned) return cleaned;
  return language?.startsWith("ar")
    ? NEUTRAL_EMPTY_FALLBACK.ar
    : NEUTRAL_EMPTY_FALLBACK.en;
};

export const resolveLocalizedText = (
  ref: LocalizedTextRef,
  t: TranslateFn,
  language?: string,
): string => {
  if (!ref.params) {
    return scrubUnresolvedPlaceholders(
      safeTranslate(t, ref.key, undefined, { language }),
      language,
    );
  }

  const resolvedParams: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(ref.params)) {
    if (k === "nutrientKey" && typeof v === "string") {
      resolvedParams.nutrient = scrubUnresolvedPlaceholders(
        safeTranslate(t, v, undefined, { language }),
        language,
      );
    } else {
      resolvedParams[k] = v;
    }
  }

  return scrubUnresolvedPlaceholders(
    safeTranslate(t, ref.key, resolvedParams, { language }),
    language,
  );
};

const formatScenarioBadgeTitle = (
  badge: StructuredScenarioBadge,
  sportContext: StructuredAIRecommendation["sportContext"],
  t: TranslateFn,
  language?: string,
): string => {
  const baseTitle = resolveLocalizedText(badge.title, t, language);
  const shouldAppendSport =
    badge.id.startsWith("sport_") &&
    sportContext.sportLabel &&
    sportContext.sportLabel !== sportContext.discipline;
  if (!shouldAppendSport) return baseTitle;
  const suffix = sportContext.targetMuscles
    ? `${sportContext.sportLabel} · ${sportContext.targetMuscles}`
    : sportContext.sportLabel;
  return `${baseTitle} (${suffix})`;
};

const pickLocalizedFoodName = (
  item: StructuredFoodImpact,
  isAr: boolean,
): string =>
  isAr
    ? item.name_ar || item.name || item.name_en || ""
    : item.name_en || item.name || item.name_ar || "";

const pickOptionalFoodProvenance = (
  item: StructuredFoodImpact,
): Partial<AIRecommendation["foodImpacts"][number]> => ({
  ...(item.fdcId !== undefined ? { fdcId: item.fdcId } : {}),
  ...(item.dataType !== undefined ? { dataType: item.dataType } : {}),
  ...(item.ingredientsInspected !== undefined
    ? { ingredientsInspected: item.ingredientsInspected }
    : {}),
  ...(item.ingredientCompleteness !== undefined
    ? { ingredientCompleteness: item.ingredientCompleteness }
    : {}),
  ...(item.sourceSyncDate !== undefined ? { sourceSyncDate: item.sourceSyncDate } : {}),
  ...(item.preparationOrigin !== undefined
    ? { preparationOrigin: item.preparationOrigin }
    : {}),
  ...(item.recordGroundingStatus !== undefined
    ? { recordGroundingStatus: item.recordGroundingStatus }
    : {}),
  ...(item.referenceCitation !== undefined
    ? {
        referenceCitation:
          item.lookupStatus === "unverified_lookup" ? null : item.referenceCitation,
      }
    : {}),
  ...(item.suppressVerifiedBadge !== undefined
    ? { suppressVerifiedBadge: item.suppressVerifiedBadge }
    : {}),
  ...(item.nutritionalCaveats !== undefined
    ? { nutritionalCaveats: item.nutritionalCaveats }
    : {}),
});

const localizeFoodImpactItem = (
  item: StructuredFoodImpact,
  isAr: boolean,
  t: TranslateFn,
  language?: string,
): AIRecommendation["foodImpacts"][number] => ({
  id: item.id,
  name: pickLocalizedFoodName(item, isAr),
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
  ...pickOptionalFoodProvenance(item),
});

const localizeRecommendationItem = (
  rec: StructuredRecommendationItem,
  t: TranslateFn,
  language?: string,
): AIRecommendation["recommendations"][number] => ({
  id: rec.id,
  priority: rec.priority,
  category: rec.category,
  title: resolveLocalizedText(rec.title, t, language),
  body: resolveLocalizedText(rec.body, t, language),
  actionTip: resolveLocalizedText(rec.actionTip, t, language),
  evidenceSource: rec.evidenceSource,
});

export const localizeAIRecommendation = (
  structured: StructuredAIRecommendation,
  t: TranslateFn,
  language?: string,
): AIRecommendation => {
  const isAr = language?.startsWith("ar") === true;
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
    activeScenarios: structured.activeScenarios.map((badge) => ({
      id: badge.id,
      tone: badge.tone,
      title: formatScenarioBadgeTitle(badge, structured.sportContext, t, language),
    })),
    foodImpacts: structured.foodImpacts.map((item) =>
      localizeFoodImpactItem(item, isAr, t, language),
    ),
    foodQualitySummary: structured.foodQualitySummary,
    recommendations: structured.recommendations.map((rec) =>
      localizeRecommendationItem(rec, t, language),
    ),
    historySummary: resolveLocalizedText(summaryRef, t, language),
    historyInsights: historyWithoutRef,
    targetsSnapshot: structured.targetsSnapshot,
    inputsActiveCount: structured.inputsActiveCount,
    ...(structured.liveMealContext !== undefined
      ? { liveMealContext: structured.liveMealContext }
      : {}),
  };
};
