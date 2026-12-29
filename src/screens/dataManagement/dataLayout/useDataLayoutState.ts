import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { finalizeDataMutation } from "../accountActions";
import {
  endDataOperation,
  prepareForDataMutation,
  tryBeginDataOperation,
} from "../raceGuard";
import type { DataOperationOutcome } from "../types";
import { createOutcome } from "../types";
import { pruneExpiredVaultBatches } from "../vault";
import type { DialogState, UndoNotice } from "./helpers";
import { readScreenSnapshot } from "./helpers";

export type DataActionOptions = {
  onSuccess?: (result: DataOperationOutcome) => void;
  finalize?: boolean;
  closeDialog?: boolean;
};

export type RunDataAction = (
  actionId: string,
  operation: () => DataOperationOutcome | Promise<DataOperationOutcome>,
  options?: DataActionOptions,
) => Promise<void>;

function beginDataAction({
  actionId,
  inFlightRef,
  setBusyAction,
}: {
  actionId: string;
  inFlightRef: { current: boolean };
  setBusyAction: (value: string | null) => void;
}): boolean {
  if (inFlightRef.current) return false;
  if (!tryBeginDataOperation(actionId)) return false;
  inFlightRef.current = true;
  setBusyAction(actionId);
  return true;
}

function applyDataActionResult({
  result,
  options,
  setDialog,
  setOutcome,
  refresh,
}: {
  result: DataOperationOutcome;
  options: DataActionOptions;
  setDialog: (value: DialogState) => void;
  setOutcome: (value: DataOperationOutcome) => void;
  refresh: () => void;
}): void {
  if (options.finalize) finalizeDataMutation();
  setOutcome(result);
  if (result.failed === 0) options.onSuccess?.(result);
  if (options.closeDialog !== false) setDialog(null);
  refresh();
}

const dataActionFailure = (error: unknown): DataOperationOutcome => {
  const message =
    error instanceof Error ? error.message : "data_operation_failed";
  return createOutcome({ failed: 1, errors: [message] });
};

async function executeDataAction({
  actionId,
  operation,
  options,
  inFlightRef,
  setBusyAction,
  setDialog,
  setOutcome,
  refresh,
}: {
  actionId: string;
  operation: () => DataOperationOutcome | Promise<DataOperationOutcome>;
  options: DataActionOptions;
  inFlightRef: { current: boolean };
  setBusyAction: (value: string | null) => void;
  setDialog: (value: DialogState) => void;
  setOutcome: (value: DataOperationOutcome) => void;
  refresh: () => void;
}): Promise<void> {
  if (!beginDataAction({ actionId, inFlightRef, setBusyAction })) return;
  try {
    prepareForDataMutation();
    const result = await operation();
    applyDataActionResult({ result, options, setDialog, setOutcome, refresh });
  } catch (error) {
    setOutcome(dataActionFailure(error));
  } finally {
    inFlightRef.current = false;
    endDataOperation(actionId);
    setBusyAction(null);
  }
}

export function useDataLayoutState() {
  const [dialog, setDialog] = useState<DialogState>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<DataOperationOutcome | null>(null);
  const [undoNotice, setUndoNotice] = useState<UndoNotice>(null);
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
  const runAction = useCallback<RunDataAction>(
    (actionId, operation, options = {}) =>
      executeDataAction({
        actionId,
        operation,
        options,
        inFlightRef,
        setBusyAction,
        setDialog,
        setOutcome,
        refresh,
      }),
    [refresh],
  );
  return {
    dialog,
    setDialog,
    busy: busyAction !== null,
    outcome,
    setUndoNotice,
    undoNotice,
    snapshot,
    runAction,
  };
}
