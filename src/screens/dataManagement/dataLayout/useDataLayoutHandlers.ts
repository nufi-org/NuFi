import { router } from "expo-router";
import { useCallback } from "react";
import { deleteAllEntriesKeepAccount } from "../accountActions";
import { performLocalFactoryReset } from "../factoryReset";
import { clearLabAndCalibrationData } from "../labManager";
import {
  resetAllLayoutsWithUndo,
  resetScreenLayoutToDefault,
  restorePersonalLayoutSnapshot,
  savePersonalLayoutSnapshot,
  undoLayoutAction,
} from "../layoutManager";
import {
  deleteFoodLogSelection,
  deleteHistorySelection,
  deleteWeightLogSelection,
  restoreAllVaultBatches,
  restoreVaultBatchById,
  type FoodLogSelection,
  type WeightLogSelection,
} from "../logsManager";
import {
  resetPreferencesToDefault,
  undoPreferenceReset,
} from "../preferencesManager";
import { purgeVaultPermanently } from "../vault";
import type { DialogState, UndoNotice } from "./helpers";
import type { RunDataAction } from "./useDataLayoutState";

type SetUndoNotice = (notice: UndoNotice) => void;

function useLayoutResetHandlers({
  dialog,
  runAction,
  setUndoNotice,
}: {
  dialog: DialogState;
  runAction: RunDataAction;
  setUndoNotice: SetUndoNotice;
}) {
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
  }, [dialog, runAction, setUndoNotice]);
  const handleGlobalLayoutConfirm = useCallback(() => {
    setUndoNotice(null);
    void runAction("global-layout", () => resetAllLayoutsWithUndo(), {
      onSuccess: () => setUndoNotice({ kind: "global" }),
    });
  }, [runAction, setUndoNotice]);
  const handlePreferencesConfirm = useCallback(() => {
    setUndoNotice(null);
    void runAction("preferences", () => resetPreferencesToDefault(), {
      onSuccess: () => setUndoNotice({ kind: "preferences" }),
    });
  }, [runAction, setUndoNotice]);
  const runUndo = useCallback(
    (notice: Exclude<UndoNotice, null>) => {
      void runAction(
        `undo:${notice.kind}:${notice.kind === "screen" ? notice.screenId : ""}`,
        () => {
          if (notice.kind === "screen") {
            return undoLayoutAction(notice.screenId);
          }
          if (notice.kind === "global") return undoLayoutAction();
          return undoPreferenceReset();
        },
        { onSuccess: () => setUndoNotice(null) },
      );
    },
    [runAction, setUndoNotice],
  );
  return {
    handleScreenResetConfirm,
    handleGlobalLayoutConfirm,
    handlePreferencesConfirm,
    runUndo,
  };
}

function useMaintenanceHandlers({
  runAction,
  setUndoNotice,
}: {
  runAction: RunDataAction;
  setUndoNotice: SetUndoNotice;
}) {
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
    void runAction("factory-reset", () => performLocalFactoryReset(), {
      onSuccess: () => {
        setUndoNotice(null);
        try {
          router.replace("/onboarding");
        } catch {
          // Navigation may be unavailable in isolated tests.
        }
      },
    });
  }, [runAction, setUndoNotice]);
  const handleLabCleanup = useCallback(() => {
    void runAction("lab-cleanup", () => clearLabAndCalibrationData());
  }, [runAction]);
  return {
    handleRestoreBatch,
    handleRestoreAll,
    handlePurgeVault,
    handleFactoryReset,
    handleLabCleanup,
  };
}

function useSelectionHandlers({ runAction }: { runAction: RunDataAction }) {
  const handleSaveSnapshot = useCallback(
    (screenId: string) => {
      void runAction(`save-snapshot:${screenId}`, () =>
        savePersonalLayoutSnapshot(screenId),
      );
    },
    [runAction],
  );
  const handleRestoreSnapshot = useCallback(
    (screenId: string) => {
      void runAction(`restore-snapshot:${screenId}`, () =>
        restorePersonalLayoutSnapshot(screenId),
      );
    },
    [runAction],
  );
  const handleFoodConfirm = useCallback(
    (selection: FoodLogSelection, permanent: boolean) => {
      void runAction(
        "delete-food-log",
        () => deleteFoodLogSelection(selection, { permanent }),
        { finalize: true },
      );
    },
    [runAction],
  );
  const handleHistoryConfirm = useCallback(
    (cutoffDay: string, keepToday: boolean, permanent: boolean) => {
      void runAction(
        "delete-history",
        () => deleteHistorySelection({ cutoffDay, keepToday, permanent }),
        { finalize: true },
      );
    },
    [runAction],
  );
  const handleWeightConfirm = useCallback(
    (selection: WeightLogSelection, permanent: boolean) => {
      void runAction(
        "delete-weight-log",
        () => deleteWeightLogSelection(selection, { permanent }),
        { finalize: true },
      );
    },
    [runAction],
  );
  const handleAllEntriesConfirm = useCallback(
    (alsoResetLayoutsAndPreferences: boolean) => {
      void runAction("delete-all-entries", () =>
        deleteAllEntriesKeepAccount({
          resetLayouts: alsoResetLayoutsAndPreferences,
          resetPreferences: alsoResetLayoutsAndPreferences,
        }),
      );
    },
    [runAction],
  );
  return {
    handleSaveSnapshot,
    handleRestoreSnapshot,
    handleFoodConfirm,
    handleHistoryConfirm,
    handleWeightConfirm,
    handleAllEntriesConfirm,
  };
}

export function useDataLayoutHandlers({
  dialog,
  runAction,
  setUndoNotice,
}: {
  dialog: DialogState;
  runAction: RunDataAction;
  setUndoNotice: SetUndoNotice;
}) {
  const layoutHandlers = useLayoutResetHandlers({
    dialog,
    runAction,
    setUndoNotice,
  });
  const maintenance = useMaintenanceHandlers({ runAction, setUndoNotice });
  const selections = useSelectionHandlers({ runAction });
  return { ...layoutHandlers, ...maintenance, ...selections };
}
