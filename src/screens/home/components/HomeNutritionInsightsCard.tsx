import { memo, useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { translateText } from "@/src/i18n";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import {
  DAYS_OF_WEEK,
  evaluateNutritionCapabilities,
  resolveActiveDailyTargets,
  type CapabilityId,
} from "@/src/utils/nutritionSystem";

type InsightMetric = {
  id: string;
  label: string;
  value: string;
};

const formatSigned = (value: number): string =>
  value > 0 ? `+${value}` : `${value}`;

const HomeNutritionInsightsCard = memo(function HomeNutritionInsightsCard() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === "rtl";
  const chevronName = isRtl ? "chevron-back" : "chevron-forward";

  const state = useNutritionSystemStore((s) => s.state);
  const plan = useNutritionSystemStore((s) => s.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );
  const setSystemTier = useNutritionSystemStore((s) => s.setSystemTier);
  const dismissProgressionNudge = useNutritionSystemStore(
    (s) => s.dismissProgressionNudge,
  );

  const appSignals = useMemo(
    () => readAppUsageSignalsFromStorage(),
    // Re-read storage logs whenever state or meal/water revision updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.updatedAt, usageSignalsRevision],
  );

  const evaluation = useMemo(
    () => evaluateNutritionCapabilities(state, plan, undefined, appSignals),
    [state, plan, appSignals],
  );

  const unlockedMap = useMemo(() => {
    const map = new Set<CapabilityId>();
    for (const cap of evaluation.unlockedCapabilities) {
      map.add(cap.id);
    }
    return map;
  }, [evaluation.unlockedCapabilities]);

  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  const gramUnit = t("nutritionSystem.standard.gramUnit");
  const kgUnit = t("nutritionSystem.summaryStrip.kgUnit");
  const mlUnit = t("nutritionSystem.recommended.mlUnit");

  const activeTargets = useMemo(
    () => resolveActiveDailyTargets(state, plan, undefined, evaluation),
    [state, plan, evaluation],
  );

  const insightMetrics = useMemo<InsightMetric[]>(() => {
    const list: InsightMetric[] = [];

    if (
      unlockedMap.has("body_composition_precision") &&
      plan.bodyComposition.effectiveBodyFatPct !== null
    ) {
      list.push({
        id: "body_comp",
        label: t("nutritionSystem.summaryStrip.bodyFat"),
        value: `${plan.bodyComposition.effectiveBodyFatPct}% · ${plan.bodyComposition.lbmKg} ${kgUnit} · ${t("nutritionSystem.recommended.ffmiRow").split(" ")[0]} ${plan.recommended.ffmi}`,
      });
    }

    if (
      unlockedMap.has("central_adiposity_risk") &&
      plan.bodyComposition.waistToHeightRatio !== null &&
      plan.recommended.waistRiskKey
    ) {
      list.push({
        id: "waist",
        label: t("nutritionSystem.body.waistToHeight"),
        value: `${plan.bodyComposition.waistToHeightRatio}`,
      });
    }

    if (unlockedMap.has("precision_macros_and_fiber")) {
      list.push({
        id: "fiber_sat",
        label: t("nutritionSystem.capabilities.satFatAndFiberRow"),
        value: `${plan.recommended.fiberGrams} ${gramUnit} · ≤${plan.recommended.saturatedCapGrams} ${gramUnit}`,
      });
    }

    if (unlockedMap.has("hydration_and_bioavailability")) {
      list.push({
        id: "hydration",
        label: t("nutritionSystem.recommended.hydrationRow"),
        value: `${activeTargets.recommendedHydrationMl} ${mlUnit}`,
      });
    }

    if (unlockedMap.has("weekly_carb_periodization")) {
      const carbValues = DAYS_OF_WEEK.map((d) => plan.macros.days[d].carbsGrams);
      const minCarbs = Math.min(...carbValues);
      const maxCarbs = Math.max(...carbValues);
      list.push({
        id: "carbs",
        label: t("nutritionSystem.capabilities.carbRangeRow"),
        value: `${minCarbs}–${maxCarbs} ${gramUnit}`,
      });
    }

    if (
      unlockedMap.has("true_tdee_calibration") &&
      plan.calibration.trueTdeeKcal !== null
    ) {
      list.push({
        id: "true_tdee",
        label: t("nutritionSystem.calibration.trueTdeeTitle"),
        value: `${plan.calibration.trueTdeeKcal} ${kcalUnit} (${formatSigned(plan.calibration.recommendedAdjustmentKcal)})`,
      });
    }

    return list;
  }, [
    activeTargets.recommendedHydrationMl,
    gramUnit,
    kcalUnit,
    kgUnit,
    mlUnit,
    plan,
    t,
    unlockedMap,
  ]);

  const nudge = evaluation.progressionNudge;
  const showInsights = insightMetrics.length > 0;

  if (!showInsights && !nudge) {
    return null;
  }

  return (
    <View className="mt-2.5 gap-2.5" testID="home-nutrition-insights">
      {nudge ? (
        <View
          testID="home-progression-nudge-card"
          className="gap-2.5 rounded-2xl border border-emerald-300 bg-emerald-50/90 p-3.5 dark:border-emerald-800/70 dark:bg-emerald-950/40"
        >
          <View className="flex-row items-start justify-between gap-2">
            <View className="flex-1 flex-row items-start gap-2">
              <Ionicons name="sparkles-outline" size={18} color="#059669" />
              <View className="flex-1 gap-0.5">
                <Text className="text-sm font-bold text-emerald-950 dark:text-emerald-100">
                  {t(nudge.titleKey)}
                </Text>
                <Text className="text-xs leading-4 text-emerald-900 dark:text-emerald-200">
                  {t(nudge.bodyKey)}
                </Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("nutritionSystem.capabilities.dismissNudge")}
              onPress={() => dismissProgressionNudge(nudge.targetTier)}
              hitSlop={8}
              className="p-1"
            >
              <Ionicons name="close" size={16} color="#059669" />
            </Pressable>
          </View>

          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300"
          >
            {t("nutritionSystem.dashboard.adherenceSummary", {
              adherent: evaluation.adherence.adherentDaysCount,
              usage: evaluation.adherence.usageDaysCount,
            })}
          </Text>

          <View className="flex-row flex-wrap items-center gap-2">
            <Pressable
              accessibilityRole="button"
              testID="home-progression-nudge-cta"
              onPress={() => setSystemTier(nudge.targetTier)}
              className="rounded-xl border border-emerald-600 bg-emerald-600 px-3 py-1.5 dark:border-lime-500 dark:bg-lime-500"
            >
              <Text className="text-xs font-bold text-white dark:text-black">
                {t(nudge.ctaKey)}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              testID="home-progression-nudge-dismiss"
              onPress={() => dismissProgressionNudge(nudge.targetTier)}
              className="rounded-xl border border-emerald-300 bg-white px-3 py-1.5 dark:border-emerald-800 dark:bg-zinc-900"
            >
              <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                {t("nutritionSystem.capabilities.nudges.laterCta")}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {showInsights ? (
        <View
          testID="home-unlocked-insights-card"
          className="gap-2 rounded-2xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-1 flex-row items-center gap-1.5">
              <Ionicons
                name="analytics-outline"
                size={15}
                color="#059669"
              />
              <Text
                numberOfLines={1}
                className="text-xs font-bold text-gray-900 dark:text-gray-100"
              >
                {t("nutritionSystem.dashboard.unlockedInsightsTitle")}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push("/(auth)/(tabs)/(profile)/nutritionSystem" as any)
              }
              className="flex-row items-center gap-0.5 py-0.5"
            >
              <Text className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                {t("nutritionSystem.dashboard.openNutritionSystem")}
              </Text>
              <Ionicons name={chevronName} size={13} color="#059669" />
            </Pressable>
          </View>

          <View className="flex-row flex-wrap gap-2">
            {insightMetrics.map((metric) => (
              <View
                key={metric.id}
                className="min-w-[47%] flex-1 rounded-xl border border-gray-100 bg-gray-50 px-2.5 py-2 dark:border-zinc-800 dark:bg-zinc-950"
              >
                <Text
                  numberOfLines={1}
                  className="text-[11px] font-medium text-gray-500 dark:text-gray-400"
                >
                  {metric.label}
                </Text>
                <Text
                  numberOfLines={1}
                  style={{ fontVariant: ["tabular-nums"] }}
                  className="mt-0.5 text-xs font-bold text-gray-900 dark:text-gray-100"
                >
                  {metric.value}
                  {translateText("")}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
});

export default HomeNutritionInsightsCard;
