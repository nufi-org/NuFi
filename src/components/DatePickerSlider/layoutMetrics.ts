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

export const getDatePickerLayoutMetrics = (
  viewportWidth: number,
): DatePickerLayoutMetrics => {
  const safeWidth = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 0;
  const visibleItemCount = safeWidth >= 900 ? 9 : safeWidth >= 600 ? 7 : 5;
  const gap = safeWidth < 360 ? 4 : safeWidth < 600 ? 6 : 8;
  const horizontalPadding = safeWidth < 360 ? 8 : 12;
  const calculatedItemWidth =
    safeWidth > 0
      ? (safeWidth - horizontalPadding * 2 - gap * (visibleItemCount - 1)) /
        visibleItemCount
      : 56;
  const itemWidth = Math.max(40, Math.min(76, calculatedItemWidth));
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
