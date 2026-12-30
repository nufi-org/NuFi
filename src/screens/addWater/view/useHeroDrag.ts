import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentRef,
  type MutableRefObject,
} from "react";
import type { View } from "react-native";
import type {
  WaterCupBounds,
  WaterCupSwitchDirection,
} from "../waterCupGestureMachine";
import {
  computeDragVolumeMl,
  type WaterVesselId,
  type WaterVesselPreset,
} from "../waterLoggingLogic";
import {
  fallbackGestureBounds,
  readWebHeroBounds,
  resolveDragPointer,
  resolveDragPointerY,
} from "./heroCupGestureGeometry";
import type { DragNativeEvent } from "./heroDragResponseHelpers";
import { useHeroCupGesture } from "./useHeroCupGesture";

type HeroBoxHeightRef = MutableRefObject<number>;
type WebHeroRef = MutableRefObject<ComponentRef<typeof View> | null>;

interface DragCommitResult {
  capacityMl: number;
  volumeMl: number;
}

function useHeroDragCore({
  capacityMl,
  maxAllowedMl,
  onDragVolumeMl,
}: {
  capacityMl: number;
  maxAllowedMl: number;
  onDragVolumeMl: (nextMl: number) => void;
}) {
  const heroBoxHeightRef = useRef<number>(210);
  const webHeroRef: WebHeroRef = useRef<ComponentRef<typeof View> | null>(null);
  const attachWebHeroNode = useCallback(
    (node: ComponentRef<typeof View> | null) => {
      webHeroRef.current = node;
    },
    [],
  );
  const gestureStartRef = useRef<{ x: number; y: number } | null>(null);
  const [isWebDragging, setIsWebDragging] = useState(false);
  const [isDraggingHero, setIsDraggingHero] = useState(false);
  const capacityMlRef = useRef(capacityMl);
  useEffect(() => {
    capacityMlRef.current = capacityMl;
  }, [capacityMl]);
  const applyDragRatio = useCallback(
    (dragRatio: number) => {
      const nextMl = computeDragVolumeMl({
        dragRatio,
        activeCapacityMl: capacityMlRef.current,
        maxAllowedMl,
      });
      onDragVolumeMl(nextMl);
    },
    [maxAllowedMl, onDragVolumeMl],
  );
  const handleNativeDragEvent = useCallback(
    (locationY: number) => {
      const height = Math.max(1, heroBoxHeightRef.current);
      applyDragRatio(1 - locationY / height);
    },
    [applyDragRatio],
  );
  const handleWebDragClientY = useCallback(
    (clientY: number) => {
      const bounds = readWebHeroBounds(webHeroRef.current);
      if (!bounds) return;
      applyDragRatio(1 - (clientY - bounds.top) / bounds.height);
    },
    [applyDragRatio],
  );
  return {
    heroBoxHeightRef,
    webHeroRef,
    attachWebHeroNode,
    gestureStartRef,
    isWebDragging,
    isDraggingHero,
    setIsWebDragging,
    setIsDraggingHero,
    handleNativeDragEvent,
    handleWebDragClientY,
    capacityMlRef,
  };
}

interface HeroDragCoreRefs {
  heroBoxHeightRef: HeroBoxHeightRef;
  webHeroRef: WebHeroRef;
  capacityMlRef: MutableRefObject<number>;
}

function useHeroDragCommit({
  capacityMlRef,
  onCommitCupSwitch,
}: {
  capacityMlRef: MutableRefObject<number>;
  onCommitCupSwitch?: (
    targetVesselId: WaterVesselId,
    direction: WaterCupSwitchDirection,
  ) => DragCommitResult | null;
}) {
  return useCallback(
    (targetVesselId: WaterVesselId, direction: WaterCupSwitchDirection) => {
      if (!onCommitCupSwitch) return;
      const result = onCommitCupSwitch(targetVesselId, direction);
      if (!result) return;
      capacityMlRef.current = result.capacityMl;
    },
    [capacityMlRef, onCommitCupSwitch],
  );
}

