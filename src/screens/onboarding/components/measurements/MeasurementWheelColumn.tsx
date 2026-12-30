import Ionicons from "@expo/vector-icons/Ionicons";
import { Text, TouchableOpacity, View } from "react-native";
import VerticalWheelPicker from "@/src/components/VerticalWheelPicker";
import type { WheelPickerOption } from "@/src/utils/measurementUnits";

export function MeasurementWheelColumn({
  label,
  unitLabel,
  pickerKey,
  options,
  selectedValue,
  isUnitActive,
  onToggleUnit,
  onValueChange,
}: {
  label: string;
  unitLabel: string;
  pickerKey: string;
  options: WheelPickerOption[];
  selectedValue: number;
  isUnitActive: boolean;
  onToggleUnit: () => void;
  onValueChange: (value: number) => void;
}) {
  return (
    <View className="flex-1 gap-1.5">
      <View className="flex-row items-center justify-between px-0.5">
        <Text
          numberOfLines={1}
          className="text-xs font-semibold text-gray-700 dark:text-gray-300"
        >
          {label}
        </Text>
        <TouchableOpacity
          onPress={onToggleUnit}
          activeOpacity={0.75}
          className={`flex-row items-center gap-0.5 rounded-md border px-1.5 py-0.5 ${
            isUnitActive
              ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60"
              : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800"
          }`}
        >
          <Text className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            {unitLabel}
          </Text>
          <Ionicons
            name={isUnitActive ? "chevron-up" : "chevron-down"}
            size={11}
            color="#10B981"
          />
        </TouchableOpacity>
      </View>

      <VerticalWheelPicker
        unitKey={pickerKey}
        options={options}
        selectedValue={selectedValue}
        onValueChange={onValueChange}
      />
    </View>
  );
}
