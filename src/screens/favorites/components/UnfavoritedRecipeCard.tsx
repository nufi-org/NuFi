import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";
import type { CustomRecipe } from "@/src/utils/customRecipes";

export function UnfavoritedRecipeCard({
  recipe,
  onEdit,
  onDuplicate,
  onRestore,
}: {
  recipe: CustomRecipe;
  onEdit: () => void;
  onDuplicate: () => void;
  onRestore: () => void;
}) {
  const { t } = useTranslation();
  const perServing = recipe.macroSnapshot.perServing;
  const outlineClass =
    "rounded-lg border border-zinc-200 px-3 py-1.5 dark:border-zinc-700";
  const outlineTextClass =
    "text-xs font-semibold text-zinc-700 dark:text-zinc-200";
  return (
    <View
      testID={`favorite-recipe-${recipe.id}`}
      className="gap-2 rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <Text className="text-sm font-semibold text-zinc-900 dark:text-white">
        {recipe.name}
      </Text>
      <Text className="text-xs text-zinc-500 dark:text-zinc-400">
        {t("favorites.row.macrosServing", {
          energy: Math.round(perServing.energy),
          protein: perServing.protein,
          carbs: perServing.carbohydrate,
          fat: perServing.fat,
        })}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("favorites.actions.edit")}
          onPress={onEdit}
          className={outlineClass}
        >
          <Text className={outlineTextClass}>{t("favorites.actions.edit")}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("favorites.actions.duplicate")}
          onPress={onDuplicate}
          className={outlineClass}
        >
          <Text className={outlineTextClass}>
            {t("favorites.actions.duplicate")}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("favorites.actions.restoreFavorite")}
          onPress={onRestore}
          className="rounded-lg bg-emerald-600 px-3 py-1.5"
        >
          <Text className="text-xs font-semibold text-white">
            {t("favorites.actions.restoreFavorite")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
