import React from "react";
import { Platform, View } from "react-native";
import { Circle, Ellipse, Path, Polygon, Rect, Svg } from "react-native-svg";
import {
  buildGeometryOutlineStyle,
  buildShapeOutlineStyle,
  cloneRenderedShape,
  computeGridSpanFromBounds,
  createDragBoundsSnapshot,
  deriveWidgetGeometry,
  extractShapeFromProps,
  extractShapeFromReactNode,
  finalizeRenderedShape,
  hasMeaningfulBoundsChange,
  isSvgGeometricShape,
  measureWebElementBounds,
  parseSvgPoints,
  parseSvgViewBox,
  resolveDragOverlayRect,
  resolveItemEngineSlotStyle,
  resolveItemLeadingOffsetX,
  scalePolygonPoints,
} from "../itemBounds";
import { GRID_RESOLUTIONS } from "../layoutGrid";

const makeDomRect = (
  left: number,
  top: number,
  width: number,
  height: number,
): DOMRect =>
  ({
    left,
    top,
    right: left + width,
    bottom: top + height,
    width,
    height,
    x: left,
    y: top,
    toJSON: () => ({}),
  }) as DOMRect;

interface MockElementSpec {
  tagName: string;
  rect: DOMRect;
  style?: Partial<CSSStyleDeclaration>;
  attrs?: Record<string, string>;
  children?: MockElementSpec[];
}

const buildMockDom = (
  spec: MockElementSpec,
  styleMap: Map<Element, CSSStyleDeclaration>,
): Element => {
  const el = {
    tagName: spec.tagName.toUpperCase(),
    getBoundingClientRect: () => spec.rect,
    getAttribute: (name: string) => spec.attrs?.[name] ?? null,
    children: [] as Element[],
  } as unknown as Element;

  const fullStyle: Partial<CSSStyleDeclaration> = {
    backgroundColor: "rgba(0, 0, 0, 0)",
    borderTopWidth: "0px",
    borderRightWidth: "0px",
    borderBottomWidth: "0px",
    borderLeftWidth: "0px",
    borderTopLeftRadius: "0px",
    borderTopRightRadius: "0px",
    borderBottomRightRadius: "0px",
    borderBottomLeftRadius: "0px",
    marginLeft: "0px",
    marginRight: "0px",
    overflowX: "visible",
    overflowY: "visible",
    clipPath: "none",
    boxShadow: "none",
    transform: "none",
    ...spec.style,
  };
  styleMap.set(el, fullStyle as CSSStyleDeclaration);
  (el as unknown as { children: Element[] }).children = (
    spec.children ?? []
  ).map((child) => buildMockDom(child, styleMap));
  return el;
};

const domSpec = (
  tagName: string,
  rect: DOMRect,
  extra?: Partial<MockElementSpec>,
): MockElementSpec => ({ tagName, rect, ...extra });

const roundedStyle: Partial<CSSStyleDeclaration> = {
  backgroundColor: "rgb(255, 0, 0)",
  borderTopLeftRadius: "40px",
  borderTopRightRadius: "40px",
  borderBottomRightRadius: "40px",
  borderBottomLeftRadius: "40px",
  transform: "matrix(0.7071, 0.7071, -0.7071, 0.7071, 0, 0)",
};

const buildBoxFixtures = (styleMap: Map<Element, CSSStyleDeclaration>) => ({
  roundedBox: buildMockDom(
    domSpec("div", makeDomRect(0, 0, 200, 100), {
      children: [
        domSpec("div", makeDomRect(0, 0, 200, 100), {
          children: [
            domSpec("div", makeDomRect(10, 8, 80, 80), { style: roundedStyle }),
          ],
        }),
      ],
    }),
    styleMap,
  ),
  multiChild: buildMockDom(
    domSpec("div", makeDomRect(0, 0, 200, 100), {
      children: [
        domSpec("div", makeDomRect(10, 5, 40, 20)),
        domSpec("div", makeDomRect(60, 15, 50, 30)),
      ],
    }),
    styleMap,
  ),
  scrollBoundary: buildMockDom(
    domSpec("div", makeDomRect(0, 0, 200, 100), {
      children: [
        domSpec("div", makeDomRect(0, 0, 180, 60), {
          style: { overflowY: "scroll", borderTopLeftRadius: "0px" },
          children: [
            domSpec("div", makeDomRect(0, 0, 180, 200), {
              style: { backgroundColor: "blue" },
            }),
          ],
        }),
      ],
    }),
    styleMap,
  ),
});

const buildWrappedFixture = (
  styleMap: Map<Element, CSSStyleDeclaration>,
  content: MockElementSpec,
) =>
  buildMockDom(
    domSpec("div", makeDomRect(0, 0, 100, 100), { children: [content] }),
    styleMap,
  );

const buildSvgFixture = (
  styleMap: Map<Element, CSSStyleDeclaration>,
  svgRect: DOMRect,
  viewBox: string,
  child: MockElementSpec,
) =>
  buildWrappedFixture(
    styleMap,
    domSpec("svg", svgRect, { attrs: { viewBox }, children: [child] }),
  );

