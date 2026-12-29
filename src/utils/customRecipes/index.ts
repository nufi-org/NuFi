import { clearCustomRecipesDetailed } from "./store";

export type {
  CustomRecipe,
  LiveRecipeEvaluation,
  MacroValues,
  RecipeComponent,
  RecipeComponentSnapshot,
  RecipeCreateInput,
  RecipeFoodResolver,
  RecipeMacroSnapshot,
  RecipeMutationOutcome,
  RecipeStorePayload,
  RecipeStoreReadResult,
  RecipeType,
  RecipeUnit,
  ResolvedRecipeFood,
} from "./types";
export {
  CUSTOM_RECIPES_STORAGE_KEY,
  MAX_CUSTOM_RECIPES,
} from "./types";
export {
  getCustomRecipesRevision,
  resetCustomRecipesMemoryState,
  subscribeCustomRecipes,
  readCustomRecipes,
  getCustomRecipes,
  getCustomRecipeById,
  clearCustomRecipesDetailed,
} from "./store";
export { resolveRecipeCatalogFood } from "./catalog";
export { evaluateRecipeLive } from "./evaluation";
export {
  createCustomRecipe,
  updateCustomRecipe,
  duplicateCustomRecipe,
  deleteCustomRecipe,
  syncCustomRecipeWithLive,
  swapRecipeComponent,
  replaceCustomRecipesForRestore,
} from "./mutations";
export {
  saveRecipeAsFavorite,
  buildRecipeFoodToInsert,
  logCustomRecipeNow,
} from "./favorites";

export const clearCustomRecipes = (): void => {
  clearCustomRecipesDetailed();
};
