import {
  addFavorite,
  favoriteCompositeKey,
  recordFavoriteUsage,
} from "@/src/utils/favorites";
import { isMacroRecord } from "./helpers";
import { evaluateRecipeLive } from "./evaluation";
import { resolveRecipeCatalogFood } from "./catalog";
import type {
  CustomRecipe,
  RecipeFoodResolver,
} from "./types";

export const saveRecipeAsFavorite = (recipe: CustomRecipe): void => {
  const perServing = recipe.macroSnapshot.perServing;
  addFavorite(
    recipe.type,
    {
      id: recipe.id,
      name: recipe.name,
      name_en: recipe.name_en ?? recipe.name,
      name_ar: recipe.name_ar ?? recipe.name,
      ...(recipe.aliases?.length ? { aliases: recipe.aliases } : {}),
      energy: perServing.energy,
      protein: perServing.protein,
      carbohydrate: perServing.carbohydrate,
      fat: perServing.fat,
      categoryId: 0,
      category: "Custom",
    },
    {
      source: "custom",
      recipeId: recipe.id,
    },
  );
};

export const buildRecipeFoodToInsert = (recipe: CustomRecipe) => {
  const snapshot = recipe.macroSnapshot;
  const perServing = snapshot.perServing;
  if (!isMacroRecord(perServing)) return null;
  return {
    id: recipe.id,
    multiplier: 1,
    name: recipe.name,
    name_en: recipe.name_en ?? recipe.name,
    name_ar: recipe.name_ar ?? recipe.name,
    ...(recipe.aliases?.length ? { aliases: recipe.aliases } : {}),
    protein: perServing.protein,
    carbohydrate: perServing.carbohydrate,
    fat: perServing.fat,
    energy: perServing.energy,
    source: "food" as const,
  };
};

export const logCustomRecipeNow = async ({
  recipe,
  mealTime,
  date,
  consumedAt,
  timezone,
  utcOffsetMinutes,
  insert,
  resolver = resolveRecipeCatalogFood,
}: {
  recipe: CustomRecipe;
  mealTime: string;
  date: Date;
  consumedAt?: Date | string;
  timezone?: string;
  utcOffsetMinutes?: number;
  insert: (input: {
    foods: {
      id: string;
      multiplier?: number;
      name?: string;
      name_en?: string;
      name_ar?: string;
      aliases?: string[];
      protein?: number;
      carbohydrate?: number;
      fat?: number;
      energy?: number;
      source?: "food" | "supplement";
    }[];
    mealTime: string;
    date: Date;
    consumedAt?: Date | string;
    timezone?: string;
    utcOffsetMinutes?: number;
  }) => Promise<unknown>;
  resolver?: RecipeFoodResolver;
}) => {
  const evaluation = await evaluateRecipeLive(recipe, resolver);
  if (evaluation.hasMissing) {
    return { ok: false as const, error: "missing_component_macros" };
  }
  const food = buildRecipeFoodToInsert(recipe);
  if (!food) {
    return { ok: false as const, error: "missing_component_macros" };
  }
  await insert({
    foods: [food],
    mealTime,
    date,
    consumedAt,
    timezone,
    utcOffsetMinutes,
  });
  recordFavoriteUsage(recipe.type, recipe.id);
  return {
    ok: true as const,
    food,
    key: favoriteCompositeKey(recipe.type, recipe.id),
    evaluation,
  };
};
