import type { LayoutItem } from "@/src/store/customizationStore";
import {
  clampInteger,
  getLayoutItemGridSpan,
  pixelRectsOverlap,
  toPositiveDimension,
  type GridContext,
  type GridDimensions,
  type GridPixelBounds,
} from "./gridGeometryAndSpans";
import { sanitizeLayout } from "./gridPlacementAndPush";

export interface DerivedNormalModeLayout {
  items: LayoutItem[];
  normalizedInstanceIds: string[];
  collisionInstanceIds: string[];
}

export interface NormalRenderResolution {
  topsById: Record<string, number>;
  adjustedInstanceIds: string[];
  contentHeight: number;
}

const toSafeNonNegativeInteger = (value: number | undefined): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : 0;

const toSafePositiveInteger = (value: number | undefined): number =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.max(1, Math.floor(value))
    : 1;

const compareNormalItems = (left: LayoutItem, right: LayoutItem): number =>
  toSafeNonNegativeInteger(left.row) - toSafeNonNegativeInteger(right.row) ||
  toSafeNonNegativeInteger(left.col) - toSafeNonNegativeInteger(right.col) ||
  toSafeNonNegativeInteger(left.order) - toSafeNonNegativeInteger(right.order) ||
  left.instanceId.localeCompare(right.instanceId);

const resolveRequestedSpan = (
  item: LayoutItem,
  grid: GridDimensions,
) => getLayoutItemGridSpan(item, undefined, grid);

const isRequestedGeometryValid = (
  item: LayoutItem,
  span: { colSpan: number; rowSpan: number },
  grid: GridDimensions,
): boolean => {
  const row = clampInteger(item.row, 0);
  const col = Math.min(
    grid.columns - span.colSpan,
    Math.max(0, clampInteger(item.col, 0)),
  );
  return (
    item.row === row &&
    item.col === col &&
    item.colSpan === span.colSpan &&
    item.rowSpan === span.rowSpan
  );
};

const classifyDerivedItems = (
  sourceItems: LayoutItem[],
  derivedItems: LayoutItem[],
  grid: GridDimensions,
): { normalizedInstanceIds: string[]; collisionInstanceIds: string[] } => {
  const normalizedInstanceIds: string[] = [];
  const collisionInstanceIds: string[] = [];
  derivedItems.forEach((derived, index) => {
    const original = sourceItems[index];
    if (!original) return;
    const changed =
      original.row !== derived.row ||
      original.col !== derived.col ||
      original.colSpan !== derived.colSpan ||
      original.rowSpan !== derived.rowSpan;
    if (!changed) return;
    const requestedValid = isRequestedGeometryValid(
      original,
      resolveRequestedSpan(original, grid),
      grid,
    );
    if (requestedValid) collisionInstanceIds.push(derived.instanceId);
    else normalizedInstanceIds.push(derived.instanceId);
  });
  return { normalizedInstanceIds, collisionInstanceIds };
};

export const deriveNormalModeLayout = (
  items: LayoutItem[],
  grid: GridDimensions,
): DerivedNormalModeLayout => {
  if (items.length === 0) {
    return {
      items: [],
      normalizedInstanceIds: [],
      collisionInstanceIds: [],
    };
  }
  const derivedItems = sanitizeLayout(items, new Map(), grid);
  return {
    items: derivedItems,
    ...classifyDerivedItems(items, derivedItems, grid),
  };
};

export const resolveNormalItemWidth = ({
  col,
  colSpan,
  cellWidth,
  gridColumns,
}: {
  col: number;
  colSpan: number;
  cellWidth: number;
  gridColumns: number;
}): number => {
  const safeCellWidth = toPositiveDimension(cellWidth);
  const safeColumns = toPositiveDimension(gridColumns);
  const safeColSpan = Math.min(
    safeColumns,
    toSafePositiveInteger(colSpan),
  );
  const safeCol = toSafeNonNegativeInteger(col);
  const rawWidth = safeColSpan * safeCellWidth;
  const horizontalGap =
    safeCol + safeColSpan < safeColumns && rawWidth > 56 ? 8 : 0;
  return Math.max(1, rawWidth - horizontalGap);
};

