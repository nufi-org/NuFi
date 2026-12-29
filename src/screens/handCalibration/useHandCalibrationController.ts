import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { TFunction } from "i18next";
import {
  useGlobalSearchParams,
  useLocalSearchParams,
  useNavigation,
  useSegments,
} from "expo-router";
import { buildRouteHref } from "@/src/utils/navigation/routeOrigin";
import {
  getFirstParam,
  resolveHandCalibrationFocusSection,
} from "@/src/utils/navigation/focusTarget";
import type {
  HandCalibrationSession,
  UndoSnapshot,
} from "@/src/types/handCalibration";
import {
  applyScreenCalibrationUpdate,
  applyUndoStep,
  createDefaultHandCalibrationSession,
  createScaleWatcher,
  evaluateSoftExpiry,
  pushUndoSnapshot,
  runCalibrationSelfDiagnostics,
  shouldUseSplitMode,
  updateSessionBrowserZoom,
  type DiagnosticCheckItem,
  type ResizableHandShapeKind,
} from "@/src/utils/handCalibration";
import {
  clearStoredCalibrationState,
  loadStoredCalibrationState,
} from "./calibrationStorage";
import {
  applyShapeScaleToSession,
  applySilhouetteScaleToSession,
  buildHandMeasurementActions,
  buildProfileActions,
  buildScreenStageActions,
  executeBackNavigationPlan,
  GUIDED_STEPS,
  MEASUREMENT_STEPS,
  performCalibrationSave,
  STEP_CTA_KEY_MAP,
  transitionCalibrationSession,
  withUpdatedInsets,
  type CommitFn,
  type GuidedStep,
  type SettingsSubTab,
  type StackNavigationLike,
} from "./calibrationActions";

export { GUIDED_STEPS, MEASUREMENT_STEPS, type GuidedStep, type SettingsSubTab };

const useCalibrationScaleWatcher = (
  setSession: React.Dispatch<React.SetStateAction<HandCalibrationSession>>,
  initialGenerationId: number,
) => {
  const initialGenRef = useRef(initialGenerationId);
  useEffect(() => {
    const handle = createScaleWatcher(
      (snap) => {
        const nowIso = new Date().toISOString();
        setSession((prev) => {
          let next = snap.zoomChanged
            ? updateSessionBrowserZoom({ session: prev, nextBrowserZoom: snap.browserZoom, nowIso })
            : prev;
          if (snap.generationId !== next.screenCalibration.generationId) {
            next = applyScreenCalibrationUpdate(
              next,
              {
                generationId: Math.max(
                  snap.generationId,
                  next.screenCalibration.generationId + 1,
                ),
              },
              nowIso,
            );
          }
          return next;
        });
      },
      { initialGenerationId: initialGenRef.current },
    );
    return () => handle.dispose();
  }, [setSession]);
};

