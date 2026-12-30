import { useLayoutEffect, useRef, type ComponentRef } from "react";
import { Platform, View, type LayoutChangeEvent } from "react-native";
import {
  GridCoordinateGuides,
  GridItemCell,
} from "./GridLayout/GridLayoutCells";
import {
  useGridLayoutController,
  type GridLayoutProps,
} from "./GridLayout/useGridLayoutController";

interface WebGridContainerNode {
  getBoundingClientRect?: () => { width: number };
}

const buildWebGridLayoutEvent = (
  node: WebGridContainerNode | null,
): LayoutChangeEvent | null => {
  if (!node) return null;
  if (typeof node.getBoundingClientRect !== "function") return null;
  const width = Math.round(node.getBoundingClientRect().width);
  if (width <= 0) return null;
  return {
    nativeEvent: { layout: { x: 0, y: 0, width, height: 0 } },
  } as LayoutChangeEvent;
};

const GridLayout = ({
  screenId,
  items,
  grid,
  renderItem,
  editMode = false,
  initialHorizontalInset,
  selectedItemId = null,
  onSelectItem,
  canMoveItem,
  onMoveItem,
  onCommitGridMove,
  onMeasuredSpanChange,
}: GridLayoutProps) => {
  const controller = useGridLayoutController({
    screenId,
    items,
    grid,
    editMode,
    initialHorizontalInset,
    selectedItemId,
    canMoveItem,
    onMoveItem,
    onCommitGridMove,
    onMeasuredSpanChange,
  });
  const containerRef = useRef<ComponentRef<typeof View> | null>(null);
  const { handleContainerLayout } = controller;

  useLayoutEffect(() => {
    if (Platform.OS !== "web") return;
    if (!controller.shouldRender) return;
    const event = buildWebGridLayoutEvent(
      containerRef.current as unknown as WebGridContainerNode | null,
    );
    if (!event) return;
    handleContainerLayout(event);
  }, [controller.shouldRender, handleContainerLayout]);

  if (!controller.shouldRender) return null;

  return (
    <View
      ref={containerRef}
      testID={editMode ? "grid-layout-edit" : "grid-layout-normal"}
      style={{
        direction: controller.isRTL ? "rtl" : "ltr",
        height: controller.containerHeight,
        position: "relative",
        width: "100%",
        overflow: "hidden",
        minWidth: 0,
        maxWidth: "100%",
      }}
      onLayout={controller.handleContainerLayout}
    >
      {editMode ? (
        <GridCoordinateGuides
          gridContext={controller.gridContext}
          guideRowCount={controller.guideRowCount}
          overlays={controller.overlays}
          deselectLabel={controller.t("customization.deselectItem")}
          onDeselect={() => onSelectItem?.(null)}
        />
      ) : null}

      {controller.cellDescriptors.map((descriptor) => (
        <GridItemCell
          key={descriptor.item.instanceId}
          descriptor={descriptor}
          gridContext={controller.gridContext}
          measurementEpoch={controller.measurementEpoch}
          canCommitMove={controller.canCommitMove}
          onSelectItem={onSelectItem}
          resolveTarget={controller.resolveTarget}
          onDragPreview={controller.handleDragPreview}
          onDragEnd={controller.handleDragEnd}
          onCommitItemMove={controller.handleCommitItemMove}
          onItemBoundsChange={controller.handleItemBoundsChange}
          onNormalItemLayout={controller.handleNormalItemLayout}
        >
          {renderItem(descriptor.item)}
        </GridItemCell>
      ))}
    </View>
  );
};

export type { GridLayoutProps };
export default GridLayout;
