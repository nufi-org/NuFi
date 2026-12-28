import { findFood } from "@/src/mocks/foodCatalog";
import Storage from "@/src/storage";
import { getCachedUsdaSearchEntry } from "@/src/utils/usda/usdaAssetAndChunkLoader";
import { getAddonFoodDetails } from "@/src/utils/addonManager/foodAddonAdapter";
import { getUsdaFoodDetails } from "@/src/utils/usda/usdaSearchAndHydration";
import type { FavoriteItemType } from "@/src/utils/favorites";
import {
  favoriteCompositeKey,
  addFavorite,
  recordFavoriteUsage,
} from "@/src/utils/favorites";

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
) => Promise<ResolvedRecipeFood | null | undefined> | ResolvedRecipeFood | null | undefined;

export const CUSTOM_RECIPES_STORAGE_KEY = "CUSTOM_RECIPES" as const;
export const MAX_CUSTOM_RECIPES = 250;

const EPSILON = 0.01;
const listeners = new Set<() => void>();
let revision = 0;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const finiteNonNegative = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : 0;

const isValidMacro = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

const positiveFinite = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : null;

const optionalText = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

const round = (value: number): number => {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
};

export const subscribeCustomRecipes = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getCustomRecipesRevision = (): number => revision;

const emitRecipesChange = (): void => {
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

export const resolveRecipeCatalogFood = async (
  foodId: string,
): Promise<ResolvedRecipeFood | null> => {
  const local = findFood(foodId);
  if (local) {
    return {
      foodId: local.id,
      name: local.name,
      name_en: local.name_en,
      name_ar: local.name_ar,
      aliases: local.aliases,
      energy: local.energy,
      protein: local.protein,
      carbohydrate: local.carbohydrate,
      fat: local.fat,
      categoryId: local.category_id,
      category: local.category_description,
      category_ar: local.category_ar,
      image: local.image,
    };
  }
  const cached = getCachedUsdaSearchEntry(foodId);
  if (cached) {
    return {
      foodId: cached.id,
      name: cached.name_en,
      name_en: cached.name_en,
      name_ar: cached.name_ar,
      aliases: cached.aliases,
      energy: cached.energy,
      protein: cached.protein,
      carbohydrate: cached.carbohydrate,
      fat: cached.fat,
      categoryId: cached.categoryId,
      image: cached.image,
      itemType: cached.itemType ?? (cached.categoryId === 14 ? "drink" : "food"),
    };
  }
  try {
    const addon = await getAddonFoodDetails(foodId);
    if (addon) {
      return {
        foodId: addon.id,
        name: addon.name,
        name_en: addon.name_en,
        name_ar: addon.name_ar,
        aliases: addon.aliases,
        energy: addon.energy,
        protein: addon.protein,
        carbohydrate: addon.carbohydrate,
        fat: addon.fat,
        categoryId: addon.category_id,
        category: addon.category_description,
        category_ar: addon.category_ar,
        image: addon.image,
        itemType: addon.item_type ?? (addon.category_id === 14 ? "drink" : "food"),
      };
    }
  } catch {
    // Fall through to USDA lookup.
  }
  try {
    const usda = await getUsdaFoodDetails(foodId);
    if (!usda) return null;
    return {
      foodId: usda.id,
      name: usda.name,
      name_en: usda.name_en,
      name_ar: usda.name_ar,
      aliases: usda.aliases,
      energy: usda.energy,
      protein: usda.protein,
      carbohydrate: usda.carbohydrate,
      fat: usda.fat,
      categoryId: usda.category_id,
      category: usda.category_description,
      category_ar: usda.category_ar,
      image: usda.image,
      itemType: usda.category_id === 14 ? "drink" : "food",
    };
  } catch {
    return null;
  }
};

const snapshotFromResolved = (
  food: ResolvedRecipeFood,
): RecipeComponentSnapshot => ({
  foodId: food.foodId,
  name: food.name,
  ...(food.name_en ? { name_en: food.name_en } : {}),
  ...(food.name_ar ? { name_ar: food.name_ar } : {}),
  ...(food.aliases?.length ? { aliases: food.aliases } : {}),
  energy: finiteNonNegative(food.energy),
  protein: finiteNonNegative(food.protein),
  carbohydrate: finiteNonNegative(food.carbohydrate),
  fat: finiteNonNegative(food.fat),
  ...(food.categoryId !== undefined ? { categoryId: food.categoryId } : {}),
  ...(food.category ? { category: food.category } : {}),
  ...(food.category_ar ? { category_ar: food.category_ar } : {}),
  ...(food.image ? { image: food.image } : {}),
});

const normalizeComponent = (value: unknown): RecipeComponent | null => {
  if (!isRecord(value)) return null;
  const foodId =
    typeof value.foodId === "string"
      ? value.foodId.trim()
      : typeof value.id === "string" && value.foodId === undefined
        ? value.id.trim()
        : "";
  const quantity = positiveFinite(value.quantity);
  if (!foodId || quantity === null) return null;
  const unit: RecipeUnit = value.unit === "ml" ? "ml" : "g";
  const id =
    typeof value.id === "string" && value.id.trim()
      ? value.id.trim()
      : `${foodId}-${unit}`;
  return { id, foodId, quantity, unit };
};

const normalizeComponentSnapshot = (
  value: unknown,
): RecipeComponentSnapshot | null => {
  if (!isRecord(value)) return null;
  const foodId = optionalText(value.foodId);
  if (!foodId) return null;
  if (
    !isValidMacro(value.energy) ||
    !isValidMacro(value.protein) ||
    !isValidMacro(value.carbohydrate) ||
    !isValidMacro(value.fat)
  ) {
    return null;
  }
  return snapshotFromResolved({
    foodId,
    name: optionalText(value.name) ?? foodId,
    name_en: optionalText(value.name_en),
    name_ar: optionalText(value.name_ar),
    aliases: Array.isArray(value.aliases)
      ? value.aliases.filter((x): x is string => typeof x === "string")
      : undefined,
    energy: value.energy,
    protein: value.protein,
    carbohydrate: value.carbohydrate,
    fat: value.fat,
    categoryId:
      typeof value.categoryId === "number" && Number.isFinite(value.categoryId)
        ? value.categoryId
        : undefined,
    category: optionalText(value.category),
    category_ar: optionalText(value.category_ar),
    image: optionalText(value.image),
  });
};

const normalizeMacroValues = (value: unknown): MacroValues | null => {
  if (!isRecord(value)) return null;
  if (
    !isValidMacro(value.energy) ||
    !isValidMacro(value.protein) ||
    !isValidMacro(value.carbohydrate) ||
    !isValidMacro(value.fat)
  ) {
    return null;
  }
  return {
    energy: value.energy,
    protein: value.protein,
    carbohydrate: value.carbohydrate,
    fat: value.fat,
  };
};

const normalizeMacroSnapshot = (
  value: unknown,
): RecipeMacroSnapshot | null => {
  if (!isRecord(value)) return null;
  const totals = normalizeMacroValues(value.totals);
  const perServing = normalizeMacroValues(value.perServing);
  if (!totals || !perServing) return null;
  if (
    !isValidMacro(value.servings) ||
    value.servings <= 0 ||
    !isValidMacro(value.totalVolumeMl) ||
    !isValidMacro(value.perServingVolumeMl)
  ) {
    return null;
  }
  return {
    totals,
    perServing,
    per100ml: normalizeMacroValues(value.per100ml),
    servings: value.servings,
    totalVolumeMl: value.totalVolumeMl,
    perServingVolumeMl: value.perServingVolumeMl,
  };
};

const normalizeRecipe = (value: unknown): CustomRecipe | null => {
  if (!isRecord(value)) return null;
  const id = optionalText(value.id);
  if (!id) return null;
  const type: RecipeType | null =
    value.type === "food" || value.type === "drink"
      ? value.type
      : id.startsWith("custom-drink-")
        ? "drink"
        : id.startsWith("custom-meal-")
          ? "food"
          : null;
  if (!type) return null;
  const name = optionalText(value.name);
  if (!name) return null;
  const rawComponents = Array.isArray(value.components) ? value.components : [];
  const components = rawComponents
    .map(normalizeComponent)
    .filter((item): item is RecipeComponent => item !== null);
  if (components.length === 0) return null;
  const macroSnapshot = normalizeMacroSnapshot(value.macroSnapshot);
  if (!macroSnapshot) return null;
  const componentSnapshots = Array.isArray(value.componentSnapshots)
    ? value.componentSnapshots
        .map(normalizeComponentSnapshot)
        .filter((item): item is RecipeComponentSnapshot => item !== null)
    : [];
  const now = Date.now();
  const createdAt = finiteNonNegative(value.createdAt) || now;
  const updatedAt = finiteNonNegative(value.updatedAt) || createdAt;
  const volumeMl = positiveFinite(value.volumeMl) ?? undefined;
  return {
    version: 1,
    id,
    type,
    name,
    servings: macroSnapshot.servings,
    components,
    ...(volumeMl ? { volumeMl } : {}),
    macroSnapshot,
    componentSnapshots,
    createdAt,
    updatedAt,
  };
};

const normalizeRecipeList = (value: unknown): CustomRecipe[] => {
  const rawRecipes = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.recipes)
      ? value.recipes
      : [];
  const byId = new Map<string, CustomRecipe>();
  for (const raw of rawRecipes) {
    const recipe = normalizeRecipe(raw);
    if (!recipe) continue;
    const existing = byId.get(recipe.id);
    if (!existing || recipe.updatedAt >= existing.updatedAt) {
      byId.set(recipe.id, recipe);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MAX_CUSTOM_RECIPES);
};

export const readCustomRecipes = (): RecipeStoreReadResult => {
  try {
    const raw = Storage.getItem(CUSTOM_RECIPES_STORAGE_KEY);
    if (!raw) return { recipes: [], failed: 0 };
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) && !isRecord(parsed)) {
      return { recipes: [], failed: 1, error: "corrupt_custom_recipes_store" };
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

const writeCustomRecipes = (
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
): CustomRecipe | undefined => getCustomRecipes().find((recipe) => recipe.id === id);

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

const multiply = (macros: MacroValues, factor: number): MacroValues => ({
  energy: round(macros.energy * factor),
  protein: round(macros.protein * factor),
  carbohydrate: round(macros.carbohydrate * factor),
  fat: round(macros.fat * factor),
});

const divide = (macros: MacroValues, divisor: number): MacroValues => ({
  energy: round(macros.energy / divisor),
  protein: round(macros.protein / divisor),
  carbohydrate: round(macros.carbohydrate / divisor),
  fat: round(macros.fat / divisor),
});

const calculateVolume = (
  type: RecipeType,
  components: RecipeComponent[],
  explicitVolume: number | undefined,
): number => {
  const validExplicit = positiveFinite(explicitVolume);
  if (type === "drink") {
    if (validExplicit !== null) return round(validExplicit);
    return round(
      components.reduce((sum, component) => sum + component.quantity, 0),
    );
  }
  return validExplicit !== null ? round(validExplicit) : 0;
};

const macrosEqual = (a: MacroValues, b: MacroValues): boolean =>
  Math.abs(a.energy - b.energy) <= EPSILON &&
  Math.abs(a.protein - b.protein) <= EPSILON &&
  Math.abs(a.carbohydrate - b.carbohydrate) <= EPSILON &&
  Math.abs(a.fat - b.fat) <= EPSILON;

export const evaluateRecipeLive = async (
  recipe: Pick<
    CustomRecipe,
    "type" | "servings" | "components" | "volumeMl" | "componentSnapshots"
  >,
  resolver: RecipeFoodResolver = resolveRecipeCatalogFood,
): Promise<LiveRecipeEvaluation> => {
  const resolved = new Map<string, ResolvedRecipeFood>();
  const missingComponentIds: string[] = [];
  const changedComponentIds: string[] = [];
  const snapshotsByFood = new Map<string, RecipeComponentSnapshot>();
  for (const snapshot of recipe.componentSnapshots) {
    if (!snapshotsByFood.has(snapshot.foodId)) {
      snapshotsByFood.set(snapshot.foodId, snapshot);
    }
  }
  const seenResolved = new Set<string>();

  for (const component of recipe.components) {
    let food: ResolvedRecipeFood | null | undefined = resolved.get(
      component.foodId,
    );
    if (!food) {
      try {
        food = await resolver(component.foodId);
      } catch {
        food = null;
      }
    }
    if (!food) {
      if (!missingComponentIds.includes(component.foodId)) {
        missingComponentIds.push(component.foodId);
      }
      continue;
    }
    const validMacros =
      isValidMacro(food.energy) &&
      isValidMacro(food.protein) &&
      isValidMacro(food.carbohydrate) &&
      isValidMacro(food.fat);
    if (!validMacros) {
      if (!missingComponentIds.includes(component.foodId)) {
        missingComponentIds.push(component.foodId);
      }
      continue;
    }
    const normalizedFood: ResolvedRecipeFood = {
      ...food,
      foodId: food.foodId || component.foodId,
      energy: food.energy,
      protein: food.protein,
      carbohydrate: food.carbohydrate,
      fat: food.fat,
    };
    resolved.set(component.foodId, normalizedFood);
    if (!seenResolved.has(component.foodId)) {
      seenResolved.add(component.foodId);
      const snapshot = snapshotsByFood.get(component.foodId);
      if (!snapshot) {
        changedComponentIds.push(component.foodId);
      } else if (
        Math.abs(snapshot.energy - normalizedFood.energy) > EPSILON ||
        Math.abs(snapshot.protein - normalizedFood.protein) > EPSILON ||
        Math.abs(snapshot.carbohydrate - normalizedFood.carbohydrate) >
          EPSILON ||
        Math.abs(snapshot.fat - normalizedFood.fat) > EPSILON
      ) {
        changedComponentIds.push(component.foodId);
      }
    }
  }

  const servings = positiveFinite(recipe.servings) ?? 1;
  const volumeMl = calculateVolume(recipe.type, recipe.components, recipe.volumeMl);
  if (missingComponentIds.length > 0 || resolved.size === 0) {
    return {
      resolved,
      missingComponentIds,
      changedComponentIds,
      hasMissing: true,
      hasDrift: changedComponentIds.length > 0,
      totals: null,
      perServing: null,
      per100ml: null,
      totalVolumeMl: volumeMl,
      perServingVolumeMl: round(volumeMl / servings),
      complete: false,
    };
  }

  let totals: MacroValues = {
    energy: 0,
    protein: 0,
    carbohydrate: 0,
    fat: 0,
  };
  for (const component of recipe.components) {
    const food = resolved.get(component.foodId);
    if (!food) {
      return {
        resolved,
        missingComponentIds,
        changedComponentIds,
        hasMissing: true,
        hasDrift: changedComponentIds.length > 0,
        totals: null,
        perServing: null,
        per100ml: null,
        totalVolumeMl: volumeMl,
        perServingVolumeMl: round(volumeMl / servings),
        complete: false,
      };
    }
    const factor = component.quantity / 100;
    totals = {
      energy: totals.energy + food.energy * factor,
      protein: totals.protein + food.protein * factor,
      carbohydrate: totals.carbohydrate + food.carbohydrate * factor,
      fat: totals.fat + food.fat * factor,
    };
  }
  totals = {
    energy: round(totals.energy),
    protein: round(totals.protein),
    carbohydrate: round(totals.carbohydrate),
    fat: round(totals.fat),
  };
  const perServing = divide(totals, servings);
  const per100ml =
    recipe.type === "drink" && volumeMl > 0
      ? multiply(totals, 100 / volumeMl)
      : null;

  return {
    resolved,
    missingComponentIds,
    changedComponentIds,
    hasMissing: false,
    hasDrift: changedComponentIds.length > 0,
    totals,
    perServing,
    per100ml,
    totalVolumeMl: volumeMl,
    perServingVolumeMl: round(volumeMl / servings),
    complete: true,
  };
};

export type RecipeCreateInput = {
  type: RecipeType;
  name: string;
  servings?: number;
  volumeMl?: number;
  components: Array<{
    id?: string;
    foodId: string;
    quantity: number;
    unit?: RecipeUnit;
  }>;
};

export type RecipeMutationOutcome =
  | { ok: true; recipe: CustomRecipe }
  | { ok: false; error: string; failed: number };

const generateRecipeId = (type: RecipeType, now: number): string =>
  `${type === "drink" ? "custom-drink" : "custom-meal"}-${now.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;

const buildRecipeFromInput = async ({
  id,
  input,
  createdAt,
  now,
  resolver,
}: {
  id: string;
  input: RecipeCreateInput;
  createdAt: number;
  now: number;
  resolver: RecipeFoodResolver;
}): Promise<RecipeMutationOutcome> => {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "name_required", failed: 0 };
  if (!Array.isArray(input.components) || input.components.length === 0) {
    return { ok: false, error: "no_components", failed: 0 };
  }
  const servings = input.servings === undefined ? 1 : positiveFinite(input.servings);
  if (servings === null) {
    return { ok: false, error: "invalid_servings", failed: 0 };
  }
  if (
    input.volumeMl !== undefined &&
    (typeof input.volumeMl !== "number" ||
      !Number.isFinite(input.volumeMl) ||
      input.volumeMl <= 0)
  ) {
    return { ok: false, error: "invalid_volume", failed: 0 };
  }
  const components: RecipeComponent[] = [];
  for (let index = 0; index < input.components.length; index += 1) {
    const raw = input.components[index]!;
    const foodId = typeof raw.foodId === "string" ? raw.foodId.trim() : "";
    if (!foodId) return { ok: false, error: "missing_component", failed: 0 };
    const quantity = positiveFinite(raw.quantity);
    if (quantity === null) {
      return { ok: false, error: "invalid_quantity", failed: 0 };
    }
    const unit: RecipeUnit = raw.unit === "ml" ? "ml" : "g";
    components.push({
      id:
        typeof raw.id === "string" && raw.id.trim()
          ? raw.id.trim()
          : `${foodId}-${index}-${unit}`,
      foodId,
      quantity,
      unit,
    });
  }

  const resolvedSnapshots = new Map<string, RecipeComponentSnapshot>();
  for (const component of components) {
    if (resolvedSnapshots.has(component.foodId)) continue;
    let food: ResolvedRecipeFood | null | undefined;
    try {
      food = await resolver(component.foodId);
    } catch {
      food = null;
    }
    if (
      !food ||
      !isValidMacro(food.energy) ||
      !isValidMacro(food.protein) ||
      !isValidMacro(food.carbohydrate) ||
      !isValidMacro(food.fat)
    ) {
      return { ok: false, error: "missing_component_macros", failed: 0 };
    }
    resolvedSnapshots.set(component.foodId, snapshotFromResolved(food));
  }

  const volumeMl = calculateVolume(input.type, components, input.volumeMl);
  let totals: MacroValues = {
    energy: 0,
    protein: 0,
    carbohydrate: 0,
    fat: 0,
  };
  for (const component of components) {
    const snapshot = resolvedSnapshots.get(component.foodId)!;
    const factor = component.quantity / 100;
    totals = {
      energy: totals.energy + snapshot.energy * factor,
      protein: totals.protein + snapshot.protein * factor,
      carbohydrate: totals.carbohydrate + snapshot.carbohydrate * factor,
      fat: totals.fat + snapshot.fat * factor,
    };
  }
  totals = {
    energy: round(totals.energy),
    protein: round(totals.protein),
    carbohydrate: round(totals.carbohydrate),
    fat: round(totals.fat),
  };
  const perServing = divide(totals, servings);
  const per100ml =
    input.type === "drink" && volumeMl > 0
      ? multiply(totals, 100 / volumeMl)
      : null;

  const recipe: CustomRecipe = {
    version: 1,
    id,
    type: input.type,
    name,
    servings,
    components,
    ...(input.volumeMl !== undefined ? { volumeMl: input.volumeMl } : {}),
    macroSnapshot: {
      totals,
      perServing,
      per100ml,
      servings,
      totalVolumeMl: volumeMl,
      perServingVolumeMl: round(volumeMl / servings),
    },
    componentSnapshots: Array.from(resolvedSnapshots.values()),
    createdAt,
    updatedAt: now,
  };

  const evaluation = await evaluateRecipeLive(recipe, resolver);
  if (evaluation.hasMissing || !evaluation.complete) {
    return { ok: false, error: "missing_component_macros", failed: 0 };
  }
  return { ok: true, recipe };
};

export const createCustomRecipe = async (
  input: RecipeCreateInput,
  options: { resolver?: RecipeFoodResolver; now?: number } = {},
): Promise<RecipeMutationOutcome> => {
  const now = options.now ?? Date.now();
  const type: RecipeType = input.type === "drink" ? "drink" : "food";
  const id = generateRecipeId(type, now);
  const built = await buildRecipeFromInput({
    id,
    input: { ...input, type },
    createdAt: now,
    now,
    resolver: options.resolver ?? resolveRecipeCatalogFood,
  });
  if (!built.ok) return built;
  const read = readCustomRecipes();
  if (read.failed > 0) {
    return {
      ok: false,
      error: read.error ?? "custom_recipes_read_failed",
      failed: read.failed,
    };
  }
  const write = writeCustomRecipes([built.recipe, ...read.recipes]);
  if (!write.ok) {
    return {
      ok: false,
      error: write.error ?? "custom_recipes_write_failed",
      failed: write.failed,
    };
  }
  saveRecipeAsFavorite(built.recipe);
  return { ok: true, recipe: built.recipe };
};

export const updateCustomRecipe = async (
  id: string,
  input: RecipeCreateInput,
  options: { resolver?: RecipeFoodResolver; now?: number } = {},
): Promise<RecipeMutationOutcome> => {
  const read = readCustomRecipes();
  if (read.failed > 0) {
    return {
      ok: false,
      error: read.error ?? "custom_recipes_read_failed",
      failed: read.failed,
    };
  }
  const existing = read.recipes.find((recipe) => recipe.id === id);
  if (!existing) {
    return { ok: false, error: "recipe_not_found", failed: 0 };
  }
  const now = options.now ?? Date.now();
  const built = await buildRecipeFromInput({
    id,
    input: { ...input, type: existing.type },
    createdAt: existing.createdAt,
    now,
    resolver: options.resolver ?? resolveRecipeCatalogFood,
  });
  if (!built.ok) return built;
  const write = writeCustomRecipes(
    read.recipes.map((recipe) => (recipe.id === id ? built.recipe : recipe)),
  );
  if (!write.ok) {
    return {
      ok: false,
      error: write.error ?? "custom_recipes_write_failed",
      failed: write.failed,
    };
  }
  saveRecipeAsFavorite(built.recipe);
  return { ok: true, recipe: built.recipe };
};

export const duplicateCustomRecipe = (
  id: string,
  name: string,
  options: { now?: number } = {},
): RecipeMutationOutcome => {
  const read = readCustomRecipes();
  if (read.failed > 0) {
    return {
      ok: false,
      error: read.error ?? "custom_recipes_read_failed",
      failed: read.failed,
    };
  }
  const existing = read.recipes.find((recipe) => recipe.id === id);
  if (!existing) {
    return { ok: false, error: "recipe_not_found", failed: 0 };
  }
  const now = options.now ?? Date.now();
  const copyId = generateRecipeId(existing.type, now);
  const copy: CustomRecipe = {
    ...existing,
    id: copyId,
    name: name.trim() || existing.name,
    createdAt: now,
    updatedAt: now,
    components: existing.components.map((component, index) => ({
      ...component,
      id: `${component.foodId}-${index}-${component.unit}`,
    })),
    componentSnapshots: [...existing.componentSnapshots],
    macroSnapshot: {
      ...existing.macroSnapshot,
      totals: { ...existing.macroSnapshot.totals },
      perServing: { ...existing.macroSnapshot.perServing },
      per100ml: existing.macroSnapshot.per100ml
        ? { ...existing.macroSnapshot.per100ml }
        : null,
    },
  };
  const write = writeCustomRecipes([copy, ...read.recipes]);
  if (!write.ok) {
    return {
      ok: false,
      error: write.error ?? "custom_recipes_write_failed",
      failed: write.failed,
    };
  }
  saveRecipeAsFavorite(copy);
  return { ok: true, recipe: copy };
};

export const deleteCustomRecipe = (
  id: string,
): { ok: boolean; failed: number; error?: string } => {
  const read = readCustomRecipes();
  if (read.failed > 0) {
    return { ok: false, failed: read.failed, error: read.error };
  }
  const existing = read.recipes.find((recipe) => recipe.id === id);
  if (!existing) return { ok: true, failed: 0 };
  const write = writeCustomRecipes(
    read.recipes.filter((recipe) => recipe.id !== id),
  );
  if (!write.ok) return { ok: false, failed: write.failed, error: write.error };
  return { ok: true, failed: 0 };
};

export const syncCustomRecipeWithLive = async (
  id: string,
  options: { resolver?: RecipeFoodResolver; now?: number } = {},
): Promise<RecipeMutationOutcome> => {
  const read = readCustomRecipes();
  if (read.failed > 0) {
    return {
      ok: false,
      error: read.error ?? "custom_recipes_read_failed",
      failed: read.failed,
    };
  }
  const recipe = read.recipes.find((entry) => entry.id === id);
  if (!recipe) return { ok: false, error: "recipe_not_found", failed: 0 };
  const resolver = options.resolver ?? resolveRecipeCatalogFood;
  const evaluation = await evaluateRecipeLive(recipe, resolver);
  if (evaluation.hasMissing || !evaluation.complete || !evaluation.totals || !evaluation.perServing) {
    return { ok: false, error: "missing_component_macros", failed: 0 };
  }
  const now = options.now ?? Date.now();
  const componentSnapshots = recipe.components.map((component) => {
    const resolved = evaluation.resolved.get(component.foodId)!;
    return snapshotFromResolved(resolved);
  });
  const synced: CustomRecipe = {
    ...recipe,
    components: recipe.components.map((component, index) => ({
      ...component,
      id: component.id || `${component.foodId}-${index}-${component.unit}`,
    })),
    componentSnapshots: Array.from(
      new Map(componentSnapshots.map((item) => [item.foodId, item])).values(),
    ),
    macroSnapshot: {
      totals: evaluation.totals,
      perServing: evaluation.perServing,
      per100ml: evaluation.per100ml,
      servings: recipe.servings,
      totalVolumeMl: evaluation.totalVolumeMl,
      perServingVolumeMl: evaluation.perServingVolumeMl,
    },
    updatedAt: now,
  };
  const write = writeCustomRecipes(
    read.recipes.map((entry) => (entry.id === id ? synced : entry)),
  );
  if (!write.ok) {
    return {
      ok: false,
      error: write.error ?? "custom_recipes_write_failed",
      failed: write.failed,
    };
  }
  saveRecipeAsFavorite(synced);
  return { ok: true, recipe: synced };
};

export const swapRecipeComponent = async (
  id: string,
  componentId: string,
  replacement: { foodId: string; quantity?: number; unit?: RecipeUnit },
  options: { resolver?: RecipeFoodResolver; now?: number } = {},
): Promise<RecipeMutationOutcome> => {
  const read = readCustomRecipes();
  if (read.failed > 0) {
    return {
      ok: false,
      error: read.error ?? "custom_recipes_read_failed",
      failed: read.failed,
    };
  }
  const existing = read.recipes.find((recipe) => recipe.id === id);
  if (!existing) return { ok: false, error: "recipe_not_found", failed: 0 };
  const resolver = options.resolver ?? resolveRecipeCatalogFood;
  let replacementFood: ResolvedRecipeFood | null | undefined;
  try {
    replacementFood = await resolver(replacement.foodId);
  } catch {
    replacementFood = null;
  }
  if (
    !replacementFood ||
    !isValidMacro(replacementFood.energy) ||
    !isValidMacro(replacementFood.protein) ||
    !isValidMacro(replacementFood.carbohydrate) ||
    !isValidMacro(replacementFood.fat)
  ) {
    return { ok: false, error: "missing_component_macros", failed: 0 };
  }
  let matched = false;
  const components = existing.components.map((component) => {
    if (component.id !== componentId && component.foodId !== componentId) {
      return component;
    }
    matched = true;
    const quantity =
      replacement.quantity === undefined
        ? component.quantity
        : positiveFinite(replacement.quantity);
    if (quantity === null) return component;
    return {
      ...component,
      id: component.id,
      foodId: replacement.foodId,
      quantity,
      unit: replacement.unit ?? component.unit,
    };
  });
  if (!matched) return { ok: false, error: "component_not_found", failed: 0 };
  if (components.some((component) => positiveFinite(component.quantity) === null)) {
    return { ok: false, error: "invalid_quantity", failed: 0 };
  }
  const now = options.now ?? Date.now();
  const built = await buildRecipeFromInput({
    id: existing.id,
    input: {
      type: existing.type,
      name: existing.name,
      servings: existing.servings,
      ...(existing.volumeMl !== undefined
        ? { volumeMl: existing.volumeMl }
        : {}),
      components,
    },
    createdAt: existing.createdAt,
    now,
    resolver,
  });
  if (!built.ok) return built;
  const write = writeCustomRecipes(
    read.recipes.map((entry) => (entry.id === id ? built.recipe : entry)),
  );
  if (!write.ok) {
    return {
      ok: false,
      error: write.error ?? "custom_recipes_write_failed",
      failed: write.failed,
    };
  }
  saveRecipeAsFavorite(built.recipe);
  return { ok: true, recipe: built.recipe };
};

export const saveRecipeAsFavorite = (recipe: CustomRecipe): void => {
  const perServing = recipe.macroSnapshot.perServing;
  addFavorite(
    recipe.type,
    {
      id: recipe.id,
      name: recipe.name,
      name_en: recipe.name,
      name_ar: recipe.name,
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
  if (
    !isValidMacro(perServing.energy) ||
    !isValidMacro(perServing.protein) ||
    !isValidMacro(perServing.carbohydrate) ||
    !isValidMacro(perServing.fat)
  ) {
    return null;
  }
  return {
    id: recipe.id,
    multiplier: 1,
    name: recipe.name,
    name_en: recipe.name,
    name_ar: recipe.name,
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
    foods: Array<{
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
    }>;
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

export const replaceCustomRecipesForRestore = (
  incoming: CustomRecipe[],
): { restored: number; skipped: number; failed: number; error?: string } => {
  try {
    const read = readCustomRecipes();
    if (read.failed > 0) {
      return { restored: 0, skipped: 0, failed: read.failed, error: read.error };
    }
    const existingIds = new Set(read.recipes.map((recipe) => recipe.id));
    const additions: CustomRecipe[] = [];
    let skipped = 0;
    for (const raw of incoming) {
      const normalized = normalizeRecipe(raw);
      if (!normalized) {
        skipped += 1;
        continue;
      }
      if (existingIds.has(normalized.id)) {
        skipped += 1;
        continue;
      }
      existingIds.add(normalized.id);
      additions.push(normalized);
    }
    if (additions.length === 0) return { restored: 0, skipped, failed: 0 };
    const write = writeCustomRecipes([...additions, ...read.recipes]);
    if (!write.ok) {
      return {
        restored: 0,
        skipped,
        failed: write.failed,
        error: write.error,
      };
    }
    return { restored: additions.length, skipped, failed: 0 };
  } catch (error) {
    return {
      restored: 0,
      skipped: 0,
      failed: 1,
      error:
        error instanceof Error ? error.message : "custom_recipes_restore_failed",
    };
  }
};

export const clearCustomRecipesDetailed = (): { deleted: number; failed: number; error?: string } => {
  try {
    const existing = readCustomRecipes();
    Storage.removeItem(CUSTOM_RECIPES_STORAGE_KEY);
    emitRecipesChange();
    return { deleted: existing.recipes.length > 0 ? existing.recipes.length : 1, failed: 0 };
  } catch (error) {
    return {
      deleted: 0,
      failed: 1,
      error: error instanceof Error ? error.message : "custom_recipes_clear_failed",
    };
  }
};

export const clearCustomRecipes = (): void => {
  clearCustomRecipesDetailed();
};
