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

  const endHandleDrag = () => {
    cleanupWebDragRef.current?.();
    cleanupWebDragRef.current = null;
    dragRef.current = null;
    setActiveHandle(null);
    setActiveDimension(null);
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

    if (Platform.OS === "web" && typeof window !== "undefined") {
      const handleMove = (event: PointerEvent | MouseEvent) => {
        if (!dragRef.current) return;
        moveHandleDrag(event.clientX, event.clientY);
      };

      const cleanup = () => {
        window.removeEventListener("pointermove", handleMove);
        window.removeEventListener("pointerup", handleUp);
        window.removeEventListener("pointercancel", handleUp);
        window.removeEventListener("mousemove", handleMove);
        window.removeEventListener("mouseup", handleUp);
      };

      const handleUp = () => {
        cleanup();
        cleanupWebDragRef.current = null;
        dragRef.current = null;
        setActiveHandle(null);
        setActiveDimension(null);
      };

      window.addEventListener("pointermove", handleMove);
      window.addEventListener("pointerup", handleUp);
      window.addEventListener("pointercancel", handleUp);
      window.addEventListener("mousemove", handleMove);
      window.addEventListener("mouseup", handleUp);
      cleanupWebDragRef.current = cleanup;
    }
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
