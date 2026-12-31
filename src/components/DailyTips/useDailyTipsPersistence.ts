import { useCallback } from "react";
import { router, usePathname, type Href } from "expo-router";
import {
  resolveTipIndexOnDirectSelect,
  type DailyTipNavigationTarget,
  type DailyTipRotationState,
  type PersonalizedDailyTip,
} from "@/src/utils/dailyTips";
import { buildFocusNonce } from "@/src/utils/navigation/focusTarget";
import { registerJumpIntentFromTarget } from "@/src/utils/navigation/jumpIntent";
import {
  setColdEntryForDate,
  writeDoneIds,
  writeRotationState,
} from "./tipsStorage";

export interface DailyTipsPersistenceParams {
  effectiveDate: string;
  tips: PersonalizedDailyTip[];
  safeIndex: number;
  doneVersionRef: React.MutableRefObject<number>;
  rotationVersionRef: React.MutableRefObject<number>;
  setDoneIds: (ids: string[]) => void;
  setActiveIndex: (index: number) => void;
  setShowStudy: React.Dispatch<React.SetStateAction<boolean>>;
  setStorageWarning: (warn: boolean) => void;
}

type PersistRotationParams = Pick<
  DailyTipsPersistenceParams,
  "effectiveDate" | "rotationVersionRef" | "setStorageWarning"
>;

function usePersistRotation({
  effectiveDate,
  rotationVersionRef,
  setStorageWarning,
}: PersistRotationParams) {
  return useCallback(
    (nextState: DailyTipRotationState) => {
      setColdEntryForDate({ date: effectiveDate, state: nextState });
      const res = writeRotationState({ date: effectiveDate, state: nextState });
      if (res.ok) {
        rotationVersionRef.current = res.envelope.version;
        setStorageWarning(false);
      } else {
        setStorageWarning(true);
      }
    },
    [effectiveDate, rotationVersionRef, setStorageWarning],
  );
}

type PersistDoneParams = Pick<
  DailyTipsPersistenceParams,
  "doneVersionRef" | "effectiveDate" | "setDoneIds" | "setStorageWarning"
>;

function usePersistDone({
  doneVersionRef,
  effectiveDate,
  setDoneIds,
  setStorageWarning,
}: PersistDoneParams) {
  return useCallback(
    (nextDone: string[]) => {
      setDoneIds(nextDone);
      const res = writeDoneIds({ date: effectiveDate, ids: nextDone });
      if (res.ok) {
        doneVersionRef.current = res.envelope.version;
        setStorageWarning(false);
      } else {
        setStorageWarning(true);
      }
    },
    [doneVersionRef, effectiveDate, setDoneIds, setStorageWarning],
  );
}

interface UseAdvanceToNextUndoneParams {
  tips: PersonalizedDailyTip[];
  safeIndex: number;
  persistRotation: (nextState: DailyTipRotationState) => void;
  setActiveIndex: (index: number) => void;
  setShowStudy: React.Dispatch<React.SetStateAction<boolean>>;
}

function useAdvanceToNextUndone({
  tips,
  safeIndex,
  persistRotation,
  setActiveIndex,
  setShowStudy,
}: UseAdvanceToNextUndoneParams) {
  return useCallback(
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
}

function useNavigateToTipTarget() {
  const pathname = usePathname();
  return useCallback(
    (target: DailyTipNavigationTarget | undefined) => {
      if (!target) return;
      const freshNonce = buildFocusNonce();
      const isOnHome =
        pathname === "/" ||
        pathname === "/(auth)/(tabs)/(home)" ||
        pathname === "/home";
      if (target.pathname === "/(auth)/(tabs)/(home)" && isOnHome) {
        router.setParams({
          focusSection: target.params.focusSection,
          focusTs: freshNonce,
        });
        return;
      }
      registerJumpIntentFromTarget(target);
      router.push({
        pathname: target.pathname,
        params: { ...target.params, focusTs: freshNonce },
      } as Href);
    },
    [pathname],
  );
}

export function useDailyTipsPersistence(params: DailyTipsPersistenceParams) {
  const persistRotation = usePersistRotation({
    effectiveDate: params.effectiveDate,
    rotationVersionRef: params.rotationVersionRef,
    setStorageWarning: params.setStorageWarning,
  });
  const persistDone = usePersistDone({
    doneVersionRef: params.doneVersionRef,
    effectiveDate: params.effectiveDate,
    setDoneIds: params.setDoneIds,
    setStorageWarning: params.setStorageWarning,
  });
  const advanceToNextUndone = useAdvanceToNextUndone({
    tips: params.tips,
    safeIndex: params.safeIndex,
    persistRotation,
    setActiveIndex: params.setActiveIndex,
    setShowStudy: params.setShowStudy,
  });
  const navigateToTipTarget = useNavigateToTipTarget();
  return { persistRotation, persistDone, advanceToNextUndone, navigateToTipTarget };
}
