import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { MAX_MEALS_PER_DAY, MIN_MEALS_PER_DAY } from "@/src/utils/nutritionSystem/mealSlots";

export function MealCountSelectorRow({
  normalizedMeals,
  countLabelText,
  stepperSize,
  isDark,
  canDecrement,
  canIncrement,
  onSelectMealCount,
}: {
  normalizedMeals: number;
  countLabelText: string;
  stepperSize: number;
  isDark: boolean;
  canDecrement: boolean;
  canIncrement: boolean;
  onSelectMealCount: (next: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center justify-between gap-3">
      <View className="flex-1 gap-0.5">
        <Text className="text-xs font-bold text-gray-900 dark:text-white">
          {t("nutritionSystem.body.mealsPerDay")}
        </Text>
        <Text className="text-[11px] leading-4 text-gray-500 dark:text-gray-400">
          {t("nutritionSystem.mealPrefs.mealsCountHint", {
            min: MIN_MEALS_PER_DAY,
            max: MAX_MEALS_PER_DAY,
          })}
        </Text>
      </View>

      <View className="flex-row items-center gap-2">
        <Pressable
          testID="meal-prefs-decrement"
          accessibilityRole="button"
          accessibilityLabel={t("nutritionSystem.mealPrefs.decreaseMeals")}
          disabled={!canDecrement}
          onPress={() => onSelectMealCount(normalizedMeals - 1)}
          style={{ width: stepperSize, height: stepperSize }}
          className={`items-center justify-center rounded-xl border ${
            canDecrement
              ? "border-gray-300 bg-gray-50 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
              : "border-gray-200 bg-gray-100 opacity-45 dark:border-zinc-800 dark:bg-zinc-900"
          }`}
        >
          <Ionicons
            name="remove"
            size={18}
            color={isDark ? "#F3F4F6" : "#111827"}
          />
        </Pressable>

        <View className="min-w-[34px] items-center justify-center">
          <Text
            testID="meal-prefs-count-value"
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-base font-extrabold text-emerald-700 dark:text-lime-400"
          >
            {countLabelText}
          </Text>
        </View>

        <Pressable
          testID="meal-prefs-increment"
          accessibilityRole="button"
          accessibilityLabel={t("nutritionSystem.mealPrefs.increaseMeals")}
          disabled={!canIncrement}
          onPress={() => onSelectMealCount(normalizedMeals + 1)}
          style={{ width: stepperSize, height: stepperSize }}
          className={`items-center justify-center rounded-xl border ${
            canIncrement
              ? "border-gray-300 bg-gray-50 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
              : "border-gray-200 bg-gray-100 opacity-45 dark:border-zinc-800 dark:bg-zinc-900"
          }`}
        >
          <Ionicons
            name="add"
            size={18}
            color={isDark ? "#F3F4F6" : "#111827"}
          />
        </Pressable>
      </View>
    </View>
  );
}
