import { router, type Href } from "expo-router";
import {
  popVisitedRoute,
  resolveBackPlan,
} from "@/src/utils/navigation/routeOrigin";
import type {
  CalibrationMethod,
  DominantHand,
  HandCalibrationSession,
  HandMetricKey,
  HandMetrics,
} from "@/src/types/handCalibration";
import {
  applyScreenCalibrationUpdate,
  canExportAsMultiProfileReference,
  computeAspectRatioCheck,
  computeBlockChecksums,
  computeCardFitToleranceMm,
  computeHandSilhouetteMetrics,
  createDefaultHandCalibrationSession,
  evaluateConsistencyWarning,
  rotateSessionOrientation,
  runCalibrationSelfDiagnostics,
  setSessionBiasFactor,
  switchToTemplatePreservingDraft,
  transitionSessionState,
  tuneCardWidthByMm,
  updateSessionPalmMetric,
  updateSessionSecondaryHandMetrics,
  type DiagnosticCheckItem,
  type ResizableHandShapeKind,
} from "@/src/utils/handCalibration";
import { saveStoredCalibrationState } from "./calibrationStorage";

export type GuidedStep =
  | "screen"
  | "hand"
  | "palm"
  | "fist"
  | "thumb"
  | "review";
export type SettingsSubTab = "profile" | "diagnostics";

export interface StackNavigationLike {
  canGoBack?: () => boolean;
  goBack?: () => void;
  dispatch?: (action: { type: string }) => void;
}

export type SessionUpdater = (
  prev: HandCalibrationSession,
  nowIso: string,
) => HandCalibrationSession;

export type CommitFn = (updater: SessionUpdater) => void;

export type CalibrationCommitState =
  | "calibrating"
  | "measuring"
  | "review"
  | "saved"
  | "needs_recheck";

export type CalibrationTransition =
  | { type: "reset"; nowIso: string }
  | { type: "lock"; metric: HandMetricKey; nowIso: string }
  | {
      type: "adjust";
      metric: "palm";
      widthMm: number;
      lengthMm: number;
      nowIso: string;
    }
  | {
      type: "adjust";
      metric: "fist";
      widthMm: number;
      lengthMm: number;
      nowIso: string;
    }
  | { type: "adjust"; metric: "thumb"; lengthMm: number; nowIso: string }
  | { type: "commit"; state: CalibrationCommitState; nowIso: string };

export const transitionCalibrationSession = (
  session: HandCalibrationSession,
  transition: CalibrationTransition,
): HandCalibrationSession => {
  switch (transition.type) {
    case "reset":
      return createDefaultHandCalibrationSession({
        calibrationId: session.calibrationId,
        profileLabel: session.profileLabel,
        nowIso: transition.nowIso,
      });
    case "lock": {
      const metric = session.handMetrics[transition.metric];
      return finalizeMetricsChange(
        session,
        {
          ...session.handMetrics,
          [transition.metric]: {
            ...metric,
            manualLockOnMetric: !metric.manualLockOnMetric,
          },
        },
        transition.nowIso,
      );
    }
    case "adjust":
      if (transition.metric === "palm") {
        return updateSessionPalmMetric(
          session,
          {
            widthMm: transition.widthMm,
            lengthMm: transition.lengthMm,
            areaMm2: Math.round(transition.widthMm * transition.lengthMm),
            source:
              session.screenCalibration.method === "device"
                ? "device_estimate"
                : "card_calibration",
          },
          transition.nowIso,
        );
      }
      if (transition.metric === "fist") {
        return finalizeMetricsChange(
          session,
          {
            ...session.handMetrics,
            fist: {
              ...session.handMetrics.fist,
              widthMm: transition.widthMm,
              lengthMm: transition.lengthMm,
              areaMm2: Math.round(transition.widthMm * transition.lengthMm),
              measuredAt: transition.nowIso,
            },
          },
          transition.nowIso,
        );
      }
      return finalizeMetricsChange(
        session,
        {
          ...session.handMetrics,
          thumb: {
            ...session.handMetrics.thumb,
            lengthMm: transition.lengthMm,
            areaMm2: Math.round(
              session.handMetrics.thumb.widthMm * transition.lengthMm,
            ),
            measuredAt: transition.nowIso,
          },
        },
        transition.nowIso,
      );
    case "commit":
      return transitionSessionState(session, transition.state, transition.nowIso)
        .session;
  }
};

export const GUIDED_STEPS: readonly GuidedStep[] = [
  "screen",
  "hand",
  "palm",
  "fist",
  "thumb",
  "review",
];

export const MEASUREMENT_STEPS = new Set<GuidedStep>([
  "hand",
  "palm",
  "fist",
  "thumb",
]);

