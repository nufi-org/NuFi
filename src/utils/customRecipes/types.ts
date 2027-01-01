import type { FavoriteItemType } from "@/src/utils/favorites";

export type RecipeType = FavoriteItemType;
export type RecipeUnit = "g" | "ml";

export interface RecipeComponent {
  id: string;
  foodId: string;
  quantity: number;
  unit: RecipeUnit;
}

export interface RecipeComponentSnapshot {
  foodId: string;
  name: string;
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
  categoryId?: number;
  category?: string;
  category_ar?: string;
  image?: string;
}

export interface MacroValues {
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
}

export interface RecipeMacroSnapshot {
  totals: MacroValues;
  perServing: MacroValues;
  per100ml: MacroValues | null;
  servings: number;
  totalVolumeMl: number;
  perServingVolumeMl: number;
}

export interface RecipeCatalogMetadata {
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
  canonical_key?: string;
  dish_family_key?: string;
  variant_of?: string | null;
  regions?: string[];
}

export interface CustomRecipe {
  version: 1;
  id: string;
  type: RecipeType;
  name: string;
  servings: number;
  components: RecipeComponent[];
  volumeMl?: number;
  macroSnapshot: RecipeMacroSnapshot;
  componentSnapshots: RecipeComponentSnapshot[];
  createdAt: number;
  updatedAt: number;
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
  canonical_key?: string;
  dish_family_key?: string;
  variant_of?: string | null;
  regions?: string[];
}

export interface RecipeStorePayload {
  version: 1;
  recipes: CustomRecipe[];
}

export interface RecipeStoreReadResult {
  recipes: CustomRecipe[];
  failed: number;
  error?: string;
}

export interface ResolvedRecipeFood extends RecipeComponentSnapshot {
  itemType?: RecipeType;
}

export type RecipeFoodResolver = (
  foodId: string,
) =>
  | Promise<ResolvedRecipeFood | null | undefined>
  | ResolvedRecipeFood
  | null
  | undefined;

export type RecipeCreateInput = {
  type: RecipeType;
  name: string;
  servings?: number;
  volumeMl?: number;
  components: {
    id?: string;
    foodId: string;
    quantity: number;
    unit?: RecipeUnit;
  }[];
} & RecipeCatalogMetadata;

export type RecipeMutationOutcome =
  | { ok: true; recipe: CustomRecipe }
  | { ok: false; error: string; failed: number };

export interface LiveRecipeEvaluation {
  resolved: Map<string, ResolvedRecipeFood>;
  missingComponentIds: string[];
  changedComponentIds: string[];
  hasMissing: boolean;
  hasDrift: boolean;
  totals: MacroValues | null;
  perServing: MacroValues | null;
  per100ml: MacroValues | null;
  totalVolumeMl: number;
  perServingVolumeMl: number;
  complete: boolean;
}

export const CUSTOM_RECIPES_STORAGE_KEY = "CUSTOM_RECIPES" as const;
export const MAX_CUSTOM_RECIPES = 250;
export const RECIPE_EPSILON = 0.01;
