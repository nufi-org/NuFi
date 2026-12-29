import { evaluateRecipeLive } from "./evaluation";
import { resolveRecipeCatalogFood } from "./catalog";
import { saveRecipeAsFavorite } from "./favorites";
import { isMacroRecord, positiveFinite } from "./helpers";
import { normalizeRecipe, snapshotFromResolved } from "./normalization";
import {
  buildRecipeFromInput,
  generateRecipeId,
  failureOutcome,
  mutationFailure,
} from "./mutationBuilder";
import { readCustomRecipes, writeCustomRecipes } from "./store";
import type {
  CustomRecipe,
  MacroValues,
  RecipeComponent,
  RecipeCreateInput,
  RecipeFoodResolver,
  RecipeMacroSnapshot,
  RecipeMutationOutcome,
  RecipeType,
  RecipeUnit,
  ResolvedRecipeFood,
} from "./types";

const resolveCreateType = (input: {
  type: RecipeType;
}): RecipeType => (input.type === "drink" ? "drink" : "food");

const persistRecipeChange = ({
  recipes,
  recipe,
}: {
  recipes: CustomRecipe[];
  recipe: CustomRecipe;
}): RecipeMutationOutcome => {
  const write = writeCustomRecipes(recipes);
  const writeFailure = failureOutcome({
    result: write,
    fallbackError: "custom_recipes_write_failed",
  });
  if (writeFailure) return writeFailure;
  saveRecipeAsFavorite(recipe);
  return { ok: true, recipe };
};

export const createCustomRecipe = async (
  input: RecipeCreateInput,
  options: { resolver?: RecipeFoodResolver; now?: number } = {},
): Promise<RecipeMutationOutcome> => {
  const now = options.now ?? Date.now();
  const type = resolveCreateType(input);
  const id = generateRecipeId({ type, now });
  const built = await buildRecipeFromInput({
    id,
    input: { ...input, type },
    createdAt: now,
    now,
    resolver: options.resolver ?? resolveRecipeCatalogFood,
  });
  if (!built.ok) return built;
  const read = readCustomRecipes();
  const readFailure = failureOutcome({
    result: read,
    fallbackError: "custom_recipes_read_failed",
  });
  if (readFailure) return readFailure;
  return persistRecipeChange({
    recipes: [built.recipe, ...read.recipes],
    recipe: built.recipe,
  });
};

type ExistingRecipeResult =
  | { ok: true; recipes: CustomRecipe[]; recipe: CustomRecipe }
  | { ok: false; outcome: RecipeMutationOutcome };

const loadExistingRecipe = ({ id }: { id: string }): ExistingRecipeResult => {
  const read = readCustomRecipes();
  const failure = failureOutcome({
    result: read,
    fallbackError: "custom_recipes_read_failed",
  });
  if (failure) return { ok: false, outcome: failure };
  const recipe = read.recipes.find((entry) => entry.id === id);
  if (!recipe) {
    return { ok: false, outcome: mutationFailure("recipe_not_found") };
  }
  return { ok: true, recipes: read.recipes, recipe };
};

export const updateCustomRecipe = async (
  id: string,
  input: RecipeCreateInput,
  options: { resolver?: RecipeFoodResolver; now?: number } = {},
): Promise<RecipeMutationOutcome> => {
  const loaded = loadExistingRecipe({ id });
  if (!loaded.ok) return loaded.outcome;
  const existing = loaded.recipe;
  const now = options.now ?? Date.now();
  const built = await buildRecipeFromInput({
    id,
    input: { ...input, type: existing.type },
    createdAt: existing.createdAt,
    now,
    resolver: options.resolver ?? resolveRecipeCatalogFood,
  });
  if (!built.ok) return built;
  return persistRecipeChange({
    recipes: loaded.recipes.map((recipe) =>
      recipe.id === id ? built.recipe : recipe,
    ),
    recipe: built.recipe,
  });
};

const cloneComponentsForDuplicate = (
  components: RecipeComponent[],
): RecipeComponent[] =>
  components.map((component, index) => ({
    ...component,
    id: `${component.foodId}-${index}-${component.unit}`,
  }));

