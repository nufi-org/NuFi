import React from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";

export interface StateCardAction {
  label: string;
  onPress: () => void;
  testID?: string;
}

function resolveStateToneClasses(tone: "neutral" | "error" | "warning") {
  if (tone === "error") {
    return {
      containerClass: "items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900/50 dark:bg-rose-950/30",
      titleClass: "text-center text-sm font-bold text-rose-900 dark:text-rose-200",
      bodyClass: "text-center text-sm font-semibold text-rose-900 dark:text-rose-200",
      buttonClass: "rounded-xl bg-rose-600 px-4 py-2 active:opacity-85",
    };
  }
  if (tone === "warning") {
    return {
      containerClass: "items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-900/50 dark:bg-amber-950/30",
      titleClass: "text-center text-sm font-bold text-amber-900 dark:text-amber-200",
      bodyClass: "text-center text-xs leading-5 text-amber-800 dark:text-amber-300",
      buttonClass: "rounded-xl bg-amber-600 px-4 py-2 active:opacity-85",
    };
  }
  return {
    containerClass: "items-center gap-3 rounded-2xl border border-gray-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900",
    titleClass: "text-center text-sm font-bold text-gray-900 dark:text-zinc-100",
    bodyClass: "text-center text-xs leading-5 text-gray-600 dark:text-zinc-400",
    buttonClass: "rounded-xl bg-emerald-600 px-4 py-2 active:opacity-85",
  };
}

export const InlineStateCard = ({
  testID,
  iconName,
  iconColor,
  title,
  body,
  action,
  tone = "neutral",
}: {
  testID?: string;
  iconName: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  title?: string;
  body: string;
  action?: StateCardAction;
  tone?: "neutral" | "error" | "warning";
}) => {
  const { containerClass, titleClass, bodyClass, buttonClass } =
    resolveStateToneClasses(tone);
  return (
    <View
      testID={testID}
      accessibilityLiveRegion={tone === "error" ? "assertive" : "polite"}
      className={containerClass}
    >
      <Ionicons name={iconName} size={28} color={iconColor} />
      {title ? <Text className={titleClass}>{title}</Text> : null}
      <Text className={bodyClass}>{body}</Text>
      {action ? (
        <Pressable
          testID={action.testID}
          accessibilityRole="button"
          accessibilityLabel={action.label}
          onPress={action.onPress}
          className={buttonClass}
        >
          <Text className="text-xs font-bold text-white">{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

export const InlineLoadingCard = ({
  testID,
  label,
}: {
  testID?: string;
  label: string;
}) => (
  <View
    testID={testID}
    accessibilityLiveRegion="polite"
    className="items-center justify-center gap-3 rounded-2xl border border-gray-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900"
  >
    <ActivityIndicator size="large" color="#059669" />
    <Text className="text-center text-sm font-semibold text-gray-700 dark:text-gray-300">
      {label}
    </Text>
  </View>
);
