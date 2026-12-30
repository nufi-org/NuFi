import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import type { IntegratedNutritionPlan } from "@/src/types/nutritionSystem";
import type {
  CapabilityId,
  EvaluatedCapability,
  ProgressionNudge,
} from "@/src/utils/nutritionSystem";
import { CollapsibleCard, SectionCard } from "./FormControls";
import {
  UnlockedBodyMetrics,
  UnlockedCarbRangeMetric,
  UnlockedHydrationMetric,
  UnlockedPrecisionMetrics,
  UnlockedTrueTdeeMetric,
  UnlockedWaistMetric,
} from "./CapabilitiesUnlockedMetrics";

interface CapabilitiesUnlockedSectionProps {
  unlockedMap: Set<CapabilityId>;
  plan: IntegratedNutritionPlan;
  minCarbs: number;
  maxCarbs: number;
  unlockedCount: number;
  totalCount: number;
}

export const CapabilitiesUnlockedSection = memo(
  function CapabilitiesUnlockedSection({
    unlockedMap,
    plan,
    minCarbs,
    maxCarbs,
    unlockedCount,
    totalCount,
  }: CapabilitiesUnlockedSectionProps) {
    const { t } = useTranslation();
    const hasTrueTdee = unlockedMap.has("true_tdee_calibration");

    return (
      <SectionCard
        title={t("nutritionSystem.capabilities.unlockedTitle")}
        subtitle={t("nutritionSystem.capabilities.unlockedSubtitle", {
          unlocked: unlockedCount,
          total: totalCount,
        })}
      >
        <View className="rounded-xl border border-emerald-200 bg-white p-3 dark:border-emerald-900/50 dark:bg-zinc-950">
          <UnlockedBodyMetrics
            visible={unlockedMap.has("body_composition_precision")}
            plan={plan}
          />
          <UnlockedWaistMetric
            visible={unlockedMap.has("central_adiposity_risk")}
            plan={plan}
          />
          <UnlockedPrecisionMetrics
            visible={unlockedMap.has("precision_macros_and_fiber")}
            plan={plan}
          />
          <UnlockedHydrationMetric
            visible={unlockedMap.has("hydration_and_bioavailability")}
            plan={plan}
          />
          <UnlockedCarbRangeMetric
            visible={unlockedMap.has("weekly_carb_periodization")}
            minCarbs={minCarbs}
            maxCarbs={maxCarbs}
            isLast={!hasTrueTdee}
          />
          <UnlockedTrueTdeeMetric visible={hasTrueTdee} plan={plan} />
        </View>
      </SectionCard>
    );
  },
);

interface CapabilitiesLockedSectionProps {
  lockedCapabilities: EvaluatedCapability[];
  progressText: string;
  defaultExpanded: boolean;
}

export const CapabilitiesLockedSection = memo(
  function CapabilitiesLockedSection({
    lockedCapabilities,
    progressText,
    defaultExpanded,
  }: CapabilitiesLockedSectionProps) {
    const { t } = useTranslation();
    return (
      <CollapsibleCard
        title={t("nutritionSystem.capabilities.unlockNextTitle")}
        summary={`${progressText} · ${t("nutritionSystem.capabilities.unlockNextSummary")}`}
        defaultExpanded={defaultExpanded}
      >
        <View className="gap-2">
          {lockedCapabilities.map((item) => {
            const missingText = item.missingDataKeys
              .map((key) => t(key))
              .join(t("nutritionSystem.body.medicalReasonSeparator"));
            return (
              <View
                key={item.id}
                className="gap-1 rounded-xl border border-gray-200 bg-white p-2.5 dark:border-zinc-800 dark:bg-zinc-950"
              >
                <View className="flex-row items-center gap-2">
                  <Ionicons name="lock-open-outline" size={15} color="#6B7280" />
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
    );
  },
);

interface CapabilitiesProgressionNudgeProps {
  nudge: ProgressionNudge;
  onAccept: () => void;
  onDismiss: () => void;
}

export const CapabilitiesProgressionNudge = memo(
  function CapabilitiesProgressionNudge({
    nudge,
    onAccept,
    onDismiss,
  }: CapabilitiesProgressionNudgeProps) {
    const { t } = useTranslation();
    return (
      <View
        testID="progression-nudge-card"
        className="gap-3 rounded-2xl border border-emerald-300 bg-emerald-50/80 p-4 dark:border-emerald-800/70 dark:bg-emerald-950/35"
      >
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1 flex-row items-start gap-2.5">
            <Ionicons name="sparkles-outline" size={19} color="#059669" />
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
            onPress={onDismiss}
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
          <Ionicons name="sync-outline" size={14} color="#047857" />
          <Text className="flex-1 text-[11px] font-medium text-emerald-900 dark:text-emerald-200">
            {t(nudge.prefillNoteKey)}
          </Text>
        </View>

        <View className="flex-row flex-wrap items-center gap-2">
          <Pressable
            accessibilityRole="button"
            testID="progression-nudge-cta"
            onPress={onAccept}
            className="rounded-xl border border-emerald-600 bg-emerald-600 px-3.5 py-2 dark:border-lime-500 dark:bg-lime-500"
          >
            <Text className="text-xs font-bold text-white dark:text-black">
              {t(nudge.ctaKey)}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            testID="progression-nudge-dismiss"
            onPress={onDismiss}
            className="rounded-xl border border-emerald-300 bg-white px-3 py-2 dark:border-emerald-800 dark:bg-zinc-900"
          >
            <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              {t("nutritionSystem.capabilities.nudges.laterCta")}
            </Text>
          </Pressable>
        </View>
      </View>
    );
  },
);
