import type { WheelPickerOption } from "@/src/utils/measurementUnits";
import React from "react";
import { useVerticalWheelPicker } from "./useVerticalWheelPicker";
import { VerticalWheelPickerView } from "./VerticalWheelPickerView";

type VerticalWheelPickerProps = {
  options: WheelPickerOption[];
  selectedValue: number;
  onValueChange: (value: number) => void;
  unitKey: string;
  itemHeight?: number;
};

const DEFAULT_ITEM_HEIGHT = 38;

const VerticalWheelPicker = ({
  options,
  selectedValue,
  onValueChange,
  unitKey,
  itemHeight = DEFAULT_ITEM_HEIGHT,
}: VerticalWheelPickerProps) => {
  const picker = useVerticalWheelPicker({
    options,
    selectedValue,
    onValueChange,
    unitKey,
    itemHeight,
  });
  return (
    <VerticalWheelPickerView
      options={options}
      selectedIndex={picker.selectedIndex}
      itemHeight={itemHeight}
      unitKey={unitKey}
      containerHeight={picker.containerHeight}
      listRef={picker.listRef}
      onMomentumScrollEnd={picker.handleMomentumScrollEnd}
      onScrollEndDrag={picker.handleScrollEndDrag}
      onScroll={picker.handleScroll}
      handleItemPress={picker.handleItemPress}
    />
  );
};

export default VerticalWheelPicker;
