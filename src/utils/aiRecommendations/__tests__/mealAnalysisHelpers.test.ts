import { createDefaultNutritionSystemState } from "@/src/utils/nutritionSystem";
import type { MicronutrientAnalyzedItem } from "@/src/types/nutritionSystem";
import type { NormalizedRecommendationInput } from "../inputs";
import type { FoodQualitySummary } from "../types";
import { buildTargetsAndMicroBuckets } from "../stages/mealAnalysisHelpers";

const makeInput = (
  items: readonly MicronutrientAnalyzedItem[],
): NormalizedRecommendationInput =>
  ({
    activeTargets: {
      targetCalories: 2000,
      fiberGrams: 28,
      proteinGrams: 120,
      carbsGrams: 250,
      fatGrams: 70,
      hydrationTargetMl: 2200,
    },
    nutritionState: createDefaultNutritionSystemState(),
    sportContext: { dailySweatMinutes: 0 },
    clinicalFlags: {
      hypertension: false,
      heartFailure: false,
      kidneyStones: false,
      kidneyCaution: false,
    },
    waterMl: 500,
    micronutrientAnalysis: { items },
  }) as unknown as NormalizedRecommendationInput;

const foodQualitySummary = { caffeineMg: 0 } as FoodQualitySummary;

const micronutrient = (
  id: string,
  status: MicronutrientAnalyzedItem["status"],
): MicronutrientAnalyzedItem => ({ id, status }) as MicronutrientAnalyzedItem;

describe("buildTargetsAndMicroBuckets", () => {
  it("preserves status buckets and source ordering while excluding no-data items", () => {
    const items = [
      micronutrient("optimal", "optimal"),
      micronutrient("low-critical", "critical_low"),
      micronutrient("low-attention", "attention_low"),
      micronutrient("high-critical", "critical_high"),
      micronutrient("high-attention", "attention_high"),
      micronutrient("unavailable", "no_data"),
    ];

    const result = buildTargetsAndMicroBuckets({
      input: makeInput(items),
      caloriesConsumed: 830.4,
      proteinConsumed: 31.6,
      carbsConsumed: 100.2,
      fatConsumed: 22.1,
      fiberConsumed: 8.2,
      foodQualitySummary,
    });

    expect(result).toMatchObject({
      evaluatedMicrosCount: 5,
      microOptimalCount: 1,
      microCriticalLow: [items[1]],
      microAttentionLow: [items[2]],
      microCriticalHighCount: 1,
      microHigh: [items[3], items[4]],
      targetsSnapshot: {
        caloriesConsumed: 830,
        proteinConsumed: 32,
        carbsConsumed: 100,
        fatConsumed: 22,
        fiberConsumed: 8,
      },
    });
  });

  it("returns empty buckets when analysis is missing or contains only no-data items", () => {
    for (const items of [[], [micronutrient("unavailable", "no_data")]]) {
      const result = buildTargetsAndMicroBuckets({
        input: makeInput(items),
        caloriesConsumed: 0,
        proteinConsumed: 0,
        carbsConsumed: 0,
        fatConsumed: 0,
        fiberConsumed: 0,
        foodQualitySummary,
      });

      expect(result).toMatchObject({
        evaluatedMicrosCount: 0,
        microOptimalCount: 0,
        microCriticalLow: [],
        microAttentionLow: [],
        microCriticalHighCount: 0,
        microHigh: [],
      });
    }
  });
});
