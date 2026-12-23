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
    x: Number.isFinite(bounds.x) ? bounds.x : 0,
    y: Number.isFinite(bounds.y) ? bounds.y : 0,
    width: safeWidth,
    height: safeHeight,
  };
  const finalized = finalizeRenderedShape(cloneRenderedShape(shape), safeBounds);
  const halfMin = Math.min(safeWidth, safeHeight) / 2;
  const radii = computeCornerRadii(finalized, halfMin);
  const isUniform =
    radii.topLeft === radii.topRight &&
    radii.topRight === radii.bottomRight &&
    radii.bottomRight === radii.bottomLeft;
  const uniformRadius =
    !isSvgGeometricShape(finalized) && isUniform && radii.topLeft > 0
      ? radii.topLeft
      : undefined;

  return {
    bounds: safeBounds,
    center: {
      x: round2(safeBounds.x + safeWidth / 2),
      y: round2(safeBounds.y + safeHeight / 2),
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

const extractWebSvgMeasurement = (
  targetEl: Element,
  rootRect: DOMRect,
  bounds: RenderedBounds,
  marginH: number,
  isIntrinsicWidth: boolean,
  rotationDeg: number | undefined,
): MeasuredElementInfo | null => {
  if (targetEl.tagName.toLowerCase() !== "svg") return null;
  const svgShapes = Array.from(targetEl.children).filter((child) =>
    SVG_SHAPE_TAGS.has(child.tagName.toLowerCase()),
  );
  if (svgShapes.length !== 1) return null;

  const prim = svgShapes[0];
  const primTag = prim.tagName.toLowerCase();
  const primRect = prim.getBoundingClientRect();
  const shapeBounds =
    primRect.width > 0 && primRect.height > 0
      ? toRelativeBounds(primRect, rootRect)
      : bounds;
  const viewBox = parseSvgViewBox(targetEl.getAttribute("viewBox"));

  if (primTag === "circle") {
    return {
      bounds: shapeBounds,
      shape: finalizeRenderedShape({ kind: "circle", rotationDeg }, shapeBounds),
      isIntrinsicWidth: shapeBounds.width + marginH < rootRect.width - 2,
    };
  }
  if (primTag === "ellipse") {
    return {
      bounds: shapeBounds,
      shape: { kind: "ellipse", rotationDeg },
      isIntrinsicWidth: shapeBounds.width + marginH < rootRect.width - 2,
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
  return null;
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

const extractWebRoundedShape = (
  cs: CSSStyleDeclaration,
  bounds: RenderedBounds,
  rotationDeg: number | undefined,
): RenderedShape => {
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
  return finalizeRenderedShape(rawShape, bounds);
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
    extractWebSvgMeasurement(
      target.el,
      rootRect,
      bounds,
      marginH,
      isIntrinsicWidth,
      rotationDeg,
    ) ??
    extractWebClipMeasurement(cs, bounds, isIntrinsicWidth, rotationDeg) ?? {
      bounds,
      shape: extractWebRoundedShape(cs, bounds, rotationDeg),
      isIntrinsicWidth,
    }
  );
};