export const METHOD_CONFIDENCE_MAP: Record<CalibrationMethod, number> = {
  device: 0.55,
  non_standard_card: 0.68,
  card_template: 0.9,
  card_touch: 0.9,
  manual: 0.9,
};

export const STEP_CTA_KEY_MAP: Record<GuidedStep, string> = {
  screen: "handCalibration.flow.nextToHand",
  hand: "handCalibration.flow.nextStep",
  palm: "handCalibration.flow.nextStep",
  fist: "handCalibration.flow.nextStep",
  thumb: "handCalibration.flow.nextToReview",
  review: "handCalibration.flow.saveCalibration",
};

export const finalizeMetricsChange = (
  prev: HandCalibrationSession,
  nextHandMetrics: HandMetrics,
  nowIso: string,
): HandCalibrationSession => {
  const sanitized = { ...nextHandMetrics };
  const warning = evaluateConsistencyWarning(sanitized);
  if (warning) {
    sanitized.consistencyWarning = warning;
  } else {
    delete sanitized.consistencyWarning;
  }
  const next: HandCalibrationSession = {
    ...prev,
    handMetrics: sanitized,
    updatedAt: nowIso,
  };
  return { ...next, blockChecksums: computeBlockChecksums(next) };
};

export const applySilhouetteScaleToSession = (
  prev: HandCalibrationSession,
  scale: number,
  nowIso: string,
): HandCalibrationSession => {
  const derived = computeHandSilhouetteMetrics(scale);
  const source: "device_estimate" | "card_calibration" =
    prev.screenCalibration.method === "device"
      ? "device_estimate"
      : "card_calibration";
  const withPalm = prev.handMetrics.palm.manualLockOnMetric
    ? prev
    : updateSessionPalmMetric(
        prev,
        {
          widthMm: derived.palm.widthMm,
          lengthMm: derived.palm.lengthMm,
          areaMm2: derived.palm.areaMm2,
          source,
        },
        nowIso,
      );
  const nextHandMetrics: HandMetrics = {
    ...withPalm.handMetrics,
    fist: prev.handMetrics.fist.manualLockOnMetric
      ? withPalm.handMetrics.fist
      : {
          ...withPalm.handMetrics.fist,
          widthMm: derived.fist.widthMm,
          lengthMm: derived.fist.lengthMm,
          areaMm2: derived.fist.areaMm2,
          source,
          measuredAt: nowIso,
        },
    thumb: prev.handMetrics.thumb.manualLockOnMetric
      ? withPalm.handMetrics.thumb
      : {
          ...withPalm.handMetrics.thumb,
          widthMm: derived.thumb.widthMm,
          lengthMm: derived.thumb.lengthMm,
          areaMm2: derived.thumb.areaMm2,
          source,
          measuredAt: nowIso,
        },
  };
  return finalizeMetricsChange(withPalm, nextHandMetrics, nowIso);
};

export const applyShapeScaleToSession = (
  prev: HandCalibrationSession,
  shapeKind: Exclude<ResizableHandShapeKind, "hand">,
  scale: number,
  nowIso: string,
): HandCalibrationSession => {
  const derived = computeHandSilhouetteMetrics(scale);
  const source: "device_estimate" | "card_calibration" =
    prev.screenCalibration.method === "device"
      ? "device_estimate"
      : "card_calibration";

  if (shapeKind === "palm") {
    return updateSessionPalmMetric(
      prev,
      {
        widthMm: derived.palm.widthMm,
        lengthMm: derived.palm.lengthMm,
        areaMm2: derived.palm.areaMm2,
        source,
      },
      nowIso,
    );
  }
  const patch =
    shapeKind === "fist"
      ? {
          fist: {
            ...prev.handMetrics.fist,
            widthMm: derived.fist.widthMm,
            lengthMm: derived.fist.lengthMm,
            areaMm2: derived.fist.areaMm2,
            source,
            measuredAt: nowIso,
          },
        }
      : {
          thumb: {
            ...prev.handMetrics.thumb,
            widthMm: derived.thumb.widthMm,
            lengthMm: derived.thumb.lengthMm,
            areaMm2: derived.thumb.areaMm2,
            source,
            measuredAt: nowIso,
          },
        };
  return finalizeMetricsChange(prev, { ...prev.handMetrics, ...patch }, nowIso);
};

