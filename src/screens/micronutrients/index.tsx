import {
  memo,
  useCallback,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  type ScrollViewInstance,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { format } from "date-fns";
import { router, useLocalSearchParams, type Href } from "expo-router";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { getDateLocale } from "@/src/i18n/dateLocale";
import {
  FocusHighlight,
  FocusHighlightProvider,
} from "@/src/components/FocusHighlight";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import type {
  MicronutrientAnalyzedItem,
  MicronutrientSeverityStatus,
} from "@/src/types/nutritionSystem";
import {
  analyzeMicronutrients,
  formatLocalDateKey,
} from "@/src/utils/nutritionSystem";
import {
  buildFocusNonce,
  getFirstParam,
  isValidIsoDateParam,
  resolveMicronutrientsFocusSection,
} from "@/src/utils/navigation/focusTarget";
import { useProportionalScale } from "@/src/utils/scaling";
import MicronutrientAnalysisCard from "./components/MicronutrientAnalysisCard";

type FocusFilterKey = "all" | "needs_attention" | "exertion" | "weekly_baseline";
type KindFilterKey = "all" | "vitamins" | "minerals";

const STATUS_PRIORITY: Record<MicronutrientSeverityStatus, number> = {
  critical_low: 0,
  critical_high: 1,
  attention_low: 2,
  attention_high: 3,
  optimal: 4,
  no_data: 5,
};

const shiftIsoDate = (isoDate: string, deltaDays: number): string => {
  const [y, m, d] = isoDate.split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return formatLocalDateKey(new Date());
  }
  const next = new Date(y, m - 1, d + deltaDays);
  return formatLocalDateKey(next);
};

