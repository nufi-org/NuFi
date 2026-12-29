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

const ShapeEllipse = ({
  width,
  height,
  shape,
  strokeColor,
  fillColor,
}: ShapeOutlineSvgProps) => {
  if (shape.kind !== "ellipse") return null;
  return (
    <Ellipse
      cx={width / 2}
      cy={height / 2}
      rx={Math.max(1, width / 2 - 1)}
      ry={Math.max(1, height / 2 - 1)}
      stroke={strokeColor}
      strokeWidth={2}
      fill={fillColor}
    />
  );
};

const ShapePolygon = ({
  width,
  height,
  shape,
  strokeColor,
  fillColor,
}: ShapeOutlineSvgProps) => {
  if (shape.kind !== "polygon") return null;
  if (!shape.points) return null;
  return (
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
  );
};

const ShapePath = ({
  width,
  height,
  shape,
  strokeColor,
  fillColor,
}: ShapeOutlineSvgProps) => {
  if (shape.kind !== "path") return null;
  if (!shape.svgPath) return null;
  const viewBox = shape.viewBox
    ? `${shape.viewBox.x} ${shape.viewBox.y} ${shape.viewBox.width} ${shape.viewBox.height}`
    : `0 0 ${width} ${height}`;
  return (
    <Svg width={width} height={height} viewBox={viewBox}>
      <Path
        d={shape.svgPath}
        stroke={strokeColor}
        strokeWidth={2}
        strokeLinejoin="round"
        fill={fillColor}
      />
    </Svg>
  );
};

export const ShapeOutlineSvg = (props: ShapeOutlineSvgProps) => (
  <Svg
    width={props.width}
    height={props.height}
    viewBox={`0 0 ${props.width} ${props.height}`}
  >
    <ShapeEllipse {...props} />
    <ShapePolygon {...props} />
    <ShapePath {...props} />
  </Svg>
);

export const animateToOrigin = (value: Animated.ValueXY) =>
  Animated.spring(value, {
    toValue: { x: 0, y: 0 },
    damping: 20,
    stiffness: 200,
    useNativeDriver: Platform.OS !== "web",
  }).start();

type ShapePoint = NonNullable<RenderedShape["points"]>[number];

const pointEquals = (left: ShapePoint, right: ShapePoint): boolean =>
  left.x === right.x && left.y === right.y;

const pointsEqual = (
  left: RenderedShape["points"],
  right: RenderedShape["points"],
): boolean => {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    left.length === right.length &&
    left.every((point, index) => pointEquals(point, right[index]))
  );
};

const viewBoxesEqual = (
  left: RenderedShape["viewBox"],
  right: RenderedShape["viewBox"],
): boolean => {
  if (left === right) return true;
  if (!left || !right) return false;
  return (["x", "y", "width", "height"] as const).every(
    (key) => left[key] === right[key],
  );
};

const SHAPE_SCALAR_KEYS = [
  "kind",
  "borderRadius",
  "borderTopLeftRadius",
  "borderTopRightRadius",
  "borderBottomRightRadius",
  "borderBottomLeftRadius",
  "rotationDeg",
] as const;

const shapesScalarPropsEqual = (
  left: RenderedShape,
  right: RenderedShape,
): boolean => SHAPE_SCALAR_KEYS.every((key) => left[key] === right[key]);

const shapesGeometryPropsEqual = (
  left: RenderedShape,
  right: RenderedShape,
): boolean =>
  left.svgPath === right.svgPath &&
  pointsEqual(left.points, right.points) &&
  viewBoxesEqual(left.viewBox, right.viewBox);

export const shapesEqual = (
  left: RenderedShape | null,
  right: RenderedShape | null,
): boolean => {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    shapesScalarPropsEqual(left, right) &&
    shapesGeometryPropsEqual(left, right)
  );
};

const isClassComponentType = (type: unknown): boolean => {
  if (typeof type !== "function") return false;
  const proto = (type as { prototype?: { isReactComponent?: unknown } })
    .prototype;
  return Boolean(proto?.isReactComponent);
};

export const canAttachDirectOnLayout = (
  element: React.ReactElement,
): boolean => {
  const type = element.type;
  if (typeof type === "string") return true;
  if (typeof type === "object" && type !== null) return true;
  return isClassComponentType(type);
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

const hasHorizontalWrapperOffset = (
  leadingOffset: number,
  contentBoxWidth: number,
  engineWidth: number,
): boolean =>
  leadingOffset > 0.5 || Math.abs(contentBoxWidth - engineWidth) > 0.5;

const hasContentWrapperOffset = ({
  leadingOffset,
  contentBoxWidth,
  engineBounds,
}: {
  leadingOffset: number;
  contentBoxWidth: number;
  engineBounds: RenderedBounds;
}): boolean =>
  hasHorizontalWrapperOffset(
    leadingOffset,
    contentBoxWidth,
    engineBounds.width,
  ) || engineBounds.y > 0.5;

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
  if (
    !hasContentWrapperOffset({
      leadingOffset,
      contentBoxWidth: resolvedContentBoxWidth,
      engineBounds,
    })
  ) {
    return null;
  }
  return {
    position: "absolute",
    top: -engineBounds.y,
    width: resolvedContentBoxWidth,
    ...(isRTL ? { right: -leadingOffset } : { left: -leadingOffset }),
  };
};

