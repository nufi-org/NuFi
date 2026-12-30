import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { safeTranslate } from "@/src/i18n/safeTranslate";
import type {
  LocalizedRecommendationItem,
  LocalizedScenarioBadge,
} from "@/src/utils/aiRecommendations";
import {
  getBarColorClass,
  getPriorityClasses,
  getScenarioToneClasses,
} from "./recommendationStyles";

export { buildFoodImpactViewModel } from "./foodImpactViewModel";
export { FoodImpactCard } from "./FoodImpactCard";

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
        className={`max-w-full min-w-0 shrink flex-row items-center gap-1.5 rounded-lg border px-2.5 py-1 ${tone.container}`}
        style={{ maxWidth: "100%", minWidth: 0 }}
      >
        <Ionicons name={tone.iconName} size={13} color={tone.icon} />
        <Text
          className={`min-w-0 shrink text-xs font-semibold ${tone.text}`}
          style={{ minWidth: 0, flexShrink: 1 }}
        >
          {badge.title}
        </Text>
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
      className={`max-w-full min-w-0 shrink flex-row items-center gap-1.5 rounded-lg border px-2.5 py-1.5 active:opacity-75 ${tone.container}`}
      style={{ maxWidth: "100%", minWidth: 0 }}
    >
      <Ionicons name={tone.iconName} size={13} color={tone.icon} />
      <Text
        className={`min-w-0 shrink text-xs font-semibold ${tone.text}`}
        style={{ minWidth: 0, flexShrink: 1 }}
      >
        {badge.title}
      </Text>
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
