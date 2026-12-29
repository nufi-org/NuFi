import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import { Platform, type ViewStyle } from "react-native";

const clamp = (val: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, val));

const snapToStep = (
  val: number,
  min: number,
  max: number,
  step: number,
): number => {
  const safeStep = Math.max(step, 0.0001);
  const snapped = Math.round((val - min) / safeStep) * safeStep + min;
  return Math.round(clamp(snapped, min, max) * 10_000) / 10_000;
};

export interface SliderPointerEvent {
  pointerId: number;
  clientX: number;
  currentTarget?: {
    getBoundingClientRect?: () => { left: number };
    setPointerCapture?: (id: number) => void;
    releasePointerCapture?: (id: number) => void;
  };
}

interface SliderKeyEvent {
  key?: string;
  preventDefault?: () => void;
}

interface SliderNativeEvent {
  nativeEvent: { pageX?: number };
}

const resolveSliderKeyDirection = (
  key: string | undefined,
  isRtl: boolean,
): -1 | 1 | null => {
  if (key === "ArrowLeft") return isRtl ? 1 : -1;
  if (key === "ArrowDown") return -1;
  if (key === "ArrowRight") return isRtl ? -1 : 1;
  if (key === "ArrowUp") return 1;
  return null;
};

const computeNativeDragValue = (params: {
  pageX: number;
  startPageX: number;
  startValue: number;
  trackWidth: number;
  safeSpan: number;
  isRtl: boolean;
  min: number;
  max: number;
  step: number;
}): number => {
  const deltaX = params.pageX - params.startPageX;
  let signedDelta = deltaX;
  if (params.isRtl) signedDelta = -deltaX;
  const nextVal =
    params.startValue + (signedDelta / params.trackWidth) * params.safeSpan;
  return snapToStep(nextVal, params.min, params.max, params.step);
};

interface DragActionParams {
  draggingRef: MutableRefObject<boolean>;
  setIsDragging: (dragging: boolean) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}

const performFinishDrag = ({
  draggingRef,
  setIsDragging,
  onDragEnd,
}: DragActionParams): void => {
  if (!draggingRef.current) return;
  draggingRef.current = false;
  setIsDragging(false);
  onDragEnd?.();
};

interface UpdateFromXParams {
  trackWidth: number;
  isRtl: boolean;
  min: number;
  max: number;
  safeSpan: number;
  step: number;
  onChange: (nextValue: number) => void;
}

const performUpdateFromX = (
  params: UpdateFromXParams,
  xPx: number,
): void => {
  if (params.trackWidth <= 0) return;
  const rawRatio = clamp(xPx / params.trackWidth, 0, 1);
  let effectiveRatio = rawRatio;
  if (params.isRtl) effectiveRatio = 1 - rawRatio;
  params.onChange(
    snapToStep(
      params.min + effectiveRatio * params.safeSpan,
      params.min,
      params.max,
      params.step,
    ),
  );
};

interface HandleStepParams {
  value: number;
  step: number;
  min: number;
  max: number;
  onChange: (nextValue: number) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
}

const performStep = (params: HandleStepParams, dir: -1 | 1): void => {
  params.onDragStart?.();
  params.onChange(
    snapToStep(params.value + dir * params.step, params.min, params.max, params.step),
  );
  params.onDragEnd?.();
};

interface WebPointerDownParams extends DragActionParams {
  updateFromX: (xPx: number) => void;
}

const performWebPointerDown = (
  params: WebPointerDownParams,
  e: SliderPointerEvent,
): void => {
  const rect = e.currentTarget?.getBoundingClientRect?.();
  if (!rect) return;
  params.draggingRef.current = true;
  params.setIsDragging(true);
  params.onDragStart?.();
  e.currentTarget?.setPointerCapture?.(e.pointerId);
  params.updateFromX(e.clientX - rect.left);
};

const performWebPointerMove = (
  params: {
    draggingRef: MutableRefObject<boolean>;
    updateFromX: (xPx: number) => void;
  },
  e: SliderPointerEvent,
): void => {
  if (!params.draggingRef.current) return;
  const rect = e.currentTarget?.getBoundingClientRect?.();
  if (!rect) return;
  params.updateFromX(e.clientX - rect.left);
};

