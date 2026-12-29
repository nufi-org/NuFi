import React from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { TFunction } from "i18next";
import type { HandCalibrationSession } from "@/src/types/handCalibration";
import {
  rebindPausedScaleBias,
  recordScaleCalibrationSample,
  resetOrDisableScaleBias,
  unfreezeScaleBiasAfterReview,
} from "@/src/utils/handCalibration";
import {
  useHandPortionTheme,
  type EligibleHandPortionEstimate,
  type HandPortionSelectionController,
  type ScaleFeedback,
} from "./useHandPortionWidget";

const SCALE_PANEL_LIFECYCLE_STATES = new Set([
  "frozen_drift",
  "paused_fingerprint_mismatch",
]);

const SCALE_RESET_LIFECYCLE_STATES = new Set([
  "collecting",
  "active",
  "disabled",
  "paused_fingerprint_mismatch",
  "frozen_drift",
]);

type ScaleSectionContext = {
  estimate: EligibleHandPortionEstimate;
  activeSession: HandCalibrationSession;
  foodId: string;
  commitSessionUpdate: (nextSession: HandCalibrationSession) => void;
  selection: HandPortionSelectionController;
};

const resolveScalePanelMode = (
  estimate: EligibleHandPortionEstimate,
): "cupped" | "manual" | "frozen" | "fingerprint" | "form" => {
  if (estimate.unit === "cuppedHand") return "cupped";
  if (estimate.manualLocked) return "manual";
  if (estimate.biasLifecycleState === "frozen_drift") return "frozen";
  if (estimate.biasLifecycleState === "paused_fingerprint_mismatch") {
    return "fingerprint";
  }
  return "form";
};

const isScalePanelOpen = ({
  estimate,
  showScalePanel,
}: {
  estimate: EligibleHandPortionEstimate;
  showScalePanel: boolean;
}): boolean => {
  if (showScalePanel) return true;
  return SCALE_PANEL_LIFECYCLE_STATES.has(estimate.biasLifecycleState);
};

const ScaleBiasHeader = ({
  estimate,
  selection,
}: {
  estimate: EligibleHandPortionEstimate;
  selection: HandPortionSelectionController;
}) => {
  const { t, textAlign } = useHandPortionTheme();
  return (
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
        onPress={() => selection.setShowScalePanel((prev) => !prev)}
        className="min-h-[34px] items-center justify-center rounded-lg border border-neutral-300 bg-white px-2.5 dark:border-neutral-700 dark:bg-neutral-800"
      >
        <Text className="text-[11px] font-semibold text-neutral-800 dark:text-neutral-200">
          {t("handPortionWidget.scaleBias.togglePanel")}
        </Text>
      </Pressable>
    </View>
  );
};

const ScaleLockedNotice = ({ messageKey }: { messageKey: string }) => {
  const { t, textAlign } = useHandPortionTheme();
  return (
    <Text
      className="text-[11px] text-neutral-600 dark:text-neutral-400"
      style={{ textAlign }}
    >
      {t(messageKey)}
    </Text>
  );
};

const SCALE_NOTICE_CONFIG = {
  frozen: {
    messageKey: "handPortionWidget.scaleBias.frozenDriftWarning",
    testID: "hand-portion-scale-unfreeze",
    ctaKey: "handPortionWidget.scaleBias.unfreezeReviewCta",
    ctaClassName:
      "min-h-[38px] items-center justify-center rounded-xl bg-amber-600 px-3",
    ctaTextClassName: "text-xs font-semibold text-white",
    resolveSession: ({
      estimate,
      activeSession,
    }: Pick<ScaleSectionContext, "estimate" | "activeSession">) => {
      const res = unfreezeScaleBiasAfterReview(
        activeSession,
        estimate.activeHand,
        new Date().toISOString(),
      );
      return res.unfrozen ? res.session : null;
    },
  },
  fingerprint: {
    messageKey: "handPortionWidget.scaleBias.pausedFingerprintNotice",
    testID: "hand-portion-scale-rebind",
    ctaKey: "handPortionWidget.scaleBias.rebindCta",
    ctaClassName:
      "min-h-[38px] items-center justify-center rounded-xl border border-emerald-600 bg-white px-3 dark:bg-neutral-900",
    ctaTextClassName:
      "text-xs font-semibold text-emerald-700 dark:text-emerald-400",
    resolveSession: ({
      estimate,
      activeSession,
    }: Pick<ScaleSectionContext, "estimate" | "activeSession">) =>
      rebindPausedScaleBias(
        activeSession,
        estimate.activeHand,
        new Date().toISOString(),
      ),
  },
} as const;

