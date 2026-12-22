import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import Storage from "@/src/storage";
import type {
  HandCalibrationSession,
  UndoSnapshot,
} from "@/src/types/handCalibration";
import {
  applyScreenCalibrationUpdate,
  applyUndoStep,
  canExportAsMultiProfileReference,
  clearHandCalibrationStorage,
  computeAspectRatioCheck,
  computeCardFitToleranceMm,
  computeBlockChecksums,
  createDefaultHandCalibrationSession,
  createLocalStorageDriver,
  createScaleWatcher,
  evaluateConsistencyWarning,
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
} from "@/src/utils/handCalibration";
import { CardCalibrationStage } from "./CardCalibrationStage";
import { HandMeasurementStage } from "./HandMeasurementStage";
import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { ProfileAndShadowPanel } from "./ProfileAndShadowPanel";

type ActiveTab = "screen" | "measure" | "profile" | "diagnostics";

const resolvedStorage = resolveStorageFallback([
  {
    tier: "mmkv",
    isAvailable: () => true,
    driver: {
      getItem: () => Storage.getItem("HAND_CALIBRATION_STATE"),
      setItem: (value: string) => Storage.setItem("HAND_CALIBRATION_STATE", value),
      removeItem: () => Storage.removeItem("HAND_CALIBRATION_STATE"),
    },
  },
  createLocalStorageDriver("HAND_CALIBRATION_STATE"),
]);
const storageDriver = resolvedStorage.driver;

export const HandCalibrationScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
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
  const [activeTab, setActiveTab] = useState<ActiveTab>("screen");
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

  // Derive live Safe Area insets cleanly without synchronous setState inside effects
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
      // Still persist active temporary draft without promoting to multi-profile history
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

  const backIcon = isRtl ? "chevron-forward" : "chevron-back";

  return (
    <SafeAreaView
      edges={["top", "bottom"]}
      className="flex-1 bg-white dark:bg-black"
    >
      {/* Compact single-row header */}
      <View className="flex-row items-center justify-between border-b border-neutral-200 px-4 py-2.5 dark:border-neutral-800">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("handCalibration.common.back")}
          onPress={() => router.back()}
          className="min-h-[44px] min-w-[44px] items-center justify-center rounded-xl"
        >
          <Ionicons
            name={backIcon}
            size={22}
            color={isDark ? "#f5f5f5" : "#171717"}
          />
        </Pressable>
        <View className="flex-1 items-center px-2">
          <Text
            numberOfLines={1}
            className="text-base font-semibold text-neutral-900 dark:text-neutral-100"
          >
            {t("handCalibration.screenTitle")}
          </Text>
          <Text
            numberOfLines={1}
            className="text-[11px] text-neutral-500 dark:text-neutral-400"
          >
            {t(`handCalibration.states.${session.state}`)}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={handleSave}
          className="min-h-[44px] items-center justify-center rounded-xl bg-emerald-600 px-4"
        >
          <Text className="text-xs font-semibold text-white">
            {t("handCalibration.measurement.saveDraft")}
          </Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={{
          padding: 16,
          paddingBottom: Math.max(24, insets.bottom + 16),
          gap: 16,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <Text className="text-xs text-neutral-500 dark:text-neutral-400">
          {t("handCalibration.headerHint")}
        </Text>

        {/* Primary 4-tab navigation */}
        <View className="flex-row gap-1 rounded-xl bg-neutral-100 p-1 dark:bg-neutral-900">
          {(["screen", "measure", "profile", "diagnostics"] as const).map((tab) => {
            const active = activeTab === tab;
            return (
              <Pressable
                key={tab}
                accessibilityRole="button"
                onPress={() => {
                  setActiveTab(tab);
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
                  numberOfLines={1}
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

        {feedbackKey ? (
          <Text className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            {t(feedbackKey)}
          </Text>
        ) : null}

        {activeTab === "screen" ? (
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
                const rotated = rotateSessionOrientation(prev, nextDeg, nowIso);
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
              commitChange((prev, nowIso) =>
                tuneCardWidthByMm(prev, deltaMm, aspectLock, nowIso),
              )
            }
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

        {activeTab === "measure" ? (
          <HandMeasurementStage
            session={session}
            splitMode={splitMode}
            canUndo={undoStack.length > 0}
            onUndo={handleUndo}
            onUpdatePalmMm={(widthMm, lengthMm) =>
              commitChange((prev, nowIso) =>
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
              commitChange((prev, nowIso) => {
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
              commitChange((prev, nowIso) => {
                const nextHandMetrics = {
                  ...prev.handMetrics,
                  thumb: {
                    ...prev.handMetrics.thumb,
                    lengthMm,
                    areaMm2: Math.round(prev.handMetrics.thumb.widthMm * lengthMm),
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

        {activeTab === "profile" ? (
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
                            Math.round((prev.handMetrics.palm.widthMm - 1.5) * 10) / 10,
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
            onImportProfile={(imported) =>
              commitChange(() => imported)
            }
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
        ) : null}

        {activeTab === "diagnostics" ? (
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
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
};

export default HandCalibrationScreen;