function useHeroCupBoundsResolver({
  heroBoxHeightRef,
  webHeroRef,
  isWeb,
}: {
  heroBoxHeightRef: HeroBoxHeightRef;
  webHeroRef: WebHeroRef;
  isWeb: boolean;
}) {
  return useCallback(() => {
    const webBounds = isWeb ? readWebHeroBounds(webHeroRef.current) : null;
    if (webBounds) return webBounds;
    return fallbackGestureBounds(heroBoxHeightRef.current);
  }, [heroBoxHeightRef, isWeb, webHeroRef]);
}

function useHeroCupGestureInputs({
  cupGesture,
  isWeb,
  resolveBounds,
}: {
  cupGesture: ReturnType<typeof useHeroCupGesture>;
  isWeb: boolean;
  resolveBounds: () => WaterCupBounds;
}) {
  const beginCupGesture = useCallback(
    (nativeEvent: DragNativeEvent) => {
      const point = resolveDragPointer({ nativeEvent, isWeb });
      cupGesture.beginCupGesture({
        startX: point.x,
        startY: point.y,
        bounds: resolveBounds(),
      });
    },
    [cupGesture, isWeb, resolveBounds],
  );
  const updateCupGesture = useCallback(
    (nativeEvent: DragNativeEvent) => {
      const point = resolveDragPointer({ nativeEvent, isWeb });
      cupGesture.moveCupGesture(point.y);
    },
    [cupGesture, isWeb],
  );
  const endCupGesture = useCallback(
    (nativeEvent?: DragNativeEvent | null) => {
      if (!nativeEvent) {
        cupGesture.releaseCupGesture();
        return;
      }
      const pointerY = resolveDragPointerY(nativeEvent, isWeb);
      cupGesture.releaseCupGesture(pointerY);
    },
    [cupGesture, isWeb],
  );
  const cancelCupGesture = useCallback(() => {
    cupGesture.cancelCupGesture();
  }, [cupGesture]);
  return { beginCupGesture, updateCupGesture, endCupGesture, cancelCupGesture };
}

function useHeroDragCupBridge({
  core,
  isWeb,
  vessels,
  heroVesselId,
  isRTL,
  onCommitCupSwitch,
}: {
  core: HeroDragCoreRefs;
  isWeb: boolean;
  vessels: readonly WaterVesselPreset[];
  heroVesselId: WaterVesselId;
  isRTL: boolean;
  onCommitCupSwitch?: (
    targetVesselId: WaterVesselId,
    direction: WaterCupSwitchDirection,
  ) => DragCommitResult | null;
}) {
  const { heroBoxHeightRef, webHeroRef, capacityMlRef } = core;
  const handleCommit = useHeroDragCommit({ capacityMlRef, onCommitCupSwitch });
  const cupGesture = useHeroCupGesture({
    vessels,
    heroVesselId,
    isRTL,
    onCommitCupSwitch: handleCommit,
  });
  const resolveBounds = useHeroCupBoundsResolver({
    heroBoxHeightRef,
    webHeroRef,
    isWeb,
  });
  const inputs = useHeroCupGestureInputs({ cupGesture, isWeb, resolveBounds });
  return { cupSwitchPreview: cupGesture.cupSwitchPreview, ...inputs };
}

export function useHeroDrag({
  capacityMl,
  maxAllowedMl,
  onDragVolumeMl,
  isWeb = false,
  vessels = [],
  heroVesselId,
  isRTL = false,
  onCommitCupSwitch,
}: {
  capacityMl: number;
  maxAllowedMl: number;
  onDragVolumeMl: (nextMl: number) => void;
  isWeb?: boolean;
  vessels?: readonly WaterVesselPreset[];
  heroVesselId?: WaterVesselId;
  isRTL?: boolean;
  onCommitCupSwitch?: (
    targetVesselId: WaterVesselId,
    direction: WaterCupSwitchDirection,
  ) => DragCommitResult | null;
}) {
  const core = useHeroDragCore({ capacityMl, maxAllowedMl, onDragVolumeMl });
  const cupBridge = useHeroDragCupBridge({
    core,
    isWeb,
    vessels,
    heroVesselId: heroVesselId ?? "",
    isRTL,
    onCommitCupSwitch,
  });
  return { ...core, ...cupBridge };
}
