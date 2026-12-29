import React, { type ReactNode } from "react";
import { StyleSheet, type ViewStyle } from "react-native";
import {
  getComponentDisplayName,
  isSvgGeometricShape,
  parseArbitraryPx,
  parseClassNameTokens,
  parseRadiusSuffix,
  parseRotationDegFromValue,
  parseSvgPoints,
  parseSvgViewBox,
  type RenderedBounds,
  type RenderedShape,
  TAILWIND_RADIUS_MAP,
} from "./parsersAndGuards";

type CornerRadiusKey =
  | "borderTopLeftRadius"
  | "borderTopRightRadius"
  | "borderBottomRightRadius"
  | "borderBottomLeftRadius";

interface CornerRadiusState {
  borderRadius?: number;
  borderTopLeftRadius?: number;
  borderTopRightRadius?: number;
  borderBottomRightRadius?: number;
  borderBottomLeftRadius?: number;
}

const DIRECTIONAL_CORNER_MAP: Readonly<
  Record<
    string,
    { ltr: readonly CornerRadiusKey[]; rtl?: readonly CornerRadiusKey[] }
  >
> = {
  t: { ltr: ["borderTopLeftRadius", "borderTopRightRadius"] },
  b: { ltr: ["borderBottomLeftRadius", "borderBottomRightRadius"] },
  l: { ltr: ["borderTopLeftRadius", "borderBottomLeftRadius"] },
  r: { ltr: ["borderTopRightRadius", "borderBottomRightRadius"] },
  s: {
    ltr: ["borderTopLeftRadius", "borderBottomLeftRadius"],
    rtl: ["borderTopRightRadius", "borderBottomRightRadius"],
  },
  e: {
    ltr: ["borderTopRightRadius", "borderBottomRightRadius"],
    rtl: ["borderTopLeftRadius", "borderBottomLeftRadius"],
  },
  tl: { ltr: ["borderTopLeftRadius"] },
  tr: { ltr: ["borderTopRightRadius"] },
  bl: { ltr: ["borderBottomLeftRadius"] },
  br: { ltr: ["borderBottomRightRadius"] },
  ss: { ltr: ["borderTopLeftRadius"], rtl: ["borderTopRightRadius"] },
  se: { ltr: ["borderTopRightRadius"], rtl: ["borderTopLeftRadius"] },
  es: { ltr: ["borderBottomLeftRadius"], rtl: ["borderBottomRightRadius"] },
  ee: { ltr: ["borderBottomRightRadius"], rtl: ["borderBottomLeftRadius"] },
};

const readNumberProp = (
  record: Record<string, unknown> | undefined,
  key: string,
): number | undefined => {
  const value = record?.[key];
  return typeof value === "number" ? value : undefined;
};

export const cloneRenderedShape = (shape: RenderedShape): RenderedShape => ({
  ...shape,
  ...(shape.points
    ? { points: shape.points.map((point) => ({ ...point })) }
    : null),
  ...(shape.viewBox ? { viewBox: { ...shape.viewBox } } : null),
});

const extractStyleRadii = (
  flattened: Record<string, unknown> | undefined,
  isRTL: boolean,
): CornerRadiusState => {
  const topStart = readNumberProp(flattened, "borderTopStartRadius");
  const topEnd = readNumberProp(flattened, "borderTopEndRadius");
  const bottomStart = readNumberProp(flattened, "borderBottomStartRadius");
  const bottomEnd = readNumberProp(flattened, "borderBottomEndRadius");

  return {
    borderRadius: readNumberProp(flattened, "borderRadius"),
    borderTopLeftRadius:
      readNumberProp(flattened, "borderTopLeftRadius") ??
      (isRTL ? topEnd : topStart),
    borderTopRightRadius:
      readNumberProp(flattened, "borderTopRightRadius") ??
      (isRTL ? topStart : topEnd),
    borderBottomRightRadius:
      readNumberProp(flattened, "borderBottomRightRadius") ??
      (isRTL ? bottomStart : bottomEnd),
    borderBottomLeftRadius:
      readNumberProp(flattened, "borderBottomLeftRadius") ??
      (isRTL ? bottomEnd : bottomStart),
  };
};

