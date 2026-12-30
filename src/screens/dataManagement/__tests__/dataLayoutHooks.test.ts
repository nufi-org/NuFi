import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { router, useFocusEffect } from "expo-router";
import { deleteAllEntriesKeepAccount, finalizeDataMutation } from "../accountActions";
import { performLocalFactoryReset } from "../factoryReset";
import { clearLabAndCalibrationData } from "../labManager";
import {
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
} from "../logsManager";
import { undoPreferenceReset } from "../preferencesManager";
import { pruneExpiredVaultBatches, purgeVaultPermanently } from "../vault";
import { readScreenSnapshot } from "../dataLayout/helpers";
import { useDataLayoutHandlers } from "../dataLayout/useDataLayoutHandlers";
import { useDataLayoutState, type RunDataAction } from "../dataLayout/useDataLayoutState";
import {
  endDataOperation,
  prepareForDataMutation,
  tryBeginDataOperation,
} from "../raceGuard";
import { createOutcome } from "../types";

jest.mock("expo-router", () => ({
  router: { replace: jest.fn() },
  useFocusEffect: jest.fn(),
}));

jest.mock("../accountActions", () => ({
  deleteAllEntriesKeepAccount: jest.fn(() => ({ deleted: 1, skipped: 0, failed: 0 })),
  finalizeDataMutation: jest.fn(),
}));

jest.mock("../factoryReset", () => ({
  performLocalFactoryReset: jest.fn(() => ({ deleted: 2, skipped: 0, failed: 0 })),
}));

jest.mock("../labManager", () => ({
  clearLabAndCalibrationData: jest.fn(() => ({ deleted: 3, skipped: 0, failed: 0 })),
}));

jest.mock("../layoutManager", () => ({
  resetAllLayoutsWithUndo: jest.fn(() => ({ deleted: 4, skipped: 0, failed: 0 })),
  resetScreenLayoutToDefault: jest.fn(() => ({ deleted: 5, skipped: 0, failed: 0 })),
  restorePersonalLayoutSnapshot: jest.fn(() => ({ deleted: 6, skipped: 0, failed: 0 })),
  savePersonalLayoutSnapshot: jest.fn(() => ({ deleted: 0, skipped: 0, failed: 0 })),
  undoLayoutAction: jest.fn(() => ({ deleted: 0, skipped: 0, failed: 0, undone: true })),
}));

jest.mock("../logsManager", () => ({
  deleteFoodLogSelection: jest.fn(() => ({ deleted: 7, skipped: 0, failed: 0 })),
  deleteHistorySelection: jest.fn(() => ({ deleted: 8, skipped: 0, failed: 0 })),
  deleteWeightLogSelection: jest.fn(() => ({ deleted: 9, skipped: 0, failed: 0 })),
  restoreAllVaultBatches: jest.fn(() => ({ restored: 2, deleted: 0, skipped: 0, failed: 0 })),
  restoreVaultBatchById: jest.fn(() => ({ restored: 1, deleted: 0, skipped: 0, failed: 0 })),
}));

jest.mock("../preferencesManager", () => ({
  resetPreferencesToDefault: jest.fn(() => ({ deleted: 10, skipped: 0, failed: 0 })),
  undoPreferenceReset: jest.fn(() => ({ deleted: 0, skipped: 0, failed: 0, undone: true })),
}));

jest.mock("../vault", () => ({
  pruneExpiredVaultBatches: jest.fn(),
  purgeVaultPermanently: jest.fn(() => ({ deleted: 11, skipped: 0, failed: 0 })),
}));

jest.mock("../raceGuard", () => ({
  tryBeginDataOperation: jest.fn(() => true),
  endDataOperation: jest.fn(),
  prepareForDataMutation: jest.fn(),
}));

jest.mock("../dataLayout/helpers", () => ({
  readScreenSnapshot: jest.fn(() => ({ generation: 1 })),
}));

const renderHandlers = (
  dialog: Parameters<typeof useDataLayoutHandlers>[0]["dialog"],
  runAction = jest.fn<Promise<void>, Parameters<RunDataAction>>(async () => {}),
) => {
  const setUndoNotice = jest.fn();
  let latest!: ReturnType<typeof useDataLayoutHandlers>;
  const Harness = () => {
    latest = useDataLayoutHandlers({ dialog, runAction, setUndoNotice });
    return null;
  };
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(React.createElement(Harness));
  });
  return {
    get current() {
      return latest;
    },
    runAction,
    setUndoNotice,
    unmount: () => act(() => renderer.unmount()),
  };
};