const resolveItemHeight = (
  item: LayoutItem,
  rowHeight: number,
  measuredHeights: Record<string, number>,
): number => {
  const fallback = Math.max(1, item.rowSpan ?? 1) * rowHeight;
  const measured = measuredHeights[item.instanceId];
  if (typeof measured !== "number") return fallback;
  if (!Number.isFinite(measured)) return fallback;
  if (measured <= 0) return fallback;
  return measured + 10;
};

const resolveNormalRect = ({
  item,
  normalRowOffsets,
  rowCount,
  gridContext,
  measuredHeights,
}: {
  item: LayoutItem;
  normalRowOffsets: number[];
  rowCount: number;
  gridContext: GridContext;
  measuredHeights: Record<string, number>;
}): { baseTop: number; rect: GridPixelBounds } => {
  const safeRowHeight = toPositiveDimension(gridContext.rowHeight);
  const safeCellWidth = toPositiveDimension(gridContext.cellWidth);
  const gridColumns = toPositiveDimension(gridContext.grid.columns);
  const containerWidth = gridColumns * safeCellWidth;
  const row = toSafeNonNegativeInteger(item.row);
  const rowSpan = toSafePositiveInteger(item.rowSpan);
  const colSpan = Math.min(
    Math.max(1, Math.floor(gridColumns)),
    toSafePositiveInteger(item.colSpan),
  );
  const maxCol = Math.max(0, Math.floor(gridColumns) - colSpan);
  const col = Math.min(maxCol, toSafeNonNegativeInteger(item.col));
  const width = resolveNormalItemWidth({
    col,
    colSpan,
    cellWidth: safeCellWidth,
    gridColumns,
  });
  const x = gridContext.isRTL
    ? Math.max(0, containerWidth - col * safeCellWidth - width)
    : col * safeCellWidth;
  const baseTop = normalRowOffsets[Math.min(Math.max(0, rowCount), row)] ?? 0;
  return {
    baseTop: Number.isFinite(baseTop) ? baseTop : 0,
    rect: {
      x,
      y: Number.isFinite(baseTop) ? baseTop : 0,
      width,
      height: resolveItemHeight(
        { ...item, rowSpan },
        safeRowHeight,
        measuredHeights,
      ),
    },
  };
};

const pushRectDownUntilClear = (
  initial: GridPixelBounds,
  placed: GridPixelBounds[],
): { rect: GridPixelBounds; pushed: boolean } => {
  let rect = { ...initial };
  let overlapping = placed.filter((entry) => pixelRectsOverlap(rect, entry));
  let pushed = false;
  while (overlapping.length > 0) {
    const nextTop = Math.max(
      ...overlapping.map((entry) => entry.y + entry.height),
    );
    if (nextTop <= rect.y) break;
    rect = { ...rect, y: nextTop };
    pushed = true;
    overlapping = placed.filter((entry) => pixelRectsOverlap(rect, entry));
  }
  return { rect, pushed };
};

export const resolveNormalRenderTops = ({
  items,
  rowCount,
  normalRowOffsets,
  gridContext,
  measuredHeights,
}: {
  items: LayoutItem[];
  rowCount: number;
  normalRowOffsets: number[];
  gridContext: GridContext;
  measuredHeights: Record<string, number>;
}): NormalRenderResolution => {
  const topsById: Record<string, number> = {};
  const adjustedInstanceIds: string[] = [];
  const placed: GridPixelBounds[] = [];
  let contentHeight = normalRowOffsets[rowCount] ?? 0;
  const sorted = items
    .filter((item) => item.visible)
    .sort(compareNormalItems);

  for (const item of sorted) {
    const { baseTop, rect } = resolveNormalRect({
      item,
      normalRowOffsets,
      rowCount,
      gridContext,
      measuredHeights,
    });
    const resolved = pushRectDownUntilClear(rect, placed);
    topsById[item.instanceId] = resolved.rect.y;
    if (resolved.pushed && resolved.rect.y !== baseTop) {
      adjustedInstanceIds.push(item.instanceId);
    }
    placed.push(resolved.rect);
    contentHeight = Math.max(contentHeight, resolved.rect.y + resolved.rect.height);
  }

  return {
    topsById,
    adjustedInstanceIds,
    contentHeight: Number.isFinite(contentHeight) ? contentHeight : 0,
  };
};
