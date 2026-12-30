import type {
  AnalyzedFoodImpact,
  FoodQualitySummary,
  FoodQualityTier,
  GroundingStatus,
} from "../types";

type CalorieBucket = "whole" | "moderate" | "processed" | "unverified";
type TierCountKey =
  | "wholeCount"
  | "moderateCount"
  | "cautionCount"
  | "ultraProcessedCount"
  | "contextDependentCount"
  | "unverifiedCount";

interface TierAccountingRule {
  countKey: TierCountKey;
  calorieBucket: CalorieBucket;
}

const TIER_ACCOUNTING_MAP: Readonly<
  Partial<Record<FoodQualityTier, TierAccountingRule>>
> = {
  whole_nutrient_dense: { countKey: "wholeCount", calorieBucket: "whole" },
  balanced_moderate: { countKey: "moderateCount", calorieBucket: "moderate" },
  context_dependent: {
    countKey: "contextDependentCount",
    calorieBucket: "moderate",
  },
  unverified: { countKey: "unverifiedCount", calorieBucket: "unverified" },
  processed_caution: { countKey: "cautionCount", calorieBucket: "processed" },
  ultra_processed_limit: {
    countKey: "ultraProcessedCount",
    calorieBucket: "processed",
  },
};

interface SummaryAccumulator {
  counts: Record<TierCountKey, number>;
  caloriesByBucket: Record<CalorieBucket, number>;
  lowConfidenceCount: number;
  supplementCount: number;
  totalCalories: number;
  totalFiber: number;
  totalFreeSugars: number;
  totalSatFat: number;
  totalTransFat: number;
  sodiumMg: number;
  potassiumMg: number;
  caffeineMg: number;
  alcoholG: number;
  omega3G: number;
}

function createAccumulator(): SummaryAccumulator {
  return {
    counts: {
      wholeCount: 0,
      moderateCount: 0,
      cautionCount: 0,
      ultraProcessedCount: 0,
      contextDependentCount: 0,
      unverifiedCount: 0,
    },
    caloriesByBucket: { whole: 0, moderate: 0, processed: 0, unverified: 0 },
    lowConfidenceCount: 0,
    supplementCount: 0,
    totalCalories: 0,
    totalFiber: 0,
    totalFreeSugars: 0,
    totalSatFat: 0,
    totalTransFat: 0,
    sodiumMg: 0,
    potassiumMg: 0,
    caffeineMg: 0,
    alcoholG: 0,
    omega3G: 0,
  };
}

const SUGAR_DRINK_NAME_PATTERN =
  /(juice|nectar|soda|cola|soft drink|sweetened|syrup|عصير|نكتار|شراب|مشروب|غازي|محلى)/;

function countsTowardFreeSugarEstimate(item: AnalyzedFoodImpact): boolean {
  if (item.categoryId === 9) return false;
  if (item.categoryId !== 11) return true;
  const names = `${item.name} ${item.name_en ?? ""} ${item.name_ar ?? ""}`;
  return SUGAR_DRINK_NAME_PATTERN.test(names.toLowerCase());
}

function accumulateFoodItems(
  analyzedFoods: readonly AnalyzedFoodImpact[],
): SummaryAccumulator {
  const acc = createAccumulator();

  for (const item of analyzedFoods) {
    if (item.qualityTier === "supplement") {
      acc.supplementCount += 1;
      continue;
    }

    const kcal = item.nutrients.calories;
    acc.totalCalories += kcal;
    acc.totalFiber += item.nutrients.fiber;
    acc.totalSatFat += item.nutrients.saturatedFat;
    acc.totalTransFat += item.nutrients.transFat;
    acc.sodiumMg += item.nutrients.sodiumMg;
    acc.potassiumMg += item.nutrients.potassiumMg;
    acc.caffeineMg += item.nutrients.caffeineMg;
    acc.alcoholG += item.nutrients.alcoholG;
    acc.omega3G += item.nutrients.omega3G;

    if (countsTowardFreeSugarEstimate(item)) {
      acc.totalFreeSugars += item.nutrients.sugars;
    }

    const rule = TIER_ACCOUNTING_MAP[item.qualityTier];
    if (rule) {
      acc.counts[rule.countKey] += 1;
      acc.caloriesByBucket[rule.calorieBucket] += kcal;
    } else {
      acc.caloriesByBucket.unverified += kcal;
    }

    if (item.groundingStatus === "low_confidence") {
      acc.lowConfidenceCount += 1;
    }
  }

  return acc;
}