describe("useDataLayoutHandlers", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("wires layout reset confirmations and ignores screen confirmations for other dialogs", () => {
    const noop = renderHandlers({ kind: "preferences" });
    noop.current.handleScreenResetConfirm();
    expect(noop.runAction).not.toHaveBeenCalled();
    noop.unmount();

    const screen = renderHandlers({
      kind: "screenLayout",
      screenId: "home",
      titleKey: "home.title",
    });
    screen.current.handleScreenResetConfirm();
    expect(screen.setUndoNotice).toHaveBeenCalledWith(null);
    expect(screen.runAction).toHaveBeenCalledWith(
      "screen-layout:home",
      expect.any(Function),
      { onSuccess: expect.any(Function) },
    );
    const [actionId, operation, options] = screen.runAction.mock.calls[0]!;
    expect(actionId).toBe("screen-layout:home");
    expect(operation()).toMatchObject({ deleted: 5 });
    expect(resetScreenLayoutToDefault).toHaveBeenCalledWith("home");
    options?.onSuccess?.(createOutcome({}));
    expect(screen.setUndoNotice).toHaveBeenLastCalledWith({
      kind: "screen",
      screenId: "home",
    });
    screen.unmount();

    const global = renderHandlers({ kind: "globalLayout" });
    global.current.handleGlobalLayoutConfirm();
    const [globalId, globalOp, globalOptions] = global.runAction.mock.calls[0]!;
    expect(globalId).toBe("global-layout");
    expect(globalOp()).toMatchObject({ deleted: 4 });
    globalOptions?.onSuccess?.(createOutcome({}));
    expect(global.setUndoNotice).toHaveBeenLastCalledWith({ kind: "global" });
    global.unmount();

    const preferences = renderHandlers({ kind: "preferences" });
    preferences.current.handlePreferencesConfirm();
    const [prefId, prefOp, prefOptions] = preferences.runAction.mock.calls[0]!;
    expect(prefId).toBe("preferences");
    expect(prefOp()).toMatchObject({ deleted: 10 });
    prefOptions?.onSuccess?.(createOutcome({}));
    expect(preferences.setUndoNotice).toHaveBeenLastCalledWith({
      kind: "preferences",
    });
    preferences.unmount();
  });

  it("runs the matching undo operation for each undo notice kind", () => {
    const harness = renderHandlers(null);
    try {
      harness.current.runUndo({ kind: "screen", screenId: "foods" });
      harness.current.runUndo({ kind: "global" });
      harness.current.runUndo({ kind: "preferences" });

      const calls = harness.runAction.mock.calls;
      expect(calls.map(([id]) => id)).toEqual([
        "undo:screen:foods",
        "undo:global:",
        "undo:preferences:",
      ]);
      expect(calls[0]![1]()).toMatchObject({ undone: true });
      expect(undoLayoutAction).toHaveBeenCalledWith("foods");
      calls[1]![1]();
      expect(undoLayoutAction).toHaveBeenCalledWith();
      calls[2]![1]();
      expect(undoPreferenceReset).toHaveBeenCalled();
      calls[0]![2]?.onSuccess?.(createOutcome({}));
      expect(harness.setUndoNotice).toHaveBeenCalledWith(null);
    } finally {
      harness.unmount();
    }
  });

  it("wires maintenance actions including factory reset navigation fallback", () => {
    const harness = renderHandlers(null);
    try {
      harness.current.handleRestoreBatch("batch-1");
      harness.current.handleRestoreAll();
      harness.current.handlePurgeVault();
      harness.current.handleFactoryReset();
      harness.current.handleLabCleanup();

      const calls = harness.runAction.mock.calls;
      expect(calls.map(([id]) => id)).toEqual([
        "restore-vault:batch-1",
        "restore-vault-all",
        "purge-vault",
        "factory-reset",
        "lab-cleanup",
      ]);
      calls[0]![1]();
      expect(restoreVaultBatchById).toHaveBeenCalledWith("batch-1");
      expect(calls[0]![2]).toMatchObject({ finalize: true, closeDialog: false });
      calls[1]![1]();
      expect(restoreAllVaultBatches).toHaveBeenCalled();
      expect(calls[1]![2]).toMatchObject({ finalize: true, closeDialog: false });
      calls[2]![1]();
      expect(purgeVaultPermanently).toHaveBeenCalled();
      calls[3]![1]();
      expect(performLocalFactoryReset).toHaveBeenCalled();
      calls[4]![1]();
      expect(clearLabAndCalibrationData).toHaveBeenCalled();

      jest.mocked(router.replace).mockImplementation(() => {
        throw new Error("navigation unavailable");
      });
      expect(() => calls[3]![2]?.onSuccess?.(createOutcome({}))).not.toThrow();
      expect(harness.setUndoNotice).toHaveBeenCalledWith(null);
      expect(router.replace).toHaveBeenCalledWith("/onboarding");
    } finally {
      harness.unmount();
    }
  });

  it("wires snapshot and deletion confirmation actions with their options", () => {
    const harness = renderHandlers(null);
    try {
      harness.current.handleSaveSnapshot("home");
      harness.current.handleRestoreSnapshot("home");
      harness.current.handleFoodConfirm({ mode: "day", day: "2026-01-01" }, true);
      harness.current.handleHistoryConfirm("2026-01-01", true, false);
      harness.current.handleWeightConfirm({ mode: "all" }, false);
      harness.current.handleAllEntriesConfirm(true);
      harness.current.handleAllEntriesConfirm(false);

      const calls = harness.runAction.mock.calls;
      expect(calls.map(([id]) => id)).toEqual([
        "save-snapshot:home",
        "restore-snapshot:home",
        "delete-food-log",
        "delete-history",
        "delete-weight-log",
        "delete-all-entries",
        "delete-all-entries",
      ]);
      calls[0]![1]();
      expect(savePersonalLayoutSnapshot).toHaveBeenCalledWith("home");
      calls[1]![1]();
      expect(restorePersonalLayoutSnapshot).toHaveBeenCalledWith("home");
      calls[2]![1]();
      expect(deleteFoodLogSelection).toHaveBeenCalledWith(
        { mode: "day", day: "2026-01-01" },
        { permanent: true },
      );
      expect(calls[2]![2]).toMatchObject({ finalize: true });
      calls[3]![1]();
      expect(deleteHistorySelection).toHaveBeenCalledWith({
        cutoffDay: "2026-01-01",
        keepToday: true,
        permanent: false,
      });
      calls[4]![1]();
      expect(deleteWeightLogSelection).toHaveBeenCalledWith(
        { mode: "all" },
        { permanent: false },
      );
      calls[5]![1]();
      expect(deleteAllEntriesKeepAccount).toHaveBeenCalledWith({
        resetLayouts: true,
        resetPreferences: true,
      });
      calls[6]![1]();
      expect(deleteAllEntriesKeepAccount).toHaveBeenLastCalledWith({
        resetLayouts: false,
        resetPreferences: false,
      });
    } finally {
      harness.unmount();
    }
  });
});

