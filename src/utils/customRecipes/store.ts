import Storage from "@/src/storage";
import {
  isRecord,
} from "./helpers";
import {
  normalizeRecipeList,
} from "./normalization";
import {
  CUSTOM_RECIPES_STORAGE_KEY,
  MAX_CUSTOM_RECIPES,
  type CustomRecipe,
  type RecipeStorePayload,
  type RecipeStoreReadResult,
  type RecipeType,
} from "./types";

const listeners = new Set<() => void>();
let revision = 0;

export const subscribeCustomRecipes = (
  listener: () => void,
): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getCustomRecipesRevision = (): number => revision;

export const emitRecipesChange = (): void => {
  revision += 1;
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // Subscribers must not break writes.
    }
  });
};

export const resetCustomRecipesMemoryState = (): void => {
  emitRecipesChange();
};

export const readCustomRecipes = (): RecipeStoreReadResult => {
  try {
    const raw = Storage.getItem(CUSTOM_RECIPES_STORAGE_KEY);
    if (!raw) return { recipes: [], failed: 0 };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) && !isRecord(parsed)) {
      return {
        recipes: [],
        failed: 1,
        error: "corrupt_custom_recipes_store",
      };
    }
    return { recipes: normalizeRecipeList(parsed), failed: 0 };
  } catch (error) {
    return {
      recipes: [],
      failed: 1,
      error:
        error instanceof Error ? error.message : "custom_recipes_read_failed",
    };
  }
};

export const writeCustomRecipes = (
  recipes: CustomRecipe[],
): { ok: boolean; failed: number; error?: string } => {
  try {
    const payload: RecipeStorePayload = {
      version: 1,
      recipes: recipes.slice(0, MAX_CUSTOM_RECIPES),
    };
    Storage.setItem(CUSTOM_RECIPES_STORAGE_KEY, JSON.stringify(payload));
    emitRecipesChange();
    return { ok: true, failed: 0 };
  } catch (error) {
    return {
      ok: false,
      failed: 1,
      error:
        error instanceof Error ? error.message : "custom_recipes_write_failed",
    };
  }
};

export const getCustomRecipes = (
  type?: RecipeType,
): CustomRecipe[] => {
  const { recipes } = readCustomRecipes();
  return type ? recipes.filter((recipe) => recipe.type === type) : recipes;
};

export const getCustomRecipeById = (
  id: string,
): CustomRecipe | undefined =>
  getCustomRecipes().find((recipe) => recipe.id === id);

export const clearCustomRecipesDetailed = (): {
  deleted: number;
  failed: number;
  error?: string;
} => {
  try {
    const existing = readCustomRecipes();
    Storage.removeItem(CUSTOM_RECIPES_STORAGE_KEY);
    emitRecipesChange();
    return {
      deleted: existing.recipes.length > 0 ? existing.recipes.length : 1,
      failed: 0,
    };
  } catch (error) {
    return {
      deleted: 0,
      failed: 1,
      error:
        error instanceof Error
          ? error.message
          : "custom_recipes_clear_failed",
    };
  }
};