function resolveOverallGroundingStatus(
  nonSupplementCount: number,
  acc: SummaryAccumulator,
): GroundingStatus {
  if (nonSupplementCount === 0) return "verified";
  if (
    acc.counts.unverifiedCount > 0 &&
    acc.counts.unverifiedCount === nonSupplementCount
  ) {
    return "unverified";
  }
  if (acc.counts.unverifiedCount > 0 || acc.lowConfidenceCount > 0) {
    return "low_confidence";
  }
  if (acc.counts.contextDependentCount > 0) return "ambiguous";
  return "verified";
}

function allocateCaloriePercentages(
  totalCalories: number,
  caloriesByBucket: Readonly<Record<CalorieBucket, number>>,
): Record<CalorieBucket, number> {
  if (totalCalories <= 0) {
    return { whole: 0, moderate: 0, processed: 0, unverified: 0 };
  }

  const buckets: readonly CalorieBucket[] = [
    "whole",
    "moderate",
    "processed",
    "unverified",
  ];
  const rawEntries = buckets.map((key) => {
    const raw = (caloriesByBucket[key] / totalCalories) * 100;
    const floor = Math.floor(raw);
    return { key, floor, remainder: raw - floor };
  });

  const allocated: Record<CalorieBucket, number> = {
    whole: rawEntries[0].floor,
    moderate: rawEntries[1].floor,
    processed: rawEntries[2].floor,
    unverified: rawEntries[3].floor,
  };

  let remainingUnits =
    100 -
    (allocated.whole +
      allocated.moderate +
      allocated.processed +
      allocated.unverified);

  const sortedByRemainder = [...rawEntries].sort(
    (a, b) => b.remainder - a.remainder,
  );
  for (let i = 0; i < sortedByRemainder.length && remainingUnits > 0; i += 1) {
    allocated[sortedByRemainder[i].key] += 1;
    remainingUnits -= 1;
  }

  return allocated;
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

export const summarizeFoodQuality = (
  analyzedFoods: AnalyzedFoodImpact[],
): FoodQualitySummary => {
  const acc = accumulateFoodItems(analyzedFoods);
  const nonSupplementCount = analyzedFoods.length - acc.supplementCount;
  const pct = allocateCaloriePercentages(acc.totalCalories, acc.caloriesByBucket);
  const hasCalories = acc.totalCalories > 0;

  return {
    totalFoodItems: nonSupplementCount,
    wholeCount: acc.counts.wholeCount,
    moderateCount: acc.counts.moderateCount,
    cautionCount: acc.counts.cautionCount,
    ultraProcessedCount: acc.counts.ultraProcessedCount,
    contextDependentCount: acc.counts.contextDependentCount,
    lowConfidenceCount: acc.lowConfidenceCount,
    unverifiedCount: acc.counts.unverifiedCount,
    supplementCount: acc.supplementCount,
    groundingStatus: resolveOverallGroundingStatus(nonSupplementCount, acc),
    wholeCaloriesPct: pct.whole,
    moderateCaloriesPct: pct.moderate,
    processedCaloriesPct: pct.processed,
    unverifiedCaloriesPct: pct.unverified,
    fiberPer1000Kcal: hasCalories
      ? round1(acc.totalFiber / (acc.totalCalories / 1000))
      : 0,
    freeSugarPctOfEnergy: hasCalories
      ? round1(((acc.totalFreeSugars * 4) / acc.totalCalories) * 100)
      : 0,
    satFatPctOfEnergy: hasCalories
      ? round1(((acc.totalSatFat * 9) / acc.totalCalories) * 100)
      : 0,
    transFatGrams: round1(acc.totalTransFat),
    sodiumMg: Math.round(acc.sodiumMg),
    potassiumMg: Math.round(acc.potassiumMg),
    caffeineMg: Math.round(acc.caffeineMg),
    alcoholG: round1(acc.alcoholG),
    omega3G: round1(acc.omega3G),
  };
};
