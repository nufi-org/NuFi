import * as testHarness from "../__fixtures__/testHarness";
import { MealTime, type Food } from "@/src/screens/home/types";
import {
  clearReferenceLookupCache,
  generateStructuredAIRecommendation,
  getReferenceLookupCacheSize,
  resolveWithExternalLookupCache,
  type FoodReferenceLookupProvider,
} from "@/src/utils/aiRecommendations";

describe("Reference Lookup — External Provider, Cache & 429 Fallback", () => {
  beforeEach(() => {
    clearReferenceLookupCache();
  });

  const buildMeal = (
    id: string,
    name: string,
    overrides: Partial<Food> = {},
  ) => {
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      testHarness.makeReferenceFood({
        id,
        name,
        ...overrides,
      }),
    ];
    return meals;
  };

  it("accepts an injected external reference provider", () => {
    const provider: FoodReferenceLookupProvider = () => ({
      lookupStatus: "verified",
      novaGroup: 1,
      sourceName: "USDA FoodData Central #123456",
      sourceNoteKey: "aiRecommendation.lookup.wholeFoodNote",
      isContextDependent: false,
      cookingMethodFlag: null,
    });
    const recommendation = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(
        buildMeal("ext-1", "Custom Branded Item", { category_id: undefined }),
        {
          now: new Date("2026-12-18T19:00:00"),
          referenceLookup: provider,
        },
      ),
      "en",
    );
    expect(recommendation.foodImpacts[0]).toMatchObject({
      lookupStatus: "verified",
      novaGroup: 1,
      lookupSource: "USDA FoodData Central #123456",
      qualityTier: "whole_nutrient_dense",
    });
  });

  it("caches external provider results without repeating provider calls", () => {
    const chicken = testHarness.makeReferenceFood({
      id: "usda-1234",
      name: "Grilled Chicken Breast",
      food_source: "foundation",
      category_id: 5,
      energy: 220,
      protein: 40,
      carbohydrate: 0,
      total_fat: 5,
      sodium: 90,
      potassium: 380,
      fiber_total: 0,
    });
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Lunch] = [chicken];
    const calls: string[] = [];
    const provider: FoodReferenceLookupProvider = (query) => {
      calls.push(query.name);
      return {
        lookupStatus: "verified",
        novaGroup: 1,
        sourceName: "Open Food Facts NOVA",
        sourceNoteKey: "aiRecommendation.lookup.wholeFoodNote",
        isContextDependent: false,
        sourceType: "external_provider",
        matchConfidence: "high",
      };
    };
    const input = testHarness.buildReferenceInput(meals, {
      now: new Date("2026-12-18T13:00:00"),
      referenceLookup: provider,
    });
    const recommendation = generateStructuredAIRecommendation(input, "en");
    expect(recommendation.foodImpacts[0]).toMatchObject({
      sourceType: "external_provider",
      matchConfidence: "high",
      nutrientSourceType: "usda_fdc",
      nutrientMatchConfidence: "high",
      lookupErrorReason: null,
    });
    expect(getReferenceLookupCacheSize()).toBe(1);

    generateStructuredAIRecommendation(input, "en");
    expect(calls).toHaveLength(1);
    const cached = resolveWithExternalLookupCache(provider, {
      name: `${chicken.name_en} ${chicken.name_ar}`,
      categoryId: 5,
      dataType: "foundation",
    });
    expect(calls).toHaveLength(1);
    expect(cached?.fromCache).toBe(true);
  });

  it("falls back to unverified results on provider rate limits", () => {
    const provider: FoodReferenceLookupProvider = () => {
      throw new Error("HTTP 429 Too Many Requests: rate limit exceeded");
    };
    const rateLimited = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(
        buildMeal("usda-1234", "Grilled Chicken Breast", {
          category_id: 5,
          food_source: "foundation",
        }),
        {
          now: new Date("2026-12-18T13:00:00"),
          referenceLookup: provider,
        },
      ),
      "en",
    );
    expect(rateLimited).toBeDefined();

    clearReferenceLookupCache();
    const failed = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(
        buildMeal("rate-limited-item", "Artisan Granola Bar", {
          category_id: 23,
        }),
        {
          now: new Date("2026-12-18T13:00:00"),
          referenceLookup: provider,
        },
      ),
      "en",
    );
    expect(failed.foodImpacts[0]).toMatchObject({
      lookupStatus: "unverified_lookup",
      groundingStatus: "unverified",
      sourceType: "unverified",
      novaGroup: null,
      lookupSource: null,
      lookupErrorReason: "rate_limited",
    });
    expect(failed.evaluationScope).toBe("partial_day");
    expect(failed.diagnostics.lookupFailureCount).toBe(1);
    expect(failed.diagnostics.verdictMode).toBe("provisional");
  });
});
