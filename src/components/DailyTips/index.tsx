import { useMemo } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import useDailyTips from "@/src/query/hooks/useDailyTips";
import type { PersonalizedDailyTip } from "@/src/utils/dailyTips";
import { useProportionalScale } from "@/src/utils/scaling";
import {
  DailyTipsActionsRow,
  DailyTipsAllDoneCard,
  DailyTipsLoadingCard,
} from "./DailyTipsStates";
import { buildTipViewModel } from "./tipViewModel";
import { useDailyTipsController } from "./useDailyTipsController";

interface DailyTipsCardProps {
  effectiveDate: string;
  tips: PersonalizedDailyTip[];
}

const DailyTipsCard = ({ effectiveDate, tips }: DailyTipsCardProps) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { responsiveSize } = useProportionalScale();
  const controller = useDailyTipsController(effectiveDate, tips);

  const cardPadding = responsiveSize(16, { min: 14, max: 20 });
  const titleFontSize = responsiveSize(16, { min: 15, max: 18 });
  const bodyFontSize = responsiveSize(14, { min: 13, max: 15 });
  const metaFontSize = responsiveSize(12, { min: 11, max: 13 });
  const iconMutedColor = isDark ? "#a1a1aa" : "#64748b";
  const accentColor = isDark ? "#34d399" : "#059669";

  const vm = useMemo(
    () =>
      controller.currentTip && controller.actionSpec
        ? buildTipViewModel({
            t,
            tip: controller.currentTip,
            actionSpec: controller.actionSpec,
            safeIndex: controller.safeIndex,
            totalTips: tips.length,
            isCurrentDone: controller.isCurrentDone,
            showStudy: controller.showStudy,
            isRTL,
          })
        : null,
    [
      controller.actionSpec,
      controller.currentTip,
      controller.isCurrentDone,
      controller.safeIndex,
      controller.showStudy,
      isRTL,
      t,
      tips.length,
    ],
  );

  if (!controller.currentTip || !controller.actionSpec || !vm) {
    return null;
  }

  if (controller.allDone) {
    return (
      <DailyTipsAllDoneCard
        cardPadding={cardPadding}
        titleFontSize={titleFontSize}
        bodyFontSize={bodyFontSize}
        accentColor={accentColor}
        title={t("dailyTips.allDoneTitle")}
        body={t("dailyTips.allDoneBody")}
        resetLabel={t("dailyTips.resetDone")}
        onReset={controller.handleResetDone}
      />
    );
  }

  return (
    <View
      testID="daily-tips-card"
      style={{ padding: cardPadding, gap: 12 }}
      className="rounded-2xl border border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
    >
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

      <DailyTipsActionsRow
        vm={vm}
        actionSpec={controller.actionSpec}
        isCurrentDone={controller.isCurrentDone}
        showStudy={controller.showStudy}
        canUndoDone={controller.canUndoDone}
        totalTips={tips.length}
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
};

interface DailyTipsProps {
  date?: string;
}

const DailyTips = ({ date }: DailyTipsProps) => {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const { tips, effectiveDate, isLoading } = useDailyTips(date);
  const cardPadding = responsiveSize(16, { min: 14, max: 20 });

  if (isLoading && tips.length === 0) {
    return (
      <DailyTipsLoadingCard
        cardPadding={cardPadding}
        loadingLabel={t("dailyTips.loading")}
      />
    );
  }

  return (
    <DailyTipsCard
      key={effectiveDate}
      effectiveDate={effectiveDate}
      tips={tips}
    />
  );
};

export default DailyTips;
