import React from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { ShapeOutlineSvg } from "./customizableGridItem/gridItemMotionAndShapes";
import {
  useCustomizableGridItemController,
  type CustomizableGridItemProps,
} from "./customizableGridItem/useCustomizableGridItemController";

export { ShapeOutlineSvg };
export type { CustomizableGridItemProps };

const CustomizableGridItem = (props: CustomizableGridItemProps) => {
  const { item, editMode, selected, onSelect, style, children } = props;
  const {
    panHandlers,
    transform,
    visualModel,
    renderedChildren,
    contentRef,
    handleContainerLayout,
    selectAccessibilityLabel,
    isDragging,
  } = useCustomizableGridItemController(props);

  if (!editMode) {
    return <View style={style}>{children}</View>;
  }

  return (
    <Animated.View
      testID={`grid-item-${item.instanceId}`}
      {...panHandlers}
      style={[
        style,
        visualModel.lockedDragContainerStyle,
        { transform },
        styles.editableItem,
        isDragging ? styles.draggingItem : null,
        visualModel.webTouchStyle,
      ]}
    >
      <View
        ref={contentRef}
        testID={`grid-item-content-${item.instanceId}`}
        pointerEvents="none"
        onLayout={handleContainerLayout}
        style={[styles.widgetContent, visualModel.contentWrapperOffsetStyle]}
      >
        {renderedChildren}
      </View>

      <Pressable
        testID={`customization-select-item-${item.instanceId}`}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={selectAccessibilityLabel}
        onPress={onSelect}
        style={visualModel.selectHitStyle}
      />

      {visualModel.displayBounds && visualModel.outlineFrameStyle ? (
        visualModel.isSvgGeometricShape ? (
          <View
            testID={`grid-item-selection-outline-${item.instanceId}`}
            pointerEvents="none"
            className={visualModel.outlineColorClass}
            style={[
              styles.selectionOutlineSvg,
              visualModel.outlineFrameStyle,
              visualModel.rotationStyle,
            ]}
          >
            <ShapeOutlineSvg
              width={visualModel.displayBounds.width}
              height={visualModel.displayBounds.height}
              shape={visualModel.activeShape}
              strokeColor={visualModel.strokeColor}
              fillColor={visualModel.fillColor}
            />
          </View>
        ) : (
          <View
            testID={`grid-item-selection-outline-${item.instanceId}`}
            pointerEvents="none"
            className={`border-2 ${visualModel.outlineColorClass}`}
            style={[
              styles.selectionOutline,
              visualModel.outlineFrameStyle,
              visualModel.rectShapeStyle,
            ]}
          />
        )
      ) : null}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  editableItem: {
    zIndex: 1,
  },
  widgetContent: {
    opacity: 0.9,
  },
  selectionOutline: {
    position: "absolute",
    borderWidth: 2,
    zIndex: 2,
  },
  selectionOutlineSvg: {
    position: "absolute",
    zIndex: 2,
  },
  draggingItem: {
    zIndex: 25,
    elevation: 14,
  },
});

export default CustomizableGridItem;
