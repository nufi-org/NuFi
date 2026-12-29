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

function useDailyTipsLocalState(effectiveDate: string, tipsLength: number) {
  const [activeIndex, setActiveIndex] = useState<number>(
    () => resolveColdEntryForSession({ date: effectiveDate, totalTips: tipsLength }).index,
  );
  const [showStudy, setShowStudy] = useState(false);
  const [doneIds, setDoneIds] = useState<string[]>(() => readDoneIds({ date: effectiveDate }));
  const [storageWarning, setStorageWarning] = useState(false);
  const [undoSnapshot, setUndoSnapshot] = useState<UndoDoneSnapshot | null>(null);
  const doneVersionRef = useRef(0);
  const rotationVersionRef = useRef(0);
  return {
    activeIndex,
    setActiveIndex,
    showStudy,
    setShowStudy,
    doneIds,
    setDoneIds,
    storageWarning,
    setStorageWarning,
    undoSnapshot,
    setUndoSnapshot,
    doneVersionRef,
    rotationVersionRef,
  };
}

export function useDailyTipsController(
  effectiveDate: string,
  tips: PersonalizedDailyTip[],
) {
  const systemTier = useNutritionSystemStore((s) => s.state.systemTier);
  const local = useDailyTipsLocalState(effectiveDate, tips.length);

  const { setActiveIndex, setShowStudy } = local;
  const handleAdvanceTip = useCallback((index: number) => {
    setActiveIndex(index);
    setShowStudy(false);
  }, [setActiveIndex, setShowStudy]);

  useDailyTipsSyncLifecycle({
    effectiveDate,
    tipsLength: tips.length,
    doneVersionRef: local.doneVersionRef,
    rotationVersionRef: local.rotationVersionRef,
    onAdvanceTip: handleAdvanceTip,
    onRemoteDoneSync: local.setDoneIds,
    onRemoteRotationSync: local.setActiveIndex,
    onStorageError: () => local.setStorageWarning(true),
  });

  const safeIndex = useMemo(
    () => (tips.length === 0 ? 0 : Math.min(Math.max(local.activeIndex, 0), tips.length - 1)),
    [local.activeIndex, tips.length],
  );
  const currentTip = tips[safeIndex];
  const allDone = tips.length > 0 && tips.every((tip) => local.doneIds.includes(tip.id));
  const isCurrentDone = currentTip ? local.doneIds.includes(currentTip.id) : false;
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
    doneIds: local.doneIds,
    isCurrentDone,
    undoSnapshot: local.undoSnapshot,
    doneVersionRef: local.doneVersionRef,
    rotationVersionRef: local.rotationVersionRef,
    setDoneIds: local.setDoneIds,
    setActiveIndex: local.setActiveIndex,
    setShowStudy: local.setShowStudy,
    setStorageWarning: local.setStorageWarning,
    setUndoSnapshot: local.setUndoSnapshot,
  });

  return {
    safeIndex,
    currentTip,
    actionSpec,
    allDone,
    isCurrentDone,
    showStudy: local.showStudy,
    storageWarning: local.storageWarning,
    canUndoDone: Boolean(local.undoSnapshot),
    ...actions,
  };
}
