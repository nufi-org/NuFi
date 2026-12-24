import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { safeTranslate } from "@/src/i18n/safeTranslate";
import type {
  LocalizedFoodImpact,
  LocalizedRecommendationItem,
  LocalizedScenarioBadge,
} from "@/src/utils/aiRecommendations";
import {
  getBarColorClass,
  getFoodImpactStyle,
  getFoodTierStyle,
  getPriorityClasses,
  getScenarioToneClasses,
} from "./recommendationStyles";

export const ScenarioPill = ({
  badge,
  onPress,
  isRtl = false,
  tapHint,
}: {
  badge: LocalizedScenarioBadge;
  onPress?: () => void;
  isRtl?: boolean;
  tapHint?: string;
}) => {
  const tone = getScenarioToneClasses(badge.tone);
  const chevron = isRtl ? "chevron-back" : "chevron-forward";

  if (!onPress) {
    return (
      <View
        className={`flex-row items-center gap-1.5 rounded-lg border px-2.5 py-1 ${tone.container}`}
      >
        <Ionicons name={tone.iconName} size={13} color={tone.icon} />
        <Text className={`text-xs font-semibold ${tone.text}`}>{badge.title}</Text>
      </View>
    );
  }

  return (
    <Pressable
      testID={`ai-scenario-pill-${badge.id}`}
      accessibilityRole="button"
      accessibilityLabel={badge.title}
      accessibilityHint={tapHint}
      onPress={onPress}
      className={`flex-row items-center gap-1.5 rounded-lg border px-2.5 py-1.5 active:opacity-75 ${tone.container}`}
    >
      <Ionicons name={tone.iconName} size={13} color={tone.icon} />
      <Text className={`text-xs font-semibold ${tone.text}`}>{badge.title}</Text>
      <Ionicons name={chevron} size={12} color={tone.icon} />
    </Pressable>
  );
};

export const PillarRow = ({
  label,
  value,
  outOfTenText,
}: {
  label: string;
  value: number | null;
  outOfTenText: string;
}) => {
  const hasValue = typeof value === "number";
  const pct = hasValue
    ? Math.max(4, Math.min(100, Math.round((value / 10) * 100)))
    : 0;

  return (
    <View className="gap-1.5">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 text-xs font-semibold text-gray-800 dark:text-gray-200">
          {label}
        </Text>
        <Text
          style={hasValue ? { fontVariant: ["tabular-nums"] } : undefined}
          className={
            hasValue
              ? "text-xs font-extrabold text-gray-900 dark:text-white"
              : "text-xs font-semibold text-gray-500 dark:text-gray-400"
          }
        >
          {outOfTenText}
        </Text>
      </View>
      <View className="h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-zinc-800">
        {hasValue ? (
          <View
            style={{ width: `${pct}%` }}
            className={`h-full rounded-full ${getBarColorClass(value)}`}
          />
        ) : null}
      </View>
    </View>
  );
};

