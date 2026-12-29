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

const stripTemplatePlaceholders = ({ value }: { value: string }): string => {
  let result = "";
  let cursor = 0;
  while (cursor < value.length) {
    const open = value.indexOf("{{", cursor);
    if (open === -1) {
      result += value.slice(cursor);
      break;
    }
    const close = value.indexOf("}}", open + 2);
    if (close === -1) {
      result += value.slice(cursor);
      break;
    }
    result += value.slice(cursor, open);
    cursor = close + 2;
  }
  return result;
};

const normalizeScrubbedWhitespace = ({ value }: { value: string }): string =>
  value
    .replace(/\s+/g, " ")
    .replace(/ ([,.;:،؛])/g, "$1")
    .trim();

const resolveEmptyPlaceholderFallback = ({
  language,
}: {
  language?: string;
}): string =>
  language?.startsWith("ar")
    ? NEUTRAL_EMPTY_FALLBACK.ar
    : NEUTRAL_EMPTY_FALLBACK.en;

export const scrubUnresolvedPlaceholders = (
  value: string,
  language?: string,
): string => {
  if (!value.includes("{{")) return value;
  const cleaned = normalizeScrubbedWhitespace({
    value: stripTemplatePlaceholders({ value }),
  });
  return cleaned || resolveEmptyPlaceholderFallback({ language });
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

type LocalizedFoodImpact = AIRecommendation["foodImpacts"][number];

const assignDefinedProvenanceField = <K extends keyof LocalizedFoodImpact>({
  target,
  key,
  value,
}: {
  target: Partial<LocalizedFoodImpact>;
  key: K;
  value: LocalizedFoodImpact[K] | undefined;
}): void => {
  if (value !== undefined) target[key] = value;
};

const resolveReferenceCitation = (
  item: StructuredFoodImpact,
): LocalizedFoodImpact["referenceCitation"] | undefined => {
  if (item.referenceCitation === undefined) return undefined;
  if (item.lookupStatus === "unverified_lookup") return null;
  return item.referenceCitation;
};

const pickOptionalFoodProvenance = (
  item: StructuredFoodImpact,
): Partial<LocalizedFoodImpact> => {
  const provenance: Partial<LocalizedFoodImpact> = {};
  assignDefinedProvenanceField({ target: provenance, key: "fdcId", value: item.fdcId });
  assignDefinedProvenanceField({
    target: provenance,
    key: "dataType",
    value: item.dataType,
  });
  assignDefinedProvenanceField({
    target: provenance,
    key: "ingredientsInspected",
    value: item.ingredientsInspected,
  });
  assignDefinedProvenanceField({
    target: provenance,
    key: "ingredientCompleteness",
    value: item.ingredientCompleteness,
  });
  assignDefinedProvenanceField({
    target: provenance,
    key: "sourceSyncDate",
    value: item.sourceSyncDate,
  });
  assignDefinedProvenanceField({
    target: provenance,
    key: "preparationOrigin",
    value: item.preparationOrigin,
  });
  assignDefinedProvenanceField({
    target: provenance,
    key: "recordGroundingStatus",
    value: item.recordGroundingStatus,
  });
  assignDefinedProvenanceField({
    target: provenance,
    key: "referenceCitation",
    value: resolveReferenceCitation(item),
  });
  assignDefinedProvenanceField({
    target: provenance,
    key: "suppressVerifiedBadge",
    value: item.suppressVerifiedBadge,
  });
  assignDefinedProvenanceField({
    target: provenance,
    key: "nutritionalCaveats",
    value: item.nutritionalCaveats,
  });
  return provenance;
};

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
