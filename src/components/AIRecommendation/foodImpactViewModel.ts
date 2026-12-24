import type { TFunction } from "i18next";
import { safeTranslate } from "@/src/i18n/safeTranslate";
import type { LocalizedFoodImpact } from "@/src/utils/aiRecommendations";
import { getFoodImpactStyle, getFoodTierStyle } from "./recommendationStyles";

const resolveGroundingState = (item: LocalizedFoodImpact) => {
  const effectiveOrigin = item.preparationOrigin ?? null;
  const rawRecordGrounding =
    item.recordGroundingStatus ??
    (item.groundingStatus === "verified"
      ? "verified_item"
      : item.groundingStatus === "unverified"
        ? "unverified_item"
        : item.groundingStatus);

  const mustSuppressVerified =
    item.suppressVerifiedBadge === true ||
    item.matchConfidence === "low" ||
    item.lookupStatus === "unverified_lookup" ||
    rawRecordGrounding === "needs_ingredient_check" ||
    rawRecordGrounding === "unverified_item" ||
    rawRecordGrounding === "low_confidence" ||
    (item.ingredientCompleteness === "missing" &&
      (effectiveOrigin === "commercial_standard" ||
        effectiveOrigin === "unknown_origin"));

  const displayedGrounding =
    mustSuppressVerified && rawRecordGrounding === "verified_item"
      ? item.ingredientCompleteness === "missing"
        ? "needs_ingredient_check"
        : "unverified_item"
      : rawRecordGrounding;

  const isVerifiedBadgeAllowed =
    !mustSuppressVerified && displayedGrounding === "verified_item";
  const isCaution =
    displayedGrounding === "needs_ingredient_check" ||
    displayedGrounding === "low_confidence";

  const groundingBadgeClasses = isVerifiedBadgeAllowed
    ? "border-emerald-200 bg-emerald-50 dark:border-emerald-800/60 dark:bg-emerald-950/40"
    : isCaution
      ? "border-amber-200 bg-amber-50 dark:border-amber-800/60 dark:bg-amber-950/40"
      : "border-slate-200 bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800";
  const groundingTextClasses = isVerifiedBadgeAllowed
    ? "text-emerald-800 dark:text-emerald-200"
    : isCaution
      ? "text-amber-900 dark:text-amber-200"
      : "text-slate-700 dark:text-slate-300";

  return {
    effectiveOrigin,
    displayedGrounding,
    groundingBadgeClasses,
    groundingTextClasses,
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
