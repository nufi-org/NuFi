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

const useGestureUndoCapture = (params: {
  sessionRef: React.MutableRefObject<HandCalibrationSession>;
  setUndoStack: React.Dispatch<React.SetStateAction<UndoSnapshot[]>>;
  setFeedbackKey: React.Dispatch<React.SetStateAction<string | null>>;
}) => {
  const { sessionRef, setUndoStack, setFeedbackKey } = params;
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
  return { gestureUndoCapturedRef, handleGestureStart, handleGestureEnd };
};

const useCommitHandlers = (params: {
  gestureUndoCapturedRef: React.MutableRefObject<boolean>;
  setSession: React.Dispatch<React.SetStateAction<HandCalibrationSession>>;
  setUndoStack: React.Dispatch<React.SetStateAction<UndoSnapshot[]>>;
  setFeedbackKey: React.Dispatch<React.SetStateAction<string | null>>;
}) => {
  const {
    gestureUndoCapturedRef,
    setSession,
    setUndoStack,
    setFeedbackKey,
  } = params;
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
    [gestureUndoCapturedRef, setFeedbackKey, setSession, setUndoStack],
  );
  return { commitChange, commitContinuousChange };
};

const useUndoAndScaleActions = (params: {
  sessionRef: React.MutableRefObject<HandCalibrationSession>;
  setSession: React.Dispatch<React.SetStateAction<HandCalibrationSession>>;
  setUndoStack: React.Dispatch<React.SetStateAction<UndoSnapshot[]>>;
  setFeedbackKey: React.Dispatch<React.SetStateAction<string | null>>;
  commitContinuousChange: CommitFn;
}) => {
  const {
    sessionRef,
    setSession,
    setUndoStack,
    setFeedbackKey,
    commitContinuousChange,
  } = params;
  const handleUndo = useCallback(() => {
    setFeedbackKey(null);
    const nowIso = new Date().toISOString();
    setUndoStack((prevStack) => {
      const result = applyUndoStep({
        session: sessionRef.current,
        stack: prevStack,
        nowIso,
      });
      if (result.applied) setSession(result.session);
      return result.undoStack;
    });
  }, [sessionRef, setFeedbackKey, setSession, setUndoStack]);
  const handleApplySilhouetteScale = useCallback(
    (scale: number) =>
      commitContinuousChange((prev, nowIso) =>
        applySilhouetteScaleToSession({ prev, scale, nowIso }),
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
        applyShapeScaleToSession({ prev, shapeKind, scale, nowIso }),
      );
    },
    [commitContinuousChange, handleApplySilhouetteScale],
  );
  return {
    handleUndo,
    handleApplySilhouetteScale,
    handleApplyShapeScale,
  };
};

