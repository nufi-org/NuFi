import {
  GRID_COLUMNS,
  findFirstAvailableGridSlot,
  getGridColumnDeltaFromDrag,
  getGridControlEdge,
  getGridColumnOffset,
  getWidgetGridSpan,
  isGridPositionValid,
  gridItemsOverlap,
  snapToGridPosition,
} from "./layoutGrid";

describe("layout grid", () => {
  it("maps columns and drag deltas from the leading edge in LTR and RTL", () => {
    expect(getGridColumnOffset(2, 40)).toBe(80);
    expect(getGridColumnOffset(2, 40, true)).toBe(-80);
    expect(getGridControlEdge(false, "leading")).toBe("left");
    expect(getGridControlEdge(false, "trailing")).toBe("right");
    expect(getGridControlEdge(true, "leading")).toBe("right");
    expect(getGridControlEdge(true, "trailing")).toBe("left");
    expect(getGridColumnDeltaFromDrag(85, 40)).toBe(2);
    expect(getGridColumnDeltaFromDrag(85, 40, true)).toBe(-2);
    expect(getGridColumnDeltaFromDrag(-85, 40, true)).toBe(2);
    expect(getGridColumnDeltaFromDrag(10, 0)).toBe(0);
  });

  it("uses a 9-column grid and maps project sizes to spans", () => {
    expect(GRID_COLUMNS).toBe(9);
    expect(getWidgetGridSpan("compact").colSpan).toBe(2);
    expect(getWidgetGridSpan("half").colSpan).toBe(5);
    expect(getWidgetGridSpan("full").colSpan).toBe(9);
    expect(
      getWidgetGridSpan("half", {
        defaultSize: "half",
        supportedSizes: ["half"],
        resizable: false,
        columns: { half: 7 },
      }).colSpan,
    ).toBe(7);
    expect(
      getWidgetGridSpan("full", {
        defaultSize: "full",
        supportedSizes: ["full"],
        resizable: false,
        minHeight: 10_000,
      }).rowSpan,
    ).toBe(16);
  });

  it("detects overlap and prevents out-of-grid positions", () => {
    expect(
      gridItemsOverlap(
        { row: 0, col: 0, colSpan: 2, rowSpan: 1 },
        { row: 0, col: 1, colSpan: 2, rowSpan: 1 },
      ),
    ).toBe(true);
    expect(
      snapToGridPosition(2, 99, { colSpan: 2, rowSpan: 1 }),
    ).toEqual({ row: 2, col: 7 });
    expect(
      snapToGridPosition(-4, -2, { colSpan: 2, rowSpan: 1 }),
    ).toEqual({ row: 0, col: 0 });
    expect(
      isGridPositionValid(
        { row: 0.5, col: 0 },
        { colSpan: 2, rowSpan: 1 },
      ),
    ).toBe(false);
    expect(() =>
      findFirstAvailableGridSlot(
        { colSpan: 10, rowSpan: 1 },
        [],
      ),
    ).toThrow(RangeError);
  });

  it("finds the first available slot that fits", () => {
    expect(
      findFirstAvailableGridSlot(
        { colSpan: 2, rowSpan: 1 },
        [{ row: 0, col: 0, colSpan: GRID_COLUMNS, rowSpan: 1 }],
      ),
    ).toEqual({ row: 1, col: 0 });
  });
});
