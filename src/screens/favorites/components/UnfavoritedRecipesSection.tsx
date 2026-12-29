import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import type { CustomRecipe } from "@/src/utils/customRecipes";
import { UnfavoritedRecipeCard } from "./UnfavoritedRecipeCard";

export function UnfavoritedRecipesSection({
  recipes,
  onEdit,
  onDuplicate,
  onRestore,
}: {
  recipes: CustomRecipe[];
  onEdit: (recipe: CustomRecipe) => void;
  onDuplicate: (recipe: CustomRecipe) => void;
  onRestore: (recipe: CustomRecipe) => void;
}) {
  const { t } = useTranslation();
  if (recipes.length === 0) return null;
  return (
    <View className="gap-2">
      <Text className="text-sm font-bold text-zinc-800 dark:text-zinc-100">
        {t("favorites.customRecipes.title")}
      </Text>
      {recipes.map((recipe) => (
        <UnfavoritedRecipeCard
          key={recipe.id}
          recipe={recipe}
          onEdit={() => onEdit(recipe)}
          onDuplicate={() => onDuplicate(recipe)}
          onRestore={() => onRestore(recipe)}
        />
      ))}
    </View>
  );
}
