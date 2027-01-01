import { getUsdaNutrientsMap } from "@/src/utils/usda/usdaSearchAndHydration";
import type {
  DishIngredientNutrition,
  DishRecipeComponent,
  DishRecipeNutrition,
  DishRecipeNutritionOutputOptions,
  DishRecipeNutrientTotal,
} from "./recipeNutrition";
import {
  DishRecipeIngredientVectorCache,
  isVerifiedIngredientNutrientFallback,
  getUsedFallbackSourceUrl,
  getRecipeNutrientIds,
  type NutrientVector,
} from "./recipeIngredientVectorCache";

type PreviousTotals = ReadonlyMap<number, number | null>;

const ingredientId = (component: DishRecipeComponent): string =>
  component.instanceId ?? component.canonicalKey;

const hasVerifiedFallback = (component: DishRecipeComponent): boolean =>
  isVerifiedIngredientNutrientFallback(component.nutrientFallback);

const collectMissingComponentKeys = (
  components: readonly DishRecipeComponent[],
  foodsByFdcId: ReadonlyMap<number, DishIngredientNutrition | null>,
  parent = "",
): string[] =>
  components.flatMap((component) => {
    const id = `${parent}${ingredientId(component)}`;
    if (component.batchGrams <= 0) return [];
    if (component.subDish) {
      return collectMissingComponentKeys(
        component.subDish.components,
        foodsByFdcId,
        `${id}/`,
      );
    }
    return component.fdcId === null
      ? hasVerifiedFallback(component)
        ? []
        : [id]
      : foodsByFdcId.get(component.fdcId)?.rawNutrientValues
        ? []
        : hasVerifiedFallback(component)
          ? []
          : [id];
  });

const getMeasuredAmount = (
  vector: NutrientVector | undefined,
  id: number,
): number | null => vector?.get(id)?.measuredSubtotal ?? null;

const getFinalOutputValue = (
  total: number | null,
  totalInputGrams: number,
  output: DishRecipeNutritionOutputOptions,
  kind: "serving" | "cooked",
): number | null => {
  if (total === null || totalInputGrams <= 0) return null;
  if (kind === "serving") {
    const servingGrams = output.servingGrams;
    return servingGrams !== null &&
      servingGrams !== undefined &&
      Number.isFinite(servingGrams) &&
      servingGrams >= 0
      ? (total * servingGrams) / totalInputGrams
      : null;
  }
  const yieldFactor = output.cookedYieldFactor;
  return yieldFactor !== null &&
    yieldFactor !== undefined &&
    Number.isFinite(yieldFactor) &&
    yieldFactor > 0
    ? (total * 100) / (totalInputGrams * yieldFactor)
    : null;
};

export class DishRecipeNutritionCalculator {
  private readonly vectorCache = new DishRecipeIngredientVectorCache();

  get cacheSize(): number {
    return this.vectorCache.size;
  }

  get vectorsBuilt(): number {
    return this.vectorCache.vectorsBuilt;
  }

  get compositionVectorsBuilt(): number {
    return this.vectorCache.compositionVectorsBuilt;
  }

