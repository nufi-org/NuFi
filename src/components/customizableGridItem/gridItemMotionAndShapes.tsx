import React from "react";
import {
  Animated,
  PanResponder,
  Platform,
  StyleSheet,
  type GestureResponderEvent,
  type PanResponderGestureState,
  type ViewStyle,
} from "react-native";
import { Ellipse, Path, Polygon, Svg } from "react-native-svg";
import {
  buildGeometryOutlineStyle,
  deriveWidgetGeometry,
  isSvgGeometricShape as isSvgShapeKind,
  resolveItemLeadingOffsetX,
  scalePolygonPoints,
  type DragBoundsSnapshot,
  type RenderedBounds,
  type RenderedShape,
} from "@/src/utils/itemBounds";

export const AUTO_SCROLL_EDGE_SIZE = 72;
export const AUTO_SCROLL_MAX_SPEED = 14;
export const DRAG_ACTIVATION_THRESHOLD = 4;
export const DRAG_HYSTERESIS = 0.15;

export interface ShapeOutlineSvgProps {
  width: number;
  height: number;
  shape: RenderedShape;
  strokeColor: string;
  fillColor: string;
}

export const ShapeOutlineSvg = ({
  width,
  height,
  shape,
  strokeColor,
  fillColor,
}: ShapeOutlineSvgProps) => (
  <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
    {shape.kind === "ellipse" ? (
      <Ellipse
        cx={width / 2}
        cy={height / 2}
        rx={Math.max(1, width / 2 - 1)}
        ry={Math.max(1, height / 2 - 1)}
        stroke={strokeColor}
        strokeWidth={2}
        fill={fillColor}
      />
    ) : null}
    {shape.kind === "polygon" && shape.points ? (
      <Polygon
        points={scalePolygonPoints(
          shape.points,
          width,
          height,
          shape.viewBox,
          1,
        )}
        stroke={strokeColor}
        strokeWidth={2}
        strokeLinejoin="round"
        fill={fillColor}
      />
    ) : null}
    {shape.kind === "path" && shape.svgPath ? (
      <Svg
        width={width}
        height={height}
        viewBox={
          shape.viewBox
            ? `${shape.viewBox.x} ${shape.viewBox.y} ${shape.viewBox.width} ${shape.viewBox.height}`
            : `0 0 ${width} ${height}`
        }
      >
        <Path
          d={shape.svgPath}
          stroke={strokeColor}
          strokeWidth={2}
          strokeLinejoin="round"
          fill={fillColor}
        />
      </Svg>
    ) : null}
  </Svg>
);

export const animateToOrigin = (value: Animated.ValueXY) =>
  Animated.spring(value, {
    toValue: { x: 0, y: 0 },
    damping: 20,
    stiffness: 200,
    useNativeDriver: Platform.OS !== "web",
  }).start();

const pointsEqual = (
  left: RenderedShape["points"],
  right: RenderedShape["points"],
): boolean => {
  if (left === right) return true;
  if (!left || !right || left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i].x !== right[i].x || left[i].y !== right[i].y) return false;
  }
  return true;
};

const viewBoxesEqual = (
  left: RenderedShape["viewBox"],
  right: RenderedShape["viewBox"],
): boolean => {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    left.x === right.x &&
    left.y === right.y &&
    left.width === right.width &&
    left.height === right.height
  );
};

export const shapesEqual = (
  left: RenderedShape | null,
  right: RenderedShape | null,
): boolean => {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    left.kind === right.kind &&
    left.borderRadius === right.borderRadius &&
    left.borderTopLeftRadius === right.borderTopLeftRadius &&
    left.borderTopRightRadius === right.borderTopRightRadius &&
    left.borderBottomRightRadius === right.borderBottomRightRadius &&
    left.borderBottomLeftRadius === right.borderBottomLeftRadius &&
    left.rotationDeg === right.rotationDeg &&
    left.svgPath === right.svgPath &&
    pointsEqual(left.points, right.points) &&
    viewBoxesEqual(left.viewBox, right.viewBox)
  );
};

