import {
  finiteNonNegative,
  isMacroRecord,
  isMacroSnapshotRecord,
  isRecord,
  optionalText,
  positiveFinite,
} from "./helpers";
import {
  MAX_CUSTOM_RECIPES,
  type CustomRecipe,
  type MacroValues,
  type RecipeCatalogMetadata,
  type RecipeComponent,
  type RecipeComponentSnapshot,
  type RecipeMacroSnapshot,
  type RecipeType,
  type RecipeUnit,
  type ResolvedRecipeFood,
} from "./types";

const snapshotBaseFields = (food: ResolvedRecipeFood) => ({
  foodId: food.foodId,
  name: food.name,
  energy: finiteNonNegative(food.energy),
  protein: finiteNonNegative(food.protein),
  carbohydrate: finiteNonNegative(food.carbohydrate),
  fat: finiteNonNegative(food.fat),
});

const snapshotNameFields = (food: ResolvedRecipeFood) => ({
  ...(food.name_en ? { name_en: food.name_en } : {}),
  ...(food.name_ar ? { name_ar: food.name_ar } : {}),
  ...(food.aliases?.length ? { aliases: food.aliases } : {}),
});

const snapshotClassificationFields = (food: ResolvedRecipeFood) => ({
  ...(food.categoryId !== undefined ? { categoryId: food.categoryId } : {}),
  ...(food.category ? { category: food.category } : {}),
  ...(food.category_ar ? { category_ar: food.category_ar } : {}),
  ...(food.image ? { image: food.image } : {}),
});

export const snapshotFromResolved = (
  food: ResolvedRecipeFood,
): RecipeComponentSnapshot => ({
  ...snapshotBaseFields(food),
  ...snapshotNameFields(food),
  ...snapshotClassificationFields(food),
});

const resolveComponentFoodId = (value: Record<string, unknown>): string => {
  if (typeof value.foodId === "string") return value.foodId.trim();
  if (value.foodId !== undefined) return "";
  if (typeof value.id === "string") return value.id.trim();
  return "";
};

export const normalizeComponent = (value: unknown): RecipeComponent | null => {
  if (!isRecord(value)) return null;
  const foodId = resolveComponentFoodId(value);
  const quantity = positiveFinite(value.quantity);
  if (!foodId) return null;
  if (quantity === null) return null;
  const unit: RecipeUnit = value.unit === "ml" ? "ml" : "g";
  const id = optionalText(value.id) ?? `${foodId}-${unit}`;
  return { id, foodId, quantity, unit };
};

const resolveSnapshotCategoryId = (value: unknown): number | undefined => {
  if (typeof value !== "number") return undefined;
  if (!Number.isFinite(value)) return undefined;
  return value;
};

const resolveSnapshotAliases = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  return value.filter((item): item is string => typeof item === "string");
};

export const normalizeComponentSnapshot = (
  value: unknown,
): RecipeComponentSnapshot | null => {
  if (!isRecord(value)) return null;
  const foodId = optionalText(value.foodId);
  if (!foodId) return null;
  if (!isMacroRecord(value)) return null;
  return snapshotFromResolved({
    foodId,
    name: optionalText(value.name) ?? foodId,
    name_en: optionalText(value.name_en),
    name_ar: optionalText(value.name_ar),
    aliases: resolveSnapshotAliases(value.aliases),
    energy: value.energy,
    protein: value.protein,
    carbohydrate: value.carbohydrate,
    fat: value.fat,
    categoryId: resolveSnapshotCategoryId(value.categoryId),
    category: optionalText(value.category),
    category_ar: optionalText(value.category_ar),
    image: optionalText(value.image),
  });
};

export const normalizeMacroValues = (
  value: unknown,
): MacroValues | null => {
  if (!isMacroRecord(value)) return null;
  return {
    energy: value.energy,
    protein: value.protein,
    carbohydrate: value.carbohydrate,
    fat: value.fat,
  };
};

export const normalizeMacroSnapshot = (
  value: unknown,
): RecipeMacroSnapshot | null => {
  if (!isRecord(value)) return null;
  const totals = normalizeMacroValues(value.totals);
  const perServing = normalizeMacroValues(value.perServing);
  if (!totals) return null;
  if (!perServing) return null;
  if (!isMacroSnapshotRecord(value)) return null;
  return {
    totals,
    perServing,
    per100ml: normalizeMacroValues(value.per100ml),
    servings: value.servings,
    totalVolumeMl: value.totalVolumeMl,
    perServingVolumeMl: value.perServingVolumeMl,
  };
};