export const RecommendationCard = ({
  item,
}: {
  item: LocalizedRecommendationItem;
}) => {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === "rtl";
  const style = getPriorityClasses(item.priority);
  const sourceText = `${t("aiRecommendation.ui.sourceLabel")}: ${item.evidenceSource}`;

  return (
    <View
      testID={`ai-rec-card-${item.id}`}
      className={`gap-2 rounded-2xl border p-3.5 ${style.card}`}
    >
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className={`rounded-md px-2 py-0.5 ${style.badge}`}>
          <Text className={`text-[11px] font-bold ${style.badgeText}`}>
            {safeTranslate(
              t,
              `aiRecommendation.priorities.${item.priority}`,
              undefined,
              { language: i18n.language },
            )}
          </Text>
        </View>
        <Text className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
          {sourceText}
        </Text>
      </View>

      <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
        {item.title}
      </Text>
      <Text className="text-xs leading-5 text-gray-700 dark:text-gray-300">
        {item.body}
      </Text>

      <View className="mt-0.5 flex-row items-start gap-2 rounded-xl bg-gray-50 p-2.5 dark:bg-zinc-800/80">
        <Ionicons
          name={isRtl ? "arrow-back-circle" : "arrow-forward-circle"}
          size={16}
          color={style.accent}
          style={{ marginTop: 1 }}
        />
        <View className="flex-1 gap-0.5">
          <Text className="text-[11px] font-bold text-gray-600 dark:text-gray-400">
            {t("aiRecommendation.ui.actionLabel")}
          </Text>
          <Text className="text-xs font-semibold leading-4 text-gray-900 dark:text-gray-100">
            {item.actionTip}
          </Text>
        </View>
      </View>
    </View>
  );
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
  const groundingBadgeClasses = isVerifiedBadgeAllowed
    ? "border-emerald-200 bg-emerald-50 dark:border-emerald-800/60 dark:bg-emerald-950/40"
    : displayedGrounding === "needs_ingredient_check" ||
        displayedGrounding === "low_confidence"
      ? "border-amber-200 bg-amber-50 dark:border-amber-800/60 dark:bg-amber-950/40"
      : "border-slate-200 bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800";
  const groundingTextClasses = isVerifiedBadgeAllowed
    ? "text-emerald-800 dark:text-emerald-200"
    : displayedGrounding === "needs_ingredient_check" ||
        displayedGrounding === "low_confidence"
      ? "text-amber-900 dark:text-amber-200"
      : "text-slate-700 dark:text-slate-300";

  const originLabel = effectiveOrigin
    ? safeTranslate(
        t,
        `aiRecommendation.ui.preparationOriginLabels.${effectiveOrigin}`,
        undefined,
        { language: lang },
      )
    : null;
  const groundingLabel = displayedGrounding
    ? safeTranslate(
        t,
        `aiRecommendation.ui.groundingStatusLabels.${displayedGrounding}`,
        undefined,
        { language: lang },
      )
    : null;
  const originBadgeText = originLabel
    ? `${safeTranslate(t, "aiRecommendation.ui.originLabel", undefined, { language: lang })}: ${originLabel}`
    : null;
  const groundingBadgeText = groundingLabel
    ? `${safeTranslate(t, "aiRecommendation.ui.groundingLabel", undefined, { language: lang })}: ${groundingLabel}`
    : null;
  const referenceText =
    item.referenceCitation ??
    item.lookupSource ??
    safeTranslate(t, "aiRecommendation.ui.unverifiedSourceLabel", undefined, {
      language: lang,
    });

  return {
    tierStyle,
    impactStyle,
    macroMetaText,
    effectiveOrigin,
    originLabel,
    groundingLabel,
    originBadgeText,
    groundingBadgeText,
    groundingBadgeClasses,
    groundingTextClasses,
    referenceText,
  };
}

