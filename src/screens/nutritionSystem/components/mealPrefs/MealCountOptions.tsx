import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

const MEAL_COUNT_OPTIONS = [1, 2, 3, 4, 5, 6] as const;

export function MealCountOptions({
  normalizedMeals,
  onSelectMealCount,
}: {
  normalizedMeals: number;
  onSelectMealCount: (next: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row gap-1.5">
      {MEAL_COUNT_OPTIONS.map((count) => {
        const selected = count === normalizedMeals;
        const chipText = String(count);
        return (
          <Pressable
            key={count}
            testID={`meal-prefs-option-${count}`}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={t("nutritionSystem.mealPrefs.selectMealsCount", {
              count,
            })}
            onPress={() => onSelectMealCount(count)}
            className={`flex-1 items-center justify-center rounded-xl border py-2 ${
              selected
                ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
                : "border-gray-200 bg-gray-50 dark:border-zinc-700 dark:bg-zinc-900"
            }`}
          >
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className={`text-xs font-extrabold ${
                selected
                  ? "text-white dark:text-black"
                  : "text-gray-700 dark:text-gray-200"
              }`}
            >
              {chipText}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