describe("useDataLayoutState", () => {
  const renderState = () => {
    let latest!: ReturnType<typeof useDataLayoutState>;
    const Harness = () => {
      latest = useDataLayoutState();
      return null;
    };
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(React.createElement(Harness));
    });
    return {
      get current() {
        return latest;
      },
      unmount: () => act(() => renderer.unmount()),
    };
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(tryBeginDataOperation).mockReturnValue(true);
    jest
      .mocked(prepareForDataMutation)
      .mockImplementation(() => undefined);
    jest.mocked(readScreenSnapshot).mockReturnValue({ generation: 1 } as never);
  });

  it("prunes expired vault batches and refreshes the snapshot on focus", () => {
    const harness = renderState();
    try {
      expect(harness.current.snapshot).toEqual({ generation: 1 });
      const focusCallback = jest.mocked(useFocusEffect).mock.calls.at(-1)?.[0];
      expect(focusCallback).toEqual(expect.any(Function));
      jest.mocked(readScreenSnapshot).mockReturnValue({ generation: 2 } as never);
      act(() => {
        focusCallback?.();
      });
      expect(pruneExpiredVaultBatches).toHaveBeenCalled();
      expect(harness.current.snapshot).toEqual({ generation: 2 });
    } finally {
      harness.unmount();
    }
  });

  it("executes a successful action, finalizes it, invokes onSuccess, closes the dialog, and refreshes", async () => {
    const harness = renderState();
    try {
      act(() => harness.current.setDialog({ kind: "preferences" }));
      expect(harness.current.dialog).toEqual({ kind: "preferences" });

      const result = createOutcome({ deleted: 2 });
      const onSuccess = jest.fn();
      jest.mocked(readScreenSnapshot).mockReturnValue({ generation: 3 } as never);
      await act(async () => {
        await harness.current.runAction("preferences", async () => result, {
          finalize: true,
          onSuccess,
        });
      });

      expect(prepareForDataMutation).toHaveBeenCalled();
      expect(finalizeDataMutation).toHaveBeenCalled();
      expect(onSuccess).toHaveBeenCalledWith(result);
      expect(harness.current.outcome).toEqual(result);
      expect(harness.current.dialog).toBeNull();
      expect(harness.current.busy).toBe(false);
      expect(harness.current.snapshot).toEqual({ generation: 3 });
      expect(endDataOperation).toHaveBeenCalledWith("preferences");
    } finally {
      harness.unmount();
    }
  });

  it("skips onSuccess on failed results and preserves dialogs when closeDialog is false", async () => {
    const harness = renderState();
    try {
      act(() => harness.current.setDialog({ kind: "vault" }));
      const failed = createOutcome({ failed: 1, errors: ["boom"] });
      const onSuccess = jest.fn();
      await act(async () => {
        await harness.current.runAction("restore-vault-all", () => failed, {
          finalize: true,
          closeDialog: false,
          onSuccess,
        });
      });
      expect(onSuccess).not.toHaveBeenCalled();
      expect(harness.current.outcome).toEqual(failed);
      expect(harness.current.dialog).toEqual({ kind: "vault" });
      expect(finalizeDataMutation).toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });

  it("ignores actions when the race guard rejects starting a data operation", async () => {
    const harness = renderState();
    try {
      jest.mocked(tryBeginDataOperation).mockReturnValue(false);
      const operation = jest.fn(() => createOutcome({}));
      await act(async () => {
        await harness.current.runAction("blocked", operation);
      });
      expect(operation).not.toHaveBeenCalled();
      expect(prepareForDataMutation).not.toHaveBeenCalled();
      expect(harness.current.busy).toBe(false);
      expect(endDataOperation).not.toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });

  it("tracks busy state while an action is in flight and ignores concurrent actions", async () => {
    const harness = renderState();
    try {
      let resolveOperation!: (value: ReturnType<typeof createOutcome>) => void;
      const pending = new Promise<ReturnType<typeof createOutcome>>((resolve) => {
        resolveOperation = resolve;
      });
      const firstOperation = jest.fn(() => pending);
      const secondOperation = jest.fn(() => createOutcome({}));
      let firstRun!: Promise<void>;
      act(() => {
        firstRun = harness.current.runAction("slow", firstOperation);
      });
      expect(harness.current.busy).toBe(true);
      expect(tryBeginDataOperation).toHaveBeenCalledWith("slow");

      await act(async () => {
        await harness.current.runAction("second", secondOperation);
      });
      expect(secondOperation).not.toHaveBeenCalled();

      await act(async () => {
        resolveOperation(createOutcome({ deleted: 1 }));
        await firstRun;
      });
      expect(harness.current.busy).toBe(false);
      expect(harness.current.outcome).toMatchObject({ deleted: 1, failed: 0 });
      expect(endDataOperation).toHaveBeenCalledTimes(1);
    } finally {
      harness.unmount();
    }
  });

  it("records thrown Error and non-Error failures and always clears busy state", async () => {
    const harness = renderState();
    try {
      await act(async () => {
        await harness.current.runAction("error-op", async () => {
          throw new Error("operation exploded");
        });
      });
      expect(harness.current.outcome).toMatchObject({
        failed: 1,
        errors: ["operation exploded"],
      });
      expect(harness.current.busy).toBe(false);
      expect(endDataOperation).toHaveBeenLastCalledWith("error-op");

      await act(async () => {
        await harness.current.runAction("non-error-op", async () => {
          throw "plain failure";
        });
      });
      expect(harness.current.outcome).toMatchObject({
        failed: 1,
        errors: ["data_operation_failed"],
      });
      expect(harness.current.busy).toBe(false);
    } finally {
      harness.unmount();
    }
  });

  it("converts prepareForDataMutation errors into a failed outcome and releases the lock", async () => {
    const harness = renderState();
    try {
      jest.mocked(prepareForDataMutation).mockImplementationOnce(() => {
        throw new Error("race guard exploded");
      });
      const operation = jest.fn(() => createOutcome({}));
      await act(async () => {
        await harness.current.runAction("prepare-fail", operation);
      });
      expect(operation).not.toHaveBeenCalled();
      expect(harness.current.outcome).toMatchObject({
        failed: 1,
        errors: ["race guard exploded"],
      });
      expect(harness.current.busy).toBe(false);
      expect(endDataOperation).toHaveBeenCalledWith("prepare-fail");
    } finally {
      harness.unmount();
    }
  });
});
