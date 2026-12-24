import { useCallback, useMemo, useRef, useState } from "react";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  resolveDailyTipActionSpec,
  type PersonalizedDailyTip,
} from "@/src/utils/dailyTips";
import { readDoneIds, resolveColdEntryForSession } from "./tipsStorage";
import {
  useDailyTipsActions,
  type UndoDoneSnapshot,
} from "./useDailyTipsActions";
import { useDailyTipsSyncLifecycle } from "./useDailyTipsSyncLifecycle";

export function useDailyTipsController(
  effectiveDate: string,
  tips: PersonalizedDailyTip[],
) {
  const systemTier = useNutritionSystemStore((s) => s.state.systemTier);

  const [activeIndex, setActiveIndex] = useState<number>(
    () => resolveColdEntryForSession(effectiveDate, tips.length).index,
  );
  const [showStudy, setShowStudy] = useState(false);
  const [doneIds, setDoneIds] = useState<string[]>(() =>
    readDoneIds(effectiveDate),
  );
  const [storageWarning, setStorageWarning] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<UndoDoneSnapshot | null>(
    null,
  );

  const doneVersionRef = useRef(0);
  const rotationVersionRef = useRef(0);

  const handleAdvanceTip = useCallback((index: number) => {
    setActiveIndex(index);
    setShowStudy(false);
  }, []);

  const handleStorageError = useCallback(() => {
    setStorageWarning(true);
  }, []);

  useDailyTipsSyncLifecycle({
    effectiveDate,
    tipsLength: tips.length,
    doneVersionRef,
    rotationVersionRef,
    onAdvanceTip: handleAdvanceTip,
    onRemoteDoneSync: setDoneIds,
    onRemoteRotationSync: setActiveIndex,
    onStorageError: handleStorageError,
  });

  const safeIndex = useMemo(
    () => (tips.length === 0 ? 0 : Math.min(Math.max(activeIndex, 0), tips.length - 1)),
    [activeIndex, tips.length],
  );

  const currentTip = tips[safeIndex];
  const allDone =
    tips.length > 0 && tips.every((tip) => doneIds.includes(tip.id));
  const isCurrentDone = currentTip ? doneIds.includes(currentTip.id) : false;

  const actionSpec = useMemo(
    () =>
      currentTip
        ? resolveDailyTipActionSpec(currentTip.id, { effectiveDate, systemTier })
        : null,
    [currentTip, effectiveDate, systemTier],
  );

  const actions = useDailyTipsActions({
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
  });

  return {
    safeIndex,
    currentTip,
    actionSpec,
    allDone,
    isCurrentDone,
    showStudy,
    storageWarning,
    canUndoDone: Boolean(undoSnapshot),
    ...actions,
  };
}
