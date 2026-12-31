import type { HandCalibrationSession } from "@/src/types/handCalibration";
import { createDefaultHandCalibrationSession } from "@/src/utils/handCalibration";
import {
  noteRoutePathnameChanged,
  registerJumpIntent,
  resetJumpIntentState,
} from "@/src/utils/navigation/jumpIntent";
import {
  METHOD_CONFIDENCE_MAP,
  applyShapeScaleToSession,
  applySilhouetteScaleToSession,
  buildHandMeasurementActions,
  buildProfileActions,
  buildScreenStageActions,
  executeBackNavigationPlan,
  finalizeMetricsChange,
  performCalibrationSave,
  transitionCalibrationSession,
  withUpdatedInsets,
  type CommitFn,
} from "./calibrationActions";

const mockRouterBack = jest.fn();
const mockRouterNavigate = jest.fn();
const mockRouterReplace = jest.fn();
const mockRouterCanGoBack = jest.fn(() => false);
const mockResolveBackPlan = jest.fn();
const mockPopVisitedRoute = jest.fn();
const mockSaveStoredCalibrationState = jest.fn();

jest.mock("expo-router", () => ({
  router: {
    back: (...args: unknown[]) => mockRouterBack(...args),
    navigate: (...args: unknown[]) => mockRouterNavigate(...args),
    replace: (...args: unknown[]) => mockRouterReplace(...args),
    canGoBack: () => mockRouterCanGoBack(),
  },
}));

jest.mock("@/src/utils/navigation/routeOrigin", () => {
  const actualRouteOrigin = jest.requireActual(
    "@/src/utils/navigation/routeOrigin",
  );
  return {
    ...actualRouteOrigin,
    popVisitedRoute: (...args: unknown[]) => mockPopVisitedRoute(...args),
    resolveBackPlan: (...args: unknown[]) => mockResolveBackPlan(...args),
  };
});

jest.mock("./calibrationStorage", () => ({
  saveStoredCalibrationState: (...args: unknown[]) =>
    mockSaveStoredCalibrationState(...args),
}));

const NOW = "2026-03-01T12:00:00.000Z";
const LATER = "2026-03-01T13:00:00.000Z";
const INSETS = { top: 10, right: 0, bottom: 12, left: 0 };

const makeSession = (
  overrides: Partial<HandCalibrationSession> = {},
): HandCalibrationSession => ({
  ...createDefaultHandCalibrationSession({
    calibrationId: "cal-1",
    profileLabel: "Default Profile",
    nowIso: NOW,
  }),
  ...overrides,
});

const runUpdater = (
  register: (commit: CommitFn, commitContinuous?: CommitFn) => void,
  session: HandCalibrationSession,
  nowIso = LATER,
): HandCalibrationSession => {
  let next = session;
  const commit: CommitFn = (updater) => {
    next = updater(session, nowIso);
  };
  register(commit, commit);
  return next;
};

