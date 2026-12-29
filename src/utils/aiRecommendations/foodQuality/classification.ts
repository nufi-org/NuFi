import {
  FRIED_OR_HEAVY_NAME_REGEX,
  MODERATE_CATEGORY_IDS,
  SUGARY_BEVERAGE_OR_JUICE_REGEX,
  WHOLE_FOOD_CATEGORY_IDS,
  WHOLE_FOOD_NAME_REGEX,
  lookupFoodClassification,
  resolveWithExternalLookupCache,
} from "../referenceLookup";
import type {
  FoodQualityTier,
  FoodReferenceLookupProvider,
  FoodReferenceLookupResult,
  LocalizedTextRef,
} from "../types";
import type { NormalizedNutrients } from "./nutrients";

export interface FoodQualityClassificationResult {
  tier: FoodQualityTier;
  reasons: LocalizedTextRef[];
  lookup: FoodReferenceLookupResult;
  cookingAndNutrientNotes: LocalizedTextRef[];
  positiveHighlights: LocalizedTextRef[];
}

export interface ClassificationContext {
  name: string;
  categoryId?: number;
  nutrients: NormalizedNutrients;
  isSupplement: boolean;
  ingredientsText?: string;
  dataType?: string | null;
  fdcId?: number | null;
  brandOwner?: string | null;
  referenceLookup?: FoodReferenceLookupProvider;
}

interface DerivedNutrientMetrics {
  kcal: number;
  satFatPct: number;
  sugarPct: number;
  fiberPer100: number;
  proteinPct: number;
  isWholeName: boolean;
  isJuiceOrSugaryDrink: boolean;
  isFriedName: boolean;
  isIndustrialUpf: boolean;
}

export interface NutrientBand {
  id: string;
  matches: (
    ctx: ClassificationContext,
    lookup: FoodReferenceLookupResult,
    metrics: DerivedNutrientMetrics,
  ) => boolean;
  toRef: (
    ctx: ClassificationContext,
    lookup: FoodReferenceLookupResult,
    metrics: DerivedNutrientMetrics,
  ) => LocalizedTextRef;
}

const SUPPLEMENT_LOOKUP: FoodReferenceLookupResult = {
  lookupStatus: "verified",
  novaGroup: null,
  sourceName: null,
  sourceNoteKey: "aiRecommendation.foodReasons.supplementEntry",
  isContextDependent: false,
  cookingMethodFlag: null,
  sourceType: "fao_nova_reference",
  matchConfidence: "high",
  lookupErrorReason: null,
  preparationOrigin: "commercial_standard",
  recordGroundingStatus: "verified_item",
  suppressVerifiedBadge: false,
};

const COOKING_AND_NUTRIENT_BANDS: readonly NutrientBand[] = [
  {
    id: "cooking_method",
    matches: (_ctx, lookup) =>
      lookup.cookingMethodFlag === "deep_fried" ||
      lookup.cookingMethodFlag === "fried" ||
      lookup.cookingMethodFlag === "creamy_butter",
    toRef: (_ctx, lookup) => {
      if (lookup.cookingMethodFlag === "creamy_butter") {
        return { key: "aiRecommendation.cookingNotes.creamyAddedFatNote" };
      }
      return {
        key: lookup.isHomemadePrepared
          ? "aiRecommendation.cookingNotes.homemadeFryingFatNote"
          : "aiRecommendation.cookingNotes.fryingOilFatNote",
      };
    },
  },
  {
    id: "trans_fat",
    matches: (ctx) => ctx.nutrients.transFat >= 0.5,
    toRef: () => ({ key: "aiRecommendation.foodReasons.containsTransFat" }),
  },
  {
    id: "saturated_fat",
    matches: (ctx, _lookup, m) => m.satFatPct >= 15 && ctx.nutrients.saturatedFat >= 3,
    toRef: () => ({ key: "aiRecommendation.foodReasons.highSaturatedFat" }),
  },
  {
    id: "sugar_or_liquid_sugar",
    matches: (ctx, _lookup, m) => {
      const highFreeSugar =
        m.sugarPct >= 25 &&
        ctx.nutrients.sugars >= 8 &&
        ctx.categoryId !== 9 &&
        !m.isWholeName;
      const liquidSugar =
        m.isJuiceOrSugaryDrink &&
        ctx.nutrients.sugars >= 10 &&
        ctx.nutrients.fiber < 1.5;
      return highFreeSugar || liquidSugar;
    },
    toRef: (ctx, _lookup, m) => {
      const highFreeSugar =
        m.sugarPct >= 25 &&
        ctx.nutrients.sugars >= 8 &&
        ctx.categoryId !== 9 &&
        !m.isWholeName;
      return {
        key: highFreeSugar
          ? "aiRecommendation.foodReasons.highFreeSugar"
          : "aiRecommendation.foodReasons.liquidSugar",
      };
    },
  },
  {
    id: "sodium",
    matches: (ctx, _lookup, m) =>
      ctx.nutrients.sodiumMg >= 600 ||
      (ctx.nutrients.sodiumMg >= 350 && m.kcal <= 180),
    toRef: () => ({ key: "aiRecommendation.foodReasons.highSodium" }),
  },
  {
    id: "alcohol",
    matches: (ctx) => ctx.nutrients.alcoholG > 0,
    toRef: () => ({ key: "aiRecommendation.foodReasons.containsAlcohol" }),
  },
];