export const executeBackNavigationPlan = (params: {
  navigation: StackNavigationLike;
  currentRoute: string | null;
  returnToParam?: string | string[];
}) => {
  const localCanGoBack = Boolean(
    params.navigation &&
      typeof params.navigation.canGoBack === "function" &&
      params.navigation.canGoBack(),
  );
  const plan = resolveBackPlan({
    currentRoute: params.currentRoute,
    returnToParam: params.returnToParam,
    localStackCanGoBack: localCanGoBack,
    routerCanGoBack:
      typeof router.canGoBack === "function" ? router.canGoBack() : false,
    fallbackRoute: "/(auth)/(tabs)/(profile)",
  });
  popVisitedRoute(params.currentRoute);

  if (plan.type === "pop_local_stack") {
    if (localCanGoBack && params.navigation.goBack) {
      params.navigation.goBack();
      return;
    }
    router.back();
    return;
  }
  if (plan.type === "cross_tab_navigate") {
    if (
      plan.popLocalStack &&
      localCanGoBack &&
      typeof params.navigation.dispatch === "function"
    ) {
      params.navigation.dispatch({ type: "POP_TO_TOP" });
    }
    router.navigate(plan.target as Href);
    return;
  }
  if (plan.type === "router_back") {
    router.back();
    return;
  }
  router.replace(plan.target as Href);
};

export const buildScreenStageActions = (
  commitChange: CommitFn,
  commitContinuousChange: CommitFn,
) => ({
  handleSelectMethod: (method: CalibrationMethod) =>
    commitChange((prev, nowIso) => {
      const updated = applyScreenCalibrationUpdate(
        prev,
        {
          method,
          confidence: METHOD_CONFIDENCE_MAP[method],
          verifiedAt: nowIso,
        },
        nowIso,
      );
      return updated.state === "idle"
        ? transitionCalibrationSession(updated, {
            type: "commit",
            state: "calibrating",
            nowIso,
          })
        : updated;
    }),
  handleTogglePivotLock: () =>
    commitChange((prev, nowIso) =>
      applyScreenCalibrationUpdate(
        prev,
        { pivotLock: !prev.screenCalibration.pivotLock },
        nowIso,
      ),
    ),
  handleRotate90: () =>
    commitChange((prev, nowIso) => {
      const rotated = rotateSessionOrientation(
        prev,
        prev.screenCalibration.orientationDeg === 0 ? 90 : 0,
        nowIso,
      );
      const tolerance = computeCardFitToleranceMm({
        pxPerMmX: rotated.screenCalibration.pxPerMmX,
        pxPerMmY: rotated.screenCalibration.pxPerMmY,
        orientationDeg: rotated.screenCalibration.orientationDeg,
        pivotLock: rotated.screenCalibration.pivotLock,
        edgeBowFlag: rotated.screenCalibration.edgeBowFlag,
      });
      return applyScreenCalibrationUpdate(
        rotated,
        { cardFitToleranceMm: tolerance },
        nowIso,
      );
    }),
  handleTuneCardMm: (deltaMm: number, aspectLock: boolean) =>
    commitContinuousChange((prev, nowIso) => {
      let next = tuneCardWidthByMm(prev, deltaMm, aspectLock, nowIso);
      if (next.screenCalibration.method === "device") {
        next = applyScreenCalibrationUpdate(
          next,
          { method: "card_template", confidence: 0.9, verifiedAt: nowIso },
          nowIso,
        );
      }
      if (next.state === "idle") {
        next = transitionCalibrationSession(next, {
          type: "commit",
          state: "calibrating",
          nowIso,
        });
      }
      return next;
    }),
  handleSwitchToTemplate: () =>
    commitChange((prev, nowIso) =>
      switchToTemplatePreservingDraft(prev, nowIso),
    ),
  handleApplyTouchCalibration: (
    pxPerMmX: number,
    pxPerMmY: number,
    edgeBowFlag: boolean,
  ) =>
    commitChange((prev, nowIso) => {
      const tolerance = computeCardFitToleranceMm({
        pxPerMmX,
        pxPerMmY,
        orientationDeg: prev.screenCalibration.orientationDeg,
        pivotLock: prev.screenCalibration.pivotLock,
        edgeBowFlag,
      });
      return applyScreenCalibrationUpdate(
        prev,
        {
          pxPerMmX,
          pxPerMmY,
          edgeBowFlag,
          cardFitToleranceMm: tolerance,
          confidence: edgeBowFlag ? 0.72 : 0.92,
          verifiedAt: nowIso,
          aspectRatioCheck: computeAspectRatioCheck(
            85.6 * pxPerMmX,
            53.98 * pxPerMmY,
          ),
        },
        nowIso,
      );
    }),
});

export const buildHandMeasurementActions = (
  commitChange: CommitFn,
  commitContinuousChange: CommitFn,
) => ({
  handleChangeDominantHand: (nextHand: DominantHand) =>
    commitChange((prev, nowIso) =>
      finalizeMetricsChange(
        prev,
        { ...prev.handMetrics, dominantHand: nextHand },
        nowIso,
      ),
    ),
  handleUpdatePalmMm: (widthMm: number, lengthMm: number) =>
    commitContinuousChange((prev, nowIso) =>
      transitionCalibrationSession(prev, {
        type: "adjust",
        metric: "palm",
        widthMm,
        lengthMm,
        nowIso,
      }),
    ),
  handleUpdateFistMm: (widthMm: number, lengthMm: number) =>
    commitContinuousChange((prev, nowIso) =>
      transitionCalibrationSession(prev, {
        type: "adjust",
        metric: "fist",
        widthMm,
        lengthMm,
        nowIso,
      }),
    ),
  handleUpdateThumbLengthMm: (lengthMm: number) =>
    commitContinuousChange((prev, nowIso) =>
      transitionCalibrationSession(prev, {
        type: "adjust",
        metric: "thumb",
        lengthMm,
        nowIso,
      }),
    ),
});

