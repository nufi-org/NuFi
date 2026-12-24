import { useCallback, useMemo, useState } from "react";
import { format } from "date-fns";
import { router, useLocalSearchParams, type Href } from "expo-router";
import type { TFunction } from "i18next";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { getDateLocale } from "@/src/i18n/dateLocale";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import type {
  MicronutrientAnalyzedItem,
  MicronutrientSeverityStatus,
} from "@/src/types/nutritionSystem";
import {
  buildFocusNonce,
  getFirstParam,
  isValidIsoDateParam,
  resolveMicronutrientsFocusSection,
} from "@/src/utils/navigation/focusTarget";
import {
  analyzeMicronutrients,
  formatLocalDateKey,
} from "@/src/utils/nutritionSystem";
import { useProportionalScale } from "@/src/utils/scaling";

export type FocusFilterKey =
  | "all"
  | "needs_attention"
  | "exertion"
  | "weekly_baseline";
export type KindFilterKey = "all" | "vitamins" | "minerals";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const STATUS_PRIORITY: Readonly<Record<MicronutrientSeverityStatus, number>> = {
  critical_low: 0,
  critical_high: 1,
  attention_low: 2,
  attention_high: 3,
  optimal: 4,
  no_data: 5,
};

const KNOWN_SPORT_TYPES = new Set([
  "endurance",
  "resistance",
  "explosive",
  "mixed",
  "mobility",
]);

const TIER_BADGE_KEYS: Readonly<Record<string, string>> = {
  advanced: "nutritionSystem.tiers.tier3Badge",
  recommended: "nutritionSystem.tiers.tier2Badge",
};

export interface StatusTileVisualConfig {
  id: "critical" | "attention" | "optimal" | "no_data";
  cardClass: string;
  countClass: string;
  labelClass: string;
  labelKey: string;
  focusTarget: FocusFilterKey;
  resetKind: boolean;
}

export const STATUS_VISUAL_CONFIG: readonly StatusTileVisualConfig[] = [
  {
    id: "critical",
    cardClass:
      "border-rose-200 bg-rose-50/80 dark:border-rose-900/50 dark:bg-rose-950/35",
    countClass: "text-rose-700 dark:text-rose-300",
    labelClass: "text-rose-800 dark:text-rose-200",
    labelKey: "nutritionSystem.micros.hub.summaryCritical",
    focusTarget: "needs_attention",
    resetKind: false,
  },
  {
    id: "attention",
    cardClass:
      "border-amber-200 bg-amber-50/80 dark:border-amber-900/50 dark:bg-amber-950/35",
    countClass: "text-amber-700 dark:text-amber-300",
    labelClass: "text-amber-800 dark:text-amber-200",
    labelKey: "nutritionSystem.micros.hub.summaryAttention",
    focusTarget: "needs_attention",
    resetKind: false,
  },
  {
    id: "optimal",
    cardClass:
      "border-emerald-200 bg-emerald-50/80 dark:border-emerald-900/50 dark:bg-emerald-950/35",
    countClass: "text-emerald-700 dark:text-emerald-300",
    labelClass: "text-emerald-800 dark:text-emerald-200",
    labelKey: "nutritionSystem.micros.hub.summaryOptimal",
    focusTarget: "all",
    resetKind: true,
  },
  {
    id: "no_data",
    cardClass:
      "border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900",
    countClass: "text-gray-700 dark:text-gray-300",
    labelClass: "text-gray-500 dark:text-gray-400",
    labelKey: "nutritionSystem.micros.hub.summaryNoData",
    focusTarget: "all",
    resetKind: true,
  },
];

export const INTERACTION_SEVERITY_STYLES: Readonly<
  Record<string, { containerClass: string; titleClass: string }>
> = {
  warning: {
    containerClass: "bg-amber-50 dark:bg-amber-950/35",
    titleClass: "text-amber-900 dark:text-amber-200",
  },
  info: {
    containerClass: "bg-sky-50 dark:bg-sky-950/35",
    titleClass: "text-sky-900 dark:text-sky-200",
  },
};

export function parseStrictIsoDate(isoDate: string): Date | null {
  if (!ISO_DATE_RE.test(isoDate)) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return null;
  }
  const anchored = new Date(y, m - 1, d, 12, 0, 0, 0);
  if (
    anchored.getFullYear() !== y ||
    anchored.getMonth() !== m - 1 ||
    anchored.getDate() !== d
  ) {
    return null;
  }
  return anchored;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const base = parseStrictIsoDate(isoDate);
  if (!base || !Number.isFinite(deltaDays)) {
    return formatLocalDateKey(new Date());
  }
  const wholeDays = Math.trunc(deltaDays);
  const shifted = new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + wholeDays,
    12,
    0,
    0,
    0,
  );
  return formatLocalDateKey(shifted);
}

