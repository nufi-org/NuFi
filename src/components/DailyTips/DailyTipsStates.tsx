import React from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  DailyTipsLocationAction,
  DailyTipsNavigationButtons,
  DailyTipsSetupConfirmButton,
  DailyTipsStudyToggleButton,
  DailyTipsToggleDoneButton,
  DailyTipsUndoDoneButton,
  type DailyTipsActionsRowProps,
} from "./DailyTipsActionControls";

export type { DailyTipsActionsRowProps } from "./DailyTipsActionControls";

export const DailyTipsLoadingCard = ({
  cardPadding,
  loadingLabel,
}: {
  cardPadding: number;
  loadingLabel: string;
}) => (
  <View
    style={{ padding: cardPadding }}
    className="rounded-2xl border border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
  >
    <Text className="text-sm text-gray-500 dark:text-zinc-400">
      {loadingLabel}
    </Text>
  </View>
);

export const DailyTipsAllDoneCard = ({
  cardPadding,
  titleFontSize,
  bodyFontSize,
  accentColor,
  title,
  body,
  resetLabel,
  onReset,
}: {
  cardPadding: number;
  titleFontSize: number;
  bodyFontSize: number;
  accentColor: string;
  title: string;
  body: string;
  resetLabel: string;
  onReset: () => void;
}) => (
  <View
    testID="daily-tips-card"
    style={{ padding: cardPadding, gap: 10 }}
    className="rounded-2xl border border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/50 dark:bg-emerald-950/30"
  >
    <View className="flex-row items-center gap-2">
      <Ionicons name="checkmark-circle" size={20} color={accentColor} />
      <Text
        style={{ fontSize: titleFontSize }}
        className="flex-1 font-bold text-gray-900 dark:text-white"
      >
        {title}
      </Text>
    </View>
    <Text
      style={{ fontSize: bodyFontSize }}
      className="leading-5 text-gray-600 dark:text-zinc-300"
    >
      {body}
    </Text>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={resetLabel}
      onPress={onReset}
      style={{ minHeight: 44 }}
      className="self-start flex-row items-center justify-center rounded-xl border border-emerald-300 px-4 py-2 active:opacity-75 dark:border-emerald-800"
    >
      <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
        {resetLabel}
      </Text>
    </Pressable>
  </View>
);

export const DailyTipsActionsRow = ({
  vm,
  actionSpec,
  isCurrentDone,
  showStudy,
  canUndoDone,
  totalTips,
  accentColor,
  iconMutedColor,
  onSetupConfirm,
  onToggleDone,
  onUndoDone,
  onLocationPress,
  onToggleStudy,
  onPrev,
  onNext,
}: DailyTipsActionsRowProps) => (
  <View className="flex-row flex-wrap items-center justify-between gap-2 pt-0.5">
    <View className="flex-1 flex-row flex-wrap items-center gap-2">
      {actionSpec.mode === "setup_confirm" ? (
        <DailyTipsSetupConfirmButton
          label={vm.primaryLabel}
          iconName={vm.confirmArrowIcon}
          onPress={onSetupConfirm}
        />
      ) : (
        <DailyTipsToggleDoneButton
          label={vm.primaryLabel}
          isCurrentDone={isCurrentDone}
          accentColor={accentColor}
          onPress={onToggleDone}
        />
      )}
      <DailyTipsLocationAction
        actionSpec={actionSpec}
        locationLabel={vm.locationLabel}
        accentColor={accentColor}
        onPress={onLocationPress}
      />
      <DailyTipsUndoDoneButton
        visible={canUndoDone}
        label={vm.undoLabel}
        iconMutedColor={iconMutedColor}
        onPress={onUndoDone}
      />
      <DailyTipsStudyToggleButton
        label={vm.studyToggleLabel}
        showStudy={showStudy}
        iconMutedColor={iconMutedColor}
        onPress={onToggleStudy}
      />
    </View>
    <DailyTipsNavigationButtons
      totalTips={totalTips}
      vm={vm}
      iconMutedColor={iconMutedColor}
      onPrev={onPrev}
      onNext={onNext}
    />
  </View>
);