const useCalibrationMutations = (params: {
  sessionRef: React.MutableRefObject<HandCalibrationSession>;
  setSession: React.Dispatch<React.SetStateAction<HandCalibrationSession>>;
  setUndoStack: React.Dispatch<React.SetStateAction<UndoSnapshot[]>>;
  setFeedbackKey: React.Dispatch<React.SetStateAction<string | null>>;
}) => {
  const { sessionRef, setSession, setUndoStack, setFeedbackKey } = params;
  const gestureUndoCapturedRef = useRef(false);

  const handleGestureStart = useCallback(() => {
    if (gestureUndoCapturedRef.current) return;
    gestureUndoCapturedRef.current = true;
    setFeedbackKey(null);
    setUndoStack((stack) => pushUndoSnapshot(stack, sessionRef.current));
  }, [sessionRef, setFeedbackKey, setUndoStack]);

  const handleGestureEnd = useCallback(() => {
    gestureUndoCapturedRef.current = false;
  }, []);

  const commitChange = useCallback<CommitFn>(
    (updater) => {
      setFeedbackKey(null);
      const nowIso = new Date().toISOString();
      setSession((prev) => {
        setUndoStack((stack) => pushUndoSnapshot(stack, prev));
        return updater(prev, nowIso);
      });
    },
    [setFeedbackKey, setSession, setUndoStack],
  );

  const commitContinuousChange = useCallback<CommitFn>(
    (updater) => {
      setFeedbackKey(null);
      const nowIso = new Date().toISOString();
      setSession((prev) => {
        if (!gestureUndoCapturedRef.current) {
          setUndoStack((stack) => pushUndoSnapshot(stack, prev));
        }
        return updater(prev, nowIso);
      });
    },
    [setFeedbackKey, setSession, setUndoStack],
  );

  const handleUndo = useCallback(() => {
    setFeedbackKey(null);
    const nowIso = new Date().toISOString();
    setUndoStack((prevStack) => {
      const result = applyUndoStep({ session: sessionRef.current, stack: prevStack, nowIso });
      if (result.applied) setSession(result.session);
      return result.undoStack;
    });
  }, [sessionRef, setFeedbackKey, setSession, setUndoStack]);

  const handleApplySilhouetteScale = useCallback(
    (scale: number) =>
      commitContinuousChange((prev, nowIso) =>
        applySilhouetteScaleToSession(prev, scale, nowIso),
      ),
    [commitContinuousChange],
  );

  const handleApplyShapeScale = useCallback(
    (shapeKind: ResizableHandShapeKind, scale: number) => {
      if (shapeKind === "hand") {
        handleApplySilhouetteScale(scale);
        return;
      }
      commitContinuousChange((prev, nowIso) =>
        applyShapeScaleToSession(prev, shapeKind, scale, nowIso),
      );
    },
    [commitContinuousChange, handleApplySilhouetteScale],
  );

  return {
    commitChange,
    commitContinuousChange,
    handleGestureStart,
    handleGestureEnd,
    handleUndo,
    handleApplySilhouetteScale,
    handleApplyShapeScale,
  };
};

const useCalibrationPersistence = (params: {
  sessionRef: React.MutableRefObject<HandCalibrationSession>;
  history: HandCalibrationSession[];
  insets: { top: number; right: number; bottom: number; left: number };
  setSession: React.Dispatch<React.SetStateAction<HandCalibrationSession>>;
  setHistory: React.Dispatch<React.SetStateAction<HandCalibrationSession[]>>;
  setUndoStack: React.Dispatch<React.SetStateAction<UndoSnapshot[]>>;
  setFeedbackKey: React.Dispatch<React.SetStateAction<string | null>>;
  setDiagnostics: React.Dispatch<React.SetStateAction<DiagnosticCheckItem[]>>;
}) => {
  const {
    sessionRef,
    history,
    insets,
    setSession,
    setHistory,
    setUndoStack,
    setFeedbackKey,
    setDiagnostics,
  } = params;

  const handleSave = useCallback(() => {
    const outcome = performCalibrationSave({
      session: sessionRef.current,
      history,
      insets: {
        top: insets.top,
        right: insets.right,
        bottom: insets.bottom,
        left: insets.left,
      },
      nowIso: new Date().toISOString(),
    });
    if (outcome.nextSession) setSession(outcome.nextSession);
    if (outcome.nextHistory) setHistory(outcome.nextHistory);
    if (outcome.diagnostics) setDiagnostics(outcome.diagnostics);
    if (outcome.feedbackKey) setFeedbackKey(outcome.feedbackKey);
  }, [
    history,
    insets.bottom,
    insets.left,
    insets.right,
    insets.top,
    sessionRef,
    setDiagnostics,
    setFeedbackKey,
    setHistory,
    setSession,
  ]);

  const handleDeleteProfile = useCallback(() => {
    clearStoredCalibrationState();
    setHistory([]);
    setUndoStack([]);
    setSession(
      createDefaultHandCalibrationSession({
        calibrationId: `cal_${Date.now().toString(36)}`,
        profileLabel: "Default Profile",
        nowIso: new Date().toISOString(),
      }),
    );
  }, [setHistory, setSession, setUndoStack]);

  return { handleSave, handleDeleteProfile };
};