const extractTransformRotation = (
  flattened: Record<string, unknown> | undefined,
): number | undefined => {
  if (!Array.isArray(flattened?.transform)) return undefined;
  let rotationDeg: number | undefined;
  for (const entry of flattened.transform) {
    if (!entry || typeof entry !== "object") continue;
    const record = entry as Record<string, unknown>;
    const rot =
      parseRotationDegFromValue(record.rotate) ??
      parseRotationDegFromValue(record.rotateZ);
    if (rot !== undefined) rotationDeg = rot;
  }
  return rotationDeg;
};

const parseRotateToken = (token: string): number | undefined => {
  const match = token.match(/^(-?)rotate-(\d+|\[[^\]]+\])$/);
  if (!match) return undefined;
  const sign = match[1] === "-" ? -1 : 1;
  const rawDeg = match[2];
  if (rawDeg.startsWith("[")) {
    const parsed = parseArbitraryPx(rawDeg.replace("deg]", "]"));
    return parsed !== undefined ? sign * parsed : undefined;
  }
  const parsed = Number.parseFloat(rawDeg);
  return Number.isFinite(parsed) && parsed !== 0 ? sign * parsed : undefined;
};

const applyRoundedArbitraryToken = (
  rest: string,
  radii: CornerRadiusState,
): boolean => {
  if (!rest.startsWith("[")) return false;
  const arbitrary = parseArbitraryPx(rest);
  if (arbitrary !== undefined) radii.borderRadius = arbitrary;
  return true;
};

type DirectionalCornerMapping = (typeof DIRECTIONAL_CORNER_MAP)[string];

const parseRoundedDirectionalToken = (
  rest: string,
): { value: number; mapping: DirectionalCornerMapping } | undefined => {
  const dashIdx = rest.indexOf("-");
  const dir = dashIdx >= 0 ? rest.slice(0, dashIdx) : rest;
  const suffix = dashIdx >= 0 ? rest.slice(dashIdx + 1) : "";
  const value = parseRadiusSuffix(suffix);
  if (value === undefined) return undefined;
  const mapping = DIRECTIONAL_CORNER_MAP[dir];
  if (!mapping) return undefined;
  return { value, mapping };
};

const applyRoundedToken = (
  token: string,
  radii: CornerRadiusState,
  isRTL: boolean,
): void => {
  const rest = token.slice("rounded-".length);
  if (applyRoundedArbitraryToken(rest, radii)) return;
  const parsed = parseRoundedDirectionalToken(rest);
  if (!parsed) return;
  const targetCorners =
    isRTL && parsed.mapping.rtl ? parsed.mapping.rtl : parsed.mapping.ltr;
  for (const corner of targetCorners) {
    radii[corner] = parsed.value;
  }
};

const INTRINSIC_SELF_TOKENS = new Set(["self-start", "self-center", "self-end"]);
const INTRINSIC_WIDTH_TOKEN_PATTERN =
  /^w-(?:\d+|px|\[\d+(?:\.\d+)?(?:px)?\])$/;

const isIntrinsicTailwindToken = (token: string): boolean => {
  if (INTRINSIC_SELF_TOKENS.has(token)) return true;
  if (token === "w-full") return false;
  return INTRINSIC_WIDTH_TOKEN_PATTERN.test(token);
};

interface ShapePropsTokenState {
  radii: CornerRadiusState;
  rotationDeg: number | undefined;
  hasIntrinsicSizing: boolean;
}

const applyClassToken = ({
  token,
  state,
  isRTL,
}: {
  token: string;
  state: ShapePropsTokenState;
  isRTL: boolean;
}): void => {
  if (token in TAILWIND_RADIUS_MAP) {
    state.radii.borderRadius = TAILWIND_RADIUS_MAP[token];
    return;
  }
  if (token.startsWith("rounded-")) {
    applyRoundedToken(token, state.radii, isRTL);
    return;
  }
  if (isIntrinsicTailwindToken(token)) {
    state.hasIntrinsicSizing = true;
    return;
  }
  const tokenRotation = parseRotateToken(token);
  if (tokenRotation !== undefined) state.rotationDeg = tokenRotation;
};

const applyClassTokens = ({
  className,
  state,
  isRTL,
}: {
  className: unknown;
  state: ShapePropsTokenState;
  isRTL: boolean;
}): void => {
  for (const token of parseClassNameTokens(className)) {
    applyClassToken({ token, state, isRTL });
  }
};

