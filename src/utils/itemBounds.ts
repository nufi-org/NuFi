import React, { type ReactNode } from "react";
import { Platform, StyleSheet, type ViewStyle } from "react-native";
import type { GridDimensions, GridSpan } from "@/src/utils/layoutGrid";

export interface RenderedBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type RenderedShapeKind =
  | "rect"
  | "rounded"
  | "circle"
  | "ellipse"
  | "polygon"
  | "path";

export interface RenderedShape {
  kind: RenderedShapeKind;
  borderRadius?: number;
  borderTopLeftRadius?: number;
  borderTopRightRadius?: number;
  borderBottomRightRadius?: number;
  borderBottomLeftRadius?: number;
  points?: { x: number; y: number }[];
  svgPath?: string;
  viewBox?: { x: number; y: number; width: number; height: number };
  rotationDeg?: number;
}

export interface MeasuredElementInfo {
  bounds: RenderedBounds;
  shape: RenderedShape;
  isIntrinsicWidth: boolean;
}

export interface WidgetCornerRadii {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
}

export interface WidgetGeometry {
  bounds: RenderedBounds;
  center: { x: number; y: number };
  shapeKind: RenderedShapeKind;
  radii: WidgetCornerRadii;
  uniformRadius?: number;
  rotationDeg?: number;
  overflow?: "visible" | "hidden" | "clip";
  hasShadow?: boolean;
  shape: RenderedShape;
}

export interface DragBoundsSnapshot {
  geometry: WidgetGeometry;
  bounds: RenderedBounds;
  shape: RenderedShape;
  cellBoxWidth: number;
  cellBoxHeight: number;
  isRTL: boolean;
}

export const isSvgGeometricShape = (shape: RenderedShape): boolean =>
  shape.kind === "ellipse" ||
  shape.kind === "polygon" ||
  shape.kind === "path";

export const cloneRenderedShape = (shape: RenderedShape): RenderedShape => ({
  ...shape,
  ...(shape.points
    ? { points: shape.points.map((point) => ({ ...point })) }
    : null),
  ...(shape.viewBox ? { viewBox: { ...shape.viewBox } } : null),
});

export const deriveWidgetGeometry = (
  bounds: RenderedBounds,
  shape: RenderedShape,
  meta?: {
    overflow?: "visible" | "hidden" | "clip";
    hasShadow?: boolean;
  },
): WidgetGeometry => {
  const safeWidth = Math.max(0, Number.isFinite(bounds.width) ? bounds.width : 0);
  const safeHeight = Math.max(0, Number.isFinite(bounds.height) ? bounds.height : 0);
  const safeBounds: RenderedBounds = {
    x: Number.isFinite(bounds.x) ? bounds.x : 0,
    y: Number.isFinite(bounds.y) ? bounds.y : 0,
    width: safeWidth,
    height: safeHeight,
  };
  const finalized = finalizeRenderedShape(cloneRenderedShape(shape), safeBounds);
  const halfMin = Math.min(safeWidth, safeHeight) / 2;
  const clampR = (val: number | undefined) =>
    val === undefined ? 0 : Math.max(0, Math.min(halfMin, val));

  const isSvg = isSvgGeometricShape(finalized);
  const radii: WidgetCornerRadii = isSvg
    ? { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 }
    : finalized.kind === "circle"
      ? {
          topLeft: halfMin,
          topRight: halfMin,
          bottomRight: halfMin,
          bottomLeft: halfMin,
        }
      : {
          topLeft: clampR(finalized.borderTopLeftRadius ?? finalized.borderRadius),
          topRight: clampR(
            finalized.borderTopRightRadius ?? finalized.borderRadius,
          ),
          bottomRight: clampR(
            finalized.borderBottomRightRadius ?? finalized.borderRadius,
          ),
          bottomLeft: clampR(
            finalized.borderBottomLeftRadius ?? finalized.borderRadius,
          ),
        };

  const isUniform =
    radii.topLeft === radii.topRight &&
    radii.topRight === radii.bottomRight &&
    radii.bottomRight === radii.bottomLeft;
  const uniformRadius =
    !isSvg && isUniform && radii.topLeft > 0 ? radii.topLeft : undefined;

  return {
    bounds: safeBounds,
    center: {
      x: Math.round((safeBounds.x + safeWidth / 2) * 100) / 100,
      y: Math.round((safeBounds.y + safeHeight / 2) * 100) / 100,
    },
    shapeKind: finalized.kind,
    radii,
    ...(uniformRadius !== undefined ? { uniformRadius } : null),
    ...(finalized.rotationDeg !== undefined
      ? { rotationDeg: finalized.rotationDeg }
      : null),
    ...(meta?.overflow !== undefined ? { overflow: meta.overflow } : null),
    ...(meta?.hasShadow !== undefined ? { hasShadow: meta.hasShadow } : null),
    shape: finalized,
  };
};