const ScaleLifecycleNotice = ({
  mode,
  estimate,
  activeSession,
  commitSessionUpdate,
}: Pick<ScaleSectionContext, "estimate" | "activeSession" | "commitSessionUpdate"> & {
  mode: keyof typeof SCALE_NOTICE_CONFIG;
}) => {
  const { t, textAlign } = useHandPortionTheme();
  const config = SCALE_NOTICE_CONFIG[mode];
  const handleAction = () => {
    const nextSession = config.resolveSession({ estimate, activeSession });
    if (nextSession) commitSessionUpdate(nextSession);
  };
  return (
    <View className="gap-2">
      <Text
        className="text-[11px] font-medium text-amber-800 dark:text-amber-300"
        style={{ textAlign }}
      >
        {t(config.messageKey)}
      </Text>
      <Pressable
        testID={config.testID}
        accessibilityRole="button"
        onPress={handleAction}
        className={config.ctaClassName}
      >
        <Text className={config.ctaTextClassName}>{t(config.ctaKey)}</Text>
      </Pressable>
    </View>
  );
};

const parseScaleSampleInput = ({
  input,
  estimate,
}: {
  input: string;
  estimate: EligibleHandPortionEstimate;
}):
  | { kind: "invalid" }
  | { kind: "valid"; baselineUnitGrams: number; perUnitMeasuredGrams: number } => {
  const parsed = Number.parseFloat(input.replace(",", "."));
  const baselineUnitGrams = estimate.unbiasedPerUnitGrams ?? 0;
  if (!Number.isFinite(parsed)) return { kind: "invalid" };
  if (parsed <= 0) return { kind: "invalid" };
  if (baselineUnitGrams <= 0) return { kind: "invalid" };
  return {
    kind: "valid",
    baselineUnitGrams,
    perUnitMeasuredGrams: parsed / Math.max(estimate.quantity, 0.5),
  };
};

const submitScaleSample = ({
  estimate,
  activeSession,
  foodId,
  commitSessionUpdate,
  selection,
}: ScaleSectionContext): void => {
  const parsed = parseScaleSampleInput({
    input: selection.scaleGramsInput,
    estimate,
  });
  if (parsed.kind === "invalid") {
    selection.setScaleFeedback({ kind: "invalid" });
    return;
  }
  const res = recordScaleCalibrationSample(activeSession, {
    foodId,
    sampleGrams: parsed.perUnitMeasuredGrams,
    estimatedGrams: parsed.baselineUnitGrams,
    unit: estimate.unit,
    definitionVersion: activeSession.definitionVersion,
    prepState: estimate.preparationState,
    handSide: estimate.activeHand,
    nowIso: new Date().toISOString(),
  });
  commitSessionUpdate(res.session);
  selection.setScaleGramsInput("");
  if (res.accepted) {
    selection.setScaleFeedback({
      kind: "accepted",
      val: res.bucket.biasFactor.toFixed(2),
    });
    return;
  }
  selection.setScaleFeedback({ kind: "outlier", code: res.outlierCode });
};

