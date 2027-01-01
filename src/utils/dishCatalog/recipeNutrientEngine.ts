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
  type CompositionVector,
  type NutrientVector,
} from "./recipeIngredientVectorCache";

type PreviousTotals = ReadonlyMap<number, number | null>;
type NutrientMetadata = ReturnType<typeof getUsdaNutrientsMap>;

export interface DishRecipeCalculationOptions {
  previousTotals?: PreviousTotals;
  previousSubtotals?: PreviousTotals;
  output?: DishRecipeNutritionOutputOptions;
}

interface AggregateInput {
  nodeId: string;
  components: readonly DishRecipeComponent[];
  foodsByFdcId: ReadonlyMap<number, DishIngredientNutrition | null>;
  nutrientIds: ReadonlySet<number>;
}

interface AggregateResult {
  totalInputGrams: number;
  baseIngredientGrams: number;
  absorbedFryingOilGrams: number;
  missingComponentKeys: string[];
  nutrients: DishRecipeNutrientTotal[];
}

interface NutrientTotalInput {
  id: number;
  composition: CompositionVector;
  components: readonly DishRecipeComponent[];
  foodsByFdcId: ReadonlyMap<number, DishIngredientNutrition | null>;
  metadata: NutrientMetadata;
}

interface ContributionInput {
  id: number;
  index: number;
  component: DishRecipeComponent;
  composition: CompositionVector;
  foodsByFdcId: ReadonlyMap<number, DishIngredientNutrition | null>;
  measuredSubtotal: number | null;
}

interface FinalValueInput {
  total: number | null;
  totalInputGrams: number;
  output: DishRecipeNutritionOutputOptions;
  kind: "serving" | "cooked";
}

interface OutputNutrientInput {
  nutrient: DishRecipeNutrientTotal;
  current: AggregateResult;
  totals: {
    current: number | null;
    baseline: number | null;
    previous: number | null;
    currentSubtotal: number | null;
    baselineSubtotal: number | null;
    previousSubtotal: number | null;
  };
  output: DishRecipeNutritionOutputOptions;
}

interface NutritionResultInput {
  current: AggregateResult;
  baseline: AggregateResult;
  options: DishRecipeCalculationOptions;
}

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

const getValidServingGrams = (
  output: DishRecipeNutritionOutputOptions,
): number | null => {
  const servingGrams = output.servingGrams;
  if (servingGrams === null || servingGrams === undefined) return null;
  if (!Number.isFinite(servingGrams) || servingGrams < 0) return null;
  return servingGrams;
};

const getValidYieldFactor = (
  output: DishRecipeNutritionOutputOptions,
): number | null => {
  const yieldFactor = output.cookedYieldFactor;
  if (yieldFactor === null || yieldFactor === undefined) return null;
  if (!Number.isFinite(yieldFactor) || yieldFactor <= 0) return null;
  return yieldFactor;
};

const getFinalOutputValue = ({
  total,
  totalInputGrams,
  output,
  kind,
}: FinalValueInput): number | null => {
  if (total === null || totalInputGrams <= 0) return null;
  if (kind === "serving") {
    const servingGrams = getValidServingGrams(output);
    return servingGrams === null
      ? null
      : (total * servingGrams) / totalInputGrams;
  }
  const yieldFactor = getValidYieldFactor(output);
  return yieldFactor === null
    ? null
    : (total * 100) / (totalInputGrams * yieldFactor);
};

const getDelta = (
  value: number | null,
  reference: number | null,
): number | null =>
  value === null || reference === null ? null : value - reference;

const getSharePct = (
  amount: number | null,
  measuredSubtotal: number | null,
): number | null => {
  if (amount === null) return null;
  if (measuredSubtotal === null) return null;
  if (measuredSubtotal === 0) return null;
  return (amount / measuredSubtotal) * 100;
};

