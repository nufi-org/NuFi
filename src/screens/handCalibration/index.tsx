import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import {
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import {
  router,
  useGlobalSearchParams,
  useLocalSearchParams,
  useNavigation,
  useSegments,
  type Href,
} from "expo-router";
import {
  buildRouteHref,
  popVisitedRoute,
  resolveBackPlan,
} from "@/src/utils/navigation/routeOrigin";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import {
  FocusHighlight,
  FocusHighlightProvider,
} from "@/src/components/FocusHighlight";
import {
  getFirstParam,
  resolveHandCalibrationFocusSection,
} from "@/src/utils/navigation/focusTarget";
import Storage from "@/src/storage";
import type {
  HandCalibrationSession,
  UndoSnapshot,
} from "@/src/types/handCalibration";
import {
  applyScreenCalibrationUpdate,
  applyUndoStep,
  buildPlatformStorageCandidates,
  canExportAsMultiProfileReference,
  clearHandCalibrationStorage,
  computeAspectRatioCheck,
  computeBlockChecksums,
  computeCardFitToleranceMm,
  computeHandSilhouetteMetrics,
  createDefaultHandCalibrationSession,
  createScaleWatcher,
  evaluateConsistencyWarning,
  evaluateSoftExpiry,
  loadHandCalibrationSession,
  pushUndoSnapshot,
  resolveStorageFallback,
  rotateSessionOrientation,
  runCalibrationSelfDiagnostics,
  saveHandCalibrationSession,
  setSessionBiasFactor,
  shouldUseSplitMode,
  switchToTemplatePreservingDraft,
  transitionSessionState,
  tuneCardWidthByMm,
  updateSessionBrowserZoom,
  updateSessionPalmMetric,
  updateSessionSecondaryHandMetrics,
  type DiagnosticCheckItem,
  type ResizableHandShapeKind,
} from "@/src/utils/handCalibration";
import { CardCalibrationStage } from "./CardCalibrationStage";
import { HandMeasurementStage } from "./HandMeasurementStage";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { ProfileAndShadowPanel } from "./ProfileAndShadowPanel";

type GuidedStep = "screen" | "hand" | "palm" | "fist" | "thumb" | "review";
type SettingsSubTab = "profile" | "diagnostics";

const GUIDED_STEPS: readonly GuidedStep[] = [
  "screen",
  "hand",
  "palm",
  "fist",
  "thumb",
  "review",
];

const resolvedStorage = resolveStorageFallback(
  buildPlatformStorageCandidates({
    isWeb: Platform.OS === "web",
    storageKey: "HAND_CALIBRATION_STATE",
    mmkvDriver: {
      getItem: () => Storage.getItem("HAND_CALIBRATION_STATE"),
      setItem: (value: string) => Storage.setItem("HAND_CALIBRATION_STATE", value),
      removeItem: () => Storage.removeItem("HAND_CALIBRATION_STATE"),
    },
  }),
);
const storageDriver = resolvedStorage.driver;

export const HandCalibrationScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation();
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
  const returnToParam = localParams.returnTo ?? globalParams.returnTo;
  const resolvedFocusSection = resolveHandCalibrationFocusSection(
    localParams.focusSection,
  );
  const resolvedFocusNonce = getFirstParam(localParams.focusTs) ?? null;
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);
  const { colorScheme } = useColorScheme();
  const isRtl = i18n.dir() === "rtl";
  const isDark = colorScheme === "dark";
  const insets = useSafeAreaInsets();
  const windowDims = useWindowDimensions();
  const splitMode = shouldUseSplitMode(windowDims.width, windowDims.height);

  const initialLoaded = useMemo(
    () =>
      loadHandCalibrationSession(storageDriver, {
        nowIso: new Date().toISOString(),
        fallbackProfileLabel: "Default Profile",
      }),
    [],
  );

  const [session, setSession] = useState<HandCalibrationSession>(
    initialLoaded.session,
  );
  const [history, setHistory] = useState<HandCalibrationSession[]>(
    initialLoaded.history,
  );
  const [undoStack, setUndoStack] = useState<UndoSnapshot[]>([]);
  const [step, setStep] = useState<GuidedStep>("screen");
  const [showSettings, setShowSettings] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsSubTab>("profile");
  const [feedbackKey, setFeedbackKey] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<DiagnosticCheckItem[]>(() =>
    runCalibrationSelfDiagnostics(
      initialLoaded.session,
      new Date().toISOString(),
    ),
  );

  const sessionRef = useRef(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  const gestureUndoCapturedRef = useRef(false);

  const handleGestureStart = useCallback(() => {
    if (gestureUndoCapturedRef.current) return;
    gestureUndoCapturedRef.current = true;
    setFeedbackKey(null);
    setUndoStack((stack) => pushUndoSnapshot(stack, sessionRef.current));
  }, []);

  const handleGestureEnd = useCallback(() => {
    gestureUndoCapturedRef.current = false;
  }, []);

  const commitContinuousChange = useCallback(
    (
      updater: (
        prev: HandCalibrationSession,
        nowIso: string,
      ) => HandCalibrationSession,
    ) => {
      setFeedbackKey(null);
      const nowIso = new Date().toISOString();
      setSession((prev) => {
        // Fallback: capture one undo snapshot if caller didn't invoke handleGestureStart
        if (!gestureUndoCapturedRef.current) {
          setUndoStack((stack) => pushUndoSnapshot(stack, prev));
        }
        return updater(prev, nowIso);
      });
    },
    [],
  );

  const sessionWithInsets = useMemo<HandCalibrationSession>(() => {
    const prevInsets = session.screenCalibration.safeAreaInsets;
    if (
      prevInsets.top === insets.top &&
      prevInsets.right === insets.right &&
      prevInsets.bottom === insets.bottom &&
      prevInsets.left === insets.left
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
  }, [session, insets.top, insets.right, insets.bottom, insets.left]);

  // Unified generationId scale watcher (VisualViewport + matchMedia + debounced resize / Dimensions)
  useEffect(() => {
    const handle = createScaleWatcher(
      (snap) => {
        const nowIso = new Date().toISOString();
        setSession((prev) => {
          let next = prev;
          if (snap.zoomChanged) {
            next = updateSessionBrowserZoom(next, snap.browserZoom, nowIso);
          }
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
      { initialGenerationId: sessionRef.current.screenCalibration.generationId },
    );
    return () => handle.dispose();
  }, []);

  const commitChange = useCallback(
    (updater: (prev: HandCalibrationSession, nowIso: string) => HandCalibrationSession) => {
      setFeedbackKey(null);
      const nowIso = new Date().toISOString();
      setSession((prev) => {
        setUndoStack((stack) => pushUndoSnapshot(stack, prev));
        return updater(prev, nowIso);
      });
    },
    [],
  );

  const handleUndo = useCallback(() => {
    setFeedbackKey(null);
    const nowIso = new Date().toISOString();
    setUndoStack((prevStack) => {
      const result = applyUndoStep(sessionRef.current, prevStack, nowIso);
      if (result.applied) {
        setSession(result.session);
      }
      return result.undoStack;
    });
  }, []);

  const handleApplySilhouetteScale = useCallback(
    (scale: number) => {
      const derived = computeHandSilhouetteMetrics(scale);
      commitContinuousChange((prev, nowIso) => {
        const source: "device_estimate" | "card_calibration" =
          prev.screenCalibration.method === "device"
            ? "device_estimate"
            : "card_calibration";
        // Respect manualLockOnMetric: never overwrite manually locked metrics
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
        const nextHandMetrics = {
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
        const warning = evaluateConsistencyWarning(nextHandMetrics);
        if (warning) {
          nextHandMetrics.consistencyWarning = warning;
        } else {
          delete nextHandMetrics.consistencyWarning;
        }
        const next = {
          ...withPalm,
          handMetrics: nextHandMetrics,
          updatedAt: nowIso,
        };
        return {
          ...next,
          blockChecksums: computeBlockChecksums(next),
        };
      });
    },
    [commitContinuousChange],
  );

  const handleApplyShapeScale = useCallback(
    (shapeKind: ResizableHandShapeKind, scale: number) => {
      if (shapeKind === "hand") {
        handleApplySilhouetteScale(scale);
        return;
      }
      const derived = computeHandSilhouetteMetrics(scale);
      commitContinuousChange((prev, nowIso) => {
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

        const nextHandMetrics = {
          ...prev.handMetrics,
          ...(shapeKind === "fist"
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
              }),
        };
        const warning = evaluateConsistencyWarning(nextHandMetrics);
        if (warning) {
          nextHandMetrics.consistencyWarning = warning;
        } else {
          delete nextHandMetrics.consistencyWarning;
        }
        const next = {
          ...prev,
          handMetrics: nextHandMetrics,
          updatedAt: nowIso,
        };
        return {
          ...next,
          blockChecksums: computeBlockChecksums(next),
        };
      });
    },
    [commitContinuousChange, handleApplySilhouetteScale],
  );

  const handleSave = useCallback(() => {
    const nowIso = new Date().toISOString();
    let candidate = applyScreenCalibrationUpdate(
      sessionRef.current,
      {
        safeAreaInsets: {
          top: insets.top,
          right: insets.right,
          bottom: insets.bottom,
          left: insets.left,
        },
      },
      nowIso,
    );

    if (
      candidate.screenCalibration.driftRatio >=
      candidate.screenCalibration.maxDriftLockRatio
    ) {
      setFeedbackKey("handCalibration.measurement.saveBlockedDrift");
      return;
    }

    if (!canExportAsMultiProfileReference(candidate)) {
      setFeedbackKey("handCalibration.measurement.saveBlockedTemp");
      saveHandCalibrationSession(storageDriver, candidate, history, { nowIso });
      return;
    }

    if (candidate.state === "idle" || candidate.state === "calibrating") {
      candidate = transitionSessionState(candidate, "measuring", nowIso).session;
    }
    if (candidate.state === "measuring" || candidate.state === "needs_recheck") {
      candidate = transitionSessionState(candidate, "review", nowIso).session;
    }
    const savedTransition = transitionSessionState(candidate, "saved", nowIso);
    if (!savedTransition.transitioned && savedTransition.rejectedReason === "drift_locked") {
      setSession(savedTransition.session);
      setFeedbackKey("handCalibration.measurement.saveBlockedDrift");
      return;
    }

    const res = saveHandCalibrationSession(
      storageDriver,
      savedTransition.session,
      history,
      { nowIso },
    );
    setSession(savedTransition.session);
    if (res.saved) {
      setHistory(res.history);
      setDiagnostics(
        runCalibrationSelfDiagnostics(savedTransition.session, nowIso),
      );
      setFeedbackKey("handCalibration.measurement.savedToast");
    }
  }, [history, insets.top, insets.right, insets.bottom, insets.left]);

  const softExpiry = useMemo(
    () => evaluateSoftExpiry(session, session.updatedAt),
    [session],
  );
  const needsRecheck =
    session.state === "needs_recheck" ||
    session.state === "partial_recovery" ||
    softExpiry.softExpired;

  const backIcon = isRtl ? "chevron-forward" : "chevron-back";
  const nextArrowIcon = isRtl ? "arrow-back" : "arrow-forward";

  const currentStepIndex = GUIDED_STEPS.indexOf(step);

  const handlePrimaryCta = () => {
    if (step === "review") {
      handleSave();
      return;
    }
    const nextStep = GUIDED_STEPS[currentStepIndex + 1];
    if (!nextStep) return;
    setStep(nextStep);
    const nowIso = new Date().toISOString();
    if (nextStep === "hand" || nextStep === "palm" || nextStep === "fist" || nextStep === "thumb") {
      setSession((prev) =>
        prev.state === "idle" || prev.state === "calibrating"
          ? transitionSessionState(prev, "measuring", nowIso).session
          : prev,
      );
    } else if (nextStep === "review") {
      setSession((prev) =>
        prev.state === "measuring"
          ? transitionSessionState(prev, "review", nowIso).session
          : prev,
      );
    }
  };

  const primaryCtaLabel =
    step === "screen"
      ? t("handCalibration.flow.nextToHand")
      : step === "thumb"
        ? t("handCalibration.flow.nextToReview")
        : step === "review"
          ? t("handCalibration.flow.saveCalibration")
          : t("handCalibration.flow.nextStep");

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      className="flex-1 bg-white dark:bg-black"
    >
      {/* Calm minimal header: Back + Title + Single Advanced Settings Toggle */}
      <View className="flex-row items-center justify-between border-b border-neutral-200 px-3 py-2 dark:border-neutral-800">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            showSettings
              ? t("handCalibration.flow.closeSettings")
              : t("handCalibration.common.back")
          }
          onPress={() => {
            if (showSettings) {
              setShowSettings(false);
              return;
            }
            const localCanGoBack = Boolean(
              navigation &&
                typeof navigation.canGoBack === "function" &&
                navigation.canGoBack(),
            );
            const plan = resolveBackPlan({
              currentRoute,
              returnToParam,
              localStackCanGoBack: localCanGoBack,
              routerCanGoBack:
                typeof router.canGoBack === "function"
                  ? router.canGoBack()
                  : false,
              fallbackRoute: "/(auth)/(tabs)/(profile)",
            });
            popVisitedRoute(currentRoute);

            if (plan.type === "pop_local_stack") {
              if (localCanGoBack) {
                navigation.goBack();
                return;
              }
              router.back();
              return;
            }

            if (plan.type === "cross_tab_navigate") {
              if (
                plan.popLocalStack &&
                localCanGoBack &&
                typeof navigation.dispatch === "function"
              ) {
                navigation.dispatch({ type: "POP_TO_TOP" });
              }
              router.navigate(plan.target as Href);
              return;
            }

            if (plan.type === "router_back") {
              router.back();
              return;
            }

            router.replace(plan.target as Href);
          }}
          className="min-h-[44px] min-w-[44px] items-center justify-center rounded-xl"
        >
          <Ionicons
            name={showSettings ? "close" : backIcon}
            size={22}
            color={isDark ? "#f5f5f5" : "#171717"}
          />
        </Pressable>

        <View className="flex-1 items-center px-2">
          <Text
            numberOfLines={1}
            className="text-base font-semibold text-neutral-900 dark:text-neutral-100"
          >
            {showSettings
              ? t("handCalibration.flow.settingsTitle")
              : t("handCalibration.screenTitle")}
          </Text>
          {!showSettings ? (
            <Text
              numberOfLines={1}
              className="text-[11px] text-neutral-500 dark:text-neutral-400"
            >
              {t(`handCalibration.states.${session.state}`)}
            </Text>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("handCalibration.flow.openSettings")}
          onPress={() => {
            if (!showSettings) {
              setDiagnostics(
                runCalibrationSelfDiagnostics(
                  sessionRef.current,
                  new Date().toISOString(),
                ),
              );
            }
            setShowSettings((prev) => !prev);
          }}
          className={`min-h-[44px] min-w-[44px] items-center justify-center rounded-xl ${
            showSettings ? "bg-neutral-100 dark:bg-neutral-900" : ""
          }`}
        >
          <Ionicons
            name="options-outline"
            size={21}
            color={isDark ? "#f5f5f5" : "#171717"}
          />
        </Pressable>
      </View>

      {/* Main content area — compact horizontal padding gives phone stages maximum canvas width */}
      <ScrollView
        ref={scrollViewRef}
        contentContainerStyle={{
          paddingHorizontal: splitMode ? 8 : 12,
          paddingTop: 12,
          paddingBottom: showSettings ? Math.max(28, insets.bottom + 20) : 20,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <FocusHighlightProvider
          scrollViewRef={scrollViewRef}
          contentRef={contentRef}
          targetId={resolvedFocusSection ?? null}
          targetNonce={resolvedFocusNonce}
        >
        <View ref={contentRef} collapsable={false} style={{ gap: 14 }}>
        {showSettings ? (
          /* PROGRESSIVE DISCLOSURE VIEW: Profile, Export/Import, Shadow Mode & Diagnostics */
          <View className="gap-4">
            <View className="flex-row gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-900">
              {(["profile", "diagnostics"] as const).map((tab) => {
                const active = settingsTab === tab;
                return (
                  <Pressable
                    key={tab}
                    accessibilityRole="button"
                    onPress={() => {
                      setSettingsTab(tab);
                      if (tab === "diagnostics") {
                        setDiagnostics(
                          runCalibrationSelfDiagnostics(
                            sessionRef.current,
                            new Date().toISOString(),
                          ),
                        );
                      }
                    }}
                    className={`min-h-[44px] flex-1 items-center justify-center rounded-lg px-2 ${
                      active ? "bg-white dark:bg-neutral-800" : ""
                    }`}
                  >
                    <Text
                      className={`text-xs font-semibold ${
                        active
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-neutral-600 dark:text-neutral-400"
                      }`}
                    >
                      {t(`handCalibration.tabs.${tab}`)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {settingsTab === "profile" ? (
              <ProfileAndShadowPanel
                session={sessionWithInsets}
                baselineSession={initialLoaded.session}
                storageTier={resolvedStorage.activeTier}
                onUpdateLabel={(nextLabel) =>
                  commitChange((prev, nowIso) => ({
                    ...prev,
                    profileLabel: nextLabel,
                    updatedAt: nowIso,
                  }))
                }
                onChangeDominantHand={(nextHand) =>
                  commitChange((prev, nowIso) => {
                    const next = {
                      ...prev,
                      handMetrics: {
                        ...prev.handMetrics,
                        dominantHand: nextHand,
                      },
                      updatedAt: nowIso,
                    };
                    return {
                      ...next,
                      blockChecksums: computeBlockChecksums(next),
                    };
                  })
                }
                onToggleSecondaryHand={(add) =>
                  commitChange((prev, nowIso) =>
                    updateSessionSecondaryHandMetrics(
                      prev,
                      add
                        ? {
                            palm: {
                              ...prev.handMetrics.palm,
                              widthMm: Math.max(
                                30,
                                Math.round(
                                  (prev.handMetrics.palm.widthMm - 1.5) * 10,
                                ) / 10,
                              ),
                              measuredAt: nowIso,
                            },
                          }
                        : undefined,
                      nowIso,
                    ),
                  )
                }
                onToggleManualLock={(metric) =>
                  commitChange((prev, nowIso) => {
                    const target = prev.handMetrics[metric];
                    const nextMetrics = {
                      ...prev.handMetrics,
                      [metric]: {
                        ...target,
                        manualLockOnMetric: !target.manualLockOnMetric,
                      },
                    };
                    const next = {
                      ...prev,
                      handMetrics: nextMetrics,
                      updatedAt: nowIso,
                    };
                    return {
                      ...next,
                      blockChecksums: computeBlockChecksums(next),
                    };
                  })
                }
                onAdjustBiasFactor={(nextBias, enabled) =>
                  commitChange((prev, nowIso) =>
                    setSessionBiasFactor(prev, nextBias, enabled, nowIso),
                  )
                }
                onResetProfile={() =>
                  commitChange((prev, nowIso) =>
                    createDefaultHandCalibrationSession({
                      calibrationId: prev.calibrationId,
                      profileLabel: prev.profileLabel,
                      nowIso,
                    }),
                  )
                }
                onImportProfile={(imported) => commitChange(() => imported)}
                onDeleteProfile={() => {
                  clearHandCalibrationStorage(storageDriver);
                  const nowIso = new Date().toISOString();
                  const fresh = createDefaultHandCalibrationSession({
                    calibrationId: `cal_${Date.now().toString(36)}`,
                    profileLabel: "Default Profile",
                    nowIso,
                  });
                  setHistory([]);
                  setUndoStack([]);
                  setSession(fresh);
                }}
              />
            ) : (
              <DiagnosticsPanel
                items={diagnostics}
                onRun={() =>
                  setDiagnostics(
                    runCalibrationSelfDiagnostics(
                      sessionRef.current,
                      new Date().toISOString(),
                    ),
                  )
                }
              />
            )}
          </View>
        ) : (
          /* GUIDED 3-STEP FLOW: Minimal choices, calm pacing, clear hierarchy */
          <>
            {/* Segmented 6-step linear progress indicator (prevents cramped labels on narrow phones) */}
            <View className="gap-1.5">
              <View className="flex-row items-center gap-1.5">
                {GUIDED_STEPS.map((s, idx) => {
                  const active = idx === currentStepIndex;
                  const done = idx < currentStepIndex;
                  return (
                    <Pressable
                      key={s}
                      accessibilityRole="button"
                      accessibilityLabel={t(`handCalibration.flow.steps.${s}`)}
                      onPress={() => setStep(s)}
                      className="min-h-[28px] flex-1 justify-center"
                    >
                      <View
                        className={`h-2 w-full rounded-full ${
                          active
                            ? "bg-emerald-600"
                            : done
                              ? "bg-emerald-400 dark:bg-emerald-700"
                              : "bg-neutral-200 dark:bg-neutral-800"
                        }`}
                      />
                    </Pressable>
                  );
                })}
              </View>
              <View className="flex-row items-center justify-between px-0.5">
                <Text className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  {t(`handCalibration.flow.steps.${step}`)}
                </Text>
                <Text
                  className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400"
                  style={{ fontVariant: ["tabular-nums"] }}
                >
                  {t("handCalibration.flow.stepCounter", {
                    current: currentStepIndex + 1,
                    total: GUIDED_STEPS.length,
                  })}
                </Text>
              </View>
            </View>

            {feedbackKey ? (
              <View className="flex-row items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 dark:border-emerald-800/50 dark:bg-emerald-950/30">
                <Ionicons
                  name="checkmark-circle-outline"
                  size={18}
                  color={isDark ? "#34d399" : "#059669"}
                />
                <Text className="flex-1 text-xs font-medium text-emerald-800 dark:text-emerald-300">
                  {t(feedbackKey)}
                </Text>
              </View>
            ) : null}

            <FocusHighlight id="hand-portion-stage" borderRadius={16}>
            {/* STEP 1: Screen Scale Calibration */}
            {step === "screen" ? (
              <CardCalibrationStage
                session={sessionWithInsets}
                splitMode={splitMode}
                canUndo={undoStack.length > 0}
                onUndo={handleUndo}
                onSelectMethod={(method) =>
                  commitChange((prev, nowIso) => {
                    const updated = applyScreenCalibrationUpdate(
                      prev,
                      {
                        method,
                        confidence:
                          method === "device"
                            ? 0.55
                            : method === "non_standard_card"
                              ? 0.68
                              : 0.9,
                        verifiedAt: nowIso,
                      },
                      nowIso,
                    );
                    return updated.state === "idle"
                      ? transitionSessionState(updated, "calibrating", nowIso)
                          .session
                      : updated;
                  })
                }
                onTogglePivotLock={() =>
                  commitChange((prev, nowIso) =>
                    applyScreenCalibrationUpdate(
                      prev,
                      { pivotLock: !prev.screenCalibration.pivotLock },
                      nowIso,
                    ),
                  )
                }
                onRotate90={() =>
                  commitChange((prev, nowIso) => {
                    const nextDeg =
                      prev.screenCalibration.orientationDeg === 0 ? 90 : 0;
                    const rotated = rotateSessionOrientation(
                      prev,
                      nextDeg,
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
                  })
                }
                onTuneCardMm={(deltaMm, aspectLock) =>
                  commitContinuousChange((prev, nowIso) => {
                    let next = tuneCardWidthByMm(prev, deltaMm, aspectLock, nowIso);
                    // Mental-model fix: manually matching the card promotes device fallback to card_template
                    if (next.screenCalibration.method === "device") {
                      next = applyScreenCalibrationUpdate(
                        next,
                        {
                          method: "card_template",
                          confidence: 0.9,
                          verifiedAt: nowIso,
                        },
                        nowIso,
                      );
                    }
                    if (next.state === "idle") {
                      next = transitionSessionState(next, "calibrating", nowIso).session;
                    }
                    return next;
                  })
                }
                onGestureStart={handleGestureStart}
                onGestureEnd={handleGestureEnd}
                onSwitchToTemplate={() =>
                  commitChange((prev, nowIso) =>
                    switchToTemplatePreservingDraft(prev, nowIso),
                  )
                }
                onApplyTouchCalibration={(pxPerMmX, pxPerMmY, edgeBowFlag) =>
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
                  })
                }
              />
            ) : null}

            {/* STEPS 2–5: Full Hand, Palm, Fist, Thumb (each a direct resizable visual shape) */}
            {step === "hand" ||
            step === "palm" ||
            step === "fist" ||
            step === "thumb" ? (
              <HandMeasurementStage
                session={session}
                splitMode={splitMode}
                shapeKind={step}
                canUndo={undoStack.length > 0}
                onUndo={handleUndo}
                onApplySilhouetteScale={handleApplySilhouetteScale}
                onApplyShapeScale={handleApplyShapeScale}
                onGestureStart={handleGestureStart}
                onGestureEnd={handleGestureEnd}
                onQuickToggleHand={(nextHand) =>
                  commitChange((prev, nowIso) => {
                    const next = {
                      ...prev,
                      handMetrics: {
                        ...prev.handMetrics,
                        dominantHand: nextHand,
                      },
                      updatedAt: nowIso,
                    };
                    return {
                      ...next,
                      blockChecksums: computeBlockChecksums(next),
                    };
                  })
                }
                onUpdatePalmMm={(widthMm, lengthMm) =>
                  commitContinuousChange((prev, nowIso) =>
                    updateSessionPalmMetric(
                      prev,
                      {
                        widthMm,
                        lengthMm,
                        areaMm2: Math.round(widthMm * lengthMm),
                        source:
                          prev.screenCalibration.method === "device"
                            ? "device_estimate"
                            : "card_calibration",
                      },
                      nowIso,
                    ),
                  )
                }
                onUpdateFistMm={(widthMm, lengthMm) =>
                  commitContinuousChange((prev, nowIso) => {
                    const nextHandMetrics = {
                      ...prev.handMetrics,
                      fist: {
                        ...prev.handMetrics.fist,
                        widthMm,
                        lengthMm,
                        areaMm2: Math.round(widthMm * lengthMm),
                        measuredAt: nowIso,
                      },
                    };
                    const warning = evaluateConsistencyWarning(nextHandMetrics);
                    if (warning) {
                      nextHandMetrics.consistencyWarning = warning;
                    } else {
                      delete nextHandMetrics.consistencyWarning;
                    }
                    const next = {
                      ...prev,
                      handMetrics: nextHandMetrics,
                      updatedAt: nowIso,
                    };
                    return {
                      ...next,
                      blockChecksums: computeBlockChecksums(next),
                    };
                  })
                }
                onUpdateThumbLengthMm={(lengthMm) =>
                  commitContinuousChange((prev, nowIso) => {
                    const nextHandMetrics = {
                      ...prev.handMetrics,
                      thumb: {
                        ...prev.handMetrics.thumb,
                        lengthMm,
                        areaMm2: Math.round(
                          prev.handMetrics.thumb.widthMm * lengthMm,
                        ),
                        measuredAt: nowIso,
                      },
                    };
                    const warning = evaluateConsistencyWarning(nextHandMetrics);
                    if (warning) {
                      nextHandMetrics.consistencyWarning = warning;
                    } else {
                      delete nextHandMetrics.consistencyWarning;
                    }
                    const next = {
                      ...prev,
                      handMetrics: nextHandMetrics,
                      updatedAt: nowIso,
                    };
                    return {
                      ...next,
                      blockChecksums: computeBlockChecksums(next),
                    };
                  })
                }
              />
            ) : null}
            </FocusHighlight>

            {/* STEP 3: Calm Review & Save Summary */}
            {step === "review" ? (
              <View className="gap-4">
                <View
                  className={`gap-1.5 rounded-2xl border p-4 ${
                    needsRecheck
                      ? "border-amber-200 bg-amber-50 dark:border-amber-800/50 dark:bg-amber-950/30"
                      : "border-emerald-200 bg-emerald-50 dark:border-emerald-800/50 dark:bg-emerald-950/30"
                  }`}
                >
                  <View className="flex-row items-center gap-2">
                    <Ionicons
                      name={
                        needsRecheck
                          ? "alert-circle-outline"
                          : "checkmark-circle-outline"
                      }
                      size={20}
                      color={
                        needsRecheck
                          ? isDark
                            ? "#fbbf24"
                            : "#b45309"
                          : isDark
                            ? "#34d399"
                            : "#059669"
                      }
                    />
                    <Text
                      className={`text-sm font-semibold ${
                        needsRecheck
                          ? "text-amber-800 dark:text-amber-300"
                          : "text-emerald-800 dark:text-emerald-300"
                      }`}
                    >
                      {t(
                        needsRecheck
                          ? "handCalibration.profile.needsRecalibrationStatus"
                          : "handCalibration.flow.reviewReadyTitle",
                      )}
                    </Text>
                  </View>
                  <Text className="text-xs text-neutral-700 dark:text-neutral-300">
                    {t("handCalibration.flow.reviewSummaryHint")}
                  </Text>
                </View>

                <View className="divide-y divide-neutral-200 rounded-2xl border border-neutral-200 bg-white dark:divide-neutral-800 dark:border-neutral-800 dark:bg-neutral-900">
                  <SummaryRow
                    label={t("handCalibration.measurement.steps.palm")}
                    value={t("handCalibration.calibration.cardSizeReadout", {
                      w: session.handMetrics.palm.widthMm.toFixed(1),
                      h: session.handMetrics.palm.lengthMm.toFixed(1),
                    })}
                  />
                  <SummaryRow
                    label={t("handCalibration.measurement.steps.fist")}
                    value={t("handCalibration.calibration.cardSizeReadout", {
                      w: session.handMetrics.fist.widthMm.toFixed(1),
                      h: session.handMetrics.fist.lengthMm.toFixed(1),
                    })}
                  />
                  <SummaryRow
                    label={t("handCalibration.measurement.steps.thumb")}
                    value={t("handCalibration.measurement.mmValue", {
                      val: session.handMetrics.thumb.lengthMm.toFixed(1),
                    })}
                  />
                  <SummaryRow
                    label={t("handCalibration.measurement.steps.cuppedHand")}
                    value={`${session.handMetrics.cuppedHand.lowerMm.toFixed(0)}–${session.handMetrics.cuppedHand.upperMm.toFixed(0)} ${t("handCalibration.common.unitsMm")}`}
                    emphasize
                  />
                  <SummaryRow
                    label={t("handCalibration.flow.screenMethodLabel")}
                    value={t(
                      `handCalibration.methods.${session.screenCalibration.method}`,
                    )}
                  />
                </View>

                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    setSettingsTab("profile");
                    setShowSettings(true);
                  }}
                  className="min-h-[44px] flex-row items-center justify-center gap-2 rounded-xl border border-neutral-300 px-4 dark:border-neutral-700"
                >
                  <Ionicons
                    name="options-outline"
                    size={16}
                    color={isDark ? "#d4d4d4" : "#404040"}
                  />
                  <Text className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                    {t("handCalibration.flow.openAdvancedProfile")}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </>
        )}
        </View>
        </FocusHighlightProvider>
      </ScrollView>

      {/* Single Dominant Primary CTA pinned cleanly at bottom (Fitts's Law) */}
      {!showSettings ? (
        <View
          style={{ paddingBottom: Math.max(12, insets.bottom + 8) }}
          className="border-t border-neutral-200 bg-white px-4 pt-3 dark:border-neutral-800 dark:bg-black"
        >
          <View className="flex-row gap-2">
            {currentStepIndex > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("handCalibration.common.back")}
                onPress={() => setStep(GUIDED_STEPS[currentStepIndex - 1])}
                className="min-h-[50px] min-w-[50px] items-center justify-center rounded-xl border border-neutral-300 dark:border-neutral-700"
              >
                <Ionicons
                  name={backIcon}
                  size={20}
                  color={isDark ? "#f5f5f5" : "#171717"}
                />
              </Pressable>
            ) : null}

            <Pressable
              accessibilityRole="button"
              onPress={handlePrimaryCta}
              className="min-h-[50px] flex-1 flex-row items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5"
            >
              <Text className="text-sm font-semibold text-white">
                {primaryCtaLabel}
              </Text>
              {step !== "review" ? (
                <Ionicons name={nextArrowIcon} size={18} color="#ffffff" />
              ) : (
                <Ionicons name="checkmark" size={18} color="#ffffff" />
              )}
            </Pressable>
          </View>
        </View>
      ) : null}
    </SafeAreaView>
  );
};

const SummaryRow: React.FC<{
  label: string;
  value: string;
  emphasize?: boolean;
}> = ({ label, value, emphasize }) => (
  <View className="flex-row items-center justify-between px-4 py-3">
    <Text className="text-xs font-medium text-neutral-600 dark:text-neutral-400">
      {label}
    </Text>
    <Text
      className={`text-xs font-semibold ${
        emphasize
          ? "text-emerald-700 dark:text-emerald-400"
          : "text-neutral-900 dark:text-neutral-100"
      }`}
      style={{ fontVariant: ["tabular-nums"] }}
    >
      {value}
    </Text>
  </View>
);

export default HandCalibrationScreen;