const useCalibrationNavigationAndSettings = (params: {
  sessionRef: React.MutableRefObject<HandCalibrationSession>;
  step: GuidedStep;
  currentStepIndex: number;
  showSettings: boolean;
  navigation: StackNavigationLike;
  currentRoute: string | null;
  returnToParam?: string | string[];
  handleSave: () => void;
  setSession: React.Dispatch<React.SetStateAction<HandCalibrationSession>>;
  setStep: React.Dispatch<React.SetStateAction<GuidedStep>>;
  setShowSettings: React.Dispatch<React.SetStateAction<boolean>>;
  setSettingsTab: React.Dispatch<React.SetStateAction<SettingsSubTab>>;
  setDiagnostics: React.Dispatch<React.SetStateAction<DiagnosticCheckItem[]>>;
}) => {
  const {
    sessionRef,
    step,
    currentStepIndex,
    showSettings,
    navigation,
    currentRoute,
    returnToParam,
    handleSave,
    setSession,
    setStep,
    setShowSettings,
    setSettingsTab,
    setDiagnostics,
  } = params;

  const handlePrimaryCta = useCallback(() => {
    if (step === "review") {
      handleSave();
      return;
    }
    const nextStep = GUIDED_STEPS[currentStepIndex + 1];
    if (!nextStep) return;
    setStep(nextStep);
    const nowIso = new Date().toISOString();
    if (MEASUREMENT_STEPS.has(nextStep)) {
      setSession((prev) =>
        prev.state === "idle" || prev.state === "calibrating"
          ? transitionCalibrationSession(prev, {
              type: "commit",
              state: "measuring",
              nowIso,
            })
          : prev,
      );
      return;
    }
    if (nextStep === "review") {
      setSession((prev) =>
        prev.state === "measuring"
          ? transitionCalibrationSession(prev, {
              type: "commit",
              state: "review",
              nowIso,
            })
          : prev,
      );
    }
  }, [currentStepIndex, handleSave, setSession, setStep, step]);

  const handleBackPress = useCallback(() => {
    if (showSettings) {
      setShowSettings(false);
      return;
    }
    executeBackNavigationPlan({ navigation, currentRoute, returnToParam });
  }, [currentRoute, navigation, returnToParam, setShowSettings, showSettings]);

  const handleRunDiagnostics = useCallback(() => {
    setDiagnostics(
      runCalibrationSelfDiagnostics(
        sessionRef.current,
        new Date().toISOString(),
      ),
    );
  }, [sessionRef, setDiagnostics]);

  const handleToggleSettings = useCallback(() => {
    if (!showSettings) handleRunDiagnostics();
    setShowSettings((prev) => !prev);
  }, [handleRunDiagnostics, setShowSettings, showSettings]);

  const handleSelectSettingsTab = useCallback(
    (tab: SettingsSubTab) => {
      setSettingsTab(tab);
      if (tab === "diagnostics") handleRunDiagnostics();
    },
    [handleRunDiagnostics, setSettingsTab],
  );

  return {
    handlePrimaryCta,
    handleBackPress,
    handleRunDiagnostics,
    handleToggleSettings,
    handleSelectSettingsTab,
  };
};

const useCalibrationRouteState = () => {
  const navigation = useNavigation() as unknown as StackNavigationLike;
  const segments = useSegments();
  const globalParams = useGlobalSearchParams();
  const localParams = useLocalSearchParams<{
    returnTo?: string | string[];
    focusSection?: string | string[];
    focusTs?: string | string[];
  }>();
  const currentRoute = useMemo(
    () => buildRouteHref(segments, globalParams),
    [segments, globalParams],
  );
  return {
    navigation,
    currentRoute,
    returnToParam: localParams.returnTo ?? globalParams.returnTo,
    resolvedFocusSection: resolveHandCalibrationFocusSection(
      localParams.focusSection,
    ),
    resolvedFocusNonce: getFirstParam(localParams.focusTs) ?? null,
  };
};

