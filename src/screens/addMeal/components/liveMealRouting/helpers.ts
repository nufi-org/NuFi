import type { TFunction } from "i18next";
import type {
  LiveMealSnapshot,
  RoutedItemDecision,
  RoutingNotice,
} from "@/src/utils/nutritionSystem";

interface NoticeFormatContext {
  t: TFunction;
  notice: RoutingNotice;
  slotLabel: string;
  suggestedLabel: string;
}

type NoticeFormatter = (ctx: NoticeFormatContext) => string;

const NOTICE_FORMATTERS: Record<RoutingNotice["kind"], NoticeFormatter> = {
  off_day_active: ({ t }) =>
    t("home.addMeal.routing.NOTICE_OFF_DAY_ACTIVE"),
  over_cap_learned_kept: ({ t, notice, slotLabel }) =>
    t("home.addMeal.routing.NOTICE_OVER_CAP_LEARNED_KEPT", {
      slot: slotLabel,
      count: notice.count ?? 1,
    }),
  strict_overflow_rerouted: ({ t, slotLabel, suggestedLabel }) =>
    t("home.addMeal.routing.NOTICE_STRICT_OVERFLOW_REROUTED", {
      slot: slotLabel,
      suggested: suggestedLabel,
    }),
  all_slots_full_fallback: ({ t, slotLabel }) =>
    t("home.addMeal.routing.NOTICE_ALL_SLOTS_FULL_FALLBACK", {
      slot: slotLabel,
    }),
  follow_up_addon_hint: ({ t, suggestedLabel }) =>
    t("home.addMeal.routing.NOTICE_FOLLOW_UP_ADDON_HINT", {
      suggested: suggestedLabel,
    }),
  switch_cost_held: ({ t, slotLabel }) =>
    t("home.addMeal.routing.NOTICE_SWITCH_COST_HELD", {
      slot: slotLabel,
    }),
  anti_thrash_held: ({ t, slotLabel }) =>
    t("home.addMeal.routing.NOTICE_ANTI_THRASH_HELD", {
      slot: slotLabel,
    }),
  slot_missing_fallback: ({ t }) =>
    t("home.addMeal.routing.NOTICE_SLOT_MISSING_FALLBACK"),
  low_confidence_suggestion: ({ t, suggestedLabel }) =>
    t("home.addMeal.routing.NOTICE_LOW_CONFIDENCE_SUGGESTION", {
      suggested: suggestedLabel,
    }),
  locked_overflow_warning: ({ t, notice }) =>
    t("home.addMeal.routing.NOTICE_LOCKED_OVERFLOW_WARNING", {
      kcal: notice.deltaKcal ?? 0,
    }),
  real_daily_overage: ({ t, notice }) =>
    t("home.addMeal.routing.NOTICE_REAL_DAILY_OVERAGE", {
      kcal: notice.deltaKcal ?? 0,
    }),
};

export const getReasonLabelKey = (
  decision: RoutedItemDecision | null,
): string => {
  if (!decision) return "home.addMeal.routing.REASON_SEQUENTIAL_LIVE_SCAN";
  switch (decision.routingSource) {
    case "manual_override":
      return "home.addMeal.routing.REASON_MANUAL_OVERRIDE";
    case "learned_preference":
      return "home.addMeal.routing.REASON_LEARNED_PREFERENCE";
    case "semantic_beverage":
      return "home.addMeal.routing.REASON_SEMANTIC_BEVERAGE";
    case "semantic_snack":
      return "home.addMeal.routing.REASON_SEMANTIC_SNACK";
    case "off_day_logged":
      return "home.addMeal.routing.REASON_OFF_DAY_ACTIVE";
    case "soft_fallback":
      return "home.addMeal.routing.REASON_SOFT_FALLBACK";
    default:
      return "home.addMeal.routing.REASON_SEQUENTIAL_LIVE_SCAN";
  }
};

export const formatRoutingNoticeText = ({
  t,
  notice,
  slotLabelResolver,
}: {
  t: TFunction;
  notice: RoutingNotice;
  slotLabelResolver: (slotId: string) => string;
}): string => {
  const formatter = NOTICE_FORMATTERS[notice.kind];
  if (!formatter) return t("home.addMeal.routing.NOTICE_OFF_DAY_ACTIVE");
  return formatter({
    t,
    notice,
    slotLabel: notice.slotId ? slotLabelResolver(notice.slotId) : "",
    suggestedLabel: notice.suggestedSlotId
      ? slotLabelResolver(notice.suggestedSlotId)
      : "",
  });
};

export const resolveTrendLabel = (
  t: TFunction,
  weeklySmoothing: LiveMealSnapshot["weeklySmoothing"],
): string => {
  if (weeklySmoothing.trendStatus === "multi_day_overage") {
    return t("home.addMeal.routing.TREND_MULTI_DAY_OVERAGE", {
      days: weeklySmoothing.overageStreakDays,
    });
  }
  if (weeklySmoothing.trendStatus === "mild_overage") {
    return t("home.addMeal.routing.TREND_MILD_OVERAGE");
  }
  return t("home.addMeal.routing.TREND_BALANCED");
};

export const resolveSlotChipClass = ({
  isActive,
  isOverCap,
  offDayMode,
}: {
  isActive: boolean;
  isOverCap: boolean;
  offDayMode: boolean;
}): string => {
  if (isActive) {
    return "border-emerald-600 bg-emerald-600 dark:border-emerald-500 dark:bg-emerald-500";
  }
  if (isOverCap && !offDayMode) {
    return "border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40";
  }
  return "border-slate-200 bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900";
};

export const resolveSlotChipTextClass = ({
  isActive,
  isOverCap,
  offDayMode,
}: {
  isActive: boolean;
  isOverCap: boolean;
  offDayMode: boolean;
}): string => {
  if (isActive) return "text-white";
  if (isOverCap && !offDayMode) return "text-amber-800 dark:text-amber-200";
  return "text-slate-700 dark:text-slate-200";
};

export const resolveNoticeBannerClass = ({
  severity,
}: {
  severity: string;
}): string => {
  if (severity === "warning") {
    return "border-amber-200 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40";
  }
  return "border-sky-200 bg-sky-50 dark:border-sky-800 dark:bg-sky-950/40";
};

export const resolveNoticeTextClass = ({
  severity,
}: {
  severity: string;
}): string => {
  if (severity === "warning") return "text-amber-900 dark:text-amber-200";
  return "text-sky-900 dark:text-sky-200";
};

export const resolveModeToggleClass = ({
  active,
  activeClass,
}: {
  active: boolean;
  activeClass: string;
}): string => {
  if (active) return activeClass;
  return "border-slate-300 bg-white dark:border-zinc-700 dark:bg-zinc-800";
};

export const resolveModeTextClass = ({ active }: { active: boolean }): string => {
  if (active) return "text-white";
  return "text-slate-700 dark:text-slate-200";
};

export const resolveBudgetActionIconColor = ({
  isDark,
  lightColor,
  darkColor,
}: {
  isDark: boolean;
  lightColor: string;
  darkColor: string;
}): string => (isDark ? darkColor : lightColor);

export const resolveLockButtonClass = ({
  isLocked,
}: {
  isLocked: boolean;
}): string => {
  if (isLocked) return "bg-emerald-100 dark:bg-emerald-950/70";
  return "bg-slate-100 dark:bg-zinc-700";
};

export const resolveLockIconColor = ({
  isLocked,
  isDark,
}: {
  isLocked: boolean;
  isDark: boolean;
}): string => {
  if (isLocked) return isDark ? "#34D399" : "#059669";
  return isDark ? "#CBD5E1" : "#475569";
};
