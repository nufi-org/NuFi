import { Pressable, Text, View } from "react-native";
import type { RecipeUnit } from "@/src/utils/customRecipes";

export function ComponentUnitToggle({
  index,
  unit,
  onChange,
}: {
  index: number;
  unit: RecipeUnit;
  onChange: (unit: RecipeUnit) => void;
}) {
  return (
    <View className="flex-row overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700">
      {(["g", "ml"] as const).map((option) => {
        const active = unit === option;
        return (
          <Pressable
            key={option}
            testID={`builder-component-unit-${index}-${option}`}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            accessibilityLabel={option}
            onPress={() => onChange(option)}
            className={`min-h-11 min-w-11 items-center justify-center px-2.5 py-2 ${
              active ? "bg-emerald-600" : "bg-white dark:bg-zinc-900"
            }`}
          >
            <Text
              className={`text-xs font-semibold ${
                active ? "text-white" : "text-zinc-600 dark:text-zinc-300"
              }`}
            >
              {option}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