const cloneMacroSnapshot = (
  macroSnapshot: RecipeMacroSnapshot,
): RecipeMacroSnapshot => ({
  ...macroSnapshot,
  totals: { ...macroSnapshot.totals },
  perServing: { ...macroSnapshot.perServing },
  per100ml: macroSnapshot.per100ml ? { ...macroSnapshot.per100ml } : null,
});

const buildRecipeDuplicate = ({
  existing,
  copyId,
  name,
  now,
}: {
  existing: CustomRecipe;
  copyId: string;
  name: string;
  now: number;
}): CustomRecipe => ({
  ...existing,
  id: copyId,
  name: name.trim() || existing.name,
  createdAt: now,
  updatedAt: now,
  components: cloneComponentsForDuplicate(existing.components),
  componentSnapshots: [...existing.componentSnapshots],
  macroSnapshot: cloneMacroSnapshot(existing.macroSnapshot),
});

export const duplicateCustomRecipe = (
  id: string,
  name: string,
  options: { now?: number } = {},
): RecipeMutationOutcome => {
  const loaded = loadExistingRecipe({ id });
  if (!loaded.ok) return loaded.outcome;
  const existing = loaded.recipe;
  const now = options.now ?? Date.now();
  const copy = buildRecipeDuplicate({
    existing,
    copyId: generateRecipeId({ type: existing.type, now }),
    name,
    now,
  });
  return persistRecipeChange({
    recipes: [copy, ...loaded.recipes],
    recipe: copy,
  });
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

const normalizeSyncedComponents = (
  components: RecipeComponent[],
): RecipeComponent[] =>
  components.map((component, index) => ({
    ...component,
    id: component.id || `${component.foodId}-${index}-${component.unit}`,
  }));

const buildSyncedComponentSnapshots = ({
  recipe,
  resolved,
}: {
  recipe: CustomRecipe;
  resolved: Map<string, ResolvedRecipeFood>;
}): CustomRecipe["componentSnapshots"] => {
  const snapshots = recipe.components.map((component) =>
    snapshotFromResolved(resolved.get(component.foodId)!),
  );
  return Array.from(
    new Map(snapshots.map((item) => [item.foodId, item])).values(),
  );
};

interface SyncedMacroInput {
  totals: MacroValues;
  perServing: MacroValues;
  per100ml: MacroValues | null;
  totalVolumeMl: number;
  perServingVolumeMl: number;
}

const buildSyncedRecipe = ({
  recipe,
  resolved,
  macro,
  now,
}: {
  recipe: CustomRecipe;
  resolved: Map<string, ResolvedRecipeFood>;
  macro: SyncedMacroInput;
  now: number;
}): CustomRecipe => ({
  ...recipe,
  components: normalizeSyncedComponents(recipe.components),
  componentSnapshots: buildSyncedComponentSnapshots({ recipe, resolved }),
  macroSnapshot: {
    totals: macro.totals,
    perServing: macro.perServing,
    per100ml: macro.per100ml,
    servings: recipe.servings,
    totalVolumeMl: macro.totalVolumeMl,
    perServingVolumeMl: macro.perServingVolumeMl,
  },
  updatedAt: now,
});

export const syncCustomRecipeWithLive = async (
  id: string,
  options: { resolver?: RecipeFoodResolver; now?: number } = {},
): Promise<RecipeMutationOutcome> => {
  const loaded = loadExistingRecipe({ id });
  if (!loaded.ok) return loaded.outcome;
  const recipe = loaded.recipe;
  const resolver = options.resolver ?? resolveRecipeCatalogFood;
  const evaluation = await evaluateRecipeLive(recipe, resolver);
  if (evaluation.hasMissing) return mutationFailure("missing_component_macros");
  if (!evaluation.complete) return mutationFailure("missing_component_macros");
  if (!evaluation.totals) return mutationFailure("missing_component_macros");
  if (!evaluation.perServing) {
    return mutationFailure("missing_component_macros");
  }
  const now = options.now ?? Date.now();
  const synced = buildSyncedRecipe({
    recipe,
    resolved: evaluation.resolved,
    macro: {
      totals: evaluation.totals,
      perServing: evaluation.perServing,
      per100ml: evaluation.per100ml,
      totalVolumeMl: evaluation.totalVolumeMl,
      perServingVolumeMl: evaluation.perServingVolumeMl,
    },
    now,
  });
  return persistRecipeChange({
    recipes: loaded.recipes.map((entry) =>
      entry.id === id ? synced : entry,
    ),
    recipe: synced,
  });
};

const resolveReplacementFood = async ({
  foodId,
  resolver,
}: {
  foodId: string;
  resolver: RecipeFoodResolver;
}): Promise<ResolvedRecipeFood | null | undefined> => {
  try {
    return await resolver(foodId);
  } catch {
    return null;
  }
};

const matchesRecipeComponent = ({
  component,
  componentId,
}: {
  component: RecipeComponent;
  componentId: string;
}): boolean =>
  component.id === componentId || component.foodId === componentId;

const applyReplacementToComponents = ({
  components,
  componentId,
  replacement,
}: {
  components: RecipeComponent[];
  componentId: string;
  replacement: { foodId: string; quantity?: number; unit?: RecipeUnit };
}): { components: RecipeComponent[]; matched: boolean } => {
  let matched = false;
  const nextComponents = components.map((component) => {
    if (!matchesRecipeComponent({ component, componentId })) return component;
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
  return { components: nextComponents, matched };
};

const hasInvalidComponentQuantity = (
  components: RecipeComponent[],
): boolean =>
  components.some((component) => positiveFinite(component.quantity) === null);

export const swapRecipeComponent = async (
  id: string,
  componentId: string,
  replacement: { foodId: string; quantity?: number; unit?: RecipeUnit },
  options: { resolver?: RecipeFoodResolver; now?: number } = {},
): Promise<RecipeMutationOutcome> => {
  const loaded = loadExistingRecipe({ id });
  if (!loaded.ok) return loaded.outcome;
  const existing = loaded.recipe;
  const resolver = options.resolver ?? resolveRecipeCatalogFood;
  const replacementFood = await resolveReplacementFood({
    foodId: replacement.foodId,
    resolver,
  });
  if (!isMacroRecord(replacementFood)) {
    return mutationFailure("missing_component_macros");
  }
  const swapped = applyReplacementToComponents({
    components: existing.components,
    componentId,
    replacement,
  });
  if (!swapped.matched) return mutationFailure("component_not_found");
  if (hasInvalidComponentQuantity(swapped.components)) {
    return mutationFailure("invalid_quantity");
  }
  const now = options.now ?? Date.now();
  const optionalVolume =
    existing.volumeMl !== undefined ? { volumeMl: existing.volumeMl } : {};
  const built = await buildRecipeFromInput({
    id: existing.id,
    input: {
      type: existing.type,
      name: existing.name,
      servings: existing.servings,
      ...optionalVolume,
      components: swapped.components,
    },
    createdAt: existing.createdAt,
    now,
    resolver,
  });
  if (!built.ok) return built;
  return persistRecipeChange({
    recipes: loaded.recipes.map((entry) =>
      entry.id === id ? built.recipe : entry,
    ),
    recipe: built.recipe,
  });
};

const collectRestoreAdditions = ({
  incoming,
  existingIds,
}: {
  incoming: CustomRecipe[];
  existingIds: Set<string>;
}): { additions: CustomRecipe[]; skipped: number } => {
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
  return { additions, skipped };
};

export const replaceCustomRecipesForRestore = (
  incoming: CustomRecipe[],
): { restored: number; skipped: number; failed: number; error?: string } => {
  try {
    const read = readCustomRecipes();
    if (read.failed > 0) {
      return {
        restored: 0,
        skipped: 0,
        failed: read.failed,
        error: read.error,
      };
    }
    const existingIds = new Set(read.recipes.map((recipe) => recipe.id));
    const { additions, skipped } = collectRestoreAdditions({
      incoming,
      existingIds,
    });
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
        error instanceof Error
          ? error.message
          : "custom_recipes_restore_failed",
    };
  }
};
