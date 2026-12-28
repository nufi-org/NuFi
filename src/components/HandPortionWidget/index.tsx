import React, { useMemo, useState } from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import {
  router,
  useGlobalSearchParams,
  useSegments,
} from "expo-router";
import { buildRouteHref } from "@/src/utils/navigation/routeOrigin";
import Storage from "@/src/storage";
import type {
  CatalogHandEligibilityInput,
  HandCalibrationSession,
  HandSelectionSide,
} from "@/src/types/handCalibration";
import {
  SHADOW_MODE_PROMOTION_CONFIG,
  buildPlatformStorageCandidates,
  evaluateHandPortionEstimate,
  loadHandCalibrationSession,
  rebindPausedScaleBias,
  recordScaleCalibrationSample,
  resetOrDisableScaleBias,
  resolveStorageFallback,
  saveHandCalibrationSession,
  unfreezeScaleBiasAfterReview,
  type FoodMeasurementRef,
  type FoodPreparationState,
} from "@/src/utils/handCalibration";

const PREPARATION_STATES: readonly FoodPreparationState[] = [
  "raw",
  "cooked",
  "level",
  "heaped",
];

const resolveHandCalibrationDriver = () =>
  resolveStorageFallback(
    buildPlatformStorageCandidates({
      isWeb: Platform.OS === "web",
      storageKey: "HAND_CALIBRATION_STATE",
      mmkvDriver: {
        getItem: () => Storage.getItem("HAND_CALIBRATION_STATE"),
        setItem: (value: string) =>
          Storage.setItem("HAND_CALIBRATION_STATE", value),
        removeItem: () => Storage.removeItem("HAND_CALIBRATION_STATE"),
      },
    }),
  ).driver;

const loadCurrentHandSessionSnapshot = () =>
  loadHandCalibrationSession(resolveHandCalibrationDriver(), {
    nowIso: new Date().toISOString(),
    fallbackProfileLabel: "Default Profile",
  });

export interface HandPortionWidgetProps {
  food: CatalogHandEligibilityInput;
  measurements?: readonly FoodMeasurementRef[];
  /** Optional injected session (useful for live previews and deterministic tests). */
  session?: HandCalibrationSession;
  /** Optional callback notified whenever Shadow Mode scale calibration updates session. */
  onSessionChange?: (nextSession: HandCalibrationSession) => void;
  /** True when the user currently applies a hand estimate instead of standard grams. */
  activeEstimateGrams: number | null;
  onApplyEstimateGrams: (grams: number) => void;
  onSwitchToGrams: () => void;
  /** Optional layout density hint when placed via the customization registry. */
  size?: "compact" | "half" | "full";
  testID?: string;
}

/**
 * Decoupled Hand Measurement Portion Widget (Batch 5 — Shadow Mode only).
 *
 * - Normal Mode: interactive estimator with instant toggle to standard grams.
 * - Control/Customization Mode: registered in `builtInRegistry.ts` as
 *   `nutrition.hand_portion_widget` so users can move, resize, hide, replace,
 *   or remove it without affecting standard meal logging.
 * - Zero hardcoded strings (strict i18n + RTL/LTR + adaptive screen sizing).
 */