export const createDragBoundsSnapshot = ({
  bounds,
  shape,
  cellBoxWidth,
  cellBoxHeight,
  isRTL,
  overflow,
  hasShadow,
}: {
  bounds: RenderedBounds | null;
  shape: RenderedShape;
  cellBoxWidth: number;
  cellBoxHeight: number;
  isRTL: boolean;
  overflow?: "visible" | "hidden" | "clip";
  hasShadow?: boolean;
}): DragBoundsSnapshot => {
  const safeCellWidth = Math.max(1, Number.isFinite(cellBoxWidth) ? cellBoxWidth : 1);
  const safeCellHeight = Math.max(1, Number.isFinite(cellBoxHeight) ? cellBoxHeight : 1);
  const resolvedBounds: RenderedBounds =
    bounds && bounds.width > 0 && bounds.height > 0
      ? {
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
        }
      : {
          x: 0,
          y: 0,
          width: safeCellWidth,
          height: safeCellHeight,
        };
  const geometry = deriveWidgetGeometry(resolvedBounds, shape, {
    overflow,
    hasShadow,
  });
  return {
    geometry,
    bounds: geometry.bounds,
    shape: geometry.shape,
    cellBoxWidth: safeCellWidth,
    cellBoxHeight: safeCellHeight,
    isRTL,
  };
};

export const resolveItemLeadingOffsetX = (
  bounds: Pick<RenderedBounds, "x" | "width">,
  cellBoxWidth: number,
  isRTL: boolean,
): number => {
  if (!isRTL) return Math.max(0, bounds.x);
  return Math.max(0, cellBoxWidth - (bounds.x + bounds.width));
};

export const resolveItemEngineSlotStyle = ({
  row,
  col,
  cellWidth,
  rowHeight,
  isRTL,
  bounds,
  cellBoxWidth,
}: {
  row: number;
  col: number;
  cellWidth: number;
  rowHeight: number;
  isRTL: boolean;
  bounds: RenderedBounds;
  cellBoxWidth: number;
}): {
  left?: number;
  right?: number;
  top: number;
  width: number;
  height: number;
} => {
  const leadingOffset = resolveItemLeadingOffsetX(bounds, cellBoxWidth, isRTL);
  const top = Math.max(0, row * rowHeight + bounds.y);
  const width = Math.max(1, bounds.width);
  const height = Math.max(1, bounds.height);
  if (isRTL) {
    return {
      right: Math.max(0, col * cellWidth + leadingOffset),
      top,
      width,
      height,
    };
  }
  return {
    left: Math.max(0, col * cellWidth + leadingOffset),
    top,
    width,
    height,
  };
};

export const resolveDragOverlayRect = (
  row: number,
  col: number,
  cellWidth: number,
  rowHeight: number,
  isRTL: boolean,
  snapshot: DragBoundsSnapshot,
): {
  left?: number;
  right?: number;
  top: number;
  width: number;
  height: number;
} => {
  const { bounds } = snapshot.geometry;
  const { cellBoxWidth } = snapshot;
  const top = row * rowHeight + bounds.y;
  if (isRTL) {
    const trailingInset = cellBoxWidth - (bounds.x + bounds.width);
    return {
      right: col * cellWidth + trailingInset,
      top,
      width: bounds.width,
      height: bounds.height,
    };
  }
  return {
    left: col * cellWidth + bounds.x,
    top,
    width: bounds.width,
    height: bounds.height,
  };
};

export const buildGeometryOutlineStyle = (
  geometry: WidgetGeometry,
  strokeColor: string,
  fillColor: string,
): ViewStyle => {
  const hasAnyRadius =
    geometry.radii.topLeft > 0 ||
    geometry.radii.topRight > 0 ||
    geometry.radii.bottomRight > 0 ||
    geometry.radii.bottomLeft > 0;
  return {
    borderColor: strokeColor,
    backgroundColor: fillColor,
    ...(geometry.uniformRadius !== undefined
      ? { borderRadius: geometry.uniformRadius }
      : hasAnyRadius
        ? {
            borderTopLeftRadius: geometry.radii.topLeft,
            borderTopRightRadius: geometry.radii.topRight,
            borderBottomRightRadius: geometry.radii.bottomRight,
            borderBottomLeftRadius: geometry.radii.bottomLeft,
          }
        : null),
    ...(geometry.rotationDeg !== undefined
      ? { transform: [{ rotate: `${geometry.rotationDeg}deg` }] }
      : null),
  };
};

export const buildShapeOutlineStyle = (
  shape: RenderedShape,
  strokeColor: string,
  fillColor: string,
): ViewStyle => ({
  borderColor: strokeColor,
  backgroundColor: fillColor,
  ...(shape.borderRadius !== undefined
    ? { borderRadius: shape.borderRadius }
    : null),
  ...(shape.borderTopLeftRadius !== undefined
    ? { borderTopLeftRadius: shape.borderTopLeftRadius }
    : null),
  ...(shape.borderTopRightRadius !== undefined
    ? { borderTopRightRadius: shape.borderTopRightRadius }
    : null),
  ...(shape.borderBottomRightRadius !== undefined
    ? { borderBottomRightRadius: shape.borderBottomRightRadius }
    : null),
  ...(shape.borderBottomLeftRadius !== undefined
    ? { borderBottomLeftRadius: shape.borderBottomLeftRadius }
    : null),
  ...(shape.rotationDeg !== undefined
    ? { transform: [{ rotate: `${shape.rotationDeg}deg` }] }
    : null),
});

