import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import {
  resolveTipIndexOnAppEntry,
  shouldAdvanceOnForeground,
  type DailyTipRotationState,
} from "@/src/utils/dailyTips";
import {
  getColdEntryForDate,
  readRotationState,
  setColdEntryForDate,
  subscribeTipsSync,
  writeRotationState,
} from "./tipsStorage";

export interface UseDailyTipsSyncLifecycleParams {
  effectiveDate: string;
  tipsLength: number;
  doneVersionRef: React.MutableRefObject<number>;
  rotationVersionRef: React.MutableRefObject<number>;
  onAdvanceTip: (index: number) => void;
  onRemoteDoneSync: (ids: string[]) => void;
  onRemoteRotationSync: (index: number) => void;
  onStorageError: () => void;
}

const SIMULTANEOUS_EVENT_COALESCE_MS = 250;

export function useDailyTipsSyncLifecycle({
  effectiveDate,
  tipsLength,
  doneVersionRef,
  rotationVersionRef,
  onAdvanceTip,
  onRemoteDoneSync,
  onRemoteRotationSync,
  onStorageError,
}: UseDailyTipsSyncLifecycleParams) {
  const tipsLengthRef = useRef(tipsLength);
  const backgroundAtRef = useRef<number | null>(null);
  const lastAdvanceAtRef = useRef<number>(0);

  useEffect(() => {
    tipsLengthRef.current = tipsLength;
  }, [tipsLength]);

  useEffect(() => {
    let cancelled = false;
    const resolved = getColdEntryForDate(effectiveDate);
    if (resolved) {
      const result = writeRotationState(effectiveDate, resolved);
      if (result.ok) {
        rotationVersionRef.current = result.envelope.version;
      } else {
        queueMicrotask(() => {
          if (!cancelled) onStorageError();
        });
      }
    }
    return () => {
      cancelled = true;
    };
  }, [effectiveDate, onStorageError, rotationVersionRef]);

  useEffect(() => {
    const applyRotationAdvance = () => {
      const hiddenAt = backgroundAtRef.current;
      backgroundAtRef.current = null;
      if (hiddenAt === null) return;
      const now = Date.now();
      if (!shouldAdvanceOnForeground(now - hiddenAt)) return;
      // Coalesce simultaneous AppState + visibilitychange / storage events
      if (now - lastAdvanceAtRef.current < SIMULTANEOUS_EVENT_COALESCE_MS) return;
      const total = tipsLengthRef.current;
      if (total <= 1) return;
      const { index, nextState } = resolveTipIndexOnAppEntry(
        readRotationState(effectiveDate),
        total,
      );
      lastAdvanceAtRef.current = now;
      setColdEntryForDate(effectiveDate, nextState);
      const res = writeRotationState(effectiveDate, nextState);
      if (!res.ok) onStorageError();
      else rotationVersionRef.current = res.envelope.version;
      onAdvanceTip(index);
    };

    const appStateSub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background" || nextState === "inactive") {
        if (backgroundAtRef.current === null) backgroundAtRef.current = Date.now();
        return;
      }
      if (nextState === "active") applyRotationAdvance();
    });

    const handleVisibilityChange = () => {
      if (typeof document === "undefined") return;
      if (document.hidden) {
        if (backgroundAtRef.current === null) backgroundAtRef.current = Date.now();
      } else {
        applyRotationAdvance();
      }
    };

    const webDoc =
      Platform.OS === "web" && typeof document !== "undefined" ? document : null;
    if (webDoc) {
      webDoc.addEventListener("visibilitychange", handleVisibilityChange);
    }

    const unsubSync = subscribeTipsSync(effectiveDate, {
      onDoneSync: (remoteIds, version) => {
        if (version <= doneVersionRef.current) return;
        doneVersionRef.current = version;
        onRemoteDoneSync(remoteIds);
      },
      onRotationSync: (remoteState: DailyTipRotationState, version) => {
        if (version <= rotationVersionRef.current) return;
        const now = Date.now();
        rotationVersionRef.current = version;
        setColdEntryForDate(effectiveDate, remoteState);
        // Adopt version without double-flash jump if we just advanced on foreground
        if (now - lastAdvanceAtRef.current < SIMULTANEOUS_EVENT_COALESCE_MS) return;
        onRemoteRotationSync(remoteState.index);
      },
    });

    return () => {
      appStateSub.remove();
      if (webDoc) webDoc.removeEventListener("visibilitychange", handleVisibilityChange);
      unsubSync();
    };
  }, [
    doneVersionRef,
    effectiveDate,
    onAdvanceTip,
    onRemoteDoneSync,
    onRemoteRotationSync,
    onStorageError,
    rotationVersionRef,
  ]);
}
