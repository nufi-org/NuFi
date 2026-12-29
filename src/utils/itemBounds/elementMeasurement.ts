import { Platform } from "react-native";
import {
  type DragBoundsSnapshot,
  hasVisualWebDecorationFromStyle,
  isSvgGeometricShape,
  isWebClipOrScrollBoundaryFromSnapshots,
  type MeasuredElementInfo,
  parseCssClipPathPolygon,
  parseCssMatrixRotationDeg,
  parseCssPixelValue,
  parseSvgPoints,
  parseSvgViewBox,
  type RenderedBounds,
  type RenderedShape,
  type WidgetCornerRadii,
  type WidgetGeometry,
} from "./parsersAndGuards";
import { cloneRenderedShape, finalizeRenderedShape } from "./shapeExtraction";

const round2 = (value: number): number => Math.round(value * 100) / 100;

const toSafeDimension = (value: number): number =>
  Math.max(0, Number.isFinite(value) ? value : 0);

const clampCornerRadius = (
  value: number | undefined,
  halfMin: number,
): number => (value === undefined ? 0 : Math.max(0, Math.min(halfMin, value)));

const computeCornerRadii = (
  finalized: RenderedShape,
  halfMin: number,
): WidgetCornerRadii => {
  if (isSvgGeometricShape(finalized)) {
    return { topLeft: 0, topRight: 0, bottomRight: 0, bottomLeft: 0 };
  }
  if (finalized.kind === "circle") {
    return {
      topLeft: halfMin,
      topRight: halfMin,
      bottomRight: halfMin,
      bottomLeft: halfMin,
    };
  }
  return {
    topLeft: clampCornerRadius(
      finalized.borderTopLeftRadius ?? finalized.borderRadius,
      halfMin,
    ),
    topRight: clampCornerRadius(
      finalized.borderTopRightRadius ?? finalized.borderRadius,
      halfMin,
    ),
    bottomRight: clampCornerRadius(
      finalized.borderBottomRightRadius ?? finalized.borderRadius,
      halfMin,
    ),
    bottomLeft: clampCornerRadius(
      finalized.borderBottomLeftRadius ?? finalized.borderRadius,
      halfMin,
    ),
  };
};

const toSafeCoordinate = (value: number): number =>
  Number.isFinite(value) ? value : 0;

const areCornerRadiiUniform = (radii: WidgetCornerRadii): boolean => {
  if (radii.topLeft !== radii.topRight) return false;
  if (radii.topRight !== radii.bottomRight) return false;
  return radii.bottomRight === radii.bottomLeft;
};

const resolveUniformRadius = ({
  finalized,
  radii,
}: {
  finalized: RenderedShape;
  radii: WidgetCornerRadii;
}): number | undefined => {
  if (isSvgGeometricShape(finalized)) return undefined;
  if (!areCornerRadiiUniform(radii)) return undefined;
  if (radii.topLeft <= 0) return undefined;
  return radii.topLeft;
};

const buildGeometryExtras = ({
  finalized,
  uniformRadius,
  meta,
}: {
  finalized: RenderedShape;
  uniformRadius: number | undefined;
  meta?: {
    overflow?: "visible" | "hidden" | "clip";
    hasShadow?: boolean;
  };
}): Partial<WidgetGeometry> => ({
  ...(uniformRadius !== undefined ? { uniformRadius } : null),
  ...(finalized.rotationDeg !== undefined
    ? { rotationDeg: finalized.rotationDeg }
    : null),
  ...(meta?.overflow !== undefined ? { overflow: meta.overflow } : null),
  ...(meta?.hasShadow !== undefined ? { hasShadow: meta.hasShadow } : null),
});

