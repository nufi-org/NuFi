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
import type { MicronutrientAnalyzedItem, MicronutrientSeverityStatus } from "@/src/types/nutritionSystem";
import {
  buildFocusNonce,
  getFirstParam,
  isValidIsoDateParam,
  resolveMicronutrientsFocusSection,
} from "@/src/utils/navigation/focusTarget";
import { registerJumpIntent } from "@/src/utils/navigation/jumpIntent";
import {
  analyzeMicronutrients,
  formatLocalDateKey,
} from "@/src/utils/nutritionSystem";
import { useProportionalScale } from "@/src/utils/scaling";
import type {
  FocusFilterKey,
  KindFilterKey,
  MicronutrientsBannersModel,
  MicronutrientsCompletenessModel,
  MicronutrientsDriversModel,
  MicronutrientsHeaderModel,
  MicronutrientsInteractionsModel,
  MicronutrientsItemsModel,
  MicronutrientsSectionsModel,
  MicronutrientsSummaryModel,
  StatusTileVisualConfig,
} from "./micronutrientsModel";

type MicronutrientsAnalysis = ReturnType<typeof analyzeMicronutrients>;
type ResponsiveSizeFn = ReturnType<typeof useProportionalScale>["responsiveSize"];

type MicronutrientsRouteParams = {
  date?: string | string[];
  focusSection?: string | string[];
  focusTs?: string | string[];
};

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

const matchesAnchoredDate = ({
  anchored,
  y,
  m,
  d,
}: {
  anchored: Date;
  y: number;
  m: number;
  d: number;
}): boolean => {
  if (anchored.getFullYear() !== y) return false;
  if (anchored.getMonth() !== m - 1) return false;
  return anchored.getDate() === d;
};