const resolveStyleHasIntrinsicSizing = (
  flattened: Record<string, unknown> | undefined,
): boolean => {
  if (typeof flattened?.width === "number") return true;
  if (flattened?.alignSelf === "flex-start") return true;
  if (flattened?.alignSelf === "center") return true;
  return flattened?.alignSelf === "flex-end";
};

const RADIUS_STATE_KEYS: readonly (keyof CornerRadiusState)[] = [
  "borderRadius",
  "borderTopLeftRadius",
  "borderTopRightRadius",
  "borderBottomRightRadius",
  "borderBottomLeftRadius",
];

const hasAnyCornerRadius = (radii: CornerRadiusState): boolean =>
  RADIUS_STATE_KEYS.some((key) => (radii[key] ?? 0) > 0);

const attachDefinedRadii = (
  shape: RenderedShape,
  radii: CornerRadiusState,
): RenderedShape => {
  if (radii.borderRadius !== undefined) {
    shape.borderRadius = radii.borderRadius;
  }
  if (radii.borderTopLeftRadius !== undefined) {
    shape.borderTopLeftRadius = radii.borderTopLeftRadius;
  }
  if (radii.borderTopRightRadius !== undefined) {
    shape.borderTopRightRadius = radii.borderTopRightRadius;
  }
  if (radii.borderBottomRightRadius !== undefined) {
    shape.borderBottomRightRadius = radii.borderBottomRightRadius;
  }
  if (radii.borderBottomLeftRadius !== undefined) {
    shape.borderBottomLeftRadius = radii.borderBottomLeftRadius;
  }
  return shape;
};

const buildShapeFromRadii = ({
  radii,
  rotationDeg,
}: {
  radii: CornerRadiusState;
  rotationDeg: number | undefined;
}): RenderedShape => {
  const shape: RenderedShape = {
    kind: hasAnyCornerRadius(radii) ? "rounded" : "rect",
  };
  attachDefinedRadii(shape, radii);
  if (rotationDeg !== undefined) shape.rotationDeg = rotationDeg;
  return shape;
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
  const state: ShapePropsTokenState = {
    radii: extractStyleRadii(flattened, isRTL),
    rotationDeg: extractTransformRotation(flattened),
    hasIntrinsicSizing: resolveStyleHasIntrinsicSizing(flattened),
  };
  applyClassTokens({ className: props.className, state, isRTL });
  return {
    shape: buildShapeFromRadii({
      radii: state.radii,
      rotationDeg: state.rotationDeg,
    }),
    hasIntrinsicSizing: state.hasIntrinsicSizing,
  };
};

type SvgPrimitiveExtractor = (
  props: Record<string, unknown>,
  viewBox: RenderedShape["viewBox"],
) => RenderedShape | null;

const SVG_PRIMITIVE_EXTRACTORS: Readonly<Record<string, SvgPrimitiveExtractor>> = {
  circle: () => ({ kind: "circle" }),
  ellipse: () => ({ kind: "ellipse" }),
  polygon: (props, viewBox) => {
    const points = parseSvgPoints(props.points);
    return points.length >= 3 ? { kind: "polygon", points, viewBox } : null;
  },
  rect: (props) => {
    const rx = Number(props.rx ?? props.ry ?? 0);
    return Number.isFinite(rx) && rx > 0
      ? { kind: "rounded", borderRadius: rx }
      : { kind: "rect" };
  },
  path: (props, viewBox) =>
    typeof props.d === "string"
      ? { kind: "path", svgPath: props.d, viewBox }
      : null,
};

const resolveSvgElementViewBox = (
  props: Record<string, unknown>,
): RenderedShape["viewBox"] => {
  const parsed = parseSvgViewBox(props.viewBox);
  if (parsed) return parsed;
  const { width, height } = props;
  if (typeof width !== "number") return undefined;
  if (typeof height !== "number") return undefined;
  if (width <= 0) return undefined;
  if (height <= 0) return undefined;
  return { x: 0, y: 0, width, height };
};

const extractSvgPrimitiveShape = (
  svgElement: React.ReactElement<Record<string, unknown>>,
): RenderedShape | null => {
  const svgChildren = React.Children.toArray(
    svgElement.props.children as ReactNode,
  ).filter((child): child is React.ReactElement<Record<string, unknown>> =>
    React.isValidElement(child),
  );
  if (svgChildren.length !== 1) return null;

  const primitive = svgChildren[0];
  const extractor =
    SVG_PRIMITIVE_EXTRACTORS[getComponentDisplayName(primitive.type).toLowerCase()];
  if (!extractor) return null;
  return extractor(primitive.props, resolveSvgElementViewBox(svgElement.props));
};