const TAILWIND_RADIUS_MAP: Record<string, number> = {
  "rounded-none": 0,
  "rounded-sm": 2,
  rounded: 4,
  "rounded-md": 6,
  "rounded-lg": 8,
  "rounded-xl": 12,
  "rounded-2xl": 16,
  "rounded-3xl": 24,
  "rounded-full": 9999,
};

const TAILWIND_RADIUS_SUFFIX_MAP: Record<string, number> = {
  none: 0,
  sm: 2,
  md: 6,
  lg: 8,
  xl: 12,
  "2xl": 16,
  "3xl": 24,
  full: 9999,
};

export const hasMeaningfulBoundsChange = (
  previous: RenderedBounds | null,
  next: RenderedBounds | null,
  epsilon = 0.5,
): boolean => {
  if (previous === next) return false;
  if (!previous || !next) return true;
  return (
    Math.abs(previous.x - next.x) >= epsilon ||
    Math.abs(previous.y - next.y) >= epsilon ||
    Math.abs(previous.width - next.width) >= epsilon ||
    Math.abs(previous.height - next.height) >= epsilon
  );
};

export const computeGridSpanFromBounds = (
  bounds:
    | (Pick<RenderedBounds, "x" | "width" | "height"> & { y?: number })
    | null
    | undefined,
  cellWidth: number,
  rowHeight: number,
  baseSpan: GridSpan,
  grid: GridDimensions,
  isIntrinsicWidth = false,
): GridSpan => {
  if (!bounds || bounds.width <= 0 || bounds.height <= 0) {
    return baseSpan;
  }

  const rowSpan =
    Number.isFinite(rowHeight) && rowHeight > 0
      ? Math.max(
          1,
          Math.min(grid.rows, Math.ceil(bounds.height / rowHeight)),
        )
      : baseSpan.rowSpan;

  let colSpan = baseSpan.colSpan;
  if (Number.isFinite(cellWidth) && cellWidth > 0) {
    const measuredCols = Math.max(
      1,
      Math.min(grid.columns, Math.ceil((bounds.width - 0.5) / cellWidth)),
    );
    if (isIntrinsicWidth || measuredCols !== baseSpan.colSpan) {
      colSpan = measuredCols;
    }
  }

  return { colSpan, rowSpan };
};

const parseArbitraryPx = (token: string): number | undefined => {
  const match = token.match(/^\[(\d+(?:\.\d+)?)(?:px)?\]$/);
  if (!match) return undefined;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const parseRadiusSuffix = (suffix: string): number | undefined => {
  if (!suffix) return 4;
  if (suffix in TAILWIND_RADIUS_SUFFIX_MAP) {
    return TAILWIND_RADIUS_SUFFIX_MAP[suffix];
  }
  return parseArbitraryPx(suffix);
};

const parseClassNameTokens = (className: unknown): string[] =>
  typeof className === "string"
    ? className.trim().split(/\s+/).filter(Boolean)
    : [];

const parseRotationDegFromValue = (raw: unknown): number | undefined => {
  if (typeof raw !== "string") return undefined;
  const match = raw.match(/^(-?\d+(?:\.\d+)?)deg$/);
  if (!match) return undefined;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) && parsed !== 0 ? parsed : undefined;
};

export const parseSvgPoints = (
  rawPoints: unknown,
): { x: number; y: number }[] => {
  if (typeof rawPoints !== "string") return [];
  const numbers = rawPoints
    .trim()
    .split(/[\s,]+/)
    .map((part) => Number.parseFloat(part))
    .filter((num) => Number.isFinite(num));
  const points: { x: number; y: number }[] = [];
  for (let i = 0; i + 1 < numbers.length; i += 2) {
    points.push({ x: numbers[i], y: numbers[i + 1] });
  }
  return points;
};

export const parseSvgViewBox = (
  rawViewBox: unknown,
): { x: number; y: number; width: number; height: number } | undefined => {
  if (typeof rawViewBox !== "string") return undefined;
  const parts = rawViewBox
    .trim()
    .split(/[\s,]+/)
    .map((part) => Number.parseFloat(part));
  if (
    parts.length === 4 &&
    parts.every((part) => Number.isFinite(part)) &&
    parts[2] > 0 &&
    parts[3] > 0
  ) {
    return {
      x: parts[0],
      y: parts[1],
      width: parts[2],
      height: parts[3],
    };
  }
  return undefined;
};

const getComponentDisplayName = (type: unknown): string => {
  if (typeof type === "string") return type;
  if (typeof type === "function" || (typeof type === "object" && type !== null)) {
    const typed = type as { displayName?: string; name?: string };
    return typed.displayName || typed.name || "";
  }
  return "";
};