const performWebKeyDown = (
  params: { isRtl: boolean; handleStep: (dir: -1 | 1) => void },
  e: SliderKeyEvent,
): void => {
  const dir = resolveSliderKeyDirection(e.key, params.isRtl);
  if (dir === null) return;
  e.preventDefault?.();
  params.handleStep(dir);
};

interface NativeGrantParams extends DragActionParams {
  dragStartPageXRef: MutableRefObject<number>;
  dragStartValRef: MutableRefObject<number>;
  value: number;
}

const performNativeGrant = (
  params: NativeGrantParams,
  e: SliderNativeEvent,
): void => {
  params.draggingRef.current = true;
  params.setIsDragging(true);
  params.dragStartPageXRef.current = e.nativeEvent.pageX ?? 0;
  params.dragStartValRef.current = params.value;
  params.onDragStart?.();
};

interface NativeMoveParams {
  draggingRef: MutableRefObject<boolean>;
  trackWidth: number;
  safeSpan: number;
  isRtl: boolean;
  min: number;
  max: number;
  step: number;
  onChange: (nextValue: number) => void;
  dragStartPageXRef: MutableRefObject<number>;
  dragStartValRef: MutableRefObject<number>;
}

const performNativeMove = (
  params: NativeMoveParams,
  e: SliderNativeEvent,
): void => {
  if (!params.draggingRef.current) return;
  if (params.trackWidth <= 0) return;
  params.onChange(
    computeNativeDragValue({
      pageX: e.nativeEvent.pageX ?? 0,
      startPageX: params.dragStartPageXRef.current,
      startValue: params.dragStartValRef.current,
      trackWidth: params.trackWidth,
      safeSpan: params.safeSpan,
      isRtl: params.isRtl,
      min: params.min,
      max: params.max,
      step: params.step,
    }),
  );
};

const resolveWebTrackStyle = (): ViewStyle | undefined => {
  if (Platform.OS !== "web") return undefined;
  return {
    touchAction: "none",
    userSelect: "none",
    outlineStyle: "none",
    cursor: "pointer",
  } as unknown as ViewStyle;
};

export const useSliderDragState = (params: {
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (nextValue: number) => void;
  onDragStart?: () => void;
  onDragEnd?: () => void;
  isRtl: boolean;
}) => {
  const [trackWidth, setTrackWidth] = useState(240);
  const [isDragging, setIsDragging] = useState(false);
  const draggingRef = useRef(false);
  const dragStartPageXRef = useRef(0);
  const dragStartValRef = useRef(params.value);
  const safeSpan = Math.max(params.max - params.min, 0.0001);
  const ratio = clamp((params.value - params.min) / safeSpan, 0, 1);

  const finishDrag = useCallback(
    () =>
      performFinishDrag({
        draggingRef,
        setIsDragging,
        onDragEnd: params.onDragEnd,
      }),
    [params.onDragEnd],
  );
  const updateFromX = useCallback(
    (xPx: number) =>
      performUpdateFromX(
        {
          trackWidth,
          isRtl: params.isRtl,
          min: params.min,
          max: params.max,
          safeSpan,
          step: params.step,
          onChange: params.onChange,
        },
        xPx,
      ),
    [trackWidth, params.isRtl, params.min, params.max, safeSpan, params.step, params.onChange],
  );
  const handleStep = useCallback(
    (dir: -1 | 1) =>
      performStep(
        {
          value: params.value,
          step: params.step,
          min: params.min,
          max: params.max,
          onChange: params.onChange,
          onDragStart: params.onDragStart,
          onDragEnd: params.onDragEnd,
        },
        dir,
      ),
    [params.value, params.step, params.min, params.max, params.onChange, params.onDragStart, params.onDragEnd],
  );

  return {
    trackWidth, setTrackWidth, isDragging, setIsDragging, draggingRef,
    dragStartPageXRef, dragStartValRef, safeSpan, ratio,
    finishDrag, updateFromX, handleStep,
  };
};

