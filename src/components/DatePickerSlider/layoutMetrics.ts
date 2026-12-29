export type DatePickerLayoutMetrics = {
  viewportWidth: number;
  visibleItemCount: number;
  gap: number;
  horizontalPadding: number;
  itemWidth: number;
  itemHeight: number;
  step: number;
  contentSidePadding: number;
};

function resolveVisibleItemCount(safeWidth: number): number {
  if (safeWidth >= 900) return 9;
  if (safeWidth >= 600) return 7;
  return 5;
}

function resolveGap(safeWidth: number): number {
  if (safeWidth < 360) return 4;
  if (safeWidth < 600) return 6;
  return 8;
}

function resolveItemWidth(
  safeWidth: number,
  horizontalPadding: number,
  gap: number,
  visibleItemCount: number,
): number {
  if (safeWidth <= 0) return 56;
  const rawWidth =
    (safeWidth - horizontalPadding * 2 - gap * (visibleItemCount - 1)) /
    visibleItemCount;
  return Math.max(40, Math.min(76, rawWidth));
}

export const getDatePickerLayoutMetrics = (
  viewportWidth: number,
): DatePickerLayoutMetrics => {
  const validWidth = Number.isFinite(viewportWidth) && viewportWidth > 0;
  const safeWidth = validWidth ? viewportWidth : 0;
  const visibleItemCount = resolveVisibleItemCount(safeWidth);
  const gap = resolveGap(safeWidth);
  const horizontalPadding = safeWidth < 360 ? 8 : 12;
  const itemWidth = resolveItemWidth(safeWidth, horizontalPadding, gap, visibleItemCount);
  const itemHeight = safeWidth < 400 ? 64 : 72;
  const step = itemWidth + gap;
  const contentSidePadding =
    safeWidth > 0 ? Math.max(0, (safeWidth - itemWidth) / 2) : horizontalPadding;

  return {
    viewportWidth: safeWidth,
    visibleItemCount,
    gap,
    horizontalPadding,
    itemWidth,
    itemHeight,
    step,
    contentSidePadding,
  };
};

/**
 * Computes the horizontal scroll offset that places item `index` at the exact
 * center of the viewport, accounting for `contentSidePadding` and `itemWidth`.
 * Matches `FlatList.scrollToIndex({ viewPosition: 0.5 })` when `getItemLayout`
 * reports `{ length: itemWidth, offset: contentSidePadding + index * step }`.
 */
export const getCenteredOffset = (
  index: number,
  metrics: Pick<
    DatePickerLayoutMetrics,
    "viewportWidth" | "contentSidePadding" | "itemWidth" | "step"
  >,
): number => {
  const safeIndex = Math.max(0, index);
  if (metrics.viewportWidth <= 0) {
    return Math.max(0, safeIndex * metrics.step);
  }
  const itemCenter =
    metrics.contentSidePadding + safeIndex * metrics.step + metrics.itemWidth / 2;
  return Math.max(0, itemCenter - metrics.viewportWidth / 2);
};

export const getInitialCenteredOffset = (
  index: number,
  metrics: Pick<
    DatePickerLayoutMetrics,
    "viewportWidth" | "contentSidePadding" | "itemWidth" | "step"
  >,
): number => getCenteredOffset(index, metrics);

export const getPressedCenteredOffset = (
  index: number,
  metrics: Pick<
    DatePickerLayoutMetrics,
    "viewportWidth" | "contentSidePadding" | "itemWidth" | "step"
  >,
): number => getCenteredOffset(index, metrics);