export const canAttachDirectOnLayout = (
  element: React.ReactElement,
): boolean => {
  const type = element.type;
  if (typeof type === "string") return true;
  if (typeof type === "object" && type !== null) return true;
  if (typeof type === "function") {
    const proto = (type as { prototype?: { isReactComponent?: unknown } })
      .prototype;
    return Boolean(proto?.isReactComponent);
  }
  return false;
};

export interface DragResponderHandlers {
  handleGrant: () => void;
  handleShouldMove: (
    event: GestureResponderEvent,
    gesture: PanResponderGestureState,
  ) => boolean;
  handleMove: (
    event: GestureResponderEvent,
    gesture: PanResponderGestureState,
  ) => void;
  handleRelease: (
    event: GestureResponderEvent,
    gesture: PanResponderGestureState,
  ) => void;
  resetDrag: () => void;
}

const dragHandlerRegistry = new WeakMap<object, DragResponderHandlers>();

export const registerDragHandlers = (
  token: object,
  handlers: DragResponderHandlers,
): void => {
  dragHandlerRegistry.set(token, handlers);
};

export const unregisterDragHandlers = (token: object): void => {
  dragHandlerRegistry.delete(token);
};

export const createStableDragResponder = (token: object) =>
  PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onPanResponderGrant: () => dragHandlerRegistry.get(token)?.handleGrant(),
    onMoveShouldSetPanResponderCapture: (event, gesture) =>
      Boolean(dragHandlerRegistry.get(token)?.handleShouldMove(event, gesture)),
    onMoveShouldSetPanResponder: (event, gesture) =>
      Boolean(dragHandlerRegistry.get(token)?.handleShouldMove(event, gesture)),
    onPanResponderTerminationRequest: () => false,
    onPanResponderMove: (event, gesture) =>
      dragHandlerRegistry.get(token)?.handleMove(event, gesture),
    onPanResponderRelease: (event, gesture) =>
      dragHandlerRegistry.get(token)?.handleRelease(event, gesture),
    onPanResponderTerminate: () => dragHandlerRegistry.get(token)?.resetDrag(),
  });

export interface ComputeVisualModelInput {
  isDragging: boolean;
  selected: boolean;
  canMove: boolean;
  isRTL: boolean;
  activeDragSnapshot: DragBoundsSnapshot | null;
  contentBounds: RenderedBounds | null;
  measuredShape: RenderedShape | null;
  fallbackShape: RenderedShape;
  engineBounds: RenderedBounds | null;
  resolvedContentBoxWidth: number;
}

export interface GridItemVisualModel {
  displayBounds: RenderedBounds | null;
  activeShape: RenderedShape;
  outlineColorClass: string;
  strokeColor: string;
  fillColor: string;
  rotationStyle: ViewStyle | null;
  isSvgGeometricShape: boolean;
  rectShapeStyle: ViewStyle | null;
  outlineFrameStyle: ViewStyle | null;
  lockedDragContainerStyle: ViewStyle | null;
  contentWrapperOffsetStyle: ViewStyle | null;
  webTouchStyle: ViewStyle | null;
  selectHitStyle: ViewStyle;
}

const resolveOutlinePalette = (isDragging: boolean, selected: boolean) => {
  if (isDragging) {
    return {
      outlineColorClass: "border-emerald-400 bg-emerald-500/15",
      strokeColor: "#34d399",
      fillColor: "rgba(16, 185, 129, 0.15)",
    };
  }
  if (selected) {
    return {
      outlineColorClass: "border-emerald-500 bg-emerald-500/15",
      strokeColor: "#10b981",
      fillColor: "rgba(16, 185, 129, 0.15)",
    };
  }
  return {
    outlineColorClass: "border-emerald-500/40 bg-emerald-500/5",
    strokeColor: "rgba(16, 185, 129, 0.4)",
    fillColor: "rgba(16, 185, 129, 0.05)",
  };
};