interface PlatformHandlerParams {
  draggingRef: MutableRefObject<boolean>;
  setIsDragging: (dragging: boolean) => void;
  onDragStart?: () => void;
  finishDrag: () => void;
  updateFromX: (xPx: number) => void;
  handleStep: (dir: -1 | 1) => void;
  safeSpan: number;
  isRtl: boolean;
  min: number;
  max: number;
  step: number;
  onChange: (nextValue: number) => void;
  value: number;
  trackWidth: number;
  dragStartPageXRef: MutableRefObject<number>;
  dragStartValRef: MutableRefObject<number>;
}

const useSliderWebHandlers = (params: PlatformHandlerParams) => {
  const { draggingRef, setIsDragging, onDragStart, finishDrag, updateFromX, isRtl, handleStep } = params;
  const handlePointerDown = useCallback(
    (e: SliderPointerEvent) =>
      performWebPointerDown({ draggingRef, setIsDragging, onDragStart, updateFromX }, e),
    [draggingRef, setIsDragging, onDragStart, updateFromX],
  );
  const handlePointerMove = useCallback(
    (e: SliderPointerEvent) => performWebPointerMove({ draggingRef, updateFromX }, e),
    [draggingRef, updateFromX],
  );
  const handlePointerUp = useCallback(
    (e: SliderPointerEvent) => {
      finishDrag();
      e.currentTarget?.releasePointerCapture?.(e.pointerId);
    },
    [finishDrag],
  );
  const handleKeyDown = useCallback(
    (e: SliderKeyEvent) => performWebKeyDown({ isRtl, handleStep }, e),
    [isRtl, handleStep],
  );
  return useMemo(
    () => ({
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: finishDrag,
      onKeyDown: handleKeyDown,
      tabIndex: 0,
    }),
    [handlePointerDown, handlePointerMove, handlePointerUp, finishDrag, handleKeyDown],
  );
};

const useSliderNativeHandlers = (params: PlatformHandlerParams) => {
  const {
    draggingRef, setIsDragging, onDragStart, finishDrag, safeSpan, isRtl,
    min, max, step, onChange, value, trackWidth, dragStartPageXRef, dragStartValRef,
  } = params;
  const handleGrant = useCallback(
    (e: SliderNativeEvent) =>
      performNativeGrant(
        { draggingRef, setIsDragging, onDragStart, dragStartPageXRef, dragStartValRef, value },
        e,
      ),
    [draggingRef, setIsDragging, onDragStart, dragStartPageXRef, dragStartValRef, value],
  );
  const handleMove = useCallback(
    (e: SliderNativeEvent) =>
      performNativeMove(
        {
          draggingRef, trackWidth, safeSpan, isRtl, min, max, step,
          onChange, dragStartPageXRef, dragStartValRef,
        },
        e,
      ),
    [draggingRef, trackWidth, safeSpan, isRtl, min, max, step, onChange, dragStartPageXRef, dragStartValRef],
  );
  const noOpStart = useCallback(() => true, []);
  return useMemo(
    () => ({
      onStartShouldSetResponder: noOpStart,
      onMoveShouldSetResponder: noOpStart,
      onResponderGrant: handleGrant,
      onResponderMove: handleMove,
      onResponderRelease: finishDrag,
      onResponderTerminate: finishDrag,
    }),
    [noOpStart, handleGrant, handleMove, finishDrag],
  );
};

export const useSliderPlatformHandlers = (
  params: PlatformHandlerParams,
): {
  webPointerHandlers: Record<string, unknown>;
  nativeHandlers: Record<string, unknown>;
  webTrackStyle: ViewStyle | undefined;
} => {
  const webHandlers = useSliderWebHandlers(params);
  const nativeHandlers = useSliderNativeHandlers(params);
  const webTrackStyle = useMemo(() => resolveWebTrackStyle(), []);
  return useMemo(() => {
    if (Platform.OS === "web") {
      return { webPointerHandlers: webHandlers, nativeHandlers: {}, webTrackStyle };
    }
    return { webPointerHandlers: {}, nativeHandlers, webTrackStyle };
  }, [webHandlers, nativeHandlers, webTrackStyle]);
};

export type SliderDragState = ReturnType<typeof useSliderDragState>;
export type SliderPlatformHandlers = ReturnType<typeof useSliderPlatformHandlers>;