const POSITIVE_HIGHLIGHT_BANDS: readonly NutrientBand[] = [
  {
    id: "protein",
    matches: (ctx, _lookup, m) =>
      !m.isIndustrialUpf &&
      (ctx.nutrients.protein >= 10 ||
        (m.proteinPct >= 30 && ctx.nutrients.saturatedFat < 4)),
    toRef: (ctx, _lookup, m) => {
      const isLean = m.proteinPct >= 30 && ctx.nutrients.saturatedFat < 4;
      if (ctx.nutrients.protein >= 10) {
        return {
          key: isLean
            ? "aiRecommendation.foodReasons.leanProtein"
            : "aiRecommendation.positives.proteinSatiety",
          params: { protein: Math.round(ctx.nutrients.protein) },
        };
      }
      return { key: "aiRecommendation.foodReasons.leanProtein" };
    },
  },
  {
    id: "fiber",
    matches: (ctx, _lookup, m) =>
      m.fiberPer100 >= 1.8 || (ctx.nutrients.fiber >= 4 && m.kcal <= 350),
    toRef: () => ({ key: "aiRecommendation.foodReasons.fiberRich" }),
  },
  {
    id: "omega3",
    matches: (ctx) => ctx.nutrients.omega3G >= 0.4,
    toRef: () => ({ key: "aiRecommendation.foodReasons.omega3Rich" }),
  },
  {
    id: "potassium",
    matches: (ctx) =>
      ctx.nutrients.potassiumMg >= 300 &&
      ctx.nutrients.potassiumMg > ctx.nutrients.sodiumMg * 1.5,
    toRef: () => ({ key: "aiRecommendation.foodReasons.potassiumRich" }),
  },
  {
    id: "calcium",
    matches: (ctx) => ctx.nutrients.calciumMg >= 80,
    toRef: (ctx) => ({
      key: "aiRecommendation.positives.calciumSupport",
      params: { calcium: Math.round(ctx.nutrients.calciumMg) },
    }),
  },
  {
    id: "iron",
    matches: (ctx) => ctx.nutrients.ironMg >= 2.2,
    toRef: (ctx) => ({
      key: "aiRecommendation.positives.ironSource",
      params: { iron: ctx.nutrients.ironMg.toFixed(1) },
    }),
  },
];

function resolveFoodLookup(ctx: ClassificationContext): FoodReferenceLookupResult {
  const externalResult = ctx.referenceLookup
    ? resolveWithExternalLookupCache(ctx.referenceLookup, {
        name: ctx.name,
        categoryId: ctx.categoryId,
        fdcId: ctx.fdcId,
        dataType: ctx.dataType,
        ingredientsText: ctx.ingredientsText,
      })
    : null;
  return (
    externalResult ??
    lookupFoodClassification({
      name: ctx.name,
      categoryId: ctx.categoryId,
      fdcId: ctx.fdcId,
      dataType: ctx.dataType,
      brandOwner: ctx.brandOwner,
      nutrients: ctx.nutrients,
      ingredientsText: ctx.ingredientsText,
    })
  );
}

