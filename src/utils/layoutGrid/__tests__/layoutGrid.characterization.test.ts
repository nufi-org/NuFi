import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem } from "@/src/store/customizationStore";
import {
  GRID_COLUMNS,
  GRID_RESOLUTIONS,
  GRID_ROWS,
  areGridItemsAdjacent,
  findFirstAvailableGridSlot,
  getEffectiveItemGridSpan,
  getGridColumnDeltaFromDrag,
  getGridColumnOffset,
  getGridControlEdge,
  getGridDimensions,
  getGridRowDeltaFromDrag,
  getGridScale,
  getLayoutItemGridSpan,
  getMaxGridColForPixelWidth,
  getStabilizedGridDeltaFromDrag,
  getWidgetGridSpan,
  gridItemsOverlap,
  hasGridCollision,
  isGridPositionValid,
  isGridSpanValid,
  normalizeGridLayout,
  pixelRectsOverlap,
  resolveGridDropWithPixelPush,
  resolveGridDropWithPush,
  resolveMeasuredGridPositions,
  resolveMeasuredPixelPositions,
  resolveNearestGridSlot,
  sanitizeLayout,
  snapToGridPosition,
} from "../../layoutGrid";

const makeLayoutItem = (
  instanceId: string,
  overrides: Partial<LayoutItem> = {},
): LayoutItem => ({
  instanceId,
  widgetId: overrides.widgetId ?? instanceId,
  capabilityPrefix: overrides.capabilityPrefix ?? instanceId,
  source: "addon",
  size: "compact",
  visible: true,
  order: 0,
  row: 0,
  col: 0,
  colSpan: 4,
  rowSpan: 2,
  ...overrides,
});

const makeWidget = (
  widgetId: string,
  sizing?: CustomizableWidget["sizing"],
): CustomizableWidget =>
  ({
    id: widgetId,
    sizing,
  }) as CustomizableWidget;