export const extractShapeFromProps = (
  props: Record<string, unknown> | undefined,
  isRTL = false,
): {
  shape: RenderedShape;
  hasIntrinsicSizing: boolean;
} => {
  if (!props) {
    return { shape: { kind: "rect" }, hasIntrinsicSizing: false };
  }

  const flattened = StyleSheet.flatten(
    props.style as ViewStyle | undefined,
  ) as Record<string, unknown> | undefined;
  const tokens = parseClassNameTokens(props.className);

  const topStart =
    typeof flattened?.borderTopStartRadius === "number"
      ? flattened.borderTopStartRadius
      : undefined;
  const topEnd =
    typeof flattened?.borderTopEndRadius === "number"
      ? flattened.borderTopEndRadius
      : undefined;
  const bottomStart =
    typeof flattened?.borderBottomStartRadius === "number"
      ? flattened.borderBottomStartRadius
      : undefined;
  const bottomEnd =
    typeof flattened?.borderBottomEndRadius === "number"
      ? flattened.borderBottomEndRadius
      : undefined;

  let borderRadius: number | undefined =
    typeof flattened?.borderRadius === "number"
      ? flattened.borderRadius
      : undefined;
  let borderTopLeftRadius: number | undefined =
    typeof flattened?.borderTopLeftRadius === "number"
      ? flattened.borderTopLeftRadius
      : isRTL
        ? topEnd
        : topStart;
  let borderTopRightRadius: number | undefined =
    typeof flattened?.borderTopRightRadius === "number"
      ? flattened.borderTopRightRadius
      : isRTL
        ? topStart
        : topEnd;
  let borderBottomRightRadius: number | undefined =
    typeof flattened?.borderBottomRightRadius === "number"
      ? flattened.borderBottomRightRadius
      : isRTL
        ? bottomStart
        : bottomEnd;
  let borderBottomLeftRadius: number | undefined =
    typeof flattened?.borderBottomLeftRadius === "number"
      ? flattened.borderBottomLeftRadius
      : isRTL
        ? bottomEnd
        : bottomStart;

  let rotationDeg: number | undefined;
  if (Array.isArray(flattened?.transform)) {
    for (const entry of flattened.transform) {
      if (entry && typeof entry === "object") {
        const record = entry as Record<string, unknown>;
        const rot =
          parseRotationDegFromValue(record.rotate) ??
          parseRotationDegFromValue(record.rotateZ);
        if (rot !== undefined) rotationDeg = rot;
      }
    }
  }

  let hasIntrinsicSizing =
    typeof flattened?.width === "number" ||
    flattened?.alignSelf === "flex-start" ||
    flattened?.alignSelf === "center" ||
    flattened?.alignSelf === "flex-end";

  for (const token of tokens) {
    if (token in TAILWIND_RADIUS_MAP) {
      borderRadius = TAILWIND_RADIUS_MAP[token];
      continue;
    }
    if (token.startsWith("rounded-")) {
      const rest = token.slice("rounded-".length);
      if (rest.startsWith("[")) {
        const arbitrary = parseArbitraryPx(rest);
        if (arbitrary !== undefined) borderRadius = arbitrary;
        continue;
      }
      const dashIdx = rest.indexOf("-");
      const dir = dashIdx >= 0 ? rest.slice(0, dashIdx) : rest;
      const suffix = dashIdx >= 0 ? rest.slice(dashIdx + 1) : "";
      const val = parseRadiusSuffix(suffix);
      if (val !== undefined) {
        if (dir === "t") {
          borderTopLeftRadius = val;
          borderTopRightRadius = val;
        } else if (dir === "b") {
          borderBottomLeftRadius = val;
          borderBottomRightRadius = val;
        } else if (dir === "l") {
          borderTopLeftRadius = val;
          borderBottomLeftRadius = val;
        } else if (dir === "r") {
          borderTopRightRadius = val;
          borderBottomRightRadius = val;
        } else if (dir === "s") {
          if (isRTL) {
            borderTopRightRadius = val;
            borderBottomRightRadius = val;
          } else {
            borderTopLeftRadius = val;
            borderBottomLeftRadius = val;
          }
        } else if (dir === "e") {
          if (isRTL) {
            borderTopLeftRadius = val;
            borderBottomLeftRadius = val;
          } else {
            borderTopRightRadius = val;
            borderBottomRightRadius = val;
          }
        } else if (dir === "tl") {
          borderTopLeftRadius = val;
        } else if (dir === "tr") {
          borderTopRightRadius = val;
        } else if (dir === "bl") {
          borderBottomLeftRadius = val;
        } else if (dir === "br") {
          borderBottomRightRadius = val;
        } else if (dir === "ss") {
          if (isRTL) {
            borderTopRightRadius = val;
          } else {
            borderTopLeftRadius = val;
          }
        } else if (dir === "se") {
          if (isRTL) {
            borderTopLeftRadius = val;
          } else {
            borderTopRightRadius = val;
          }
        } else if (dir === "es") {
          if (isRTL) {
            borderBottomRightRadius = val;
          } else {
            borderBottomLeftRadius = val;
          }
        } else if (dir === "ee") {
          if (isRTL) {
            borderBottomLeftRadius = val;
          } else {
            borderBottomRightRadius = val;
          }
        }
      }
      continue;
    }
    if (token === "self-start" || token === "self-center" || token === "self-end") {
      hasIntrinsicSizing = true;
      continue;
    }
    if (
      /^w-(?:\d+|px|\[\d+(?:\.\d+)?(?:px)?\])$/.test(token) &&
      token !== "w-full"
    ) {
      hasIntrinsicSizing = true;
      continue;
    }
    const rotMatch = token.match(/^(-?)rotate-(\d+|\[[^\]]+\])$/);
    if (rotMatch) {
      const sign = rotMatch[1] === "-" ? -1 : 1;
      const rawDeg = rotMatch[2];
      if (rawDeg.startsWith("[")) {
        const parsed = parseArbitraryPx(rawDeg.replace("deg]", "]"));
        if (parsed !== undefined) rotationDeg = sign * parsed;
      } else {
        const parsed = Number.parseFloat(rawDeg);
        if (Number.isFinite(parsed) && parsed !== 0) {
          rotationDeg = sign * parsed;
        }
      }
    }
  }

  const hasAnyCornerRadius =
    (borderRadius ?? 0) > 0 ||
    (borderTopLeftRadius ?? 0) > 0 ||
    (borderTopRightRadius ?? 0) > 0 ||
    (borderBottomRightRadius ?? 0) > 0 ||
    (borderBottomLeftRadius ?? 0) > 0;

  return {
    shape: {
      kind: hasAnyCornerRadius ? "rounded" : "rect",
      ...(borderRadius !== undefined ? { borderRadius } : {}),
      ...(borderTopLeftRadius !== undefined ? { borderTopLeftRadius } : {}),
      ...(borderTopRightRadius !== undefined ? { borderTopRightRadius } : {}),
      ...(borderBottomRightRadius !== undefined
        ? { borderBottomRightRadius }
        : {}),
      ...(borderBottomLeftRadius !== undefined
        ? { borderBottomLeftRadius }
        : {}),
      ...(rotationDeg !== undefined ? { rotationDeg } : {}),
    },
    hasIntrinsicSizing,
  };
};

