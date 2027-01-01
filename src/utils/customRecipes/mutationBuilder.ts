import {
  calculateRecipeVolume,
  computeRecipePer100ml,
  divideMacros,
  evaluateRecipeLive,
} from "./evaluation";
import { isMacroRecord, optionalText, positiveFinite, roundValue } from "./helpers";
import { snapshotFromResolved } from "./normalization";
import type {
  CustomRecipe,
  MacroValues,
  RecipeCatalogMetadata,
  RecipeComponent,
  RecipeComponentSnapshot,
  RecipeCreateInput,
  RecipeFoodResolver,
  RecipeMutationOutcome,
  RecipeType,
  RecipeUnit,
  ResolvedRecipeFood,
} from "./types";

export const mutationFailure = (
  error: string,
  failed = 0,
): RecipeMutationOutcome => ({ ok: false, error, failed });

const buildFailureOutcome = ({
  failed,
  error,
  fallbackError,
}: {
  failed: number;
  error?: string;
  fallbackError: string;
}): RecipeMutationOutcome => ({
  ok: false,
  error: error ?? fallbackError,
  failed,
});

const resultFailed = (result: { ok?: boolean; failed: number }): boolean =>
  result.ok === undefined ? result.failed > 0 : !result.ok;

export const failureOutcome = ({
  result,
  fallbackError,
}: {
  result: { ok?: boolean; failed: number; error?: string };
  fallbackError: string;
}): RecipeMutationOutcome | null => {
  if (!resultFailed(result)) return null;
  return buildFailureOutcome({
    failed: result.failed,
    error: result.error,
    fallbackError,
  });
};

export const generateRecipeId = ({
  type,
  now,
}: {
  type: RecipeType;
  now: number;
}): string =>
  `${type === "drink" ? "custom-drink" : "custom-meal"}-${now.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 8)}`;

const hasValidOptionalVolume = (value: unknown): boolean => {
  if (value === undefined) return true;
  if (typeof value !== "number") return false;
  if (!Number.isFinite(value)) return false;
  return value > 0;
};

interface RecipeHeader {
  name: string;
  servings: number;
}

type HeaderValidation =
  | { ok: true; header: RecipeHeader }
  | { ok: false; error: string };

const validateRecipeHeader = (input: RecipeCreateInput): HeaderValidation => {
  const name = input.name.trim();
  if (!name) return { ok: false, error: "name_required" };
  if (!Array.isArray(input.components)) {
    return { ok: false, error: "no_components" };
  }
  if (input.components.length === 0) {
    return { ok: false, error: "no_components" };
  }
  const servings =
    input.servings === undefined ? 1 : positiveFinite(input.servings);
  if (servings === null) {
    return { ok: false, error: "invalid_servings" };
  }
  if (!hasValidOptionalVolume(input.volumeMl)) {
    return { ok: false, error: "invalid_volume" };
  }
  return { ok: true, header: { name, servings } };
};

const resolveRecipeUnit = (value: unknown): RecipeUnit =>
  value === "ml" ? "ml" : "g";

const resolveComponentId = ({
  rawId,
  foodId,
  index,
  unit,
}: {
  rawId: unknown;
  foodId: string;
  index: number;
  unit: RecipeUnit;
}): string => optionalText(rawId) ?? `${foodId}-${index}-${unit}`;

type ComponentsValidation =
  | { ok: true; components: RecipeComponent[] }
  | { ok: false; error: string };

const buildRecipeComponents = (
  rawComponents: RecipeCreateInput["components"],
): ComponentsValidation => {
  const components: RecipeComponent[] = [];
  for (let index = 0; index < rawComponents.length; index += 1) {
    const raw = rawComponents[index]!;
    const foodId = typeof raw.foodId === "string" ? raw.foodId.trim() : "";
    if (!foodId) return { ok: false, error: "missing_component" };
    const quantity = positiveFinite(raw.quantity);
    if (quantity === null) {
      return { ok: false, error: "invalid_quantity" };
    }
    const unit = resolveRecipeUnit(raw.unit);
    components.push({
      id: resolveComponentId({ rawId: raw.id, foodId, index, unit }),
      foodId,
      quantity,
      unit,
    });
  }
  return { ok: true, components };
};

type SnapshotsResolution =
  | { ok: true; snapshots: Map<string, RecipeComponentSnapshot> }
  | { ok: false; error: string };

const resolveComponentSnapshots = async ({
  components,
  resolver,
}: {
  components: RecipeComponent[];
  resolver: RecipeFoodResolver;
}): Promise<SnapshotsResolution> => {
  const snapshots = new Map<string, RecipeComponentSnapshot>();
  for (const component of components) {
    if (snapshots.has(component.foodId)) continue;
    let food: ResolvedRecipeFood | null | undefined;
    try {
      food = await resolver(component.foodId);
    } catch {
      food = null;
    }
    if (!food) return { ok: false, error: "missing_component_macros" };
    if (!isMacroRecord(food)) {
      return { ok: false, error: "missing_component_macros" };
    }
    snapshots.set(component.foodId, snapshotFromResolved(food));
  }
  return { ok: true, snapshots };
};