export const FoodImpactCard = ({ item }: { item: LocalizedFoodImpact }) => {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const vm = buildFoodImpactViewModel(item, t, lang);

  return (
    <View
      testID={`ai-food-impact-${item.id}`}
      className="gap-2 rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1 gap-0.5">
          <Text className="text-sm font-bold text-gray-950 dark:text-white">
            {item.name}
          </Text>
          <Text className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
            {vm.macroMetaText}
          </Text>
        </View>

        <View className={`rounded-md px-2 py-0.5 ${vm.tierStyle.badge}`}>
          <Text className={`text-[11px] font-bold ${vm.tierStyle.text}`}>
            {safeTranslate(
              t,
              `aiRecommendation.tiers.${item.qualityTier}`,
              undefined,
              { language: lang },
            )}
          </Text>
        </View>
      </View>

      {item.lookupSource ||
      item.referenceCitation ||
      item.novaGroup !== null ||
      item.lookupStatus === "unverified_lookup" ||
      vm.originLabel ||
      vm.groundingLabel ? (
        <View className="gap-1">
          <View className="flex-row flex-wrap items-center gap-1.5">
            {item.novaGroup !== null ? (
              <View className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 dark:border-zinc-700 dark:bg-zinc-800">
                <Text className="text-[10px] font-bold text-gray-700 dark:text-gray-300">
                  {safeTranslate(
                    t,
                    "aiRecommendation.ui.novaGroupLabel",
                    { group: item.novaGroup },
                    { language: lang },
                  )}
                </Text>
              </View>
            ) : null}
            {vm.originBadgeText ? (
              <View
                testID={`ai-food-origin-${item.id}`}
                className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 dark:border-indigo-800/60 dark:bg-indigo-950/40"
              >
                <Text className="text-[10px] font-bold text-indigo-800 dark:text-indigo-200">
                  {vm.originBadgeText}
                </Text>
              </View>
            ) : null}
            {vm.groundingBadgeText ? (
              <View
                testID={`ai-food-grounding-${item.id}`}
                className={`rounded-md border px-2 py-0.5 ${vm.groundingBadgeClasses}`}
              >
                <Text className={`text-[10px] font-bold ${vm.groundingTextClasses}`}>
                  {vm.groundingBadgeText}
                </Text>
              </View>
            ) : null}
          </View>
          <Text className="text-[10px] font-medium text-gray-500 dark:text-gray-400">
            {vm.referenceText}
          </Text>
        </View>
      ) : null}

      {item.positiveHighlights.length > 0 ? (
        <View className="gap-1">
          <Text className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
            {t("aiRecommendation.ui.positiveHighlightsTitle")}
          </Text>
          <View className="flex-row flex-wrap gap-1.5">
            {item.positiveHighlights.map((note, idx) => (
              <View
                key={`${item.id}-pos-${idx}`}
                className="rounded-md bg-emerald-50 px-2 py-1 dark:bg-emerald-950/40"
              >
                <Text className="text-[11px] text-emerald-800 dark:text-emerald-200">
                  {note}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {item.cookingAndNutrientNotes.length > 0 ? (
        <View className="gap-1">
          <Text className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
            {t("aiRecommendation.ui.cookingNotesTitle")}
          </Text>
          <View className="flex-row flex-wrap gap-1.5">
            {item.cookingAndNutrientNotes.map((note, idx) => (
              <View
                key={`${item.id}-cook-${idx}`}
                className="rounded-md bg-amber-50 px-2 py-1 dark:bg-amber-950/40"
              >
                <Text className="text-[11px] text-amber-900 dark:text-amber-200">
                  {note}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {item.positiveHighlights.length === 0 &&
      item.cookingAndNutrientNotes.length === 0 &&
      item.qualityReasons.length > 0 ? (
        <View className="flex-row flex-wrap gap-1.5">
          {item.qualityReasons.map((reason, idx) => (
            <View
              key={`${item.id}-r-${idx}`}
              className="rounded-md bg-gray-100 px-2 py-1 dark:bg-zinc-800"
            >
              <Text className="text-[11px] text-gray-700 dark:text-gray-300">
                {reason}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View
        className={`flex-row items-start gap-2 rounded-xl border p-2.5 ${vm.impactStyle.badge}`}
      >
        <Ionicons
          name={vm.impactStyle.icon}
          size={15}
          color={vm.impactStyle.color}
          style={{ marginTop: 1 }}
        />
        <View className="flex-1 gap-0.5">
          <Text className={`text-[11px] font-bold ${vm.impactStyle.text}`}>
            {safeTranslate(
              t,
              `aiRecommendation.impactTones.${item.impactTone}`,
              undefined,
              { language: lang },
            )}
          </Text>
          <Text className="text-xs leading-4 text-gray-800 dark:text-gray-200">
            {item.personalImpact}
          </Text>
        </View>
      </View>
    </View>
  );
};
