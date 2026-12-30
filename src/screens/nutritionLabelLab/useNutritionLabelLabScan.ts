import * as Crypto from "expo-crypto";
import { subscribeAppLifecycle } from "@/src/utils/performance/resumeGuard";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  cancelNutritionLabelLab,
  resetNutritionLabelLabEngine,
  runNutritionLabelLab,
} from "@/src/utils/nutritionLabel/labRuntime";
import { listNutritionLabRecords, saveNutritionLabRecord } from "@/src/utils/nutritionLabel/labSessionStore";
import {
  createManualNutritionLabRecord,
  type NutritionLabSessionRecord,
} from "@/src/utils/nutritionLabel/labSessions";
import {
  classifyNutritionLabError,
  isNutritionLabAbortError,
  type NutritionLabErrorDiagnostic,
  type NutritionLabRunContextInfo,
} from "@/src/utils/nutritionLabel/errors";
import {
  canRetryScan,
  canStartScan,
  getScanRetryBackoffMs,
  parseNormalizedRoi,
  resolveFailureMessageKey,
  type LabTranslate,
  type NutritionLabScanFailure,
  buildScanFailure,
} from "./labHelpers";

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const fallbackDimensions = { width: 1, height: 1 };

interface ScanState {
  key: string;
  isRunning: boolean;
  isBackingOff: boolean;
  failure: NutritionLabScanFailure | null;
  failedAttempts: number;
}

type ScanStatePatch = Partial<Omit<ScanState, "key">>;

interface ScanRuntime {
  isMounted: () => boolean;
  isFocused: () => boolean;
  setFocused: (value: boolean) => void;
  isRunning: () => boolean;
  setRunning: (value: boolean) => void;
  getRunId: () => string | null;
  setRunId: (value: string | null) => void;
  getPhoto: () => string | undefined;
  getCurrentRecord: () => NutritionLabSessionRecord | null;
  getTranslator: () => LabTranslate;
  cancelActiveRun: () => void;
}

interface ScanWorkflowIo {
  sessionId: string;
  runtime: ScanRuntime;
  patchScanState: (patch: ScanStatePatch) => void;
  setRecord: (record: NutritionLabSessionRecord) => void;
  applyReconciliation: (records: NutritionLabSessionRecord[]) => void;
  setError: (error: string) => void;
}

const createScanState = (key: string): ScanState => ({
  key,
  isRunning: false,
  isBackingOff: false,
  failure: null,
  failedAttempts: 0,
});

const isRunCurrent = (input: {
  runtime: ScanRuntime;
  runId: string;
  photo: string;
}): boolean => {
  if (!input.runtime.isMounted()) return false;
  if (input.runtime.getRunId() !== input.runId) return false;
  return input.runtime.getPhoto() === input.photo;
};

const resolveDiagnosticContext = (input: {
  sessionId: string;
  runId: string;
  diagnostic: NutritionLabErrorDiagnostic;
}): NutritionLabErrorDiagnostic => ({
  ...input.diagnostic,
  sessionId: input.diagnostic.sessionId || input.sessionId,
  runId: input.diagnostic.runId || input.runId,
});

const recordDiagnosticFailure = (input: {
  io: ScanWorkflowIo;
  diagnostic: NutritionLabErrorDiagnostic;
  attempts: number;
}): void => {
  const nextFailure = buildScanFailure(input.diagnostic);
  input.io.patchScanState({
    failure: nextFailure,
    failedAttempts: input.attempts,
  });
  input.io.setError(
    input.io.runtime.getTranslator()(resolveFailureMessageKey(input.diagnostic)),
  );
};

const prepareRetry = async (input: {
  io: ScanWorkflowIo;
  photo: string;
  runId: string;
  priorFailure: NutritionLabScanFailure;
  priorAttempts: number;
}): Promise<boolean> => {
  const { io, photo, runId, priorFailure, priorAttempts } = input;
  io.patchScanState({ isBackingOff: true });
  await delay(getScanRetryBackoffMs(priorAttempts));
  if (!io.runtime.isFocused()) return false;
  if (!isRunCurrent({ runtime: io.runtime, runId, photo })) return false;
  if (priorFailure.diagnostic.circuitOpen) {
    await resetNutritionLabelLabEngine();
  }
  if (!isRunCurrent({ runtime: io.runtime, runId, photo })) return false;
  io.patchScanState({ isBackingOff: false });
  return true;
};