interface ShapeExtractionResult {
  shape: RenderedShape;
  hasIntrinsicSizing: boolean;
}

const createEmptyShapeResult = (): ShapeExtractionResult => ({
  shape: { kind: "rect" },
  hasIntrinsicSizing: false,
});

const isSvgComponentType = (type: unknown): boolean =>
  getComponentDisplayName(type).toLowerCase().includes("svg");

const isFragmentElement = (
  value: ReactNode,
): value is React.ReactElement<{ children?: ReactNode }> => {
  if (!React.isValidElement(value)) return false;
  return value.type === React.Fragment;
};

const mergeSvgShapeWithRotation = ({
  svgShape,
  rotationDeg,
}: {
  svgShape: RenderedShape;
  rotationDeg: number | undefined;
}): RenderedShape => {
  if (rotationDeg === undefined) return svgShape;
  return { ...svgShape, rotationDeg };
};

const resolveSvgHasIntrinsicSizing = ({
  hasIntrinsicSizing,
  width,
}: {
  hasIntrinsicSizing: boolean;
  width: unknown;
}): boolean => {
  if (hasIntrinsicSizing) return true;
  return typeof width === "number";
};

const extractSvgShapeFromElement = (
  element: React.ReactElement<Record<string, unknown>>,
  isRTL: boolean,
): ShapeExtractionResult | null => {
  if (!isSvgComponentType(element.type)) return null;
  const svgShape = extractSvgPrimitiveShape(element);
  if (!svgShape) return null;
  const propResult = extractShapeFromProps(element.props, isRTL);
  return {
    shape: mergeSvgShapeWithRotation({
      svgShape,
      rotationDeg: propResult.shape.rotationDeg,
    }),
    hasIntrinsicSizing: resolveSvgHasIntrinsicSizing({
      hasIntrinsicSizing: propResult.hasIntrinsicSizing,
      width: element.props.width,
    }),
  };
};

const hasMeaningfulOwnShape = (shape: RenderedShape): boolean => {
  if (shape.kind !== "rect") return true;
  return shape.rotationDeg !== undefined;
};

const extractNestedSvgShape = ({
  element,
  own,
}: {
  element: React.ReactElement<Record<string, unknown>>;
  own: ShapeExtractionResult;
}): ShapeExtractionResult | null => {
  const nested = React.Children.toArray(
    element.props.children as ReactNode,
  );
  if (nested.length !== 1) return null;
  if (!React.isValidElement(nested[0])) return null;
  const nestedElement = nested[0] as React.ReactElement<Record<string, unknown>>;
  if (!isSvgComponentType(nestedElement.type)) return null;
  const svgShape = extractSvgPrimitiveShape(nestedElement);
  if (!svgShape) return null;
  return { shape: svgShape, hasIntrinsicSizing: own.hasIntrinsicSizing };
};

const extractElementShape = (
  element: React.ReactElement<Record<string, unknown>>,
  isRTL: boolean,
): ShapeExtractionResult => {
  const svgResult = extractSvgShapeFromElement(element, isRTL);
  if (svgResult) return svgResult;
  const own = extractShapeFromProps(element.props, isRTL);
  if (hasMeaningfulOwnShape(own.shape)) return own;
  const nestedSvg = extractNestedSvgShape({ element, own });
  if (nestedSvg) return nestedSvg;
  return own;
};

export const extractShapeFromReactNode = (
  node: ReactNode,
  isRTL = false,
): ShapeExtractionResult => {
  const children = React.Children.toArray(node);
  if (children.length !== 1) return createEmptyShapeResult();

  const current = children[0];
  if (isFragmentElement(current)) {
    return extractShapeFromReactNode(current.props.children, isRTL);
  }
  if (!React.isValidElement<Record<string, unknown>>(current)) {
    return createEmptyShapeResult();
  }
  return extractElementShape(current, isRTL);
};

const hasRenderableBounds = (
  bounds: Pick<RenderedBounds, "width" | "height"> | null | undefined,
): bounds is Pick<RenderedBounds, "width" | "height"> => {
  if (!bounds) return false;
  if (bounds.width <= 0) return false;
  return bounds.height > 0;
};

