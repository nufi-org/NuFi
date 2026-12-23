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

export interface GridSpanInput {
  bounds:
    | (Pick<RenderedBounds, "x" | "width" | "height"> & { y?: number })
    | null
    | undefined;
  cellWidth: number;
  rowHeight: number;
  baseSpan: GridSpan;
  grid: GridDimensions;
  isIntrinsicWidth?: boolean;
}

export interface DragOverlayRectInput {
  row: number;
  col: number;
  cellWidth: number;
  rowHeight: number;
  isRTL: boolean;
  snapshot: DragBoundsSnapshot;
}

export interface PolygonScaleInput {
  points: { x: number; y: number }[];
  width: number;
  height: number;
  viewBox?: { x: number; y: number; width: number; height: number };
  inset?: number;
}

export const TAILWIND_RADIUS_MAP: Readonly<Record<string, number>> = {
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

export const TAILWIND_RADIUS_SUFFIX_MAP: Readonly<Record<string, number>> = {
  none: 0,
  sm: 2,
  md: 6,
  lg: 8,
  xl: 12,
  "2xl": 16,
  "3xl": 24,
  full: 9999,
};

export const isSvgGeometricShape = (shape: RenderedShape): boolean =>
  shape.kind === "ellipse" ||
  shape.kind === "polygon" ||
  shape.kind === "path";

export const parseArbitraryPx = (token: string): number | undefined => {
  const match = token.match(/^\[(\d+(?:\.\d+)?)(?:px)?\]$/);
  if (!match) return undefined;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) ? parsed : undefined;
};

export const parseRadiusSuffix = (suffix: string): number | undefined => {
  if (!suffix) return 4;
  if (suffix in TAILWIND_RADIUS_SUFFIX_MAP) {
    return TAILWIND_RADIUS_SUFFIX_MAP[suffix];
  }
  return parseArbitraryPx(suffix);
};

export const parseClassNameTokens = (className: unknown): string[] =>
  typeof className === "string"
    ? className.trim().split(/\s+/).filter(Boolean)
    : [];

export const parseRotationDegFromValue = (raw: unknown): number | undefined => {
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
  const isValid =
    parts.length === 4 &&
    parts.every((part) => Number.isFinite(part)) &&
    parts[2] > 0 &&
    parts[3] > 0;
  if (!isValid) return undefined;
  return {
    x: parts[0],
    y: parts[1],
    width: parts[2],
    height: parts[3],
  };
};

export const getComponentDisplayName = (type: unknown): string => {
  if (typeof type === "string") return type;
  if (typeof type !== "function" && (typeof type !== "object" || type === null)) {
    return "";
  }
  const typed = type as { displayName?: string; name?: string };
  return typed.displayName || typed.name || "";
};

export const parseCssPixelValue = (raw: string | null | undefined): number => {
  if (!raw) return 0;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const isTransparentCssColor = (
  color: string | null | undefined,
): boolean => {
  if (!color) return true;
  const normalized = color.trim().toLowerCase();
  return (
    normalized === "transparent" ||
    normalized === "rgba(0, 0, 0, 0)" ||
    normalized === "rgba(0,0,0,0)"
  );
};

export const parseCssClipPathPolygon = (
  clipPath: string | null | undefined,
  width: number,
  height: number,
): { x: number; y: number }[] | null => {
  if (!clipPath || !clipPath.startsWith("polygon(")) return null;
  const inner = clipPath.slice("polygon(".length, -1);
  const vertices = inner.split(",").map((pair) => pair.trim().split(/\s+/));
  const toPx = (token: string, axis: number) =>
    token.endsWith("%")
      ? (Number.parseFloat(token) / 100) * axis
      : Number.parseFloat(token);

  const points: { x: number; y: number }[] = [];
  for (const parts of vertices) {
    if (parts.length < 2) continue;
    const x = toPx(parts[0], width);
    const y = toPx(parts[1], height);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      points.push({ x, y });
    }
  }
  return points.length >= 3 ? points : null;
};

export const parseCssMatrixRotationDeg = (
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

export const isOverflowScroll = (value: string | null | undefined): boolean =>
  value === "auto" || value === "scroll";

export const isOverflowClipped = (value: string | null | undefined): boolean =>
  value === "hidden" || value === "clip";

const hasPositiveSide = (values: readonly (string | null | undefined)[]): boolean =>
  values.some((value) => parseCssPixelValue(value) > 0);

export const hasVisualWebDecorationFromStyle = (
  tagName: string,
  cs: CSSStyleDeclaration,
): boolean => {
  const tag = tagName.toLowerCase();
  if (tag === "svg" || tag === "img" || tag === "canvas") return true;
  if (!isTransparentCssColor(cs.backgroundColor)) return true;
  if (
    hasPositiveSide([
      cs.borderTopWidth,
      cs.borderRightWidth,
      cs.borderBottomWidth,
      cs.borderLeftWidth,
    ])
  ) {
    return true;
  }
  if (
    hasPositiveSide([
      cs.borderTopLeftRadius,
      cs.borderTopRightRadius,
      cs.borderBottomRightRadius,
      cs.borderBottomLeftRadius,
    ])
  ) {
    return true;
  }
  return Boolean(
    (cs.clipPath && cs.clipPath !== "none") ||
      (cs.boxShadow && cs.boxShadow !== "none"),
  );
};

export const isWebClipOrScrollBoundaryFromSnapshots = (
  cs: CSSStyleDeclaration,
  elRect: DOMRect,
  childRect: DOMRect,
): boolean => {
  if (isOverflowScroll(cs.overflowX) || isOverflowScroll(cs.overflowY)) {
    return true;
  }
  const clipX = isOverflowClipped(cs.overflowX);
  const clipY = isOverflowClipped(cs.overflowY);
  if (!clipX && !clipY) return false;
  const clippedHorizontally =
    clipX &&
    (childRect.left < elRect.left - 1 || childRect.right > elRect.right + 1);
  const clippedVertically =
    clipY &&
    (childRect.top < elRect.top - 1 || childRect.bottom > elRect.bottom + 1);
  return clippedHorizontally || clippedVertically;
};