const resolveRecipeType = (
  value: unknown,
  id: string,
): RecipeType | null => {
  if (value === "food") return "food";
  if (value === "drink") return "drink";
  if (id.startsWith("custom-drink-")) return "drink";
  if (id.startsWith("custom-meal-")) return "food";
  return null;
};

const normalizeRecipeComponents = (value: unknown): RecipeComponent[] => {
  if (!Array.isArray(value)) return [];
  return value
    .map(normalizeComponent)
    .filter((item): item is RecipeComponent => item !== null);
};

const normalizeRecipeSnapshots = (
  value: unknown,
): RecipeComponentSnapshot[] => {
  if (!Array.isArray(value)) return [];
  return value
    .map(normalizeComponentSnapshot)
    .filter((item): item is RecipeComponentSnapshot => item !== null);
};

interface RecipeIdentity {
  record: Record<string, unknown>;
  id: string;
  type: RecipeType;
  name: string;
}

const resolveRecipeIdentity = (value: unknown): RecipeIdentity | null => {
  if (!isRecord(value)) return null;
  const id = optionalText(value.id);
  if (!id) return null;
  const type = resolveRecipeType(value.type, id);
  if (!type) return null;
  const name = optionalText(value.name);
  if (!name) return null;
  return { record: value, id, type, name };
};

const resolveRecipeTimestamps = (
  record: Record<string, unknown>,
): { createdAt: number; updatedAt: number } => {
  const now = Date.now();
  const rawCreatedAt = finiteNonNegative(record.createdAt);
  const createdAt = rawCreatedAt > 0 ? rawCreatedAt : now;
  const rawUpdatedAt = finiteNonNegative(record.updatedAt);
  const updatedAt = rawUpdatedAt > 0 ? rawUpdatedAt : createdAt;
  return { createdAt, updatedAt };
};

const resolveRecipeAliases = (value: unknown): string[] | undefined =>
  resolveSnapshotAliases(value);

const resolveRecipeRegions = (value: unknown): string[] | undefined =>
  resolveSnapshotAliases(value);

const resolveRecipeVariantOf = (value: unknown): string | null | undefined => {
  if (value === null) return null;
  const text = optionalText(value);
  return text === null ? undefined : text;
};

const resolveRecipeCatalogFields = (
  record: Record<string, unknown>,
): RecipeCatalogMetadata => {
  const name_en = optionalText(record.name_en);
  const name_ar = optionalText(record.name_ar);
  const aliases = resolveRecipeAliases(record.aliases);
  const canonical_key = optionalText(record.canonical_key);
  const dish_family_key = optionalText(record.dish_family_key);
  const variant_of = resolveRecipeVariantOf(record.variant_of);
  const regions = resolveRecipeRegions(record.regions);
  return {
    ...(name_en !== null ? { name_en } : {}),
    ...(name_ar !== null ? { name_ar } : {}),
    ...(aliases ? { aliases } : {}),
    ...(canonical_key !== null ? { canonical_key } : {}),
    ...(dish_family_key !== null ? { dish_family_key } : {}),
    ...(variant_of !== undefined ? { variant_of } : {}),
    ...(regions ? { regions } : {}),
  };
};

export const normalizeRecipe = (value: unknown): CustomRecipe | null => {
  const identity = resolveRecipeIdentity(value);
  if (!identity) return null;
  const { record, id, type, name } = identity;
  const components = normalizeRecipeComponents(record.components);
  if (components.length === 0) return null;
  const macroSnapshot = normalizeMacroSnapshot(record.macroSnapshot);
  if (!macroSnapshot) return null;
  const componentSnapshots = normalizeRecipeSnapshots(
    record.componentSnapshots,
  );
  const { createdAt, updatedAt } = resolveRecipeTimestamps(record);
  const volumeMl = positiveFinite(record.volumeMl) ?? undefined;
  return {
    version: 1,
    id,
    type,
    name,
    servings: macroSnapshot.servings,
    components,
    ...(volumeMl ? { volumeMl } : {}),
    ...resolveRecipeCatalogFields(record),
    macroSnapshot,
    componentSnapshots,
    createdAt,
    updatedAt,
  };
};

export const normalizeRecipeList = (value: unknown): CustomRecipe[] => {
  let rawRecipes: unknown[] = [];
  if (Array.isArray(value)) {
    rawRecipes = value;
  } else if (isRecord(value) && Array.isArray(value.recipes)) {
    rawRecipes = value.recipes;
  }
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