const buildSvgFixtures = (styleMap: Map<Element, CSSStyleDeclaration>) => ({
  svgCircle: buildSvgFixture(
    styleMap,
    makeDomRect(10, 10, 60, 60),
    "0 0 60 60",
    domSpec("circle", makeDomRect(15, 15, 50, 50)),
  ),
  svgPolygon: buildSvgFixture(
    styleMap,
    makeDomRect(0, 0, 80, 80),
    "0 0 80 80",
    domSpec("polygon", makeDomRect(0, 0, 80, 80), {
      attrs: { points: "40,0 80,80 0,80" },
    }),
  ),
  svgPath: buildSvgFixture(
    styleMap,
    makeDomRect(0, 0, 80, 80),
    "0 0 80 80",
    domSpec("path", makeDomRect(0, 0, 80, 80), { attrs: { d: "M0 0 L80 80" } }),
  ),
});

const buildClipFixture = (
  styleMap: Map<Element, CSSStyleDeclaration>,
  rect: DOMRect,
  clipPath: string,
) =>
  buildWrappedFixture(
    styleMap,
    domSpec("div", rect, { style: { clipPath } }),
  );

const buildClipFixtures = (styleMap: Map<Element, CSSStyleDeclaration>) => ({
  clipPoly: buildClipFixture(
    styleMap,
    makeDomRect(0, 0, 100, 50),
    "polygon(50% 0%, 100% 100%, 0% 100%)",
  ),
  clipCircle: buildClipFixture(styleMap, makeDomRect(0, 0, 80, 50), "circle(40%)"),
  clipEllipse: buildClipFixture(
    styleMap,
    makeDomRect(0, 0, 80, 50),
    "ellipse(40% 25%)",
  ),
});

