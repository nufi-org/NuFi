import { useCallback } from "react";
import {
  resolveTipIndexOnDirectSelect,
  resolveTipIndexOnManualMove,
  type DailyTipActionSpec,
  type DailyTipNavigationTarget,
  type DailyTipRotationState,
  type PersonalizedDailyTip,
} from "@/src/utils/dailyTips";
import { retireDailyTipId } from "@/src/utils/dailyTips/retiredTipsStorage";
import { buildIdempotencyKey } from "@/src/components/shared/asyncGuards";
import type { UndoDoneSnapshot } from "./dailyTipsActionTypes";
import { tipActionLedger } from "./tipsStorage";

export interface DailyTipsActionHandlerParams {
  effectiveDate: string;
  tips: PersonalizedDailyTip[];
  safeIndex: number;
  currentTip: PersonalizedDailyTip | undefined;
  actionSpec: DailyTipActionSpec | null;
  doneIds: string[];
  isCurrentDone: boolean;
  undoSnapshot: UndoDoneSnapshot | null;
  setActiveIndex: (index: number) => void;
  setShowStudy: React.Dispatch<React.SetStateAction<boolean>>;
  setUndoSnapshot: (snapshot: UndoDoneSnapshot | null) => void;
  persistRotation: (nextState: DailyTipRotationState) => void;
  persistDone: (nextDone: string[]) => void;
  advanceToNextUndone: (nextDone: string[]) => void;
  navigateToTipTarget: (target: DailyTipNavigationTarget | undefined) => void;
}

function useToggleDoneHandler(params: DailyTipsActionHandlerParams) {
  const {
    actionSpec,
    advanceToNextUndone,
    currentTip,
    doneIds,
    effectiveDate,
    isCurrentDone,
    persistDone,
    safeIndex,
    setShowStudy,
    setUndoSnapshot,
  } = params;
  return useCallback(() => {
    if (!currentTip || !actionSpec) return;
    const key = buildIdempotencyKey(
      "dailyTip",
      effectiveDate,
      currentTip.id,
      isCurrentDone,
    );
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
          : {
              previousDoneIds: doneIds,
              previousIndex: safeIndex,
              tipId: currentTip.id,
            },
      );
      persistDone(nextDone);
      if (!alreadyDone) advanceToNextUndone(nextDone);
    } finally {
      tipActionLedger.complete(key);
    }
  }, [
    actionSpec,
    advanceToNextUndone,
    currentTip,
    doneIds,
    effectiveDate,
    isCurrentDone,
    persistDone,
    safeIndex,
    setShowStudy,
    setUndoSnapshot,
  ]);
}

function useUndoDoneHandler(params: DailyTipsActionHandlerParams) {
  const {
    persistDone,
    persistRotation,
    setActiveIndex,
    setUndoSnapshot,
    tips,
    undoSnapshot,
  } = params;
  return useCallback(() => {
    if (!undoSnapshot) return;
    persistDone(undoSnapshot.previousDoneIds);
    const { index, nextState } = resolveTipIndexOnDirectSelect(
      undoSnapshot.previousIndex,
      tips.length,
    );
    persistRotation(nextState);
    setActiveIndex(index);
    setUndoSnapshot(null);
  }, [
    persistDone,
    persistRotation,
    setActiveIndex,
    setUndoSnapshot,
    tips.length,
    undoSnapshot,
  ]);
}

function useSetupConfirmPressHandler(params: DailyTipsActionHandlerParams) {
  const {
    actionSpec,
    advanceToNextUndone,
    currentTip,
    doneIds,
    navigateToTipTarget,
    persistDone,
    safeIndex,
    setShowStudy,
    setUndoSnapshot,
  } = params;
  return useCallback(() => {
    if (!currentTip || !actionSpec) return;
    if (actionSpec.oneTime) {
      retireDailyTipId(currentTip.id);
      setShowStudy(false);
    } else if (!doneIds.includes(currentTip.id)) {
      const nextDone = [...doneIds, currentTip.id];
      setUndoSnapshot({
        previousDoneIds: doneIds,
        previousIndex: safeIndex,
        tipId: currentTip.id,
      });
      persistDone(nextDone);
      advanceToNextUndone(nextDone);
    }
    navigateToTipTarget(actionSpec.target);
  }, [
    actionSpec,
    advanceToNextUndone,
    currentTip,
    doneIds,
    navigateToTipTarget,
    persistDone,
    safeIndex,
    setShowStudy,
    setUndoSnapshot,
  ]);
}

function useLocationPressHandler(params: DailyTipsActionHandlerParams) {
  const { actionSpec, currentTip, navigateToTipTarget, setShowStudy } = params;
  return useCallback(() => {
    if (!currentTip || !actionSpec) return;
    if (actionSpec.oneTime) {
      retireDailyTipId(currentTip.id);
      setShowStudy(false);
    }
    navigateToTipTarget(actionSpec.target);
  }, [actionSpec, currentTip, navigateToTipTarget, setShowStudy]);
}

function useResetDoneHandler(params: DailyTipsActionHandlerParams) {
  const {
    persistDone,
    persistRotation,
    setActiveIndex,
    setShowStudy,
    setUndoSnapshot,
  } = params;
  return useCallback(() => {
    persistDone([]);
    persistRotation({ index: 0, userMoved: false });
    setActiveIndex(0);
    setUndoSnapshot(null);
    setShowStudy(false);
  }, [
    persistDone,
    persistRotation,
    setActiveIndex,
    setShowStudy,
    setUndoSnapshot,
  ]);
}

function useMoveHandler(params: DailyTipsActionHandlerParams) {
  const {
    persistRotation,
    safeIndex,
    setActiveIndex,
    setShowStudy,
    tips,
  } = params;
  return useCallback(
    (delta: -1 | 1) => {
      if (tips.length <= 1) return;
      const { index, nextState } = resolveTipIndexOnManualMove(
        safeIndex,
        delta,
        tips.length,
      );
      persistRotation(nextState);
      setActiveIndex(index);
      setShowStudy(false);
    },
    [persistRotation, safeIndex, setActiveIndex, setShowStudy, tips.length],
  );
}

export function useDailyTipsActionHandlers(
  params: DailyTipsActionHandlerParams,
) {
  const handleToggleDone = useToggleDoneHandler(params);
  const handleUndoDone = useUndoDoneHandler(params);
  const handleSetupConfirmPress = useSetupConfirmPressHandler(params);
  const handleLocationPress = useLocationPressHandler(params);
  const handleResetDone = useResetDoneHandler(params);
  const handleMove = useMoveHandler(params);
  return {
    handleToggleDone,
    handleUndoDone,
    handleSetupConfirmPress,
    handleLocationPress,
    handleResetDone,
    handleMove,
  };
}
