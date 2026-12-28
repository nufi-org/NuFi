import { Ionicons } from "@expo/vector-icons";
import ScreenView from "@/src/components/ScreenView";
import { formatLocalDayKey } from "@/src/utils/consumedAt";
import { useProportionalScale } from "@/src/utils/scaling";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import {
  I18nManager,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { deleteAllEntriesKeepAccount, finalizeDataMutation } from "./accountActions";
import { performLocalFactoryReset } from "./factoryReset";
import { clearLabAndCalibrationData } from "./labManager";
import {
  deleteFoodLogSelection,
  deleteHistorySelection,
  deleteWeightLogSelection,
  previewFoodLogCleanup,
  previewHistoryCleanup,
  previewWeightLogCleanup,
  restoreAllVaultBatches,
  restoreVaultBatchById,
  type FoodLogSelection,
  type WeightLogSelection,
} from "./logsManager";
import {
  getLayoutScreenOptions,
  getPersonalLayoutSnapshotInfo,
  hasUndoSnapshot,
  resetAllLayoutsWithUndo,
  resetScreenLayoutToDefault,
  restorePersonalLayoutSnapshot,
  savePersonalLayoutSnapshot,
  undoLayoutAction,
} from "./layoutManager";
import {
  hasPreferenceUndoSnapshot,
  resetPreferencesToDefault,
  undoPreferenceReset,
} from "./preferencesManager";
import {
  endDataOperation,
  prepareForDataMutation,
  tryBeginDataOperation,
} from "./raceGuard";
import { getDataLayoutStatus } from "./status";
import type { DataOperationOutcome, VaultBatch } from "./types";
import { createOutcome } from "./types";
import {
  pruneExpiredVaultBatches,
  purgeVaultPermanently,
  getVaultSummary,
} from "./vault";

type DialogState =
  | { kind: "screenLayout"; screenId: string; titleKey: string }
  | { kind: "globalLayout" }
  | { kind: "preferences" }
  | { kind: "foodLog" }
  | { kind: "history" }
  | { kind: "weightLog" }
  | { kind: "lab" }
  | { kind: "vault" }
  | { kind: "purgeVault" }
  | { kind: "allEntries" }
  | { kind: "factory" }
  | null;

type UndoNotice =
  | { kind: "screen"; screenId: string }
  | { kind: "global" }
  | { kind: "preferences" }
  | null;

const isolateLtr = (value: string): string => `\u2066${value}\u2069`;

const addDaysToLocalDay = (day: string, delta: number): string => {
  const [year, month, date] = day.split("-").map(Number);
  if (!year || !month || !date) return day;
  const base = new Date(year, month - 1, date + delta);
  return formatLocalDayKey(base);
};

const formatDateTime = (timestamp: number | string, language: string): string => {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return typeof timestamp === "string" ? timestamp : "";
  }
  try {
    return date.toLocaleString(language === "ar" ? "ar" : "en", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return date.toISOString();
  }
};

const formatDayRange = (
  startDay: string | undefined,
  endDay: string | undefined,
): string => {
  if (!startDay && !endDay) return "";
  const start = startDay ? isolateLtr(startDay) : "";
  const end = endDay ? isolateLtr(endDay) : "";
  return start && end && startDay !== endDay
    ? `${start} – ${end}`
    : start || end;
};

const readScreenSnapshot = () => ({
  status: getDataLayoutStatus(),
  layoutOptions: getLayoutScreenOptions(),
  globalUndoAvailable: hasUndoSnapshot(),
  preferenceUndoAvailable: hasPreferenceUndoSnapshot(),
  vaultSummary: getVaultSummary(),
});

export default function DataLayoutScreen() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language ?? "ar";
  const isRTL = i18n.dir(language) === "rtl" || I18nManager.isRTL;

  const [dialog, setDialog] = useState<DialogState>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<DataOperationOutcome | null>(null);
  const [undoNotice, setUndoNotice] = useState<UndoNotice | null>(null);
  const [screensExpanded, setScreensExpanded] = useState(false);
  const [snapshot, setSnapshot] = useState(readScreenSnapshot);
  const inFlightRef = useRef(false);

  const refresh = useCallback(() => {
    setSnapshot(readScreenSnapshot());
  }, []);

  useFocusEffect(
    useCallback(() => {
      pruneExpiredVaultBatches();
      refresh();
    }, [refresh]),
  );

  const {
    status,
    layoutOptions,
    globalUndoAvailable,
    preferenceUndoAvailable,
    vaultSummary,
  } = snapshot;

  const busy = busyAction !== null;

  const runAction = useCallback(
    async (
      actionId: string,
      operation: () =>
        | DataOperationOutcome
        | Promise<DataOperationOutcome>,
      options: {
        onSuccess?: (result: DataOperationOutcome) => void;
        finalize?: boolean;
        closeDialog?: boolean;
      } = {},
    ) => {
      if (inFlightRef.current) return;
      if (!tryBeginDataOperation(actionId)) return;
      inFlightRef.current = true;
      setBusyAction(actionId);
      try {
        prepareForDataMutation();
        const result = await operation();
        if (options.finalize) {
          finalizeDataMutation();
        }
        setOutcome(result);
        if (result.failed === 0) {
          options.onSuccess?.(result);
        }
        if (options.closeDialog !== false) setDialog(null);
        refresh();
      } catch (error) {
        setOutcome(
          createOutcome({
            failed: 1,
            errors: [
              error instanceof Error ? error.message : "data_operation_failed",
            ],
          }),
        );
      } finally {
        inFlightRef.current = false;
        endDataOperation(actionId);
        setBusyAction(null);
      }
    },
    [refresh],
  );

  const handleScreenResetConfirm = useCallback(() => {
    if (!dialog || dialog.kind !== "screenLayout") return;
    const { screenId } = dialog;
    setUndoNotice(null);
    void runAction(
      `screen-layout:${screenId}`,
      () => resetScreenLayoutToDefault(screenId),
      {
        onSuccess: () => setUndoNotice({ kind: "screen", screenId }),
      },
    );
  }, [dialog, runAction]);

  const handleGlobalLayoutConfirm = useCallback(() => {
    setUndoNotice(null);
    void runAction("global-layout", () => resetAllLayoutsWithUndo(), {
      onSuccess: () => setUndoNotice({ kind: "global" }),
    });
  }, [runAction]);

  const handlePreferencesConfirm = useCallback(() => {
    setUndoNotice(null);
    void runAction("preferences", () => resetPreferencesToDefault(), {
      onSuccess: () => setUndoNotice({ kind: "preferences" }),
    });
  }, [runAction]);

  const runUndo = useCallback(
    (notice: Exclude<UndoNotice, null>) => {
      void runAction(
        `undo:${notice.kind}:${notice.kind === "screen" ? notice.screenId : ""}`,
        () => {
          if (notice.kind === "screen") {
            return undoLayoutAction(notice.screenId);
          }
          if (notice.kind === "global") {
            return undoLayoutAction();
          }
          return undoPreferenceReset();
        },
        {
          onSuccess: () => setUndoNotice(null),
        },
      );
    },
    [runAction],
  );

  const handleUndo = useCallback(() => {
    if (undoNotice) runUndo(undoNotice);
  }, [runUndo, undoNotice]);

  const handleRestoreBatch = useCallback(
    (batchId: string) => {
      void runAction(
        `restore-vault:${batchId}`,
        () => restoreVaultBatchById(batchId),
        { finalize: true, closeDialog: false },
      );
    },
    [runAction],
  );

  const handleRestoreAll = useCallback(() => {
    void runAction("restore-vault-all", () => restoreAllVaultBatches(), {
      finalize: true,
      closeDialog: false,
    });
  }, [runAction]);

  const handlePurgeVault = useCallback(() => {
    void runAction("purge-vault", () => purgeVaultPermanently());
  }, [runAction]);

  const handleFactoryReset = useCallback(() => {
    void runAction(
      "factory-reset",
      () => performLocalFactoryReset(),
      {
        onSuccess: () => {
          setUndoNotice(null);
          try {
            router.replace("/onboarding");
          } catch {
            // Navigation may be unavailable in isolated tests.
          }
        },
      },
    );
  }, [runAction]);

  const handleLabCleanup = useCallback(() => {
    void runAction("lab-cleanup", () => clearLabAndCalibrationData());
  }, [runAction]);

  const renderOutcomeBanner = () => {
    if (!outcome) return null;
    const isPartialFailure = outcome.failed > 0;
    const errorsText = outcome.errors?.join(" · ");
    return (
      <View
        testID="data-layout-outcome-banner"
        accessibilityRole="alert"
        className={`gap-1 rounded-xl border p-3 ${
          isPartialFailure
            ? "border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950/40"
            : "border-emerald-200 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40"
        }`}
      >
        {isPartialFailure ? (
          <Text className="text-sm font-bold text-red-800 dark:text-red-200">
            {t("dataLayout.outcome.partialFailure", {
              deleted: outcome.deleted,
              skipped: outcome.skipped,
              failed: outcome.failed,
            })}
          </Text>
        ) : outcome.restored !== undefined ? (
          <Text className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
            {t("dataLayout.outcome.restored", {
              restored: outcome.restored,
              skipped: outcome.skipped,
              failed: outcome.failed,
            })}
          </Text>
        ) : (
          <Text className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
            {t("dataLayout.outcome.completed", {
              deleted: outcome.deleted,
              skipped: outcome.skipped,
              failed: outcome.failed,
            })}
          </Text>
        )}
        {outcome.vault?.status === "written" &&
        (outcome.vault.writtenEntries ?? 0) > 0 ? (
          <Text className="text-xs text-emerald-900 dark:text-emerald-200">
            {t("dataLayout.outcome.vaultWritten", {
              entries: outcome.vault.writtenEntries,
              date:
                outcome.vault.expiresAt !== undefined
                  ? isolateLtr(
                      formatDateTime(outcome.vault.expiresAt, language),
                    )
                  : "",
            })}
          </Text>
        ) : null}
        {outcome.vault?.status === "failed" ? (
          <Text className="text-xs font-semibold text-red-800 dark:text-red-200">
            {t("dataLayout.outcome.vaultFailed")}
          </Text>
        ) : null}
        {errorsText ? (
          <Text className="text-xs text-red-700 dark:text-red-300">
            {t("dataLayout.outcome.errorsLabel", { errors: errorsText })}
          </Text>
        ) : null}
      </View>
    );
  };

  const renderUndoNotice = () => {
    if (!undoNotice) return null;
    const messageKey =
      undoNotice.kind === "screen"
        ? "dataLayout.layouts.screenResetDone"
        : undoNotice.kind === "global"
          ? "dataLayout.layouts.globalResetDone"
          : "dataLayout.layouts.preferencesResetDone";
    return (
      <View
        testID="data-layout-undo-banner"
        className="flex-row items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40"
      >
        <Text className="flex-1 text-sm text-amber-900 dark:text-amber-100">
          {t(messageKey)}
        </Text>
        <ActionButton
          compact
          testID="data-layout-undo-button"
          label={t("dataLayout.layouts.undoButton")}
          accessibilityLabel={t("dataLayout.layouts.undoButton")}
          onPress={handleUndo}
          disabled={busy}
        />
      </View>
    );
  };

  return (
    <ScreenView scrollable padding>
      <View
        style={{ direction: isRTL ? "rtl" : "ltr" }}
        className="gap-4 pb-8"
      >
        <View className="gap-1">
          <Text className="text-2xl font-bold text-zinc-900 dark:text-white">
            {t("dataLayout.title")}
          </Text>
          <Text className="text-sm text-zinc-600 dark:text-zinc-300">
            {t("dataLayout.introduction")}
          </Text>
        </View>

        {renderUndoNotice()}
        {renderOutcomeBanner()}

        <SectionCard
          title={t("dataLayout.sections.recovery")}
          testID="data-layout-recovery-section"
        >
          <View className="gap-2">
            <Text className="text-base font-bold text-emerald-900 dark:text-emerald-100">
              {t("dataLayout.recovery.title")}
            </Text>
            <Text className="text-xs text-zinc-600 dark:text-zinc-300">
              {t("dataLayout.recovery.subtitle")}
            </Text>
            {status.vaultBatches > 0 && status.nextVaultExpiryAt ? (
              <Text
                testID="data-layout-vault-badge"
                className="self-start rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200"
              >
                {t("dataLayout.recovery.badgeCount", {
                  count: status.vaultEntries,
                  date: isolateLtr(
                    formatDateTime(status.nextVaultExpiryAt, language),
                  ),
                })}
              </Text>
            ) : (
              <Text
                testID="data-layout-vault-badge"
                className="self-start rounded-full bg-zinc-100 px-2 py-1 text-xs font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
              >
                {t("dataLayout.recovery.badgeEmpty")}
              </Text>
            )}
            {vaultSummary.batches.length > 0 ? (
              <VaultContextTagList
                testID="data-layout-vault-context-tags"
                tags={Array.from(
                  new Set(
                    vaultSummary.batches.flatMap(
                      (batch) => batch.metadata.contextTags ?? [],
                    ),
                  ),
                )}
              />
            ) : null}
            <View className="flex-row flex-wrap gap-2">
              <ActionButton
                testID="data-layout-open-recovery"
                label={t("dataLayout.recovery.button")}
                accessibilityLabel={t("dataLayout.recovery.button")}
                accessibilityHint={t("dataLayout.recovery.subtitle")}
                onPress={() => setDialog({ kind: "vault" })}
                disabled={busy}
                variant="primary"
              />
              <ActionButton
                testID="data-layout-purge-vault"
                label={t("dataLayout.recovery.purgeButton")}
                accessibilityLabel={t("dataLayout.recovery.purgeButton")}
                accessibilityHint={t("dataLayout.recovery.purgeDialogBody", {
                  count: status.vaultBatches,
                })}
                onPress={() => setDialog({ kind: "purgeVault" })}
                disabled={busy || status.vaultBatches === 0}
                variant="dangerOutline"
              />
            </View>
          </View>
        </SectionCard>

        <SectionCard
          title={t("dataLayout.sections.layouts")}
          testID="data-layout-layouts-section"
        >
          <View className="gap-3">
            <View className="gap-1">
              <Text className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {t("dataLayout.layouts.summary", {
                  screens: status.customLayoutScreens,
                  snapshots: status.personalSnapshots,
                })}
              </Text>
              <Text className="text-xs text-zinc-500 dark:text-zinc-400">
                {t("dataLayout.layouts.personalSnapshotSeparate")}
              </Text>
            </View>

            <ActionButton
              testID="data-layout-toggle-screens"
              label={t(
                screensExpanded
                  ? "dataLayout.layouts.hideScreens"
                  : "dataLayout.layouts.openScreens",
              )}
              accessibilityLabel={t(
                screensExpanded
                  ? "dataLayout.layouts.hideScreens"
                  : "dataLayout.layouts.openScreens",
              )}
              onPress={() => {
                setDialog(null);
                setScreensExpanded((value) => !value);
              }}
              variant="neutral"
            />

            {screensExpanded ? (
              <View className="gap-2">
                {layoutOptions.map((option) => (
                  <View
                    key={option.id}
                    testID={`data-layout-screen-row-${option.id}`}
                    className="gap-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700"
                  >
                    <View className="flex-row flex-wrap items-center justify-between gap-2">
                      <View className="flex-1 gap-1">
                        <Text
                          style={{
                            writingDirection: isRTL ? "rtl" : "ltr",
                            textAlign: isRTL ? "right" : "left",
                          }}
                          className="text-sm font-semibold text-zinc-900 dark:text-white"
                        >
                          {t(option.titleKey)}
                        </Text>
                        <View className="flex-row flex-wrap gap-1">
                          <Text
                            testID={`data-layout-screen-status-${option.id}`}
                            className={`self-start rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              option.overridden
                                ? "bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100"
                                : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                            }`}
                          >
                            {option.overridden
                              ? t("dataLayout.layouts.screenOverridden")
                              : t("dataLayout.layouts.screenDefault")}
                          </Text>
                          {hasUndoSnapshot(option.id) ? (
                            <Text className="self-start rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">
                              {t("dataLayout.layouts.undoAvailable")}
                            </Text>
                          ) : null}
                        </View>
                        {option.hasPersonalSnapshot ? (
                          <Text className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {t("dataLayout.layouts.screenSnapshot", {
                              date: isolateLtr(
                                formatDateTime(
                                  getPersonalLayoutSnapshotInfo(option.id)
                                    ?.savedAt ?? "",
                                  language,
                                ),
                              ),
                            })}
                          </Text>
                        ) : null}
                      </View>
                    </View>
                    <View className="flex-row flex-wrap gap-2">
                      <ActionButton
                        compact
                        testID={`data-layout-restore-screen-${option.id}`}
                        label={t("dataLayout.layouts.restoreScreenButton")}
                        accessibilityLabel={`${t(
                          "dataLayout.layouts.restoreScreenButton",
                        )} ${t(option.titleKey)}`}
                        accessibilityHint={t(
                          "dataLayout.layouts.restoreDefaultHint",
                        )}
                        onPress={() =>
                          setDialog({
                            kind: "screenLayout",
                            screenId: option.id,
                            titleKey: option.titleKey,
                          })
                        }
                        disabled={busy || !option.overridden}
                        variant="neutral"
                      />
                      <ActionButton
                        compact
                        testID={`data-layout-save-snapshot-${option.id}`}
                        label={t("dataLayout.layouts.saveSnapshotButton")}
                        accessibilityLabel={`${t(
                          "dataLayout.layouts.saveSnapshotButton",
                        )} ${t(option.titleKey)}`}
                        onPress={() => {
                          void runAction(
                            `save-snapshot:${option.id}`,
                            () => savePersonalLayoutSnapshot(option.id),
                          );
                        }}
                        disabled={busy}
                        variant="neutral"
                      />
                      {option.hasPersonalSnapshot ? (
                        <ActionButton
                          compact
                          testID={`data-layout-restore-snapshot-${option.id}`}
                          label={t(
                            "dataLayout.layouts.restoreSnapshotButton",
                          )}
                          accessibilityLabel={`${t(
                            "dataLayout.layouts.restoreSnapshotButton",
                          )} ${t(option.titleKey)}`}
                          onPress={() => {
                            void runAction(
                              `restore-snapshot:${option.id}`,
                              () => restorePersonalLayoutSnapshot(option.id),
                            );
                          }}
                          disabled={busy}
                          variant="successOutline"
                        />
                      ) : null}
                    </View>
                  </View>
                ))}
                {globalUndoAvailable ? (
                  <ActionButton
                    compact
                    testID="data-layout-undo-global-persistent"
                    label={t("dataLayout.layouts.undoLayoutButton")}
                    accessibilityLabel={t(
                      "dataLayout.layouts.undoLayoutButton",
                    )}
                    onPress={() => runUndo({ kind: "global" })}
                    disabled={busy}
                    variant="neutral"
                  />
                ) : null}
              </View>
            ) : null}

            <View className="gap-1 border-t border-zinc-200 pt-3 dark:border-zinc-700">
              <Text className="text-xs text-zinc-600 dark:text-zinc-300">
                {t("dataLayout.layouts.globalResetSummary")}
              </Text>
              <ActionButton
                testID="data-layout-reset-global"
                label={t("dataLayout.layouts.globalResetButton")}
                accessibilityLabel={t("dataLayout.layouts.globalResetButton")}
                accessibilityHint={t(
                  "dataLayout.layouts.globalResetSummary",
                )}
                onPress={() => setDialog({ kind: "globalLayout" })}
                disabled={busy}
                variant="neutral"
              />
            </View>

            <View className="gap-1 border-t border-zinc-200 pt-3 dark:border-zinc-700">
              <Text className="text-xs text-zinc-600 dark:text-zinc-300">
                {t("dataLayout.layouts.preferencesSummary", {
                  overridden: status.preferenceOverrides,
                  total: 4,
                })}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                <ActionButton
                  testID="data-layout-reset-preferences"
                  label={t("dataLayout.layouts.preferencesButton")}
                  accessibilityLabel={t(
                    "dataLayout.layouts.preferencesButton",
                  )}
                  onPress={() => setDialog({ kind: "preferences" })}
                  disabled={busy}
                  variant="neutral"
                />
                {preferenceUndoAvailable ? (
                  <ActionButton
                    compact
                    testID="data-layout-undo-preferences-persistent"
                    label={t("dataLayout.layouts.undoPreferencesButton")}
                    accessibilityLabel={t(
                      "dataLayout.layouts.undoPreferencesButton",
                    )}
                    onPress={() => runUndo({ kind: "preferences" })}
                    disabled={busy}
                    variant="neutral"
                  />
                ) : null}
              </View>
            </View>
          </View>
        </SectionCard>

        <SectionCard
          title={t("dataLayout.sections.logs")}
          testID="data-layout-logs-section"
        >
          <View className="gap-3">
            <Text className="text-xs text-zinc-500 dark:text-zinc-400">
              {t("dataLayout.logs.localSummary", {
                meals: status.logCounts.meals,
                history: status.logCounts.history,
                weights: status.logCounts.weights,
              })}
            </Text>
            <View className="gap-1 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
              <Text className="text-sm font-semibold text-zinc-900 dark:text-white">
                {t("dataLayout.logs.foodTitle")}
              </Text>
              <Text className="text-xs text-zinc-600 dark:text-zinc-300">
                {t("dataLayout.logs.foodDescription")}
              </Text>
              <ActionButton
                compact
                testID="data-layout-open-food-cleanup"
                label={t("dataLayout.logs.foodButton")}
                accessibilityLabel={t("dataLayout.logs.foodButton")}
                onPress={() => setDialog({ kind: "foodLog" })}
                disabled={busy}
                variant="neutral"
              />
            </View>
            <View className="gap-1 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
              <Text className="text-sm font-semibold text-zinc-900 dark:text-white">
                {t("dataLayout.logs.historyTitle")}
              </Text>
              <Text className="text-xs text-zinc-600 dark:text-zinc-300">
                {t("dataLayout.logs.historyDescription")}
              </Text>
              <ActionButton
                compact
                testID="data-layout-open-history-cleanup"
                label={t("dataLayout.logs.historyButton")}
                accessibilityLabel={t("dataLayout.logs.historyButton")}
                onPress={() => setDialog({ kind: "history" })}
                disabled={busy}
                variant="neutral"
              />
            </View>
            <View className="gap-1 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700">
              <Text className="text-sm font-semibold text-zinc-900 dark:text-white">
                {t("dataLayout.logs.weightTitle")}
              </Text>
              <Text className="text-xs text-zinc-600 dark:text-zinc-300">
                {t("dataLayout.logs.weightDescription")}
              </Text>
              <ActionButton
                compact
                testID="data-layout-open-weight-cleanup"
                label={t("dataLayout.logs.weightButton")}
                accessibilityLabel={t("dataLayout.logs.weightButton")}
                onPress={() => setDialog({ kind: "weightLog" })}
                disabled={busy}
                variant="neutral"
              />
            </View>
          </View>
        </SectionCard>

        <SectionCard
          title={t("dataLayout.logs.labTitle")}
          testID="data-layout-lab-section"
        >
          <View className="gap-2">
            <Text className="text-xs text-zinc-600 dark:text-zinc-300">
              {t("dataLayout.logs.labDescription")}
            </Text>
            <Text className="text-xs text-amber-800 dark:text-amber-200">
              {t("dataLayout.lab.vaultNote")}
            </Text>
            <ActionButton
              testID="data-layout-open-lab-cleanup"
              label={t("dataLayout.logs.labButton")}
              accessibilityLabel={t("dataLayout.logs.labButton")}
              accessibilityHint={t("dataLayout.lab.vaultNote")}
              onPress={() => setDialog({ kind: "lab" })}
              disabled={busy}
              variant="neutral"
            />
          </View>
        </SectionCard>

        <View className="mt-4 gap-3 border-t-2 border-red-200 pt-4 dark:border-red-900/60">
          <Text className="text-lg font-bold text-red-800 dark:text-red-300">
            {t("dataLayout.sections.highRisk")}
          </Text>
          <Text className="text-xs text-zinc-600 dark:text-zinc-300">
            {t("dataLayout.highRisk.description")}
          </Text>
          <SectionCard
            title={t("dataLayout.highRisk.deleteAllTitle")}
            testID="data-layout-delete-all-section"
          >
            <View className="gap-2">
              <Text className="text-xs text-zinc-600 dark:text-zinc-300">
                {t("dataLayout.dialogs.allEntries.body")}
              </Text>
              <ActionButton
                testID="data-layout-open-delete-all"
                label={t("dataLayout.highRisk.deleteAllButton")}
                accessibilityLabel={t("dataLayout.highRisk.deleteAllButton")}
                accessibilityHint={t("dataLayout.dialogs.allEntries.body")}
                onPress={() => setDialog({ kind: "allEntries" })}
                disabled={busy}
                variant="dangerOutline"
              />
            </View>
          </SectionCard>
          <SectionCard
            title={t("dataLayout.highRisk.factoryTitle")}
            testID="data-layout-factory-section"
          >
            <View className="gap-2">
              <Text className="text-xs text-zinc-600 dark:text-zinc-300">
                {t("dataLayout.dialogs.factory.body")}
              </Text>
              <ActionButton
                testID="data-layout-open-factory-reset"
                label={t("dataLayout.highRisk.factoryButton")}
                accessibilityLabel={t("dataLayout.highRisk.factoryButton")}
                accessibilityHint={t("dataLayout.dialogs.factory.warning")}
                onPress={() => setDialog({ kind: "factory" })}
                disabled={busy}
                variant="dangerOutline"
              />
            </View>
          </SectionCard>
          <SectionCard
            title={t("dataLayout.highRisk.accountTitle")}
            testID="data-layout-account-section"
          >
            <View className="gap-2">
              <Text className="text-xs text-zinc-600 dark:text-zinc-300">
                {t("dataLayout.highRisk.deleteAccountUnavailable")}
              </Text>
              <ActionButton
                testID="data-layout-open-delete-account"
                label={t("dataLayout.highRisk.deleteAccountButton")}
                accessibilityLabel={t(
                  "dataLayout.highRisk.deleteAccountButton",
                )}
                accessibilityHint={t(
                  "dataLayout.highRisk.deleteAccountUnavailable",
                )}
                onPress={() => undefined}
                disabled
                variant="disabled"
              />
            </View>
          </SectionCard>
        </View>
      </View>

      {dialog?.kind === "screenLayout" ? (
        <ConfirmDialog
          title={t("dataLayout.dialogs.screenLayout.title")}
          body={t("dataLayout.dialogs.screenLayout.body", {
            screen: t(dialog.titleKey),
          })}
          actionLabel={t("dataLayout.dialogs.screenLayout.action")}
          cancelLabel={t("dataLayout.dialogs.cancel")}
          testID="data-layout-screen-layout-dialog"
          actionTestID="data-layout-screen-layout-confirm"
          onCancel={() => setDialog(null)}
          onConfirm={handleScreenResetConfirm}
          busy={busy}
        />
      ) : null}

      {dialog?.kind === "globalLayout" ? (
        <ConfirmDialog
          title={t("dataLayout.dialogs.globalLayout.title")}
          body={t("dataLayout.dialogs.globalLayout.body")}
          actionLabel={t("dataLayout.dialogs.globalLayout.action")}
          cancelLabel={t("dataLayout.dialogs.cancel")}
          testID="data-layout-global-layout-dialog"
          actionTestID="data-layout-global-layout-confirm"
          onCancel={() => setDialog(null)}
          onConfirm={handleGlobalLayoutConfirm}
          busy={busy}
        />
      ) : null}

      {dialog?.kind === "preferences" ? (
        <ConfirmDialog
          title={t("dataLayout.dialogs.preferences.title")}
          body={t("dataLayout.dialogs.preferences.body")}
          actionLabel={t("dataLayout.dialogs.preferences.action")}
          cancelLabel={t("dataLayout.dialogs.cancel")}
          testID="data-layout-preferences-dialog"
          actionTestID="data-layout-preferences-confirm"
          onCancel={() => setDialog(null)}
          onConfirm={handlePreferencesConfirm}
          busy={busy}
        />
      ) : null}

      {dialog?.kind === "foodLog" ? (
        <FoodLogDialog
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={(selection, permanent) => {
            void runAction(
              "delete-food-log",
              () => deleteFoodLogSelection(selection, { permanent }),
              { finalize: true },
            );
          }}
        />
      ) : null}

      {dialog?.kind === "history" ? (
        <HistoryDialog
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={(cutoffDay, keepToday, permanent) => {
            void runAction(
              "delete-history",
              () =>
                deleteHistorySelection({
                  cutoffDay,
                  keepToday,
                  permanent,
                }),
              { finalize: true },
            );
          }}
        />
      ) : null}

      {dialog?.kind === "weightLog" ? (
        <WeightLogDialog
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={(selection, permanent) => {
            void runAction(
              "delete-weight-log",
              () => deleteWeightLogSelection(selection, { permanent }),
              { finalize: true },
            );
          }}
        />
      ) : null}

      {dialog?.kind === "lab" ? (
        <ConfirmDialog
          title={t("dataLayout.dialogs.lab.title")}
          body={`${t("dataLayout.dialogs.lab.body")}\n${t(
            "dataLayout.dialogs.lab.vaultNote",
          )}`}
          actionLabel={t("dataLayout.dialogs.lab.action")}
          cancelLabel={t("dataLayout.dialogs.cancel")}
          testID="data-layout-lab-dialog"
          actionTestID="data-layout-lab-confirm"
          onCancel={() => setDialog(null)}
          onConfirm={handleLabCleanup}
          busy={busy}
        />
      ) : null}

      {dialog?.kind === "vault" ? (
        <VaultDialog
          batches={vaultSummary.batches}
          busy={busy}
          language={language}
          onCancel={() => setDialog(null)}
          onRestoreBatch={handleRestoreBatch}
          onRestoreAll={handleRestoreAll}
        />
      ) : null}

      {dialog?.kind === "purgeVault" ? (
        <ConfirmDialog
          title={t("dataLayout.recovery.purgeDialogTitle")}
          body={t("dataLayout.recovery.purgeDialogBody", {
            count: status.vaultBatches,
          })}
          actionLabel={t("dataLayout.recovery.purgeAction")}
          cancelLabel={t("dataLayout.dialogs.cancel")}
          testID="data-layout-purge-vault-dialog"
          actionTestID="data-layout-purge-vault-confirm"
          onCancel={() => setDialog(null)}
          onConfirm={handlePurgeVault}
          busy={busy}
          destructive
        />
      ) : null}

      {dialog?.kind === "allEntries" ? (
        <AllEntriesDialog
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={(alsoResetLayoutsAndPreferences) => {
            void runAction(
              "delete-all-entries",
              () =>
                deleteAllEntriesKeepAccount({
                  resetLayouts: alsoResetLayoutsAndPreferences,
                  resetPreferences: alsoResetLayoutsAndPreferences,
                }),
            );
          }}
        />
      ) : null}

      {dialog?.kind === "factory" ? (
        <FactoryResetDialog
          busy={busy}
          onCancel={() => setDialog(null)}
          onConfirm={handleFactoryReset}
        />
      ) : null}
    </ScreenView>
  );

}

