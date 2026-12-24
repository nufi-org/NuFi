import { useCallback } from "react";
import { router, usePathname, type Href } from "expo-router";
import {
  resolveTipIndexOnDirectSelect,
  resolveTipIndexOnManualMove,
  type DailyTipActionSpec,
  type DailyTipNavigationTarget,
  type DailyTipRotationState,
  type PersonalizedDailyTip,
} from "@/src/utils/dailyTips";
import { retireDailyTipId } from "@/src/utils/dailyTips/retiredTipsStorage";
import { buildFocusNonce } from "@/src/utils/navigation/focusTarget";
import { buildIdempotencyKey } from "@/src/components/shared/asyncGuards";
import {
  setColdEntryForDate,
  tipActionLedger,
  writeDoneIds,
  writeRotationState,
} from "./tipsStorage";

export interface UndoDoneSnapshot {
  previousDoneIds: string[];
  previousIndex: number;
  tipId: string;
}

export function useDailyTipsActions(params: {
  effectiveDate: string;
  tips: PersonalizedDailyTip[];
  safeIndex: number;
  currentTip: PersonalizedDailyTip | undefined;
  actionSpec: DailyTipActionSpec | null;
  doneIds: string[];
  isCurrentDone: boolean;
  undoSnapshot: UndoDoneSnapshot | null;
  doneVersionRef: React.MutableRefObject<number>;
  rotationVersionRef: React.MutableRefObject<number>;
  setDoneIds: (ids: string[]) => void;
  setActiveIndex: (index: number) => void;
  setShowStudy: React.Dispatch<React.SetStateAction<boolean>>;
  setStorageWarning: (warn: boolean) => void;
  setUndoSnapshot: (snapshot: UndoDoneSnapshot | null) => void;
}) {
  const {
    effectiveDate,
    tips,
    safeIndex,
    currentTip,
    actionSpec,
    doneIds,
    isCurrentDone,
    undoSnapshot,
    doneVersionRef,
    rotationVersionRef,
    setDoneIds,
    setActiveIndex,
    setShowStudy,
    setStorageWarning,
    setUndoSnapshot,
  } = params;
  const pathname = usePathname();

  const persistRotation = useCallback(
    (nextState: DailyTipRotationState) => {
      setColdEntryForDate(effectiveDate, nextState);
      const res = writeRotationState(effectiveDate, nextState);
      if (res.ok) {
        rotationVersionRef.current = res.envelope.version;
        setStorageWarning(false);
      } else {
        setStorageWarning(true);
      }
    },
    [effectiveDate, rotationVersionRef, setStorageWarning],
  );

  const persistDone = useCallback(
    (nextDone: string[]) => {
      setDoneIds(nextDone);
      const res = writeDoneIds(effectiveDate, nextDone);
      if (res.ok) {
        doneVersionRef.current = res.envelope.version;
        setStorageWarning(false);
      } else {
        setStorageWarning(true);
      }
    },
    [doneVersionRef, effectiveDate, setDoneIds, setStorageWarning],
  );

  const advanceToNextUndone = useCallback(
    (nextDone: string[]) => {
      if (tips.length <= 1) return;
      const nextUndoneIdx = tips.findIndex(
        (tip, idx) => idx !== safeIndex && !nextDone.includes(tip.id),
      );
      if (nextUndoneIdx < 0) return;
      const { index, nextState } = resolveTipIndexOnDirectSelect(
        nextUndoneIdx,
        tips.length,
      );
      persistRotation(nextState);
      setActiveIndex(index);
      setShowStudy(false);
    },
    [persistRotation, safeIndex, setActiveIndex, setShowStudy, tips],
  );

  const navigateToTipTarget = useCallback(
    (target: DailyTipNavigationTarget | undefined) => {
      if (!target) return;
      const freshNonce = buildFocusNonce();
      const isOnHome =
        pathname === "/" ||
        pathname === "/(auth)/(tabs)/(home)" ||
        pathname === "/home";
      if (target.pathname === "/(auth)/(tabs)/(home)" && isOnHome) {
        router.setParams({ focusSection: target.params.focusSection, focusTs: freshNonce });
        return;
      }
      router.push({ pathname: target.pathname, params: { ...target.params, focusTs: freshNonce } } as Href);
    },
    [pathname],
  );

  const handleToggleDone = useCallback(() => {
    if (!currentTip || !actionSpec) return;
    const key = buildIdempotencyKey("dailyTip", effectiveDate, currentTip.id, isCurrentDone);
    if (!tipActionLedger.claim(key)) return;
    try {
      if (actionSpec.oneTime) {
        retireDailyTipId(currentTip.id);
        setShowStudy(false);
        return;
      }
      const alreadyDone = doneIds.includes(currentTip.id);
      const nextDone = alreadyDone
        ? doneIds.filter((id) => id !== currentTip.id)
        : [...doneIds, currentTip.id];
      setUndoSnapshot(
        alreadyDone
          ? null
          : { previousDoneIds: doneIds, previousIndex: safeIndex, tipId: currentTip.id },
      );
      persistDone(nextDone);
      if (!alreadyDone) advanceToNextUndone(nextDone);
    } finally {
      tipActionLedger.complete(key);
    }
  }, [actionSpec, advanceToNextUndone, currentTip, doneIds, effectiveDate, isCurrentDone, persistDone, safeIndex, setShowStudy, setUndoSnapshot]);

  const handleUndoDone = useCallback(() => {
    if (!undoSnapshot) return;
    persistDone(undoSnapshot.previousDoneIds);
    const { index, nextState } = resolveTipIndexOnDirectSelect(undoSnapshot.previousIndex, tips.length);
    persistRotation(nextState);
    setActiveIndex(index);
    setUndoSnapshot(null);
  }, [persistDone, persistRotation, setActiveIndex, setUndoSnapshot, tips.length, undoSnapshot]);

  const handleSetupConfirmPress = useCallback(() => {
    if (!currentTip || !actionSpec) return;
    if (actionSpec.oneTime) {
      retireDailyTipId(currentTip.id);
      setShowStudy(false);
    } else if (!doneIds.includes(currentTip.id)) {
      const nextDone = [...doneIds, currentTip.id];
      setUndoSnapshot({ previousDoneIds: doneIds, previousIndex: safeIndex, tipId: currentTip.id });
      persistDone(nextDone);
      advanceToNextUndone(nextDone);
    }
    navigateToTipTarget(actionSpec.target);
  }, [actionSpec, advanceToNextUndone, currentTip, doneIds, navigateToTipTarget, persistDone, safeIndex, setShowStudy, setUndoSnapshot]);

  const handleLocationPress = useCallback(() => {
    if (!currentTip || !actionSpec) return;
    if (actionSpec.oneTime) {
      retireDailyTipId(currentTip.id);
      setShowStudy(false);
    }
    navigateToTipTarget(actionSpec.target);
  }, [actionSpec, currentTip, navigateToTipTarget, setShowStudy]);

  const handleResetDone = useCallback(() => {
    persistDone([]);
    persistRotation({ index: 0, userMoved: false });
    setActiveIndex(0);
    setUndoSnapshot(null);
    setShowStudy(false);
  }, [persistDone, persistRotation, setActiveIndex, setShowStudy, setUndoSnapshot]);

  const handleMove = useCallback(
    (delta: -1 | 1) => {
      if (tips.length <= 1) return;
      const { index, nextState } = resolveTipIndexOnManualMove(safeIndex, delta, tips.length);
      persistRotation(nextState);
      setActiveIndex(index);
      setShowStudy(false);
    },
    [persistRotation, safeIndex, setActiveIndex, setShowStudy, tips.length],
  );

  return {
    handleToggleDone,
    handleUndoDone,
    handleSetupConfirmPress,
    handleLocationPress,
    handleResetDone,
    handlePrev: useCallback(() => handleMove(-1), [handleMove]),
    handleNext: useCallback(() => handleMove(1), [handleMove]),
    toggleStudy: useCallback(() => setShowStudy((prev) => !prev), [setShowStudy]),
  };
}