const buildContribution = ({
  id,
  index,
  component,
  composition,
  foodsByFdcId,
  measuredSubtotal,
}: ContributionInput) => {
  const amount = getMeasuredAmount(composition.componentVectors.get(index), id);
  return {
    ingredientId: ingredientId(component),
    nameEn: component.nameEn,
    nameAr: component.nameAr,
    grams: component.batchGrams,
    amount,
    share_pct: getSharePct(amount, measuredSubtotal),
    sourceUrl: getUsedFallbackSourceUrl(
      component,
      component.fdcId === null
        ? null
        : foodsByFdcId.get(component.fdcId)?.rawNutrientValues,
      id,
    ),
  };
};

const buildContributions = ({
  id,
  composition,
  components,
  foodsByFdcId,
  measuredSubtotal,
}: Omit<ContributionInput, "index" | "component"> & {
  components: readonly DishRecipeComponent[];
}) =>
  components.map((component, index) =>
    buildContribution({
      id,
      index,
      component,
      composition,
      foodsByFdcId,
      measuredSubtotal,
    }),
  );

const getMetadataFields = (metadata: NutrientMetadata[string] | undefined) => ({
  nameEn: metadata?.en ?? null,
  nameAr: metadata?.ar ?? null,
  group: metadata?.group ?? null,
  unitEn: metadata?.unitEn ?? null,
  unitAr: metadata?.unitAr ?? null,
});

const getMeasuredSubtotal = (
  value: ReturnType<NutrientVector["get"]>,
): number | null => value?.measuredSubtotal ?? null;

const getTotalsValue = (
  value: ReturnType<NutrientVector["get"]>,
): number | null => (value?.state === "measured" ? value.amount : null);

const getWeightSharePct = (
  value: ReturnType<NutrientVector["get"]>,
  weightBase: number,
): number => {
  const measuredGrams = value?.measuredGrams ?? 0;
  return weightBase > 0 ? (measuredGrams / weightBase) * 100 : 0;
};

const buildNutrientTotal = ({
  id,
  composition,
  components,
  foodsByFdcId,
  metadata,
}: NutrientTotalInput): DishRecipeNutrientTotal => {
  const value = composition.vector.get(id);
  const measuredSubtotal = getMeasuredSubtotal(value);
  return {
    id,
    ...getMetadataFields(metadata[String(id)]),
    totals: getTotalsValue(value),
    per_serving: null,
    per_100g_cooked: null,
    measuredSubtotal,
    delta_from_baseline: null,
    delta_from_previous: null,
    measured_subtotal_delta_from_baseline: null,
    measured_subtotal_delta_from_previous: null,
    coverage_status: value?.coverageStatus ?? "missing",
    measurement_state: value?.state ?? "missing",
    measured_weight_share_pct: getWeightSharePct(
      value,
      composition.totalActiveWeightGrams,
    ),
    ingredient_contributions: buildContributions({
      id,
      composition,
      components,
      foodsByFdcId,
      measuredSubtotal,
    }),
  };
};

const buildOutputNutrient = ({
  nutrient,
  current,
  totals,
  output,
}: OutputNutrientInput): DishRecipeNutrientTotal => ({
  ...nutrient,
  per_serving: getFinalOutputValue({
    total: totals.current,
    totalInputGrams: current.totalInputGrams,
    output,
    kind: "serving",
  }),
  per_100g_cooked: getFinalOutputValue({
    total: totals.current,
    totalInputGrams: current.totalInputGrams,
    output,
    kind: "cooked",
  }),
  delta_from_baseline: getDelta(totals.current, totals.baseline),
  delta_from_previous: getDelta(totals.current, totals.previous),
  measured_subtotal_delta_from_baseline: getDelta(
    totals.currentSubtotal,
    totals.baselineSubtotal,
  ),
  measured_subtotal_delta_from_previous: getDelta(
    totals.currentSubtotal,
    totals.previousSubtotal,
  ),
});

const getEntry = (
  entries: ReadonlyMap<number, DishRecipeNutrientTotal>,
  id: number,
): DishRecipeNutrientTotal | undefined => entries.get(id);