const clampRadius = ({
  value,
  halfMin,
}: {
  value: number | undefined;
  halfMin: number;
}): number | undefined => {
  if (value === undefined) return undefined;
  return Math.max(0, Math.min(halfMin, value));
};

const resolveEffectiveRadii = ({
  shape,
  halfMin,
}: {
  shape: RenderedShape;
  halfMin: number;
}): {
  rTL: number | undefined;
  rTR: number | undefined;
  rBR: number | undefined;
  rBL: number | undefined;
} => {
  const rAll = clampRadius({ value: shape.borderRadius, halfMin });
  return {
    rTL: clampRadius({ value: shape.borderTopLeftRadius ?? rAll, halfMin }),
    rTR: clampRadius({ value: shape.borderTopRightRadius ?? rAll, halfMin }),
    rBR: clampRadius({ value: shape.borderBottomRightRadius ?? rAll, halfMin }),
    rBL: clampRadius({ value: shape.borderBottomLeftRadius ?? rAll, halfMin }),
  };
};

const appendRotation = ({
  shape,
  rotationDeg,
}: {
  shape: RenderedShape;
  rotationDeg: number | undefined;
}): RenderedShape => {
  if (rotationDeg !== undefined) shape.rotationDeg = rotationDeg;
  return shape;
};

const attachCornerRadii = ({
  shape,
  radii,
}: {
  shape: RenderedShape;
  radii: {
    rTL: number | undefined;
    rTR: number | undefined;
    rBR: number | undefined;
    rBL: number | undefined;
  };
}): RenderedShape => {
  if (radii.rTL !== undefined) shape.borderTopLeftRadius = radii.rTL;
  if (radii.rTR !== undefined) shape.borderTopRightRadius = radii.rTR;
  if (radii.rBR !== undefined) shape.borderBottomRightRadius = radii.rBR;
  if (radii.rBL !== undefined) shape.borderBottomLeftRadius = radii.rBL;
  return shape;
};

const areCornersUniform = (corners: number[]): boolean =>
  corners.every((corner) => corner === corners[0]);

const isFullCircleCorners = ({
  isSquare,
  corners,
  halfMin,
}: {
  isSquare: boolean;
  corners: number[];
  halfMin: number;
}): boolean => {
  if (!isSquare) return false;
  return corners.every((corner) => corner >= halfMin - 1);
};

const finalizeCircleShape = ({
  shape,
  halfMin,
  isSquare,
}: {
  shape: RenderedShape;
  halfMin: number;
  isSquare: boolean;
}): RenderedShape => ({
  ...shape,
  kind: isSquare ? "circle" : "ellipse",
  borderRadius: halfMin,
});

const finalizeRoundedShape = ({
  shape,
  halfMin,
  isSquare,
}: {
  shape: RenderedShape;
  halfMin: number;
  isSquare: boolean;
}): RenderedShape => {
  const radii = resolveEffectiveRadii({ shape, halfMin });
  const corners = [radii.rTL ?? 0, radii.rTR ?? 0, radii.rBR ?? 0, radii.rBL ?? 0];
  if (Math.max(...corners) <= 0) {
    return appendRotation({
      shape: { kind: "rect" },
      rotationDeg: shape.rotationDeg,
    });
  }
  if (isFullCircleCorners({ isSquare, corners, halfMin })) {
    return appendRotation({
      shape: { kind: "circle", borderRadius: halfMin },
      rotationDeg: shape.rotationDeg,
    });
  }
  if (areCornersUniform(corners)) {
    return appendRotation({
      shape: { kind: "rounded", borderRadius: corners[0] },
      rotationDeg: shape.rotationDeg,
    });
  }
  const rounded: RenderedShape = { kind: "rounded" };
  attachCornerRadii({ shape: rounded, radii });
  return appendRotation({ shape: rounded, rotationDeg: shape.rotationDeg });
};

export const finalizeRenderedShape = (
  shape: RenderedShape,
  bounds: Pick<RenderedBounds, "width" | "height"> | null | undefined,
): RenderedShape => {
  if (!hasRenderableBounds(bounds)) return shape;
  if (isSvgGeometricShape(shape)) return shape;

  const halfMin = Math.min(bounds.width, bounds.height) / 2;
  const isSquare = Math.abs(bounds.width - bounds.height) <= 2;
  if (shape.kind === "circle") {
    return finalizeCircleShape({ shape, halfMin, isSquare });
  }
  return finalizeRoundedShape({ shape, halfMin, isSquare });
};