const applySettledScan = (input: {
  io: ScanWorkflowIo;
  runId: string;
  priorAttempts: number;
  savedRecord: NutritionLabSessionRecord;
  records: NutritionLabSessionRecord[];
}): void => {
  const { io, runId, priorAttempts, savedRecord, records } = input;
  io.setRecord(savedRecord);
  io.applyReconciliation(records);
  const engineFailure = savedRecord.result.engineFailure;
  if (!engineFailure) {
    io.patchScanState({ failure: null, failedAttempts: 0 });
    return;
  }
  const diagnostic = resolveDiagnosticContext({
    sessionId: io.sessionId,
    runId,
    diagnostic: engineFailure,
  });
  recordDiagnosticFailure({ io, diagnostic, attempts: priorAttempts + 1 });
};

const handleScanFailure = (input: {
  io: ScanWorkflowIo;
  photo: string;
  runId: string;
  priorAttempts: number;
  scanError: unknown;
}): void => {
  const { io, photo, runId, priorAttempts, scanError } = input;
  if (isNutritionLabAbortError(scanError)) return;
  if (!isRunCurrent({ runtime: io.runtime, runId, photo })) return;
  const context: Partial<NutritionLabRunContextInfo> & { stage?: string } = {
    sessionId: io.sessionId,
    runId,
    stage: "scan",
  };
  const diagnostic = resolveDiagnosticContext({
    sessionId: io.sessionId,
    runId,
    diagnostic: classifyNutritionLabError(scanError, context),
  });
  console.warn("Offline nutrition-label scan failed.", {
    code: diagnostic.code,
    errorName: diagnostic.errorName,
    stage: diagnostic.stage,
  });
  recordDiagnosticFailure({ io, diagnostic, attempts: priorAttempts + 1 });
};

const executeScanWorkflow = async (input: {
  io: ScanWorkflowIo;
  photo: string;
  language: string;
  normalizedRoi?: string;
  runId: string;
  priorFailure: NutritionLabScanFailure | null;
  priorAttempts: number;
}): Promise<void> => {
  const { io, photo, language, normalizedRoi, runId } = input;
  try {
    if (input.priorFailure) {
      const ready = await prepareRetry({
        io,
        photo,
        runId,
        priorFailure: input.priorFailure,
        priorAttempts: input.priorAttempts,
      });
      if (!ready) return;
    }
    io.patchScanState({ isRunning: true });
    const savedRecord = await runNutritionLabelLab({
      photoUri: photo,
      sessionId: io.sessionId,
      locale: language,
      normalizedRoi: parseNormalizedRoi({ value: normalizedRoi }),
      runId,
    });
    if (!isRunCurrent({ runtime: io.runtime, runId, photo })) return;
    const records = await listNutritionLabRecords(io.sessionId);
    if (!isRunCurrent({ runtime: io.runtime, runId, photo })) return;
    applySettledScan({
      io,
      runId,
      priorAttempts: input.priorAttempts,
      savedRecord,
      records,
    });
  } catch (scanError) {
    handleScanFailure({
      io,
      photo,
      runId,
      priorAttempts: input.priorAttempts,
      scanError,
    });
  } finally {
    if (io.runtime.getRunId() === runId) {
      io.runtime.setRunning(false);
      io.patchScanState({ isRunning: false, isBackingOff: false });
    }
  }
};

const canAttemptScan = (input: {
  priorFailure: NutritionLabScanFailure | null;
  priorAttempts: number;
}): boolean => {
  if (!input.priorFailure) return true;
  return canRetryScan(input.priorAttempts);
};

const resolveManualDimensions = (
  diagnostic: NutritionLabErrorDiagnostic | undefined,
) => {
  if (!diagnostic) return fallbackDimensions;
  const dimensions = diagnostic.frameDimensions;
  if (dimensions.width <= 0) return fallbackDimensions;
  if (dimensions.height <= 0) return fallbackDimensions;
  return dimensions;
};

const resolveManualRegion = (input: {
  diagnostic: NutritionLabErrorDiagnostic | undefined;
  dimensions: { width: number; height: number };
}) => {
  const full = {
    x: 0,
    y: 0,
    width: input.dimensions.width,
    height: input.dimensions.height,
  };
  if (!input.diagnostic) return full;
  const bounds = input.diagnostic.cropBounds;
  if (bounds.width <= 0) return full;
  if (bounds.height <= 0) return full;
  return bounds;
};

