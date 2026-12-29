import type { CatalogPickerFood } from "@/src/components/CatalogPickerModal";
import type {
  CustomRecipe,
  LiveRecipeEvaluation,
  RecipeComponentSnapshot,
  RecipeCreateInput,
  RecipeType,
} from "@/src/utils/customRecipes";
import type { BuilderComponent } from "./types";

export const parsePositive = (value: string): number | null => {
  const parsed = Number(value.replace(",", ".").trim());
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export const formatValue = (value: number): string => {
  if (!Number.isFinite(value)) return "0";
  return Math.round(value * 10) / 10 === Math.round(value)
    ? String(Math.round(value))
    : value.toFixed(1);
};

export const snapshotFromPicker = (
  food: CatalogPickerFood,
): RecipeComponentSnapshot => ({
  foodId: food.id,
  name: food.name_en || food.name_ar || food.id,
  name_en: food.name_en,
  name_ar: food.name_ar,
  aliases: food.aliases,
  energy: food.energy,
  protein: food.protein,
  carbohydrate: food.carbohydrate,
  fat: food.fat,
  categoryId: food.categoryId,
  image: food.image,
});

export const mapRecipeComponents = (
  recipe: CustomRecipe | undefined,
): BuilderComponent[] =>
  (recipe?.components ?? []).map((component, index) => ({
    key: component.id || `${component.foodId}-${index}`,
    foodId: component.foodId,
    quantity: String(component.quantity),
    unit: component.unit,
    snapshot: recipe?.componentSnapshots.find(
      (snapshot) => snapshot.foodId === component.foodId,
    ),
  }));

const isVolumeInvalid = (text: string, parsedVolume: number | null): boolean => {
  if (text.trim().length === 0) return false;
  return parsedVolume === null;
};

const resolveValidationErrorKey = ({
  name,
  components,
  parsedServings,
  volumeInvalid,
  invalidQuantityIndex,
  evaluation,
}: {
  name: string;
  components: BuilderComponent[];
  parsedServings: number | null;
  volumeInvalid: boolean;
  invalidQuantityIndex: number;
  evaluation: LiveRecipeEvaluation | null;
}): string | null => {
  if (!name.trim()) return "favorites.builder.errors.nameRequired";
  if (components.length === 0) return "favorites.builder.errors.noComponents";
  if (parsedServings === null) return "favorites.builder.errors.invalidServings";
  if (volumeInvalid) return "favorites.builder.errors.invalidVolume";
  if (invalidQuantityIndex >= 0) return "favorites.builder.errors.invalidQuantity";
  if (!evaluation) return "favorites.builder.errors.calculating";
  if (evaluation.hasMissing) return "favorites.builder.errors.missingMacros";
  return null;
};

export const deriveBuilderValidation = ({
  name,
  components,
  servingsText,
  volumeText,
  evaluation,
}: {
  name: string;
  components: BuilderComponent[];
  servingsText: string;
  volumeText: string;
  evaluation: LiveRecipeEvaluation | null;
}) => {
  const parsedServings = parsePositive(servingsText);
  const parsedVolume = volumeText.trim() ? parsePositive(volumeText) : null;
  const volumeInvalid = isVolumeInvalid(volumeText, parsedVolume);
  const invalidQuantityIndex = components.findIndex(
    (component) => parsePositive(component.quantity) === null,
  );
  const validationErrorKey = resolveValidationErrorKey({
    name,
    components,
    parsedServings,
    volumeInvalid,
    invalidQuantityIndex,
    evaluation,
  });
  return {
    parsedServings,
    parsedVolume,
    volumeInvalid,
    invalidQuantityIndex,
    validationErrorKey,
  };
};

export const isEvaluationInputValid = ({
  components,
  parsedServings,
  invalidQuantityIndex,
  volumeInvalid,
}: {
  components: BuilderComponent[];
  parsedServings: number | null;
  invalidQuantityIndex: number;
  volumeInvalid: boolean;
}): boolean => {
  if (components.length === 0) return false;
  if (parsedServings === null) return false;
  if (invalidQuantityIndex >= 0) return false;
  return !volumeInvalid;
};

const addSnapshotIfAbsent = (
  map: Map<string, RecipeComponentSnapshot>,
  snapshot: RecipeComponentSnapshot,
): void => {
  if (map.has(snapshot.foodId)) return;
  map.set(snapshot.foodId, snapshot);
};

const collectSnapshotsByFood = (
  savedRecipe: CustomRecipe | undefined,
  components: BuilderComponent[],
): Map<string, RecipeComponentSnapshot> => {
  const map = new Map<string, RecipeComponentSnapshot>();
  for (const snapshot of savedRecipe?.componentSnapshots ?? []) {
    addSnapshotIfAbsent(map, snapshot);
  }
  for (const component of components) {
    if (component.snapshot) addSnapshotIfAbsent(map, component.snapshot);
  }
  return map;
};

export const buildTempRecipe = ({
  recipeType,
  servings,
  volumeMl,
  components,
  savedRecipe,
}: {
  recipeType: RecipeType;
  servings: number;
  volumeMl: number | null;
  components: BuilderComponent[];
  savedRecipe?: CustomRecipe;
}) => ({
  type: recipeType,
  servings,
  volumeMl: volumeMl ?? undefined,
  components: components.map((component, index) => ({
    id: component.key || `${component.foodId}-${index}`,
    foodId: component.foodId,
    quantity: parsePositive(component.quantity) ?? 0,
    unit: component.unit,
  })),
  componentSnapshots: Array.from(
    collectSnapshotsByFood(savedRecipe, components).values(),
  ),
});

const canBuildInput = ({
  name,
  components,
  parsedServings,
  invalidQuantityIndex,
  volumeInvalid,
}: {
  name: string;
  components: BuilderComponent[];
  parsedServings: number | null;
  invalidQuantityIndex: number;
  volumeInvalid: boolean;
}): boolean => {
  if (!name.trim()) return false;
  return isEvaluationInputValid({
    components,
    parsedServings,
    invalidQuantityIndex,
    volumeInvalid,
  });
};

export const buildRecipeInput = ({
  name,
  recipeType,
  components,
  parsedServings,
  parsedVolume,
  invalidQuantityIndex,
  volumeInvalid,
}: {
  name: string;
  recipeType: RecipeType;
  components: BuilderComponent[];
  parsedServings: number | null;
  parsedVolume: number | null;
  invalidQuantityIndex: number;
  volumeInvalid: boolean;
}): RecipeCreateInput | null => {
  if (
    !canBuildInput({
      name,
      components,
      parsedServings,
      invalidQuantityIndex,
      volumeInvalid,
    })
  ) {
    return null;
  }
  const input: RecipeCreateInput = {
    type: recipeType,
    name: name.trim(),
    servings: parsedServings!,
    components: components.map((component, index) => ({
      id: component.key || `${component.foodId}-${index}`,
      foodId: component.foodId,
      quantity: parsePositive(component.quantity) ?? 0,
      unit: component.unit,
    })),
  };
  if (recipeType === "drink" && parsedVolume !== null) {
    input.volumeMl = parsedVolume;
  }
  return input;
};

const pickLocalizedName = ({
  nameAr,
  nameEn,
  name,
  fallback,
  isAr,
}: {
  nameAr?: string;
  nameEn?: string;
  name?: string;
  fallback: string;
  isAr: boolean;
}): string => {
  if (isAr) return nameAr || name || fallback;
  return nameEn || name || fallback;
};

export const resolveComponentDisplayName = ({
  component,
  index,
  evaluation,
  isAr,
  savedRecipe,
}: {
  component: BuilderComponent;
  index: number;
  evaluation: LiveRecipeEvaluation | null;
  isAr: boolean;
  savedRecipe?: CustomRecipe;
}): string => {
  const resolved = evaluation?.resolved.get(component.foodId);
  if (resolved) {
    return pickLocalizedName({
      nameAr: resolved.name_ar,
      nameEn: resolved.name_en,
      name: resolved.name,
      fallback: component.foodId,
      isAr,
    });
  }
  const snapshot =
    component.snapshot ??
    savedRecipe?.componentSnapshots.find(
      (item) => item.foodId === component.foodId,
    );
  if (snapshot) {
    return pickLocalizedName({
      nameAr: snapshot.name_ar,
      nameEn: snapshot.name_en,
      name: snapshot.name,
      fallback: component.foodId,
      isAr,
    });
  }
  return component.foodId || String(index);
};
