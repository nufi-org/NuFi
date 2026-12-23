import { memo, useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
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
import { useAddMealRoutingStore } from "@/src/screens/addMeal/mealRoutingStore";
import { buildFocusNonce } from "@/src/utils/navigation/focusTarget";
import useAIRecommendation from "@/src/query/hooks/useAIRecommendation";
import { selectUnifiedAdvisorState } from "@/src/utils/aiRecommendations";
import { safeTranslate } from "@/src/i18n/safeTranslate";

interface HomeNutritionInsightsCardProps {
  startDate?: string;
}

const HomeNutritionInsightsCard = memo(function HomeNutritionInsightsCard({
  startDate,
}: HomeNutritionInsightsCardProps) {
  const { t, i18n } = useTranslation();
  const chevronName = i18n.dir() === "rtl" ? "chevron-back" : "chevron-forward";

  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );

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

  const adherenceText = t("nutritionSystem.dashboard.adherenceSummary", {
    adherent: evaluation.adherence.adherentDaysCount,
    usage: evaluation.adherence.usageDaysCount,
  });

  const unlockedText = t("nutritionSystem.capabilities.progressCount", {
    unlocked: evaluation.unlockedCount,
    total: evaluation.totalCount,
  });

  const aiScore = recommendation?.scoreBreakdown.overall;
  const aiSignalsCount = recommendation?.inputsActiveCount ?? 0;

  const underloggedInfo = useMemo(() => {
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
    if (!flagged) return null;
    return {
      calories: Math.round(
        typeof dayLog.calories === "number" && Number.isFinite(dayLog.calories)
          ? Math.max(0, dayLog.calories)
          : 0,
      ),
      target: Math.round(activeTargets.targetCalories),
    };
  }, [appSignals.dailyLogs, effectiveDate, nutritionState, nutritionPlan, evaluation]);

  const routingStore = useAddMealRoutingStore();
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

  return (
    <View className="mt-2.5 gap-2">
      {underloggedInfo && !suppressCapBanner ? (
        <View
          testID="home-underlogged-day-banner"
          className="flex-row items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2.5 dark:border-amber-800/70 dark:bg-amber-950/40"
        >
          <Ionicons name="warning-outline" size={17} color="#B45309" />
          <View className="flex-1 gap-0.5">
            <Text className="text-xs font-extrabold text-amber-950 dark:text-amber-200">
              {t("nutritionSystem.micros.hub.underloggedDayTitle")}
            </Text>
            <Text className="text-[11px] leading-4 text-amber-900 dark:text-amber-100/90">
              {t("nutritionSystem.micros.hub.homeUnderloggedBody", {
                calories: underloggedInfo.calories,
                target: underloggedInfo.target,
              })}
            </Text>
          </View>
        </View>
      ) : null}
      <Pressable
        testID="home-ai-recommendation-entry"
        accessibilityRole="button"
        accessibilityLabel={t("aiRecommendation.title")}
        onPress={() =>
          router.push({
            pathname: "/(auth)/(tabs)/(home)/aiRecommendation",
            params: { startDate: effectiveDate, endDate: effectiveDate },
          })
        }
        className="flex-row items-center justify-between gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5 active:opacity-85 dark:border-emerald-900/50 dark:bg-emerald-950/40"
      >
        <View className="flex-1 flex-row items-center gap-2.5">
          <View className="h-8 w-8 items-center justify-center rounded-xl bg-emerald-600/15 dark:bg-emerald-400/15">
            <Ionicons name="sparkles-outline" size={18} color="#059669" />
          </View>
          <View className="flex-1 gap-0.5">
            <View className="flex-row items-center gap-1.5">
              <Text className="text-xs font-extrabold text-emerald-950 dark:text-emerald-100">
                {t("aiRecommendation.title")}
              </Text>
              {typeof aiScore === "number" ? (
                <View className="rounded-md bg-emerald-600 px-1.5 py-0.5 dark:bg-emerald-500">
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-[10px] font-black text-white"
                  >
                    {t("aiRecommendation.homeCard.scoreLabel", {
                      score: aiScore,
                    })}
                  </Text>
                </View>
              ) : recommendation ? (
                unifiedAdvisorState.downgradedToUnverified ? (
                  <View
                    testID="home-ai-unverified-badge"
                    className="rounded-md bg-slate-200 px-1.5 py-0.5 dark:bg-zinc-800"
                  >
                    <Text className="text-[10px] font-bold text-slate-700 dark:text-slate-300">
                      {safeTranslate(
                        t,
                        "aiRecommendation.ui.fallbackNeutralLabel",
                        undefined,
                        { language: i18n.language },
                      )}
                    </Text>
                  </View>
                ) : !unifiedAdvisorState.timeBindingApplied ? (
                  <View
                    testID="home-ai-time-unverified-badge"
                    className="rounded-md bg-slate-200 px-1.5 py-0.5 dark:bg-zinc-800"
                  >
                    <Text className="text-[10px] font-bold text-slate-700 dark:text-slate-300">
                      {safeTranslate(
                        t,
                        "aiRecommendation.ui.timeUnverifiedBadge",
                        undefined,
                        { language: i18n.language },
                      )}
                    </Text>
                  </View>
                ) : recommendation.activeScenarios.some(
                    (s) => s.id === "water_only_day",
                  ) ? (
                  <View
                    testID="home-ai-non-meal-badge"
                    className="rounded-md bg-sky-100 px-1.5 py-0.5 dark:bg-sky-950/70"
                  >
                    <Text className="text-[10px] font-bold text-sky-800 dark:text-sky-200">
                      {safeTranslate(
                        t,
                        "aiRecommendation.homeCard.waterOnlyBadge",
                        undefined,
                        { language: i18n.language },
                      )}
                    </Text>
                  </View>
                ) : recommendation.activeScenarios.some(
                    (s) => s.id === "supplements_only_day",
                  ) ? (
                  <View
                    testID="home-ai-non-meal-badge"
                    className="rounded-md bg-sky-100 px-1.5 py-0.5 dark:bg-sky-950/70"
                  >
                    <Text className="text-[10px] font-bold text-sky-800 dark:text-sky-200">
                      {safeTranslate(
                        t,
                        "aiRecommendation.homeCard.supplementsOnlyBadge",
                        undefined,
                        { language: i18n.language },
                      )}
                    </Text>
                  </View>
                ) : recommendation.activeScenarios.some(
                    (s) => s.id === "recovery_only_day",
                  ) ? (
                  <View
                    testID="home-ai-non-meal-badge"
                    className="rounded-md bg-sky-100 px-1.5 py-0.5 dark:bg-sky-950/70"
                  >
                    <Text className="text-[10px] font-bold text-sky-800 dark:text-sky-200">
                      {safeTranslate(
                        t,
                        "aiRecommendation.homeCard.recoveryOnlyBadge",
                        undefined,
                        { language: i18n.language },
                      )}
                    </Text>
                  </View>
                ) : recommendation.activeScenarios.some(
                    (s) => s.id === "non_meal_partial_day",
                  ) ? (
                  <View
                    testID="home-ai-non-meal-badge"
                    className="rounded-md bg-sky-100 px-1.5 py-0.5 dark:bg-sky-950/70"
                  >
                    <Text className="text-[10px] font-bold text-sky-800 dark:text-sky-200">
                      {safeTranslate(
                        t,
                        "aiRecommendation.homeCard.nonMealPartialBadge",
                        undefined,
                        { language: i18n.language },
                      )}
                    </Text>
                  </View>
                ) : (
                  <View className="rounded-md bg-emerald-100 px-1.5 py-0.5 dark:bg-emerald-950/70">
                    <Text className="text-[10px] font-bold text-emerald-800 dark:text-emerald-200">
                      {unifiedAdvisorState.evaluationScope === "partial_day"
                        ? safeTranslate(
                            t,
                            "aiRecommendation.homeCard.partialDayBadge",
                            undefined,
                            { language: i18n.language },
                          )
                        : safeTranslate(
                            t,
                            "aiRecommendation.homeCard.dayPlanBadge",
                            undefined,
                            { language: i18n.language },
                          )}
                    </Text>
                  </View>
                )
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300"
            >
              {recommendation?.suggestions ??
                t("aiRecommendation.homeCard.emptyHint")}
            </Text>
            {aiSignalsCount > 0 ? (
              <Text className="text-[10px] font-semibold text-emerald-700/85 dark:text-emerald-400">
                {t("aiRecommendation.homeCard.inputsActive", {
                  count: aiSignalsCount,
                })}
              </Text>
            ) : null}
          </View>
        </View>

        <View className="flex-row items-center gap-1 rounded-lg border border-emerald-200 bg-white/90 px-2 py-1 dark:border-emerald-800/60 dark:bg-zinc-900/80">
          <Text className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
            {t("aiRecommendation.homeCard.openCta")}
          </Text>
          <Ionicons name={chevronName} size={13} color="#059669" />
        </View>
      </Pressable>

      <Pressable
        testID="home-micronutrients-entry"
        accessibilityRole="button"
        accessibilityLabel={t("nutritionSystem.micros.hub.homeEntryTitle")}
        onPress={() =>
          router.push({
            pathname: "/(auth)/(tabs)/(home)/micronutrients",
            params: {
              ...(startDate ? { date: startDate } : {}),
              focusSection: "status_summary",
              focusTs: buildFocusNonce(),
            },
          } as unknown as Parameters<typeof router.push>[0])
        }
        className="flex-row items-center justify-between gap-2.5 rounded-2xl border border-teal-200 bg-teal-50/90 px-3.5 py-2.5 active:opacity-85 dark:border-teal-900/50 dark:bg-teal-950/35"
      >
        <View className="flex-1 flex-row items-center gap-2.5">
          <View className="h-8 w-8 items-center justify-center rounded-xl bg-teal-600/15 dark:bg-teal-400/15">
            <Ionicons name="flask-outline" size={18} color="#0F766E" />
          </View>
          <View className="flex-1 gap-0.5">
            <Text className="text-xs font-extrabold text-teal-950 dark:text-teal-100">
              {t("nutritionSystem.micros.hub.homeEntryTitle")}
            </Text>
            <Text
              numberOfLines={1}
              className="text-[11px] font-medium text-teal-800 dark:text-teal-300"
            >
              {t("nutritionSystem.micros.hub.homeEntrySubtitle")}
            </Text>
          </View>
        </View>
        <View className="flex-row items-center gap-1 rounded-lg border border-teal-200 bg-white/85 px-2 py-1 dark:border-teal-800/60 dark:bg-zinc-900/80">
          <Text className="text-[11px] font-bold text-teal-800 dark:text-teal-300">
            {t("nutritionSystem.micros.hub.homeEntryCta")}
          </Text>
          <Ionicons name={chevronName} size={13} color="#0F766E" />
        </View>
      </Pressable>

      <Pressable
        testID="home-insights-plan-row"
        accessibilityRole="button"
        accessibilityLabel={t("nutritionSystem.dashboard.openNutritionSystem")}
        onPress={() =>
          router.push({
            pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
            params: {
              returnTo: "/(auth)/(tabs)/(home)",
              focusIntent: "adherence_and_capabilities",
              focusTs: buildFocusNonce(),
            },
          } as any)
        }
        className="flex-row items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 active:opacity-85 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <View className="flex-1 flex-row items-center gap-2">
          <Ionicons name="analytics-outline" size={15} color="#059669" />
          <Text
            numberOfLines={1}
            className="flex-1 text-[11px] font-semibold text-gray-700 dark:text-gray-300"
          >
            {adherenceText}
          </Text>
        </View>
        <Text className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
          {unlockedText}
        </Text>
      </Pressable>
    </View>
  );
});

export default HomeNutritionInsightsCard;
