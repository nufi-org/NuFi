import type { AppStateStatus } from "react-native";
import {
  resolveTipIndexOnAppEntry,
  shouldAdvanceOnForeground,
  type DailyTipRotationState,
} from "@/src/utils/dailyTips";
import {
  getColdEntryForDate,
  readRotationState,
  setColdEntryForDate,
  writeRotationState,
} from "./tipsStorage";

export const SIMULTANEOUS_EVENT_COALESCE_MS = 250;

export interface BackgroundRefParams {
  backgroundAtRef: React.MutableRefObject<number | null>;
}

export interface ForegroundAdvanceParams extends BackgroundRefParams {
  effectiveDate: string;
  lastAdvanceAtRef: React.MutableRefObject<number>;
  tipsLengthRef: React.MutableRefObject<number>;
  rotationVersionRef: React.MutableRefObject<number>;
  onAdvanceTip: (index: number) => void;
  onStorageError: () => void;
}

export interface VisibilityListenerParams extends BackgroundRefParams {
  applyAdvance: () => void;
}

export interface ColdEntryEffectParams {
  effectiveDate: string;
  rotationVersionRef: React.MutableRefObject<number>;
  onStorageError: () => void;
}

export interface RemoteSyncEffectParams {
  effectiveDate: string;
  doneVersionRef: React.MutableRefObject<number>;
  rotationVersionRef: React.MutableRefObject<number>;
  lastAdvanceAtRef: React.MutableRefObject<number>;
  onRemoteDoneSync: (ids: string[]) => void;
  onRemoteRotationSync: (index: number) => void;
}

export function markBackgrounded({ backgroundAtRef }: BackgroundRefParams) {
  if (backgroundAtRef.current === null) {
    backgroundAtRef.current = Date.now();
  }
}

function resolveForegroundAdvance({
  effectiveDate,
  backgroundAtRef,
  lastAdvanceAtRef,
  tipsLengthRef,
}: ForegroundAdvanceParams): {
  index: number;
  nextState: DailyTipRotationState;
} | null {
  const hiddenAt = backgroundAtRef.current;
  backgroundAtRef.current = null;
  if (hiddenAt === null) return null;
  const now = Date.now();
  if (!shouldAdvanceOnForeground(now - hiddenAt)) return null;
  // Coalesce simultaneous AppState + visibilitychange / storage events
  if (now - lastAdvanceAtRef.current < SIMULTANEOUS_EVENT_COALESCE_MS) return null;
  const total = tipsLengthRef.current;
  if (total <= 1) return null;
  const { index, nextState } = resolveTipIndexOnAppEntry(
    readRotationState({ date: effectiveDate }),
    total,
  );
  lastAdvanceAtRef.current = now;
  return { index, nextState };
}

export function applyForegroundRotation(params: ForegroundAdvanceParams) {
  const advance = resolveForegroundAdvance(params);
  if (!advance) return;
  setColdEntryForDate({ date: params.effectiveDate, state: advance.nextState });
  const res = writeRotationState({ date: params.effectiveDate, state: advance.nextState });
  if (!res.ok) params.onStorageError();
  else params.rotationVersionRef.current = res.envelope.version;
  params.onAdvanceTip(advance.index);
}

export function createAppStateListener({
  backgroundAtRef,
  applyAdvance,
}: VisibilityListenerParams) {
  return (nextState: AppStateStatus) => {
    if (nextState === "background" || nextState === "inactive") {
      markBackgrounded({ backgroundAtRef });
      return;
    }
    if (nextState === "active") applyAdvance();
  };
}

export function createVisibilityListener({
  backgroundAtRef,
  applyAdvance,
}: VisibilityListenerParams) {
  return () => {
    if (typeof document === "undefined") return;
    if (document.hidden) {
      markBackgrounded({ backgroundAtRef });
      return;
    }
    applyAdvance();
  };
}

export function createTipsSyncHandlers({
  effectiveDate,
  doneVersionRef,
  rotationVersionRef,
  lastAdvanceAtRef,
  onRemoteDoneSync,
  onRemoteRotationSync,
}: RemoteSyncEffectParams) {
  return {
    onDoneSync: (remoteIds: string[], version: number) => {
      if (version <= doneVersionRef.current) return;
      doneVersionRef.current = version;
      onRemoteDoneSync(remoteIds);
    },
    onRotationSync: (remoteState: DailyTipRotationState, version: number) => {
      if (version <= rotationVersionRef.current) return;
      const now = Date.now();
      rotationVersionRef.current = version;
      setColdEntryForDate({ date: effectiveDate, state: remoteState });
      // Adopt version without double-flash jump if we just advanced on foreground
      if (now - lastAdvanceAtRef.current < SIMULTANEOUS_EVENT_COALESCE_MS) return;
      onRemoteRotationSync(remoteState.index);
    },
  };
}

export type ColdEntryOutcome = "none" | "applied" | "failed";

export function applyResolvedColdEntry({
  effectiveDate,
  rotationVersionRef,
}: Omit<ColdEntryEffectParams, "onStorageError">): ColdEntryOutcome {
  const resolved = getColdEntryForDate({ date: effectiveDate });
  if (!resolved) return "none";
  const result = writeRotationState({ date: effectiveDate, state: resolved });
  if (!result.ok) return "failed";
  rotationVersionRef.current = result.envelope.version;
  return "applied";
}
