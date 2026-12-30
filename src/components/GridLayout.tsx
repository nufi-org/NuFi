import { View } from "react-native";
import {
  GridCoordinateGuides,
  GridItemCell,
} from "./GridLayout/GridLayoutCells";
import {
  useGridLayoutController,
  type GridLayoutProps,
} from "./GridLayout/useGridLayoutController";

const GridLayout = ({
  screenId,
  items,
  grid,
  renderItem,
  editMode = false,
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
    selectedItemId,
    canMoveItem,
    onMoveItem,
    onCommitGridMove,
    onMeasuredSpanChange,
  });

  if (!controller.shouldRender) return null;

  return (
    <View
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
