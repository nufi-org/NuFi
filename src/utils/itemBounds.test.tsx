import React from "react";
import { Text, View } from "react-native";
import { Circle, Ellipse, Path, Polygon, Rect, Svg } from "react-native-svg";
import {
  buildGeometryOutlineStyle,
  buildShapeOutlineStyle,
  computeGridSpanFromBounds,
  createDragBoundsSnapshot,
  deriveWidgetGeometry,
  extractShapeFromReactNode,
  finalizeRenderedShape,
  hasMeaningfulBoundsChange,
  isSvgGeometricShape,
  parseSvgPoints,
  resolveDragOverlayRect,
  scalePolygonPoints,
} from "./itemBounds";
import { GRID_RESOLUTIONS } from "./layoutGrid";

describe("itemBounds & shape adaptation", () => {
  it("guards against sub-pixel jitter while allowing null/visibility transitions", () => {
    expect(
      hasMeaningfulBoundsChange(
        { x: 0, y: 0, width: 100, height: 50 },
        { x: 0.2, y: 0.1, width: 100.3, height: 49.8 },
        0.5,
      ),
    ).toBe(false);

    expect(
      hasMeaningfulBoundsChange(
        { x: 0, y: 0, width: 100, height: 50 },
        { x: 0, y: 0, width: 101, height: 50 },
        0.5,
      ),
    ).toBe(true);

    expect(
      hasMeaningfulBoundsChange(
        { x: 0, y: 0, width: 100, height: 50 },
        null,
      ),
    ).toBe(true);
  });

  it("derives automatic grid spans from actual rendered dimensions without manual config", () => {
    const grid = GRID_RESOLUTIONS.standard;
    // Compact circular 64x64 item inside a 4x4 slot (cellWidth=50, rowHeight=24)
    expect(
      computeGridSpanFromBounds(
        { x: 0, y: 0, width: 64, height: 64 },
        50,
        24,
        { colSpan: 4, rowSpan: 4 },
        grid,
        true,
      ),
    ).toEqual({ colSpan: 2, rowSpan: 3 });

    // Full-width slim banner (height 38px instead of manual 112px -> 2 rows instead of 5)
    expect(
      computeGridSpanFromBounds(
        { x: 0, y: 0, width: 900, height: 38 },
        50,
        24,
        { colSpan: 18, rowSpan: 5 },
        grid,
        false,
      ),
    ).toEqual({ colSpan: 18, rowSpan: 2 });

    // Oversized content expands span automatically
    expect(
      computeGridSpanFromBounds(
        { x: 0, y: 0, width: 240, height: 120 },
        50,
        24,
        { colSpan: 4, rowSpan: 1 },
        grid,
        false,
      ),
    ).toEqual({ colSpan: 5, rowSpan: 5 });

    // Local offset x must not inflate grid colSpan, and smaller non-intrinsic widths shrink accurately
    expect(
      computeGridSpanFromBounds(
        { x: 14, y: 0, width: 64, height: 64 },
        50,
        24,
        { colSpan: 4, rowSpan: 4 },
        grid,
        false,
      ),
    ).toEqual({ colSpan: 2, rowSpan: 3 });
  });

  it("extracts sharp, rounded, per-corner, circular, and rotated shapes from React nodes", () => {
    const sampleLabel = "hello";
    expect(extractShapeFromReactNode(<Text>{sampleLabel}</Text>).shape).toEqual({
      kind: "rect",
    });

    const rounded = extractShapeFromReactNode(
      <View style={{ borderRadius: 16 }} />,
    );
    expect(rounded.shape).toEqual({ kind: "rounded", borderRadius: 16 });

    const tailwindRounded = extractShapeFromReactNode(
      <View className="w-16 h-16 rounded-full" />,
    );
    expect(tailwindRounded.hasIntrinsicSizing).toBe(true);
    expect(
      finalizeRenderedShape(tailwindRounded.shape, { width: 64, height: 64 }),
    ).toEqual({ kind: "circle", borderRadius: 32 });

    // Pill capsule (non-square rounded-full) clamps radius to half the shorter axis
    expect(
      finalizeRenderedShape(tailwindRounded.shape, { width: 160, height: 40 }),
    ).toEqual({ kind: "rounded", borderRadius: 20 });

    const asymmetric = extractShapeFromReactNode(
      <View className="rounded-tl-2xl rounded-br-md" />,
    );
    expect(
      finalizeRenderedShape(asymmetric.shape, { width: 120, height: 80 }),
    ).toEqual({
      kind: "rounded",
      borderTopLeftRadius: 16,
      borderBottomRightRadius: 6,
    });

    const rotatedDiamond = extractShapeFromReactNode(
      <View style={{ width: 60, height: 60, transform: [{ rotate: "45deg" }] }} />,
    );
    expect(rotatedDiamond.hasIntrinsicSizing).toBe(true);
    expect(rotatedDiamond.shape).toEqual({ kind: "rect", rotationDeg: 45 });
  });

  it("extracts SVG geometric shapes (Circle, Ellipse, Polygon, Rect, Path)", () => {
    expect(
      extractShapeFromReactNode(
        <Svg width={64} height={64} viewBox="0 0 64 64">
          <Circle cx={32} cy={32} r={30} />
        </Svg>,
      ).shape,
    ).toEqual({ kind: "circle" });

    expect(
      extractShapeFromReactNode(
        <Svg width={120} height={60} viewBox="0 0 120 60">
          <Ellipse cx={60} cy={30} rx={58} ry={28} />
        </Svg>,
      ).shape,
    ).toEqual({ kind: "ellipse" });

    const triangle = extractShapeFromReactNode(
      <Svg width={100} height={100} viewBox="0 0 100 100">
        <Polygon points="50,0 100,100 0,100" />
      </Svg>,
    );
    expect(triangle.shape).toEqual({
      kind: "polygon",
      points: [
        { x: 50, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
      viewBox: { x: 0, y: 0, width: 100, height: 100 },
    });

    expect(
      extractShapeFromReactNode(
        <Svg width={80} height={80} viewBox="0 0 80 80">
          <Rect x={0} y={0} width={80} height={80} rx={12} />
        </Svg>,
      ).shape,
    ).toEqual({ kind: "rounded", borderRadius: 12 });

    expect(
      extractShapeFromReactNode(
        <Svg width={80} height={80} viewBox="0 0 80 80">
          <Path d="M 10 10 L 70 40 L 10 70 Z" />
        </Svg>,
      ).shape,
    ).toEqual({
      kind: "path",
      svgPath: "M 10 10 L 70 40 L 10 70 Z",
      viewBox: { x: 0, y: 0, width: 80, height: 80 },
    });

    expect(parseSvgPoints("50,0 100,100 0,100")).toHaveLength(3);
    expect(
      scalePolygonPoints(
        [
          { x: 50, y: 0 },
          { x: 100, y: 100 },
          { x: 0, y: 100 },
        ],
        102,
        102,
        { x: 0, y: 0, width: 100, height: 100 },
        1,
      ),
    ).toBe("51.00,1.00 101.00,101.00 1.00,101.00");
  });

  it("creates immutable drag bounds snapshots and mirrors overlay rects cleanly in LTR and RTL", () => {
    const sourceBounds = { x: 30, y: 4, width: 50, height: 50 };
    const sourcePoints = [
      { x: 0, y: 0 },
      { x: 50, y: 25 },
      { x: 0, y: 50 },
    ];
    const snapshot = createDragBoundsSnapshot({
      bounds: sourceBounds,
      shape: { kind: "circle", borderRadius: 999 },
      cellBoxWidth: 80,
      cellBoxHeight: 64,
      isRTL: true,
    });

    // Mutating the source object after drag start must not alter the snapshot
    sourceBounds.width = 200;
    sourceBounds.x = 0;

    expect(snapshot.bounds).toEqual({ x: 30, y: 4, width: 50, height: 50 });
    expect(snapshot.shape).toEqual({ kind: "circle", borderRadius: 25 });

    // In RTL, a 50px element flush with the leading (right) edge of an 80px cell (x=30) stays flush at right = col * cellWidth
    expect(resolveDragOverlayRect(2, 1, 20, 24, true, snapshot)).toEqual({
      right: 20,
      top: 52,
      width: 50,
      height: 50,
    });

    // In LTR, offset x=30 translates directly to left = col * cellWidth + 30
    expect(resolveDragOverlayRect(2, 1, 20, 24, false, snapshot)).toEqual({
      left: 50,
      top: 52,
      width: 50,
      height: 50,
    });

    // Fallback when unmeasured uses the cell box cleanly
    const fallback = createDragBoundsSnapshot({
      bounds: null,
      shape: { kind: "rect" },
      cellBoxWidth: 120,
      cellBoxHeight: 48,
      isRTL: false,
    });
    expect(fallback.bounds).toEqual({ x: 0, y: 0, width: 120, height: 48 });

    // Polygon point cloning preserves immutability
    const polySnap = createDragBoundsSnapshot({
      bounds: { x: 0, y: 0, width: 50, height: 50 },
      shape: { kind: "polygon", points: sourcePoints },
      cellBoxWidth: 50,
      cellBoxHeight: 50,
      isRTL: false,
    });
    sourcePoints[0].x = 999;
    expect(polySnap.shape.points?.[0].x).toBe(0);
    expect(isSvgGeometricShape(polySnap.shape)).toBe(true);
    expect(isSvgGeometricShape(snapshot.shape)).toBe(false);
    expect(
      buildShapeOutlineStyle(snapshot.shape, "#10b981", "rgba(16,185,129,0.2)"),
    ).toEqual({
      borderColor: "#10b981",
      backgroundColor: "rgba(16,185,129,0.2)",
      borderRadius: 25,
    });
  });

  it("derives canonical WidgetGeometry with exact center, clamped radii for nearly-square/pill boxes, and RTL corner mirroring", () => {
    // Nearly-square circular widget (38.6 x 40.6): radius clamps to halfMin (19.3) so it never exceeds narrow axis
    const nearSquare = deriveWidgetGeometry(
      { x: 4, y: 2, width: 38.6, height: 40.6 },
      { kind: "circle", borderRadius: 9999 },
    );
    expect(nearSquare.shapeKind).toBe("circle");
    expect(nearSquare.center).toEqual({ x: 23.3, y: 22.3 });
    expect(nearSquare.uniformRadius).toBe(19.3);
    expect(nearSquare.radii).toEqual({
      topLeft: 19.3,
      topRight: 19.3,
      bottomRight: 19.3,
      bottomLeft: 19.3,
    });

    // Non-square pill (120 x 40): radius clamps to halfMin (20), shapeKind = "rounded"
    const pill = deriveWidgetGeometry(
      { x: 0, y: 0, width: 120, height: 40 },
      { kind: "rounded", borderRadius: 9999 },
    );
    expect(pill.shapeKind).toBe("rounded");
    expect(pill.center).toEqual({ x: 60, y: 20 });
    expect(pill.uniformRadius).toBe(20);

    // Logical start/end corner radii mirror cleanly in RTL for both RN style props and Tailwind classes
    const ltrStart = extractShapeFromReactNode(
      <View style={{ borderTopStartRadius: 16, borderBottomEndRadius: 8 }} />,
      false,
    );
    expect(ltrStart.shape).toEqual({
      kind: "rounded",
      borderTopLeftRadius: 16,
      borderBottomRightRadius: 8,
    });

    const rtlStart = extractShapeFromReactNode(
      <View style={{ borderTopStartRadius: 16, borderBottomEndRadius: 8 }} />,
      true,
    );
    expect(rtlStart.shape).toEqual({
      kind: "rounded",
      borderTopRightRadius: 16,
      borderBottomLeftRadius: 8,
    });

    const rtlGeo = deriveWidgetGeometry(
      { x: 0, y: 0, width: 100, height: 60 },
      rtlStart.shape,
    );
    expect(
      buildGeometryOutlineStyle(rtlGeo, "#10b981", "rgba(16,185,129,0.2)"),
    ).toEqual({
      borderColor: "#10b981",
      backgroundColor: "rgba(16,185,129,0.2)",
      borderTopLeftRadius: 0,
      borderTopRightRadius: 16,
      borderBottomRightRadius: 0,
      borderBottomLeftRadius: 8,
    });

    const rtlTailwind = extractShapeFromReactNode(
      <View className="rounded-ss-2xl rounded-ee-md" />,
      true,
    );
    expect(rtlTailwind.shape).toEqual({
      kind: "rounded",
      borderTopRightRadius: 16,
      borderBottomLeftRadius: 6,
    });
  });
});