describe("itemBounds characterization", () => {
  it("extracts Tailwind directional radii, arbitrary radii, rotations, sizing, and SVG/Fragment nodes", () => {
    const classCases: readonly [string, boolean][] = [
      ["rounded-none", false],
      ["rounded-sm", false],
      ["rounded", false],
      ["rounded-md", false],
      ["rounded-lg", false],
      ["rounded-xl", false],
      ["rounded-2xl", false],
      ["rounded-3xl", false],
      ["rounded-full", false],
      ["rounded-[14px]", false],
      ["rounded-t-lg rounded-b-sm", false],
      ["rounded-l-md rounded-r-xl", false],
      ["rounded-s-lg rounded-e-sm", false],
      ["rounded-s-lg rounded-e-sm", true],
      ["rounded-tl-sm rounded-tr-md rounded-bl-lg rounded-br-xl", false],
      ["rounded-ss-lg rounded-se-sm rounded-es-md rounded-ee-xl", false],
      ["rounded-ss-lg rounded-se-sm rounded-es-md rounded-ee-xl", true],
      ["w-24 self-center rotate-45", false],
      ["w-full -rotate-[30deg]", false],
    ];

    expect(
      classCases.map(([className, isRTL]) => ({
        className,
        isRTL,
        result: extractShapeFromProps({ className }, isRTL),
      })),
    ).toMatchSnapshot("tailwind_props");

    expect({
      fragment: extractShapeFromReactNode(
        <React.Fragment>
          <View style={{ borderRadius: 10 }} />
        </React.Fragment>,
      ),
      nestedSvg: extractShapeFromReactNode(
        <View style={{ width: 64 }}>
          <Svg width={64} height={64}>
            <Polygon points="0,0 64,0 32,64" />
          </Svg>
        </View>,
      ),
      rotatedSvg: extractShapeFromReactNode(
        <Svg width={40} height={40} style={{ transform: [{ rotateZ: "-15deg" }] }}>
          <Circle cx={20} cy={20} r={18} />
        </Svg>,
      ),
      svgMultiChild: extractShapeFromReactNode(
        <Svg width={40} height={40}>
          <Circle cx={10} cy={10} r={5} />
          <Rect x={20} y={20} width={10} height={10} />
        </Svg>,
      ),
      svgRectSharp: extractShapeFromReactNode(
        <Svg width={40} height={40}>
          <Rect x={0} y={0} width={40} height={40} />
        </Svg>,
      ),
      svgRectRounded: extractShapeFromReactNode(
        <Svg width={40} height={40}>
          <Rect x={0} y={0} width={40} height={40} rx={8} />
        </Svg>,
      ),
      svgEllipse: extractShapeFromReactNode(
        <Svg width={80} height={40}>
          <Ellipse cx={40} cy={20} rx={38} ry={18} />
        </Svg>,
      ),
      svgPath: extractShapeFromReactNode(
        <Svg width={50} height={50} viewBox="0 0 50 50">
          <Path d="M0 0 L50 50" />
        </Svg>,
      ),
      undefinedProps: extractShapeFromProps(undefined),
    }).toMatchSnapshot("react_nodes");
  });

  it("handles SVG parsing, polygon scaling, finalization, cloning, geometry, slots, and outlines", () => {
    const viewBox = parseSvgViewBox("5 10 100 50");
    const points = parseSvgPoints("5,10 105,10 55,60");
    const cloned = cloneRenderedShape({
      kind: "polygon",
      points,
      viewBox,
      rotationDeg: 15,
    });
    points[0].x = 999;

    const geo = deriveWidgetGeometry(
      { x: 10, y: 20, width: 100, height: 60 },
      { kind: "rounded", borderTopLeftRadius: 12, borderBottomRightRadius: 8, rotationDeg: 5 },
      { overflow: "hidden", hasShadow: true },
    );
    const snap = createDragBoundsSnapshot({
      bounds: { x: 10, y: 20, width: 80, height: 40 },
      shape: { kind: "circle", borderRadius: 99 },
      cellBoxWidth: 100,
      cellBoxHeight: 60,
      isRTL: true,
    });

    expect({
      validViewBox: viewBox,
      invalidViewBox: parseSvgViewBox("0 0 -1 10"),
      cloned,
      scaledWithVb: scalePolygonPoints(cloned.points ?? [], 102, 52, viewBox, 1),
      scaledNoVb: scalePolygonPoints(cloned.points ?? [], 102, 52),
      scaledEmpty: scalePolygonPoints([], 100, 100),
      finalizedCircleRect: finalizeRenderedShape({ kind: "circle" }, { width: 120, height: 40 }),
      finalizedZeroRect: finalizeRenderedShape({ kind: "rounded", borderRadius: 0 }, { width: 100, height: 100 }),
      finalizedSvgPass: finalizeRenderedShape({ kind: "path", svgPath: "M0 0" }, { width: 10, height: 10 }),
      finalizedBadBounds: finalizeRenderedShape({ kind: "circle" }, { width: 0, height: 10 }),
      isSvgCircle: isSvgGeometricShape({ kind: "circle" }),
      isSvgPath: isSvgGeometricShape({ kind: "path" }),
      leadingLtr: resolveItemLeadingOffsetX({ x: 10, width: 40 }, 100, false),
      leadingRtl: resolveItemLeadingOffsetX({ x: 10, width: 40 }, 100, true),
      slotLtr: resolveItemEngineSlotStyle({
        row: 1,
        col: 2,
        cellWidth: 50,
        rowHeight: 24,
        isRTL: false,
        bounds: { x: 10, y: 4, width: 40, height: 20 },
        cellBoxWidth: 100,
      }),
      slotRtl: resolveItemEngineSlotStyle({
        row: 1,
        col: 2,
        cellWidth: 50,
        rowHeight: 24,
        isRTL: true,
        bounds: { x: 10, y: 4, width: 40, height: 20 },
        cellBoxWidth: 100,
      }),
      overlayRtl: resolveDragOverlayRect(1, 2, 50, 24, true, snap),
      gridSpan: computeGridSpanFromBounds(
        { x: 0, y: 0, width: 120, height: 50 },
        40,
        24,
        { colSpan: 2, rowSpan: 2 },
        GRID_RESOLUTIONS.standard,
        true,
      ),
      geo,
      geoOutline: buildGeometryOutlineStyle(geo, "#000", "#fff"),
      shapeOutline: buildShapeOutlineStyle(cloned, "#000", "#fff"),
      boundsSame: hasMeaningfulBoundsChange(
        { x: 0, y: 0, width: 10, height: 10 },
        { x: 0.1, y: 0.1, width: 10.2, height: 9.9 },
      ),
      boundsDiff: hasMeaningfulBoundsChange(null, { x: 0, y: 0, width: 10, height: 10 }),
    }).toMatchSnapshot("geometry_and_helpers");
  });

  it("measures web DOM elements across SVG primitives, clip-paths, matrix rotation, scroll/clip boundaries, and multi-child unions", () => {
    const origOs = Platform.OS;
    const origWindow = (globalThis as { window?: unknown }).window;
    const styleMap = new Map<Element, CSSStyleDeclaration>();
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    (globalThis as { window?: unknown }).window = {
      getComputedStyle: (el: Element) => styleMap.get(el),
    };
    try {
      const boxFixtures = buildBoxFixtures(styleMap);
      const svgFixtures = buildSvgFixtures(styleMap);
      const clipFixtures = buildClipFixtures(styleMap);
      expect({
        roundedBox: measureWebElementBounds(boxFixtures.roundedBox),
        multiChild: measureWebElementBounds(boxFixtures.multiChild),
        scrollBoundary: measureWebElementBounds(boxFixtures.scrollBoundary),
        svgCircle: measureWebElementBounds(svgFixtures.svgCircle),
        svgPolygon: measureWebElementBounds(svgFixtures.svgPolygon),
        svgPath: measureWebElementBounds(svgFixtures.svgPath),
        clipPoly: measureWebElementBounds(clipFixtures.clipPoly),
        clipCircle: measureWebElementBounds(clipFixtures.clipCircle),
        clipEllipse: measureWebElementBounds(clipFixtures.clipEllipse),
        emptyEl: measureWebElementBounds(null),
      }).toMatchSnapshot("web_element_bounds");
    } finally {
      Object.defineProperty(Platform, "OS", { value: origOs, configurable: true });
      (globalThis as { window?: unknown }).window = origWindow;
    }
  });
});
