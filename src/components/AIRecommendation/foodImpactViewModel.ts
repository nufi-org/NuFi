import type { TFunction } from "i18next";
import { safeTranslate } from "@/src/i18n/safeTranslate";
import type { LocalizedFoodImpact } from "@/src/utils/aiRecommendations";
import { getFoodImpactStyle, getFoodTierStyle } from "./recommendationStyles";

const resolveRawRecordGrounding = (item: LocalizedFoodImpact) => {
  if (item.recordGroundingStatus) return item.recordGroundingStatus;
  if (item.groundingStatus === "verified") return "verified_item";
  if (item.groundingStatus === "unverified") return "unverified_item";
  return item.groundingStatus;
};

const SUPPRESSED_GROUNDING_STATES = new Set([
  "needs_ingredient_check",
  "unverified_item",
  "low_confidence",
]);
const MISSING_INGREDIENT_ORIGINS = new Set([
  "commercial_standard",
  "unknown_origin",
]);

const hasHardVerifiedSuppression = (
  item: LocalizedFoodImpact,
  rawRecordGrounding: string | undefined,
): boolean => {
  if (item.suppressVerifiedBadge === true) return true;
  if (item.matchConfidence === "low") return true;
  if (item.lookupStatus === "unverified_lookup") return true;
  return (
    typeof rawRecordGrounding === "string" &&
    SUPPRESSED_GROUNDING_STATES.has(rawRecordGrounding)
  );
};

const hasMissingIngredientOriginConflict = (
  item: LocalizedFoodImpact,
  effectiveOrigin: LocalizedFoodImpact["preparationOrigin"] | null,
): boolean => {
  if (item.ingredientCompleteness !== "missing") return false;
  return MISSING_INGREDIENT_ORIGINS.has(effectiveOrigin ?? "");
};

const shouldSuppressVerified = (
  item: LocalizedFoodImpact,
  effectiveOrigin: LocalizedFoodImpact["preparationOrigin"] | null,
  rawRecordGrounding: string | undefined,
): boolean => {
  if (hasHardVerifiedSuppression(item, rawRecordGrounding)) return true;
  return hasMissingIngredientOriginConflict(item, effectiveOrigin);
};

const resolveDisplayedGrounding = (
  item: LocalizedFoodImpact,
  rawRecordGrounding: string | undefined,
  mustSuppressVerified: boolean,
) => {
  if (!mustSuppressVerified || rawRecordGrounding !== "verified_item") {
    return rawRecordGrounding;
  }
  if (item.ingredientCompleteness === "missing") return "needs_ingredient_check";
  return "unverified_item";
};

const resolveGroundingClasses = (
  isVerifiedBadgeAllowed: boolean,
  isCaution: boolean,
) => {
  if (isVerifiedBadgeAllowed) {
    return {
      groundingBadgeClasses:
        "border-emerald-200 bg-emerald-50 dark:border-emerald-800/60 dark:bg-emerald-950/40",
      groundingTextClasses: "text-emerald-800 dark:text-emerald-200",
    };
  }
  if (isCaution) {
    return {
      groundingBadgeClasses:
        "border-amber-200 bg-amber-50 dark:border-amber-800/60 dark:bg-amber-950/40",
      groundingTextClasses: "text-amber-900 dark:text-amber-200",
    };
  }
  return {
    groundingBadgeClasses:
      "border-slate-200 bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800",
    groundingTextClasses: "text-slate-700 dark:text-slate-300",
  };
};

const resolveGroundingState = (item: LocalizedFoodImpact) => {
  const effectiveOrigin = item.preparationOrigin ?? null;
  const rawRecordGrounding = resolveRawRecordGrounding(item);
  const mustSuppressVerified = shouldSuppressVerified(
    item,
    effectiveOrigin,
    rawRecordGrounding,
  );
  const displayedGrounding = resolveDisplayedGrounding(
    item,
    rawRecordGrounding,
    mustSuppressVerified,
  );
  const isVerifiedBadgeAllowed =
    !mustSuppressVerified && displayedGrounding === "verified_item";
  const isCaution =
    displayedGrounding === "needs_ingredient_check" ||
    displayedGrounding === "low_confidence";
  return {
    effectiveOrigin,
    displayedGrounding,
    ...resolveGroundingClasses(isVerifiedBadgeAllowed, isCaution),
  };
};

export function buildFoodImpactViewModel(
  item: LocalizedFoodImpact,
  t: TFunction,
  lang: string,
) {
  const tierStyle = getFoodTierStyle(item.qualityTier);
  const impactStyle = getFoodImpactStyle(item.impactTone);
  const sequencePrefix =
    typeof item.mealSequenceIndex === "number"
      ? `${safeTranslate(t, "aiRecommendation.ui.mealSequenceBadge", { index: item.mealSequenceIndex }, { language: lang })}${item.timestampLocal ? ` (${item.timestampLocal})` : ""} · `
      : "";
  const mealTimeLabel = safeTranslate(
    t,
    `aiRecommendation.mealTimes.${item.mealTime || "unknown"}`,
    undefined,
    { language: lang },
  );
  const macroMetaText = `${sequencePrefix}${mealTimeLabel} · ${item.calories} ${t("aiRecommendation.ui.kcalUnit")} · ${item.protein}${t("aiRecommendation.ui.gramsUnit")} ${t("aiRecommendation.ui.proteinLabel")}`;

  const grounding = resolveGroundingState(item);
  const originLabel = grounding.effectiveOrigin
    ? safeTranslate(
        t,
        `aiRecommendation.ui.preparationOriginLabels.${grounding.effectiveOrigin}`,
        undefined,
        { language: lang },
      )
    : null;
  const groundingLabel = grounding.displayedGrounding
    ? safeTranslate(
        t,
        `aiRecommendation.ui.groundingStatusLabels.${grounding.displayedGrounding}`,
        undefined,
        { language: lang },
      )
    : null;

  return {
    tierStyle,
    impactStyle,
    macroMetaText,
    effectiveOrigin: grounding.effectiveOrigin,
    originLabel,
    groundingLabel,
    originBadgeText: originLabel
      ? `${safeTranslate(t, "aiRecommendation.ui.originLabel", undefined, { language: lang })}: ${originLabel}`
      : null,
    groundingBadgeText: groundingLabel
      ? `${safeTranslate(t, "aiRecommendation.ui.groundingLabel", undefined, { language: lang })}: ${groundingLabel}`
      : null,
    groundingBadgeClasses: grounding.groundingBadgeClasses,
    groundingTextClasses: grounding.groundingTextClasses,
    referenceText:
      item.referenceCitation ??
      item.lookupSource ??
      safeTranslate(t, "aiRecommendation.ui.unverifiedSourceLabel", undefined, {
        language: lang,
      }),
  };
}
