import { useCallback } from "react";
import type {
  DailyTipActionSpec,
  PersonalizedDailyTip,
} from "@/src/utils/dailyTips";
import type { UndoDoneSnapshot } from "./dailyTipsActionTypes";
import { useDailyTipsActionHandlers } from "./useDailyTipsActionHandlers";
import { useDailyTipsPersistence } from "./useDailyTipsPersistence";

export type { UndoDoneSnapshot } from "./dailyTipsActionTypes";

interface UseDailyTipsActionsParams {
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
}

export function useDailyTipsActions(params: UseDailyTipsActionsParams) {
  const { persistRotation, persistDone, advanceToNextUndone, navigateToTipTarget } =
    useDailyTipsPersistence(params);
  const {
    handleToggleDone,
    handleUndoDone,
    handleSetupConfirmPress,
    handleLocationPress,
    handleResetDone,
    handleMove,
  } = useDailyTipsActionHandlers({
    effectiveDate: params.effectiveDate,
    tips: params.tips,
    safeIndex: params.safeIndex,
    currentTip: params.currentTip,
    actionSpec: params.actionSpec,
    doneIds: params.doneIds,
    isCurrentDone: params.isCurrentDone,
    undoSnapshot: params.undoSnapshot,
    setActiveIndex: params.setActiveIndex,
    setShowStudy: params.setShowStudy,
    setUndoSnapshot: params.setUndoSnapshot,
    persistRotation,
    persistDone,
    advanceToNextUndone,
    navigateToTipTarget,
  });

  const { setShowStudy } = params;
  const handlePrev = useCallback(() => handleMove(-1), [handleMove]);
  const handleNext = useCallback(() => handleMove(1), [handleMove]);
  const toggleStudy = useCallback(
    () => setShowStudy((prev) => !prev),
    [setShowStudy],
  );
  return {
    handleToggleDone,
    handleUndoDone,
    handleSetupConfirmPress,
    handleLocationPress,
    handleResetDone,
    handlePrev,
    handleNext,
    toggleStudy,
  };
}