describe("layoutGrid characterization", () => {
  it("preserves dimensions, scales, offsets, control edges, and non-finite drag guards", () => {
    expect(getGridDimensions("standard")).toEqual({
      columns: GRID_COLUMNS,
      rows: GRID_ROWS,
    });
    expect(getGridDimensions("highPrecision")).toEqual({
      columns: GRID_COLUMNS * 2,
      rows: GRID_ROWS * 2,
    });
    expect(getGridScale(GRID_RESOLUTIONS.standard)).toBe(1);
    expect(getGridScale(GRID_RESOLUTIONS.highPrecision)).toBe(2);

    expect(getGridColumnOffset(Number.NaN, 40)).toBe(0);
    expect(getGridColumnOffset(2, 0)).toBe(0);
    expect(getGridColumnOffset(2, -10)).toBe(0);
    expect(getGridColumnOffset(3, 50, true)).toBe(-150);

    expect(getGridControlEdge(false, "leading")).toBe("left");
    expect(getGridControlEdge(true, "leading")).toBe("right");
    expect(getGridControlEdge(false, "trailing")).toBe("right");
    expect(getGridControlEdge(true, "trailing")).toBe("left");

    expect(getGridColumnDeltaFromDrag(Number.POSITIVE_INFINITY, 40)).toBe(0);
    expect(getGridColumnDeltaFromDrag(2000, 50)).toBe(40);
    expect(getGridColumnDeltaFromDrag(2000, 50, true)).toBe(-40);
    expect(getGridRowDeltaFromDrag(Number.NaN, 24)).toBe(0);
    expect(getGridRowDeltaFromDrag(-2400, 24)).toBe(-100);
  });

  it("stabilizes fast and reversed drags with hysteresis and safe fallbacks", () => {
    expect(getStabilizedGridDeltaFromDrag(Number.NaN, 40, 2)).toBe(0);
    expect(getStabilizedGridDeltaFromDrag(40, 0, 2)).toBe(0);
    expect(getStabilizedGridDeltaFromDrag(10, 40, Number.NaN)).toBe(0);
    expect(getStabilizedGridDeltaFromDrag(25, 40, 0, false, 0.15)).toBe(0);
    expect(getStabilizedGridDeltaFromDrag(27, 40, 0, false, 0.15)).toBe(1);
    expect(getStabilizedGridDeltaFromDrag(200, 40, 1, false, 0.15)).toBe(5);
    expect(getStabilizedGridDeltaFromDrag(200, 40, 0, true, 0.15)).toBe(-5);
    expect(getStabilizedGridDeltaFromDrag(22, 40, 0, false, 0)).toBe(1);
  });

  it("clamps widget, layout-item, and measured spans consistently across resolutions", () => {
    const widget = makeWidget("w1", {
      defaultSize: "compact",
      supportedSizes: ["compact", "half", "full"],
      resizable: true,
      columns: { compact: 25 },
      minHeight: 72,
    });
    expect(getWidgetGridSpan("compact", widget.sizing)).toEqual({
      colSpan: 18,
      rowSpan: 3,
    });
    expect(
      getWidgetGridSpan("compact", widget.sizing, GRID_RESOLUTIONS.highPrecision),
    ).toEqual({
      colSpan: 36,
      rowSpan: 6,
    });

    expect(
      getLayoutItemGridSpan(
        { size: "half", colSpan: 99, rowSpan: 100 },
        undefined,
        GRID_RESOLUTIONS.standard,
      ),
    ).toEqual({ colSpan: 10, rowSpan: 32 });

    expect(
      getEffectiveItemGridSpan(
        { size: "compact", colSpan: 4, rowSpan: 2 },
        undefined,
        GRID_RESOLUTIONS.standard,
        { colSpan: 99, rowSpan: 50 },
      ),
    ).toEqual({ colSpan: 18, rowSpan: 32 });

    expect(
      getEffectiveItemGridSpan(
        { size: "compact", colSpan: 4, rowSpan: 2 },
        undefined,
        GRID_RESOLUTIONS.standard,
        { colSpan: 0, rowSpan: 2 },
      ),
    ).toEqual({ colSpan: 4, rowSpan: 2 });

    expect(isGridSpanValid({ colSpan: 18, rowSpan: 32 })).toBe(true);
    expect(isGridSpanValid({ colSpan: 19, rowSpan: 1 })).toBe(false);
    expect(isGridSpanValid({ colSpan: 1, rowSpan: 33 })).toBe(false);
    expect(isGridSpanValid({ colSpan: 1.5, rowSpan: 1 })).toBe(false);
  });

  it("handles edge collisions, wall bounds, visibility filtering, and pixel tolerances", () => {
    const rightWall = { row: 0, col: 14, colSpan: 4, rowSpan: 2 };
    expect(isGridPositionValid(rightWall, { colSpan: 4, rowSpan: 2 })).toBe(true);
    expect(
      isGridPositionValid({ row: 0, col: 15 }, { colSpan: 4, rowSpan: 2 }),
    ).toBe(false);
    expect(
      hasGridCollision(rightWall, [
        { ...rightWall, instanceId: "hidden", visible: false },
        { ...rightWall, instanceId: "self", visible: true },
      ], "self"),
    ).toBe(false);
    expect(
      hasGridCollision(rightWall, [
        { row: 0, col: 17, colSpan: 1, rowSpan: 1, instanceId: "edge", visible: true },
      ]),
    ).toBe(true);

    expect(areGridItemsAdjacent(rightWall, { row: 0, col: 10, colSpan: 4, rowSpan: 2 })).toBe(true);
    expect(areGridItemsAdjacent(rightWall, { row: 2, col: 18, colSpan: 2, rowSpan: 2 })).toBe(false);
    expect(gridItemsOverlap(rightWall, { row: 2, col: 14, colSpan: 4, rowSpan: 2 })).toBe(false);

    expect(getMaxGridColForPixelWidth(0, 50)).toBe(17);
    expect(getMaxGridColForPixelWidth(50, Number.NaN)).toBe(17);
    expect(getMaxGridColForPixelWidth(1200, 50)).toBe(0);

    expect(
      pixelRectsOverlap(
        { x: 0, y: 0, width: 100, height: 50 },
        { x: 99.6, y: 0, width: 50, height: 50 },
      ),
    ).toBe(false);
    expect(
      pixelRectsOverlap(
        { x: 0, y: 0, width: 100, height: 50 },
        { x: 99.2, y: 0, width: 50, height: 50 },
      ),
    ).toBe(true);
  });

  it("resolves nearest slots with tie-breaking and expands search past dense rows", () => {
    const wall = [
      { row: 0, col: 0, colSpan: 18, rowSpan: 32 },
    ];
    expect(
      resolveNearestGridSlot(10, 5, { colSpan: 4, rowSpan: 2 }, wall),
    ).toEqual({ row: 32, col: 5 });

    const symmetric = [
      { row: 2, col: 4, colSpan: 4, rowSpan: 2 },
    ];
    expect(
      resolveNearestGridSlot(2, 4, { colSpan: 4, rowSpan: 2 }, symmetric),
    ).toEqual({ row: 0, col: 4 });

    expect(
      snapToGridPosition(50, 50, { colSpan: 4, rowSpan: 2 }),
    ).toEqual({ row: 50, col: 14 });
    expect(() =>
      snapToGridPosition(0, 0, { colSpan: 19, rowSpan: 1 }),
    ).toThrow(RangeError);
    expect(
      findFirstAvailableGridSlot(
        { colSpan: 4, rowSpan: 2 },
        [
          { row: 0, col: 0, colSpan: 16, rowSpan: 2 },
        ],
      ),
    ).toEqual({ row: 2, col: 0 });
  });

  it("preserves sanitizeLayout and normalizeGridLayout parity including hidden items", () => {
    const items = [
      makeLayoutItem("a", { order: 0, row: 0, col: 0, colSpan: 6, rowSpan: 2 }),
      makeLayoutItem("hidden", {
        order: 1,
        row: 0,
        col: 0,
        colSpan: 6,
        rowSpan: 2,
        visible: false,
      }),
      makeLayoutItem("overlap", {
        order: 2,
        row: 0,
        col: 2,
        colSpan: 6,
        rowSpan: 2,
      }),
      makeLayoutItem("invalid", {
        order: 3,
        row: -3,
        col: 99,
        colSpan: 0,
        rowSpan: Number.NaN,
      }),
    ];
    const widgets = new Map<string, CustomizableWidget>();

    const sanitized = sanitizeLayout(items, widgets);
    expect(sanitized.map((entry) => ({
      id: entry.instanceId,
      order: entry.order,
      row: entry.row,
      col: entry.col,
      colSpan: entry.colSpan,
      rowSpan: entry.rowSpan,
    }))).toEqual([
      { id: "a", order: 0, row: 0, col: 0, colSpan: 6, rowSpan: 2 },
      { id: "hidden", order: 1, row: 0, col: 0, colSpan: 6, rowSpan: 2 },
      { id: "overlap", order: 2, row: 2, col: 2, colSpan: 6, rowSpan: 2 },
      { id: "invalid", order: 3, row: 0, col: 14, colSpan: 4, rowSpan: 1 },
    ]);

    const normalized = normalizeGridLayout(items, widgets);
    expect(normalized.map((entry) => ({
      id: entry.instanceId,
      order: entry.order,
      row: entry.row,
      col: entry.col,
      colSpan: entry.colSpan,
      rowSpan: entry.rowSpan,
    }))).toEqual([
      { id: "a", order: 0, row: 0, col: 0, colSpan: 6, rowSpan: 2 },
      { id: "hidden", order: 1, row: 0, col: 0, colSpan: 6, rowSpan: 2 },
      { id: "overlap", order: 2, row: 0, col: 6, colSpan: 6, rowSpan: 2 },
      { id: "invalid", order: 3, row: 0, col: 14, colSpan: 4, rowSpan: 1 },
    ]);
  });

  it("preserves grid/pixel push drop parity, non-mutation, and measured position fallbacks", () => {
    const gridOccupants = [
      { instanceId: "self", row: 0, col: 0, colSpan: 4, rowSpan: 2 },
      { instanceId: "b", row: 0, col: 4, colSpan: 4, rowSpan: 2 },
      { instanceId: "a", row: 0, col: 0, colSpan: 4, rowSpan: 2 },
    ];
    const snapshot = JSON.parse(JSON.stringify(gridOccupants));
    const gridDrop = resolveGridDropWithPush(
      0,
      0,
      { colSpan: 6, rowSpan: 2 },
      gridOccupants,
      "self",
    );
    expect(gridDrop).toEqual({
      position: { row: 0, col: 0 },
      pushedItems: [
        { instanceId: "a", row: 2, col: 0 },
        { instanceId: "b", row: 2, col: 4 },
      ],
    });
    expect(gridOccupants).toEqual(snapshot);

    const pixelDrop = resolveGridDropWithPixelPush(
      -5,
      99,
      { width: 120, height: 60, offsetX: 5, offsetY: 4 },
      0,
      Number.NaN,
      [
        {
          instanceId: "self",
          row: 0,
          col: 0,
          colSpan: 4,
          rowSpan: 2,
          x: 0,
          y: 0,
          width: 120,
          height: 60,
        },
        {
          instanceId: "other",
          row: 0,
          col: 0,
          colSpan: 4,
          rowSpan: 2,
          x: 0,
          y: 6,
          width: 120,
          height: 50,
        },
      ],
      "self",
    );
    expect(pixelDrop.position).toEqual({ row: 0, col: 0 });
    expect(pixelDrop.hasCollision).toBe(true);
    expect(pixelDrop.rect).toEqual({ x: 0, y: 4, width: 120, height: 60 });
    expect(pixelDrop.pushedItems[0]?.instanceId).toBe("other");
    expect(pixelDrop.pushedItems[0]?.row).toBeGreaterThan(0);

    const items = [
      makeLayoutItem("first", { order: 0, row: 0, col: 0, colSpan: 4, rowSpan: 2 }),
      makeLayoutItem("second", { order: 1, row: 0, col: 0, colSpan: 4, rowSpan: 2 }),
    ];
    expect(
      resolveMeasuredPixelPositions(items, { first: { width: 100, height: 50 } }, 50, 24),
    ).toEqual({
      first: { row: 0, col: 0 },
      second: { row: 3, col: 0 },
    });
    expect(
      resolveMeasuredGridPositions(items, { first: { colSpan: 4, rowSpan: 3 } }),
    ).toEqual({
      first: { row: 0, col: 0 },
      second: { row: 3, col: 0 },
    });
  });
});
