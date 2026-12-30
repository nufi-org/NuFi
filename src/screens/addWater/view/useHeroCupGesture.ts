import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import {
  WATER_CUP_GESTURE_CONFIG,
  createIdleWaterCupGestureState,
  reduceWaterCupGesture,
  resolveCupSwitchTarget,
  type WaterCupBounds,
  type WaterCupGestureState,
  type WaterCupGestureTransition,
  type WaterCupSwitchDirection,
} from "../waterCupGestureMachine";
import {
  sortVesselsByCapacity,
  type WaterVesselId,
  type WaterVesselPreset,
} from "../waterLoggingLogic";

type TimeoutHandle = ReturnType<typeof setTimeout>;
type CupCommitHandler = (
  targetVesselId: WaterVesselId,
  direction: WaterCupSwitchDirection,
) => unknown;

export interface CupSwitchPreviewState {
  direction: WaterCupSwitchDirection;
  targetVesselId: WaterVesselId;
  targetCapacityMl: number;
}

interface PreviewStateEntry {
  directionKey: string;
  preview: CupSwitchPreviewState;
}

export interface HeroCupGestureStartInput {
  startX: number;
  startY: number;
  bounds: WaterCupBounds;
}

export interface HeroCupGestureController {
  cupSwitchPreview: CupSwitchPreviewState | null;
  beginCupGesture: (input: HeroCupGestureStartInput) => void;
  moveCupGesture: (pointerY: number) => void;
  releaseCupGesture: (pointerY?: number) => void;
  cancelCupGesture: () => void;
}

function buildPreviewEntry(
  state: WaterCupGestureState,
  orderedVessels: readonly WaterVesselPreset[],
  directionKey: string,
): PreviewStateEntry | null {
  if (state.status !== "PREVIEW") return null;
  const direction = state.previewDirection;
  if (!direction) return null;
  const anchor = state.anchor;
  if (!anchor) return null;
  const target = resolveCupSwitchTarget(direction, anchor);
  if (!target) return null;
  const targetVessel = orderedVessels.find(
    (vessel) => vessel.id === target.toVesselId,
  );
  if (!targetVessel) return null;
  return {
    directionKey,
    preview: {
      direction,
      targetVesselId: targetVessel.id,
      targetCapacityMl: targetVessel.capacityMl,
    },
  };
}

function useCupPreviewState(directionKey: string) {
  const [previewEntry, setPreviewEntry] = useState<PreviewStateEntry | null>(
    null,
  );
  const [lastDirectionKey, setLastDirectionKey] = useState(directionKey);
  if (lastDirectionKey !== directionKey) {
    setLastDirectionKey(directionKey);
    setPreviewEntry(null);
  }
  const visiblePreview =
    previewEntry?.directionKey === directionKey ? previewEntry.preview : null;
  return { setPreviewEntry, visiblePreview };
}

function useCupDwellTimer() {
  const timerRef = useRef<TimeoutHandle | null>(null);
  const clearDwellTimer = useCallback(() => {
    if (timerRef.current === null) return;
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);
  return { timerRef, clearDwellTimer };
}

function useCupDirectionReset(params: {
  directionKey: string;
  machineRef: MutableRefObject<WaterCupGestureState>;
  orderedVesselsRef: MutableRefObject<readonly WaterVesselPreset[]>;
  clearDwellTimer: () => void;
}) {
  const { directionKey, machineRef, orderedVesselsRef, clearDwellTimer } =
    params;
  useEffect(() => {
    machineRef.current = createIdleWaterCupGestureState();
    orderedVesselsRef.current = [];
    clearDwellTimer();
    return () => {
      clearDwellTimer();
      machineRef.current = createIdleWaterCupGestureState();
      orderedVesselsRef.current = [];
    };
  }, [clearDwellTimer, directionKey, machineRef, orderedVesselsRef]);
}

const arePreviewEntriesEqual = (
  current: PreviewStateEntry | null,
  next: PreviewStateEntry | null,
): boolean => {
  if (current === next) return true;
  if (!current || !next) return false;
  return (
    current.directionKey === next.directionKey &&
    current.preview.direction === next.preview.direction &&
    current.preview.targetVesselId === next.preview.targetVesselId &&
    current.preview.targetCapacityMl === next.preview.targetCapacityMl
  );
};

const notifyTransitionCommit = (
  effect: WaterCupGestureTransition["effect"],
  commit: CupCommitHandler | undefined,
) => {
  if (!effect || !commit) return;
  commit(effect.toVesselId, effect.direction);
};

function useCupTransitionRunner(params: {
  machineRef: MutableRefObject<WaterCupGestureState>;
  orderedVesselsRef: MutableRefObject<readonly WaterVesselPreset[]>;
  directionKey: string;
  timerRef: MutableRefObject<TimeoutHandle | null>;
  setPreviewEntry: Dispatch<SetStateAction<PreviewStateEntry | null>>;
  clearDwellTimer: () => void;
  onCommitRef: MutableRefObject<CupCommitHandler | undefined>;
}) {
  const {
    machineRef, orderedVesselsRef, directionKey, timerRef,
    setPreviewEntry, clearDwellTimer, onCommitRef,
  } = params;
  return useCallback(
    (initial: WaterCupGestureTransition) => {
      const apply = (transition: WaterCupGestureTransition) => {
        const previous = machineRef.current;
        machineRef.current = transition.state;
        notifyTransitionCommit(transition.effect, onCommitRef.current);
        const nextPreview = buildPreviewEntry(
          transition.state,
          orderedVesselsRef.current,
          directionKey,
        );
        setPreviewEntry((current) =>
          arePreviewEntriesEqual(current, nextPreview) ? current : nextPreview,
        );
        if (previous.previewDirection === transition.state.previewDirection) {
          return;
        }
        clearDwellTimer();
        if (!nextPreview) return;
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          apply(
            reduceWaterCupGesture(machineRef.current, { type: "DWELL_ELAPSED" }),
          );
        }, WATER_CUP_GESTURE_CONFIG.dwellMs);
      };
      apply(initial);
    },
    [
      clearDwellTimer, directionKey, machineRef, onCommitRef,
      orderedVesselsRef, setPreviewEntry, timerRef,
    ],
  );
}