describe("calibrationActions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockRouterCanGoBack.mockReturnValue(false);
  });

  it("transitions sessions for reset, lock, adjust, and commit actions", () => {
    const session = makeSession();

    const reset = transitionCalibrationSession(session, {
      type: "reset",
      nowIso: LATER,
    });
    expect(reset.state).toBe("idle");
    expect(reset.calibrationId).toBe("cal-1");
    expect(reset.profileLabel).toBe("Default Profile");

    const locked = transitionCalibrationSession(session, {
      type: "lock",
      metric: "palm",
      nowIso: LATER,
    });
    expect(locked.handMetrics.palm.manualLockOnMetric).toBe(true);

    const palmAdjusted = transitionCalibrationSession(session, {
      type: "adjust",
      metric: "palm",
      widthMm: 90,
      lengthMm: 110,
      nowIso: LATER,
    });
    expect(palmAdjusted.handMetrics.palm.widthMm).toBe(90);
    expect(palmAdjusted.handMetrics.palm.areaMm2).toBe(9900);
    expect(palmAdjusted.handMetrics.palm.source).toBe("device_estimate");

    const fistAdjusted = transitionCalibrationSession(session, {
      type: "adjust",
      metric: "fist",
      widthMm: 95,
      lengthMm: 90,
      nowIso: LATER,
    });
    expect(fistAdjusted.handMetrics.fist.widthMm).toBe(95);
    expect(fistAdjusted.handMetrics.fist.areaMm2).toBe(8550);

    const thumbAdjusted = transitionCalibrationSession(session, {
      type: "adjust",
      metric: "thumb",
      lengthMm: 66,
      nowIso: LATER,
    });
    expect(thumbAdjusted.handMetrics.thumb.lengthMm).toBe(66);

    const committed = transitionCalibrationSession(session, {
      type: "commit",
      state: "calibrating",
      nowIso: LATER,
    });
    expect(committed.state).toBe("calibrating");
  });

  it("finalizes metrics and adds or clears consistency warnings", () => {
    const session = makeSession();
    const warningMetrics = {
      ...session.handMetrics,
      palm: { ...session.handMetrics.palm, widthMm: 10 },
    };
    const warned = finalizeMetricsChange(session, warningMetrics, LATER);
    expect(warned.handMetrics.consistencyWarning?.code).toBe(
      "palm_fist_ratio_outlier",
    );

    const cleared = finalizeMetricsChange(warned, session.handMetrics, LATER);
    expect(cleared.handMetrics.consistencyWarning).toBeUndefined();
  });

  it("applies silhouette and shape scaling while respecting manual locks", () => {
    const session = makeSession();
    const initialPalmWidth = session.handMetrics.palm.widthMm;

    const scaled = applySilhouetteScaleToSession({
      prev: session,
      scale: 1.18,
      nowIso: LATER,
    });
    expect(scaled.handMetrics.palm.widthMm).not.toBe(initialPalmWidth);
    expect(scaled.handMetrics.palm.source).toBe("device_estimate");
    expect(scaled.handMetrics.fist.widthMm).toBeGreaterThan(
      session.handMetrics.fist.widthMm,
    );

    const lockedPalm = makeSession({
      handMetrics: {
        ...session.handMetrics,
        palm: { ...session.handMetrics.palm, manualLockOnMetric: true },
        fist: { ...session.handMetrics.fist, manualLockOnMetric: true },
        thumb: { ...session.handMetrics.thumb, manualLockOnMetric: true },
      },
    });
    const lockedScaled = applySilhouetteScaleToSession({
      prev: lockedPalm,
      scale: 1.3,
      nowIso: LATER,
    });
    expect(lockedScaled.handMetrics.palm.widthMm).toBe(initialPalmWidth);
    expect(lockedScaled.handMetrics.fist.widthMm).toBe(
      lockedPalm.handMetrics.fist.widthMm,
    );
    expect(lockedScaled.handMetrics.thumb.lengthMm).toBe(
      lockedPalm.handMetrics.thumb.lengthMm,
    );

    const cardSession = makeSession({
      screenCalibration: {
        ...session.screenCalibration,
        method: "card_template",
      },
    });
    const palmScale = applyShapeScaleToSession({
      prev: cardSession,
      shapeKind: "palm",
      scale: 0.9,
      nowIso: LATER,
    });
    expect(palmScale.handMetrics.palm.source).toBe("card_calibration");
    const fistScale = applyShapeScaleToSession({
      prev: cardSession,
      shapeKind: "fist",
      scale: 1.1,
      nowIso: LATER,
    });
    expect(fistScale.handMetrics.fist.widthMm).toBeGreaterThan(
      cardSession.handMetrics.fist.widthMm,
    );
    const thumbScale = applyShapeScaleToSession({
      prev: cardSession,
      shapeKind: "thumb",
      scale: 1.1,
      nowIso: LATER,
    });
    expect(thumbScale.handMetrics.thumb.lengthMm).toBeGreaterThan(
      cardSession.handMetrics.thumb.lengthMm,
    );
  });

  it("builds screen stage actions for method, pivot, and rotation", () => {
    const session = makeSession();

    const selected = runUpdater(
      (commit) => {
        const actions = buildScreenStageActions(commit, commit);
        actions.handleSelectMethod("manual");
      },
      session,
    );
    expect(selected.screenCalibration.method).toBe("manual");
    expect(selected.screenCalibration.confidence).toBe(
      METHOD_CONFIDENCE_MAP.manual,
    );
    expect(selected.state).toBe("calibrating");

    const measuring = makeSession({ state: "measuring" });
    const selectedNonIdle = runUpdater(
      (commit) => {
        const actions = buildScreenStageActions(commit, commit);
        actions.handleSelectMethod("card_touch");
      },
      measuring,
    );
    expect(selectedNonIdle.state).toBe("measuring");

    const pivotToggled = runUpdater(
      (commit) => {
        const actions = buildScreenStageActions(commit, commit);
        actions.handleTogglePivotLock();
      },
      session,
    );
    expect(pivotToggled.screenCalibration.pivotLock).toBe(
      !session.screenCalibration.pivotLock,
    );

    const rotated = runUpdater(
      (commit) => {
        const actions = buildScreenStageActions(commit, commit);
        actions.handleRotate90();
      },
      session,
    );
    expect(rotated.screenCalibration.orientationDeg).toBe(
      session.screenCalibration.orientationDeg === 0 ? 90 : 0,
    );
  });

  it("tunes card measurements, switches template, and applies touch calibration", () => {
    const session = makeSession();
    const tuned = runUpdater(
      (commit) => {
        const actions = buildScreenStageActions(commit, commit);
        actions.handleTuneCardMm(3, true);
      },
      session,
    );
    expect(tuned.screenCalibration.method).toBe("card_template");
    expect(tuned.screenCalibration.confidence).toBe(0.9);
    expect(tuned.state).toBe("calibrating");

    const tunedNonIdle = runUpdater(
      (commit) => {
        const actions = buildScreenStageActions(commit, commit);
        actions.handleTuneCardMm(-2, false);
      },
      makeSession({
        state: "measuring",
        screenCalibration: {
          ...session.screenCalibration,
          method: "card_template",
        },
      }),
    );
    expect(tunedNonIdle.state).toBe("measuring");
    expect(tunedNonIdle.screenCalibration.method).toBe("card_template");

    const template = runUpdater(
      (commit) => {
        const actions = buildScreenStageActions(commit, commit);
        actions.handleSwitchToTemplate();
      },
      session,
    );
    expect(template.calibrationId).toBe(session.calibrationId);

    const touchEdge = runUpdater(
      (commit) => {
        const actions = buildScreenStageActions(commit, commit);
        actions.handleApplyTouchCalibration(4, 4, true);
      },
      session,
    );
    expect(touchEdge.screenCalibration.confidence).toBe(0.72);
    const touchFlat = runUpdater(
      (commit) => {
        const actions = buildScreenStageActions(commit, commit);
        actions.handleApplyTouchCalibration(5, 5, false);
      },
      session,
    );
    expect(touchFlat.screenCalibration.confidence).toBe(0.92);
  });

  it("builds hand measurement actions for dominant hand and dimensions", () => {
    const session = makeSession();
    const dominant = runUpdater(
      (commit) => {
        const actions = buildHandMeasurementActions(commit, commit);
        actions.handleChangeDominantHand("left");
      },
      session,
    );
    expect(dominant.handMetrics.dominantHand).toBe("left");

    const palm = runUpdater(
      (commit) => {
        const actions = buildHandMeasurementActions(commit, commit);
        actions.handleUpdatePalmMm(88, 105);
      },
      session,
    );
    expect(palm.handMetrics.palm.widthMm).toBe(88);

    const fist = runUpdater(
      (commit) => {
        const actions = buildHandMeasurementActions(commit, commit);
        actions.handleUpdateFistMm(90, 92);
      },
      session,
    );
    expect(fist.handMetrics.fist.widthMm).toBe(90);

    const thumb = runUpdater(
      (commit) => {
        const actions = buildHandMeasurementActions(commit, commit);
        actions.handleUpdateThumbLengthMm(61);
      },
      session,
    );
    expect(thumb.handMetrics.thumb.lengthMm).toBe(61);
  });

  it("builds profile actions for label, secondary hand, lock, bias, reset, and import", () => {
    const session = makeSession();
    const labelled = runUpdater(
      (commit) => buildProfileActions(commit).handleUpdateLabel("Right Hand"),
      session,
    );
    expect(labelled.profileLabel).toBe("Right Hand");

    const withSecondary = runUpdater(
      (commit) => buildProfileActions(commit).handleToggleSecondaryHand(true),
      session,
    );
    expect(withSecondary.handMetrics.secondaryHandMetrics?.palm?.widthMm).toBeCloseTo(
      session.handMetrics.palm.widthMm - 1.5,
    );
    const withoutSecondary = runUpdater(
      (commit) => buildProfileActions(commit).handleToggleSecondaryHand(false),
      withSecondary,
    );
    expect(withoutSecondary.handMetrics.secondaryHandMetrics).toBeUndefined();

    const locked = runUpdater(
      (commit) => buildProfileActions(commit).handleToggleManualLock("thumb"),
      session,
    );
    expect(locked.handMetrics.thumb.manualLockOnMetric).toBe(true);

    const biased = runUpdater(
      (commit) => buildProfileActions(commit).handleAdjustBiasFactor(1.12, true),
      session,
    );
    expect(biased.optionalCorrections.biasFactor).toBe(1.12);
    expect(biased.optionalCorrections.enabled).toBe(true);

    const reset = runUpdater(
      (commit) => buildProfileActions(commit).handleResetProfile(),
      locked,
    );
    expect(reset.state).toBe("idle");

    const imported = { ...session, profileLabel: "Imported" };
    const importedResult = runUpdater(
      (commit) => buildProfileActions(commit).handleImportProfile(imported),
      session,
    );
    expect(importedResult).toBe(imported);
  });

  it("blocks saves on drift or temporary method", () => {
    const session = makeSession();
    const drifted = makeSession({
      screenCalibration: {
        ...session.screenCalibration,
        driftRatio: session.screenCalibration.maxDriftLockRatio + 0.01,
      },
    });
    expect(
      performCalibrationSave({
        session: drifted,
        history: [],
        insets: INSETS,
        nowIso: LATER,
      }),
    ).toEqual({ feedbackKey: "handCalibration.measurement.saveBlockedDrift" });

    const temporary = makeSession({
      screenCalibration: {
        ...session.screenCalibration,
        method: "non_standard_card",
      },
    });
    mockSaveStoredCalibrationState.mockReturnValue({
      saved: true,
      history: [temporary],
    });
    const tempResult = performCalibrationSave({
      session: temporary,
      history: [],
      insets: INSETS,
      nowIso: LATER,
    });
    expect(tempResult).toEqual({
      feedbackKey: "handCalibration.measurement.saveBlockedTemp",
    });
    expect(mockSaveStoredCalibrationState).toHaveBeenCalledWith(
      expect.objectContaining({ state: "idle" }),
      [],
      LATER,
    );
  });

  it("saves review sessions and reports persistence failures", () => {
    const reviewSession = makeSession({ state: "review" });
    mockSaveStoredCalibrationState.mockReturnValue({
      saved: true,
      history: [reviewSession],
    });
    const saved = performCalibrationSave({
      session: reviewSession,
      history: [],
      insets: INSETS,
      nowIso: LATER,
    });
    expect(saved.feedbackKey).toBe("handCalibration.measurement.savedToast");
    expect(saved.nextSession?.state).toBe("saved");
    expect(saved.nextHistory).toEqual([reviewSession]);
    expect(Array.isArray(saved.diagnostics)).toBe(true);

    mockSaveStoredCalibrationState.mockReturnValue({
      saved: false,
      history: [],
    });
    const failed = performCalibrationSave({
      session: reviewSession,
      history: [],
      insets: INSETS,
      nowIso: LATER,
    });
    expect(failed.feedbackKey).toBeNull();
    expect(failed.nextSession?.state).toBe("saved");
    expect(failed.nextHistory).toBeUndefined();
    expect(failed.diagnostics).toBeUndefined();
  });

  it("advances idle/calibrating/needs_recheck sessions before saving", () => {
    const evaluating = {
      saved: true,
      history: [],
    };
    mockSaveStoredCalibrationState.mockReturnValue(evaluating);

    const calibrating = makeSession({ state: "calibrating" });
    const calibratingResult = performCalibrationSave({
      session: calibrating,
      history: [],
      insets: INSETS,
      nowIso: LATER,
    });
    expect(calibratingResult.nextSession?.state).toBe("saved");

    const needsRecheck = makeSession({ state: "needs_recheck" });
    const needsRecheckResult = performCalibrationSave({
      session: needsRecheck,
      history: [],
      insets: INSETS,
      nowIso: LATER,
    });
    expect(needsRecheckResult.nextSession?.state).toBe("saved");
  });

  it("executes back navigation plans across local and cross-tab routes", () => {
    const navigation = {
      canGoBack: jest.fn(() => true),
      goBack: jest.fn(),
      dispatch: jest.fn(),
    };

    mockResolveBackPlan.mockReturnValue({ type: "pop_local_stack" });
    executeBackNavigationPlan({ navigation, currentRoute: "route-a" });
    expect(navigation.goBack).toHaveBeenCalled();
    expect(mockPopVisitedRoute).toHaveBeenCalledWith("route-a");

    navigation.canGoBack.mockReturnValue(false);
    mockRouterCanGoBack.mockReturnValue(true);
    executeBackNavigationPlan({ navigation, currentRoute: "route-b" });
    expect(mockRouterBack).toHaveBeenCalled();

    navigation.canGoBack.mockReturnValue(true);
    mockResolveBackPlan.mockReturnValue({
      type: "cross_tab_navigate",
      popLocalStack: true,
      target: "/(auth)/(tabs)/(profile)",
    });
    executeBackNavigationPlan({ navigation, currentRoute: "route-c" });
    expect(navigation.dispatch).toHaveBeenCalledWith({ type: "POP_TO_TOP" });
    expect(mockRouterNavigate).toHaveBeenCalledWith("/(auth)/(tabs)/(profile)");

    const noDispatchNavigation = { canGoBack: () => true, goBack: jest.fn() };
    executeBackNavigationPlan({
      navigation: noDispatchNavigation,
      currentRoute: "route-d",
    });
    expect(mockRouterNavigate).toHaveBeenCalledTimes(2);

    mockResolveBackPlan.mockReturnValue({
      type: "cross_tab_navigate",
      popLocalStack: false,
      target: "/(auth)/(tabs)/(home)",
    });
    const dispatch = jest.fn();
    executeBackNavigationPlan({
      navigation: { canGoBack: () => true, dispatch },
      currentRoute: "route-e",
    });
    expect(dispatch).not.toHaveBeenCalled();
    expect(mockRouterNavigate).toHaveBeenCalledWith("/(auth)/(tabs)/(home)");

    mockResolveBackPlan.mockReturnValue({ type: "router_back" });
    executeBackNavigationPlan({ navigation: {}, currentRoute: null });
    expect(mockRouterBack).toHaveBeenCalledTimes(2);

    mockResolveBackPlan.mockReturnValue({
      type: "replace_fallback",
      target: "/(auth)/(tabs)/(profile)",
    });
    executeBackNavigationPlan({ navigation: {}, currentRoute: null });
    expect(mockRouterReplace).toHaveBeenCalledWith("/(auth)/(tabs)/(profile)");
  });

  it("passes only a consumed jump-intent origin into the back plan and drops stale params", () => {
    const capturedInputs: Record<string, unknown>[] = [];
    mockResolveBackPlan.mockImplementation((input: Record<string, unknown>) => {
      capturedInputs.push(input);
      return { type: "pop_local_stack" };
    });
    const origin = "/(auth)/(tabs)/(home)";
    const destination = "/(auth)/(tabs)/(profile)/handCalibration";

    resetJumpIntentState();
    registerJumpIntent(origin, destination);
    noteRoutePathnameChanged(destination);
    executeBackNavigationPlan({
      navigation: { canGoBack: () => true, goBack: jest.fn() },
      currentRoute: destination,
      returnToParam: origin,
    });
    expect(capturedInputs.at(-1)?.returnToParam).toBe(origin);

    // Manual revisit later with the same lingering param: consumed intent is
    // gone, so the plan must not receive the stale origin.
    registerJumpIntent(origin, destination);
    noteRoutePathnameChanged("/(auth)/(tabs)/(home)");
    noteRoutePathnameChanged(destination);
    executeBackNavigationPlan({
      navigation: { canGoBack: () => true, goBack: jest.fn() },
      currentRoute: destination,
      returnToParam: origin,
    });
    expect(capturedInputs.at(-1)?.returnToParam).toBeUndefined();
    resetJumpIntentState();
  });

  it("updates safe area insets only when they changed", () => {
    const session = makeSession({
      screenCalibration: {
        ...makeSession().screenCalibration,
        safeAreaInsets: INSETS,
      },
    });
    expect(withUpdatedInsets(session, INSETS)).toBe(session);
    const changed = withUpdatedInsets(session, {
      ...INSETS,
      bottom: 30,
    });
    expect(changed.screenCalibration.safeAreaInsets).toEqual({
      ...INSETS,
      bottom: 30,
    });
    expect(session.screenCalibration.safeAreaInsets.bottom).toBe(12);
  });
});
