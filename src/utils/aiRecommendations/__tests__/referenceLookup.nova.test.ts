import * as testHarness from "../__fixtures__/testHarness";
import { MealTime } from "@/src/screens/home/types";
import { clearReferenceLookupCache, generateStructuredAIRecommendation, lookupFoodClassification, REF_FAO_NOVA_2019, REF_FAO_WHO } from "@/src/utils/aiRecommendations";

type ReferenceNuanceRow = {
  label: string;
  food: ReturnType<typeof testHarness.makeReferenceFood>;
  lang: "en" | "ar";
  expectedStatus: string;
  expectedNova: number | null;
  expectedSource?: string;
  expectedTier: string;
  expectHomeFryNote: boolean;
};

function assertHomeFryNuance(impact: ReturnType<typeof generateStructuredAIRecommendation>["foodImpacts"][number]) {
  expect(
    impact.cookingAndNutrientNoteRefs.some((r) => r.key.includes("homemadeFryingFatNote")),
  ).toBe(true);
  expect(
    impact.positiveHighlightRefs.some(
      (r) => r.key.includes("potassiumRich") || r.key.includes("wholeBaseEnergy"),
    ),
  ).toBe(true);
}

function assertReferenceNuance(row: ReferenceNuanceRow) {
  const meals = testHarness.createEmptyTestMeals();
  meals[MealTime.Lunch] = [row.food];
  const rec = generateStructuredAIRecommendation(
    testHarness.buildReferenceInput(meals, { now: new Date("2026-12-18T14:00:00") }),
    row.lang,
  );
  const impact = rec.foodImpacts.find((f) => f.id === row.food.id)!;
  expect(impact.lookupStatus).toBe(row.expectedStatus);
  expect(impact.novaGroup).toBe(row.expectedNova);
  expect(impact.qualityTier).toBe(row.expectedTier);
  if (row.expectedSource) expect(impact.lookupSource).toBe(row.expectedSource);
  if (row.expectHomeFryNote) assertHomeFryNuance(impact);
  expect(rec.foodQualitySummary.ultraProcessedCount).toBe(0);
  expect(rec.recommendations.some((r) => r.id === "food_quality_ultra_processed")).toBe(false);
}

describe("Reference Lookup — NOVA & Unverified Isolation", () => {
  beforeEach(() => {
    clearReferenceLookupCache();
  });

  it("classifies plain cottage cheese as context_dependent NOVA 3 (FAO 2019) with positives", () => {
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Breakfast] = [
      testHarness.makeReferenceFood({
        id: "cottage-plain",
        name: "Plain Cottage Cheese",
        name_ar: "جبن قريش سادة",
        category_id: 1,
        energy: 180,
        protein: 22,
        carbohydrate: 6,
        total_fat: 8,
        fatty_acids: 4,
        sodium: 480,
        calcium: 160,
      }),
    ];
    const rec = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(meals, { now: new Date("2026-12-18T19:30:00") }),
      "en",
    );
    const impact = rec.foodImpacts.find((f) => f.id === "cottage-plain")!;
    expect(impact).toMatchObject({
      lookupStatus: "context_dependent",
      novaGroup: 3,
      lookupSource: REF_FAO_NOVA_2019,
      qualityTier: "context_dependent",
      impactTone: "positive",
    });
    expect(
      impact.positiveHighlightRefs.some(
        (r) => r.key.includes("protein") || r.key.includes("leanProtein"),
      ),
    ).toBe(true);
    expect(impact.positiveHighlightRefs.some((r) => r.key.includes("calciumSupport"))).toBe(true);
    expect(rec.foodQualitySummary).toMatchObject({
      ultraProcessedCount: 0,
      contextDependentCount: 1,
      processedCaloriesPct: 0,
      moderateCaloriesPct: 100,
    });
    expect(rec.recommendations.some((r) => r.id === "food_quality_ultra_processed")).toBe(false);
  });

  it.each([
    {
      label: "commercial cottage cheese with industrial additives",
      query: {
        name: "Commercial Cottage Cheese",
        categoryId: 26,
        ingredientsText: "Cultured milk, modified starch, guar gum, artificial flavor",
      },
      expectedStatus: "verified",
      expectedNova: 4,
      expectedSource: REF_FAO_NOVA_2019,
    },
    {
      label: "fast-food fries (category 21)",
      query: { name: "Fast Food French Fries", categoryId: 21 },
      expectedStatus: "verified",
      expectedNova: 4,
    },
  ])("classifies $label as verified NOVA $expectedNova", (row) => {
    const result = lookupFoodClassification(row.query);
    expect(result.lookupStatus).toBe(row.expectedStatus);
    expect(result.novaGroup).toBe(row.expectedNova);
    if (row.expectedSource) {
      expect(result.sourceName).toBe(row.expectedSource);
    }
  });

  it.each([
    {
      label: "homemade fried potatoes",
      food: testHarness.makeReferenceFood({
        id: "fries-home",
        name: "Homemade Fried Potatoes",
        name_ar: "بطاطس مقلية بيتي",
        category_id: 11,
        energy: 310,
        protein: 4,
        carbohydrate: 42,
        total_fat: 14,
        fatty_acids: 2,
        potassium: 520,
        sodium: 210,
      }),
      lang: "en" as const,
      expectedStatus: "verified",
      expectedNova: 1,
      expectedSource: REF_FAO_WHO,
      expectedTier: "balanced_moderate",
      expectHomeFryNote: true,
    },
    {
      label: "unspecified fried potatoes",
      food: testHarness.makeReferenceFood({
        id: "fries-unspecified",
        name: "بطاطس مقلية",
        name_en: "Fried Potatoes",
        name_ar: "بطاطس مقلية",
        category_id: 11,
        energy: 340,
        protein: 4,
        carbohydrate: 46,
        total_fat: 16,
        fatty_acids: 3,
        potassium: 480,
        sodium: 290,
      }),
      lang: "ar" as const,
      expectedStatus: "context_dependent",
      expectedNova: null,
      expectedTier: "context_dependent",
      expectHomeFryNote: false,
    },
  ])("preserves nuance for $label", (row) => {
    assertReferenceNuance(row as ReferenceNuanceRow);
  });

  it("returns unverified_lookup with null novaGroup and null sourceName for unknown foods", () => {
    const meals = testHarness.createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      testHarness.makeReferenceFood({
        id: "mystery-1",
        name: "Zyxq Mystery Dish",
        name_ar: "طبق غامض غير معروف",
        category_id: undefined,
        wweia_category_number: 0,
        energy: 250,
        protein: 8,
        carbohydrate: 30,
        total_fat: 10,
        sodium: 220,
      }),
    ];
    const rec = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(meals, { now: new Date("2026-12-18T19:00:00") }),
      "en",
    );
    const impact = rec.foodImpacts.find((f) => f.id === "mystery-1")!;
    expect(impact).toMatchObject({
      lookupStatus: "unverified_lookup",
      novaGroup: null,
      lookupSource: null,
      qualityTier: "unverified",
    });
    expect(rec.foodQualitySummary).toMatchObject({
      unverifiedCount: 1,
      ultraProcessedCount: 0,
      processedCaloriesPct: 0,
      unverifiedCaloriesPct: 100,
    });
  });

  
});