const MicronutrientsScreen = memo(function MicronutrientsScreen() {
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
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);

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
        const base =
          prev && prev.key === initialDate ? prev.date : initialDate;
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
    // Re-read storage logs whenever state or meal/water logs update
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
  const isToday = selectedDate === todayIso;

  const dateLocale = useMemo(
    () => getDateLocale(i18n.language),
    [i18n.language],
  );

  const formattedDateLabel = useMemo(() => {
    const [y, m, d] = selectedDate.split("-").map(Number);
    const dateObj = new Date(y, (m || 1) - 1, d || 1);
    return format(dateObj, "EEE, MMM d", { locale: dateLocale });
  }, [selectedDate, dateLocale]);

  const otherUnderloggedDateLabels = useMemo(() => {
    const list = (analysis.underloggedWindowDates ?? []).filter(
      (d) => d !== selectedDate,
    );
    return list.map((iso) => {
      const [y, m, d] = iso.split("-").map(Number);
      const dt = new Date(y, (m || 1) - 1, d || 1);
      return format(dt, "MMM d", { locale: dateLocale });
    });
  }, [analysis.underloggedWindowDates, selectedDate, dateLocale]);

  const criticalCount =
    analysis.countsByStatus.critical_low +
    analysis.countsByStatus.critical_high;
  const attentionCount =
    analysis.countsByStatus.attention_low +
    analysis.countsByStatus.attention_high;
  const optimalCount = analysis.countsByStatus.optimal;
  const noDataCount = analysis.countsByStatus.no_data;

  const filteredItems = useMemo(() => {
    const matchesFocus = (item: MicronutrientAnalyzedItem) => {
      if (focusFilter === "needs_attention") {
        return (
          item.status === "critical_low" ||
          item.status === "critical_high" ||
          item.status === "attention_low" ||
          item.status === "attention_high"
        );
      }
      if (focusFilter === "exertion") {
        return item.category === "primary_exertion";
      }
      if (focusFilter === "weekly_baseline") {
        return item.cadence === "weekly_averaged";
      }
      return true;
    };

    const matchesKind = (item: MicronutrientAnalyzedItem) => {
      if (kindFilter === "vitamins") {
        return item.kind === "vitamin";
      }
      if (kindFilter === "minerals") {
        return item.kind === "mineral";
      }
      return true;
    };

    return analysis.items
      .filter((item) => matchesFocus(item) && matchesKind(item))
      .slice()
      .sort((a, b) => STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status]);
  }, [analysis.items, focusFilter, kindFilter]);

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
    [
      params.focusSection,
      analysis.todayHasMicroData,
      analysis.interactions.length,
    ],
  );

  const focusNonce = useMemo(() => {
    if (!resolvedFocusSection) return null;
    return getFirstParam(params.focusTs) ?? resolvedFocusSection;
  }, [params.focusTs, resolvedFocusSection]);

  const prevChevron = isRtl ? "chevron-forward" : "chevron-back";
  const nextChevron = isRtl ? "chevron-back" : "chevron-forward";

  const localizedSportLabel = useMemo(() => {
    const raw = analysis.dayContext.sportLabel;
    if (!raw) return t("nutritionSystem.micros.hub.genericSport");
    if (
      raw === "endurance" ||
      raw === "resistance" ||
      raw === "explosive" ||
      raw === "mixed" ||
      raw === "mobility"
    ) {
      return t(`nutritionSystem.recommended.exerciseTypes.${raw}`);
    }
    return raw;
  }, [analysis.dayContext.sportLabel, t]);

  const focusChips: { key: FocusFilterKey; label: string }[] = useMemo(
    () => [
      { key: "all", label: t("nutritionSystem.micros.hub.filters.all") },
      {
        key: "needs_attention",
        label: t("nutritionSystem.micros.hub.filters.needsAttention", {
          count: criticalCount + attentionCount,
        }),
      },
      {
        key: "exertion",
        label: t("nutritionSystem.micros.hub.filters.exertion"),
      },
      {
        key: "weekly_baseline",
        label: t("nutritionSystem.micros.hub.filters.weeklyBaseline"),
      },
    ],
    [t, criticalCount, attentionCount],
  );

  const kindChips: { key: KindFilterKey; label: string }[] = useMemo(
    () => [
      { key: "all", label: t("nutritionSystem.micros.hub.filters.all") },
      {
        key: "vitamins",
        label: t("nutritionSystem.micros.hub.filters.vitamins"),
      },
      {
        key: "minerals",
        label: t("nutritionSystem.micros.hub.filters.minerals"),
      },
    ],
    [t],
  );

  return (
    <ScrollView
      ref={scrollViewRef}
      testID="micronutrients-hub-scroll"
      className="flex-1 bg-gray-50 dark:bg-black"
      contentContainerClassName="pb-12 pt-3 px-4"
    >
      <FocusHighlightProvider
        scrollViewRef={scrollViewRef}
        contentRef={contentRef}
        targetId={resolvedFocusSection ?? null}
        targetNonce={focusNonce}
      >
        <View
          ref={contentRef}
          collapsable={false}
          className="mx-auto w-full max-w-4xl gap-3.5"
        >
        {/* Top Hero Header & Date Stepper */}
        <View className="gap-3 rounded-2xl border border-teal-200 bg-white p-4 dark:border-teal-900/50 dark:bg-zinc-900">
          <View className="flex-row items-start justify-between gap-2">
            <View className="flex-1 gap-1">
              <Text className="text-xl font-black text-gray-900 dark:text-white">
                {t("nutritionSystem.micros.hub.screenTitle")}
              </Text>
              <Text className="text-xs leading-4 text-gray-600 dark:text-gray-300">
                {t("nutritionSystem.micros.hub.screenSubtitle")}
              </Text>
            </View>

            <View className="items-end gap-1 rounded-xl bg-teal-50 px-2.5 py-1.5 dark:bg-teal-950/50">
              <Text className="text-[10px] font-bold text-teal-800 dark:text-teal-300">
                {t(
                  analysis.tier === "advanced"
                    ? "nutritionSystem.tiers.tier3Badge"
                    : analysis.tier === "recommended"
                      ? "nutritionSystem.tiers.tier2Badge"
                      : "nutritionSystem.tiers.tier1Badge",
                )}
              </Text>
              <Text className="text-[11px] font-extrabold tabular-nums text-teal-950 dark:text-teal-100">
                {t("nutritionSystem.micros.hub.hydrationPill", {
                  logged: analysis.todayWaterMl,
                  target: analysis.recommendedHydrationMl,
                })}
              </Text>
            </View>
          </View>

          {/* Date Navigation Row */}
          <View className="flex-row items-center justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50 px-2.5 py-2 dark:border-zinc-800 dark:bg-zinc-950">
            <Pressable
              testID="micro-date-prev"
              accessibilityRole="button"
              accessibilityLabel={t("nutritionSystem.micros.hub.prevDay")}
              onPress={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
              className="h-8 w-8 items-center justify-center rounded-lg bg-white active:opacity-75 dark:bg-zinc-900"
            >
              <Ionicons
                name={prevChevron}
                size={responsiveSize(18, { min: 16, max: 20 })}
                color={isDark ? "#E5E7EB" : "#374151"}
              />
            </Pressable>

            <View className="flex-1 flex-row items-center justify-center gap-2">
              <Ionicons
                name="calendar-outline"
                size={15}
                color={isDark ? "#2DD4BF" : "#0F766E"}
              />
              <Text className="text-sm font-extrabold text-gray-900 dark:text-white">
                {formattedDateLabel}
              </Text>
              {!isToday ? (
                <Pressable
                  testID="micro-date-today"
                  accessibilityRole="button"
                  onPress={() => setSelectedDate(todayIso)}
                  className="rounded-md bg-teal-600/15 px-2 py-0.5"
                >
                  <Text className="text-[10px] font-extrabold text-teal-800 dark:text-teal-300">
                    {t("nutritionSystem.micros.hub.todayChip")}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <Pressable
              testID="micro-date-next"
              accessibilityRole="button"
              accessibilityLabel={t("nutritionSystem.micros.hub.nextDay")}
              onPress={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
              className="h-8 w-8 items-center justify-center rounded-lg bg-white active:opacity-75 dark:bg-zinc-900"
            >
              <Ionicons
                name={nextChevron}
                size={responsiveSize(18, { min: 16, max: 20 })}
                color={isDark ? "#E5E7EB" : "#374151"}
              />
            </Pressable>
          </View>
        </View>

        {/* Unlogged-day notice: shown ONLY on days with no logged meals or supplements */}
        {!analysis.todayHasMicroData ? (
          <View
            testID="micro-unlogged-day-banner"
            className="flex-row items-start gap-2.5 rounded-2xl border border-slate-300 bg-slate-50 p-3.5 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <Ionicons
              name="information-circle-outline"
              size={20}
              color={isDark ? "#94A3B8" : "#475569"}
            />
            <View className="flex-1 gap-1">
              <Text className="text-xs font-extrabold text-slate-900 dark:text-slate-100">
                {t("nutritionSystem.micros.hub.unloggedDayTitle")}
              </Text>
              <Text className="text-xs leading-5 text-slate-700 dark:text-slate-300">
                {t("nutritionSystem.micros.hub.unloggedDayBody")}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Underlogged past-day warning: shown strictly when a past day has implausibly low food logged */}
        {analysis.isSelectedDayUnderlogged ? (
          <View
            testID="micro-underlogged-day-banner"
            className="gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 dark:border-amber-800/70 dark:bg-amber-950/40"
          >
            <View className="flex-row items-start gap-2.5">
              <Ionicons
                name="warning-outline"
                size={20}
                color={isDark ? "#FBBF24" : "#B45309"}
              />
              <View className="flex-1 gap-1">
                <Text className="text-xs font-extrabold text-amber-950 dark:text-amber-200">
                  {t("nutritionSystem.micros.hub.underloggedDayTitle")}
                </Text>
                <Text className="text-xs leading-5 text-amber-900 dark:text-amber-100/90">
                  {t("nutritionSystem.micros.hub.underloggedDayBody", {
                    calories: analysis.selectedDayCalories ?? 0,
                    target: analysis.dailyCalorieTarget ?? 0,
                  })}
                </Text>
              </View>
            </View>
            <Pressable
              testID="micro-underlogged-review-cta"
              accessibilityRole="button"
              onPress={handleReviewUnderloggedDay}
              className="flex-row items-center justify-center gap-1.5 self-start rounded-xl bg-amber-600 px-3 py-1.5 active:opacity-85 dark:bg-amber-500"
            >
              <Ionicons name="create-outline" size={14} color="#FFFFFF" />
              <Text className="text-xs font-bold text-white">
                {t("nutritionSystem.micros.hub.underloggedDayActionCta")}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* Medical Consultation Alert Banner when critical values or medical condition detected */}
        {analysis.requiresMedicalReview ? (
          <View
            testID="micro-medical-review-banner"
            className="flex-row items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 p-3.5 dark:border-rose-900/60 dark:bg-rose-950/40"
          >
            <Ionicons name="medkit-outline" size={20} color="#E11D48" />
            <View className="flex-1 gap-1">
              <Text className="text-xs font-extrabold text-rose-900 dark:text-rose-200">
                {t("nutritionSystem.micros.hub.medicalReviewTitle")}
              </Text>
              <Text className="text-xs leading-5 text-rose-800 dark:text-rose-300">
                {t("nutritionSystem.micros.hub.medicalReviewBody")}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Active Day Drivers & Profile Precision Card */}
        <FocusHighlight id="drivers">
          <View className="gap-2.5 rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-1.5">
                <Ionicons name="pulse-outline" size={16} color="#0F766E" />
                <Text className="text-xs font-extrabold text-gray-900 dark:text-white">
                  {t("nutritionSystem.micros.hub.driversTitle")}
                </Text>
              </View>
              <Pressable
                testID="micro-edit-profile-cta"
                accessibilityRole="button"
                onPress={handleOpenDayInputs}
                className="rounded-lg bg-gray-100 px-2.5 py-1 active:opacity-80 dark:bg-zinc-800"
              >
                <Text className="text-[11px] font-bold text-gray-700 dark:text-gray-200">
                  {t("nutritionSystem.micros.hub.editInputsCta")}
                </Text>
              </Pressable>
            </View>

            <Text className="text-xs leading-5 text-gray-600 dark:text-gray-300">
              {t("nutritionSystem.micros.hub.dayContextLine", {
                day: t(`nutritionSystem.schedule.fullDays.${analysis.dayOfWeek}`),
                status: analysis.dayContext.hasTrainingDay
                  ? t("nutritionSystem.micros.hub.contextTraining")
                  : analysis.dayContext.adherenceStatus === "missed"
                    ? t("nutritionSystem.micros.hub.contextMissed")
                    : t("nutritionSystem.micros.hub.contextRest"),
                sweatMin: analysis.dayContext.dailySweatMinutes,
              })}
            </Text>

            <View className="flex-row flex-wrap gap-1.5">
              {analysis.targetDriverKeys.map((driverKey) => (
                <View
                  key={driverKey}
                  className="rounded-lg border border-teal-200 bg-teal-50/70 px-2 py-1 dark:border-teal-900/50 dark:bg-teal-950/40"
                >
                  <Text className="text-[11px] font-semibold text-teal-900 dark:text-teal-200">
                    {t(`nutritionSystem.micros.hub.drivers.${driverKey}`, {
                      sport: localizedSportLabel,
                    })}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </FocusHighlight>

        {/* Data Completeness & Unlogged vs Zero-Intake Breakdown Card */}
        <FocusHighlight id="completeness">
          <View
            testID="micro-completeness-card"
            className="gap-2.5 rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900"
          >
          <View className="flex-row items-center justify-between gap-2">
            <Text className="text-xs font-extrabold text-gray-900 dark:text-white">
              {t("nutritionSystem.micros.hub.completenessTitle")}
            </Text>
            <Text className="text-xs font-black tabular-nums text-teal-700 dark:text-teal-300">
              {t("nutritionSystem.micros.hub.completenessScore", {
                score: analysis.completenessScore,
              })}
            </Text>
          </View>

          <View className="h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-zinc-800">
            <View
              style={{ width: `${analysis.completenessScore}%` }}
              className="h-full rounded-full bg-teal-600"
            />
          </View>

          <Text className="text-[11px] font-medium leading-4 text-gray-600 dark:text-gray-300">
            {t("nutritionSystem.micros.hub.windowSummary", {
              logged: analysis.microLoggedDaysCount,
              unlogged: analysis.unloggedDaysCount,
              window: analysis.windowDays,
            })}
          </Text>

          {analysis.supplementOnlyDaysCount > 0 ? (
            <Text
              testID="micro-supplement-only-days-note"
              className="text-[11px] leading-4 text-teal-700 dark:text-teal-300"
            >
              {t("nutritionSystem.micros.hub.supplementOnlyDaysNote", {
                count: analysis.supplementOnlyDaysCount,
              })}
            </Text>
          ) : null}

          {analysis.macroOnlyDaysCount > 0 || analysis.waterOnlyDaysCount > 0 ? (
            <Text className="text-[11px] leading-4 text-amber-700 dark:text-amber-300">
              {t("nutritionSystem.micros.hub.partialLoggingNote", {
                macroOnly: analysis.macroOnlyDaysCount,
                waterOnly: analysis.waterOnlyDaysCount,
              })}
            </Text>
          ) : null}

          {otherUnderloggedDateLabels.length > 0 ? (
            <Text
              testID="micro-window-underlogged-note"
              className="text-[11px] font-semibold leading-4 text-amber-800 dark:text-amber-300"
            >
              {t("nutritionSystem.micros.hub.underloggedWindowNote", {
                count: otherUnderloggedDateLabels.length,
                dates: otherUnderloggedDateLabels.join(isRtl ? "، " : ", "),
              })}
            </Text>
          ) : null}

          {analysis.missingInputKeys.length > 0 ? (
            <View className="gap-1 rounded-xl bg-amber-50/70 p-2.5 dark:bg-amber-950/30">
              {analysis.missingInputKeys.map((key) => (
                <Text
                  key={key}
                  className="text-[11px] leading-4 text-amber-900 dark:text-amber-200"
                >
                  {t(`nutritionSystem.micros.hub.missing.${key}`)}
                </Text>
              ))}
            </View>
          ) : null}

          {analysis.activityFallbackNotices?.hasMissingActivityInputs ? (
            <Pressable
              testID="micro-activity-fallback-notice"
              accessibilityRole="button"
              onPress={handleOpenActivityFallback}
              className="flex-row items-center justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/90 p-2.5 active:opacity-80 dark:border-teal-900/50 dark:bg-teal-950/40"
            >
              <View className="flex-1 gap-0.5">
                <Text className="text-xs font-extrabold text-teal-950 dark:text-teal-100">
                  {t("nutritionSystem.micros.hub.fallbackNoticeTitle")}
                </Text>
                <Text className="text-[11px] font-medium leading-4 text-teal-800 dark:text-teal-300">
                  {t("nutritionSystem.micros.hub.fallbackNoticeBody")}
                </Text>
              </View>
              <Ionicons name="settings-outline" size={16} color="#0F766E" />
            </Pressable>
          ) : null}
          </View>
        </FocusHighlight>

        {/* Two-Sided Status Summary Strip (only shown on days with logged data) */}
        {analysis.todayHasMicroData ? (
          <FocusHighlight id="status_summary" borderRadius={12}>
            <View className="flex-row gap-2">
              <Pressable
                accessibilityRole="button"
                onPress={() => setFocusFilter("needs_attention")}
                className="flex-1 items-center rounded-xl border border-rose-200 bg-rose-50/80 px-1.5 py-2 dark:border-rose-900/50 dark:bg-rose-950/35"
              >
                <Text className="text-base font-black tabular-nums text-rose-700 dark:text-rose-300">
                  {criticalCount}
                </Text>
                <Text className="text-center text-[10px] font-bold text-rose-800 dark:text-rose-200">
                  {t("nutritionSystem.micros.hub.summaryCritical")}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => setFocusFilter("needs_attention")}
                className="flex-1 items-center rounded-xl border border-amber-200 bg-amber-50/80 px-1.5 py-2 dark:border-amber-900/50 dark:bg-amber-950/35"
              >
                <Text className="text-base font-black tabular-nums text-amber-700 dark:text-amber-300">
                  {attentionCount}
                </Text>
                <Text className="text-center text-[10px] font-bold text-amber-800 dark:text-amber-200">
                  {t("nutritionSystem.micros.hub.summaryAttention")}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setFocusFilter("all");
                  setKindFilter("all");
                }}
                className="flex-1 items-center rounded-xl border border-emerald-200 bg-emerald-50/80 px-1.5 py-2 dark:border-emerald-900/50 dark:bg-emerald-950/35"
              >
                <Text className="text-base font-black tabular-nums text-emerald-700 dark:text-emerald-300">
                  {optimalCount}
                </Text>
                <Text className="text-center text-[10px] font-bold text-emerald-800 dark:text-emerald-200">
                  {t("nutritionSystem.micros.hub.summaryOptimal")}
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setFocusFilter("all");
                  setKindFilter("all");
                }}
                className="flex-1 items-center rounded-xl border border-gray-200 bg-white px-1.5 py-2 dark:border-zinc-800 dark:bg-zinc-900"
              >
                <Text className="text-base font-black tabular-nums text-gray-700 dark:text-gray-300">
                  {noDataCount}
                </Text>
                <Text className="text-center text-[10px] font-bold text-gray-500 dark:text-gray-400">
                  {t("nutritionSystem.micros.hub.summaryNoData")}
                </Text>
              </Pressable>
            </View>
          </FocusHighlight>
        ) : null}

        {/* Evidence-Backed Interactions Card (shown when active interactions apply) */}
        {analysis.interactions.length > 0 ? (
          <FocusHighlight id="interactions">
            <View
              testID="micro-interactions-card"
              className="gap-2 rounded-2xl border border-sky-200 bg-white p-3.5 dark:border-sky-900/50 dark:bg-zinc-900"
            >
              <View className="flex-row items-center gap-1.5">
                <Ionicons name="git-compare-outline" size={16} color="#0284C7" />
                <Text className="text-xs font-extrabold text-gray-900 dark:text-white">
                  {t("nutritionSystem.micros.hub.interactionsTitle")}
                </Text>
              </View>
              {analysis.interactions.map((alert) => (
                <View
                  key={alert.id}
                  className={`gap-0.5 rounded-xl p-2.5 ${
                    alert.severity === "warning"
                      ? "bg-amber-50 dark:bg-amber-950/35"
                      : "bg-sky-50 dark:bg-sky-950/35"
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      alert.severity === "warning"
                        ? "text-amber-900 dark:text-amber-200"
                        : "text-sky-900 dark:text-sky-200"
                    }`}
                  >
                    {t(alert.titleKey)}
                  </Text>
                  <Text className="text-[11px] leading-4 text-gray-700 dark:text-gray-300">
                    {t(alert.bodyKey)}
                  </Text>
                </View>
              ))}
            </View>
          </FocusHighlight>
        ) : null}

        <FocusHighlight id="items" className="gap-3.5">
          {/* Independent Filter Chips: Status/Focus & Nutrient Kind */}
          <View className="gap-2">
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-2 py-0.5"
            >
              {focusChips.map((chip) => {
                const active = focusFilter === chip.key;
                return (
                  <Pressable
                    key={chip.key}
                    testID={`micro-filter-${chip.key}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setFocusFilter(chip.key)}
                    className={`rounded-xl border px-3 py-1.5 ${
                      active
                        ? "border-teal-600 bg-teal-600 dark:border-teal-500 dark:bg-teal-500"
                        : "border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                    }`}
                  >
                    <Text
                      className={`text-xs font-bold ${
                        active
                          ? "text-white"
                          : "text-gray-700 dark:text-gray-300"
                      }`}
                    >
                      {chip.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View className="flex-row flex-wrap gap-2">
              {kindChips.map((chip) => {
                const active = kindFilter === chip.key;
                return (
                  <Pressable
                    key={chip.key}
                    testID={`micro-kind-filter-${chip.key}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setKindFilter(chip.key)}
                    className={`rounded-xl border px-3 py-1.5 ${
                      active
                        ? "border-emerald-600 bg-emerald-600 dark:border-emerald-500 dark:bg-emerald-500"
                        : "border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                    }`}
                  >
                    <Text
                      className={`text-xs font-bold ${
                        active
                          ? "text-white"
                          : "text-gray-700 dark:text-gray-300"
                      }`}
                    >
                      {chip.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Micronutrient Cards List */}
          {filteredItems.length > 0 ? (
            <View className="gap-2.5">
              {filteredItems.map((item) => (
                <MicronutrientAnalysisCard key={item.id} item={item} />
              ))}
            </View>
          ) : (
            <View className="items-center gap-1 rounded-2xl border border-gray-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
              <Ionicons name="checkmark-done-circle" size={26} color="#059669" />
              <Text className="text-sm font-bold text-gray-900 dark:text-white">
                {t("nutritionSystem.micros.hub.emptyFilterTitle")}
              </Text>
              <Text className="text-center text-xs text-gray-500 dark:text-gray-400">
                {t("nutritionSystem.micros.hub.emptyFilterBody")}
              </Text>
            </View>
          )}
        </FocusHighlight>

        {/* Footer Scientific Disclaimer */}
        <View className="rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
          <Text className="text-[11px] leading-4 text-gray-600 dark:text-gray-400">
            {t(analysis.clinicalNoticeKey)}
          </Text>
        </View>
        </View>
      </FocusHighlightProvider>
    </ScrollView>
  );
});

export default MicronutrientsScreen;
