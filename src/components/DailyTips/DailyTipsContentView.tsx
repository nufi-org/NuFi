import React from "react";
import { Text, View } from "react-native";
import type { DailyTipActionSpec } from "@/src/utils/dailyTips";
import { DailyTipsActionsRow } from "./DailyTipsStates";
import type { DailyTipViewModel } from "./tipViewModel";
import type { useDailyTipsController } from "./useDailyTipsController";

const DailyTipsHeader = ({
  vm,
  metaFontSize,
}: {
  vm: DailyTipViewModel;
  metaFontSize: number;
}) => (
  <View className="flex-row items-center justify-between gap-3">
    <Text
      numberOfLines={1}
      style={{ fontSize: metaFontSize }}
      className="flex-1 font-medium text-emerald-700 dark:text-emerald-400"
    >
      {vm.metaLine}
    </Text>
    <Text
      style={{ fontSize: metaFontSize, fontVariant: ["tabular-nums"] }}
      className="font-medium text-gray-500 dark:text-zinc-400"
    >
      {vm.counterText}
    </Text>
  </View>
);

const DailyTipsBodyText = ({
  vm,
  titleFontSize,
  bodyFontSize,
}: {
  vm: DailyTipViewModel;
  titleFontSize: number;
  bodyFontSize: number;
}) => (
  <View className="gap-1.5">
    <Text
      style={{ fontSize: titleFontSize }}
      className="font-bold leading-6 text-gray-900 dark:text-white"
    >
      {vm.titleText}
    </Text>
    <Text
      style={{ fontSize: bodyFontSize }}
      className="leading-5 text-gray-700 dark:text-zinc-300"
    >
      {vm.bodyText}
    </Text>
  </View>
);

const DailyTipsMetaDetails = ({
  controller,
  vm,
  metaFontSize,
}: {
  controller: ReturnType<typeof useDailyTipsController>;
  vm: DailyTipViewModel;
  metaFontSize: number;
}) => (
  <View className="gap-1 border-t border-gray-100 pt-2.5 dark:border-zinc-800">
    <Text
      style={{ fontSize: metaFontSize }}
      className="text-gray-500 dark:text-zinc-400"
    >
      {vm.whyLine}
    </Text>
    <Text
      style={{ fontSize: metaFontSize }}
      className="font-medium text-gray-600 dark:text-zinc-300"
    >
      {vm.sourceLine}
    </Text>
    {controller.showStudy ? (
      <Text
        testID="daily-tips-study-detail"
        style={{ fontSize: metaFontSize }}
        className="pt-1 leading-5 text-gray-600 dark:text-zinc-300"
      >
        {vm.studyDetailText}
      </Text>
    ) : null}
    {controller.storageWarning ? (
      <Text
        testID="daily-tips-storage-warning"
        accessibilityLiveRegion="polite"
        style={{ fontSize: metaFontSize }}
        className="pt-1 font-medium text-amber-700 dark:text-amber-300"
      >
        {vm.storageWarningLabel}
      </Text>
    ) : null}
  </View>
);

interface DailyTipsContentViewProps {
  vm: DailyTipViewModel;
  controller: ReturnType<typeof useDailyTipsController>;
  actionSpec: DailyTipActionSpec;
  tipsCount: number;
  cardPadding: number;
  titleFontSize: number;
  bodyFontSize: number;
  metaFontSize: number;
  accentColor: string;
  iconMutedColor: string;
}

export const DailyTipsContentView = ({
  vm,
  controller,
  actionSpec,
  tipsCount,
  cardPadding,
  titleFontSize,
  bodyFontSize,
  metaFontSize,
  accentColor,
  iconMutedColor,
}: DailyTipsContentViewProps) => (
  <View
    testID="daily-tips-card"
    style={{ padding: cardPadding, gap: 12 }}
    className="rounded-2xl border border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
  >
    <DailyTipsHeader vm={vm} metaFontSize={metaFontSize} />
    <DailyTipsBodyText
      vm={vm}
      titleFontSize={titleFontSize}
      bodyFontSize={bodyFontSize}
    />
    <DailyTipsMetaDetails
      controller={controller}
      vm={vm}
      metaFontSize={metaFontSize}
    />
    <DailyTipsActionsRow
      vm={vm}
      actionSpec={actionSpec}
      isCurrentDone={controller.isCurrentDone}
      showStudy={controller.showStudy}
      canUndoDone={controller.canUndoDone}
      totalTips={tipsCount}
      accentColor={accentColor}
      iconMutedColor={iconMutedColor}
      onSetupConfirm={controller.handleSetupConfirmPress}
      onToggleDone={controller.handleToggleDone}
      onUndoDone={controller.handleUndoDone}
      onLocationPress={controller.handleLocationPress}
      onToggleStudy={controller.toggleStudy}
      onPrev={controller.handlePrev}
      onNext={controller.handleNext}
    />
  </View>
);