function buildDerivedMetrics(
  ctx: ClassificationContext,
  lookup: FoodReferenceLookupResult,
): DerivedNutrientMetrics {
  const kcal = Math.max(1, ctx.nutrients.calories);
  return {
    kcal,
    satFatPct: ((ctx.nutrients.saturatedFat * 9) / kcal) * 100,
    sugarPct: ((ctx.nutrients.sugars * 4) / kcal) * 100,
    fiberPer100: (ctx.nutrients.fiber / kcal) * 100,
    proteinPct: ((ctx.nutrients.protein * 4) / kcal) * 100,
    isWholeName: WHOLE_FOOD_NAME_REGEX.test(ctx.name),
    isJuiceOrSugaryDrink: SUGARY_BEVERAGE_OR_JUICE_REGEX.test(ctx.name),
    isFriedName:
      FRIED_OR_HEAVY_NAME_REGEX.test(ctx.name) ||
      lookup.cookingMethodFlag === "fried" ||
      lookup.cookingMethodFlag === "deep_fried",
    isIndustrialUpf: lookup.lookupStatus === "verified" && lookup.novaGroup === 4,
  };
}

function evaluateBands(
  bands: readonly NutrientBand[],
  ctx: ClassificationContext,
  lookup: FoodReferenceLookupResult,
  metrics: DerivedNutrientMetrics,
): LocalizedTextRef[] {
  const refs: LocalizedTextRef[] = [];
  for (const band of bands) {
    if (band.matches(ctx, lookup, metrics)) {
      refs.push(band.toRef(ctx, lookup, metrics));
    }
  }
  return refs;
}

interface TierDecision {
  tier: FoodQualityTier;
  fallbackKey: string | null;
}

const resolveLookupStatusTier = ({
  lookup,
}: {
  lookup: FoodReferenceLookupResult;
}): TierDecision | null => {
  if (lookup.lookupStatus === "unverified_lookup") {
    return {
      tier: "unverified",
      fallbackKey: "aiRecommendation.lookup.unverifiedLimitNote",
    };
  }
  if (lookup.lookupStatus === "context_dependent") {
    return { tier: "context_dependent", fallbackKey: lookup.sourceNoteKey };
  }
  return null;
};

const hasHighSatNonWholeProfile = ({
  ctx,
  metrics,
}: {
  ctx: ClassificationContext;
  metrics: DerivedNutrientMetrics;
}): boolean => {
  const categoryId = ctx.categoryId ?? -1;
  const checks = [
    metrics.satFatPct >= 18,
    ctx.nutrients.saturatedFat >= 5,
    !WHOLE_FOOD_CATEGORY_IDS.has(categoryId),
  ];
  return checks.every(Boolean);
};

const resolveVerifiedNovaOneTier = ({
  ctx,
  lookup,
  metrics,
}: {
  ctx: ClassificationContext;
  lookup: FoodReferenceLookupResult;
  metrics: DerivedNutrientMetrics;
}): TierDecision | null => {
  if (lookup.lookupStatus !== "verified") return null;
  if (lookup.novaGroup !== 1) return null;
  if (hasHighSatNonWholeProfile({ ctx, metrics })) {
    return { tier: "balanced_moderate", fallbackKey: null };
  }
  return {
    tier: "whole_nutrient_dense",
    fallbackKey: "aiRecommendation.foodReasons.wholeMinimallyProcessed",
  };
};

const isWholeGrainCandidate = ({
  ctx,
  metrics,
}: {
  ctx: ClassificationContext;
  metrics: DerivedNutrientMetrics;
}): boolean => {
  if (ctx.categoryId === undefined) return false;
  if (!MODERATE_CATEGORY_IDS.has(ctx.categoryId)) return false;
  if (metrics.fiberPer100 < 1.8) return false;
  return ctx.nutrients.sodiumMg < 500;
};

const resolveBalancedOrWholeTier = ({
  ctx,
  metrics,
}: {
  ctx: ClassificationContext;
  metrics: DerivedNutrientMetrics;
}): TierDecision => {
  if (isWholeGrainCandidate({ ctx, metrics })) {
    return {
      tier: "whole_nutrient_dense",
      fallbackKey: "aiRecommendation.foodReasons.wholeGrainOrBalanced",
    };
  }
  return {
    tier: "balanced_moderate",
    fallbackKey: "aiRecommendation.foodReasons.balancedNutrientProfile",
  };
};

