import { useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import {
  applyHandleDragToShape,
  clampVesselShape,
  getVesselHandlePositions,
  type VesselDragHandleId,
  type VesselHandlePoint,
  type VesselShapeConfig,
} from "./waterVesselCustomization";
import type { WaterVesselSilhouette } from "./waterLoggingLogic";
import type { ActiveDragState } from "./vesselStudioHelpers";

interface UseVesselShapeEditorParams {
  canvasSize: number;
  draftBaseId: WaterVesselSilhouette;
  initialBaseId: WaterVesselSilhouette;
  sourceShape: VesselShapeConfig;
}

interface DragFrameController {
  queuePoint: (x: number, y: number) => void;
  flush: () => void;
  reset: () => void;
}

const createDragFrameController = ({
  isDragging,
  moveHandleDrag,
}: {
  isDragging: () => boolean;
  moveHandleDrag: (clientX: number, clientY: number) => void;
}): DragFrameController => {
  let pendingPoint: { x: number; y: number } | null = null;
  let frameId: number | null = null;

  const applyPendingPoint = () => {
    frameId = null;
    const point = pendingPoint;
    pendingPoint = null;
    if (!point || !isDragging()) return;
    moveHandleDrag(point.x, point.y);
  };

  const queuePoint = (x: number, y: number) => {
    pendingPoint = { x, y };
    if (typeof requestAnimationFrame !== "function") {
      applyPendingPoint();
      return;
    }
    if (frameId !== null) return;
    frameId = requestAnimationFrame(applyPendingPoint);
  };

  const flush = () => {
    if (frameId !== null) {
      if (typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(frameId);
      }
      frameId = null;
    }
    if (pendingPoint) applyPendingPoint();
  };

  const reset = () => {
    if (frameId !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(frameId);
    }
    frameId = null;
    pendingPoint = null;
  };

  return { queuePoint, flush, reset };
};

const attachWebDragListeners = ({
  frameController,
  isDragging,
  onDragEnd,
  onCleanupChange,
}: {
  frameController: DragFrameController;
  isDragging: () => boolean;
  onDragEnd: () => void;
  onCleanupChange: (cleanup: (() => void) | null) => void;
}) => {
  const listenerOptions: AddEventListenerOptions = { passive: true };
  let sawPointerEvent = false;

  const handleMove = (event: PointerEvent | MouseEvent) => {
    if (!isDragging()) return;
    if (event.type === "pointermove") sawPointerEvent = true;
    else if (sawPointerEvent) return;
    frameController.queuePoint(event.clientX, event.clientY);
  };

  const cleanup = () => {
    frameController.reset();
    window.removeEventListener("pointermove", handleMove, listenerOptions);
    window.removeEventListener("pointerup", handleUp, listenerOptions);
    window.removeEventListener("pointercancel", handleUp, listenerOptions);
    window.removeEventListener("mousemove", handleMove, listenerOptions);
    window.removeEventListener("mouseup", handleUp, listenerOptions);
  };

  const handleUp = (event?: PointerEvent | MouseEvent) => {
    if (event?.type === "pointerup" || event?.type === "pointercancel") {
      sawPointerEvent = true;
    } else if (event?.type === "mouseup" && sawPointerEvent) {
      return;
    }
    frameController.flush();
    cleanup();
    onCleanupChange(null);
    onDragEnd();
  };

  window.addEventListener("pointermove", handleMove, listenerOptions);
  window.addEventListener("pointerup", handleUp, listenerOptions);
  window.addEventListener("pointercancel", handleUp, listenerOptions);
  window.addEventListener("mousemove", handleMove, listenerOptions);
  window.addEventListener("mouseup", handleUp, listenerOptions);
  onCleanupChange(cleanup);
};

export function useVesselShapeEditor({
  canvasSize,
  draftBaseId,
  initialBaseId,
  sourceShape,
}: UseVesselShapeEditorParams) {
  const [draftShape, setDraftShape] = useState<VesselShapeConfig>(() => ({
    ...sourceShape,
    baseTemplateId: initialBaseId,
  }));
  const [activeHandle, setActiveHandle] = useState<VesselDragHandleId | null>(
    null,
  );
  const [activeDimension, setActiveDimension] = useState<
    VesselHandlePoint["dimension"] | null
  >(null);
  const dragRef = useRef<ActiveDragState | null>(null);
  const cleanupWebDragRef = useRef<(() => void) | null>(null);
  const canvasSizeRef = useRef(canvasSize);
  const baseIdRef = useRef(draftBaseId);

  useEffect(() => {
    canvasSizeRef.current = canvasSize;
  }, [canvasSize]);

  useEffect(() => {
    baseIdRef.current = draftBaseId;
  }, [draftBaseId]);

  useEffect(() => {
    return () => {
      cleanupWebDragRef.current?.();
      cleanupWebDragRef.current = null;
    };
  }, []);

  const handles = useMemo(
    () => getVesselHandlePositions(draftShape),
    [draftShape],
  );

  const applyShapePatch = (patch: Partial<VesselShapeConfig>) => {
    setDraftShape((prev) =>
      clampVesselShape({ ...prev, ...patch }, baseIdRef.current),
    );
  };

  const moveHandleDrag = (clientX: number, clientY: number) => {
    const drag = dragRef.current;
    if (!drag) return;
    const size = Math.max(1, canvasSizeRef.current);
    const dxSvg = ((clientX - drag.startX) / size) * 100;
    const dySvg = ((clientY - drag.startY) / size) * 100;
    const patch = applyHandleDragToShape(
      drag.startShape,
      drag.handleId,
      dxSvg,
      dySvg,
    );
    setDraftShape(
      clampVesselShape({ ...drag.startShape, ...patch }, baseIdRef.current),
    );
  };

  const clearActiveDrag = () => {
    dragRef.current = null;
    setActiveHandle(null);
    setActiveDimension(null);
  };

  const endHandleDrag = () => {
    cleanupWebDragRef.current?.();
    cleanupWebDragRef.current = null;
    clearActiveDrag();
  };

  const beginHandleDrag = (
    handle: VesselHandlePoint,
    clientX: number,
    clientY: number,
  ) => {
    cleanupWebDragRef.current?.();
    cleanupWebDragRef.current = null;
    dragRef.current = {
      handleId: handle.id,
      startX: clientX,
      startY: clientY,
      startShape: { ...draftShape },
    };
    setActiveHandle(handle.id);
    setActiveDimension(handle.dimension);
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const isDragging = () => dragRef.current !== null;
    const frameController = createDragFrameController({
      isDragging,
      moveHandleDrag,
    });
    attachWebDragListeners({
      frameController,
      isDragging,
      onDragEnd: clearActiveDrag,
      onCleanupChange: (cleanup) => {
        cleanupWebDragRef.current = cleanup;
      },
    });
  };

  return {
    draftShape,
    setDraftShape,
    activeHandle,
    activeDimension,
    handles,
    applyShapePatch,
    beginHandleDrag,
    moveHandleDrag,
    endHandleDrag,
  };
}
