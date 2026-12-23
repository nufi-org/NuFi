import { Image, Text, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { TFunction } from "i18next";
import { MeasurementIcons, type Measurement } from "../constants";

type MeasurementRowsSectionProps = {
  measurements: Measurement[];
  isArabic: boolean;
  isDark: boolean;
  t: TFunction;
  onAmountChange: (key: string, delta: number) => void;
};

export const MeasurementRowsSection = ({
  measurements,
  isArabic,
  isDark,
  t,
  onAmountChange,
}: MeasurementRowsSectionProps) => {
  const iconTintColor = isDark ? "white" : "black";

  return (
    <View className="flex w-full flex-col gap-4">
      {measurements.map((measurement, index) => {
        const itemKey = measurement.id || `${measurement.type}-${index}`;
        const desc = isArabic
          ? measurement.description_ar || measurement.description
          : measurement.description_en || measurement.description;
        const subtitleText = `${desc} (${measurement.unit} ${t("foods.units.g")})`;
        const iconKey =
          measurement.type?.toLowerCase() as keyof typeof MeasurementIcons;
        const iconSource = MeasurementIcons[iconKey] || MeasurementIcons.serving;

        return (
          <View
            key={itemKey}
            className="flex w-full flex-col items-center justify-between rounded-lg bg-gray-100 pb-2 dark:bg-gray-800"
          >
            <View className="flex w-full flex-row items-center justify-between rounded-lg bg-gray-100 p-4 dark:bg-gray-800">
              <View className="flex flex-row items-center flex-1 mr-2">
                <Image
                  source={iconSource}
                  className="mr-3 h-10 w-10 rounded-lg"
                  style={{
                    width: 40,
                    height: 40,
                    tintColor: iconTintColor,
                    resizeMode: "contain",
                  }}
                />
                <View className="flex flex-col flex-1">
                  <Text className="text-base font-bold text-black dark:text-white">
                    {t(
                      `home.addMeal.MEASUREMENTS.${measurement.type.toUpperCase()}`,
                      { defaultValue: measurement.type },
                    )}
                  </Text>
                  <Text className="text-xs text-gray-500 dark:text-gray-400">
                    {subtitleText}
                  </Text>
                </View>
              </View>

              <View className="flex flex-row items-center gap-2">
                <TouchableOpacity
                  onPress={() => onAmountChange(itemKey, -1)}
                  className="rounded-lg bg-gray-200 p-2 dark:bg-gray-700"
                >
                  <Ionicons name="remove" size={18} color={iconTintColor} />
                </TouchableOpacity>
                <View className="flex w-8 flex-col items-center justify-center">
                  <Text className="text-xl font-bold text-black dark:text-white">
                    {measurement.amount}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => onAmountChange(itemKey, 1)}
                  className="rounded-lg bg-gray-200 p-2 dark:bg-gray-700"
                >
                  <Ionicons name="add" size={18} color={iconTintColor} />
                </TouchableOpacity>
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
};
