import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { router } from "expo-router";
import { registerJumpIntent } from "@/src/utils/navigation/jumpIntent";
import type { TFunction } from "i18next";
import type { FoodPreparationState, HandPortionEstimateResult } from "@/src/utils/handCalibration";
import {
  useHandPortionTheme,
  type EligibleHandPortionEstimate,
  type HandPortionSelectionController,
} from "./useHandPortionWidget";

export const PREPARATION_STATES: readonly FoodPreparationState[] = [
  "raw",
  "cooked",
  "level",
  "heaped",
];

const IDLE_PRESSABLE_CLASS =
  "min-h-[40px] flex-1 items-center justify-center rounded-xl border border-neutral-300 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900";

export const HandPortionExcludedNotice = ({
  estimate,
  testID,
  cardPadding,
}: {
  estimate: Pick<HandPortionEstimateResult, "eligible" | "exclusionReason">;
  testID: string;
  cardPadding: number;
}) => {
  const { t, isDark, isRtl, textAlign } = useHandPortionTheme();
  const reasonKey = estimate.exclusionReason ?? "missing_classification";
  return (
    <View
      testID={testID}
      accessibilityLabel={t("handPortionWidget.title")}
      className="w-full rounded-2xl border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-neutral-900/70"
      style={{ padding: cardPadding, direction: isRtl ? "rtl" : "ltr" }}
    >
      <View className="flex-row items-center gap-2">
        <Ionicons
          name="hand-left-outline"
          size={18}
          color={isDark ? "#9CA3AF" : "#6B7280"}
        />
        <Text
          className="flex-1 text-sm font-semibold text-neutral-800 dark:text-neutral-200"
          style={{ textAlign }}
        >
          {t("handPortionWidget.excludedTitle")}
        </Text>
      </View>
      <Text
        className="mt-1.5 text-xs text-neutral-600 dark:text-neutral-400"
        style={{ textAlign }}
      >
        {t(`handPortionWidget.exclusions.${reasonKey}`)}
      </Text>
      <Text
        className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
        style={{ textAlign }}
      >
        {t("handPortionWidget.useStandardGramsHint")}
      </Text>
    </View>
  );
};

export const HandPortionHeader = ({
  estimate,
  onSwitchToGrams,
}: {
  estimate: EligibleHandPortionEstimate;
  onSwitchToGrams: () => void;
}) => {
  const { t, isDark, textAlign } = useHandPortionTheme();
  const tierLabel = t(`handPortionWidget.tiers.${estimate.disclaimerTier}`);
  return (
    <View className="flex-row flex-wrap items-center justify-between gap-2">
      <View className="flex-1 flex-row items-center gap-2">
        <Ionicons
          name="hand-left-outline"
          size={20}
          color={isDark ? "#34D399" : "#059669"}
        />
        <View className="flex-1">
          <Text
            className="text-sm font-bold text-neutral-900 dark:text-neutral-100"
            style={{ textAlign }}
          >
            {t("handPortionWidget.title")}
          </Text>
          <Text
            className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300"
            style={{ textAlign }}
          >
            {t("handPortionWidget.estimateBadge", { tier: tierLabel })}
          </Text>
        </View>
      </View>
      <Pressable
        testID="hand-portion-switch-grams"
        accessibilityRole="button"
        onPress={onSwitchToGrams}
        className="min-h-[40px] items-center justify-center rounded-xl border border-neutral-300 bg-white px-3 dark:border-neutral-700 dark:bg-neutral-900"
      >
        <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
          {t("handPortionWidget.switchToGrams")}
        </Text>
      </Pressable>
    </View>
  );
};