const extractSvgPrimitiveShape = (
  svgElement: React.ReactElement<Record<string, unknown>>,
): RenderedShape | null => {
  const viewBox =
    parseSvgViewBox(svgElement.props.viewBox) ??
    (typeof svgElement.props.width === "number" &&
    typeof svgElement.props.height === "number" &&
    svgElement.props.width > 0 &&
    svgElement.props.height > 0
      ? {
          x: 0,
          y: 0,
          width: svgElement.props.width,
          height: svgElement.props.height,
        }
      : undefined);

  const svgChildren = React.Children.toArray(
    svgElement.props.children as ReactNode,
  ).filter((child): child is React.ReactElement<Record<string, unknown>> =>
    React.isValidElement(child),
  );

  if (svgChildren.length !== 1) return null;
  const primitive = svgChildren[0];
  const name = getComponentDisplayName(primitive.type).toLowerCase();

  if (name === "circle") {
    return { kind: "circle" };
  }
  if (name === "ellipse") {
    return { kind: "ellipse" };
  }
  if (name === "polygon") {
    const points = parseSvgPoints(primitive.props.points);
    if (points.length >= 3) {
      return { kind: "polygon", points, viewBox };
    }
  }
  if (name === "rect") {
    const rx = Number(primitive.props.rx ?? primitive.props.ry ?? 0);
    if (Number.isFinite(rx) && rx > 0) {
      return { kind: "rounded", borderRadius: rx };
    }
    return { kind: "rect" };
  }
  if (name === "path" && typeof primitive.props.d === "string") {
    return { kind: "path", svgPath: primitive.props.d, viewBox };
  }
  return null;
};

export const extractShapeFromReactNode = (
  node: ReactNode,
  isRTL = false,
): {
  shape: RenderedShape;
  hasIntrinsicSizing: boolean;
} => {
  const children = React.Children.toArray(node);
  if (children.length !== 1) {
    return { shape: { kind: "rect" }, hasIntrinsicSizing: false };
  }

  let current: ReactNode = children[0];
  if (React.isValidElement(current) && current.type === React.Fragment) {
    return extractShapeFromReactNode(
      (current.props as { children?: ReactNode }).children,
      isRTL,
    );
  }

  if (!React.isValidElement<Record<string, unknown>>(current)) {
    return { shape: { kind: "rect" }, hasIntrinsicSizing: false };
  }

  const name = getComponentDisplayName(current.type).toLowerCase();
  if (name.includes("svg")) {
    const svgShape = extractSvgPrimitiveShape(current);
    const { shape: propShape, hasIntrinsicSizing } = extractShapeFromProps(
      current.props,
      isRTL,
    );
    if (svgShape) {
      return {
        shape: {
          ...svgShape,
          ...(propShape.rotationDeg !== undefined
            ? { rotationDeg: propShape.rotationDeg }
            : {}),
        },
        hasIntrinsicSizing:
          hasIntrinsicSizing ||
          typeof current.props.width === "number",
      };
    }
  }

  const own = extractShapeFromProps(current.props, isRTL);
  if (own.shape.kind !== "rect" || own.shape.rotationDeg !== undefined) {
    return own;
  }

  const nested = React.Children.toArray(
    current.props.children as ReactNode,
  );
  if (nested.length === 1 && React.isValidElement(nested[0])) {
    const nestedName = getComponentDisplayName(nested[0].type).toLowerCase();
    if (nestedName.includes("svg")) {
      const svgShape = extractSvgPrimitiveShape(
        nested[0] as React.ReactElement<Record<string, unknown>>,
      );
      if (svgShape) {
        return {
          shape: svgShape,
          hasIntrinsicSizing: own.hasIntrinsicSizing,
        };
      }
    }
  }

  return own;
};

