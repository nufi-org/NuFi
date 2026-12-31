import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import useDailyTips from "@/src/query/hooks/useDailyTips";
import { useModeTokens } from "@/src/modes/useModeTokens";
import type { PersonalizedDailyTip } from "@/src/utils/dailyTips";
import { useProportionalScale } from "@/src/utils/scaling";
import { DailyTipsAllDoneCard, DailyTipsLoadingCard } from "./DailyTipsStates";
import { DailyTipsContentView } from "./DailyTipsContentView";
import { buildTipViewModel } from "./tipViewModel";
import { useDailyTipsController } from "./useDailyTipsController";

interface DailyTipsCardProps {
  effectiveDate: string;
  tips: PersonalizedDailyTip[];
}

const useDailyTipsViewModel = ({
  controller,
  tipsCount,
}: {
  controller: ReturnType<typeof useDailyTipsController>;
  tipsCount: number;
}) => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const { currentTip, actionSpec } = controller;
  return useMemo(() => {
    if (!currentTip) return null;
    if (!actionSpec) return null;
    return buildTipViewModel({
      t,
      tip: currentTip,
      actionSpec,
      safeIndex: controller.safeIndex,
      totalTips: tipsCount,
      isCurrentDone: controller.isCurrentDone,
      showStudy: controller.showStudy,
      isRTL,
    });
  }, [
    actionSpec,
    controller.isCurrentDone,
    controller.safeIndex,
    controller.showStudy,
    currentTip,
    isRTL,
    t,
    tipsCount,
  ]);
};

const DailyTipsCard = ({ effectiveDate, tips }: DailyTipsCardProps) => {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { responsiveSize } = useProportionalScale();
  const tokens = useModeTokens();
  const controller = useDailyTipsController(effectiveDate, tips);
  const vm = useDailyTipsViewModel({ controller, tipsCount: tips.length });

  const cardPadding = Math.max(
    responsiveSize(16, { min: 14, max: 20 }),
    tokens.surfaces.shellWidgets.padding,
  );
  const titleFontSize = responsiveSize(16, { min: 15, max: 18 });
  const bodyFontSize = responsiveSize(14, { min: 13, max: 15 });
  const metaFontSize = responsiveSize(12, { min: 11, max: 13 });
  const iconMutedColor = isDark ? "#a1a1aa" : "#64748b";
  const accentColor = isDark ? "#34d399" : "#059669";

  const currentTip = controller.currentTip;
  const actionSpec = controller.actionSpec;
  if (!currentTip) return null;
  if (!actionSpec) return null;
  if (!vm) return null;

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
    <DailyTipsContentView
      vm={vm}
      controller={controller}
      actionSpec={actionSpec}
      tipsCount={tips.length}
      cardPadding={cardPadding}
      titleFontSize={titleFontSize}
      bodyFontSize={bodyFontSize}
      metaFontSize={metaFontSize}
      accentColor={accentColor}
      iconMutedColor={iconMutedColor}
    />
  );
};

interface DailyTipsProps {
  date?: string;
}

const DailyTips = ({ date }: DailyTipsProps) => {
  const { t } = useTranslation();
  const { responsiveSize } = useProportionalScale();
  const tokens = useModeTokens();
  const { tips, effectiveDate, isLoading } = useDailyTips(date);
  const cardPadding = Math.max(
    responsiveSize(16, { min: 14, max: 20 }),
    tokens.surfaces.shellWidgets.padding,
  );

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