export const HandPortionRecheckBanner = ({
  estimate,
  currentReturnTo,
}: {
  estimate: EligibleHandPortionEstimate;
  currentReturnTo: string | null | undefined;
}) => {
  const { t, isDark, textAlign } = useHandPortionTheme();
  if (estimate.recheckStatus === "ok") return null;
  const params =
    currentReturnTo && !currentReturnTo.includes("/handCalibration")
      ? { returnTo: currentReturnTo }
      : undefined;
  return (
    <Pressable
      testID="hand-portion-recheck-banner"
      accessibilityRole="button"
      onPress={() => {
        if (params) {
          registerJumpIntent(
            currentReturnTo as string,
            "/(auth)/(tabs)/(profile)/handCalibration",
          );
        }
        router.push({
          pathname: "/(auth)/(tabs)/(profile)/handCalibration",
          params,
        } as any);
      }}
      className="flex-row items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 dark:border-amber-800/60 dark:bg-amber-950/40"
    >
      <Ionicons
        name="alert-circle-outline"
        size={16}
        color={isDark ? "#FBBF24" : "#B45309"}
      />
      <Text
        className="flex-1 text-xs font-medium text-amber-900 dark:text-amber-200"
        style={{ textAlign }}
      >
        {t(
          estimate.recheckStatus === "needs_recheck"
            ? "handPortionWidget.recheckRequiredBanner"
            : "handPortionWidget.staleCalibrationBanner",
        )}
      </Text>
    </Pressable>
  );
};