export const finalizeRenderedShape = (
  shape: RenderedShape,
  bounds: Pick<RenderedBounds, "width" | "height"> | null | undefined,
): RenderedShape => {
  if (!bounds || bounds.width <= 0 || bounds.height <= 0) {
    return shape;
  }

  if (
    shape.kind === "ellipse" ||
    shape.kind === "polygon" ||
    shape.kind === "path"
  ) {
    return shape;
  }

  const minAxis = Math.min(bounds.width, bounds.height);
  const halfMin = minAxis / 2;
  const isSquare = Math.abs(bounds.width - bounds.height) <= 2;

  if (shape.kind === "circle") {
    return {
      ...shape,
      kind: isSquare ? "circle" : "ellipse",
      borderRadius: halfMin,
    };
  }

  const clampRadius = (value: number | undefined) =>
    value === undefined ? undefined : Math.max(0, Math.min(halfMin, value));

  const rAll = clampRadius(shape.borderRadius);
  const rTL = clampRadius(shape.borderTopLeftRadius ?? rAll);
  const rTR = clampRadius(shape.borderTopRightRadius ?? rAll);
  const rBR = clampRadius(shape.borderBottomRightRadius ?? rAll);
  const rBL = clampRadius(shape.borderBottomLeftRadius ?? rAll);

  const effectiveCorners = [rTL ?? 0, rTR ?? 0, rBR ?? 0, rBL ?? 0];
  const maxCorner = Math.max(...effectiveCorners);
  if (maxCorner <= 0) {
    return {
      kind: "rect",
      ...(shape.rotationDeg !== undefined
        ? { rotationDeg: shape.rotationDeg }
        : {}),
    };
  }

  const isFullCircle =
    isSquare && effectiveCorners.every((corner) => corner >= halfMin - 1);
  if (isFullCircle) {
    return {
      kind: "circle",
      borderRadius: halfMin,
      ...(shape.rotationDeg !== undefined
        ? { rotationDeg: shape.rotationDeg }
        : {}),
    };
  }

  const uniform =
    effectiveCorners[0] === effectiveCorners[1] &&
    effectiveCorners[1] === effectiveCorners[2] &&
    effectiveCorners[2] === effectiveCorners[3];

  if (uniform) {
    return {
      kind: "rounded",
      borderRadius: effectiveCorners[0],
      ...(shape.rotationDeg !== undefined
        ? { rotationDeg: shape.rotationDeg }
        : {}),
    };
  }

  return {
    kind: "rounded",
    ...(rTL !== undefined ? { borderTopLeftRadius: rTL } : {}),
    ...(rTR !== undefined ? { borderTopRightRadius: rTR } : {}),
    ...(rBR !== undefined ? { borderBottomRightRadius: rBR } : {}),
    ...(rBL !== undefined ? { borderBottomLeftRadius: rBL } : {}),
    ...(shape.rotationDeg !== undefined
      ? { rotationDeg: shape.rotationDeg }
      : {}),
  };
};

export const scalePolygonPoints = (
  points: { x: number; y: number }[],
  width: number,
  height: number,
  viewBox?: { x: number; y: number; width: number; height: number },
  inset = 1,
): string => {
  if (points.length === 0 || width <= 0 || height <= 0) return "";
  const minX =
    viewBox?.x ?? Math.min(...points.map((point) => point.x));
  const minY =
    viewBox?.y ?? Math.min(...points.map((point) => point.y));
  const vbWidth =
    viewBox?.width ??
    Math.max(1, Math.max(...points.map((point) => point.x)) - minX);
  const vbHeight =
    viewBox?.height ??
    Math.max(1, Math.max(...points.map((point) => point.y)) - minY);

  const innerW = Math.max(1, width - inset * 2);
  const innerH = Math.max(1, height - inset * 2);

  return points
    .map((point) => {
      const px = inset + ((point.x - minX) / vbWidth) * innerW;
      const py = inset + ((point.y - minY) / vbHeight) * innerH;
      return `${px.toFixed(2)},${py.toFixed(2)}`;
    })
    .join(" ");
};

const parseCssPixelValue = (raw: string | null | undefined): number => {
  if (!raw) return 0;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : 0;
};

const isTransparentCssColor = (color: string | null | undefined): boolean => {
  if (!color) return true;
  const normalized = color.trim().toLowerCase();
  return (
    normalized === "transparent" ||
    normalized === "rgba(0, 0, 0, 0)" ||
    normalized === "rgba(0,0,0,0)"
  );
};