function SectionCard({
  title,
  testID,
  children,
}: {
  title: string;
  testID?: string;
  children: ReactNode;
}) {
  return (
    <View
      testID={testID}
      className="gap-2 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900"
    >
      <Text className="text-base font-bold text-zinc-900 dark:text-white">
        {title}
      </Text>
      {children}
    </View>
  );
}

function ActionButton({
  label,
  accessibilityLabel,
  accessibilityHint,
  onPress,
  disabled = false,
  testID,
  variant = "neutral",
  compact = false,
}: {
  label: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  variant?:
    | "primary"
    | "danger"
    | "dangerOutline"
    | "neutral"
    | "successOutline"
    | "disabled";
  compact?: boolean;
}) {
  const { responsiveSize } = useProportionalScale();
  const palette =
    variant === "primary"
      ? "bg-emerald-600 active:bg-emerald-700"
      : variant === "danger"
        ? "bg-red-600 active:bg-red-700"
        : variant === "dangerOutline"
          ? "border border-red-300 bg-red-50 active:bg-red-100 dark:border-red-800 dark:bg-red-950/40"
          : variant === "successOutline"
            ? "border border-emerald-300 bg-emerald-50 active:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40"
            : variant === "disabled"
              ? "border border-zinc-200 bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800"
              : "border border-zinc-300 bg-zinc-50 active:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-800";
  const textColor =
    variant === "primary" || variant === "danger"
      ? "text-white"
      : variant === "dangerOutline"
        ? "text-red-700 dark:text-red-200"
        : variant === "successOutline"
          ? "text-emerald-800 dark:text-emerald-200"
          : variant === "disabled"
            ? "text-zinc-400 dark:text-zinc-500"
            : "text-zinc-800 dark:text-zinc-100";
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      style={{
        minHeight: responsiveSize(compact ? 38 : 46, {
          min: compact ? 36 : 44,
          max: compact ? 46 : 58,
        }),
        paddingHorizontal: responsiveSize(compact ? 10 : 14, {
          min: 8,
          max: 18,
        }),
      }}
      className={`items-center justify-center self-start rounded-xl ${palette} ${
        disabled ? "opacity-60" : ""
      }`}
    >
      <Text
        className={`font-semibold ${compact ? "text-xs" : "text-sm"} ${textColor}`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function CheckboxRow({
  checked,
  label,
  onToggle,
  testID,
  disabled,
}: {
  checked: boolean;
  label: string;
  onToggle: () => void;
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={disabled ? undefined : onToggle}
      className="flex-row items-center gap-2 py-1"
    >
      <Ionicons
        name={checked ? "checkbox" : "square-outline"}
        size={20}
        color={checked ? "#059669" : "#71717a"}
      />
      <Text className="flex-1 text-xs text-zinc-800 dark:text-zinc-200">
        {label}
      </Text>
    </Pressable>
  );
}

function ModalShell({
  testID,
  title,
  children,
  onCancel,
  cancelLabel,
}: {
  testID?: string;
  title: string;
  children: ReactNode;
  onCancel: () => void;
  cancelLabel: string;
}) {
  const { responsiveSize } = useProportionalScale();
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View className="flex-1 items-center justify-center bg-black/50 p-4">
        <View
          testID={testID}
          style={{
            padding: responsiveSize(16, { min: 12, max: 20 }),
            maxHeight: "88%",
          }}
          className="w-full max-w-lg gap-3 rounded-2xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
        >
          <View className="flex-row items-center justify-between gap-2">
            <Text className="flex-1 text-lg font-bold text-zinc-900 dark:text-white">
              {title}
            </Text>
            <Pressable
              testID={testID ? `${testID}-close` : undefined}
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              onPress={onCancel}
              style={{
                minHeight: responsiveSize(38, { min: 36, max: 44 }),
                minWidth: responsiveSize(38, { min: 36, max: 44 }),
              }}
              className="items-center justify-center rounded-full bg-zinc-100 dark:bg-zinc-800"
            >
              <Ionicons name="close" size={20} color="#71717a" />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerClassName="gap-3 pb-1"
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function ConfirmDialog({
  title,
  body,
  actionLabel,
  cancelLabel,
  onCancel,
  onConfirm,
  busy,
  destructive,
  testID,
  actionTestID,
}: {
  title: string;
  body: string;
  actionLabel: string;
  cancelLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
  busy: boolean;
  destructive?: boolean;
  testID?: string;
  actionTestID?: string;
}) {
  return (
    <ModalShell
      testID={testID}
      title={title}
      onCancel={onCancel}
      cancelLabel={cancelLabel}
    >
      <Text className="text-sm leading-5 text-zinc-700 dark:text-zinc-300">
        {body}
      </Text>
      <View className="flex-row flex-wrap justify-end gap-2">
        <ActionButton
          testID={testID ? `${testID}-cancel` : undefined}
          label={cancelLabel}
          accessibilityLabel={cancelLabel}
          onPress={onCancel}
          disabled={busy}
          variant="neutral"
        />
        <ActionButton
          testID={actionTestID}
          label={actionLabel}
          accessibilityLabel={actionLabel}
          onPress={onConfirm}
          disabled={busy}
          variant={destructive ? "danger" : "primary"}
        />
      </View>
    </ModalShell>
  );
}

function ModeChip({
  selected,
  label,
  onPress,
  testID,
  disabled,
}: {
  selected: boolean;
  label: string;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      className={`rounded-full border px-3 py-1.5 ${
        selected
          ? "border-emerald-600 bg-emerald-600"
          : "border-zinc-300 bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-800"
      }`}
    >
      <Text
        className={`text-xs font-semibold ${
          selected ? "text-white" : "text-zinc-800 dark:text-zinc-100"
        }`}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function DateField({
  label,
  value,
  onChange,
  testID,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  testID?: string;
  placeholder: string;
}) {
  return (
    <View className="gap-1">
      <Text className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
        {label}
      </Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#a1a1aa"
        autoCapitalize="none"
        autoCorrect={false}
        className="rounded-xl border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-600 dark:bg-zinc-800 dark:text-white"
      />
    </View>
  );
}

function VaultToggle({
  checked,
  onToggle,
  testID,
}: {
  checked: boolean;
  onToggle: () => void;
  testID?: string;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-1">
      <CheckboxRow
        checked={checked}
        label={t("dataLayout.dialogs.common.vaultToggle")}
        onToggle={onToggle}
        testID={testID}
      />
      {!checked ? (
        <Text className="text-xs font-semibold text-red-700 dark:text-red-300">
          {t("dataLayout.dialogs.common.permanentWarning")}
        </Text>
      ) : null}
    </View>
  );
}

function PreviewBlock({
  entries,
  days,
  failed,
  previewDaysLabel,
  testID,
}: {
  entries: number;
  days: string[];
  failed: number;
  previewDaysLabel: string;
  testID?: string;
}) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? i18n.language ?? "ar";
  if (failed > 0) {
    return (
      <Text className="text-xs font-semibold text-red-700 dark:text-red-300">
        {t("dataLayout.dialogs.common.invalidDate")}
      </Text>
    );
  }
  if (entries === 0) {
    return (
      <Text className="text-xs text-zinc-500 dark:text-zinc-400">
        {t("dataLayout.dialogs.common.previewEmpty")}
      </Text>
    );
  }
  const shownDays = days.slice(0, 6).map((day) => isolateLtr(day)).join(", ");
  return (
    <View testID={testID} className="gap-1 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800">
      <Text className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
        {t("dataLayout.dialogs.common.previewSummary", {
          entries,
          days: days.length,
        })}
      </Text>
      <Text className="text-[11px] text-zinc-600 dark:text-zinc-300">
        {t(previewDaysLabel, {
          days: shownDays,
          language,
        })}
      </Text>
    </View>
  );
}

function FoodLogDialog({
  onCancel,
  onConfirm,
  busy,
}: {
  onCancel: () => void;
  onConfirm: (selection: FoodLogSelection, permanent: boolean) => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<
    "day" | "last7" | "last30" | "custom" | "all"
  >("last7");
  const today = useMemo(() => formatLocalDayKey(new Date()), []);
  const [day, setDay] = useState(today);
  const [startDay, setStartDay] = useState(addDaysToLocalDay(today, -6));
  const [endDay, setEndDay] = useState(today);
  const [keepVault, setKeepVault] = useState(true);

  const selection: FoodLogSelection = useMemo(() => {
    if (mode === "all") return { mode: "all" };
    if (mode === "day") return { mode: "day", day };
    if (mode === "last7") {
      return {
        mode: "range",
        startDay: addDaysToLocalDay(today, -6),
        endDay: today,
      };
    }
    if (mode === "last30") {
      return {
        mode: "range",
        startDay: addDaysToLocalDay(today, -29),
        endDay: today,
      };
    }
    return { mode: "range", startDay, endDay };
  }, [day, endDay, mode, startDay, today]);

  const preview = useMemo(() => previewFoodLogCleanup(selection), [selection]);

  return (
    <ModalShell
      testID="data-layout-food-dialog"
      title={t("dataLayout.dialogs.foodLog.title")}
      onCancel={onCancel}
      cancelLabel={t("dataLayout.dialogs.close")}
    >
      <Text className="text-sm text-zinc-700 dark:text-zinc-300">
        {t("dataLayout.dialogs.foodLog.body")}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <ModeChip
          selected={mode === "day"}
          label={t("dataLayout.dialogs.common.modeDay")}
          onPress={() => setMode("day")}
          testID="data-layout-food-mode-day"
          disabled={busy}
        />
        <ModeChip
          selected={mode === "last7"}
          label={t("dataLayout.dialogs.common.modeLast7")}
          onPress={() => setMode("last7")}
          testID="data-layout-food-mode-last7"
          disabled={busy}
        />
        <ModeChip
          selected={mode === "last30"}
          label={t("dataLayout.dialogs.common.modeLast30")}
          onPress={() => setMode("last30")}
          testID="data-layout-food-mode-last30"
          disabled={busy}
        />
        <ModeChip
          selected={mode === "custom"}
          label={t("dataLayout.dialogs.common.modeCustom")}
          onPress={() => setMode("custom")}
          testID="data-layout-food-mode-custom"
          disabled={busy}
        />
        <ModeChip
          selected={mode === "all"}
          label={t("dataLayout.dialogs.common.modeAll")}
          onPress={() => setMode("all")}
          testID="data-layout-food-mode-all"
          disabled={busy}
        />
      </View>
      {mode === "day" ? (
        <DateField
          label={t("dataLayout.dialogs.common.dayLabel")}
          value={day}
          onChange={setDay}
          testID="data-layout-food-day-input"
          placeholder={t("dataLayout.dialogs.common.datePlaceholder")}
        />
      ) : null}
      {mode === "custom" ? (
        <View className="gap-2">
          <DateField
            label={t("dataLayout.dialogs.common.startLabel")}
            value={startDay}
            onChange={setStartDay}
            testID="data-layout-food-start-input"
            placeholder={t("dataLayout.dialogs.common.datePlaceholder")}
          />
          <DateField
            label={t("dataLayout.dialogs.common.endLabel")}
            value={endDay}
            onChange={setEndDay}
            testID="data-layout-food-end-input"
            placeholder={t("dataLayout.dialogs.common.datePlaceholder")}
          />
        </View>
      ) : null}
      <PreviewBlock
        entries={preview.entryCount}
        days={preview.days}
        failed={preview.failed}
        previewDaysLabel="dataLayout.dialogs.common.previewDays"
        testID="data-layout-food-preview"
      />
      <VaultToggle
        checked={keepVault}
        onToggle={() => setKeepVault((value) => !value)}
        testID="data-layout-food-vault-toggle"
      />
      <View className="flex-row flex-wrap justify-end gap-2">
        <ActionButton
          label={t("dataLayout.dialogs.cancel")}
          accessibilityLabel={t("dataLayout.dialogs.cancel")}
          onPress={onCancel}
          disabled={busy}
          variant="neutral"
        />
        <ActionButton
          testID="data-layout-food-confirm"
          label={t("dataLayout.dialogs.foodLog.action")}
          accessibilityLabel={t("dataLayout.dialogs.foodLog.action")}
          onPress={() => onConfirm(selection, !keepVault)}
          disabled={busy || preview.failed > 0 || preview.entryCount === 0}
          variant="danger"
        />
      </View>
    </ModalShell>
  );
}

function HistoryDialog({
  onCancel,
  onConfirm,
  busy,
}: {
  onCancel: () => void;
  onConfirm: (cutoffDay: string, keepToday: boolean, permanent: boolean) => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const today = useMemo(() => formatLocalDayKey(new Date()), []);
  const [cutoffDay, setCutoffDay] = useState(today);
  const [keepToday, setKeepToday] = useState(true);
  const [keepVault, setKeepVault] = useState(true);
  const preview = useMemo(
    () => previewHistoryCleanup({ cutoffDay, keepToday }),
    [cutoffDay, keepToday],
  );
  return (
    <ModalShell
      testID="data-layout-history-dialog"
      title={t("dataLayout.dialogs.history.title")}
      onCancel={onCancel}
      cancelLabel={t("dataLayout.dialogs.close")}
    >
      <Text className="text-sm text-zinc-700 dark:text-zinc-300">
        {t("dataLayout.dialogs.history.body")}
      </Text>
      <DateField
        label={t("dataLayout.dialogs.history.cutoffLabel")}
        value={cutoffDay}
        onChange={setCutoffDay}
        testID="data-layout-history-cutoff-input"
        placeholder={t("dataLayout.dialogs.common.datePlaceholder")}
      />
      <CheckboxRow
        checked={keepToday}
        label={t("dataLayout.dialogs.history.keepToday")}
        onToggle={() => setKeepToday((value) => !value)}
        testID="data-layout-history-keep-today"
      />
      <PreviewBlock
        entries={preview.entryCount}
        days={preview.days}
        failed={preview.failed}
        previewDaysLabel="dataLayout.dialogs.common.previewDays"
        testID="data-layout-history-preview"
      />
      <VaultToggle
        checked={keepVault}
        onToggle={() => setKeepVault((value) => !value)}
        testID="data-layout-history-vault-toggle"
      />
      <View className="flex-row flex-wrap justify-end gap-2">
        <ActionButton
          label={t("dataLayout.dialogs.cancel")}
          accessibilityLabel={t("dataLayout.dialogs.cancel")}
          onPress={onCancel}
          disabled={busy}
          variant="neutral"
        />
        <ActionButton
          testID="data-layout-history-confirm"
          label={t("dataLayout.dialogs.history.action")}
          accessibilityLabel={t("dataLayout.dialogs.history.action")}
          onPress={() => onConfirm(cutoffDay, keepToday, !keepVault)}
          disabled={busy || preview.failed > 0 || preview.entryCount === 0}
          variant="danger"
        />
      </View>
    </ModalShell>
  );
}

function WeightLogDialog({
  onCancel,
  onConfirm,
  busy,
}: {
  onCancel: () => void;
  onConfirm: (selection: WeightLogSelection, permanent: boolean) => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<
    "day" | "last7" | "last30" | "custom" | "all"
  >("last30");
  const today = useMemo(() => formatLocalDayKey(new Date()), []);
  const [day, setDay] = useState(today);
  const [startDay, setStartDay] = useState(addDaysToLocalDay(today, -29));
  const [endDay, setEndDay] = useState(today);
  const [keepVault, setKeepVault] = useState(true);
  const selection: WeightLogSelection = useMemo(() => {
    if (mode === "all") return { mode: "all" };
    if (mode === "day") return { mode: "day", day };
    if (mode === "last7") {
      return {
        mode: "range",
        startDay: addDaysToLocalDay(today, -6),
        endDay: today,
      };
    }
    if (mode === "last30") {
      return {
        mode: "range",
        startDay: addDaysToLocalDay(today, -29),
        endDay: today,
      };
    }
    return { mode: "range", startDay, endDay };
  }, [day, endDay, mode, startDay, today]);
  const preview = useMemo(() => previewWeightLogCleanup(selection), [selection]);
  return (
    <ModalShell
      testID="data-layout-weight-dialog"
      title={t("dataLayout.dialogs.weightLog.title")}
      onCancel={onCancel}
      cancelLabel={t("dataLayout.dialogs.close")}
    >
      <Text className="text-sm text-zinc-700 dark:text-zinc-300">
        {t("dataLayout.dialogs.weightLog.body")}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <ModeChip
          selected={mode === "day"}
          label={t("dataLayout.dialogs.common.modeDay")}
          onPress={() => setMode("day")}
          disabled={busy}
        />
        <ModeChip
          selected={mode === "last7"}
          label={t("dataLayout.dialogs.common.modeLast7")}
          onPress={() => setMode("last7")}
          disabled={busy}
        />
        <ModeChip
          selected={mode === "last30"}
          label={t("dataLayout.dialogs.common.modeLast30")}
          onPress={() => setMode("last30")}
          disabled={busy}
        />
        <ModeChip
          selected={mode === "custom"}
          label={t("dataLayout.dialogs.common.modeCustom")}
          onPress={() => setMode("custom")}
          disabled={busy}
        />
        <ModeChip
          selected={mode === "all"}
          label={t("dataLayout.dialogs.common.modeAll")}
          onPress={() => setMode("all")}
          disabled={busy}
        />
      </View>
      {mode === "day" ? (
        <DateField
          label={t("dataLayout.dialogs.common.dayLabel")}
          value={day}
          onChange={setDay}
          placeholder={t("dataLayout.dialogs.common.datePlaceholder")}
        />
      ) : null}
      {mode === "custom" ? (
        <View className="gap-2">
          <DateField
            label={t("dataLayout.dialogs.common.startLabel")}
            value={startDay}
            onChange={setStartDay}
            placeholder={t("dataLayout.dialogs.common.datePlaceholder")}
          />
          <DateField
            label={t("dataLayout.dialogs.common.endLabel")}
            value={endDay}
            onChange={setEndDay}
            placeholder={t("dataLayout.dialogs.common.datePlaceholder")}
          />
        </View>
      ) : null}
      <PreviewBlock
        entries={preview.entryCount}
        days={preview.days}
        failed={preview.failed}
        previewDaysLabel="dataLayout.dialogs.common.previewDays"
        testID="data-layout-weight-preview"
      />
      <VaultToggle
        checked={keepVault}
        onToggle={() => setKeepVault((value) => !value)}
      />
      <View className="flex-row flex-wrap justify-end gap-2">
        <ActionButton
          label={t("dataLayout.dialogs.cancel")}
          accessibilityLabel={t("dataLayout.dialogs.cancel")}
          onPress={onCancel}
          disabled={busy}
          variant="neutral"
        />
        <ActionButton
          testID="data-layout-weight-confirm"
          label={t("dataLayout.dialogs.weightLog.action")}
          accessibilityLabel={t("dataLayout.dialogs.weightLog.action")}
          onPress={() => onConfirm(selection, !keepVault)}
          disabled={busy || preview.failed > 0 || preview.entryCount === 0}
          variant="danger"
        />
      </View>
    </ModalShell>
  );
}

function VaultContextTagList({
  tags,
  testID,
}: {
  tags: string[];
  testID?: string;
}) {
  const { t } = useTranslation();
  if (!tags.length) return null;
  return (
    <View
      testID={testID}
      className="flex-row flex-wrap gap-1"
      accessibilityRole="summary"
      accessibilityLabel={t("dataLayout.recovery.contextTagsLabel", {
        tags: tags.map((tag) => t(`dataLayout.vaultContext.${tag}`)).join(", "),
      })}
    >
      {tags.map((tag) => (
        <Text
          key={tag}
          testID={testID ? `${testID}-${tag}` : undefined}
          className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
        >
          {t(`dataLayout.vaultContext.${tag}`)}
        </Text>
      ))}
    </View>
  );
}

function VaultDialog({
  batches,
  busy,
  language,
  onCancel,
  onRestoreBatch,
  onRestoreAll,
}: {
  batches: VaultBatch[];
  busy: boolean;
  language: string;
  onCancel: () => void;
  onRestoreBatch: (batchId: string) => void;
  onRestoreAll: () => void;
}) {
  const { t } = useTranslation();
  return (
    <ModalShell
      testID="data-layout-vault-dialog"
      title={t("dataLayout.recovery.button")}
      onCancel={onCancel}
      cancelLabel={t("dataLayout.recovery.close")}
    >
      {batches.length === 0 ? (
        <Text className="text-sm text-zinc-600 dark:text-zinc-300">
          {t("dataLayout.recovery.emptyDialogBody")}
        </Text>
      ) : (
        <>
          <Text className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
            {t("dataLayout.recovery.listTitle")}
          </Text>
          {batches.map((batch) => {
            const scopeLabel = batch.metadata.labelKey
              ? t(batch.metadata.labelKey)
              : t(`dataLayout.vaultScope.${batch.scope}`);
            const range = formatDayRange(
              batch.metadata.startDay,
              batch.metadata.endDay,
            );
            return (
              <View
                key={batch.id}
                testID={`data-layout-vault-batch-${batch.id}`}
                className="gap-2 rounded-xl border border-zinc-200 p-3 dark:border-zinc-700"
              >
                <Text className="text-sm font-semibold text-zinc-900 dark:text-white">
                  {scopeLabel}
                </Text>
                {batch.metadata.contextTags?.length ? (
                  <VaultContextTagList
                    testID={`data-layout-vault-context-${batch.id}`}
                    tags={batch.metadata.contextTags}
                  />
                ) : null}
                {range ? (
                  <Text className="text-xs text-zinc-600 dark:text-zinc-300">
                    {t("dataLayout.recovery.rangeLabel", { range })}
                  </Text>
                ) : null}
                <Text className="text-xs text-zinc-600 dark:text-zinc-300">
                  {t("dataLayout.recovery.batchMeta", {
                    entries: batch.entries,
                    deletedAt: isolateLtr(
                      formatDateTime(batch.deletedAt, language),
                    ),
                    expiresAt: isolateLtr(
                      formatDateTime(batch.expiresAt, language),
                    ),
                  })}
                </Text>
                <ActionButton
                  compact
                  testID={`data-layout-vault-restore-${batch.id}`}
                  label={t("dataLayout.recovery.restoreButton")}
                  accessibilityLabel={t("dataLayout.recovery.restoreButton")}
                  onPress={() => onRestoreBatch(batch.id)}
                  disabled={busy}
                  variant="primary"
                />
              </View>
            );
          })}
          <ActionButton
            testID="data-layout-vault-restore-all"
            label={t("dataLayout.recovery.restoreAllButton")}
            accessibilityLabel={t("dataLayout.recovery.restoreAllButton")}
            onPress={onRestoreAll}
            disabled={busy}
            variant="neutral"
          />
        </>
      )}
      <ActionButton
        testID="data-layout-vault-close"
        label={t("dataLayout.recovery.close")}
        accessibilityLabel={t("dataLayout.recovery.close")}
        onPress={onCancel}
        disabled={busy}
        variant="neutral"
      />
    </ModalShell>
  );
}

function AllEntriesDialog({
  onCancel,
  onConfirm,
  busy,
}: {
  onCancel: () => void;
  onConfirm: (alsoResetLayoutsAndPreferences: boolean) => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const [step, setStep] = useState<1 | 2>(1);
  const [acknowledged, setAcknowledged] = useState(false);
  const [alsoReset, setAlsoReset] = useState(false);
  return (
    <ModalShell
      testID="data-layout-all-entries-dialog"
      title={t("dataLayout.dialogs.allEntries.title")}
      onCancel={onCancel}
      cancelLabel={t("dataLayout.dialogs.cancel")}
    >
      {step === 1 ? (
        <>
          <Text className="text-sm text-zinc-700 dark:text-zinc-300">
            {t("dataLayout.dialogs.allEntries.body")}
          </Text>
          <CheckboxRow
            testID="data-layout-all-entries-ack"
            checked={acknowledged}
            label={t("dataLayout.dialogs.allEntries.acknowledge")}
            onToggle={() => setAcknowledged((value) => !value)}
            disabled={busy}
          />
          <CheckboxRow
            testID="data-layout-all-entries-reset-toggle"
            checked={alsoReset}
            label={t("dataLayout.dialogs.allEntries.resetLayoutsToggle")}
            onToggle={() => setAlsoReset((value) => !value)}
            disabled={busy}
          />
          <View className="flex-row flex-wrap justify-end gap-2">
            <ActionButton
              label={t("dataLayout.dialogs.cancel")}
              accessibilityLabel={t("dataLayout.dialogs.cancel")}
              onPress={onCancel}
              disabled={busy}
              variant="neutral"
            />
            <ActionButton
              testID="data-layout-all-entries-continue"
              label={t("dataLayout.dialogs.allEntries.continueAction")}
              accessibilityLabel={t(
                "dataLayout.dialogs.allEntries.continueAction",
              )}
              onPress={() => setStep(2)}
              disabled={busy || !acknowledged}
              variant="dangerOutline"
            />
          </View>
        </>
      ) : (
        <>
          <Text className="text-sm text-zinc-700 dark:text-zinc-300">
            {t("dataLayout.dialogs.allEntries.bodyStep2")}
          </Text>
          <Text className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            {t("dataLayout.dialogs.allEntries.signInNotice")}
          </Text>
          <View className="flex-row flex-wrap justify-end gap-2">
            <ActionButton
              testID="data-layout-all-entries-back"
              label={t("dataLayout.dialogs.cancel")}
              accessibilityLabel={t("dataLayout.dialogs.cancel")}
              onPress={() => setStep(1)}
              disabled={busy}
              variant="neutral"
            />
            <ActionButton
              testID="data-layout-all-entries-confirm"
              label={t("dataLayout.dialogs.allEntries.action")}
              accessibilityLabel={t("dataLayout.dialogs.allEntries.action")}
              onPress={() => onConfirm(alsoReset)}
              disabled={busy}
              variant="danger"
            />
          </View>
        </>
      )}
    </ModalShell>
  );
}

function FactoryResetDialog({
  onCancel,
  onConfirm,
  busy,
}: {
  onCancel: () => void;
  onConfirm: () => void;
  busy: boolean;
}) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState("");
  const trimmed = typed.trim();
  const confirmed = trimmed === "RESET" || trimmed === "حذف";
  return (
    <ModalShell
      testID="data-layout-factory-dialog"
      title={t("dataLayout.dialogs.factory.title")}
      onCancel={onCancel}
      cancelLabel={t("dataLayout.dialogs.cancel")}
    >
      <Text className="text-sm text-zinc-700 dark:text-zinc-300">
        {t("dataLayout.dialogs.factory.body")}
      </Text>
      <Text className="text-sm font-semibold text-red-700 dark:text-red-300">
        {t("dataLayout.dialogs.factory.warning")}
      </Text>
      <DateField
        label={t("dataLayout.dialogs.factory.typedLabel")}
        value={typed}
        onChange={setTyped}
        testID="data-layout-factory-input"
        placeholder={t("dataLayout.dialogs.factory.typedPlaceholder")}
      />
      {trimmed.length > 0 && !confirmed ? (
        <Text className="text-xs text-red-700 dark:text-red-300">
          {t("dataLayout.dialogs.factory.typedMismatch")}
        </Text>
      ) : null}
      <View className="flex-row flex-wrap justify-end gap-2">
        <ActionButton
          label={t("dataLayout.dialogs.cancel")}
          accessibilityLabel={t("dataLayout.dialogs.cancel")}
          onPress={onCancel}
          disabled={busy}
          variant="neutral"
        />
        <ActionButton
          testID="data-layout-factory-confirm"
          label={t("dataLayout.dialogs.factory.action")}
          accessibilityLabel={t("dataLayout.dialogs.factory.action")}
          accessibilityHint={t("dataLayout.dialogs.factory.warning")}
          onPress={onConfirm}
          disabled={busy || !confirmed}
          variant="danger"
        />
      </View>
    </ModalShell>
  );
}
