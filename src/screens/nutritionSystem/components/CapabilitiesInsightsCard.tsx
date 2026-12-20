import { memo, useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import {
  DAYS_OF_WEEK,
  evaluateNutritionCapabilities,
  type CapabilityId,
} from "@/src/utils/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { CollapsibleCard, MetricRow, SectionCard } from "./FormControls";

const formatSigned = (val: number): string => (val > 0 ? `+${val}` : `${val}`);

const CapabilitiesInsightsCard = memo(function CapabilitiesInsightsCard() {
  const { t } = useTranslation();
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
    // Re-read app usage signals when nutrition state updates or meals/water are logged
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.updatedAt, usageSignalsRevision],
  );

  const evaluation = useMemo(
    () => evaluateNutritionCapabilities(state, plan, undefined, appSignals),
    [state, plan, appSignals],
  );

  const tier = state.systemTier;
  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  const gramUnit = t("nutritionSystem.standard.gramUnit");
  const kgUnit = t("nutritionSystem.summaryStrip.kgUnit");
  const mlUnit = t("nutritionSystem.recommended.mlUnit");

  // In Tier 1, surface all unlocked higher-tier (Tier 2 & Tier 3) insights.
  // In Tier 2, surface unlocked Tier 3 insights (since Tier 2 items are already shown natively).
  // In Tier 3, show a compact readiness/missing-data overview.
  const unlockedForCurrentView = useMemo(() => {
    if (tier === "standard") return evaluation.unlockedCapabilities;
    if (tier === "recommended") {
      return evaluation.unlockedCapabilities.filter(
        (c) => c.sourceTier === "advanced",
      );
    }
    return [];
  }, [evaluation.unlockedCapabilities, tier]);

  const carbValues = useMemo(
    () => DAYS_OF_WEEK.map((d) => plan.macros.days[d].carbsGrams),
    [plan.macros.days],
  );
  const minCarbs = Math.min(...carbValues);
  const maxCarbs = Math.max(...carbValues);

  const unlockedMap = useMemo(() => {
    const map = new Set<CapabilityId>();
    for (const item of unlockedForCurrentView) {
      map.add(item.id);
    }
    return map;
  }, [unlockedForCurrentView]);

  const showUnlockedCard =
    tier !== "advanced" && unlockedForCurrentView.length > 0;
  const hasLocked = evaluation.lockedCapabilities.length > 0;
  const nudge = evaluation.progressionNudge;

  const progressText = t("nutritionSystem.capabilities.progressCount", {
    unlocked: evaluation.unlockedCount,
    total: evaluation.totalCount,
  });

  return (
    <FocusHighlight id="capabilities" className="gap-4">
      {showUnlockedCard ? (
        <SectionCard
          title={t("nutritionSystem.capabilities.unlockedTitle")}
          subtitle={t("nutritionSystem.capabilities.unlockedSubtitle", {
            unlocked: evaluation.unlockedCount,
            total: evaluation.totalCount,
          })}
        >
          <View className="rounded-xl border border-emerald-200 bg-white p-3 dark:border-emerald-900/50 dark:bg-zinc-950">
            {unlockedMap.has("body_composition_precision") ? (
              <>
                <MetricRow
                  label={t("nutritionSystem.summaryStrip.bodyFat")}
                  value={`${plan.bodyComposition.effectiveBodyFatPct ?? "—"}%`}
                  highlight
                />
                <MetricRow
                  label={t("nutritionSystem.body.resultsLbm")}
                  value={`${plan.bodyComposition.lbmKg} ${kgUnit}`}
                />
                <MetricRow
                  label={t("nutritionSystem.recommended.ffmiRow")}
                  value={String(plan.recommended.ffmi)}
                />
                <MetricRow
                  label={t("nutritionSystem.macros.combinedBmrLabel")}
                  value={`${plan.recommended.combinedBmrKcal} ${kcalUnit}`}
                />
              </>
            ) : null}

            {unlockedMap.has("central_adiposity_risk") &&
            plan.bodyComposition.waistToHeightRatio !== null &&
            plan.recommended.waistRiskKey ? (
              <MetricRow
                label={t("nutritionSystem.body.waistToHeight")}
                value={`${plan.bodyComposition.waistToHeightRatio} (${t(`nutritionSystem.recommended.waistRisk.${plan.recommended.waistRiskKey}`)})`}
              />
            ) : null}

            {unlockedMap.has("precision_macros_and_fiber") ? (
              <>
                <MetricRow
                  label={t("nutritionSystem.capabilities.precisionProteinRow")}
                  value={`${plan.recommended.proteinGrams} ${gramUnit} (${plan.recommended.proteinGramsPerKgBasis} ${t("nutritionSystem.recommended.gPerKgUnit")})`}
                  highlight
                />
                <MetricRow
                  label={t("nutritionSystem.capabilities.satFatAndFiberRow")}
                  value={`≤${plan.recommended.saturatedCapGrams} ${gramUnit} · ${plan.recommended.fiberGrams} ${gramUnit}`}
                />
              </>
            ) : null}

            {unlockedMap.has("hydration_and_bioavailability") ? (
              <MetricRow
                label={t("nutritionSystem.recommended.hydrationRow")}
                value={`${plan.micronutrients.recommendedHydrationMl} ${mlUnit}`}
              />
            ) : null}

            {unlockedMap.has("weekly_carb_periodization") ? (
              <MetricRow
                label={t("nutritionSystem.capabilities.carbRangeRow")}
                value={`${minCarbs}–${maxCarbs} ${gramUnit}`}
                isLast={!unlockedMap.has("true_tdee_calibration")}
              />
            ) : null}

            {unlockedMap.has("true_tdee_calibration") &&
            plan.calibration.trueTdeeKcal !== null ? (
              <MetricRow
                label={t("nutritionSystem.calibration.trueTdeeTitle")}
                value={`${plan.calibration.trueTdeeKcal} ${kcalUnit} (${formatSigned(plan.calibration.recommendedAdjustmentKcal)} ${kcalUnit})`}
                highlight
                isLast
              />
            ) : null}
          </View>
        </SectionCard>
      ) : null}

      {hasLocked ? (
        <CollapsibleCard
          title={t("nutritionSystem.capabilities.unlockNextTitle")}
          summary={`${progressText} · ${t("nutritionSystem.capabilities.unlockNextSummary")}`}
          defaultExpanded={tier === "standard" && unlockedForCurrentView.length === 0}
        >
          <View className="gap-2">
            {evaluation.lockedCapabilities.map((item) => {
              const missingText = item.missingDataKeys
                .map((key) => t(key))
                .join(t("nutritionSystem.body.medicalReasonSeparator"));
              return (
                <View
                  key={item.id}
                  className="gap-1 rounded-xl border border-gray-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-950"
                >
                  <View className="flex-row items-center gap-2">
                    <Ionicons
                      name="lock-open-outline"
                      size={15}
                      color="#6B7280"
                    />
                    <Text className="flex-1 text-xs font-bold text-gray-800 dark:text-gray-200">
                      {t(item.titleKey)}
                    </Text>
                  </View>
                  <Text className="text-[11px] leading-4 text-gray-600 dark:text-gray-400">
                    {t("nutritionSystem.capabilities.missingPrefix", {
                      items: missingText,
                    })}
                  </Text>
                </View>
              );
            })}
          </View>
        </CollapsibleCard>
      ) : null}

      {nudge ? (
        <View
          testID="progression-nudge-card"
          className="gap-3 rounded-2xl border border-emerald-300 bg-emerald-50/80 p-4 dark:border-emerald-800/70 dark:bg-emerald-950/35"
        >
          <View className="flex-row items-start justify-between gap-2">
            <View className="flex-1 flex-row items-start gap-2.5">
              <Ionicons
                name="sparkles-outline"
                size={19}
                color="#059669"
              />
              <View className="flex-1 gap-1">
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

          <View className="gap-1.5 rounded-xl border border-emerald-200/90 bg-white/80 p-2.5 dark:border-emerald-900/50 dark:bg-zinc-950/60">
            {nudge.benefitsKeys.map((benefitKey) => (
              <View key={benefitKey} className="flex-row items-start gap-2">
                <Ionicons
                  name="checkmark-circle-outline"
                  size={14}
                  color="#059669"
                />
                <Text className="flex-1 text-[11px] leading-4 text-gray-700 dark:text-gray-300">
                  {t(benefitKey)}
                </Text>
              </View>
            ))}
          </View>

          <View className="flex-row items-center gap-2 rounded-lg bg-emerald-100/70 px-2.5 py-1.5 dark:bg-emerald-900/30">
            <Ionicons
              name="sync-outline"
              size={14}
              color="#047857"
            />
            <Text className="flex-1 text-[11px] font-medium text-emerald-900 dark:text-emerald-200">
              {t(nudge.prefillNoteKey)}
            </Text>
          </View>

          <View className="flex-row flex-wrap items-center gap-2">
            <Pressable
              accessibilityRole="button"
              testID="progression-nudge-cta"
              onPress={() => setSystemTier(nudge.targetTier)}
              className="rounded-xl border border-emerald-600 bg-emerald-600 px-3.5 py-2 dark:border-lime-500 dark:bg-lime-500"
            >
              <Text className="text-xs font-bold text-white dark:text-black">
                {t(nudge.ctaKey)}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              testID="progression-nudge-dismiss"
              onPress={() => dismissProgressionNudge(nudge.targetTier)}
              className="rounded-xl border border-emerald-300 bg-white px-3 py-2 dark:border-emerald-800 dark:bg-zinc-900"
            >
              <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                {t("nutritionSystem.capabilities.nudges.laterCta")}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </FocusHighlight>
  );
});

export default CapabilitiesInsightsCard;