export const HandPortionWidget: React.FC<HandPortionWidgetProps> = ({
  food,
  measurements,
  session: sessionProp,
  onSessionChange,
  activeEstimateGrams,
  onApplyEstimateGrams,
  onSwitchToGrams,
  size = "full",
  testID = "hand-portion-widget",
}) => {
  const { t, i18n } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const isRtl = i18n.dir() === "rtl";
  const segments = useSegments();
  const globalSearchParams = useGlobalSearchParams();
  const currentReturnTo = useMemo(
    () => buildRouteHref(segments, globalSearchParams),
    [segments, globalSearchParams],
  );
  const { width: screenWidth } = useWindowDimensions();
  const isCompact = size === "compact" || screenWidth < 360;

  const [uncontrolledSession, setUncontrolledSession] =
    useState<HandCalibrationSession>(
      () => sessionProp ?? loadCurrentHandSessionSnapshot().session,
    );
  const activeSession = sessionProp ?? uncontrolledSession;

  const [quantity, setQuantity] = useState(1);
  const [prepState, setPrepState] = useState<FoodPreparationState>("cooked");
  const [handSide, setHandSide] = useState<HandSelectionSide>("dominant");
  const [secondaryConfirmed, setSecondaryConfirmed] = useState(false);
  const [pendingSecondaryConfirm, setPendingSecondaryConfirm] = useState(false);
  const [showScalePanel, setShowScalePanel] = useState(false);
  const [scaleGramsInput, setScaleGramsInput] = useState("");
  const [scaleFeedback, setScaleFeedback] = useState<{
    kind: "accepted" | "outlier" | "invalid";
    val?: string;
    code?: number;
  } | null>(null);
  const [lastFeedbackContext, setLastFeedbackContext] = useState(
    `${food.id}:${handSide}`,
  );
  const feedbackContext = `${food.id}:${handSide}`;
  if (lastFeedbackContext !== feedbackContext) {
    setLastFeedbackContext(feedbackContext);
    if (scaleFeedback !== null) {
      setScaleFeedback(null);
    }
  }

  const commitSessionUpdate = (nextSession: HandCalibrationSession) => {
    if (!sessionProp) {
      setUncontrolledSession(nextSession);
      const { history } = loadCurrentHandSessionSnapshot();
      saveHandCalibrationSession(resolveHandCalibrationDriver(), nextSession, history, {
        nowIso: nextSession.updatedAt,
      });
    }
    onSessionChange?.(nextSession);
  };

  const estimate = useMemo(
    () =>
      evaluateHandPortionEstimate({
        food,
        measurements,
        session: activeSession,
        quantity,
        preparationState: prepState,
        handSelection: handSide,
        secondaryHandConfirmed: secondaryConfirmed,
        explicitlyPromoted:
          SHADOW_MODE_PROMOTION_CONFIG.caliperGateVerified &&
          !SHADOW_MODE_PROMOTION_CONFIG.autoPromotionBlocked,
        nowIso: new Date().toISOString(),
      }),
    [food, measurements, activeSession, quantity, prepState, handSide, secondaryConfirmed],
  );

  const isApplied = activeEstimateGrams !== null;
  const uncertaintyPct = Math.round(estimate.uncertaintyBudget.totalRatio * 100);
  const textAlign = isRtl ? "right" : "left";

  // Adaptive horizontal spacing scaled smoothly from viewport width with safe bounds
  const cardPadding = Math.round(Math.min(18, Math.max(12, screenWidth * 0.036)));

  if (!estimate.eligible || !estimate.unit) {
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
  }

  const unitLabel = t(`handPortionWidget.units.${estimate.unit}`);
  const tierLabel = t(`handPortionWidget.tiers.${estimate.disclaimerTier}`);
  const pathLabel = estimate.conversionPath
    ? t(`handPortionWidget.paths.${estimate.conversionPath}`)
    : "";

  const displayGrams =
    estimate.rangeGrams !== null
      ? t("handPortionWidget.rangeValue", {
          min: estimate.rangeGrams.min,
          max: estimate.rangeGrams.max,
        })
      : t("handPortionWidget.gramsValue", {
          grams: estimate.estimatedGrams ?? 0,
        });

  const ratioMeta =
    estimate.cupRatio !== null
      ? t("handPortionWidget.cupRatioMeta", { ratio: estimate.cupRatio.toFixed(2) })
      : estimate.areaRatio !== null
        ? t("handPortionWidget.areaRatioMeta", { ratio: estimate.areaRatio.toFixed(2) })
        : "";

  return (
    <View
      testID={testID}
      className="w-full gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 dark:border-emerald-900/60 dark:bg-emerald-950/25"
      style={{ padding: cardPadding, direction: isRtl ? "rtl" : "ltr" }}
    >
      {/* Header + Estimate badge + Instant switch back to grams */}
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

      {/* Soft expiry / recheck warning banner */}
      {estimate.recheckStatus !== "ok" ? (
        <Pressable
          testID="hand-portion-recheck-banner"
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: "/(auth)/(tabs)/(profile)/handCalibration",
              params:
                currentReturnTo &&
                !currentReturnTo.includes("/handCalibration")
                  ? { returnTo: currentReturnTo }
                  : undefined,
            } as any)
          }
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
      ) : null}

      {/* Dominant vs secondary hand toggle (confirmation required before secondary) */}
      {estimate.secondaryAvailable ? (
        <View className="gap-2">
          <View className="flex-row gap-2">
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setHandSide("dominant");
                setSecondaryConfirmed(false);
                setPendingSecondaryConfirm(false);
              }}
              className={`min-h-[40px] flex-1 items-center justify-center rounded-xl border px-2 ${
                estimate.activeHand === "dominant"
                  ? "border-emerald-600 bg-emerald-600"
                  : "border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900"
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  estimate.activeHand === "dominant"
                    ? "text-white"
                    : "text-neutral-700 dark:text-neutral-300"
                }`}
              >
                {t("handPortionWidget.dominantHand")}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (secondaryConfirmed) {
                  setHandSide("secondary");
                } else {
                  setPendingSecondaryConfirm(true);
                }
              }}
              className={`min-h-[40px] flex-1 items-center justify-center rounded-xl border px-2 ${
                estimate.activeHand === "secondary"
                  ? "border-emerald-600 bg-emerald-600"
                  : "border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900"
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  estimate.activeHand === "secondary"
                    ? "text-white"
                    : "text-neutral-700 dark:text-neutral-300"
                }`}
              >
                {t("handPortionWidget.secondaryHand")}
              </Text>
            </Pressable>
          </View>
          {pendingSecondaryConfirm ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSecondaryConfirmed(true);
                setHandSide("secondary");
                setPendingSecondaryConfirm(false);
              }}
              className="min-h-[40px] items-center justify-center rounded-xl bg-amber-600 px-3"
            >
              <Text className="text-xs font-semibold text-white">
                {t("handPortionWidget.confirmSecondaryHand")}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Separated preparation / state chips (raw / cooked / level / heaped) */}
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
                onPress={() => setPrepState(state)}
                className={`min-h-[38px] items-center justify-center rounded-xl border px-3 ${
                  active
                    ? "border-emerald-600 bg-emerald-600"
                    : "border-neutral-300 bg-white dark:border-neutral-700 dark:bg-neutral-900"
                }`}
              >
                <Text
                  className={`text-xs font-semibold ${
                    active ? "text-white" : "text-neutral-700 dark:text-neutral-300"
                  }`}
                >
                  {t(`handPortionWidget.prepStates.${state}`)}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Quantity stepper + dynamic calculated grams */}
      <View className="flex-row items-center justify-between gap-2 rounded-xl bg-white p-3 dark:bg-neutral-900">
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

        <View className="flex-row items-center gap-2">
          <Pressable
            testID="hand-portion-qty-decrease"
            accessibilityRole="button"
            accessibilityLabel={t("handPortionWidget.decreaseQty")}
            onPress={() =>
              setQuantity((prev) => Math.max(0.5, Math.round((prev - 0.5) * 10) / 10))
            }
            className="h-11 w-11 items-center justify-center rounded-xl bg-neutral-100 dark:bg-neutral-800"
          >
            <Ionicons
              name="remove"
              size={18}
              color={isDark ? "#F9FAFB" : "#111827"}
            />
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
            onPress={() =>
              setQuantity((prev) => Math.min(10, Math.round((prev + 0.5) * 10) / 10))
            }
            className="h-11 w-11 items-center justify-center rounded-xl bg-emerald-600"
          >
            <Ionicons name="add" size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {/* Ratio, manual lock / bias transparency, and explicit density warning */}
      <View className="gap-1">
        {ratioMeta ? (
          <View className="flex-row flex-wrap items-center gap-1">
            <Text
              className="text-[11px] text-neutral-600 dark:text-neutral-400"
              style={{ textAlign, fontVariant: ["tabular-nums"] }}
            >
              {ratioMeta}
            </Text>
            {estimate.manualLocked ? (
              <>
                <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  {t("handCalibration.common.separator")}
                </Text>
                <Text className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300">
                  {t("handPortionWidget.manualLockActive")}
                </Text>
              </>
            ) : estimate.biasApplied ? (
              <>
                <Text className="text-[11px] text-neutral-500 dark:text-neutral-400">
                  {t("handCalibration.common.separator")}
                </Text>
                <Text
                  className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {t("handPortionWidget.biasAppliedMeta", {
                    val: estimate.effectiveBiasFactor.toFixed(2),
                  })}
                </Text>
              </>
            ) : null}
          </View>
        ) : null}
        <Text
          className="text-[11px] font-medium text-amber-800 dark:text-amber-300"
          style={{ textAlign }}
        >
          {t("handPortionWidget.densityWarning")}
        </Text>
      </View>

      {/* Batch 6 Shadow Mode: Optional scale-guided biasFactor calibration strip */}
      <View className="rounded-xl border border-neutral-200 bg-white/80 p-2.5 dark:border-neutral-800 dark:bg-neutral-900/80">
        <View className="flex-row flex-wrap items-center justify-between gap-2">
          <View className="flex-1">
            <Text
              className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-300"
              style={{ textAlign }}
            >
              {t(`handPortionWidget.scaleBias.states.${estimate.biasLifecycleState}`, {
                count: estimate.acceptedScaleSampleCount,
                min: estimate.minScaleSamplesRequired,
                val: estimate.effectiveBiasFactor.toFixed(2),
              })}
            </Text>
            {estimate.scaleSampleCount > 0 ? (
              <Text
                className="text-[10px] text-neutral-500 dark:text-neutral-400"
                style={{ textAlign, fontVariant: ["tabular-nums"] }}
              >
                {t("handPortionWidget.scaleBias.sampleProgress", {
                  count: estimate.acceptedScaleSampleCount,
                  min: estimate.minScaleSamplesRequired,
                })}
              </Text>
            ) : null}
          </View>
          <Pressable
            testID="hand-portion-scale-toggle"
            accessibilityRole="button"
            onPress={() => setShowScalePanel((prev) => !prev)}
            className="min-h-[34px] items-center justify-center rounded-lg border border-neutral-300 bg-white px-2.5 dark:border-neutral-700 dark:bg-neutral-800"
          >
            <Text className="text-[11px] font-semibold text-neutral-800 dark:text-neutral-200">
              {t("handPortionWidget.scaleBias.togglePanel")}
            </Text>
          </Pressable>
        </View>

        {showScalePanel ||
        estimate.biasLifecycleState === "frozen_drift" ||
        estimate.biasLifecycleState === "paused_fingerprint_mismatch" ? (
          <View className="mt-2.5 gap-2 border-t border-neutral-200 pt-2.5 dark:border-neutral-800">
            {estimate.unit === "cuppedHand" ? (
              <Text
                className="text-[11px] text-neutral-600 dark:text-neutral-400"
                style={{ textAlign }}
              >
                {t("handPortionWidget.scaleBias.cuppedHandLockedNotice")}
              </Text>
            ) : estimate.manualLocked ? (
              <Text
                className="text-[11px] text-neutral-600 dark:text-neutral-400"
                style={{ textAlign }}
              >
                {t("handPortionWidget.scaleBias.manualLockedNotice")}
              </Text>
            ) : estimate.biasLifecycleState === "frozen_drift" ? (
              <View className="gap-2">
                <Text
                  className="text-[11px] font-medium text-amber-800 dark:text-amber-300"
                  style={{ textAlign }}
                >
                  {t("handPortionWidget.scaleBias.frozenDriftWarning")}
                </Text>
                <Pressable
                  testID="hand-portion-scale-unfreeze"
                  accessibilityRole="button"
                  onPress={() => {
                    const res = unfreezeScaleBiasAfterReview(
                      activeSession,
                      estimate.activeHand,
                      new Date().toISOString(),
                    );
                    if (res.unfrozen) {
                      commitSessionUpdate(res.session);
                    }
                  }}
                  className="min-h-[38px] items-center justify-center rounded-xl bg-amber-600 px-3"
                >
                  <Text className="text-xs font-semibold text-white">
                    {t("handPortionWidget.scaleBias.unfreezeReviewCta")}
                  </Text>
                </Pressable>
              </View>
            ) : estimate.biasLifecycleState === "paused_fingerprint_mismatch" ? (
              <View className="gap-2">
                <Text
                  className="text-[11px] font-medium text-amber-800 dark:text-amber-300"
                  style={{ textAlign }}
                >
                  {t("handPortionWidget.scaleBias.pausedFingerprintNotice")}
                </Text>
                <Pressable
                  testID="hand-portion-scale-rebind"
                  accessibilityRole="button"
                  onPress={() => {
                    const next = rebindPausedScaleBias(
                      activeSession,
                      estimate.activeHand,
                      new Date().toISOString(),
                    );
                    commitSessionUpdate(next);
                  }}
                  className="min-h-[38px] items-center justify-center rounded-xl border border-emerald-600 bg-white px-3 dark:bg-neutral-900"
                >
                  <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    {t("handPortionWidget.scaleBias.rebindCta")}
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View className="gap-2">
                <Text
                  className="text-[11px] font-medium text-neutral-700 dark:text-neutral-300"
                  style={{ textAlign }}
                >
                  {t("handPortionWidget.scaleBias.inputLabel")}
                </Text>
                <View className="flex-row items-center gap-2">
                  <TextInput
                    testID="hand-portion-scale-input"
                    value={scaleGramsInput}
                    onChangeText={setScaleGramsInput}
                    keyboardType="decimal-pad"
                    placeholder={t("handPortionWidget.scaleBias.inputPlaceholder")}
                    placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
                    className="min-h-[40px] flex-1 rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
                    style={{ textAlign }}
                  />
                  <Pressable
                    testID="hand-portion-scale-submit"
                    accessibilityRole="button"
                    onPress={() => {
                      const parsed = Number.parseFloat(scaleGramsInput.replace(",", "."));
                      const baselineUnitGrams = estimate.unbiasedPerUnitGrams ?? 0;
                      if (!Number.isFinite(parsed) || parsed <= 0 || baselineUnitGrams <= 0) {
                        setScaleFeedback({ kind: "invalid" });
                        return;
                      }
                      const perUnitMeasuredGrams = parsed / Math.max(estimate.quantity, 0.5);
                      const res = recordScaleCalibrationSample(activeSession, {
                        foodId: food.id,
                        sampleGrams: perUnitMeasuredGrams,
                        estimatedGrams: baselineUnitGrams,
                        unit: estimate.unit ?? "palm",
                        definitionVersion: activeSession.definitionVersion,
                        prepState: estimate.preparationState,
                        handSide: estimate.activeHand,
                        nowIso: new Date().toISOString(),
                      });
                      commitSessionUpdate(res.session);
                      setScaleGramsInput("");
                      if (res.accepted) {
                        setScaleFeedback({
                          kind: "accepted",
                          val: res.bucket.biasFactor.toFixed(2),
                        });
                      } else {
                        setScaleFeedback({
                          kind: "outlier",
                          code: res.outlierCode,
                        });
                      }
                    }}
                    className="min-h-[40px] items-center justify-center rounded-xl bg-emerald-600 px-3"
                  >
                    <Text className="text-xs font-semibold text-white">
                      {t("handPortionWidget.scaleBias.recordSampleCta")}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

            {scaleFeedback ? (
              <Text
                className={`text-[11px] font-medium ${
                  scaleFeedback.kind === "accepted"
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-amber-800 dark:text-amber-300"
                }`}
                style={{ textAlign }}
              >
                {scaleFeedback.kind === "accepted"
                  ? t("handPortionWidget.scaleBias.sampleAccepted", {
                      val: scaleFeedback.val ?? "1.00",
                    })
                  : scaleFeedback.kind === "outlier"
                    ? t("handPortionWidget.scaleBias.sampleOutlierRejected", {
                        code: scaleFeedback.code ?? 0,
                      })
                    : t("handPortionWidget.scaleBias.invalidWeightHint")}
              </Text>
            ) : null}

            {estimate.scaleSampleCount > 0 ||
            estimate.biasApplied ||
            estimate.biasLifecycleState === "collecting" ||
            estimate.biasLifecycleState === "active" ||
            estimate.biasLifecycleState === "disabled" ||
            estimate.biasLifecycleState === "paused_fingerprint_mismatch" ||
            estimate.biasLifecycleState === "frozen_drift" ? (
              <View className="flex-row gap-2">
                <Pressable
                  testID="hand-portion-scale-reset"
                  accessibilityRole="button"
                  onPress={() => {
                    commitSessionUpdate(
                      resetOrDisableScaleBias(
                        activeSession,
                        "reset",
                        estimate.activeHand,
                        new Date().toISOString(),
                      ),
                    );
                    setScaleFeedback(null);
                  }}
                  className="min-h-[34px] flex-1 items-center justify-center rounded-lg border border-neutral-300 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                >
                  <Text className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                    {t("handPortionWidget.scaleBias.resetCta")}
                  </Text>
                </Pressable>
                {estimate.biasLifecycleState !== "disabled" ? (
                  <Pressable
                    testID="hand-portion-scale-disable"
                    accessibilityRole="button"
                    onPress={() => {
                      commitSessionUpdate(
                        resetOrDisableScaleBias(
                          activeSession,
                          "disable",
                          estimate.activeHand,
                          new Date().toISOString(),
                        ),
                      );
                      setScaleFeedback(null);
                    }}
                    className="min-h-[34px] flex-1 items-center justify-center rounded-lg border border-neutral-300 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
                  >
                    <Text className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
                      {t("handPortionWidget.scaleBias.disableCta")}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}
      </View>

      {/* Explicit opt-in apply button (Shadow Mode never auto-promotes) */}
      <Pressable
        testID="hand-portion-apply"
        accessibilityRole="button"
        onPress={() => {
          const grams = estimate.estimatedGrams ?? 0;
          if (grams > 0) onApplyEstimateGrams(grams);
        }}
        className={`min-h-[44px] w-full items-center justify-center rounded-xl px-4 ${
          isApplied
            ? "border border-emerald-600 bg-white dark:bg-neutral-900"
            : "bg-emerald-600"
        }`}
      >
        <Text
          className={`text-sm font-semibold ${
            isApplied ? "text-emerald-700 dark:text-emerald-400" : "text-white"
          }`}
        >
          {t(
            isApplied
              ? "handPortionWidget.updateEstimateCta"
              : "handPortionWidget.applyEstimateCta",
          )}
        </Text>
      </Pressable>
    </View>
  );
};

export default HandPortionWidget;
