import type { LayoutItem } from "@/src/store/customizationStore";
import {
  deriveNormalModeLayout,
  GRID_RESOLUTIONS,
  resolveNormalItemWidth,
  resolveNormalRenderTops,
  type GridContext,
} from "@/src/utils/layoutGrid";

const makeItem = (
  instanceId: string,
  overrides: Partial<LayoutItem> = {},
): LayoutItem => ({
  instanceId,
  widgetId: `widget.${instanceId}`,
  capabilityPrefix: `widget.${instanceId}`,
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

const isObjectValue = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const deepFreeze = <T>(value: T): T => {
  if (!isObjectValue(value)) return value;
  if (Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const entry of Object.values(value)) deepFreeze(entry);
  return value;
};

const makeGridContext = (
  overrides: Partial<GridContext> = {},
): GridContext => ({
  grid: GRID_RESOLUTIONS.standard,
  cellWidth: 50,
  rowHeight: 24,
  isRTL: false,
  ...overrides,
});

describe("normal mode render layout guard", () => {
  it("normalizes invalid geometry inputs without mutating frozen saved layouts", () => {
    const saved = deepFreeze([
      makeItem("broken", {
        row: Number.NaN,
        col: -4,
        colSpan: 99,
        rowSpan: 0,
        size: "half",
        order: 1,
      }),
      makeItem("valid", {
        row: 3,
        col: 2,
        colSpan: 4,
        rowSpan: 2,
        order: 5,
      }),
    ]);
    const snapshot = JSON.stringify(saved);

    const first = deriveNormalModeLayout(saved, GRID_RESOLUTIONS.standard);
    const second = deriveNormalModeLayout(saved, GRID_RESOLUTIONS.standard);

    expect(first).toEqual(second);
    expect(JSON.stringify(saved)).toBe(snapshot);
    expect(first.normalizedInstanceIds).toEqual(["broken"]);
    expect(first.items).toHaveLength(2);
    for (const item of first.items) {
      expect(Number.isFinite(item.row)).toBe(true);
      expect(Number.isFinite(item.col)).toBe(true);
      expect(item.row).toBeGreaterThanOrEqual(0);
      expect(item.col).toBeGreaterThanOrEqual(0);
      expect(item.colSpan).toBeGreaterThanOrEqual(1);
      expect(item.colSpan).toBeLessThanOrEqual(GRID_RESOLUTIONS.standard.columns);
      expect(item.rowSpan).toBeGreaterThanOrEqual(1);
    }
  });

  it("resolves grid collisions deterministically and reports collision ids", () => {
    const saved = deepFreeze([
      makeItem("top", { order: 0, row: 0, col: 0, colSpan: 6, rowSpan: 2 }),
      makeItem("runner", { order: 1, row: 0, col: 0, colSpan: 6, rowSpan: 2 }),
      makeItem("side", { order: 2, row: 0, col: 6, colSpan: 6, rowSpan: 2 }),
    ]);

    const first = deriveNormalModeLayout(saved, GRID_RESOLUTIONS.standard);
    const second = deriveNormalModeLayout(saved, GRID_RESOLUTIONS.standard);

    expect(first).toEqual(second);
    expect(first.collisionInstanceIds).toContain("runner");
    const runner = first.items.find((item) => item.instanceId === "runner");
    const top = first.items.find((item) => item.instanceId === "top");
    expect(runner?.row).toBe((top?.row ?? 0) + (top?.rowSpan ?? 1));
    expect(JSON.stringify(saved)).toContain('"row":0,"col":0,"colSpan":6');
  });

  it("pushes runtime pixel collisions deterministically for LTR and RTL", () => {
    const items = deepFreeze([
      makeItem("a", { order: 0, row: 0, col: 0, colSpan: 4, rowSpan: 2 }),
      makeItem("b", { order: 1, row: 0, col: 0, colSpan: 4, rowSpan: 2 }),
    ]);
    const baseParams = {
      items,
      rowCount: 2,
      normalRowOffsets: [0, 0, 0],
      measuredHeights: {},
    };

    const ltr = resolveNormalRenderTops({
      ...baseParams,
      gridContext: makeGridContext({ isRTL: false }),
    });
    const ltrAgain = resolveNormalRenderTops({
      ...baseParams,
      gridContext: makeGridContext({ isRTL: false }),
    });
    const rtl = resolveNormalRenderTops({
      ...baseParams,
      gridContext: makeGridContext({ isRTL: true }),
    });

    expect(ltr).toEqual(ltrAgain);
    expect(ltr.topsById.a).toBe(0);
    expect(ltr.topsById.b).toBe(48);
    expect(ltr.adjustedInstanceIds).toEqual(["b"]);
    expect(ltr.contentHeight).toBe(96);
    expect(rtl.adjustedInstanceIds).toEqual(ltr.adjustedInstanceIds);
    expect(rtl.topsById).toEqual(ltr.topsById);
  });

  it("uses measured heights to push colliding items and guards non-finite dimensions", () => {
    const items = [
      makeItem("a", { order: 0, row: 0, col: 0, colSpan: 4, rowSpan: 2 }),
      makeItem("b", { order: 1, row: 0, col: 0, colSpan: 4, rowSpan: 2 }),
    ];
    const pushed = resolveNormalRenderTops({
      items,
      rowCount: 2,
      normalRowOffsets: [0, 0, 0],
      gridContext: makeGridContext(),
      measuredHeights: { a: 120 },
    });
    expect(pushed.topsById.b).toBe(130);

    const safeWidth = resolveNormalItemWidth({
      col: Number.NaN,
      colSpan: Number.NaN,
      cellWidth: Number.NaN,
      gridColumns: Number.NaN,
    });
    expect(Number.isFinite(safeWidth)).toBe(true);
    expect(safeWidth).toBeGreaterThanOrEqual(1);

    const guarded = resolveNormalRenderTops({
      items: [
        makeItem("bad", {
          row: Number.NaN,
          col: Number.NaN,
          rowSpan: Number.NaN,
          colSpan: Number.NaN,
        }),
      ],
      rowCount: Number.NaN,
      normalRowOffsets: [Number.NaN],
      gridContext: makeGridContext({
        cellWidth: Number.NaN,
        rowHeight: Number.NaN,
        grid: { columns: Number.NaN, rows: Number.NaN },
      }),
      measuredHeights: { bad: Number.NaN },
    });
    expect(Number.isFinite(guarded.topsById.bad)).toBe(true);
    expect(Number.isFinite(guarded.contentHeight)).toBe(true);
    expect(guarded.contentHeight).toBeGreaterThanOrEqual(0);
  });
});
