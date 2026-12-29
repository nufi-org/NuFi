import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

export function MealTimeSection({
  options,
  mealTime,
  onSelect,
}: {
  options: string[];
  mealTime: string;
  onSelect: (option: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="gap-2 rounded-2xl border border-zinc-200 p-3 dark:border-zinc-800">
      <Text className="text-sm font-bold text-zinc-900 dark:text-white">
        {t("favorites.builder.mealTime.label")}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {options.map((option) => {
          const selected = mealTime === option;
          return (
            <Pressable
              key={option}
              testID={`builder-meal-time-${option}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              accessibilityLabel={t(`Meals.${option.toUpperCase()}`)}
              onPress={() => onSelect(option)}
              className={`rounded-full border px-3 py-1.5 ${
                selected
                  ? "border-emerald-500 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/50"
                  : "border-zinc-200 dark:border-zinc-700"
              }`}
            >
              <Text
                className={`text-xs font-semibold ${
                  selected
                    ? "text-emerald-800 dark:text-emerald-200"
                    : "text-zinc-600 dark:text-zinc-300"
                }`}
              >
                {t(`Meals.${option.toUpperCase()}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