export function parseStrictIsoDate(isoDate: string): Date | null {
  if (!ISO_DATE_RE.test(isoDate)) return null;
  const [y, m, d] = isoDate.split("-").map(Number);
  const parts = [y, m, d];
  if (parts.some((part) => !Number.isInteger(part))) return null;
  const anchored = new Date(y, m - 1, d, 12, 0, 0, 0);
  if (!matchesAnchoredDate({ anchored, y, m, d })) return null;
  return anchored;
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const base = parseStrictIsoDate(isoDate);
  if (!base) return formatLocalDateKey(new Date());
  if (!Number.isFinite(deltaDays)) return formatLocalDateKey(new Date());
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

function buildLocalizedSportLabel(
  raw: string | null | undefined,
  t: TFunction,
): string {
  if (!raw) return t("nutritionSystem.micros.hub.genericSport");
  return KNOWN_SPORT_TYPES.has(raw)
    ? t(`nutritionSystem.recommended.exerciseTypes.${raw}`)
    : raw;
}

const resolveStatusCounts = (analysis: MicronutrientsAnalysis) => ({
  critical:
    analysis.countsByStatus.critical_low + analysis.countsByStatus.critical_high,
  attention:
    analysis.countsByStatus.attention_low +
    analysis.countsByStatus.attention_high,
  optimal: analysis.countsByStatus.optimal,
  no_data: analysis.countsByStatus.no_data,
});

interface UseDateStateParams {
  params: MicronutrientsRouteParams;
  language: string;
}

const useMicronutrientsDateState = ({
  params,
  language,
}: UseDateStateParams) => {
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
  const todayIso = useMemo(() => formatLocalDateKey(new Date()), []);
  const dateLocale = useMemo(() => getDateLocale(language), [language]);
  const formattedDateLabel = useMemo(() => {
    const parsed = parseStrictIsoDate(selectedDate) ?? new Date();
    return format(parsed, "EEE, MMM d", { locale: dateLocale });
  }, [selectedDate, dateLocale]);
  const returnToPath = selectedDate
    ? `/(auth)/(tabs)/(home)/micronutrients?date=${encodeURIComponent(selectedDate)}`
    : "/(auth)/(tabs)/(home)/micronutrients";
  return {
    selectedDate,
    setSelectedDate,
    todayIso,
    dateLocale,
    formattedDateLabel,
    returnToPath,
  };
};

const formatOtherUnderloggedDateLabels = ({
  dates,
  selectedDate,
  dateLocale,
}: {
  dates?: string[];
  selectedDate: string;
  dateLocale: ReturnType<typeof getDateLocale>;
}): string[] =>
  (dates ?? [])
    .filter((d) => d !== selectedDate)
    .map((iso) =>
      format(parseStrictIsoDate(iso) ?? new Date(), "MMM d", {
        locale: dateLocale,
      }),
    );

interface UseAnalysisParams {
  selectedDate: string;
  dateLocale: ReturnType<typeof getDateLocale>;
}

const useMicronutrientsAnalysis = ({
  selectedDate,
  dateLocale,
}: UseAnalysisParams) => {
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
  const counts = resolveStatusCounts(analysis);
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
  const otherUnderloggedDateLabels = useMemo(
    () =>
      formatOtherUnderloggedDateLabels({
        dates: analysis.underloggedWindowDates,
        selectedDate,
        dateLocale,
      }),
    [analysis.underloggedWindowDates, selectedDate, dateLocale],
  );
  return {
    analysis,
    counts,
    filteredItems,
    focusFilter,
    setFocusFilter,
    kindFilter,
    setKindFilter,
    otherUnderloggedDateLabels,
  };
};

interface UseNavigationParams {
  analysis: MicronutrientsAnalysis;
  params: MicronutrientsRouteParams;
  returnToPath: string;
  selectedDate: string;
}

const useMicronutrientsNavigation = ({
  analysis,
  params,
  returnToPath,
  selectedDate,
}: UseNavigationParams) => {
  const handleOpenDayInputs = useCallback(() => {
    registerJumpIntent(
      returnToPath,
      "/(auth)/(tabs)/(profile)/nutritionSystem",
    );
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
    registerJumpIntent(
      returnToPath,
      "/(auth)/(tabs)/(profile)/nutritionSystem",
    );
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
    registerJumpIntent(returnToPath, "/(auth)/(tabs)/(home)/mealHistory");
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

  return {
    handleOpenDayInputs,
    handleOpenActivityFallback,
    handleReviewUnderloggedDay,
    resolvedFocusSection,
    focusNonce,
  };
};

interface BuildHeaderParams {
  analysis: MicronutrientsAnalysis;
  selectedDate: string;
  todayIso: string;
  formattedDateLabel: string;
  isDark: boolean;
  isRtl: boolean;
  responsiveSize: ResponsiveSizeFn;
  t: TFunction;
  setSelectedDate: (updater: string | ((prev: string) => string)) => void;
}

const buildHeaderModel = ({
  analysis,
  selectedDate,
  todayIso,
  formattedDateLabel,
  isDark,
  isRtl,
  responsiveSize,
  t,
  setSelectedDate,
}: BuildHeaderParams): MicronutrientsHeaderModel => ({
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
});

interface BuildBannersParams {
  analysis: MicronutrientsAnalysis;
  isDark: boolean;
  t: TFunction;
  onReviewUnderlogged: () => void;
}

const buildBannersModel = ({
  analysis,
  isDark,
  t,
  onReviewUnderlogged,
}: BuildBannersParams): MicronutrientsBannersModel => ({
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
  onReviewUnderlogged,
  showMedicalReview: analysis.requiresMedicalReview,
  medicalTitle: t("nutritionSystem.micros.hub.medicalReviewTitle"),
  medicalBody: t("nutritionSystem.micros.hub.medicalReviewBody"),
});

interface BuildDriversParams {
  analysis: MicronutrientsAnalysis;
  t: TFunction;
  localizedSportLabel: string;
  onEditInputs: () => void;
}

const buildDriversModel = ({
  analysis,
  t,
  localizedSportLabel,
  onEditInputs,
}: BuildDriversParams): MicronutrientsDriversModel => {
  let statusContextKey = "nutritionSystem.micros.hub.contextRest";
  if (analysis.dayContext.hasTrainingDay) {
    statusContextKey = "nutritionSystem.micros.hub.contextTraining";
  } else if (analysis.dayContext.adherenceStatus === "missed") {
    statusContextKey = "nutritionSystem.micros.hub.contextMissed";
  }
  return {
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
    onEditInputs,
  };
};

interface BuildCompletenessParams {
  analysis: MicronutrientsAnalysis;
  otherUnderloggedDateLabels: string[];
  isRtl: boolean;
  t: TFunction;
  onOpenActivityFallback: () => void;
}

const buildCompletenessModel = ({
  analysis,
  otherUnderloggedDateLabels,
  isRtl,
  t,
  onOpenActivityFallback,
}: BuildCompletenessParams): MicronutrientsCompletenessModel => {
  const supplementOnlyNote =
    analysis.supplementOnlyDaysCount > 0
      ? t("nutritionSystem.micros.hub.supplementOnlyDaysNote", {
          count: analysis.supplementOnlyDaysCount,
        })
      : null;
  let partialLoggingNote: string | null = null;
  if (analysis.macroOnlyDaysCount > 0 || analysis.waterOnlyDaysCount > 0) {
    partialLoggingNote = t("nutritionSystem.micros.hub.partialLoggingNote", {
      macroOnly: analysis.macroOnlyDaysCount,
      waterOnly: analysis.waterOnlyDaysCount,
    });
  }
  const underloggedWindowNote = otherUnderloggedDateLabels.length > 0
    ? t("nutritionSystem.micros.hub.underloggedWindowNote", {
        count: otherUnderloggedDateLabels.length,
        dates: otherUnderloggedDateLabels.join(isRtl ? "، " : ", "),
      })
    : null;
  let activityFallback: MicronutrientsCompletenessModel["activityFallback"] = null;
  if (analysis.activityFallbackNotices?.hasMissingActivityInputs) {
    activityFallback = {
      title: t("nutritionSystem.micros.hub.fallbackNoticeTitle"),
      body: t("nutritionSystem.micros.hub.fallbackNoticeBody"),
      onPress: onOpenActivityFallback,
    };
  }
  return {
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
    supplementOnlyNote,
    partialLoggingNote,
    underloggedWindowNote,
    missingInputs: analysis.missingInputKeys.map((key) => ({
      key,
      text: t(`nutritionSystem.micros.hub.missing.${key}`),
    })),
    activityFallback,
  };
};

interface BuildSummaryParams {
  analysis: MicronutrientsAnalysis;
  counts: ReturnType<typeof resolveStatusCounts>;
  t: TFunction;
  onSelectTile: (cfg: StatusTileVisualConfig) => void;
}

const buildSummaryModel = ({
  analysis,
  counts,
  t,
  onSelectTile,
}: BuildSummaryParams): MicronutrientsSummaryModel => ({
  visible: analysis.todayHasMicroData,
  tiles: STATUS_VISUAL_CONFIG.map((cfg) => ({
    id: cfg.id,
    cardClass: cfg.cardClass,
    countClass: cfg.countClass,
    labelClass: cfg.labelClass,
    count: counts[cfg.id],
    label: t(cfg.labelKey),
    onPress: () => onSelectTile(cfg),
  })),
});

interface BuildInteractionsParams {
  analysis: MicronutrientsAnalysis;
  t: TFunction;
}

const buildInteractionsModel = ({
  analysis,
  t,
}: BuildInteractionsParams): MicronutrientsInteractionsModel => ({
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
});

interface BuildItemsSectionParams {
  filteredItems: MicronutrientAnalyzedItem[];
  focusFilter: FocusFilterKey;
  kindFilter: KindFilterKey;
  attentionCount: number;
  t: TFunction;
  setFocusFilter: (key: FocusFilterKey) => void;
  setKindFilter: (key: KindFilterKey) => void;
}

const buildItemsSectionModel = ({
  filteredItems,
  focusFilter,
  kindFilter,
  attentionCount,
  t,
  setFocusFilter,
  setKindFilter,
}: BuildItemsSectionParams): MicronutrientsItemsModel => ({
  focusChips: [
    {
      key: "all",
      label: t("nutritionSystem.micros.hub.filters.all"),
      active: focusFilter === "all",
    },
    {
      key: "needs_attention",
      label: t("nutritionSystem.micros.hub.filters.needsAttention", {
        count: attentionCount,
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
});

interface BuildSectionsParams {
  t: TFunction;
  isDark: boolean;
  isRtl: boolean;
  responsiveSize: ResponsiveSizeFn;
  selectedDate: string;
  todayIso: string;
  formattedDateLabel: string;
  setSelectedDate: (updater: string | ((prev: string) => string)) => void;
  analysis: MicronutrientsAnalysis;
  counts: ReturnType<typeof resolveStatusCounts>;
  filteredItems: MicronutrientAnalyzedItem[];
  focusFilter: FocusFilterKey;
  setFocusFilter: (key: FocusFilterKey) => void;
  kindFilter: KindFilterKey;
  setKindFilter: (key: KindFilterKey) => void;
  otherUnderloggedDateLabels: string[];
  handleOpenDayInputs: () => void;
  handleOpenActivityFallback: () => void;
  handleReviewUnderloggedDay: () => void;
  resolvedFocusSection: ReturnType<typeof resolveMicronutrientsFocusSection>;
  focusNonce: string | null;
}

interface BuildContentSectionsParams {
  t: TFunction;
  isDark: boolean;
  isRtl: boolean;
  responsiveSize: ResponsiveSizeFn;
  selectedDate: string;
  todayIso: string;
  formattedDateLabel: string;
  setSelectedDate: (updater: string | ((prev: string) => string)) => void;
  analysis: MicronutrientsAnalysis;
  otherUnderloggedDateLabels: string[];
  handleOpenDayInputs: () => void;
  handleOpenActivityFallback: () => void;
  handleReviewUnderloggedDay: () => void;
}

const buildMicronutrientsContentSections = ({
  t,
  isDark,
  isRtl,
  responsiveSize,
  selectedDate,
  todayIso,
  formattedDateLabel,
  setSelectedDate,
  analysis,
  otherUnderloggedDateLabels,
  handleOpenDayInputs,
  handleOpenActivityFallback,
  handleReviewUnderloggedDay,
}: BuildContentSectionsParams) => {
  const localizedSportLabel = buildLocalizedSportLabel(
    analysis.dayContext.sportLabel,
    t,
  );
  return {
    header: buildHeaderModel({
      analysis,
      selectedDate,
      todayIso,
      formattedDateLabel,
      isDark,
      isRtl,
      responsiveSize,
      t,
      setSelectedDate,
    }),
    banners: buildBannersModel({
      analysis,
      isDark,
      t,
      onReviewUnderlogged: handleReviewUnderloggedDay,
    }),
    drivers: buildDriversModel({
      analysis,
      t,
      localizedSportLabel,
      onEditInputs: handleOpenDayInputs,
    }),
    completeness: buildCompletenessModel({
      analysis,
      otherUnderloggedDateLabels,
      isRtl,
      t,
      onOpenActivityFallback: handleOpenActivityFallback,
    }),
  };
};

const buildMicronutrientsSections = (params: BuildSectionsParams): MicronutrientsSectionsModel => {
  const {
    t,
    isDark,
    isRtl,
    responsiveSize,
    selectedDate,
    todayIso,
    formattedDateLabel,
    setSelectedDate,
    analysis,
    counts,
    filteredItems,
    focusFilter,
    setFocusFilter,
    kindFilter,
    setKindFilter,
    otherUnderloggedDateLabels,
    handleOpenDayInputs,
    handleOpenActivityFallback,
    handleReviewUnderloggedDay,
    resolvedFocusSection,
    focusNonce,
  } = params;
  const handleSelectTile = (cfg: StatusTileVisualConfig) => {
    setFocusFilter(cfg.focusTarget);
    if (cfg.resetKind) setKindFilter("all");
  };
  const contentSections = buildMicronutrientsContentSections({
    t,
    isDark,
    isRtl,
    responsiveSize,
    selectedDate,
    todayIso,
    formattedDateLabel,
    setSelectedDate,
    analysis,
    otherUnderloggedDateLabels,
    handleOpenDayInputs,
    handleOpenActivityFallback,
    handleReviewUnderloggedDay,
  });
  return {
    focusTargetId: resolvedFocusSection ?? null,
    focusNonce,
    ...contentSections,
    summary: buildSummaryModel({
      analysis,
      counts,
      t,
      onSelectTile: handleSelectTile,
    }),
    interactions: buildInteractionsModel({ analysis, t }),
    itemsSection: buildItemsSectionModel({
      filteredItems,
      focusFilter,
      kindFilter,
      attentionCount: counts.critical + counts.attention,
      t,
      setFocusFilter,
      setKindFilter,
    }),
    clinicalNotice: t(analysis.clinicalNoticeKey),
  };
};

export function useMicronutrientsController(): MicronutrientsSectionsModel {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const params = useLocalSearchParams<MicronutrientsRouteParams>();
  const { responsiveSize } = useProportionalScale();
  const isRtl = i18n.dir() === "rtl";
  const { selectedDate, setSelectedDate, todayIso, dateLocale, formattedDateLabel, returnToPath } =
    useMicronutrientsDateState({ params, language: i18n.language });
  const {
    analysis,
    counts,
    filteredItems,
    focusFilter,
    setFocusFilter,
    kindFilter,
    setKindFilter,
    otherUnderloggedDateLabels,
  } = useMicronutrientsAnalysis({ selectedDate, dateLocale });
  const {
    handleOpenDayInputs,
    handleOpenActivityFallback,
    handleReviewUnderloggedDay,
    resolvedFocusSection,
    focusNonce,
  } = useMicronutrientsNavigation({ analysis, params, returnToPath, selectedDate });

  return buildMicronutrientsSections({
    t,
    isDark,
    isRtl,
    responsiveSize,
    selectedDate,
    todayIso,
    formattedDateLabel,
    setSelectedDate,
    analysis,
    counts,
    filteredItems,
    focusFilter,
    setFocusFilter,
    kindFilter,
    setKindFilter,
    otherUnderloggedDateLabels,
    handleOpenDayInputs,
    handleOpenActivityFallback,
    handleReviewUnderloggedDay,
    resolvedFocusSection,
    focusNonce,
  });
}