const parseCssClipPathPolygon = (
  clipPath: string | null | undefined,
  width: number,
  height: number,
): { x: number; y: number }[] | null => {
  if (!clipPath || !clipPath.startsWith("polygon(")) return null;
  const inner = clipPath.slice("polygon(".length, -1);
  const vertices = inner.split(",").map((pair) => pair.trim().split(/\s+/));
  const points: { x: number; y: number }[] = [];
  for (const parts of vertices) {
    if (parts.length < 2) continue;
    const toPx = (token: string, axis: number) => {
      if (token.endsWith("%")) {
        return (Number.parseFloat(token) / 100) * axis;
      }
      return Number.parseFloat(token);
    };
    const x = toPx(parts[0], width);
    const y = toPx(parts[1], height);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      points.push({ x, y });
    }
  }
  return points.length >= 3 ? points : null;
};

const parseCssMatrixRotationDeg = (
  transform: string | null | undefined,
): number | undefined => {
  if (!transform || transform === "none") return undefined;
  const match = transform.match(/^matrix\(([^)]+)\)$/);
  if (!match) return undefined;
  const parts = match[1].split(",").map((val) => Number.parseFloat(val.trim()));
  if (parts.length < 4 || parts.some((val) => !Number.isFinite(val))) {
    return undefined;
  }
  const angle = Math.round((Math.atan2(parts[1], parts[0]) * 180) / Math.PI);
  return angle !== 0 ? angle : undefined;
};

const hasVisualWebDecoration = (el: Element): boolean => {
  const tag = el.tagName.toLowerCase();
  if (tag === "svg" || tag === "img" || tag === "canvas") return true;
  const cs = window.getComputedStyle(el);
  const hasBg = !isTransparentCssColor(cs.backgroundColor);
  const hasBorder =
    parseCssPixelValue(cs.borderTopWidth) > 0 ||
    parseCssPixelValue(cs.borderRightWidth) > 0 ||
    parseCssPixelValue(cs.borderBottomWidth) > 0 ||
    parseCssPixelValue(cs.borderLeftWidth) > 0;
  const hasRadius =
    parseCssPixelValue(cs.borderTopLeftRadius) > 0 ||
    parseCssPixelValue(cs.borderTopRightRadius) > 0 ||
    parseCssPixelValue(cs.borderBottomRightRadius) > 0 ||
    parseCssPixelValue(cs.borderBottomLeftRadius) > 0;
  const hasClip = cs.clipPath && cs.clipPath !== "none";
  const hasShadow = cs.boxShadow && cs.boxShadow !== "none";
  return Boolean(hasBg || hasBorder || hasRadius || hasClip || hasShadow);
};

const isOverflowScroll = (value: string | null | undefined): boolean =>
  value === "auto" || value === "scroll";

const isOverflowClipped = (value: string | null | undefined): boolean =>
  value === "hidden" || value === "clip";

const isWebClipOrScrollBoundary = (el: Element, child: Element): boolean => {
  const cs = window.getComputedStyle(el);
  if (isOverflowScroll(cs.overflowX) || isOverflowScroll(cs.overflowY)) {
    return true;
  }
  const clipX = isOverflowClipped(cs.overflowX);
  const clipY = isOverflowClipped(cs.overflowY);
  if (!clipX && !clipY) return false;
  const elRect = el.getBoundingClientRect();
  const childRect = child.getBoundingClientRect();
  if (
    clipX &&
    (childRect.left < elRect.left - 1 || childRect.right > elRect.right + 1)
  ) {
    return true;
  }
  if (
    clipY &&
    (childRect.top < elRect.top - 1 || childRect.bottom > elRect.bottom + 1)
  ) {
    return true;
  }
  return false;
};

