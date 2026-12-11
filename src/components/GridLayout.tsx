import type { ReactNode } from "react";
import { View, useWindowDimensions } from "react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { LayoutItem, WidgetSize } from "@/src/store/customizationStore";
import { GRID_COLUMNS } from "@/src/utils/layoutGrid";
import { useProportionalScale } from "@/src/utils/scaling";
import CustomizableGridItem from "./CustomizableGridItem";

interface GridLayoutProps {
  items: LayoutItem[];
  renderItem: (item: LayoutItem) => ReactNode;
  editMode?: boolean;
  getSupportedSizes?: (item: LayoutItem) => WidgetSize[];
  canMoveItem?: (item: LayoutItem) => boolean;
  canHideItem?: (item: LayoutItem) => boolean;
  renderActions?: (item: LayoutItem) => ReactNode;
  onMoveItem?: (item: LayoutItem, row: number, col: number) => boolean;
  onHideItem?: (item: LayoutItem) => void;
  onResizeItem?: (item: LayoutItem, size: WidgetSize) => boolean | void;
}

const GridLayout = ({
  items,
  renderItem,
  editMode = false,
  getSupportedSizes,
  canMoveItem,
  canHideItem,
  renderActions,
  onMoveItem,
  onHideItem,
  onResizeItem,
}: GridLayoutProps) => {
  const { width } = useWindowDimensions();
  const { i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const [containerWidth, setContainerWidth] = useState(width);
  const { responsiveSize } = useProportionalScale();
  const rowHeight = responsiveSize(176, { min: 152, max: 224 });
  const cellWidth = containerWidth / GRID_COLUMNS;
  const visibleItems = items
    .filter((item) => item.visible)
    .sort((left, right) => left.order - right.order);
  const rowCount = visibleItems.reduce(
    (max, item) => Math.max(max, (item.row ?? 0) + (item.rowSpan ?? 1)),
    0,
  );
  const guideRowCount = editMode ? Math.max(3, rowCount + 2) : rowCount;

  if (visibleItems.length === 0 && !editMode) return null;

  return (
    <View
      style={{
        height: guideRowCount * rowHeight,
        position: "relative",
        width: "100%",
      }}
      onLayout={(event) => {
        const nextWidth = event.nativeEvent.layout.width;
        if (nextWidth > 0 && nextWidth !== containerWidth) {
          setContainerWidth(nextWidth);
        }
      }}
    >
      {editMode
        ? Array.from({ length: guideRowCount }, (_, row) =>
            Array.from({ length: GRID_COLUMNS }, (_, col) => (
              <View
                key={`grid-cell-${row}-${col}`}
                pointerEvents="none"
                style={{
                  position: "absolute",
                  ...(isRTL
                    ? { right: col * cellWidth + 4 }
                    : { left: col * cellWidth + 4 }),
                  top: row * rowHeight + 4,
                  width: Math.max(1, cellWidth - 8),
                  height: Math.max(1, rowHeight - 8),
                  borderColor: "rgba(16, 185, 129, 0.28)",
                  borderRadius: 8,
                  borderStyle: "dashed",
                  borderWidth: 1,
                }}
              />
            )),
          )
        : null}
      {visibleItems.map((item) => {
        const colSpan = Math.min(
          GRID_COLUMNS,
          Math.max(1, item.colSpan ?? GRID_COLUMNS),
        );
        const rowSpan = Math.max(1, item.rowSpan ?? 1);
        const col = Math.min(
          GRID_COLUMNS - colSpan,
          Math.max(0, item.col ?? 0),
        );
        const style = {
          position: "absolute" as const,
          ...(isRTL
            ? { right: col * cellWidth }
            : { left: col * cellWidth }),
          top: Math.max(0, item.row ?? 0) * rowHeight,
          width: colSpan * cellWidth - 8,
          minHeight: rowSpan * rowHeight - 8,
          ...(item.sizing?.minHeight
            ? {
                minHeight: Math.min(
                  rowSpan * rowHeight - 8,
                  responsiveSize(item.sizing.minHeight, {
                    min: 120,
                    max: 480,
                  }),
                ),
              }
            : {}),
        };
        if (editMode) {
          return (
            <CustomizableGridItem
              key={item.instanceId}
              item={item}
              editMode
              isRTL={isRTL}
              cellWidth={cellWidth}
              rowHeight={rowHeight}
              supportedSizes={getSupportedSizes?.(item) ?? []}
              canMove={canMoveItem?.(item) ?? true}
              canHide={canHideItem?.(item) ?? true}
              style={style}
              actions={renderActions?.(item)}
              onMove={onMoveItem}
              onHide={onHideItem}
              onResize={onResizeItem}
            >
              {renderItem(item)}
            </CustomizableGridItem>
          );
        }
        return (
          <View key={item.instanceId} style={style}>
            {renderItem(item)}
          </View>
        );
      })}
    </View>
  );
};

export default GridLayout;