export const buildProfileActions = (commitChange: CommitFn) => ({
  handleUpdateLabel: (nextLabel: string) =>
    commitChange((prev, nowIso) => ({
      ...prev,
      profileLabel: nextLabel,
      updatedAt: nowIso,
    })),
  handleToggleSecondaryHand: (add: boolean) =>
    commitChange((prev, nowIso) =>
      updateSessionSecondaryHandMetrics(
        prev,
        add
          ? {
              palm: {
                ...prev.handMetrics.palm,
                widthMm: Math.max(
                  30,
                  Math.round((prev.handMetrics.palm.widthMm - 1.5) * 10) / 10,
                ),
                measuredAt: nowIso,
              },
            }
          : undefined,
        nowIso,
      ),
    ),
  handleToggleManualLock: (metric: HandMetricKey) =>
    commitChange((prev, nowIso) =>
      transitionCalibrationSession(prev, {
        type: "lock",
        metric,
        nowIso,
      }),
    ),
  handleAdjustBiasFactor: (nextBias: number, enabled: boolean) =>
    commitChange((prev, nowIso) =>
      setSessionBiasFactor(prev, nextBias, enabled, nowIso),
    ),
  handleResetProfile: () =>
    commitChange((prev, nowIso) =>
      transitionCalibrationSession(prev, { type: "reset", nowIso }),
    ),
  handleImportProfile: (imported: HandCalibrationSession) =>
    commitChange(() => imported),
});

export const performCalibrationSave = (params: {
  session: HandCalibrationSession;
  history: HandCalibrationSession[];
  insets: { top: number; right: number; bottom: number; left: number };
  nowIso: string;
}): {
  feedbackKey: string | null;
  nextSession?: HandCalibrationSession;
  nextHistory?: HandCalibrationSession[];
  diagnostics?: DiagnosticCheckItem[];
} => {
  let candidate = applyScreenCalibrationUpdate(
    params.session,
    { safeAreaInsets: params.insets },
    params.nowIso,
  );
  if (
    candidate.screenCalibration.driftRatio >=
    candidate.screenCalibration.maxDriftLockRatio
  ) {
    return { feedbackKey: "handCalibration.measurement.saveBlockedDrift" };
  }
  if (!canExportAsMultiProfileReference(candidate)) {
    saveStoredCalibrationState(candidate, params.history, params.nowIso);
    return { feedbackKey: "handCalibration.measurement.saveBlockedTemp" };
  }
  if (candidate.state === "idle" || candidate.state === "calibrating") {
    candidate = transitionSessionState(
      candidate,
      "measuring",
      params.nowIso,
    ).session;
  }
  if (candidate.state === "measuring" || candidate.state === "needs_recheck") {
    candidate = transitionSessionState(
      candidate,
      "review",
      params.nowIso,
    ).session;
  }
  const savedTransition = transitionSessionState(
    candidate,
    "saved",
    params.nowIso,
  );
  if (
    !savedTransition.transitioned &&
    savedTransition.rejectedReason === "drift_locked"
  ) {
    return {
      feedbackKey: "handCalibration.measurement.saveBlockedDrift",
      nextSession: savedTransition.session,
    };
  }
  const res = saveStoredCalibrationState(
    savedTransition.session,
    params.history,
    params.nowIso,
  );
  return {
    feedbackKey: res.saved ? "handCalibration.measurement.savedToast" : null,
    nextSession: savedTransition.session,
    nextHistory: res.saved ? res.history : undefined,
    diagnostics: res.saved
      ? runCalibrationSelfDiagnostics(savedTransition.session, params.nowIso)
      : undefined,
  };
};

export const withUpdatedInsets = (
  session: HandCalibrationSession,
  insets: { top: number; right: number; bottom: number; left: number },
): HandCalibrationSession => {
  const prev = session.screenCalibration.safeAreaInsets;
  if (
    prev.top === insets.top &&
    prev.right === insets.right &&
    prev.bottom === insets.bottom &&
    prev.left === insets.left
  ) {
    return session;
  }
  return {
    ...session,
    screenCalibration: {
      ...session.screenCalibration,
      safeAreaInsets: {
        top: insets.top,
        right: insets.right,
        bottom: insets.bottom,
        left: insets.left,
      },
    },
  };
};
