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

const applyRoundedToken = (
  token: string,
  radii: CornerRadiusState,
  isRTL: boolean,
): void => {
  const rest = token.slice("rounded-".length);
  if (rest.startsWith("[")) {
    const arbitrary = parseArbitraryPx(rest);
    if (arbitrary !== undefined) radii.borderRadius = arbitrary;
    return;
  }
  const dashIdx = rest.indexOf("-");
  const dir = dashIdx >= 0 ? rest.slice(0, dashIdx) : rest;
  const suffix = dashIdx >= 0 ? rest.slice(dashIdx + 1) : "";
  const val = parseRadiusSuffix(suffix);
  const mapping = DIRECTIONAL_CORNER_MAP[dir];
  if (val === undefined || !mapping) return;
  const targetCorners = isRTL && mapping.rtl ? mapping.rtl : mapping.ltr;
  for (const corner of targetCorners) {
    radii[corner] = val;
  }
};

const isIntrinsicTailwindToken = (token: string): boolean => {
  if (
    token === "self-start" ||
    token === "self-center" ||
    token === "self-end"
  ) {
    return true;
  }
  return (
    /^w-(?:\d+|px|\[\d+(?:\.\d+)?(?:px)?\])$/.test(token) &&
    token !== "w-full"
  );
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
  const radii = extractStyleRadii(flattened, isRTL);
  let rotationDeg = extractTransformRotation(flattened);
  let hasIntrinsicSizing =
    typeof flattened?.width === "number" ||
    flattened?.alignSelf === "flex-start" ||
    flattened?.alignSelf === "center" ||
    flattened?.alignSelf === "flex-end";

  for (const token of parseClassNameTokens(props.className)) {
    if (token in TAILWIND_RADIUS_MAP) {
      radii.borderRadius = TAILWIND_RADIUS_MAP[token];
      continue;
    }
    if (token.startsWith("rounded-")) {
      applyRoundedToken(token, radii, isRTL);
      continue;
    }
    if (isIntrinsicTailwindToken(token)) {
      hasIntrinsicSizing = true;
      continue;
    }
    const tokenRotation = parseRotateToken(token);
    if (tokenRotation !== undefined) rotationDeg = tokenRotation;
  }

  const hasAnyCornerRadius =
    (radii.borderRadius ?? 0) > 0 ||
    (radii.borderTopLeftRadius ?? 0) > 0 ||
    (radii.borderTopRightRadius ?? 0) > 0 ||
    (radii.borderBottomRightRadius ?? 0) > 0 ||
    (radii.borderBottomLeftRadius ?? 0) > 0;

  return {
    shape: {
      kind: hasAnyCornerRadius ? "rounded" : "rect",
      ...(radii.borderRadius !== undefined
        ? { borderRadius: radii.borderRadius }
        : {}),
      ...(radii.borderTopLeftRadius !== undefined
        ? { borderTopLeftRadius: radii.borderTopLeftRadius }
        : {}),
      ...(radii.borderTopRightRadius !== undefined
        ? { borderTopRightRadius: radii.borderTopRightRadius }
        : {}),
      ...(radii.borderBottomRightRadius !== undefined
        ? { borderBottomRightRadius: radii.borderBottomRightRadius }
        : {}),
      ...(radii.borderBottomLeftRadius !== undefined
        ? { borderBottomLeftRadius: radii.borderBottomLeftRadius }
        : {}),
      ...(rotationDeg !== undefined ? { rotationDeg } : {}),
    },
    hasIntrinsicSizing,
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
  if (
    typeof width === "number" &&
    typeof height === "number" &&
    width > 0 &&
    height > 0
  ) {
    return { x: 0, y: 0, width, height };
  }
  return undefined;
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

  const current = children[0];
  if (React.isValidElement(current) && current.type === React.Fragment) {
    return extractShapeFromReactNode(
      (current.props as { children?: ReactNode }).children,
      isRTL,
    );
  }
  if (!React.isValidElement<Record<string, unknown>>(current)) {
    return { shape: { kind: "rect" }, hasIntrinsicSizing: false };
  }

  if (getComponentDisplayName(current.type).toLowerCase().includes("svg")) {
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
          hasIntrinsicSizing || typeof current.props.width === "number",
      };
    }
  }

  const own = extractShapeFromProps(current.props, isRTL);
  if (own.shape.kind !== "rect" || own.shape.rotationDeg !== undefined) {
    return own;
  }

  const nested = React.Children.toArray(current.props.children as ReactNode);
  if (nested.length === 1 && React.isValidElement(nested[0])) {
    const nestedName = getComponentDisplayName(nested[0].type).toLowerCase();
    if (nestedName.includes("svg")) {
      const svgShape = extractSvgPrimitiveShape(
        nested[0] as React.ReactElement<Record<string, unknown>>,
      );
      if (svgShape) {
        return { shape: svgShape, hasIntrinsicSizing: own.hasIntrinsicSizing };
      }
    }
  }

  return own;
};

export const finalizeRenderedShape = (
  shape: RenderedShape,
  bounds: Pick<RenderedBounds, "width" | "height"> | null | undefined,
): RenderedShape => {
  if (!bounds || bounds.width <= 0 || bounds.height <= 0) return shape;
  if (isSvgGeometricShape(shape)) return shape;

  const halfMin = Math.min(bounds.width, bounds.height) / 2;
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
  const rotationSpread =
    shape.rotationDeg !== undefined ? { rotationDeg: shape.rotationDeg } : {};

  const effectiveCorners = [rTL ?? 0, rTR ?? 0, rBR ?? 0, rBL ?? 0];
  if (Math.max(...effectiveCorners) <= 0) {
    return { kind: "rect", ...rotationSpread };
  }

  if (isSquare && effectiveCorners.every((corner) => corner >= halfMin - 1)) {
    return { kind: "circle", borderRadius: halfMin, ...rotationSpread };
  }

  if (
    effectiveCorners[0] === effectiveCorners[1] &&
    effectiveCorners[1] === effectiveCorners[2] &&
    effectiveCorners[2] === effectiveCorners[3]
  ) {
    return { kind: "rounded", borderRadius: effectiveCorners[0], ...rotationSpread };
  }

  return {
    kind: "rounded",
    ...(rTL !== undefined ? { borderTopLeftRadius: rTL } : {}),
    ...(rTR !== undefined ? { borderTopRightRadius: rTR } : {}),
    ...(rBR !== undefined ? { borderBottomRightRadius: rBR } : {}),
    ...(rBL !== undefined ? { borderBottomLeftRadius: rBL } : {}),
    ...rotationSpread,
  };
};