const useCalibrationActionGroups = (
  commitChange: CommitFn,
  commitContinuousChange: CommitFn,
) => {
  const screenActions = useMemo(
    () => buildScreenStageActions(commitChange, commitContinuousChange),
    [commitChange, commitContinuousChange],
  );
  const measurementActions = useMemo(
    () => buildHandMeasurementActions(commitChange, commitContinuousChange),
    [commitChange, commitContinuousChange],
  );
  const profileActions = useMemo(
    () => buildProfileActions(commitChange),
    [commitChange],
  );
  return { screenActions, measurementActions, profileActions };
};

export const useHandCalibrationController = (t: TFunction) => {
  const routeState = useCalibrationRouteState();
  const insets = useSafeAreaInsets();
  const windowDims = useWindowDimensions();
  const initialStorageState = useMemo(
    () => loadStoredCalibrationState(new Date().toISOString()),
    [],
  );

  const [session, setSession] = useState<HandCalibrationSession>(
    initialStorageState.loaded.session,
  );
  const [history, setHistory] = useState<HandCalibrationSession[]>(
    initialStorageState.loaded.history,
  );
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [step, setStep] = useState<GuidedStep>("screen");
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsSubTab>("profile");
  const [feedbackKey, setFeedbackKey] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticCheckItem[]>(() =>
    runCalibrationSelfDiagnostics(
      initialStorageState.loaded.session,
      new Date().toISOString(),
    ),
  );

  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useCalibrationScaleWatcher(
    setSession,
    initialStorageState.loaded.session.screenCalibration.generationId,
  );

  const mutations = useCalibrationMutations({
    sessionRef,
    setSession,
    setUndoStack,
    setFeedbackKey,
  });
  const persistence = useCalibrationPersistence({
    sessionRef,
    history,
    insets,
    setSession,
    setHistory,
    setUndoStack,
    setFeedbackKey,
    setDiagnostics,
  });
  const currentStepIndex = GUIDED_STEPS.indexOf(step);
  const navAndSettings = useCalibrationNavigationAndSettings({
    sessionRef,
    step,
    currentStepIndex,
    showSettings,
    navigation: routeState.navigation,
    currentRoute: routeState.currentRoute,
    returnToParam: routeState.returnToParam,
    handleSave: persistence.handleSave,
    setSession,
    setStep,
    setShowSettings,
    setSettingsTab,
    setDiagnostics,
  });

  const { screenActions, measurementActions, profileActions } =
    useCalibrationActionGroups(
      mutations.commitChange,
      mutations.commitContinuousChange,
    );
  const sessionWithInsets = useMemo(
    () => withUpdatedInsets(session, insets),
    [session, insets],
  );
  const softExpiry = useMemo(
    () => evaluateSoftExpiry(session, session.updatedAt),
    [session],
  );

  return {
    insets,
    splitMode: shouldUseSplitMode(windowDims.width, windowDims.height),
    resolvedFocusSection: routeState.resolvedFocusSection,
    resolvedFocusNonce: routeState.resolvedFocusNonce,
    baselineSession: initialStorageState.loaded.session,
    storageTier: initialStorageState.activeTier,
    session,
    sessionWithInsets,
    canUndo: undoStack.length > 0,
    step,
    setStep,
    currentStepIndex,
    showSettings,
    setShowSettings,
    settingsTab,
    setSettingsTab,
    feedbackKey,
    diagnostics,
    needsRecheck:
      session.state === "needs_recheck" ||
      session.state === "partial_recovery" ||
      softExpiry.softExpired,
    primaryCtaLabel: t(STEP_CTA_KEY_MAP[step]),
    handleUndo: mutations.handleUndo,
    handleGestureStart: mutations.handleGestureStart,
    handleGestureEnd: mutations.handleGestureEnd,
    handleApplySilhouetteScale: mutations.handleApplySilhouetteScale,
    handleApplyShapeScale: mutations.handleApplyShapeScale,
    handleDeleteProfile: persistence.handleDeleteProfile,
    ...navAndSettings,
    ...screenActions,
    ...measurementActions,
    ...profileActions,
  };
};