const useCalibrationMutations = (params: {
  sessionRef: React.MutableRefObject<HandCalibrationSession>;
  setSession: React.Dispatch<React.SetStateAction<HandCalibrationSession>>;
  setUndoStack: React.Dispatch<React.SetStateAction<UndoSnapshot[]>>;
  setFeedbackKey: React.Dispatch<React.SetStateAction<string | null>>;
}) => {
  const { sessionRef, setSession, setUndoStack, setFeedbackKey } = params;
  const gesture = useGestureUndoCapture({
    sessionRef,
    setUndoStack,
    setFeedbackKey,
  });
  const commits = useCommitHandlers({
    gestureUndoCapturedRef: gesture.gestureUndoCapturedRef,
    setSession,
    setUndoStack,
    setFeedbackKey,
  });
  const undoAndScale = useUndoAndScaleActions({
    sessionRef,
    setSession,
    setUndoStack,
    setFeedbackKey,
    commitContinuousChange: commits.commitContinuousChange,
  });
  return {
    ...commits,
    handleGestureStart: gesture.handleGestureStart,
    handleGestureEnd: gesture.handleGestureEnd,
    ...undoAndScale,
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

const advanceSessionForStep = ({
  session,
  nextStep,
  nowIso,
}: {
  session: HandCalibrationSession;
  nextStep: GuidedStep;
  nowIso: string;
}): HandCalibrationSession => {
  if (MEASUREMENT_STEPS.has(nextStep)) {
    if (session.state === "idle" || session.state === "calibrating") {
      return transitionCalibrationSession(session, {
        type: "commit",
        state: "measuring",
        nowIso,
      });
    }
    return session;
  }
  if (nextStep === "review" && session.state === "measuring") {
    return transitionCalibrationSession(session, {
      type: "commit",
      state: "review",
      nowIso,
    });
  }
  return session;
};

const usePrimaryCta = (params: {
  step: GuidedStep;
  currentStepIndex: number;
  handleSave: () => void;
  setSession: React.Dispatch<React.SetStateAction<HandCalibrationSession>>;
  setStep: React.Dispatch<React.SetStateAction<GuidedStep>>;
}) => {
  const { step, currentStepIndex, handleSave, setSession, setStep } = params;
  return useCallback(() => {
    if (step === "review") {
      handleSave();
      return;
    }
    const nextStep = GUIDED_STEPS[currentStepIndex + 1];
    if (!nextStep) return;
    setStep(nextStep);
    const nowIso = new Date().toISOString();
    setSession((prev) =>
      advanceSessionForStep({ session: prev, nextStep, nowIso }),
    );
  }, [currentStepIndex, handleSave, setSession, setStep, step]);
};

const useBackPressHandler = (params: {
  showSettings: boolean;
  navigation: StackNavigationLike;
  currentRoute: string | null;
  returnToParam?: string | string[];
  setShowSettings: React.Dispatch<React.SetStateAction<boolean>>;
}) => {
  const {
    showSettings,
    navigation,
    currentRoute,
    returnToParam,
    setShowSettings,
  } = params;
  return useCallback(() => {
    if (showSettings) {
      setShowSettings(false);
      return;
    }
    executeBackNavigationPlan({ navigation, currentRoute, returnToParam });
  }, [currentRoute, navigation, returnToParam, setShowSettings, showSettings]);
};

const useDiagnosticsNavigation = (params: {
  sessionRef: React.MutableRefObject<HandCalibrationSession>;
  showSettings: boolean;
  setShowSettings: React.Dispatch<React.SetStateAction<boolean>>;
  setSettingsTab: React.Dispatch<React.SetStateAction<SettingsSubTab>>;
  setDiagnostics: React.Dispatch<React.SetStateAction<DiagnosticCheckItem[]>>;
}) => {
  const { sessionRef, showSettings, setShowSettings, setSettingsTab, setDiagnostics } =
    params;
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
    handleRunDiagnostics,
    handleToggleSettings,
    handleSelectSettingsTab,
  };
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
  const handlePrimaryCta = usePrimaryCta({
    step: params.step,
    currentStepIndex: params.currentStepIndex,
    handleSave: params.handleSave,
    setSession: params.setSession,
    setStep: params.setStep,
  });
  const handleBackPress = useBackPressHandler({
    showSettings: params.showSettings,
    navigation: params.navigation,
    currentRoute: params.currentRoute,
    returnToParam: params.returnToParam,
    setShowSettings: params.setShowSettings,
  });
  const diagnosticsNav = useDiagnosticsNavigation({
    sessionRef: params.sessionRef,
    showSettings: params.showSettings,
    setShowSettings: params.setShowSettings,
    setSettingsTab: params.setSettingsTab,
    setDiagnostics: params.setDiagnostics,
  });
  return { handlePrimaryCta, handleBackPress, ...diagnosticsNav };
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

const useCalibrationActionGroups = (params: {
  commitChange: CommitFn;
  commitContinuousChange: CommitFn;
}) => {
  const { commitChange, commitContinuousChange } = params;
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

const useCalibrationCoreState = (
  loaded: ReturnType<typeof loadStoredCalibrationState>["loaded"],
) => {
  const [session, setSession] = useState<HandCalibrationSession>(
    loaded.session,
  );
  const [history, setHistory] = useState<HandCalibrationSession[]>(
    loaded.history,
  );
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [step, setStep] = useState<GuidedStep>("screen");
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsSubTab>("profile");
  const [feedbackKey, setFeedbackKey] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticCheckItem[]>(() =>
    runCalibrationSelfDiagnostics(
      loaded.session,
      new Date().toISOString(),
    ),
  );
  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useCalibrationScaleWatcher(
    setSession,
    loaded.session.screenCalibration.generationId,
  );
  return {
    session,
    setSession,
    history,
    setHistory,
    undoStack,
    setUndoStack,
    step,
    setStep,
    showSettings,
    setShowSettings,
    settingsTab,
    setSettingsTab,
    feedbackKey,
    setFeedbackKey,
    diagnostics,
    setDiagnostics,
    sessionRef,
  };
};

const resolveNeedsRecheck = ({
  state,
  softExpired,
}: {
  state: HandCalibrationSession["state"];
  softExpired: boolean;
}): boolean => {
  if (state === "needs_recheck") return true;
  if (state === "partial_recovery") return true;
  return softExpired;
};

const useCalibrationDerivedValues = ({
  session,
  insets,
  width,
  height,
}: {
  session: HandCalibrationSession;
  insets: ReturnType<typeof useSafeAreaInsets>;
  width: number;
  height: number;
}) => {
  const sessionWithInsets = useMemo(
    () => withUpdatedInsets(session, insets),
    [session, insets],
  );
  const softExpiry = useMemo(
    () => evaluateSoftExpiry(session, session.updatedAt),
    [session],
  );
  return {
    sessionWithInsets,
    splitMode: shouldUseSplitMode(width, height),
    needsRecheck: resolveNeedsRecheck({
      state: session.state,
      softExpired: softExpiry.softExpired,
    }),
  };
};

interface ControllerResultParams {
  t: TFunction;
  routeState: ReturnType<typeof useCalibrationRouteState>;
  insets: ReturnType<typeof useSafeAreaInsets>;
  windowDims: ReturnType<typeof useWindowDimensions>;
  initialStorageState: ReturnType<typeof loadStoredCalibrationState>;
  core: ReturnType<typeof useCalibrationCoreState>;
  mutations: ReturnType<typeof useCalibrationMutations>;
  persistence: ReturnType<typeof useCalibrationPersistence>;
  navAndSettings: ReturnType<typeof useCalibrationNavigationAndSettings>;
  actions: ReturnType<typeof useCalibrationActionGroups>;
  derived: ReturnType<typeof useCalibrationDerivedValues>;
}

const assembleControllerResult = (params: ControllerResultParams) => {
  const {
    t,
    routeState,
    insets,
    initialStorageState,
    core,
    mutations,
    persistence,
    navAndSettings,
    actions,
    derived,
  } = params;
  return {
    insets,
    splitMode: derived.splitMode,
    resolvedFocusSection: routeState.resolvedFocusSection,
    resolvedFocusNonce: routeState.resolvedFocusNonce,
    baselineSession: initialStorageState.loaded.session,
    storageTier: initialStorageState.activeTier,
    session: core.session,
    sessionWithInsets: derived.sessionWithInsets,
    canUndo: core.undoStack.length > 0,
    step: core.step,
    setStep: core.setStep,
    currentStepIndex: GUIDED_STEPS.indexOf(core.step),
    showSettings: core.showSettings,
    setShowSettings: core.setShowSettings,
    settingsTab: core.settingsTab,
    setSettingsTab: core.setSettingsTab,
    feedbackKey: core.feedbackKey,
    diagnostics: core.diagnostics,
    needsRecheck: derived.needsRecheck,
    primaryCtaLabel: t(STEP_CTA_KEY_MAP[core.step]),
    handleUndo: mutations.handleUndo,
    handleGestureStart: mutations.handleGestureStart,
    handleGestureEnd: mutations.handleGestureEnd,
    handleApplySilhouetteScale: mutations.handleApplySilhouetteScale,
    handleApplyShapeScale: mutations.handleApplyShapeScale,
    handleDeleteProfile: persistence.handleDeleteProfile,
    ...navAndSettings,
    ...actions.screenActions,
    ...actions.measurementActions,
    ...actions.profileActions,
  };
};

export const useHandCalibrationController = (t: TFunction) => {
  const routeState = useCalibrationRouteState();
  const insets = useSafeAreaInsets();
  const windowDims = useWindowDimensions();
  const initialStorageState = useMemo(
    () => loadStoredCalibrationState(new Date().toISOString()),
    [],
  );
  const core = useCalibrationCoreState(initialStorageState.loaded);
  const mutations = useCalibrationMutations({
    sessionRef: core.sessionRef,
    setSession: core.setSession,
    setUndoStack: core.setUndoStack,
    setFeedbackKey: core.setFeedbackKey,
  });
  const persistence = useCalibrationPersistence({
    sessionRef: core.sessionRef,
    history: core.history,
    insets,
    setSession: core.setSession,
    setHistory: core.setHistory,
    setUndoStack: core.setUndoStack,
    setFeedbackKey: core.setFeedbackKey,
    setDiagnostics: core.setDiagnostics,
  });
  const navAndSettings = useCalibrationNavigationAndSettings({
    sessionRef: core.sessionRef,
    step: core.step,
    currentStepIndex: GUIDED_STEPS.indexOf(core.step),
    showSettings: core.showSettings,
    navigation: routeState.navigation,
    currentRoute: routeState.currentRoute,
    returnToParam: routeState.returnToParam,
    handleSave: persistence.handleSave,
    setSession: core.setSession,
    setStep: core.setStep,
    setShowSettings: core.setShowSettings,
    setSettingsTab: core.setSettingsTab,
    setDiagnostics: core.setDiagnostics,
  });
  const actions = useCalibrationActionGroups({
    commitChange: mutations.commitChange,
    commitContinuousChange: mutations.commitContinuousChange,
  });
  const derived = useCalibrationDerivedValues({
    session: core.session,
    insets,
    width: windowDims.width,
    height: windowDims.height,
  });
  return assembleControllerResult({
    t,
    routeState,
    insets,
    windowDims,
    initialStorageState,
    core,
    mutations,
    persistence,
    navAndSettings,
    actions,
    derived,
  });
};