function useCupGestureBegin(params: {
  vessels: readonly WaterVesselPreset[];
  heroVesselId: WaterVesselId;
  orderedVesselsRef: MutableRefObject<readonly WaterVesselPreset[]>;
  clearDwellTimer: () => void;
  applyTransition: (transition: WaterCupGestureTransition) => void;
}) {
  const {
    vessels,
    heroVesselId,
    orderedVesselsRef,
    clearDwellTimer,
    applyTransition,
  } = params;
  return useCallback(
    (input: HeroCupGestureStartInput) => {
      const ordered = sortVesselsByCapacity(vessels);
      orderedVesselsRef.current = ordered;
      const initialCupIndex = ordered.findIndex(
        (vessel) => vessel.id === heroVesselId,
      );
      clearDwellTimer();
      const transition = reduceWaterCupGesture(
        createIdleWaterCupGestureState(),
        {
          type: "START",
          startX: input.startX,
          startY: input.startY,
          bounds: input.bounds,
          initialCupIndex,
          orderedVesselIds: ordered.map((vessel) => vessel.id),
        },
      );
      applyTransition(transition);
    },
    [applyTransition, clearDwellTimer, heroVesselId, orderedVesselsRef, vessels],
  );
}

function useCupGestureStep(params: {
  machineRef: MutableRefObject<WaterCupGestureState>;
  applyTransition: (transition: WaterCupGestureTransition) => void;
  clearDwellTimer: () => void;
  orderedVesselsRef: MutableRefObject<readonly WaterVesselPreset[]>;
}) {
  const { machineRef, applyTransition, clearDwellTimer, orderedVesselsRef } =
    params;
  const moveCupGesture = useCallback(
    (pointerY: number) => {
      const current = machineRef.current;
      if (current.status === "IDLE") return;
      const transition = reduceWaterCupGesture(current, {
        type: "MOVE",
        pointerY,
      });
      applyTransition(transition);
    },
    [applyTransition, machineRef],
  );
  const releaseCupGesture = useCallback(
    (pointerY?: number) => {
      clearDwellTimer();
      const transition = reduceWaterCupGesture(machineRef.current, {
        type: "RELEASE",
        pointerY,
      });
      applyTransition(transition);
      orderedVesselsRef.current = [];
    },
    [applyTransition, clearDwellTimer, machineRef, orderedVesselsRef],
  );
  return { moveCupGesture, releaseCupGesture };
}

function useCupGestureCancel(params: {
  machineRef: MutableRefObject<WaterCupGestureState>;
  clearDwellTimer: () => void;
  orderedVesselsRef: MutableRefObject<readonly WaterVesselPreset[]>;
  setPreviewEntry: Dispatch<SetStateAction<PreviewStateEntry | null>>;
}) {
  const { machineRef, clearDwellTimer, orderedVesselsRef, setPreviewEntry } =
    params;
  return useCallback(() => {
    clearDwellTimer();
    machineRef.current = createIdleWaterCupGestureState();
    orderedVesselsRef.current = [];
    setPreviewEntry(null);
  }, [clearDwellTimer, machineRef, orderedVesselsRef, setPreviewEntry]);
}

export function useHeroCupGesture(params: {
  vessels: readonly WaterVesselPreset[];
  heroVesselId: WaterVesselId;
  isRTL: boolean;
  onCommitCupSwitch?: CupCommitHandler;
}): HeroCupGestureController {
  const { vessels, heroVesselId, isRTL, onCommitCupSwitch } = params;
  const directionKey = isRTL ? "rtl" : "ltr";
  const machineRef = useRef<WaterCupGestureState>(
    createIdleWaterCupGestureState(),
  );
  const orderedVesselsRef = useRef<readonly WaterVesselPreset[]>([]);
  const onCommitRef = useRef(onCommitCupSwitch);
  const { timerRef, clearDwellTimer } = useCupDwellTimer();
  const { setPreviewEntry, visiblePreview } = useCupPreviewState(directionKey);
  useEffect(() => {
    onCommitRef.current = onCommitCupSwitch;
  }, [onCommitCupSwitch]);
  useCupDirectionReset({
    directionKey,
    machineRef,
    orderedVesselsRef,
    clearDwellTimer,
  });
  const applyTransition = useCupTransitionRunner({
    machineRef,
    orderedVesselsRef,
    directionKey,
    timerRef,
    setPreviewEntry,
    clearDwellTimer,
    onCommitRef,
  });
  const beginCupGesture = useCupGestureBegin({
    vessels,
    heroVesselId,
    orderedVesselsRef,
    clearDwellTimer,
    applyTransition,
  });
  const { moveCupGesture, releaseCupGesture } = useCupGestureStep({
    machineRef,
    applyTransition,
    clearDwellTimer,
    orderedVesselsRef,
  });
  const cancelCupGesture = useCupGestureCancel({
    machineRef,
    clearDwellTimer,
    orderedVesselsRef,
    setPreviewEntry,
  });
  return {
    cupSwitchPreview: visiblePreview,
    beginCupGesture,
    moveCupGesture,
    releaseCupGesture,
    cancelCupGesture,
  };
}
