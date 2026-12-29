import {
  useCallback,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import type { View } from "react-native";
import { computeDragVolumeMl } from "../waterLoggingLogic";

export function useHeroDrag({
  capacityMl,
  maxAllowedMl,
  onDragVolumeMl,
}: {
  capacityMl: number;
  maxAllowedMl: number;
  onDragVolumeMl: (
    nextMl: number,
    options?: { isStrongDownDrag?: boolean },
  ) => void;
}) {
  const heroBoxHeightRef = useRef<number>(210);
  const lastDragMlRef = useRef<number>(0);
  const webHeroRef = useRef<ComponentRef<typeof View> | null>(null);
  const attachWebHeroNode = useCallback(
    (node: ComponentRef<typeof View> | null) => {
      webHeroRef.current = node;
    },
    [],
  );
  const gestureStartRef = useRef<{ x: number; y: number } | null>(null);
  const [isWebDragging, setIsWebDragging] = useState(false);
  const [isDraggingHero, setIsDraggingHero] = useState(false);
  const applyDragRatio = useCallback(
    (dragRatio: number) => {
      const nextMl = computeDragVolumeMl({
        dragRatio,
        activeCapacityMl: capacityMl,
        maxAllowedMl,
      });
      const threshold = Math.max(40, Math.round(capacityMl * 0.2));
      const isStrongDownDrag = lastDragMlRef.current - nextMl >= threshold;
      lastDragMlRef.current = nextMl;
      onDragVolumeMl(nextMl, { isStrongDownDrag });
    },
    [capacityMl, maxAllowedMl, onDragVolumeMl],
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
      const node = webHeroRef.current as unknown as HTMLElement | null;
      if (!node || typeof node.getBoundingClientRect !== "function") return;
      const rect = node.getBoundingClientRect();
      if (rect.height <= 0) return;
      applyDragRatio(1 - (clientY - rect.top) / rect.height);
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
  };
}