function resolveTierDecision(
  ctx: ClassificationContext,
  lookup: FoodReferenceLookupResult,
  metrics: DerivedNutrientMetrics,
): TierDecision {
  const statusTier = resolveLookupStatusTier({ lookup });
  if (statusTier) return statusTier;
  if (metrics.isIndustrialUpf) {
    return {
      tier: "ultra_processed_limit",
      fallbackKey: "aiRecommendation.foodReasons.ultraProcessedMatrix",
    };
  }
  if (lookup.isHomemadePrepared && metrics.isFriedName) {
    return {
      tier: "balanced_moderate",
      fallbackKey: "aiRecommendation.cookingNotes.homemadeFryingFatNote",
    };
  }
  const novaOneTier = resolveVerifiedNovaOneTier({ ctx, lookup, metrics });
  if (novaOneTier) return novaOneTier;
  return resolveBalancedOrWholeTier({ ctx, metrics });
}

const resolveFinalReasons = ({
  allReasons,
  fallbackKey,
}: {
  allReasons: LocalizedTextRef[];
  fallbackKey: string | null;
}): LocalizedTextRef[] => {
  if (allReasons.length > 0) return allReasons.slice(0, 3);
  if (fallbackKey) return [{ key: fallbackKey }];
  return [];
};

const shouldAddWholeBaseEnergyHighlight = ({
  positiveHighlights,
  lookup,
  ctx,
}: {
  positiveHighlights: LocalizedTextRef[];
  lookup: FoodReferenceLookupResult;
  ctx: ClassificationContext;
}): boolean => {
  const checks = [
    positiveHighlights.length === 0,
    lookup.isHomemadePrepared,
    ctx.nutrients.potassiumMg >= 200,
  ];
  return checks.every(Boolean);
};

export const classifyFoodQualityFromContext = (
  ctx: ClassificationContext,
): FoodQualityClassificationResult => {
  if (ctx.isSupplement) {
    return {
      tier: "supplement",
      reasons: [{ key: "aiRecommendation.foodReasons.supplementEntry" }],
      lookup: SUPPLEMENT_LOOKUP,
      cookingAndNutrientNotes: [],
      positiveHighlights: [],
    };
  }

  const lookup = resolveFoodLookup(ctx);
  const metrics = buildDerivedMetrics(ctx, lookup);
  const cookingAndNutrientNotes = evaluateBands(
    COOKING_AND_NUTRIENT_BANDS,
    ctx,
    lookup,
    metrics,
  );
  const positiveHighlights = evaluateBands(
    POSITIVE_HIGHLIGHT_BANDS,
    ctx,
    lookup,
    metrics,
  );

  if (shouldAddWholeBaseEnergyHighlight({ positiveHighlights, lookup, ctx })) {
    positiveHighlights.push({ key: "aiRecommendation.positives.wholeBaseEnergy" });
  }

  const allReasons = [...cookingAndNutrientNotes, ...positiveHighlights];
  const { tier, fallbackKey } = resolveTierDecision(ctx, lookup, metrics);
  const finalReasons = resolveFinalReasons({ allReasons, fallbackKey });
  return {
    tier,
    reasons: finalReasons,
    lookup,
    cookingAndNutrientNotes,
    positiveHighlights,
  };
};

export const classifyFoodQuality = (
  ...args: [
    name: string,
    categoryId: number | undefined,
    nutrients: NormalizedNutrients,
    isSupplement: boolean,
    options?: {
      ingredientsText?: string;
      dataType?: string | null;
      fdcId?: number | null;
      brandOwner?: string | null;
      referenceLookup?: FoodReferenceLookupProvider;
    },
  ]
): FoodQualityClassificationResult => {
  const [name, categoryId, nutrients, isSupplement, options] = args;
  return classifyFoodQualityFromContext({
    name,
    categoryId,
    nutrients,
    isSupplement,
    ingredientsText: options?.ingredientsText,
    dataType: options?.dataType,
    fdcId: options?.fdcId,
    brandOwner: options?.brandOwner,
    referenceLookup: options?.referenceLookup,
  });
};