const resolveActiveGeometry = ({
  isDragging,
  activeDragSnapshot,
  contentBounds,
  measuredShape,
  fallbackShape,
}: Pick<
  ComputeVisualModelInput,
  | "isDragging"
  | "activeDragSnapshot"
  | "contentBounds"
  | "measuredShape"
  | "fallbackShape"
>) => {
  if (isDragging && activeDragSnapshot) return activeDragSnapshot.geometry;
  if (!contentBounds) return null;
  return deriveWidgetGeometry(contentBounds, measuredShape ?? fallbackShape);
};

const hasPositiveEngineBounds = (
  engineBounds: RenderedBounds | null,
): boolean =>
  Boolean(
    engineBounds && engineBounds.width > 0 && engineBounds.height > 0,
  );

const resolveRectShapeStyle = (
  isSvgGeometricShape: boolean,
  activeGeometry: ReturnType<typeof deriveWidgetGeometry> | null,
  palette: ReturnType<typeof resolveOutlinePalette>,
): ViewStyle | null => {
  if (isSvgGeometricShape || !activeGeometry) return null;
  return buildGeometryOutlineStyle(
    activeGeometry,
    palette.strokeColor,
    palette.fillColor,
  );
};

const resolveOutlineFrameStyle = ({
  displayBounds,
  slotMatchesEngineBounds,
}: {
  displayBounds: RenderedBounds | null;
  slotMatchesEngineBounds: boolean;
}): ViewStyle | null => {
  if (!displayBounds) return null;
  return {
    left: slotMatchesEngineBounds ? 0 : displayBounds.x,
    top: slotMatchesEngineBounds ? 0 : displayBounds.y,
    width: displayBounds.width,
    height: displayBounds.height,
  };
};

const resolveRotationStyle = (activeShape: RenderedShape): ViewStyle | null => {
  if (activeShape.rotationDeg === undefined) return null;
  return { transform: [{ rotate: `${activeShape.rotationDeg}deg` }] };
};

const resolveLockedDragContainerStyle = ({
  isDragging,
  activeDragSnapshot,
}: Pick<ComputeVisualModelInput, "isDragging" | "activeDragSnapshot">): ViewStyle | null => {
  if (!isDragging || !activeDragSnapshot) return null;
  return {
    width: Math.max(1, activeDragSnapshot.geometry.bounds.width),
    height: Math.max(1, activeDragSnapshot.geometry.bounds.height),
  };
};

const resolveWebTouchStyle = (
  selected: boolean,
  canMove: boolean,
): ViewStyle | null => {
  if (Platform.OS !== "web") return null;
  return {
    touchAction: selected && canMove ? "none" : "auto",
  } as unknown as ViewStyle;
};

const resolveSelectHitStyle = ({
  displayBounds,
  slotMatchesEngineBounds,
}: {
  displayBounds: RenderedBounds | null;
  slotMatchesEngineBounds: boolean;
}): ViewStyle => {
  if (!displayBounds) return StyleSheet.absoluteFill as ViewStyle;
  if (slotMatchesEngineBounds) return StyleSheet.absoluteFill as ViewStyle;
  return {
    position: "absolute",
    left: displayBounds.x,
    top: displayBounds.y,
    width: displayBounds.width,
    height: displayBounds.height,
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
    fallbackShape,
    engineBounds,
    resolvedContentBoxWidth,
  } = input;

  const activeGeometry = resolveActiveGeometry(input);
  const displayBounds = activeGeometry?.bounds ?? null;
  const activeShape = activeGeometry?.shape ?? fallbackShape;

  const palette = resolveOutlinePalette(isDragging, selected);
  const isSvgGeometricShape = isSvgShapeKind(activeShape);
  const slotMatchesEngineBounds = hasPositiveEngineBounds(engineBounds);

  return {
    displayBounds,
    activeShape,
    ...palette,
    rotationStyle: resolveRotationStyle(activeShape),
    isSvgGeometricShape,
    rectShapeStyle: resolveRectShapeStyle(
      isSvgGeometricShape,
      activeGeometry,
      palette,
    ),
    outlineFrameStyle: resolveOutlineFrameStyle({
      displayBounds,
      slotMatchesEngineBounds,
    }),
    lockedDragContainerStyle: resolveLockedDragContainerStyle({
      isDragging,
      activeDragSnapshot,
    }),
    contentWrapperOffsetStyle: computeContentWrapperOffset(
      engineBounds,
      slotMatchesEngineBounds,
      resolvedContentBoxWidth,
      isRTL,
    ),
    webTouchStyle: resolveWebTouchStyle(selected, canMove),
    selectHitStyle: resolveSelectHitStyle({
      displayBounds,
      slotMatchesEngineBounds,
    }),
  };
};