export const measureWebElementBounds = (
  containerEl: unknown,
): MeasuredElementInfo | null => {
  if (
    Platform.OS !== "web" ||
    typeof window === "undefined" ||
    !containerEl ||
    typeof (containerEl as HTMLElement).getBoundingClientRect !== "function"
  ) {
    return null;
  }

  const root = containerEl as HTMLElement;
  const rootRect = root.getBoundingClientRect();
  if (rootRect.width <= 0 || rootRect.height <= 0) return null;

  const visibleChildren = Array.from(root.children).filter((child) => {
    const rect = child.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  });
  if (visibleChildren.length === 0) return null;

  let targetEl: Element = root;
  let targetRect = rootRect;

  if (visibleChildren.length === 1) {
    let cursor = visibleChildren[0];
    for (let depth = 0; depth < 3; depth += 1) {
      if (hasVisualWebDecoration(cursor)) break;
      const innerChildren = Array.from(cursor.children).filter((child) => {
        const rect = child.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });
      if (innerChildren.length !== 1) break;
      if (isWebClipOrScrollBoundary(cursor, innerChildren[0])) break;
      cursor = innerChildren[0];
    }
    targetEl = cursor;
    targetRect = cursor.getBoundingClientRect();
  } else {
    let minLeft = Number.POSITIVE_INFINITY;
    let minTop = Number.POSITIVE_INFINITY;
    let maxRight = Number.NEGATIVE_INFINITY;
    let maxBottom = Number.NEGATIVE_INFINITY;
    for (const child of visibleChildren) {
      const rect = child.getBoundingClientRect();
      minLeft = Math.min(minLeft, rect.left);
      minTop = Math.min(minTop, rect.top);
      maxRight = Math.max(maxRight, rect.right);
      maxBottom = Math.max(maxBottom, rect.bottom);
    }
    targetRect = {
      left: minLeft,
      top: minTop,
      right: maxRight,
      bottom: maxBottom,
      width: Math.max(0, maxRight - minLeft),
      height: Math.max(0, maxBottom - minTop),
      x: minLeft,
      y: minTop,
      toJSON: () => ({}),
    } as DOMRect;
  }

  const bounds: RenderedBounds = {
    x: Math.round((targetRect.left - rootRect.left) * 100) / 100,
    y: Math.round((targetRect.top - rootRect.top) * 100) / 100,
    width: Math.round(targetRect.width * 100) / 100,
    height: Math.round(targetRect.height * 100) / 100,
  };

  if (bounds.width <= 0 || bounds.height <= 0) return null;

  const cs = window.getComputedStyle(targetEl);
  const marginH =
    parseCssPixelValue(cs.marginLeft) + parseCssPixelValue(cs.marginRight);
  const isIntrinsicWidth =
    targetRect.width + marginH < rootRect.width - 2;

  const rotationDeg = parseCssMatrixRotationDeg(cs.transform);

  if (targetEl.tagName.toLowerCase() === "svg") {
    const svgShapes = Array.from(targetEl.children).filter((child) =>
      ["circle", "ellipse", "polygon", "rect", "path"].includes(
        child.tagName.toLowerCase(),
      ),
    );
    if (svgShapes.length === 1) {
      const prim = svgShapes[0];
      const primTag = prim.tagName.toLowerCase();
      const primRect = prim.getBoundingClientRect();
      const shapeBounds: RenderedBounds =
        primRect.width > 0 && primRect.height > 0
          ? {
              x: Math.round((primRect.left - rootRect.left) * 100) / 100,
              y: Math.round((primRect.top - rootRect.top) * 100) / 100,
              width: Math.round(primRect.width * 100) / 100,
              height: Math.round(primRect.height * 100) / 100,
            }
          : bounds;
      const viewBox = parseSvgViewBox(targetEl.getAttribute("viewBox"));
      if (primTag === "circle") {
        return {
          bounds: shapeBounds,
          shape: finalizeRenderedShape(
            { kind: "circle", rotationDeg },
            shapeBounds,
          ),
          isIntrinsicWidth:
            shapeBounds.width + marginH < rootRect.width - 2,
        };
      }
      if (primTag === "ellipse") {
        return {
          bounds: shapeBounds,
          shape: { kind: "ellipse", rotationDeg },
          isIntrinsicWidth:
            shapeBounds.width + marginH < rootRect.width - 2,
        };
      }
      if (primTag === "polygon") {
        const points = parseSvgPoints(prim.getAttribute("points"));
        if (points.length >= 3) {
          return {
            bounds,
            shape: { kind: "polygon", points, viewBox, rotationDeg },
            isIntrinsicWidth,
          };
        }
      }
      if (primTag === "path") {
        const d = prim.getAttribute("d");
        if (d) {
          return {
            bounds,
            shape: { kind: "path", svgPath: d, viewBox, rotationDeg },
            isIntrinsicWidth,
          };
        }
      }
    }
  }

  if (cs.clipPath && cs.clipPath !== "none") {
    if (cs.clipPath.startsWith("circle(")) {
      return {
        bounds,
        shape: finalizeRenderedShape(
          { kind: "circle", rotationDeg },
          bounds,
        ),
        isIntrinsicWidth,
      };
    }
    if (cs.clipPath.startsWith("ellipse(")) {
      return {
        bounds,
        shape: { kind: "ellipse", rotationDeg },
        isIntrinsicWidth,
      };
    }
    const polyPoints = parseCssClipPathPolygon(
      cs.clipPath,
      bounds.width,
      bounds.height,
    );
    if (polyPoints) {
      return {
        bounds,
        shape: {
          kind: "polygon",
          points: polyPoints,
          viewBox: { x: 0, y: 0, width: bounds.width, height: bounds.height },
          rotationDeg,
        },
        isIntrinsicWidth,
      };
    }
  }

  const rTL = parseCssPixelValue(cs.borderTopLeftRadius);
  const rTR = parseCssPixelValue(cs.borderTopRightRadius);
  const rBR = parseCssPixelValue(cs.borderBottomRightRadius);
  const rBL = parseCssPixelValue(cs.borderBottomLeftRadius);

  const rawShape: RenderedShape = {
    kind: rTL > 0 || rTR > 0 || rBR > 0 || rBL > 0 ? "rounded" : "rect",
    ...(rTL > 0 ? { borderTopLeftRadius: rTL } : {}),
    ...(rTR > 0 ? { borderTopRightRadius: rTR } : {}),
    ...(rBR > 0 ? { borderBottomRightRadius: rBR } : {}),
    ...(rBL > 0 ? { borderBottomLeftRadius: rBL } : {}),
    ...(rotationDeg !== undefined ? { rotationDeg } : {}),
  };

  return {
    bounds,
    shape: finalizeRenderedShape(rawShape, bounds),
    isIntrinsicWidth,
  };
};