const ScaleSampleForm = ({
  estimate,
  activeSession,
  foodId,
  commitSessionUpdate,
  selection,
}: ScaleSectionContext) => {
  const { t, isDark, textAlign } = useHandPortionTheme();
  return (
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
          value={selection.scaleGramsInput}
          onChangeText={selection.setScaleGramsInput}
          keyboardType="decimal-pad"
          placeholder={t("handPortionWidget.scaleBias.inputPlaceholder")}
          placeholderTextColor={isDark ? "#6B7280" : "#9CA3AF"}
          className="min-h-[40px] flex-1 rounded-xl border border-neutral-300 bg-white px-3 text-xs text-neutral-900 dark:border-neutral-700 dark:bg-neutral-950 dark:text-white"
          style={{ textAlign }}
        />
        <Pressable
          testID="hand-portion-scale-submit"
          accessibilityRole="button"
          onPress={() =>
            submitScaleSample({
              estimate,
              activeSession,
              foodId,
              commitSessionUpdate,
              selection,
            })
          }
          className="min-h-[40px] items-center justify-center rounded-xl bg-emerald-600 px-3"
        >
          <Text className="text-xs font-semibold text-white">
            {t("handPortionWidget.scaleBias.recordSampleCta")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
};

const resolveScaleFeedbackMessage = ({
  feedback,
  t,
}: {
  feedback: ScaleFeedback;
  t: TFunction;
}): string => {
  if (feedback.kind === "accepted") {
    return t("handPortionWidget.scaleBias.sampleAccepted", {
      val: feedback.val ?? "1.00",
    });
  }
  if (feedback.kind === "outlier") {
    return t("handPortionWidget.scaleBias.sampleOutlierRejected", {
      code: feedback.code ?? 0,
    });
  }
  return t("handPortionWidget.scaleBias.invalidWeightHint");
};

const ScaleFeedbackText = ({ feedback }: { feedback: ScaleFeedback | null }) => {
  const { t, textAlign } = useHandPortionTheme();
  if (!feedback) return null;
  const message = resolveScaleFeedbackMessage({ feedback, t });
  const isAccepted = feedback.kind === "accepted";
  return (
    <Text
      className={
        isAccepted
          ? "text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
          : "text-[11px] font-medium text-amber-800 dark:text-amber-300"
      }
      style={{ textAlign }}
    >
      {message}
    </Text>
  );
};

const ScaleBiasBody = (context: ScaleSectionContext) => {
  const mode = resolveScalePanelMode(context.estimate);
  if (mode === "cupped") {
    return <ScaleLockedNotice messageKey="handPortionWidget.scaleBias.cuppedHandLockedNotice" />;
  }
  if (mode === "manual") {
    return <ScaleLockedNotice messageKey="handPortionWidget.scaleBias.manualLockedNotice" />;
  }
  if (mode === "frozen") {
    return <ScaleLifecycleNotice mode="frozen" {...context} />;
  }
  if (mode === "fingerprint") {
    return <ScaleLifecycleNotice mode="fingerprint" {...context} />;
  }
  return <ScaleSampleForm {...context} />;
};

const ScaleActionButton = ({
  testID,
  label,
  onPress,
}: {
  testID: string;
  label: string;
  onPress: () => void;
}) => (
  <Pressable
    testID={testID}
    accessibilityRole="button"
    onPress={onPress}
    className="min-h-[34px] flex-1 items-center justify-center rounded-lg border border-neutral-300 bg-white px-2 dark:border-neutral-700 dark:bg-neutral-900"
  >
    <Text className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-300">
      {label}
    </Text>
  </Pressable>
);

const shouldShowResetActions = (estimate: EligibleHandPortionEstimate): boolean => {
  if (estimate.scaleSampleCount > 0) return true;
  if (estimate.biasApplied) return true;
  return SCALE_RESET_LIFECYCLE_STATES.has(estimate.biasLifecycleState);
};

const applyScaleBiasReset = ({
  mode,
  activeSession,
  estimate,
  commitSessionUpdate,
  selection,
}: Pick<ScaleSectionContext, "activeSession" | "estimate" | "commitSessionUpdate" | "selection"> & {
  mode: "reset" | "disable";
}) => {
  commitSessionUpdate(
    resetOrDisableScaleBias(
      activeSession,
      mode,
      estimate.activeHand,
      new Date().toISOString(),
    ),
  );
  selection.setScaleFeedback(null);
};

const ScaleResetActions = ({
  estimate,
  activeSession,
  commitSessionUpdate,
  selection,
}: Pick<ScaleSectionContext, "estimate" | "activeSession" | "commitSessionUpdate" | "selection">) => {
  const { t } = useHandPortionTheme();
  if (!shouldShowResetActions(estimate)) return null;
  return (
    <View className="flex-row gap-2">
      <ScaleActionButton
        testID="hand-portion-scale-reset"
        label={t("handPortionWidget.scaleBias.resetCta")}
        onPress={() =>
          applyScaleBiasReset({
            mode: "reset",
            activeSession,
            estimate,
            commitSessionUpdate,
            selection,
          })
        }
      />
      {estimate.biasLifecycleState !== "disabled" ? (
        <ScaleActionButton
          testID="hand-portion-scale-disable"
          label={t("handPortionWidget.scaleBias.disableCta")}
          onPress={() =>
            applyScaleBiasReset({
              mode: "disable",
              activeSession,
              estimate,
              commitSessionUpdate,
              selection,
            })
          }
        />
      ) : null}
    </View>
  );
};

const ScaleBiasPanel = (context: ScaleSectionContext) => {
  if (
    !isScalePanelOpen({
      estimate: context.estimate,
      showScalePanel: context.selection.showScalePanel,
    })
  ) {
    return null;
  }
  return (
    <View className="mt-2.5 gap-2 border-t border-neutral-200 pt-2.5 dark:border-neutral-800">
      <ScaleBiasBody {...context} />
      <ScaleFeedbackText feedback={context.selection.scaleFeedback} />
      <ScaleResetActions
        estimate={context.estimate}
        activeSession={context.activeSession}
        commitSessionUpdate={context.commitSessionUpdate}
        selection={context.selection}
      />
    </View>
  );
};

export const HandPortionScaleSection = (context: ScaleSectionContext) => (
  <View className="rounded-xl border border-neutral-200 bg-white/80 p-2.5 dark:border-neutral-800 dark:bg-neutral-900/80">
    <ScaleBiasHeader estimate={context.estimate} selection={context.selection} />
    <ScaleBiasPanel {...context} />
  </View>
);