export const deriveWidgetGeometry = (
  bounds: RenderedBounds,
  shape: RenderedShape,
  meta?: {
    overflow?: "visible" | "hidden" | "clip";
    hasShadow?: boolean;
  },
): WidgetGeometry => {
  const safeWidth = toSafeDimension(bounds.width);
  const safeHeight = toSafeDimension(bounds.height);
  const safeBounds: RenderedBounds = {
    x: toSafeCoordinate(bounds.x),
    y: toSafeCoordinate(bounds.y),
    width: safeWidth,
    height: safeHeight,
  };
  const finalized = finalizeRenderedShape(cloneRenderedShape(shape), safeBounds);
  const halfMin = Math.min(safeWidth, safeHeight) / 2;
  const radii = computeCornerRadii(finalized, halfMin);
  const uniformRadius = resolveUniformRadius({ finalized, radii });
  return {
    bounds: safeBounds,
    center: {
      x: round2(safeBounds.x + safeWidth / 2),
      y: round2(safeBounds.y + safeHeight / 2),
    },
    shapeKind: finalized.kind,
    radii,
    ...buildGeometryExtras({ finalized, uniformRadius, meta }),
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
  const safeCellWidth = Math.max(
    1,
    Number.isFinite(cellBoxWidth) ? cellBoxWidth : 1,
  );
  const safeCellHeight = Math.max(
    1,
    Number.isFinite(cellBoxHeight) ? cellBoxHeight : 1,
  );
  const resolvedBounds: RenderedBounds =
    bounds && bounds.width > 0 && bounds.height > 0
      ? {
          x: bounds.x,
          y: bounds.y,
          width: bounds.width,
          height: bounds.height,
        }
      : { x: 0, y: 0, width: safeCellWidth, height: safeCellHeight };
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

interface ElementSnapshot {
  el: Element;
  rect: DOMRect;
  style?: CSSStyleDeclaration;
}

const SVG_SHAPE_TAGS = new Set(["circle", "ellipse", "polygon", "rect", "path"]);

const getVisibleChildSnapshots = (el: Element): ElementSnapshot[] =>
  Array.from(el.children)
    .map((child) => ({ el: child, rect: child.getBoundingClientRect() }))
    .filter(({ rect }) => rect.width > 0 && rect.height > 0);

const getStyle = (snapshot: ElementSnapshot): CSSStyleDeclaration => {
  if (!snapshot.style) {
    snapshot.style = window.getComputedStyle(snapshot.el);
  }
  return snapshot.style;
};

const computeUnionRect = (snapshots: readonly ElementSnapshot[]): DOMRect => {
  let minLeft = Number.POSITIVE_INFINITY;
  let minTop = Number.POSITIVE_INFINITY;
  let maxRight = Number.NEGATIVE_INFINITY;
  let maxBottom = Number.NEGATIVE_INFINITY;
  for (const { rect } of snapshots) {
    minLeft = Math.min(minLeft, rect.left);
    minTop = Math.min(minTop, rect.top);
    maxRight = Math.max(maxRight, rect.right);
    maxBottom = Math.max(maxBottom, rect.bottom);
  }
  return {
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
};

const drillToSingleTarget = (initial: ElementSnapshot): ElementSnapshot => {
  let cursor = initial;
  for (let depth = 0; depth < 3; depth += 1) {
    const style = getStyle(cursor);
    if (hasVisualWebDecorationFromStyle(cursor.el.tagName, style)) break;
    const innerChildren = getVisibleChildSnapshots(cursor.el);
    if (innerChildren.length !== 1) break;
    if (
      isWebClipOrScrollBoundaryFromSnapshots(
        style,
        cursor.rect,
        innerChildren[0].rect,
      )
    ) {
      break;
    }
    cursor = innerChildren[0];
  }
  return cursor;
};

const toRelativeBounds = (rect: DOMRect, rootRect: DOMRect): RenderedBounds => ({
  x: round2(rect.left - rootRect.left),
  y: round2(rect.top - rootRect.top),
  width: round2(rect.width),
  height: round2(rect.height),
});

interface WebSvgMeasurementArgs {
  prim: Element;
  bounds: RenderedBounds;
  shapeBounds: RenderedBounds;
  viewBox: RenderedShape["viewBox"];
  rotationDeg: number | undefined;
  isIntrinsicWidth: boolean;
  rootRect: DOMRect;
  marginH: number;
}

type SvgShapeResolver = (
  args: WebSvgMeasurementArgs,
) => RenderedShape | null;

interface SvgShapeDescriptor {
  resolveShape: SvgShapeResolver;
  boundsSource: "shape" | "element";
  intrinsicFromShape: boolean;
}

const resolveCircleSvgShape = ({
  shapeBounds,
  rotationDeg,
}: WebSvgMeasurementArgs): RenderedShape =>
  finalizeRenderedShape({ kind: "circle", rotationDeg }, shapeBounds);

const resolveEllipseSvgShape = ({
  rotationDeg,
}: WebSvgMeasurementArgs): RenderedShape => ({
  kind: "ellipse",
  rotationDeg,
});

const resolvePolygonSvgShape = ({
  prim,
  viewBox,
  rotationDeg,
}: WebSvgMeasurementArgs): RenderedShape | null => {
  const points = parseSvgPoints(prim.getAttribute("points"));
  if (points.length < 3) return null;
  return { kind: "polygon", points, viewBox, rotationDeg };
};

const resolvePathSvgShape = ({
  prim,
  viewBox,
  rotationDeg,
}: WebSvgMeasurementArgs): RenderedShape | null => {
  const d = prim.getAttribute("d");
  if (!d) return null;
  return { kind: "path", svgPath: d, viewBox, rotationDeg };
};

const SVG_SHAPE_DESCRIPTORS: Readonly<Record<string, SvgShapeDescriptor>> = {
  circle: {
    resolveShape: resolveCircleSvgShape,
    boundsSource: "shape",
    intrinsicFromShape: true,
  },
  ellipse: {
    resolveShape: resolveEllipseSvgShape,
    boundsSource: "shape",
    intrinsicFromShape: true,
  },
  polygon: {
    resolveShape: resolvePolygonSvgShape,
    boundsSource: "element",
    intrinsicFromShape: false,
  },
  path: {
    resolveShape: resolvePathSvgShape,
    boundsSource: "element",
    intrinsicFromShape: false,
  },
};

const buildSvgMeasurement = (
  args: WebSvgMeasurementArgs,
  descriptor: SvgShapeDescriptor,
): MeasuredElementInfo | null => {
  const shape = descriptor.resolveShape(args);
  if (!shape) return null;
  const bounds =
    descriptor.boundsSource === "shape" ? args.shapeBounds : args.bounds;
  const isIntrinsicWidth = descriptor.intrinsicFromShape
    ? args.shapeBounds.width + args.marginH < args.rootRect.width - 2
    : args.isIntrinsicWidth;
  return { bounds, shape, isIntrinsicWidth };
};

interface WebSvgTargetArgs {
  targetEl: Element;
  rootRect: DOMRect;
  bounds: RenderedBounds;
  marginH: number;
  isIntrinsicWidth: boolean;
  rotationDeg: number | undefined;
}

const findSingleSvgShape = (targetEl: Element): Element | null => {
  const svgShapes = Array.from(targetEl.children).filter((child) =>
    SVG_SHAPE_TAGS.has(child.tagName.toLowerCase()),
  );
  if (svgShapes.length !== 1) return null;
  return svgShapes[0];
};

const resolveSvgShapeBounds = ({
  primRect,
  rootRect,
  bounds,
}: {
  primRect: DOMRect;
  rootRect: DOMRect;
  bounds: RenderedBounds;
}): RenderedBounds => {
  if (primRect.width > 0 && primRect.height > 0) {
    return toRelativeBounds(primRect, rootRect);
  }
  return bounds;
};

const extractWebSvgMeasurement = ({
  targetEl,
  rootRect,
  bounds,
  marginH,
  isIntrinsicWidth,
  rotationDeg,
}: WebSvgTargetArgs): MeasuredElementInfo | null => {
  if (targetEl.tagName.toLowerCase() !== "svg") return null;
  const prim = findSingleSvgShape(targetEl);
  if (!prim) return null;
  const descriptor = SVG_SHAPE_DESCRIPTORS[prim.tagName.toLowerCase()];
  if (!descriptor) return null;
  const shapeBounds = resolveSvgShapeBounds({
    primRect: prim.getBoundingClientRect(),
    rootRect,
    bounds,
  });
  return buildSvgMeasurement(
    {
      prim,
      bounds,
      shapeBounds,
      viewBox: parseSvgViewBox(targetEl.getAttribute("viewBox")),
      rotationDeg,
      isIntrinsicWidth,
      rootRect,
      marginH,
    },
    descriptor,
  );
};

const extractWebClipMeasurement = (
  cs: CSSStyleDeclaration,
  bounds: RenderedBounds,
  isIntrinsicWidth: boolean,
  rotationDeg: number | undefined,
): MeasuredElementInfo | null => {
  if (!cs.clipPath || cs.clipPath === "none") return null;
  if (cs.clipPath.startsWith("circle(")) {
    return {
      bounds,
      shape: finalizeRenderedShape({ kind: "circle", rotationDeg }, bounds),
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
  if (!polyPoints) return null;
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
};

const applyRoundedCorners = ({
  shape,
  rTL,
  rTR,
  rBR,
  rBL,
}: {
  shape: RenderedShape;
  rTL: number;
  rTR: number;
  rBR: number;
  rBL: number;
}): RenderedShape => {
  if (rTL > 0) shape.borderTopLeftRadius = rTL;
  if (rTR > 0) shape.borderTopRightRadius = rTR;
  if (rBR > 0) shape.borderBottomRightRadius = rBR;
  if (rBL > 0) shape.borderBottomLeftRadius = rBL;
  return shape;
};

const extractWebRoundedShape = (
  cs: CSSStyleDeclaration,
  bounds: RenderedBounds,
  rotationDeg: number | undefined,
): RenderedShape => {
  const radii = {
    rTL: parseCssPixelValue(cs.borderTopLeftRadius),
    rTR: parseCssPixelValue(cs.borderTopRightRadius),
    rBR: parseCssPixelValue(cs.borderBottomRightRadius),
    rBL: parseCssPixelValue(cs.borderBottomLeftRadius),
  };
  const hasRadius = [radii.rTL, radii.rTR, radii.rBR, radii.rBL].some(
    (radius) => radius > 0,
  );
  const rawShape: RenderedShape = {
    kind: hasRadius ? "rounded" : "rect",
    ...(rotationDeg !== undefined ? { rotationDeg } : {}),
  };
  applyRoundedCorners({ shape: rawShape, ...radii });
  return finalizeRenderedShape(rawShape, bounds);
};

const isWebDomContainer = (containerEl: unknown): containerEl is HTMLElement => {
  if (Platform.OS !== "web") return false;
  if (typeof window === "undefined") return false;
  if (!containerEl) return false;
  return typeof (containerEl as HTMLElement).getBoundingClientRect === "function";
};

export const measureWebElementBounds = (
  containerEl: unknown,
): MeasuredElementInfo | null => {
  if (!isWebDomContainer(containerEl)) {
    return null;
  }

  const root = containerEl;
  const rootRect = root.getBoundingClientRect();
  if (rootRect.width <= 0 || rootRect.height <= 0) return null;

  const visibleChildren = getVisibleChildSnapshots(root);
  if (visibleChildren.length === 0) return null;

  const target: ElementSnapshot =
    visibleChildren.length === 1
      ? drillToSingleTarget(visibleChildren[0])
      : { el: root, rect: computeUnionRect(visibleChildren) };

  const bounds = toRelativeBounds(target.rect, rootRect);
  if (bounds.width <= 0 || bounds.height <= 0) return null;

  const cs = getStyle(target);
  const marginH =
    parseCssPixelValue(cs.marginLeft) + parseCssPixelValue(cs.marginRight);
  const isIntrinsicWidth = target.rect.width + marginH < rootRect.width - 2;
  const rotationDeg = parseCssMatrixRotationDeg(cs.transform);

  return (
    extractWebSvgMeasurement({
      targetEl: target.el,
      rootRect,
      bounds,
      marginH,
      isIntrinsicWidth,
      rotationDeg,
    }) ??
    extractWebClipMeasurement(cs, bounds, isIntrinsicWidth, rotationDeg) ?? {
      bounds,
      shape: extractWebRoundedShape(cs, bounds, rotationDeg),
      isIntrinsicWidth,
    }
  );
};
