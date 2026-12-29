import type { TFunction } from "i18next";
import type {
  DailyTipActionSpec,
  PersonalizedDailyTip,
} from "@/src/utils/dailyTips";

export interface DailyTipViewModel {
  metaLine: string;
  counterText: string;
  titleText: string;
  bodyText: string;
  whyLine: string;
  sourceLine: string;
  studyDetailText: string;
  studyToggleLabel: string;
  primaryLabel: string;
  locationLabel: string | null;
  prevLabel: string;
  nextLabel: string;
  undoLabel: string;
  storageWarningLabel: string;
  prevIconName: "chevron-back" | "chevron-forward";
  nextIconName: "chevron-back" | "chevron-forward";
  confirmArrowIcon: "arrow-back" | "arrow-forward";
}

type LooseTranslate = (
  key: string,
  params?: Record<string, string | number>,
) => string;

const makeTranslator = (t: TFunction): LooseTranslate =>
  t as unknown as LooseTranslate;

function resolvePrimaryLabel(params: {
  tr: LooseTranslate;
  actionSpec: DailyTipActionSpec;
  isCurrentDone: boolean;
}): string {
  const { tr, actionSpec, isCurrentDone } = params;
  if (actionSpec.mode === "setup_confirm") {
    return tr(`dailyTips.cta.${actionSpec.primaryCta}`);
  }
  if (isCurrentDone) return tr("dailyTips.completed");
  if (actionSpec.mode === "habit_with_location") {
    return tr(`dailyTips.cta.${actionSpec.primaryCta}`);
  }
  return tr("dailyTips.markDone");
}

function resolveLocationLabel(params: {
  tr: LooseTranslate;
  actionSpec: DailyTipActionSpec;
}): string | null {
  const { tr, actionSpec } = params;
  if (actionSpec.mode !== "habit_with_location") return null;
  if (!actionSpec.locationCta) return null;
  return tr(`dailyTips.cta.${actionSpec.locationCta}`);
}

export const buildTipViewModel = (params: {
  t: TFunction;
  tip: PersonalizedDailyTip;
  actionSpec: DailyTipActionSpec;
  safeIndex: number;
  totalTips: number;
  isCurrentDone: boolean;
  showStudy: boolean;
  isRTL: boolean;
}): DailyTipViewModel => {
  const {
    t,
    tip,
    actionSpec,
    safeIndex,
    totalTips,
    isCurrentDone,
    showStudy,
    isRTL,
  } = params;
  const tr = makeTranslator(t);

  const categoryText = tr(`dailyTips.categories.${tip.category}`);
  const actionText = tr(tip.actionTagRef.key, tip.actionTagRef.params);
  const primaryLabel = resolvePrimaryLabel({ tr, actionSpec, isCurrentDone });
  const locationLabel = resolveLocationLabel({ tr, actionSpec });

  return {
    metaLine: `${categoryText} · ${actionText}`,
    counterText: `${safeIndex + 1} / ${totalTips}`,
    titleText: tr(tip.titleRef.key, tip.titleRef.params),
    bodyText: tr(tip.bodyRef.key, tip.bodyRef.params),
    whyLine: `${t("dailyTips.whyPrefix")}: ${tr(tip.whyRef.key, tip.whyRef.params)}`,
    sourceLine: `${t("dailyTips.sourcePrefix")}: ${tip.sourceLabel} (${tip.sourceYear})`,
    studyDetailText: tr(tip.studySummaryRef.key, tip.studySummaryRef.params),
    studyToggleLabel: showStudy
      ? t("dailyTips.hideStudyDetails")
      : t("dailyTips.studyDetails"),
    primaryLabel,
    locationLabel,
    prevLabel: t("dailyTips.prevTip"),
    nextLabel: t("dailyTips.nextTip"),
    undoLabel: t("dailyTips.undoDone"),
    storageWarningLabel: t("dailyTips.storageWarning"),
    prevIconName: isRTL ? "chevron-forward" : "chevron-back",
    nextIconName: isRTL ? "chevron-back" : "chevron-forward",
    confirmArrowIcon: isRTL ? "arrow-back" : "arrow-forward",
  };
};
