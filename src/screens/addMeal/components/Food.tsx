import React from "react";
import { Image } from "expo-image";
import { Pressable, Text, View } from "react-native";
import { Food as FoodType } from "@/src/query/hooks/useFoodSearch";
import { useTranslation } from "react-i18next";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useColorScheme } from "nativewind";
import {
  recordFoodSelection,
  resolveFoodVisualAsset,
} from "@/src/utils/foodVisuals";

interface FoodProps {
  food: FoodType;
  onSelectedFood: (food: FoodType) => void;
  onLongPress: (food: FoodType) => void;
}

export const Food = React.memo(
  ({ food, onSelectedFood, onLongPress }: FoodProps) => {
    const { t, i18n } = useTranslation();
    const { colorScheme } = useColorScheme();
    const isDark = colorScheme === "dark";
    const visual = React.useMemo(
      () => resolveFoodVisualAsset(food, { isDark }),
      [food, isDark],
    );
    const isArabic = i18n.language?.startsWith("ar");
    const displayName = isArabic
      ? food.name_ar || food.name
      : food.name_en || food.name;

    const nutritionSummary = `${food.energy} ${t("foods.units.cal")} · ${food.protein}${t("foods.units.g")} · ${food.carbohydrate}${t("foods.units.g")} · ${food.fat}${t("foods.units.g")}`;

    return (
      <Pressable
        className="mb-2 flex flex-row items-center justify-start gap-3 bg-gray-100 p-3 dark:bg-gray-800"
        style={{ borderRadius: 12 }}
        onPress={() => {
          recordFoodSelection(food);
          onSelectedFood(food);
        }}
        onLongPress={() => onLongPress(food)}
      >
        {visual.source ? (
          <Image
            testID={`food-visual-${visual.tier}`}
            source={visual.source}
            style={{
              width: 56,
              height: 56,
              borderRadius: 10,
              borderWidth: 2,
              borderColor: "#10B981",
            }}
            contentFit="cover"
          />
        ) : (
          <View
            className="items-center justify-center rounded-xl bg-emerald-100 dark:bg-emerald-950/60"
            style={{
              width: 56,
              height: 56,
              borderWidth: 1.5,
              borderColor: "#10B981",
            }}
          >
            <Ionicons name="nutrition" size={26} color="#059669" />
          </View>
        )}
        <View className="flex-1 justify-center">
          <Text
            numberOfLines={2}
            className="text-base font-semibold text-gray-900 dark:text-gray-100"
          >
            {displayName}
          </Text>
          <Text className="text-xs text-gray-500 dark:text-gray-400">
            {nutritionSummary}
          </Text>
        </View>
      </Pressable>
    );
  },
);

Food.displayName = "AddMealFoodItem";