const getEntryTotals = (
  entries: ReadonlyMap<number, DishRecipeNutrientTotal>,
  id: number,
): number | null => getEntry(entries, id)?.totals ?? null;

const getEntrySubtotals = (
  entries: ReadonlyMap<number, DishRecipeNutrientTotal>,
  id: number,
): number | null => getEntry(entries, id)?.measuredSubtotal ?? null;

const collectResultIds = (
  currentById: ReadonlyMap<number, DishRecipeNutrientTotal>,
  baselineById: ReadonlyMap<number, DishRecipeNutrientTotal>,
  options: DishRecipeCalculationOptions,
): number[] => {
  const ids = new Set([...currentById.keys(), ...baselineById.keys()]);
  for (const id of options.previousTotals?.keys() ?? []) ids.add(id);
  return [...ids].sort((left, right) => left - right);
};

const buildOutputForId = ({
  id,
  current,
  baseline,
  options,
  output,
}: {
  id: number;
  current: AggregateResult;
  baseline: AggregateResult;
  options: DishRecipeCalculationOptions;
  output: DishRecipeNutritionOutputOptions;
}): DishRecipeNutrientTotal => {
  const currentById = new Map(current.nutrients.map((item) => [item.id, item]));
  const baselineById = new Map(
    baseline.nutrients.map((item) => [item.id, item]),
  );
  return buildOutputNutrient({
    nutrient: currentById.get(id) ?? baselineById.get(id)!,
    current,
    totals: {
      current: getEntryTotals(currentById, id),
      baseline: getEntryTotals(baselineById, id),
      previous: options.previousTotals?.get(id) ?? null,
      currentSubtotal: getEntrySubtotals(currentById, id),
      baselineSubtotal: getEntrySubtotals(baselineById, id),
      previousSubtotal: options.previousSubtotals?.get(id) ?? null,
    },
    output,
  });
};

const buildNutritionResult = ({
  current,
  baseline,
  options,
}: NutritionResultInput): DishRecipeNutrition => {
  const currentById = new Map(current.nutrients.map((item) => [item.id, item]));
  const baselineById = new Map(
    baseline.nutrients.map((item) => [item.id, item]),
  );
  const output = options.output ?? {};
  const ids = collectResultIds(currentById, baselineById, options);
  return {
    totalInputGrams: current.totalInputGrams,
    baseIngredientGrams: current.baseIngredientGrams,
    absorbedFryingOilGrams: current.absorbedFryingOilGrams,
    missingComponentKeys: current.missingComponentKeys,
    nutrients: ids.map((id) =>
      buildOutputForId({ id, current, baseline, options, output }),
    ),
  };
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
    options: DishRecipeCalculationOptions = {},
  ): DishRecipeNutrition {
    const nutrientIds = getRecipeNutrientIds(
      [...components, ...baselineComponents],
      foodsByFdcId,
    );
    const rootNodeId = options.output?.rootNodeId ?? "dish-recipe-root";
    const current = this.aggregate({
      nodeId: rootNodeId,
      components,
      foodsByFdcId,
      nutrientIds,
    });
    const baseline = this.aggregate({
      nodeId: rootNodeId,
      components: baselineComponents,
      foodsByFdcId,
      nutrientIds,
    });
    return buildNutritionResult({ current, baseline, options });
  }

  private aggregate({
    nodeId,
    components,
    foodsByFdcId,
    nutrientIds,
  }: AggregateInput): AggregateResult {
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
      .map((id) =>
        buildNutrientTotal({
          id,
          composition,
          components,
          foodsByFdcId,
          metadata,
        }),
      );
    return {
      totalInputGrams: composition.totalActiveWeightGrams,
      baseIngredientGrams: composition.baseIngredientGrams,
      absorbedFryingOilGrams: composition.absorbedFryingOilGrams,
      missingComponentKeys,
      nutrients,
    };
  }
}
