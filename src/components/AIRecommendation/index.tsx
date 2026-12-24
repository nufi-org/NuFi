import React, { memo } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import type { WidgetGridSize } from "@/src/utils/scaling";
import {
  FoodImpactCard,
  PillarRow,
  RecommendationCard,
  ScenarioPill,
} from "./RecommendationCards";
import { useAiRecommendationState } from "./useAiRecommendationState";

interface AiRecommendationViewProps {
  date?: string;
  compact?: boolean;
  size?: WidgetGridSize;
}

const AiRecommendationView = memo(function AiRecommendationView({
  date,
  compact = false,
  size = "full",
}: AiRecommendationViewProps) {
  const s = useAiRecommendationState({ date, compact, size });
  const { t, i18n, isRtl, recommendation } = s;

  if (s.isLoading && !recommendation) {
    return (
      <View
        testID="ai-recommendation-loading"
        className="items-center justify-center gap-3 rounded-2xl border border-gray-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <ActivityIndicator size="large" color="#059669" />
        <Text className="text-center text-sm font-semibold text-gray-700 dark:text-gray-300">
          {t("aiRecommendation.ui.loadingState")}
        </Text>
      </View>
    );
  }

  if (s.isError || !recommendation) {
    return (
      <View
        testID="ai-recommendation-error"
        className="items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900/50 dark:bg-rose-950/30"
      >
        <Ionicons name="alert-circle-outline" size={28} color="#E11D48" />
        <Text className="text-center text-sm font-semibold text-rose-900 dark:text-rose-200">
          {t("aiRecommendation.ui.errorState")}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => void s.refetch()}
          className="rounded-xl bg-rose-600 px-4 py-2 active:opacity-85"
        >
          <Text className="text-xs font-bold text-white">
            {t("aiRecommendation.ui.refreshButton")}
          </Text>
        </Pressable>
      </View>
    );
  }

  if (compact) {
    return (
      <Pressable
        testID="ai-recommendation-compact-widget"
        accessibilityRole="button"
        accessibilityLabel={t("aiRecommendation.title")}
        onPress={() =>
          router.push({
            pathname: "/(auth)/(tabs)/(home)/aiRecommendation",
            params: { startDate: s.effectiveDate, endDate: s.effectiveDate },
          })
        }
        className="gap-2.5 rounded-2xl border border-emerald-200 bg-white p-3.5 active:opacity-90 dark:border-emerald-900/50 dark:bg-zinc-900"
      >
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-1 flex-row items-center gap-2.5">
            <View
              style={{ width: s.heroScoreSize, height: s.heroScoreSize }}
              className={`items-center justify-center rounded-2xl ${
                s.hasScore
                  ? "bg-emerald-600 dark:bg-emerald-500"
                  : s.hasNonMealState
                    ? "bg-sky-100 dark:bg-sky-950/70"
                    : s.isDayPlan
                      ? "bg-emerald-100 dark:bg-emerald-950/70"
                      : "bg-sky-100 dark:bg-sky-950/70"
              }`}
            >
              <Text
                style={s.hasScore ? { fontVariant: ["tabular-nums"] } : undefined}
                className={`text-center font-black ${
                  s.hasScore
                    ? "text-sm text-white"
                    : s.hasNonMealState
                      ? "px-1 text-[10px] text-sky-800 dark:text-sky-200"
                      : s.isDayPlan
                        ? "px-1 text-[10px] text-emerald-800 dark:text-emerald-200"
                        : "px-1 text-[10px] text-sky-800 dark:text-sky-200"
                }`}
              >
                {s.hasScore
                  ? t("aiRecommendation.homeCard.scoreLabel", {
                      score: s.scoreValue,
                    })
                  : s.hasNonMealState
                    ? t(`aiRecommendation.ui.${s.nonMealScenarioKey}Short`)
                    : s.isDayPlan
                      ? t("aiRecommendation.ui.dayPlanScoreShort")
                      : s.isEarlyDayFocus
                        ? t("aiRecommendation.ui.earlyDayScoreShort")
                        : t("aiRecommendation.ui.noScoreShort")}
              </Text>
            </View>
            <View className="flex-1 gap-0.5">
              <Text
                style={{ fontSize: s.heroTitleSize }}
                className="font-extrabold text-gray-950 dark:text-white"
              >
                {t("aiRecommendation.title")}
              </Text>
              <Text className="text-xs font-medium text-gray-600 dark:text-gray-400">
                {t("aiRecommendation.homeCard.inputsActive", {
                  count: recommendation.inputsActiveCount,
                })}
              </Text>
            </View>
          </View>

          <View className="flex-row items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 dark:bg-emerald-950/60">
            <Text className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
              {t("aiRecommendation.homeCard.openCta")}
            </Text>
            <Ionicons name={s.chevronName} size={13} color="#059669" />
          </View>
        </View>

        <View className="flex-row flex-wrap gap-1.5">
          {recommendation.activeScenarios.slice(0, 3).map((badge) => (
            <ScenarioPill key={badge.id} badge={badge} />
          ))}
        </View>

        <Text
          numberOfLines={2}
          className="text-xs leading-5 text-gray-700 dark:text-gray-300"
        >
          {recommendation.suggestions}
        </Text>
      </Pressable>
    );
  }

  const { scoreBreakdown, foodQualitySummary } = recommendation;
  const freeSugarText = `${foodQualitySummary.freeSugarPctOfEnergy}%`;
  const satFatText = `${foodQualitySummary.satFatPctOfEnergy}%`;

  return (
    <View testID="ai-recommendation-report" className="gap-4">
      {/* 1. Health Score & Active Context Header */}
      <View
        className={`gap-3 rounded-2xl border bg-white p-4 dark:bg-zinc-900 ${
          s.hasScore
            ? "border-emerald-200 dark:border-emerald-900/50"
            : "border-gray-200 dark:border-zinc-800"
        }`}
      >
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-1 gap-1">
            <Text
              style={{ textAlign: isRtl ? "right" : "left" }}
              className={`text-xs font-bold uppercase ${
                s.hasScore
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-gray-500 dark:text-gray-400"
              }`}
            >
              {s.hasNonMealState
                ? t(`aiRecommendation.ui.${s.nonMealScenarioKey}Label`)
                : s.isDayPlan
                  ? t("aiRecommendation.ui.dayPlanScoreLabel")
                  : s.isEarlyDayFocus
                    ? t("aiRecommendation.ui.earlyDayScoreLabel")
                    : t("aiRecommendation.ui.healthScoreLabel")}
            </Text>
            <Text
              testID="ai-recommendation-hero-title"
              style={{
                fontSize: s.heroTitleSize,
                textAlign: isRtl ? "right" : "left",
                ...(s.hasScore ? { fontVariant: ["tabular-nums"] as const } : {}),
              }}
              className="self-start font-extrabold text-gray-950 dark:text-white"
            >
              {s.hasScore
                ? t("aiRecommendation.ui.scoreOutOfTen", { score: s.scoreValue })
                : s.hasNonMealState
                  ? t(`aiRecommendation.ui.${s.nonMealScenarioKey}Title`)
                  : s.isDayPlan
                    ? t("aiRecommendation.ui.dayPlanScoreTitle")
                    : s.isEarlyDayFocus
                      ? t("aiRecommendation.ui.earlyDayScoreTitle")
                      : t("aiRecommendation.ui.noScoreTitle")}
            </Text>
            <Text
              style={{ textAlign: isRtl ? "right" : "left" }}
              className="text-xs font-medium text-gray-600 dark:text-gray-400"
            >
              {s.hasScore
                ? t("aiRecommendation.ui.inputsTracked", {
                    count: recommendation.inputsActiveCount,
                  })
                : s.hasNonMealState
                  ? t(`aiRecommendation.ui.${s.nonMealScenarioKey}Subtitle`)
                  : s.isDayPlan
                    ? t("aiRecommendation.ui.dayPlanScoreSubtitle", {
                        time:
                          recommendation.dailyContext.localTime ??
                          t("aiRecommendation.ui.timeUnverifiedBadge"),
                      })
                    : s.isEarlyDayFocus
                      ? t("aiRecommendation.ui.earlyDayScoreSubtitle", {
                          time:
                            recommendation.dailyContext.localTime ??
                            t("aiRecommendation.ui.timeUnverifiedBadge"),
                          count: recommendation.dailyContext.loggedMealsCount,
                        })
                      : t("aiRecommendation.ui.noScoreSubtitle")}
            </Text>
          </View>

          <View className="items-end gap-2">
            <View
              testID="ai-recommendation-score-badge"
              style={{ width: s.heroScoreSize, height: s.heroScoreSize }}
              className={`items-center justify-center rounded-2xl ${
                s.hasScore
                  ? "bg-emerald-600 dark:bg-emerald-500"
                  : s.hasNonMealState
                    ? "bg-sky-100 dark:bg-sky-950/70"
                    : s.isDayPlan
                      ? "bg-emerald-100 dark:bg-emerald-950/70"
                      : s.isEarlyDayFocus
                        ? "bg-sky-100 dark:bg-sky-950/70"
                        : "bg-gray-200 dark:bg-zinc-700"
              }`}
            >
              <Text
                style={s.hasScore ? { fontVariant: ["tabular-nums"] } : undefined}
                className={`${s.hasScore ? "text-lg font-black text-white" : s.hasNonMealState ? "px-1 text-center text-[10px] font-bold text-sky-800 dark:text-sky-200" : s.isDayPlan ? "px-1 text-center text-[10px] font-bold text-emerald-800 dark:text-emerald-200" : s.isEarlyDayFocus ? "px-1 text-center text-[10px] font-bold text-sky-800 dark:text-sky-200" : "text-lg font-black text-gray-600 dark:text-gray-300"}`}
              >
                {s.hasScore
                  ? s.scoreValue
                  : s.hasNonMealState
                    ? t(`aiRecommendation.ui.${s.nonMealScenarioKey}Short`)
                    : s.isDayPlan
                      ? t("aiRecommendation.ui.dayPlanScoreShort")
                      : s.isEarlyDayFocus
                        ? t("aiRecommendation.ui.earlyDayScoreShort")
                        : t("aiRecommendation.ui.noScoreShort")}
              </Text>
            </View>
            <Pressable
              testID="ai-recommendation-refresh"
              accessibilityRole="button"
              accessibilityLabel={t("aiRecommendation.ui.refreshButton")}
              onPress={() => void s.refetch()}
              className="flex-row items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
            >
              <Ionicons
                name="refresh-outline"
                size={13}
                color={s.isFetching ? "#059669" : "#6B7280"}
              />
              <Text className="text-[11px] font-bold text-gray-700 dark:text-gray-300">
                {t("aiRecommendation.ui.refreshButton")}
              </Text>
            </Pressable>
          </View>
        </View>

        <FocusHighlight id="context_badges" borderRadius={12}>
          <View className="gap-1.5 border-t border-gray-100 pt-3 dark:border-zinc-800">
            <View className="gap-0.5">
              <Text className="text-xs font-bold text-gray-700 dark:text-gray-300">
                {t("aiRecommendation.ui.activeScenariosTitle")}
              </Text>
              <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                {t("aiRecommendation.ui.activeScenarioTapHint")}
              </Text>
            </View>
            <View className="flex-row flex-wrap gap-1.5">
              {!recommendation.diagnostics.timeBindingApplied ? (
                <Pressable
                  testID="ai-time-unverified-badge"
                  accessibilityRole="button"
                  accessibilityLabel={t("aiRecommendation.ui.timeUnverifiedBadge")}
                  accessibilityHint={t("aiRecommendation.ui.activeScenarioTapHint")}
                  onPress={() =>
                    s.handleOpenContextBadgeSource("ai-time-unverified-badge")
                  }
                  className="flex-row items-center gap-1 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1.5 active:opacity-75 dark:border-zinc-700 dark:bg-zinc-800"
                >
                  <Ionicons name="time-outline" size={13} color="#475569" />
                  <Text className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t("aiRecommendation.ui.timeUnverifiedBadge")}
                  </Text>
                  <Ionicons
                    name={isRtl ? "chevron-back" : "chevron-forward"}
                    size={12}
                    color="#475569"
                  />
                </Pressable>
              ) : null}
              {recommendation.dailyContext.timeBindingApplied &&
              recommendation.dailyContext.circadianSchedule &&
              recommendation.dailyContext.circadianSchedule.source !==
                "night_shift" ? (
                <Pressable
                  testID="ai-circadian-schedule-badge"
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    "aiRecommendation.scenarios.circadianScheduleBadge",
                    {
                      bedtime:
                        recommendation.dailyContext.circadianSchedule
                          .bedLocalTime,
                      eveningStart:
                        recommendation.dailyContext.circadianSchedule
                          .eveningStartLocalTime,
                      tier: t(
                        `aiRecommendation.scenarios.circadianTier.${recommendation.dailyContext.circadianSchedule.tier}`,
                      ),
                    },
                  )}
                  accessibilityHint={t(
                    "aiRecommendation.ui.activeScenarioTapHint",
                  )}
                  onPress={() =>
                    s.handleOpenContextBadgeSource("ai-circadian-schedule-badge")
                  }
                  className="flex-row items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 active:opacity-75 dark:border-indigo-900 dark:bg-indigo-950/60"
                >
                  <Ionicons name="moon-outline" size={13} color="#4338CA" />
                  <Text className="text-xs font-semibold text-indigo-800 dark:text-indigo-200">
                    {t("aiRecommendation.scenarios.circadianScheduleBadge", {
                      bedtime:
                        recommendation.dailyContext.circadianSchedule
                          .bedLocalTime,
                      eveningStart:
                        recommendation.dailyContext.circadianSchedule
                          .eveningStartLocalTime,
                      tier: t(
                        `aiRecommendation.scenarios.circadianTier.${recommendation.dailyContext.circadianSchedule.tier}`,
                      ),
                    })}
                  </Text>
                  <Ionicons
                    name={isRtl ? "chevron-back" : "chevron-forward"}
                    size={12}
                    color="#4338CA"
                  />
                </Pressable>
              ) : null}
              {recommendation.activeScenarios.map((badge) => (
                <ScenarioPill
                  key={badge.id}
                  badge={badge}
                  isRtl={isRtl}
                  tapHint={t("aiRecommendation.ui.activeScenarioTapHint")}
                  onPress={() => s.handleOpenContextBadgeSource(badge.id)}
                />
              ))}
            </View>
            {(recommendation.diagnostics.dataGapsSummary?.lookupFailureCount ??
              0) > 0 ? (
              <Text
                testID="ai-degraded-lookup-notice"
                className="mt-1 text-[11px] font-medium text-amber-800 dark:text-amber-300"
              >
                {t("aiRecommendation.ui.degradedLookupNotice")}
              </Text>
            ) : null}
          </View>
        </FocusHighlight>
      </View>

      {/* 2. Daily Overview & Top Priority */}
      <View className="gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <View className="flex-row items-center gap-2">
          <Ionicons name="sparkles" size={18} color="#059669" />
          <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
            {t("aiRecommendation.ui.overviewSummaryTitle")}
          </Text>
        </View>
        <Text className="text-xs leading-5 text-gray-700 dark:text-gray-300">
          {recommendation.comments}
        </Text>
        <View className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/35">
          <Text className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
            {t("aiRecommendation.ui.topPriorityLabel")}
          </Text>
          <Text className="mt-0.5 text-xs font-semibold leading-5 text-emerald-950 dark:text-emerald-100">
            {recommendation.suggestions}
          </Text>
        </View>
      </View>

      {/* 3. 5-Pillar Score Breakdown */}
      <FocusHighlight id="score_breakdown">
        <View className="gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <View className="gap-1">
            <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
              {t("aiRecommendation.ui.scoreBreakdownTitle")}
            </Text>
            {s.hasNonMealState ? (
              <Text className="text-[11px] leading-4 text-sky-800 dark:text-sky-300">
                {t("aiRecommendation.ui.pillarsPartialHint")}
              </Text>
            ) : null}
          </View>
          <View className="gap-2.5">
            {s.pillarRows.map((row) => {
              const pillarValue = scoreBreakdown[row.key];
              return (
                <PillarRow
                  key={row.key}
                  label={row.label}
                  value={pillarValue}
                  outOfTenText={
                    pillarValue === null
                      ? t("aiRecommendation.ui.noPillarData")
                      : t("aiRecommendation.ui.scoreOutOfTen", {
                          score: pillarValue,
                        })
                  }
                />
              );
            })}
          </View>
          {scoreBreakdown.micronutrients !== null ? (
            <Text className="text-[11px] leading-4 text-gray-500 dark:text-gray-400">
              {t("aiRecommendation.ui.microPillarTodayNote")}
            </Text>
          ) : null}
        </View>
      </FocusHighlight>

      {/* 4. Personal Targets vs Logged Intake */}
      <View className="gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
          {t("aiRecommendation.ui.targetsOverviewTitle")}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {s.targetTiles.map((tile) => (
            <View
              key={tile.id}
              className="min-w-[46%] flex-1 rounded-xl border border-gray-200 bg-gray-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-800/70"
            >
              <Text className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
                {tile.label}
              </Text>
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="mt-0.5 text-xs font-extrabold text-gray-900 dark:text-white"
              >
                {tile.value}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {/* 5. Prioritized Actions */}
      <View className="gap-2.5">
        <Text className="px-0.5 text-sm font-extrabold text-gray-950 dark:text-white">
          {t("aiRecommendation.ui.recommendationsTitle")}
        </Text>
        {recommendation.recommendations.map((rec) => (
          <RecommendationCard key={rec.id} item={rec} />
        ))}
      </View>

      {/* 6. Food Quality & Personal Impact */}
      <View className="gap-2.5">
        <Text className="px-0.5 text-sm font-extrabold text-gray-950 dark:text-white">
          {t("aiRecommendation.ui.foodImpactTitle")}
        </Text>

        {foodQualitySummary.totalFoodItems > 0 ? (
          <>
            <View className="gap-2.5 rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
              <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                {t(
                  foodQualitySummary.unverifiedCaloriesPct > 0
                    ? "aiRecommendation.ui.foodQualitySplitWithUnverified"
                    : "aiRecommendation.ui.foodQualitySplit",
                  {
                    wholePct: foodQualitySummary.wholeCaloriesPct,
                    moderatePct: foodQualitySummary.moderateCaloriesPct,
                    processedPct: foodQualitySummary.processedCaloriesPct,
                    unverifiedPct: foodQualitySummary.unverifiedCaloriesPct,
                    count: foodQualitySummary.totalFoodItems,
                  },
                )}
              </Text>

              <View
                testID="ai-food-quality-bar"
                className="h-2.5 w-full flex-row overflow-hidden rounded-full bg-gray-200 dark:bg-zinc-800"
              >
                {foodQualitySummary.wholeCaloriesPct > 0 ? (
                  <View
                    style={{ width: `${foodQualitySummary.wholeCaloriesPct}%` }}
                    className="h-full bg-emerald-500"
                  />
                ) : null}
                {foodQualitySummary.moderateCaloriesPct > 0 ? (
                  <View
                    style={{
                      width: `${foodQualitySummary.moderateCaloriesPct}%`,
                    }}
                    className="h-full bg-amber-400"
                  />
                ) : null}
                {foodQualitySummary.processedCaloriesPct > 0 ? (
                  <View
                    style={{
                      width: `${foodQualitySummary.processedCaloriesPct}%`,
                    }}
                    className="h-full bg-rose-500"
                  />
                ) : null}
                {foodQualitySummary.unverifiedCaloriesPct > 0 ? (
                  <View
                    style={{
                      width: `${foodQualitySummary.unverifiedCaloriesPct}%`,
                    }}
                    className="h-full bg-slate-400"
                  />
                ) : null}
              </View>

              <View className="flex-row flex-wrap gap-x-3 gap-y-1">
                <View className="flex-row items-center gap-1.5">
                  <View className="h-2 w-2 rounded-full bg-emerald-500" />
                  <Text className="text-[11px] font-medium text-gray-600 dark:text-gray-400">
                    {t("aiRecommendation.ui.wholeSegmentLabel", {
                      pct: foodQualitySummary.wholeCaloriesPct,
                    })}
                  </Text>
                </View>
                <View className="flex-row items-center gap-1.5">
                  <View className="h-2 w-2 rounded-full bg-amber-400" />
                  <Text className="text-[11px] font-medium text-gray-600 dark:text-gray-400">
                    {t("aiRecommendation.ui.moderateSegmentLabel", {
                      pct: foodQualitySummary.moderateCaloriesPct,
                    })}
                  </Text>
                </View>
                <View className="flex-row items-center gap-1.5">
                  <View className="h-2 w-2 rounded-full bg-rose-500" />
                  <Text className="text-[11px] font-medium text-gray-600 dark:text-gray-400">
                    {t("aiRecommendation.ui.processedSegmentLabel", {
                      pct: foodQualitySummary.processedCaloriesPct,
                    })}
                  </Text>
                </View>
                {foodQualitySummary.unverifiedCaloriesPct > 0 ? (
                  <View className="flex-row items-center gap-1.5">
                    <View className="h-2 w-2 rounded-full bg-slate-400" />
                    <Text className="text-[11px] font-medium text-gray-600 dark:text-gray-400">
                      {t("aiRecommendation.ui.unverifiedSegmentLabel", {
                        pct: foodQualitySummary.unverifiedCaloriesPct,
                      })}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View className="flex-row flex-wrap gap-2">
                <View className="min-w-[30%] flex-1 rounded-lg bg-gray-50 p-2 dark:bg-zinc-800/80">
                  <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                    {t("aiRecommendation.ui.fiberDensityLabel")}
                  </Text>
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-xs font-bold text-gray-900 dark:text-white"
                  >
                    {t("aiRecommendation.ui.fiberDensityValue", {
                      value: foodQualitySummary.fiberPer1000Kcal,
                    })}
                  </Text>
                </View>
                <View className="min-w-[30%] flex-1 rounded-lg bg-gray-50 p-2 dark:bg-zinc-800/80">
                  <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                    {t("aiRecommendation.ui.freeSugarLabel")}
                  </Text>
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-xs font-bold text-gray-900 dark:text-white"
                  >
                    {freeSugarText}
                  </Text>
                </View>
                <View className="min-w-[30%] flex-1 rounded-lg bg-gray-50 p-2 dark:bg-zinc-800/80">
                  <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                    {t("aiRecommendation.ui.satFatLabel")}
                  </Text>
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-xs font-bold text-gray-900 dark:text-white"
                  >
                    {satFatText}
                  </Text>
                </View>
              </View>
            </View>

            {recommendation.foodImpacts.map((food, idx) => (
              <FoodImpactCard
                key={`${food.id}-${food.mealTime}-${idx}`}
                item={food}
              />
            ))}
          </>
        ) : (
          <View
            testID="ai-recommendation-no-foods"
            className="gap-2 rounded-2xl border border-dashed border-gray-300 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900"
          >
            <Text className="text-sm font-bold text-gray-900 dark:text-white">
              {s.hasNonMealState
                ? t(`aiRecommendation.ui.${s.nonMealScenarioKey}NoFoodsTitle`)
                : t("aiRecommendation.ui.noFoodsTitle")}
            </Text>
            <Text className="text-xs leading-5 text-gray-600 dark:text-gray-400">
              {s.hasNonMealState
                ? t(`aiRecommendation.ui.${s.nonMealScenarioKey}NoFoodsBody`)
                : t("aiRecommendation.ui.noFoodsBody")}
            </Text>
            <Pressable
              testID="ai-recommendation-log-food-cta"
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: "/(auth)/(tabs)/(home)/addMeal",
                  params: {
                    mealTime: "breakfast",
                    startDate: s.effectiveDate,
                    endDate: s.effectiveDate,
                  },
                })
              }
              className="mt-1 self-start rounded-xl bg-emerald-600 px-3.5 py-2 active:opacity-85"
            >
              <Text className="text-xs font-bold text-white">
                {t("aiRecommendation.ui.logMealCta")}
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* 6b. Live Meal Sync (optional, read-only) */}
      {recommendation.liveMealContext ? (
        <View
          testID="ai-recommendation-live-sync-strip"
          className="gap-1.5 rounded-2xl border border-emerald-200/70 bg-emerald-50/50 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30"
        >
          <View className="flex-row items-center justify-between gap-2">
            <Text className="text-xs font-extrabold text-emerald-950 dark:text-emerald-100">
              {t("aiRecommendation.liveSync.SYNC_TITLE")}
            </Text>
            <Text className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
              {[
                recommendation.liveMealContext.isDraft
                  ? t("aiRecommendation.liveSync.STATE_DRAFT")
                  : t("aiRecommendation.liveSync.STATE_SAVED"),
                t("aiRecommendation.liveSync.FRESHNESS_LABEL", {
                  version: recommendation.liveMealContext.snapshotVersion.slice(
                    0,
                    6,
                  ),
                }),
              ].join(" · ")}
            </Text>
          </View>
          <View className="flex-row flex-wrap items-center gap-1.5">
            {recommendation.liveMealContext.offDayMode ? (
              <View className="rounded-full bg-indigo-100 px-2 py-0.5 dark:bg-indigo-950/60">
                <Text className="text-[10px] font-bold text-indigo-800 dark:text-indigo-200">
                  {t("aiRecommendation.liveSync.OFF_DAY_TAG")}
                </Text>
              </View>
            ) : null}
            <View className="rounded-full bg-white px-2 py-0.5 dark:bg-zinc-800">
              <Text className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                {t("aiRecommendation.liveSync.BEVERAGE_SHARE", {
                  pct: recommendation.liveMealContext.beverageCalorieSharePct,
                })}
              </Text>
            </View>
            <View
              className={`rounded-full px-2 py-0.5 ${
                recommendation.liveMealContext.hydrationSummary.isOverflow
                  ? "bg-amber-100 dark:bg-amber-950/60"
                  : "bg-white dark:bg-zinc-800"
              }`}
            >
              <Text className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                {recommendation.liveMealContext.hydrationSummary.isOverflow
                  ? t("aiRecommendation.liveSync.HYDRATION_OVERFLOW", {
                      ml: recommendation.liveMealContext.hydrationSummary.totalMl,
                    })
                  : t("aiRecommendation.liveSync.HYDRATION_LINE", {
                      ml: recommendation.liveMealContext.hydrationSummary.totalMl,
                    })}
              </Text>
            </View>
            {recommendation.liveMealContext.weeklySmoothing.evaluatedDays > 0 ? (
              <View className="rounded-full bg-white px-2 py-0.5 dark:bg-zinc-800">
                <Text className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                  {t("aiRecommendation.liveSync.WEEKLY_SMOOTHING", {
                    avg: recommendation.liveMealContext.weeklySmoothing
                      .rollingAverageKcal,
                  })}
                </Text>
              </View>
            ) : null}
            {recommendation.liveMealContext.isOverDailyGoal &&
            !recommendation.liveMealContext.offDayMode ? (
              <View className="rounded-full bg-amber-100 px-2 py-0.5 dark:bg-amber-950/60">
                <Text className="text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                  {t("aiRecommendation.liveSync.OVERAGE_NOTE", {
                    kcal: recommendation.liveMealContext.realOverageKcal,
                  })}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* 7. 14-Day History Insights */}
      <View className="gap-2 rounded-2xl border border-gray-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <View className="flex-row items-center gap-2">
          <Ionicons name="calendar-outline" size={17} color="#0284C7" />
          <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
            {t("aiRecommendation.ui.historyTitle")}
          </Text>
        </View>
        <Text className="text-xs leading-5 text-gray-700 dark:text-gray-300">
          {recommendation.historySummary}
        </Text>
        {recommendation.historyInsights.repeatedFoods.length > 0 ? (
          <View className="gap-1 pt-1">
            <Text className="text-[11px] font-bold text-gray-500 dark:text-gray-400">
              {t("aiRecommendation.ui.historyRepeatedLabel")}
            </Text>
            <View className="flex-row flex-wrap gap-1.5">
              {recommendation.historyInsights.repeatedFoods.map((foodName, i) => (
                <View
                  key={`${foodName}-${i}`}
                  className="rounded-lg bg-sky-50 px-2.5 py-1 dark:bg-sky-950/40"
                >
                  <Text className="text-xs font-semibold text-sky-900 dark:text-sky-200">
                    {foodName}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
});

export default AiRecommendationView;