const FOCUS_MATCHERS: Readonly<
  Record<FocusFilterKey, (item: MicronutrientAnalyzedItem) => boolean>
> = {
  all: () => true,
  needs_attention: (item) =>
    item.status === "critical_low" ||
    item.status === "critical_high" ||
    item.status === "attention_low" ||
    item.status === "attention_high",
  exertion: (item) => item.category === "primary_exertion",
  weekly_baseline: (item) => item.cadence === "weekly_averaged",
};

const KIND_MATCHERS: Readonly<
  Record<KindFilterKey, (item: MicronutrientAnalyzedItem) => boolean>
> = {
  all: () => true,
  vitamins: (item) => item.kind === "vitamin",
  minerals: (item) => item.kind === "mineral",
};

export interface MicronutrientsHeaderModel {
  title: string;
  subtitle: string;
  tierBadge: string;
  hydrationPill: string;
  prevLabel: string;
  nextLabel: string;
  prevChevron: "chevron-back" | "chevron-forward";
  nextChevron: "chevron-back" | "chevron-forward";
  chevronSize: number;
  chevronColor: string;
  calendarColor: string;
  formattedDateLabel: string;
  isToday: boolean;
  todayChipLabel: string;
  onPrevDay: () => void;
  onNextDay: () => void;
  onJumpToday: () => void;
}

export interface MicronutrientsBannersModel {
  showUnloggedDay: boolean;
  unloggedTitle: string;
  unloggedBody: string;
  unloggedIconColor: string;
  showUnderloggedDay: boolean;
  underloggedTitle: string;
  underloggedBody: string;
  underloggedActionCta: string;
  underloggedIconColor: string;
  onReviewUnderlogged: () => void;
  showMedicalReview: boolean;
  medicalTitle: string;
  medicalBody: string;
}

export interface MicronutrientsDriversModel {
  title: string;
  editInputsCta: string;
  dayContextLine: string;
  driverLabels: { key: string; text: string }[];
  onEditInputs: () => void;
}

export interface MicronutrientsCompletenessModel {
  title: string;
  scoreLabel: string;
  scorePct: number;
  windowSummary: string;
  supplementOnlyNote: string | null;
  partialLoggingNote: string | null;
  underloggedWindowNote: string | null;
  missingInputs: { key: string; text: string }[];
  activityFallback: {
    title: string;
    body: string;
    onPress: () => void;
  } | null;
}

export interface MicronutrientsSummaryTile {
  id: string;
  cardClass: string;
  countClass: string;
  labelClass: string;
  count: number;
  label: string;
  onPress: () => void;
}

export interface MicronutrientsSummaryModel {
  visible: boolean;
  tiles: MicronutrientsSummaryTile[];
}

export interface MicronutrientsInteractionViewItem {
  id: string;
  containerClass: string;
  titleClass: string;
  title: string;
  body: string;
}

export interface MicronutrientsInteractionsModel {
  visible: boolean;
  title: string;
  items: MicronutrientsInteractionViewItem[];
}

export interface MicronutrientsItemsModel {
  focusChips: { key: FocusFilterKey; label: string; active: boolean }[];
  kindChips: { key: KindFilterKey; label: string; active: boolean }[];
  items: MicronutrientAnalyzedItem[];
  emptyTitle: string;
  emptyBody: string;
  onSelectFocus: (key: FocusFilterKey) => void;
  onSelectKind: (key: KindFilterKey) => void;
}

export interface MicronutrientsSectionsModel {
  focusTargetId: string | null;
  focusNonce: string | null;
  header: MicronutrientsHeaderModel;
  banners: MicronutrientsBannersModel;
  drivers: MicronutrientsDriversModel;
  completeness: MicronutrientsCompletenessModel;
  summary: MicronutrientsSummaryModel;
  interactions: MicronutrientsInteractionsModel;
  itemsSection: MicronutrientsItemsModel;
  clinicalNotice: string;
}

function buildLocalizedSportLabel(
  raw: string | null | undefined,
  t: TFunction,
): string {
  if (!raw) return t("nutritionSystem.micros.hub.genericSport");
  return KNOWN_SPORT_TYPES.has(raw)
    ? t(`nutritionSystem.recommended.exerciseTypes.${raw}`)
    : raw;
}