  calculate(
    components: readonly DishRecipeComponent[],
    baselineComponents: readonly DishRecipeComponent[],
    foodsByFdcId: ReadonlyMap<number, DishIngredientNutrition | null>,
    previousTotals?: PreviousTotals,
    previousSubtotals?: PreviousTotals,
    output: DishRecipeNutritionOutputOptions = {},
  ): DishRecipeNutrition {
    const nutrientIds = getRecipeNutrientIds(
      [...components, ...baselineComponents],
      foodsByFdcId,
    );
    const rootNodeId = output.rootNodeId ?? "dish-recipe-root";
    const current = this.aggregate(
      rootNodeId,
      components,
      foodsByFdcId,
      nutrientIds,
    );
    const baseline = this.aggregate(
      rootNodeId,
      baselineComponents,
      foodsByFdcId,
      nutrientIds,
    );
    const currentById = new Map(current.nutrients.map((item) => [item.id, item]));
    const baselineById = new Map(
      baseline.nutrients.map((item) => [item.id, item]),
    );
    const ids = new Set([...currentById.keys(), ...baselineById.keys()]);
    for (const id of previousTotals?.keys() ?? []) ids.add(id);

    return {
      totalInputGrams: current.totalInputGrams,
      baseIngredientGrams: current.baseIngredientGrams,
      absorbedFryingOilGrams: current.absorbedFryingOilGrams,
      missingComponentKeys: current.missingComponentKeys,
      nutrients: [...ids]
        .sort((left, right) => left - right)
        .map((id) => {
          const currentNutrient = currentById.get(id);
          const baselineNutrient = baselineById.get(id);
          const currentTotal = currentNutrient?.totals ?? null;
          const baselineTotal = baselineNutrient?.totals ?? null;
          const previousTotal = previousTotals?.get(id) ?? null;
          const currentSubtotal = currentNutrient?.measuredSubtotal ?? null;
          const baselineSubtotal = baselineNutrient?.measuredSubtotal ?? null;
          const previousSubtotal = previousSubtotals?.get(id) ?? null;
          const nutrient = currentNutrient ?? baselineNutrient;
          if (!nutrient) {
            throw new Error(`Missing nutrient metadata for nutrient ${id}`);
          }
          return {
            ...nutrient,
            per_serving: getFinalOutputValue(
              currentTotal,
              current.totalInputGrams,
              output,
              "serving",
            ),
            per_100g_cooked: getFinalOutputValue(
              currentTotal,
              current.totalInputGrams,
              output,
              "cooked",
            ),
            delta_from_baseline:
              currentTotal === null || baselineTotal === null
                ? null
                : currentTotal - baselineTotal,
            delta_from_previous:
              currentTotal === null || previousTotal === null
                ? null
                : currentTotal - previousTotal,
            measured_subtotal_delta_from_baseline:
              currentSubtotal === null || baselineSubtotal === null
                ? null
                : currentSubtotal - baselineSubtotal,
            measured_subtotal_delta_from_previous:
              currentSubtotal === null || previousSubtotal === null
                ? null
                : currentSubtotal - previousSubtotal,
          };
        }),
    };
  }

  private aggregate(
    nodeId: string,
    components: readonly DishRecipeComponent[],
    foodsByFdcId: ReadonlyMap<number, DishIngredientNutrition | null>,
    nutrientIds: ReadonlySet<number>,
  ): {
    totalInputGrams: number;
    baseIngredientGrams: number;
    absorbedFryingOilGrams: number;
    missingComponentKeys: string[];
    nutrients: DishRecipeNutrientTotal[];
  } {
    const composition = this.vectorCache.getCompositionVector(
      nodeId,
      components,
      foodsByFdcId,
      nutrientIds,
    );
    const metadata = getUsdaNutrientsMap();
    const missingComponentKeys = collectMissingComponentKeys(
      components,
      foodsByFdcId,
    );
    const nutrients = [...nutrientIds]
      .sort((left, right) => left - right)
      .map((id) => {
        const value = composition.vector.get(id);
        const measuredSubtotal = value?.measuredSubtotal ?? null;
        const ingredientContributions = components.map((component, index) => {
          const amount = getMeasuredAmount(
            composition.componentVectors.get(index),
            id,
          );
          return {
            ingredientId: ingredientId(component),
            nameEn: component.nameEn,
            nameAr: component.nameAr,
            grams: component.batchGrams,
            amount,
            share_pct:
              amount === null ||
              measuredSubtotal === null ||
              measuredSubtotal === 0
                ? null
                : (amount / measuredSubtotal) * 100,
            sourceUrl: getUsedFallbackSourceUrl(
              component,
              component.fdcId === null
                ? null
                : foodsByFdcId.get(component.fdcId)?.rawNutrientValues,
              id,
            ),
          };
        });
        return {
          id,
          nameEn: metadata[String(id)]?.en ?? null,
          nameAr: metadata[String(id)]?.ar ?? null,
          group: metadata[String(id)]?.group ?? null,
          unitEn: metadata[String(id)]?.unitEn ?? null,
          unitAr: metadata[String(id)]?.unitAr ?? null,
          totals: value?.state === "measured" ? value.amount : null,
          per_serving: null,
          per_100g_cooked: null,
          measuredSubtotal,
          delta_from_baseline: null,
          delta_from_previous: null,
          measured_subtotal_delta_from_baseline: null,
          measured_subtotal_delta_from_previous: null,
          coverage_status: value?.coverageStatus ?? "missing",
          measurement_state: value?.state ?? "missing",
          measured_weight_share_pct:
            composition.totalActiveWeightGrams > 0
              ? ((value?.measuredGrams ?? 0) /
                  composition.totalActiveWeightGrams) *
                100
              : 0,
          ingredient_contributions: ingredientContributions,
        };
      });
    return {
      totalInputGrams: composition.totalActiveWeightGrams,
      baseIngredientGrams: composition.baseIngredientGrams,
      absorbedFryingOilGrams: composition.absorbedFryingOilGrams,
      missingComponentKeys,
      nutrients,
    };
  }
}
