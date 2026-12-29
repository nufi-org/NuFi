import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import {
  createAppStateListener,
  createTipsSyncHandlers,
  createVisibilityListener,
  applyForegroundRotation,
  applyResolvedColdEntry,
  type ColdEntryEffectParams,
  type ForegroundAdvanceParams,
  type RemoteSyncEffectParams,
} from "./dailyTipsSyncHelpers";
import { subscribeTipsSync } from "./tipsStorage";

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

function useColdEntryEffect({
  effectiveDate,
  rotationVersionRef,
  onStorageError,
}: ColdEntryEffectParams) {
  useEffect(() => {
    let cancelled = false;
    const outcome = applyResolvedColdEntry({
      effectiveDate,
      rotationVersionRef,
    });
    if (outcome === "failed") {
      queueMicrotask(() => {
        if (!cancelled) onStorageError();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [effectiveDate, onStorageError, rotationVersionRef]);
}

function useForegroundRotationEffect(params: ForegroundAdvanceParams) {
  const {
    effectiveDate,
    backgroundAtRef,
    lastAdvanceAtRef,
    tipsLengthRef,
    rotationVersionRef,
    onAdvanceTip,
    onStorageError,
  } = params;
  useEffect(() => {
    const applyAdvance = () =>
      applyForegroundRotation({
        effectiveDate,
        backgroundAtRef,
        lastAdvanceAtRef,
        tipsLengthRef,
        rotationVersionRef,
        onAdvanceTip,
        onStorageError,
      });
    const appStateSub = AppState.addEventListener(
      "change",
      createAppStateListener({ backgroundAtRef, applyAdvance }),
    );
    const handleVisibilityChange = createVisibilityListener({
      backgroundAtRef,
      applyAdvance,
    });
    const webDoc =
      Platform.OS === "web" && typeof document !== "undefined" ? document : null;
    if (webDoc) {
      webDoc.addEventListener("visibilitychange", handleVisibilityChange);
    }
    return () => {
      appStateSub.remove();
      if (webDoc) {
        webDoc.removeEventListener("visibilitychange", handleVisibilityChange);
      }
    };
  }, [
    backgroundAtRef,
    effectiveDate,
    lastAdvanceAtRef,
    onAdvanceTip,
    onStorageError,
    rotationVersionRef,
    tipsLengthRef,
  ]);
}

function useRemoteTipsSyncEffect(params: RemoteSyncEffectParams) {
  const {
    effectiveDate,
    doneVersionRef,
    rotationVersionRef,
    lastAdvanceAtRef,
    onRemoteDoneSync,
    onRemoteRotationSync,
  } = params;
  useEffect(() => {
    const unsubSync = subscribeTipsSync({
      date: effectiveDate,
      callbacks: createTipsSyncHandlers({
        effectiveDate,
        doneVersionRef,
        rotationVersionRef,
        lastAdvanceAtRef,
        onRemoteDoneSync,
        onRemoteRotationSync,
      }),
    });
    return () => {
      unsubSync();
    };
  }, [
    doneVersionRef,
    effectiveDate,
    lastAdvanceAtRef,
    onRemoteDoneSync,
    onRemoteRotationSync,
    rotationVersionRef,
  ]);
}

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

  useColdEntryEffect({
    effectiveDate,
    rotationVersionRef,
    onStorageError,
  });
  useForegroundRotationEffect({
    effectiveDate,
    backgroundAtRef,
    lastAdvanceAtRef,
    tipsLengthRef,
    rotationVersionRef,
    onAdvanceTip,
    onStorageError,
  });
  useRemoteTipsSyncEffect({
    effectiveDate,
    doneVersionRef,
    rotationVersionRef,
    lastAdvanceAtRef,
    onRemoteDoneSync,
    onRemoteRotationSync,
  });
}