const buildManualRecord = (input: {
  sessionId: string;
  diagnostic: NutritionLabErrorDiagnostic | undefined;
  runId?: string;
}): NutritionLabSessionRecord => {
  const dimensions = resolveManualDimensions(input.diagnostic);
  return createManualNutritionLabRecord({
    sessionId: input.sessionId,
    frameId: Crypto.randomUUID(),
    originalDimensions: dimensions,
    region: resolveManualRegion({
      diagnostic: input.diagnostic,
      dimensions,
    }),
    runId: input.runId,
  });
};

type ManualSaveOutcome = "aborted" | "saved" | "local-only";

const persistManualRecord = async (input: {
  io: ScanWorkflowIo;
  manualRecord: NutritionLabSessionRecord;
}): Promise<ManualSaveOutcome> => {
  const { io, manualRecord } = input;
  try {
    const saved = await saveNutritionLabRecord(manualRecord, undefined, {});
    if (!io.runtime.isMounted()) return "aborted";
    io.setRecord(saved);
    const records = await listNutritionLabRecords(io.sessionId);
    if (!io.runtime.isMounted()) return "aborted";
    io.applyReconciliation(records);
    return "saved";
  } catch (manualError) {
    console.warn("Nutrition-label manual record could not be saved.", {
      errorName:
        manualError instanceof Error ? manualError.name : typeof manualError,
    });
    if (!io.runtime.isMounted()) return "aborted";
    io.setRecord(manualRecord);
    return "local-only";
  }
};

const executeManualEntryWorkflow = async (input: {
  io: ScanWorkflowIo;
  failure: NutritionLabScanFailure | null;
}): Promise<void> => {
  const { io, failure } = input;
  if (io.runtime.getCurrentRecord()) {
    io.patchScanState({ failure: null });
    io.setError("");
    return;
  }
  const diagnostic = failure?.diagnostic;
  const manualRecord = buildManualRecord({
    sessionId: io.sessionId,
    diagnostic,
    runId: io.runtime.getRunId() ?? diagnostic?.runId,
  });
  const outcome = await persistManualRecord({ io, manualRecord });
  if (outcome === "aborted") return;
  io.patchScanState({ failure: null, failedAttempts: 0 });
  io.setError(
    outcome === "local-only"
      ? io.runtime.getTranslator()("nutritionLabelLab.manualLocalOnly")
      : "",
  );
};

const useScanState = (resetKey: string) => {
  const [scanState, setScanState] = useState<ScanState>(() =>
    createScanState(resetKey),
  );
  const state =
    scanState.key === resetKey ? scanState : createScanState(resetKey);
  const patchScanState = useCallback(
    (patch: ScanStatePatch) => {
      setScanState((previous) => {
        const base =
          previous.key === resetKey ? previous : createScanState(resetKey);
        return { ...base, ...patch };
      });
    },
    [resetKey],
  );
  return { state, patchScanState };
};

const useRuntimeRefValues = <T,>(
  value: T,
): { current: T } => {
  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);
  return valueRef;
};

const useRuntimeLifecycle = (input: {
  cancelActiveRun: () => void;
  resetRun: () => void;
  resetKey: string;
  setError: (error: string) => void;
}): void => {
  const { cancelActiveRun, resetRun, resetKey, setError } = input;
  useFocusEffect(
    useCallback(() => {
      resetRun();
      return cancelActiveRun;
    }, [cancelActiveRun, resetRun]),
  );
  useEffect(() => {
    cancelActiveRun();
    resetRun();
    setError("");
  }, [cancelActiveRun, resetKey, resetRun, setError]);
};

