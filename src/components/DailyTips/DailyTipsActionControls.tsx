import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { DailyTipActionSpec } from "@/src/utils/dailyTips";
import type { DailyTipViewModel } from "./tipViewModel";

export interface DailyTipsActionsRowProps {
  vm: DailyTipViewModel;
  actionSpec: DailyTipActionSpec;
  isCurrentDone: boolean;
  showStudy: boolean;
  canUndoDone: boolean;
  totalTips: number;
  accentColor: string;
  iconMutedColor: string;
  onSetupConfirm: () => void;
  onToggleDone: () => void;
  onUndoDone: () => void;
  onLocationPress: () => void;
  onToggleStudy: () => void;
  onPrev: () => void;
  onNext: () => void;
}

interface SetupConfirmButtonProps {
  label: string;
  iconName: DailyTipViewModel["confirmArrowIcon"];
  onPress: () => void;
}

export const DailyTipsSetupConfirmButton = ({
  label,
  iconName,
  onPress,
}: SetupConfirmButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    onPress={onPress}
    testID="daily-tips-confirm-action"
    style={{ minHeight: 44 }}
    className="flex-row items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 active:opacity-80"
  >
    <Text className="text-xs font-semibold text-white">{label}</Text>
    <Ionicons name={iconName} size={16} color="#ffffff" />
  </Pressable>
);

interface ToggleDoneButtonProps {
  label: string;
  isCurrentDone: boolean;
  accentColor: string;
  onPress: () => void;
}

export const DailyTipsToggleDoneButton = ({
  label,
  isCurrentDone,
  accentColor,
  onPress,
}: ToggleDoneButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ checked: isCurrentDone }}
    onPress={onPress}
    testID="daily-tips-mark-done"
    style={{ minHeight: 44 }}
    className={
      isCurrentDone
        ? "flex-row items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 active:opacity-80"
        : "flex-row items-center justify-center gap-1.5 rounded-xl bg-emerald-50 px-3.5 active:opacity-80 dark:bg-emerald-950/60"
    }
  >
    <Ionicons
      name={isCurrentDone ? "checkmark-circle" : "checkmark-outline"}
      size={17}
      color={isCurrentDone ? "#ffffff" : accentColor}
    />
    <Text
      className={
        isCurrentDone
          ? "text-xs font-semibold text-white"
          : "text-xs font-semibold text-emerald-700 dark:text-emerald-300"
      }
    >
      {label}
    </Text>
  </Pressable>
);

interface LocationActionProps {
  actionSpec: DailyTipActionSpec;
  locationLabel: string | null;
  accentColor: string;
  onPress: () => void;
}

export const DailyTipsLocationAction = ({
  actionSpec,
  locationLabel,
  accentColor,
  onPress,
}: LocationActionProps) => {
  const resolvedLabel = locationLabel ?? "";
  const visible = actionSpec.mode === "habit_with_location" &&
    Boolean(actionSpec.target) &&
    resolvedLabel.length > 0;
  if (!visible) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={resolvedLabel}
      onPress={onPress}
      testID="daily-tips-go-location"
      style={{ minHeight: 44 }}
      className="flex-row items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3.5 active:opacity-80 dark:border-emerald-800/70 dark:bg-zinc-900"
    >
      <Ionicons name="locate-outline" size={16} color={accentColor} />
      <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        {resolvedLabel}
      </Text>
    </Pressable>
  );
};

interface UndoDoneButtonProps {
  visible: boolean;
  label: string;
  iconMutedColor: string;
  onPress: () => void;
}

export const DailyTipsUndoDoneButton = ({
  visible,
  label,
  iconMutedColor,
  onPress,
}: UndoDoneButtonProps) => {
  if (!visible) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID="daily-tips-undo-done"
      style={{ minHeight: 44 }}
      className="flex-row items-center justify-center gap-1 rounded-xl border border-slate-200 px-2.5 active:opacity-75 dark:border-zinc-700"
    >
      <Ionicons name="arrow-undo-outline" size={15} color={iconMutedColor} />
      <Text className="text-xs font-medium text-gray-600 dark:text-zinc-300">
        {label}
      </Text>
    </Pressable>
  );
};

interface StudyToggleButtonProps {
  label: string;
  showStudy: boolean;
  iconMutedColor: string;
  onPress: () => void;
}

export const DailyTipsStudyToggleButton = ({
  label,
  showStudy,
  iconMutedColor,
  onPress,
}: StudyToggleButtonProps) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ expanded: showStudy }}
    onPress={onPress}
    testID="daily-tips-toggle-study"
    style={{ minHeight: 44 }}
    className="flex-row items-center justify-center gap-1 px-2 active:opacity-70"
  >
    <Ionicons name="book-outline" size={15} color={iconMutedColor} />
    <Text className="text-xs font-medium text-gray-600 dark:text-zinc-400">
      {label}
    </Text>
  </Pressable>
);

interface NavigationButtonsProps {
  totalTips: number;
  vm: DailyTipViewModel;
  iconMutedColor: string;
  onPrev: () => void;
  onNext: () => void;
}

export const DailyTipsNavigationButtons = ({
  totalTips,
  vm,
  iconMutedColor,
  onPrev,
  onNext,
}: NavigationButtonsProps) => {
  if (totalTips <= 1) return null;
  return (
    <View className="flex-row items-center gap-1">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={vm.prevLabel}
        onPress={onPrev}
        testID="daily-tips-prev"
        style={{ minWidth: 44, minHeight: 44 }}
        className="items-center justify-center rounded-xl active:bg-gray-100 dark:active:bg-zinc-800"
      >
        <Ionicons name={vm.prevIconName} size={18} color={iconMutedColor} />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={vm.nextLabel}
        onPress={onNext}
        testID="daily-tips-next"
        style={{ minWidth: 44, minHeight: 44 }}
        className="items-center justify-center rounded-xl active:bg-gray-100 dark:active:bg-zinc-800"
      >
        <Ionicons name={vm.nextIconName} size={18} color={iconMutedColor} />
      </Pressable>
    </View>
  );
};
