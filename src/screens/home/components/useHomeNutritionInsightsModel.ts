import { useCallback, useMemo } from "react";
import { router, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import useAIRecommendation from "@/src/query/hooks/useAIRecommendation";
import { useAddMealRoutingStore } from "@/src/screens/addMeal/mealRoutingStore";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import { selectUnifiedAdvisorState } from "@/src/utils/aiRecommendations";
import { buildFocusNonce } from "@/src/utils/navigation/focusTarget";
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
  type InsightsCardViewModel,
} from "./insightsCardViewModel";

export function useHomeNutritionInsightsModel(
  startDate?: string,
): InsightsCardViewModel {
  const { t, i18n } = useTranslation();
  const chevronName = i18n.dir() === "rtl" ? "chevron-back" : "chevron-forward";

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
    // Re-read storage logs when nutrition state or logged meals/water change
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
    [nutritionState, nutritionPlan, startDate, appSignals],
  );

  const suppressCapBanner = useMemo(() => {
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
    return shouldSuppressCapNudge({
      snapshot: snap,
      nudgeKind: "cap",
    }).suppressed;
  }, [
    effectiveDate,
    nutritionPlan.standard.targetCalories,
    nutritionState.profile.mainMealOrder,
    nutritionState.profile.mealsPerDay,
    routingStore.prefs,
  ]);

  const underloggedBanner = useMemo(() => {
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
    nutritionState,
    nutritionPlan,
    evaluation,
    suppressCapBanner,
  ]);

  const advisorBadge = useMemo(
    () =>
      resolveAdvisorStatusBadge({
        recommendation,
        unifiedAdvisorState,
        t,
        language: i18n.language,
      }),
    [recommendation, unifiedAdvisorState, t, i18n.language],
  );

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

  return {
    chevronName,
    underloggedBanner,
    advisorBadge,
    advisorSubtitle:
      recommendation?.suggestions ?? t("aiRecommendation.homeCard.emptyHint"),
    aiSignalsCount: recommendation?.inputsActiveCount ?? 0,
    adherenceText: t("nutritionSystem.dashboard.adherenceSummary", {
      adherent: evaluation.adherence.adherentDaysCount,
      usage: evaluation.adherence.usageDaysCount,
    }),
    unlockedText: t("nutritionSystem.capabilities.progressCount", {
      unlocked: evaluation.unlockedCount,
      total: evaluation.totalCount,
    }),
    onPressAiRecommendation,
    onPressMicronutrients,
    onPressNutritionSystem,
  };
}