const HandSideButton = ({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) => (
  <Pressable
    accessibilityRole="button"
    onPress={onPress}
    className={
      active
        ? "min-h-[40px] flex-1 items-center justify-center rounded-xl border border-emerald-600 bg-emerald-600 px-2"
        : IDLE_PRESSABLE_CLASS
    }
  >
    <Text
      className={
        active
          ? "text-xs font-semibold text-white"
          : "text-xs font-semibold text-neutral-700 dark:text-neutral-300"
      }
    >
      {label}
    </Text>
  </Pressable>
);

export const HandPortionHandToggle = ({
  estimate,
  selection,
}: {
  estimate: EligibleHandPortionEstimate;
  selection: HandPortionSelectionController;
}) => {
  const { t } = useTranslation();
  if (!estimate.secondaryAvailable) return null;
  const selectDominant = () => {
    selection.setHandSide("dominant");
    selection.setSecondaryConfirmed(false);
    selection.setPendingSecondaryConfirm(false);
  };
  const handleSecondaryPress = () => {
    if (selection.secondaryConfirmed) {
      selection.setHandSide("secondary");
      return;
    }
    selection.setPendingSecondaryConfirm(true);
  };
  const confirmSecondary = () => {
    selection.setSecondaryConfirmed(true);
    selection.setHandSide("secondary");
    selection.setPendingSecondaryConfirm(false);
  };
  return (
    <View className="gap-2">
      <View className="flex-row gap-2">
        <HandSideButton
          label={t("handPortionWidget.dominantHand")}
          active={estimate.activeHand === "dominant"}
          onPress={selectDominant}
        />
        <HandSideButton
          label={t("handPortionWidget.secondaryHand")}
          active={estimate.activeHand === "secondary"}
          onPress={handleSecondaryPress}
        />
      </View>
      {selection.pendingSecondaryConfirm ? (
        <Pressable
          accessibilityRole="button"
          onPress={confirmSecondary}
          className="min-h-[40px] items-center justify-center rounded-xl bg-amber-600 px-3"
        >
          <Text className="text-xs font-semibold text-white">
            {t("handPortionWidget.confirmSecondaryHand")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};

export const HandPortionPrepSelector = ({
  prepState,
  onSelect,
}: {
  prepState: FoodPreparationState;
  onSelect: (state: FoodPreparationState) => void;
}) => {
  const { t, textAlign } = useHandPortionTheme();
  return (
    <View className="gap-1.5">
      <Text
        className="text-[11px] font-semibold text-neutral-600 dark:text-neutral-400"
        style={{ textAlign }}
      >
        {t("handPortionWidget.prepStateLabel")}
      </Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 6 }}
      >
        {PREPARATION_STATES.map((state) => {
          const active = prepState === state;
          return (
            <Pressable
              key={state}
              testID={`hand-portion-prep-${state}`}
              accessibilityRole="button"
              onPress={() => onSelect(state)}
              className={
                active
                  ? "min-h-[38px] items-center justify-center rounded-xl border border-emerald-600 bg-emerald-600 px-3"
                  : "min-h-[38px] items-center justify-center rounded-xl border border-neutral-300 bg-white px-3 dark:border-neutral-700 dark:bg-neutral-900"
              }
            >
              <Text
                className={
                  active
                    ? "text-xs font-semibold text-white"
                    : "text-xs font-semibold text-neutral-700 dark:text-neutral-300"
                }
              >
                {t(`handPortionWidget.prepStates.${state}`)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
};

export const HandPortionGramsReadout = ({
  estimate,
  isCompact,
}: {
  estimate: EligibleHandPortionEstimate;
  isCompact: boolean;
}) => {
  const { t, textAlign } = useHandPortionTheme();
  const unitLabel = t(`handPortionWidget.units.${estimate.unit}`);
  const displayGrams =
    estimate.rangeGrams !== null
      ? t("handPortionWidget.rangeValue", {
          min: estimate.rangeGrams.min,
          max: estimate.rangeGrams.max,
        })
      : t("handPortionWidget.gramsValue", {
          grams: estimate.estimatedGrams ?? 0,
        });
  const uncertaintyPct = Math.round(estimate.uncertaintyBudget.totalRatio * 100);
  const pathLabel = estimate.conversionPath
    ? t(`handPortionWidget.paths.${estimate.conversionPath}`)
    : "";
  return (
    <View className="flex-1">
      <Text
        className="text-xs font-semibold text-neutral-600 dark:text-neutral-400"
        style={{ textAlign }}
      >
        {unitLabel}
      </Text>
      <Text
        testID="hand-portion-grams-readout"
        className={`${isCompact ? "text-base" : "text-lg"} font-extrabold text-neutral-900 dark:text-white`}
        style={{ textAlign, fontVariant: ["tabular-nums"] }}
      >
        {displayGrams}
      </Text>
      <Text
        className="text-[11px] text-neutral-500 dark:text-neutral-400"
        style={{ textAlign, fontVariant: ["tabular-nums"] }}
      >
        {t("handPortionWidget.uncertaintyMeta", {
          pct: uncertaintyPct,
          path: pathLabel,
        })}
      </Text>
    </View>
  );
};

const HandPortionQuantityStepper = ({
  quantity,
  onDecrease,
  onIncrease,
}: {
  quantity: number;
  onDecrease: () => void;
  onIncrease: () => void;
}) => {
  const { t, isDark } = useHandPortionTheme();
  return (
    <View className="flex-row items-center gap-2">
      <Pressable
        testID="hand-portion-qty-decrease"
        accessibilityRole="button"
        accessibilityLabel={t("handPortionWidget.decreaseQty")}
        onPress={onDecrease}
        className="h-11 w-11 items-center justify-center rounded-xl bg-neutral-100 dark:bg-neutral-800"
      >
        <Ionicons name="remove" size={18} color={isDark ? "#F9FAFB" : "#111827"} />
      </Pressable>
      <Text
        testID="hand-portion-qty-value"
        className="min-w-[32px] text-center text-base font-bold text-neutral-900 dark:text-white"
        style={{ fontVariant: ["tabular-nums"] }}
      >
        {quantity}
      </Text>
      <Pressable
        testID="hand-portion-qty-increase"
        accessibilityRole="button"
        accessibilityLabel={t("handPortionWidget.increaseQty")}
        onPress={onIncrease}
        className="h-11 w-11 items-center justify-center rounded-xl bg-emerald-600"
      >
        <Ionicons name="add" size={18} color="#FFFFFF" />
      </Pressable>
    </View>
  );
};

export const HandPortionQuantityRow = ({
  estimate,
  selection,
  isCompact,
}: {
  estimate: EligibleHandPortionEstimate;
  selection: HandPortionSelectionController;
  isCompact: boolean;
}) => {
  const decrease = () =>
    selection.setQuantity((prev) =>
      Math.max(0.5, Math.round((prev - 0.5) * 10) / 10),
    );
  const increase = () =>
    selection.setQuantity((prev) =>
      Math.min(10, Math.round((prev + 0.5) * 10) / 10),
    );
  return (
    <View className="flex-row items-center justify-between gap-2 rounded-xl bg-white p-3 dark:bg-neutral-900">
      <HandPortionGramsReadout estimate={estimate} isCompact={isCompact} />
      <HandPortionQuantityStepper
        quantity={selection.quantity}
        onDecrease={decrease}
        onIncrease={increase}
      />
    </View>
  );
};

const resolveRatioMeta = ({
  estimate,
  t,
}: {
  estimate: EligibleHandPortionEstimate;
  t: TFunction;
}): string => {
  if (estimate.cupRatio !== null) {
    return t("handPortionWidget.cupRatioMeta", {
      ratio: estimate.cupRatio.toFixed(2),
    });
  }
  if (estimate.areaRatio !== null) {
    return t("handPortionWidget.areaRatioMeta", {
      ratio: estimate.areaRatio.toFixed(2),
    });
  }
  return "";
};

const HandPortionRatioBiasMeta = ({
  estimate,
}: {
  estimate: EligibleHandPortionEstimate;
}) => {
  const { t, textAlign } = useHandPortionTheme();
  if (estimate.manualLocked) {
    return (
      <>
        <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
          {t("handCalibration.common.separator")}
        </Text>
        <Text className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300">
          {t("handPortionWidget.manualLockActive")}
        </Text>
      </>
    );
  }
  if (!estimate.biasApplied) return null;
  return (
    <>
      <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
        {t("handCalibration.common.separator")}
      </Text>
      <Text
        className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300"
        style={{ textAlign, fontVariant: ["tabular-nums"] }}
      >
        {t("handPortionWidget.biasAppliedMeta", {
          val: estimate.effectiveBiasFactor.toFixed(2),
        })}
      </Text>
    </>
  );
};

export const HandPortionRatioInfo = ({
  estimate,
}: {
  estimate: EligibleHandPortionEstimate;
}) => {
  const { t, textAlign } = useHandPortionTheme();
  const ratioMeta = resolveRatioMeta({ estimate, t });
  return (
    <View className="gap-1">
      {ratioMeta ? (
        <View className="flex-row flex-wrap items-center gap-1">
          <Text
            className="text-[11px] text-neutral-600 dark:text-neutral-400"
            style={{ textAlign, fontVariant: ["tabular-nums"] }}
          >
            {ratioMeta}
          </Text>
          <HandPortionRatioBiasMeta estimate={estimate} />
        </View>
      ) : null}
      <Text
        className="text-[11px] font-medium text-amber-800 dark:text-amber-300"
        style={{ textAlign }}
      >
        {t("handPortionWidget.densityWarning")}
      </Text>
    </View>
  );
};

export const HandPortionApplyButton = ({
  estimate,
  isApplied,
  onApplyEstimateGrams,
}: {
  estimate: EligibleHandPortionEstimate;
  isApplied: boolean;
  onApplyEstimateGrams: (grams: number) => void;
}) => {
  const { t } = useTranslation();
  const handleApply = () => {
    const grams = estimate.estimatedGrams ?? 0;
    if (grams > 0) onApplyEstimateGrams(grams);
  };
  return (
    <Pressable
      testID="hand-portion-apply"
      accessibilityRole="button"
      onPress={handleApply}
      className={
        isApplied
          ? "min-h-[44px] w-full items-center justify-center rounded-xl border border-emerald-600 bg-white px-4 dark:bg-neutral-900"
          : "min-h-[44px] w-full items-center justify-center rounded-xl bg-emerald-600 px-4"
      }
    >
      <Text
        className={
          isApplied
            ? "text-sm font-semibold text-emerald-700 dark:text-emerald-400"
            : "text-sm font-semibold text-white"
        }
      >
        {t(
          isApplied
            ? "handPortionWidget.updateEstimateCta"
            : "handPortionWidget.applyEstimateCta",
        )}
      </Text>
    </Pressable>
  );
};
