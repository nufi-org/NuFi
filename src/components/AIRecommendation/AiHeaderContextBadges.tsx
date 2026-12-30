import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { ScenarioPill } from "./RecommendationCards";
import type { AiHeaderModel } from "./aiRecommendationTypes";

const AiContextBadge = ({
  badgeId,
  label,
  iconName,
  chevronName,
  tone,
  tapHint,
  onPress,
}: {
  badgeId: string;
  label: string;
  iconName: React.ComponentProps<typeof Ionicons>["name"];
  chevronName: AiHeaderModel["chevronName"];
  tone: "neutral" | "indigo";
  tapHint: string;
  onPress: () => void;
}) => {
  const isIndigo = tone === "indigo";
  const containerClass = isIndigo
    ? "border-indigo-200 bg-indigo-50 dark:border-indigo-900 dark:bg-indigo-950/60"
    : "border-slate-300 bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800";
  const textClass = isIndigo
    ? "text-indigo-800 dark:text-indigo-200"
    : "text-slate-700 dark:text-slate-300";
  const iconColor = isIndigo ? "#4338CA" : "#475569";
  return (
    <Pressable
      testID={badgeId}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={tapHint}
      onPress={onPress}
      className={`max-w-full min-w-0 shrink flex-row items-center gap-1 rounded-lg border px-2.5 py-1.5 active:opacity-75 ${containerClass}`}
      style={{ maxWidth: "100%", minWidth: 0 }}
    >
      <Ionicons name={iconName} size={13} color={iconColor} />
      <Text
        className={`min-w-0 shrink text-xs font-semibold ${textClass}`}
        style={{ minWidth: 0, flexShrink: 1 }}
      >
        {label}
      </Text>
      <Ionicons name={chevronName} size={12} color={iconColor} />
    </Pressable>
  );
};

export const AiContextBadges = ({
  model,
  onOpenBadge,
}: {
  model: AiHeaderModel;
  onOpenBadge: (badgeId: string) => void;
}) => (
  <FocusHighlight id="context_badges" borderRadius={12}>
    <View className="gap-1.5 border-t border-gray-100 pt-3 dark:border-zinc-800">
      <View className="gap-0.5">
        <Text className="text-xs font-bold text-gray-700 dark:text-gray-300">
          {model.activeScenariosTitle}
        </Text>
        <Text className="text-[11px] text-gray-500 dark:text-gray-400">
          {model.tapHint}
        </Text>
      </View>
      <View className="flex-row flex-wrap gap-1.5">
        {model.showTimeUnverifiedBadge ? (
          <AiContextBadge
            badgeId="ai-time-unverified-badge"
            label={model.timeUnverifiedLabel}
            iconName="time-outline"
            chevronName={model.chevronName}
            tone="neutral"
            tapHint={model.tapHint}
            onPress={() => onOpenBadge("ai-time-unverified-badge")}
          />
        ) : null}
        {model.circadianBadgeLabel ? (
          <AiContextBadge
            badgeId="ai-circadian-schedule-badge"
            label={model.circadianBadgeLabel}
            iconName="moon-outline"
            chevronName={model.chevronName}
            tone="indigo"
            tapHint={model.tapHint}
            onPress={() => onOpenBadge("ai-circadian-schedule-badge")}
          />
        ) : null}
        {model.activeScenarios.map((badge) => (
          <ScenarioPill
            key={badge.id}
            badge={badge}
            isRtl={model.isRtl}
            tapHint={model.tapHint}
            onPress={() => onOpenBadge(badge.id)}
          />
        ))}
      </View>
      {model.degradedLookupNotice ? (
        <Text
          testID="ai-degraded-lookup-notice"
          accessibilityLiveRegion="polite"
          className="mt-1 text-[11px] font-medium text-amber-800 dark:text-amber-300"
        >
          {model.degradedLookupNotice}
        </Text>
      ) : null}
    </View>
  </FocusHighlight>
);