const useScanRuntime = (input: {
  photo: string | undefined;
  currentRecord: NutritionLabSessionRecord | null;
  t: LabTranslate;
  resetKey: string;
  setError: (error: string) => void;
}): ScanRuntime => {
  const { photo, currentRecord, t, resetKey, setError } = input;
  const mountedRef = useRef(true);
  const focusedRef = useRef(true);
  const runningRef = useRef(false);
  const runIdRef = useRef<string | null>(null);
  const photoRef = useRuntimeRefValues(photo);
  const currentRecordRef = useRuntimeRefValues(currentRecord);
  const translateRef = useRuntimeRefValues(t);
  const cancelActiveRun = useCallback(() => {
    const activeRunId = runIdRef.current;
    if (activeRunId) cancelNutritionLabelLab(activeRunId);
  }, []);
  const resetRun = useCallback(() => {
    focusedRef.current = true;
    runIdRef.current = null;
    runningRef.current = false;
  }, []);
  useEffect(() => {
    mountedRef.current = true;
    const disposeLifecycle = subscribeAppLifecycle({
      onResume: () => {
        focusedRef.current = true;
      },
      onBackground: () => {
        focusedRef.current = false;
        cancelActiveRun();
      },
    });
    return () => {
      mountedRef.current = false;
      disposeLifecycle();
      cancelActiveRun();
    };
  }, [cancelActiveRun]);
  useRuntimeLifecycle({
    cancelActiveRun,
    resetRun,
    resetKey,
    setError,
  });
  return {
    isMounted: () => mountedRef.current,
    isFocused: () => focusedRef.current,
    setFocused: (value) => {
      focusedRef.current = value;
    },
    isRunning: () => runningRef.current,
    setRunning: (value) => {
      runningRef.current = value;
    },
    getRunId: () => runIdRef.current,
    setRunId: (value) => {
      runIdRef.current = value;
    },
    getPhoto: () => photoRef.current,
    getCurrentRecord: () => currentRecordRef.current,
    getTranslator: () => translateRef.current,
    cancelActiveRun,
  };
};

const useScanActions = (input: {
  photo: string | undefined;
  sessionId: string;
  language: string;
  normalizedRoi: string | undefined;
  labMode: boolean;
  state: ScanState;
  runtime: ScanRuntime;
  patchScanState: (patch: ScanStatePatch) => void;
  setRecord: (record: NutritionLabSessionRecord) => void;
  applyReconciliation: (records: NutritionLabSessionRecord[]) => void;
  setError: (error: string) => void;
}) => {
  const {
    photo,
    sessionId,
    language,
    normalizedRoi,
    labMode,
    state,
    runtime,
    patchScanState,
    setRecord,
    applyReconciliation,
    setError,
  } = input;
  const io: ScanWorkflowIo = {
    sessionId,
    runtime,
    patchScanState,
    setRecord,
    applyReconciliation,
    setError,
  };
  const runScan = async () => {
    if (!photo) return;
    if (!canStartScan({ isRunning: runtime.isRunning(), labMode })) return;
    const priorFailure = state.failure;
    const priorAttempts = state.failedAttempts;
    if (!canAttemptScan({ priorFailure, priorAttempts })) return;
    runtime.setRunning(true);
    setError("");
    const runId = Crypto.randomUUID();
    runtime.setRunId(runId);
    await executeScanWorkflow({
      io,
      photo,
      language,
      normalizedRoi,
      runId,
      priorFailure,
      priorAttempts,
    });
  };
  const startManualEntry = async () => {
    await executeManualEntryWorkflow({ io, failure: state.failure });
  };
  return { runScan, startManualEntry };
};

export const useNutritionLabelLabScan = ({
  photo,
  sessionId,
  language,
  normalizedRoi,
  labMode,
  currentRecord = null,
  setRecord,
  applyReconciliation,
  setError,
  t,
}: {
  photo?: string;
  sessionId: string;
  language: string;
  normalizedRoi?: string;
  labMode: boolean;
  currentRecord?: NutritionLabSessionRecord | null;
  setRecord: (record: NutritionLabSessionRecord) => void;
  applyReconciliation: (records: NutritionLabSessionRecord[]) => void;
  setError: (error: string) => void;
  t: LabTranslate;
}) => {
  const resetKey = `${photo ?? ""}\u0000${sessionId}`;
  const { state, patchScanState } = useScanState(resetKey);
  const runtime = useScanRuntime({
    photo,
    currentRecord,
    t,
    resetKey,
    setError,
  });
  const { runScan, startManualEntry } = useScanActions({
    photo,
    sessionId,
    language,
    normalizedRoi,
    labMode,
    state,
    runtime,
    patchScanState,
    setRecord,
    applyReconciliation,
    setError,
  });
  return {
    isRunning: state.isRunning,
    isBackingOff: state.isBackingOff,
    failure: state.failure,
    failedAttempts: state.failedAttempts,
    canRetry: canRetryScan(state.failedAttempts),
    retryLimitReached:
      Boolean(state.failure) && !canRetryScan(state.failedAttempts),
    runScan,
    startManualEntry,
  };
};
