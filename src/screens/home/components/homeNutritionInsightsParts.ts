import { useCallback, useMemo } from "react";
import { router, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import useAIRecommendation from "@/src/query/hooks/useAIRecommendation";
import { useAddMealRoutingStore } from "@/src/screens/addMeal/mealRoutingStore";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import { selectUnifiedAdvisorState } from "@/src/utils/aiRecommendations";
import { buildFocusNonce } from "@/src/utils/navigation/focusTarget";
import { registerJumpIntent } from "@/src/utils/navigation/jumpIntent";
import {
  buildLiveMealSnapshot,
  evaluateNutritionCapabilities,
  formatLocalDateKey,
  isDayUnderlogged,
  normalizeLiveSlots,
  resolveActiveDailyTargets,
  resolveConfiguredMainMealSlots,
  shouldSuppressCapNudge,
} from "@/src/utils/nutritionSystem";
import {
  buildUnderloggedBannerModel,
  resolveAdvisorStatusBadge,
} from "./insightsCardViewModel";
import type { AIRecommendation } from "@/src/query/hooks/useAIRecommendation";

export function useHomeInsightsData(startDate?: string) {
  const { t, i18n } = useTranslation();
  const chevronName: "chevron-back" | "chevron-forward" =
    i18n.dir() === "rtl" ? "chevron-back" : "chevron-forward";
  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );
  const routingStore = useAddMealRoutingStore();
  const effectiveDate = startDate ?? formatLocalDateKey(new Date());
  const { recommendation } = useAIRecommendation({
    date: effectiveDate,
    surfaceScope: "home_insights_card",
  });
  const unifiedAdvisorState = useMemo(
    () => selectUnifiedAdvisorState(recommendation ?? null, "home_insights_card"),
    [recommendation],
  );
  const appSignals = useMemo(
    () => readAppUsageSignalsFromStorage(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nutritionState.updatedAt, usageSignalsRevision],
  );
  const evaluation = useMemo(
    () =>
      evaluateNutritionCapabilities(
        nutritionState,
        nutritionPlan,
        startDate,
        appSignals,
      ),
    [appSignals, nutritionPlan, nutritionState, startDate],
  );
  return {
    t,
    i18n,
    chevronName,
    nutritionState,
    nutritionPlan,
    routingStore,
    effectiveDate,
    recommendation,
    unifiedAdvisorState,
    appSignals,
    evaluation,
  };
}

type HomeInsightsData = ReturnType<typeof useHomeInsightsData>;

function useSuppressCapBanner(data: HomeInsightsData) {
  const { nutritionState, nutritionPlan, routingStore, effectiveDate } = data;
  return useMemo(() => {
    const todayKey = formatLocalDateKey(new Date());
    const mainSlots = resolveConfiguredMainMealSlots(
      nutritionState.profile.mealsPerDay,
      nutritionState.profile.mainMealOrder,
    );
    const snap = buildLiveMealSnapshot({
      date: effectiveDate,
      todayDate: todayKey,
      dailyGoalKcal: nutritionPlan.standard.targetCalories,
      liveSlots: normalizeLiveSlots([...mainSlots, "snack", "drink"]),
      preferences: routingStore.prefs,
    });
    return shouldSuppressCapNudge({ snapshot: snap, nudgeKind: "cap" }).suppressed;
  }, [
    effectiveDate,
    nutritionPlan.standard.targetCalories,
    nutritionState.profile.mainMealOrder,
    nutritionState.profile.mealsPerDay,
    routingStore.prefs,
  ]);
}

function useUnderloggedBanner(data: HomeInsightsData, suppressCapBanner: boolean) {
  const { nutritionState, nutritionPlan, effectiveDate, appSignals, evaluation } =
    data;
  return useMemo(() => {
    const dayLog = appSignals.dailyLogs?.find((l) => l.date === effectiveDate);
    if (!dayLog) return null;
    const activeTargets = resolveActiveDailyTargets(
      nutritionState,
      nutritionPlan,
      effectiveDate,
      evaluation,
    );
    const flagged = isDayUnderlogged({
      date: effectiveDate,
      dayLog,
      dailyTargetKcal: activeTargets.targetCalories,
    });
    return buildUnderloggedBannerModel({
      dayLog,
      targetCalories: activeTargets.targetCalories,
      flagged,
      suppressCapBanner,
    });
  }, [
    appSignals.dailyLogs,
    effectiveDate,
    evaluation,
    nutritionPlan,
    nutritionState,
    suppressCapBanner,
  ]);
}

export function useHomeInsightsBanners(data: HomeInsightsData) {
  const { t, i18n, recommendation, unifiedAdvisorState } = data;
  const suppressCapBanner = useSuppressCapBanner(data);
  const underloggedBanner = useUnderloggedBanner(data, suppressCapBanner);
  const advisorBadge = useMemo(
    () =>
      resolveAdvisorStatusBadge({
        recommendation,
        unifiedAdvisorState,
        t,
        language: i18n.language,
      }),
    [i18n.language, recommendation, t, unifiedAdvisorState],
  );
  return { underloggedBanner, advisorBadge };
}

export function useHomeInsightsNavigation(startDate?: string, effectiveDate?: string) {
  const onPressAiRecommendation = useCallback(() => {
    router.push({
      pathname: "/(auth)/(tabs)/(home)/aiRecommendation",
      params: { startDate: effectiveDate, endDate: effectiveDate },
    });
  }, [effectiveDate]);
  const onPressMicronutrients = useCallback(() => {
    const target: Href = {
      pathname: "/(auth)/(tabs)/(home)/micronutrients",
      params: {
        ...(startDate ? { date: startDate } : {}),
        focusSection: "status_summary",
        focusTs: buildFocusNonce(),
      },
    } as unknown as Href;
    router.push(target);
  }, [startDate]);
  const onPressNutritionSystem = useCallback(() => {
    registerJumpIntent(
      "/(auth)/(tabs)/(home)",
      "/(auth)/(tabs)/(profile)/nutritionSystem",
    );
    const target: Href = {
      pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
      params: {
        returnTo: "/(auth)/(tabs)/(home)",
        focusIntent: "adherence_and_capabilities",
        focusTs: buildFocusNonce(),
      },
    } as unknown as Href;
    router.push(target);
  }, []);
  return { onPressAiRecommendation, onPressMicronutrients, onPressNutritionSystem };
}

export function buildHomeInsightsResult(params: {
  data: HomeInsightsData;
  banners: ReturnType<typeof useHomeInsightsBanners>;
  navigation: ReturnType<typeof useHomeInsightsNavigation>;
  t: TFunction;
}) {
  const { data, banners, navigation, t } = params;
  const recommendation: AIRecommendation | undefined = data.recommendation;
  return {
    chevronName: data.chevronName,
    underloggedBanner: banners.underloggedBanner,
    advisorBadge: banners.advisorBadge,
    advisorSubtitle:
      recommendation?.suggestions ?? t("aiRecommendation.homeCard.emptyHint"),
    aiSignalsCount: recommendation?.inputsActiveCount ?? 0,
    adherenceText: t("nutritionSystem.dashboard.adherenceSummary", {
      adherent: data.evaluation.adherence.adherentDaysCount,
      usage: data.evaluation.adherence.usageDaysCount,
    }),
    unlockedText: t("nutritionSystem.capabilities.progressCount", {
      unlocked: data.evaluation.unlockedCount,
      total: data.evaluation.totalCount,
    }),
    ...navigation,
  };
}
