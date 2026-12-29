import { addFavorite, favoriteInputFromFood } from "@/src/utils/favorites";
import type { CustomRecipe } from "@/src/utils/customRecipes";

export const restoreRecipeFavorite = (
  recipe: CustomRecipe,
  setErrorMessage: (value: string | null) => void,
): void => {
  const outcome = addFavorite(
    recipe.type,
    favoriteInputFromFood({
      id: recipe.id,
      name: recipe.name,
      name_en: recipe.name,
      name_ar: recipe.name,
      energy: recipe.macroSnapshot.perServing.energy,
      protein: recipe.macroSnapshot.perServing.protein,
      carbohydrate: recipe.macroSnapshot.perServing.carbohydrate,
      fat: recipe.macroSnapshot.perServing.fat,
      categoryId: 0,
      category: "Custom",
    }),
    { source: "custom", recipeId: recipe.id },
  );
  if (!outcome.ok && !outcome.locked) {
    setErrorMessage(outcome.error ?? "favorites_write_failed");
  }
};
