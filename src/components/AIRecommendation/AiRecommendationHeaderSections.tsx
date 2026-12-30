import React from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type {
  AiCompactModel,
  AiHeaderModel,
  AiStatusModel,
} from "./aiRecommendationTypes";
import { AiContextBadges } from "./AiHeaderContextBadges";
import { ScenarioPill } from "./RecommendationCards";

export const AiLoadingCard = ({ status }: { status: AiStatusModel }) => (
  <View
    testID="ai-recommendation-loading"
    accessibilityLiveRegion="polite"
    className="items-center justify-center gap-3 rounded-2xl border border-gray-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900"
  >
    <ActivityIndicator size="large" color="#059669" />
    <Text className="text-center text-sm font-semibold text-gray-700 dark:text-gray-300">
      {status.loadingLabel}
    </Text>
  </View>
);

export const AiErrorCard = ({
  status,
  onRetry,
}: {
  status: AiStatusModel;
  onRetry: () => void;
}) => (
  <View
    testID="ai-recommendation-error"
    accessibilityLiveRegion="assertive"
    className="items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900/50 dark:bg-rose-950/30"
  >
    <Ionicons name="alert-circle-outline" size={28} color="#E11D48" />
    <Text className="text-center text-sm font-semibold text-rose-900 dark:text-rose-200">
      {status.errorLabel}
    </Text>
    <Pressable
      accessibilityRole="button"
      onPress={onRetry}
      className="rounded-xl bg-rose-600 px-4 py-2 active:opacity-85"
    >
      <Text className="text-xs font-bold text-white">{status.retryLabel}</Text>
    </Pressable>
  </View>
);

export const AiCompactWidget = ({
  model,
  onPress,
}: {
  model: AiCompactModel;
  onPress: () => void;
}) => (
  <Pressable
    testID="ai-recommendation-compact-widget"
    accessibilityRole="button"
    accessibilityLabel={model.accessibilityLabel}
    onPress={onPress}
    className="gap-2.5 rounded-2xl border border-emerald-200 bg-white p-3.5 active:opacity-90 dark:border-emerald-900/50 dark:bg-zinc-900"
  >
    <View className="w-full min-w-0 flex-row items-center justify-between gap-2">
      <View className="min-w-0 flex-1 flex-row items-center gap-2.5">
        <View
          style={{ width: model.heroScoreSize, height: model.heroScoreSize }}
          className={`shrink-0 items-center justify-center rounded-2xl ${model.scoreBadgeBgClass}`}
        >
          <Text
            style={model.hasScore ? { fontVariant: ["tabular-nums"] } : undefined}
            className={`text-center font-black ${model.scoreTextClass}`}
          >
            {model.scoreText}
          </Text>
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text
            style={{ fontSize: model.heroTitleSize }}
            className="min-w-0 shrink font-extrabold text-gray-950 dark:text-white"
          >
            {model.title}
          </Text>
          <Text className="min-w-0 shrink text-xs font-medium text-gray-600 dark:text-gray-400">
            {model.subtitle}
          </Text>
        </View>
      </View>

      <View className="shrink-0 flex-row items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 dark:bg-emerald-950/60">
        <Text className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
          {model.openCta}
        </Text>
        <Ionicons name={model.chevronName} size={13} color="#059669" />
      </View>
    </View>

    <View className="flex-row flex-wrap gap-1.5">
      {model.topBadges.map((badge) => (
        <ScenarioPill key={badge.id} badge={badge} />
      ))}
    </View>

    <Text
      numberOfLines={2}
      className="text-xs leading-5 text-gray-700 dark:text-gray-300"
    >
      {model.suggestion}
    </Text>
  </Pressable>
);

const AiHeaderTopRow = ({
  model,
  onRefresh,
}: {
  model: AiHeaderModel;
  onRefresh: () => void;
}) => {
  const textAlign: "left" | "right" = model.isRtl ? "right" : "left";
  const titleStyle = {
    fontSize: model.heroTitleSize,
    textAlign,
    ...(model.hasScore ? { fontVariant: ["tabular-nums"] as const } : {}),
  };
  return (
    <View className="w-full min-w-0 flex-row items-center justify-between gap-3">
      <View className="min-w-0 flex-1 gap-1">
        <Text
          style={{ textAlign }}
          className={`text-xs font-bold uppercase ${model.eyebrowClass}`}
        >
          {model.eyebrowText}
        </Text>
        <Text
          testID="ai-recommendation-hero-title"
          style={titleStyle}
          className="w-full min-w-0 font-extrabold text-gray-950 dark:text-white"
        >
          {model.heroTitleText}
        </Text>
        <Text
          style={{ textAlign }}
          className="text-xs font-medium text-gray-600 dark:text-gray-400"
        >
          {model.subtitleText}
        </Text>
      </View>

      <View className="shrink-0 items-end gap-2">
        <View
          testID="ai-recommendation-score-badge"
          style={{ width: model.heroScoreSize, height: model.heroScoreSize }}
          className={`items-center justify-center rounded-2xl ${model.scoreBadgeBgClass}`}
        >
          <Text
            style={model.hasScore ? { fontVariant: ["tabular-nums"] } : undefined}
            className={model.scoreTextClass}
          >
            {model.scoreText}
          </Text>
        </View>
        <AiRefreshButton model={model} onRefresh={onRefresh} />
      </View>
    </View>
  );
};

const AiRefreshButton = ({
  model,
  onRefresh,
}: {
  model: AiHeaderModel;
  onRefresh: () => void;
}) => (
  <Pressable
    testID="ai-recommendation-refresh"
    accessibilityRole="button"
    accessibilityLabel={model.refreshLabel}
    onPress={onRefresh}
    className="flex-row items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
  >
    <Ionicons
      name="refresh-outline"
      size={13}
      color={model.isFetching ? "#059669" : "#6B7280"}
    />
    <Text className="text-[11px] font-bold text-gray-700 dark:text-gray-300">
      {model.refreshLabel}
    </Text>
  </Pressable>
);


export const AiHeaderSection = ({
  model,
  onRefresh,
  onOpenBadge,
}: {
  model: AiHeaderModel;
  onRefresh: () => void;
  onOpenBadge: (badgeId: string) => void;
}) => (
  <View
    className={`gap-3 rounded-2xl border bg-white p-4 dark:bg-zinc-900 ${model.cardBorderClass}`}
  >
    <AiHeaderTopRow model={model} onRefresh={onRefresh} />
    <AiContextBadges model={model} onOpenBadge={onOpenBadge} />
  </View>
);