export function useMicronutrientsController(): MicronutrientsSectionsModel {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const params = useLocalSearchParams<{
    date?: string | string[];
    focusSection?: string | string[];
    focusTs?: string | string[];
  }>();
  const { responsiveSize } = useProportionalScale();
  const isRtl = i18n.dir() === "rtl";

  const initialDate = useMemo(
    () => isValidIsoDateParam(params.date) ?? formatLocalDateKey(new Date()),
    [params.date],
  );
  const [dateOverride, setDateOverride] = useState<{
    key: string;
    date: string;
  } | null>(null);
  const selectedDate =
    dateOverride && dateOverride.key === initialDate
      ? dateOverride.date
      : initialDate;
  const setSelectedDate = useCallback(
    (updater: string | ((prev: string) => string)) => {
      setDateOverride((prev) => {
        const base = prev && prev.key === initialDate ? prev.date : initialDate;
        const next = typeof updater === "function" ? updater(base) : updater;
        return { key: initialDate, date: next };
      });
    },
    [initialDate],
  );

  const [focusFilter, setFocusFilter] = useState<FocusFilterKey>("all");
  const [kindFilter, setKindFilter] = useState<KindFilterKey>("all");

  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );

  const appSignals = useMemo(
    () => readAppUsageSignalsFromStorage(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nutritionState.updatedAt, usageSignalsRevision],
  );

  const analysis = useMemo(
    () =>
      analyzeMicronutrients({
        state: nutritionState,
        plan: nutritionPlan,
        isoDate: selectedDate,
        appSignals,
      }),
    [nutritionState, nutritionPlan, selectedDate, appSignals],
  );

  const todayIso = useMemo(() => formatLocalDateKey(new Date()), []);
  const dateLocale = useMemo(
    () => getDateLocale(i18n.language),
    [i18n.language],
  );

  const formattedDateLabel = useMemo(() => {
    const parsed = parseStrictIsoDate(selectedDate) ?? new Date();
    return format(parsed, "EEE, MMM d", { locale: dateLocale });
  }, [selectedDate, dateLocale]);

  const otherUnderloggedDateLabels = useMemo(
    () =>
      (analysis.underloggedWindowDates ?? [])
        .filter((d) => d !== selectedDate)
        .map((iso) =>
          format(parseStrictIsoDate(iso) ?? new Date(), "MMM d", {
            locale: dateLocale,
          }),
        ),
    [analysis.underloggedWindowDates, selectedDate, dateLocale],
  );

  const counts = {
    critical:
      analysis.countsByStatus.critical_low +
      analysis.countsByStatus.critical_high,
    attention:
      analysis.countsByStatus.attention_low +
      analysis.countsByStatus.attention_high,
    optimal: analysis.countsByStatus.optimal,
    no_data: analysis.countsByStatus.no_data,
  };

  const filteredItems = useMemo(
    () =>
      analysis.items
        .filter(
          (item) =>
            FOCUS_MATCHERS[focusFilter](item) && KIND_MATCHERS[kindFilter](item),
        )
        .slice()
        .sort((a, b) => STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status]),
    [analysis.items, focusFilter, kindFilter],
  );

  const returnToPath = selectedDate
    ? `/(auth)/(tabs)/(home)/micronutrients?date=${encodeURIComponent(selectedDate)}`
    : "/(auth)/(tabs)/(home)/micronutrients";

  const handleOpenDayInputs = useCallback(() => {
    router.push({
      pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
      params: {
        returnTo: returnToPath,
        focusIntent: "day_inputs",
        focusDay: analysis.dayOfWeek,
        focusTs: buildFocusNonce(),
      },
    } as Href);
  }, [analysis.dayOfWeek, returnToPath]);

  const handleOpenActivityFallback = useCallback(() => {
    router.push({
      pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
      params: {
        returnTo: returnToPath,
        focusIntent: "activity_details",
        focusDay: analysis.dayOfWeek,
        focusTs: buildFocusNonce(),
      },
    } as Href);
  }, [analysis.dayOfWeek, returnToPath]);

  const handleReviewUnderloggedDay = useCallback(() => {
    router.push({
      pathname: "/(auth)/(tabs)/(home)/mealHistory",
      params: {
        date: selectedDate,
        focusSection: "edit_meals",
        focusTs: buildFocusNonce(),
        returnTo: returnToPath,
      },
    } as Href);
  }, [returnToPath, selectedDate]);

  const resolvedFocusSection = useMemo(
    () =>
      resolveMicronutrientsFocusSection(params.focusSection, {
        hasMicroData: analysis.todayHasMicroData,
        hasInteractions: analysis.interactions.length > 0,
      }),
    [params.focusSection, analysis.todayHasMicroData, analysis.interactions.length],
  );

  const focusNonce = useMemo(() => {
    if (!resolvedFocusSection) return null;
    return getFirstParam(params.focusTs) ?? resolvedFocusSection;
  }, [params.focusTs, resolvedFocusSection]);

  const localizedSportLabel = buildLocalizedSportLabel(
    analysis.dayContext.sportLabel,
    t,
  );
  const statusContextKey = analysis.dayContext.hasTrainingDay
    ? "nutritionSystem.micros.hub.contextTraining"
    : analysis.dayContext.adherenceStatus === "missed"
      ? "nutritionSystem.micros.hub.contextMissed"
      : "nutritionSystem.micros.hub.contextRest";

  const header: MicronutrientsHeaderModel = {
    title: t("nutritionSystem.micros.hub.screenTitle"),
    subtitle: t("nutritionSystem.micros.hub.screenSubtitle"),
    tierBadge: t(
      TIER_BADGE_KEYS[analysis.tier] ?? "nutritionSystem.tiers.tier1Badge",
    ),
    hydrationPill: t("nutritionSystem.micros.hub.hydrationPill", {
      logged: analysis.todayWaterMl,
      target: analysis.recommendedHydrationMl,
    }),
    prevLabel: t("nutritionSystem.micros.hub.prevDay"),
    nextLabel: t("nutritionSystem.micros.hub.nextDay"),
    prevChevron: isRtl ? "chevron-forward" : "chevron-back",
    nextChevron: isRtl ? "chevron-back" : "chevron-forward",
    chevronSize: responsiveSize(18, { min: 16, max: 20 }),
    chevronColor: isDark ? "#E5E7EB" : "#374151",
    calendarColor: isDark ? "#2DD4BF" : "#0F766E",
    formattedDateLabel,
    isToday: selectedDate === todayIso,
    todayChipLabel: t("nutritionSystem.micros.hub.todayChip"),
    onPrevDay: () => setSelectedDate((d) => shiftIsoDate(d, -1)),
    onNextDay: () => setSelectedDate((d) => shiftIsoDate(d, 1)),
    onJumpToday: () => setSelectedDate(todayIso),
  };

  const banners: MicronutrientsBannersModel = {
    showUnloggedDay: !analysis.todayHasMicroData,
    unloggedTitle: t("nutritionSystem.micros.hub.unloggedDayTitle"),
    unloggedBody: t("nutritionSystem.micros.hub.unloggedDayBody"),
    unloggedIconColor: isDark ? "#94A3B8" : "#475569",
    showUnderloggedDay: Boolean(analysis.isSelectedDayUnderlogged),
    underloggedTitle: t("nutritionSystem.micros.hub.underloggedDayTitle"),
    underloggedBody: t("nutritionSystem.micros.hub.underloggedDayBody", {
      calories: analysis.selectedDayCalories ?? 0,
      target: analysis.dailyCalorieTarget ?? 0,
    }),
    underloggedActionCta: t("nutritionSystem.micros.hub.underloggedDayActionCta"),
    underloggedIconColor: isDark ? "#FBBF24" : "#B45309",
    onReviewUnderlogged: handleReviewUnderloggedDay,
    showMedicalReview: analysis.requiresMedicalReview,
    medicalTitle: t("nutritionSystem.micros.hub.medicalReviewTitle"),
    medicalBody: t("nutritionSystem.micros.hub.medicalReviewBody"),
  };

  const drivers: MicronutrientsDriversModel = {
    title: t("nutritionSystem.micros.hub.driversTitle"),
    editInputsCta: t("nutritionSystem.micros.hub.editInputsCta"),
    dayContextLine: t("nutritionSystem.micros.hub.dayContextLine", {
      day: t(`nutritionSystem.schedule.fullDays.${analysis.dayOfWeek}`),
      status: t(statusContextKey),
      sweatMin: analysis.dayContext.dailySweatMinutes,
    }),
    driverLabels: analysis.targetDriverKeys.map((driverKey) => ({
      key: driverKey,
      text: t(`nutritionSystem.micros.hub.drivers.${driverKey}`, {
        sport: localizedSportLabel,
      }),
    })),
    onEditInputs: handleOpenDayInputs,
  };

  const completeness: MicronutrientsCompletenessModel = {
    title: t("nutritionSystem.micros.hub.completenessTitle"),
    scoreLabel: t("nutritionSystem.micros.hub.completenessScore", {
      score: analysis.completenessScore,
    }),
    scorePct: analysis.completenessScore,
    windowSummary: t("nutritionSystem.micros.hub.windowSummary", {
      logged: analysis.microLoggedDaysCount,
      unlogged: analysis.unloggedDaysCount,
      window: analysis.windowDays,
    }),
    supplementOnlyNote:
      analysis.supplementOnlyDaysCount > 0
        ? t("nutritionSystem.micros.hub.supplementOnlyDaysNote", {
            count: analysis.supplementOnlyDaysCount,
          })
        : null,
    partialLoggingNote:
      analysis.macroOnlyDaysCount > 0 || analysis.waterOnlyDaysCount > 0
        ? t("nutritionSystem.micros.hub.partialLoggingNote", {
            macroOnly: analysis.macroOnlyDaysCount,
            waterOnly: analysis.waterOnlyDaysCount,
          })
        : null,
    underloggedWindowNote:
      otherUnderloggedDateLabels.length > 0
        ? t("nutritionSystem.micros.hub.underloggedWindowNote", {
            count: otherUnderloggedDateLabels.length,
            dates: otherUnderloggedDateLabels.join(isRtl ? "، " : ", "),
          })
        : null,
    missingInputs: analysis.missingInputKeys.map((key) => ({
      key,
      text: t(`nutritionSystem.micros.hub.missing.${key}`),
    })),
    activityFallback: analysis.activityFallbackNotices?.hasMissingActivityInputs
      ? {
          title: t("nutritionSystem.micros.hub.fallbackNoticeTitle"),
          body: t("nutritionSystem.micros.hub.fallbackNoticeBody"),
          onPress: handleOpenActivityFallback,
        }
      : null,
  };

  const summary: MicronutrientsSummaryModel = {
    visible: analysis.todayHasMicroData,
    tiles: STATUS_VISUAL_CONFIG.map((cfg) => ({
      id: cfg.id,
      cardClass: cfg.cardClass,
      countClass: cfg.countClass,
      labelClass: cfg.labelClass,
      count: counts[cfg.id],
      label: t(cfg.labelKey),
      onPress: () => {
        setFocusFilter(cfg.focusTarget);
        if (cfg.resetKind) setKindFilter("all");
      },
    })),
  };

  const interactions: MicronutrientsInteractionsModel = {
    visible: analysis.interactions.length > 0,
    title: t("nutritionSystem.micros.hub.interactionsTitle"),
    items: analysis.interactions.map((alert) => {
      const style =
        INTERACTION_SEVERITY_STYLES[alert.severity] ??
        INTERACTION_SEVERITY_STYLES.info;
      return {
        id: alert.id,
        containerClass: style.containerClass,
        titleClass: style.titleClass,
        title: t(alert.titleKey),
        body: t(alert.bodyKey),
      };
    }),
  };

  const itemsSection: MicronutrientsItemsModel = {
    focusChips: [
      {
        key: "all",
        label: t("nutritionSystem.micros.hub.filters.all"),
        active: focusFilter === "all",
      },
      {
        key: "needs_attention",
        label: t("nutritionSystem.micros.hub.filters.needsAttention", {
          count: counts.critical + counts.attention,
        }),
        active: focusFilter === "needs_attention",
      },
      {
        key: "exertion",
        label: t("nutritionSystem.micros.hub.filters.exertion"),
        active: focusFilter === "exertion",
      },
      {
        key: "weekly_baseline",
        label: t("nutritionSystem.micros.hub.filters.weeklyBaseline"),
        active: focusFilter === "weekly_baseline",
      },
    ],
    kindChips: [
      {
        key: "all",
        label: t("nutritionSystem.micros.hub.filters.all"),
        active: kindFilter === "all",
      },
      {
        key: "vitamins",
        label: t("nutritionSystem.micros.hub.filters.vitamins"),
        active: kindFilter === "vitamins",
      },
      {
        key: "minerals",
        label: t("nutritionSystem.micros.hub.filters.minerals"),
        active: kindFilter === "minerals",
      },
    ],
    items: filteredItems,
    emptyTitle: t("nutritionSystem.micros.hub.emptyFilterTitle"),
    emptyBody: t("nutritionSystem.micros.hub.emptyFilterBody"),
    onSelectFocus: setFocusFilter,
    onSelectKind: setKindFilter,
  };

  return {
    focusTargetId: resolvedFocusSection ?? null,
    focusNonce,
    header,
    banners,
    drivers,
    completeness,
    summary,
    interactions,
    itemsSection,
    clinicalNotice: t(analysis.clinicalNoticeKey),
  };
}
