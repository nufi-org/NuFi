import {
  GRID_COLUMNS,
  GRID_RESOLUTIONS,
  GRID_ROWS,
  areGridItemsAdjacent,
  findFirstAvailableGridSlot,
  getEffectiveItemGridSpan,
  getGridColumnDeltaFromDrag,
  getGridControlEdge,
  getGridColumnOffset,
  getGridRowDeltaFromDrag,
  getMaxGridColForPixelWidth,
  getStabilizedGridDeltaFromDrag,
  getWidgetGridSpan,
  isGridPositionValid,
  gridItemsOverlap,
  pixelRectsOverlap,
  resolveGridDropWithPixelPush,
  resolveGridDropWithPush,
  resolveMeasuredGridPositions,
  resolveMeasuredPixelPositions,
  resolveNearestGridSlot,
  sanitizeLayout,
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
    expect(getGridRowDeltaFromDrag(96, 48)).toBe(2);
    expect(getGridRowDeltaFromDrag(-50, 48)).toBe(-1);
    expect(getGridRowDeltaFromDrag(20, 0)).toBe(0);

    // Stabilized drag delta holds steady around half-cell jitter boundaries
    expect(getStabilizedGridDeltaFromDrag(19, 40, 0)).toBe(0);
    expect(getStabilizedGridDeltaFromDrag(21, 40, 0)).toBe(0);
    expect(getStabilizedGridDeltaFromDrag(27, 40, 0)).toBe(1);
    expect(getStabilizedGridDeltaFromDrag(19, 40, 1)).toBe(1);
    expect(getStabilizedGridDeltaFromDrag(13, 40, 1)).toBe(0);
    expect(getStabilizedGridDeltaFromDrag(27, 40, 0, true)).toBe(-1);

    // Effective span prefers measured bounds over manual sizing metadata
    expect(
      getEffectiveItemGridSpan(
        {
          size: "full",
          colSpan: 18,
          rowSpan: 5,
          sizing: {
            defaultSize: "full",
            supportedSizes: ["full"],
            resizable: false,
            minHeight: 112,
          },
        },
        undefined,
        GRID_RESOLUTIONS.standard,
        { colSpan: 3, rowSpan: 2 },
      ),
    ).toEqual({ colSpan: 3, rowSpan: 2 });
  });

  it("uses an 18x32 coordinate grid and maps project sizes to spans", () => {
    expect(GRID_COLUMNS).toBe(18);
    expect(GRID_ROWS).toBe(32);
    expect(getWidgetGridSpan("compact").colSpan).toBe(4);
    expect(getWidgetGridSpan("half").colSpan).toBe(10);
    expect(getWidgetGridSpan("full").colSpan).toBe(18);
    expect(
      getWidgetGridSpan("half", {
        defaultSize: "half",
        supportedSizes: ["half"],
        resizable: false,
        columns: { half: 14 },
      }).colSpan,
    ).toBe(14);
    expect(
      getWidgetGridSpan("full", {
        defaultSize: "full",
        supportedSizes: ["full"],
        resizable: false,
        minHeight: 10_000,
      }).rowSpan,
    ).toBe(32);
  });

  it("pushes later edit-mode items down when measured content grows beyond its saved span", () => {
    const items = [
      {
        instanceId: "overview",
        widgetId: "overview",
        capabilityPrefix: "overview",
        source: "addon" as const,
        size: "full" as const,
        visible: true,
        order: 0,
        row: 0,
        col: 0,
        colSpan: 18,
        rowSpan: 4,
      },
      {
        instanceId: "meals",
        widgetId: "meals",
        capabilityPrefix: "meals",
        source: "addon" as const,
        size: "full" as const,
        visible: true,
        order: 1,
        row: 4,
        col: 0,
        colSpan: 18,
        rowSpan: 3,
      },
      {
        instanceId: "water",
        widgetId: "water",
        capabilityPrefix: "water",
        source: "addon" as const,
        size: "full" as const,
        visible: true,
        order: 2,
        row: 4,
        col: 0,
        colSpan: 18,
        rowSpan: 2,
      },
    ];

    expect(
      resolveMeasuredGridPositions(
        items,
        { overview: { colSpan: 18, rowSpan: 10 } },
        GRID_RESOLUTIONS.standard,
      ),
    ).toEqual({
      overview: { row: 0, col: 0 },
      meals: { row: 10, col: 0 },
      water: { row: 13, col: 0 },
    });
  });

  it("scales size presets and sizing metadata for the 64x36 grid", () => {
    expect(GRID_RESOLUTIONS.highPrecision).toEqual({
      columns: 36,
      rows: 64,
    });
    expect(getWidgetGridSpan("compact", undefined, GRID_RESOLUTIONS.highPrecision))
      .toEqual({ colSpan: 8, rowSpan: 1 });
    expect(getWidgetGridSpan("half", undefined, GRID_RESOLUTIONS.highPrecision))
      .toEqual({ colSpan: 20, rowSpan: 1 });
    expect(getWidgetGridSpan("full", undefined, GRID_RESOLUTIONS.highPrecision))
      .toEqual({ colSpan: 36, rowSpan: 1 });
  });

  it("detects overlap, allows border-touching adjacency, and prevents out-of-grid positions", () => {
    const leftBlock = { row: 0, col: 0, colSpan: 6, rowSpan: 4 };
    const rightAdjacent = { row: 0, col: 6, colSpan: 6, rowSpan: 4 };
    const bottomAdjacent = { row: 4, col: 0, colSpan: 6, rowSpan: 4 };
    const overlapping = { row: 0, col: 4, colSpan: 4, rowSpan: 2 };

    expect(gridItemsOverlap(leftBlock, rightAdjacent)).toBe(false);
    expect(gridItemsOverlap(leftBlock, bottomAdjacent)).toBe(false);
    expect(areGridItemsAdjacent(leftBlock, rightAdjacent)).toBe(true);
    expect(areGridItemsAdjacent(leftBlock, bottomAdjacent)).toBe(true);

    expect(gridItemsOverlap(leftBlock, overlapping)).toBe(true);
    expect(areGridItemsAdjacent(leftBlock, overlapping)).toBe(false);

    expect(
      snapToGridPosition(2, 99, { colSpan: 4, rowSpan: 1 }),
    ).toEqual({ row: 2, col: 14 });
    expect(
      snapToGridPosition(-4, -2, { colSpan: 4, rowSpan: 1 }),
    ).toEqual({ row: 0, col: 0 });
    expect(
      isGridPositionValid(
        { row: 0.5, col: 0 },
        { colSpan: 4, rowSpan: 1 },
      ),
    ).toBe(false);
    expect(() =>
      findFirstAvailableGridSlot(
        { colSpan: 20, rowSpan: 1 },
        [],
      ),
    ).toThrow(RangeError);
  });

  it("finds the first available slot that fits", () => {
    expect(
      findFirstAvailableGridSlot(
        { colSpan: 4, rowSpan: 1 },
        [{ row: 0, col: 0, colSpan: GRID_COLUMNS, rowSpan: 1 }],
      ),
    ).toEqual({ row: 1, col: 0 });
  });

  it("resolves collisions to the nearest non-overlapping adjacent boundary", () => {
    const occupied = [
      { row: 0, col: 0, colSpan: 6, rowSpan: 4 },
      { row: 0, col: 12, colSpan: 6, rowSpan: 4 },
    ];
    expect(
      resolveNearestGridSlot(0, 4, { colSpan: 6, rowSpan: 4 }, occupied),
    ).toEqual({ row: 0, col: 6 });

    expect(
      resolveNearestGridSlot(
        1,
        2,
        { colSpan: 8, rowSpan: 2 },
        [{ row: 0, col: 0, colSpan: 18, rowSpan: 3 }],
      ),
    ).toEqual({ row: 3, col: 2 });
  });

  it("keeps the dragged item at the requested slot and pushes overlapping items and their lower neighbors down", () => {
    const result = resolveGridDropWithPush(
      2,
      2,
      { colSpan: 4, rowSpan: 2 },
      [
        {
          instanceId: "first",
          row: 2,
          col: 2,
          colSpan: 4,
          rowSpan: 1,
        },
        {
          instanceId: "below-first",
          row: 3,
          col: 2,
          colSpan: 4,
          rowSpan: 2,
        },
        {
          instanceId: "below-chain",
          row: 5,
          col: 2,
          colSpan: 4,
          rowSpan: 1,
        },
        {
          instanceId: "adjacent",
          row: 2,
          col: 6,
          colSpan: 4,
          rowSpan: 1,
        },
      ],
      "dragged",
    );

    expect(result.position).toEqual({ row: 2, col: 2 });
    expect(result.pushedItems).toEqual([
      { instanceId: "first", row: 4, col: 2 },
      { instanceId: "below-first", row: 5, col: 2 },
      { instanceId: "below-chain", row: 7, col: 2 },
    ]);
  });

  it("does not reposition unrelated occupants when the requested slot is collision-free", () => {
    const result = resolveGridDropWithPush(
      8,
      8,
      { colSpan: 4, rowSpan: 2 },
      [
        {
          instanceId: "unrelated-a",
          row: 0,
          col: 0,
          colSpan: 6,
          rowSpan: 4,
        },
        {
          instanceId: "unrelated-b",
          row: 2,
          col: 2,
          colSpan: 6,
          rowSpan: 4,
        },
      ],
      "dragged",
    );

    expect(result).toEqual({
      position: { row: 8, col: 8 },
      pushedItems: [],
    });
  });

  it("uses active-grid cell spans and allows exact border adjacency", () => {
    const result = resolveGridDropWithPush(
      12,
      4,
      { colSpan: 8, rowSpan: 4 },
      [
        {
          instanceId: "adjacent",
          row: 8,
          col: 4,
          colSpan: 8,
          rowSpan: 4,
        },
      ],
      "dragged",
      GRID_RESOLUTIONS.highPrecision,
    );

    expect(result).toEqual({
      position: { row: 12, col: 4 },
      pushedItems: [],
    });
  });

  it("sanitizes invalid coordinates and spans while pushing overlap down", () => {
    const items = [
      {
        instanceId: "first",
        widgetId: "first",
        capabilityPrefix: "first",
        source: "addon" as const,
        size: "compact" as const,
        visible: true,
        order: 0,
        row: -4,
        col: 99,
        colSpan: 4,
        rowSpan: 2,
      },
      {
        instanceId: "second",
        widgetId: "second",
        capabilityPrefix: "second",
        source: "addon" as const,
        size: "compact" as const,
        visible: true,
        order: 1,
        row: 0,
        col: 14,
        colSpan: 4,
        rowSpan: 2,
      },
      {
        instanceId: "invalid-span",
        widgetId: "invalid-span",
        capabilityPrefix: "invalid-span",
        source: "addon" as const,
        size: "compact" as const,
        visible: true,
        order: 2,
        row: 10,
        col: 0,
        colSpan: 0.5,
        rowSpan: 1.5,
      },
    ];

    const sanitized = sanitizeLayout(items, new Map());

    expect(sanitized[0]).toEqual(
      expect.objectContaining({ row: 0, col: 14, colSpan: 4, rowSpan: 2 }),
    );
    expect(sanitized[1]).toEqual(
      expect.objectContaining({ row: 2, col: 14, colSpan: 4, rowSpan: 2 }),
    );
    expect(sanitized[2]).toEqual(
      expect.objectContaining({ row: 10, col: 0, colSpan: 4, rowSpan: 1 }),
    );

    const highPrecision = sanitizeLayout(
      [{ ...items[2], col: 99, colSpan: 0, rowSpan: 0 }],
      new Map(),
      GRID_RESOLUTIONS.highPrecision,
    );
    expect(highPrecision[0]).toEqual(
      expect.objectContaining({ row: 10, col: 28, colSpan: 8, rowSpan: 1 }),
    );
  });

  it("performs hit-testing, maxCol clamping, neighbor pushing, and placement on real pixel bounds", () => {
    const grid = GRID_RESOLUTIONS.standard;
    const cellWidth = 50; // 900px grid
    const rowHeight = 24;

    // A 38px-wide icon fits up to col 17 (17*50 + 38 = 888 <= 900)
    expect(getMaxGridColForPixelWidth(38, cellWidth, grid)).toBe(17);
    // A 67.5px circular mic fits up to col 16 (16*50 + 67.5 = 867.5 <= 900)
    expect(getMaxGridColForPixelWidth(67.5, cellWidth, grid)).toBe(16);
    // A full-width 900px widget locks to col 0
    expect(getMaxGridColForPixelWidth(900, cellWidth, grid)).toBe(0);

    // Border-touching pixel rects do not collide
    expect(
      pixelRectsOverlap(
        { x: 0, y: 0, width: 67.5, height: 67.5 },
        { x: 67.5, y: 0, width: 50, height: 50 },
      ),
    ).toBe(false);

    // Two 40px-wide items at col 0 (x=0) and col 1 (x=50) never collide even if legacy colSpan was 4
    const resolvedPositions = resolveMeasuredPixelPositions(
      [
        {
          instanceId: "a",
          widgetId: "a",
          capabilityPrefix: "a",
          source: "addon",
          size: "compact",
          visible: true,
          order: 0,
          row: 0,
          col: 0,
          colSpan: 4,
          rowSpan: 2,
        },
        {
          instanceId: "b",
          widgetId: "b",
          capabilityPrefix: "b",
          source: "addon",
          size: "compact",
          visible: true,
          order: 1,
          row: 0,
          col: 1,
          colSpan: 4,
          rowSpan: 2,
        },
      ],
      {
        a: { width: 40, height: 40 },
        b: { width: 40, height: 40 },
      },
      cellWidth,
      rowHeight,
      grid,
    );
    expect(resolvedPositions).toEqual({
      a: { row: 0, col: 0 },
      b: { row: 0, col: 1 },
    });

    // Dropping a 64x64 widget onto a 40x40 neighbor clears exact pixel bottom (64px -> row 3 = 72px)
    const drop = resolveGridDropWithPixelPush(
      0,
      0,
      { width: 64, height: 64 },
      cellWidth,
      rowHeight,
      [
        {
          instanceId: "n",
          row: 0,
          col: 1,
          colSpan: 1,
          rowSpan: 2,
          x: 50,
          y: 0,
          width: 40,
          height: 40,
        },
      ],
      "mic",
      grid,
    );
    expect(drop.hasCollision).toBe(true);
    expect(drop.rect).toEqual({ x: 0, y: 0, width: 64, height: 64 });
    expect(drop.pushedItems).toEqual([{ instanceId: "n", row: 3, col: 1 }]);
  });
});
