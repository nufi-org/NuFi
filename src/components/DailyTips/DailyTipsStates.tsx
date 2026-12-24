import React from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { DailyTipActionSpec } from "@/src/utils/dailyTips";
import type { DailyTipViewModel } from "./tipViewModel";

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
}: {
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
}) => (
  <View className="flex-row flex-wrap items-center justify-between gap-2 pt-0.5">
    <View className="flex-1 flex-row flex-wrap items-center gap-2">
      {actionSpec.mode === "setup_confirm" ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={vm.primaryLabel}
          onPress={onSetupConfirm}
          testID="daily-tips-confirm-action"
          style={{ minHeight: 44 }}
          className="flex-row items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 active:opacity-80"
        >
          <Text className="text-xs font-semibold text-white">
            {vm.primaryLabel}
          </Text>
          <Ionicons name={vm.confirmArrowIcon} size={16} color="#ffffff" />
        </Pressable>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={vm.primaryLabel}
          accessibilityState={{ checked: isCurrentDone }}
          onPress={onToggleDone}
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
            {vm.primaryLabel}
          </Text>
        </Pressable>
      )}

      {actionSpec.mode === "habit_with_location" &&
      actionSpec.target &&
      vm.locationLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={vm.locationLabel}
          onPress={onLocationPress}
          testID="daily-tips-go-location"
          style={{ minHeight: 44 }}
          className="flex-row items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3.5 active:opacity-80 dark:border-emerald-800/70 dark:bg-zinc-900"
        >
          <Ionicons name="locate-outline" size={16} color={accentColor} />
          <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            {vm.locationLabel}
          </Text>
        </Pressable>
      ) : null}

      {canUndoDone ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={vm.undoLabel}
          onPress={onUndoDone}
          testID="daily-tips-undo-done"
          style={{ minHeight: 44 }}
          className="flex-row items-center justify-center gap-1 rounded-xl border border-slate-200 px-2.5 active:opacity-75 dark:border-zinc-700"
        >
          <Ionicons name="arrow-undo-outline" size={15} color={iconMutedColor} />
          <Text className="text-xs font-medium text-gray-600 dark:text-zinc-300">
            {vm.undoLabel}
          </Text>
        </Pressable>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: showStudy }}
        onPress={onToggleStudy}
        testID="daily-tips-toggle-study"
        style={{ minHeight: 44 }}
        className="flex-row items-center justify-center gap-1 px-2 active:opacity-70"
      >
        <Ionicons name="book-outline" size={15} color={iconMutedColor} />
        <Text className="text-xs font-medium text-gray-600 dark:text-zinc-400">
          {vm.studyToggleLabel}
        </Text>
      </Pressable>
    </View>

    {totalTips > 1 ? (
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
    ) : null}
  </View>
);
