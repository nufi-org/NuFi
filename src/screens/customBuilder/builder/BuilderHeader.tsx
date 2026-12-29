import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import type { RecipeType } from "@/src/utils/customRecipes";

export function BuilderHeader({
  recipeType,
  isRTL,
  notice,
  errorMessage,
}: {
  recipeType: RecipeType;
  isRTL: boolean;
  notice: string | null;
  errorMessage: string | null;
}) {
  const { t } = useTranslation();
  const titleKey =
    recipeType === "drink"
      ? "favorites.builder.titleDrink"
      : "favorites.builder.titleMeal";
  const introKey =
    recipeType === "drink"
      ? "favorites.builder.introDrink"
      : "favorites.builder.introMeal";
  return (
    <>
      <View className="gap-1">
        <Text className="text-2xl font-bold text-zinc-900 dark:text-white">
          {t(titleKey)}
        </Text>
        <Text
          className="text-sm text-zinc-600 dark:text-zinc-300"
          style={{ textAlign: isRTL ? "right" : "left" }}
        >
          {t(introKey)}
        </Text>
      </View>
      {notice ? (
        <View
          testID="builder-notice"
          accessibilityRole="alert"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 dark:border-emerald-800 dark:bg-emerald-950/40"
        >
          <Text className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
            {notice}
          </Text>
        </View>
      ) : null}
      {errorMessage ? (
        <View
          testID="builder-error"
          accessibilityRole="alert"
          className="rounded-xl border border-red-300 bg-red-50 p-3 dark:border-red-800 dark:bg-red-950/40"
        >
          <Text className="text-sm font-semibold text-red-800 dark:text-red-200">
            {errorMessage}
          </Text>
        </View>
      ) : null}
    </>
  );
}