const computeContentWrapperOffset = (
  engineBounds: RenderedBounds | null,
  slotMatchesEngineBounds: boolean,
  resolvedContentBoxWidth: number,
  isRTL: boolean,
): ViewStyle | null => {
  if (!engineBounds || !slotMatchesEngineBounds) return null;
  const leadingOffset = resolveItemLeadingOffsetX(
    engineBounds,
    resolvedContentBoxWidth,
    isRTL,
  );
  const needsHorizontalOffset =
    leadingOffset > 0.5 ||
    Math.abs(resolvedContentBoxWidth - engineBounds.width) > 0.5;
  const needsVerticalOffset = engineBounds.y > 0.5;
  if (!needsHorizontalOffset && !needsVerticalOffset) return null;
  return {
    position: "absolute",
    top: -engineBounds.y,
    width: resolvedContentBoxWidth,
    ...(isRTL ? { right: -leadingOffset } : { left: -leadingOffset }),
  };
};

export const computeGridItemVisualModel = (
  input: ComputeVisualModelInput,
): GridItemVisualModel => {
  const {
    isDragging,
    selected,
    canMove,
    isRTL,
    activeDragSnapshot,
    contentBounds,
    measuredShape,
    fallbackShape,
    engineBounds,
    resolvedContentBoxWidth,
  } = input;

  const activeGeometry =
    isDragging && activeDragSnapshot
      ? activeDragSnapshot.geometry
      : contentBounds
        ? deriveWidgetGeometry(contentBounds, measuredShape ?? fallbackShape)
        : null;
  const displayBounds = activeGeometry?.bounds ?? null;
  const activeShape = activeGeometry?.shape ?? fallbackShape;

  const palette = resolveOutlinePalette(isDragging, selected);
  const isSvgGeometricShape = isSvgShapeKind(activeShape);
  const rectShapeStyle =
    !isSvgGeometricShape && activeGeometry
      ? buildGeometryOutlineStyle(
          activeGeometry,
          palette.strokeColor,
          palette.fillColor,
        )
      : null;

  const slotMatchesEngineBounds = Boolean(
    engineBounds && engineBounds.width > 0 && engineBounds.height > 0,
  );
  const outlineFrameStyle: ViewStyle | null = displayBounds
    ? {
        left: slotMatchesEngineBounds ? 0 : displayBounds.x,
        top: slotMatchesEngineBounds ? 0 : displayBounds.y,
        width: displayBounds.width,
        height: displayBounds.height,
      }
    : null;

  const rotationStyle: ViewStyle | null =
    activeShape.rotationDeg !== undefined
      ? { transform: [{ rotate: `${activeShape.rotationDeg}deg` }] }
      : null;

  const lockedDragContainerStyle: ViewStyle | null =
    isDragging && activeDragSnapshot
      ? {
          width: Math.max(1, activeDragSnapshot.geometry.bounds.width),
          height: Math.max(1, activeDragSnapshot.geometry.bounds.height),
        }
      : null;

  const contentWrapperOffsetStyle = computeContentWrapperOffset(
    engineBounds,
    slotMatchesEngineBounds,
    resolvedContentBoxWidth,
    isRTL,
  );

  const webTouchStyle =
    Platform.OS === "web"
      ? ({
          touchAction: selected && canMove ? "none" : "auto",
        } as unknown as ViewStyle)
      : null;

  const selectHitStyle: ViewStyle =
    displayBounds && !slotMatchesEngineBounds
      ? {
          position: "absolute",
          left: displayBounds.x,
          top: displayBounds.y,
          width: displayBounds.width,
          height: displayBounds.height,
        }
      : (StyleSheet.absoluteFill as ViewStyle);

  return {
    displayBounds,
    activeShape,
    ...palette,
    rotationStyle,
    isSvgGeometricShape,
    rectShapeStyle,
    outlineFrameStyle,
    lockedDragContainerStyle,
    contentWrapperOffsetStyle,
    webTouchStyle,
    selectHitStyle,
  };
};