const computeTotalsFromSnapshots = ({
  components,
  snapshots,
}: {
  components: RecipeComponent[];
  snapshots: Map<string, RecipeComponentSnapshot>;
}): MacroValues => {
  let energy = 0;
  let protein = 0;
  let carbohydrate = 0;
  let fat = 0;
  for (const component of components) {
    const snapshot = snapshots.get(component.foodId)!;
    const factor = component.quantity / 100;
    energy += snapshot.energy * factor;
    protein += snapshot.protein * factor;
    carbohydrate += snapshot.carbohydrate * factor;
    fat += snapshot.fat * factor;
  }
  return {
    energy: roundValue({ value: energy }),
    protein: roundValue({ value: protein }),
    carbohydrate: roundValue({ value: carbohydrate }),
    fat: roundValue({ value: fat }),
  };
};

const buildRecipeMacroSnapshot = ({
  type,
  totals,
  servings,
  volumeMl,
}: {
  type: RecipeType;
  totals: MacroValues;
  servings: number;
  volumeMl: number;
}) => ({
  totals,
  perServing: divideMacros({ macros: totals, divisor: servings }),
  per100ml: computeRecipePer100ml({ type, totals, volumeMl }),
  servings,
  totalVolumeMl: volumeMl,
  perServingVolumeMl: roundValue({ value: volumeMl / servings }),
});

const resolveOptionalTextList = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const items = value.filter(
    (item): item is string => typeof item === "string" && item.trim() !== "",
  );
  return items.length > 0 ? items : undefined;
};

const optionalTextEntry = <K extends string>(
  key: K,
  value: string | undefined,
): Partial<Record<K, string>> =>
  optionalText(value) ? ({ [key]: value } as Partial<Record<K, string>>) : {};

const optionalListEntry = <K extends string>(
  key: K,
  value: unknown,
): Partial<Record<K, string[]>> => {
  if (!resolveOptionalTextList(value)) return {};
  return { [key]: value } as Partial<Record<K, string[]>>;
};

const variantOfEntry = (
  value: string | null | undefined,
): Pick<RecipeCatalogMetadata, "variant_of"> => {
  if (value === null) return { variant_of: null };
  if (optionalText(value)) return { variant_of: value };
  return {};
};

export const resolveRecipeCatalogMetadata = (
  input: RecipeCreateInput,
): RecipeCatalogMetadata => ({
  ...optionalTextEntry("name_en", input.name_en),
  ...optionalTextEntry("name_ar", input.name_ar),
  ...optionalListEntry("aliases", input.aliases),
  ...optionalTextEntry("canonical_key", input.canonical_key),
  ...optionalTextEntry("dish_family_key", input.dish_family_key),
  ...variantOfEntry(input.variant_of),
  ...optionalListEntry("regions", input.regions),
});

const buildCustomRecipeRecord = ({
  id,
  input,
  header,
  createdAt,
  now,
  components,
  snapshots,
}: {
  id: string;
  input: RecipeCreateInput;
  header: RecipeHeader;
  createdAt: number;
  now: number;
  components: RecipeComponent[];
  snapshots: Map<string, RecipeComponentSnapshot>;
}): CustomRecipe => {
  const volumeMl = calculateRecipeVolume({
    type: input.type,
    components,
    explicitVolume: input.volumeMl,
  });
  const totals = computeTotalsFromSnapshots({ components, snapshots });
  const optionalVolume =
    input.volumeMl !== undefined ? { volumeMl: input.volumeMl } : {};
  return {
    version: 1,
    id,
    type: input.type,
    name: header.name,
    servings: header.servings,
    components,
    ...optionalVolume,
    ...resolveRecipeCatalogMetadata(input),
    macroSnapshot: buildRecipeMacroSnapshot({
      type: input.type,
      totals,
      servings: header.servings,
      volumeMl,
    }),
    componentSnapshots: Array.from(snapshots.values()),
    createdAt,
    updatedAt: now,
  };
};

export const buildRecipeFromInput = async ({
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
  const header = validateRecipeHeader(input);
  if (!header.ok) return mutationFailure(header.error);
  const componentsResult = buildRecipeComponents(input.components);
  if (!componentsResult.ok) return mutationFailure(componentsResult.error);
  const snapshotsResult = await resolveComponentSnapshots({
    components: componentsResult.components,
    resolver,
  });
  if (!snapshotsResult.ok) return mutationFailure(snapshotsResult.error);
  const recipe = buildCustomRecipeRecord({
    id,
    input,
    header: header.header,
    createdAt,
    now,
    components: componentsResult.components,
    snapshots: snapshotsResult.snapshots,
  });
  const evaluation = await evaluateRecipeLive(recipe, resolver);
  if (evaluation.hasMissing) return mutationFailure("missing_component_macros");
  if (!evaluation.complete) return mutationFailure("missing_component_macros");
  return { ok: true, recipe };
};
