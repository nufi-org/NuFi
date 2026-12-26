import { MealTime, type Food } from "@/src/screens/home/types";
import {
  clearReferenceLookupCache,
  generateStructuredAIRecommendation,
  getReferenceLookupCacheSize,
  lookupFoodClassification,
  REF_FAO_NOVA_2019,
  REF_FAO_WHO,
  resolveWithExternalLookupCache,
  type FoodReferenceLookupProvider,
} from "@/src/utils/aiRecommendations";
import {
  assertNoLocalizationLeaks,
  buildTestRecommendationInput,
  createEmptyTestMeals,
  localizeForTest,
  makeTestFood,
  type TestFoodOverrides,
  type TestInputOptions,
} from "../__fixtures__/testFixtures";

jest.mock("@react-native-async-storage/async-storage", () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("@/src/storage", () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn((key: string) => store.get(key)),
      setItem: jest.fn((key: string, value: string) => {
        store.set(key, value);
      }),
      removeItem: jest.fn((key: string) => {
        store.delete(key);
      }),
    },
  };
});

const makeFood = (overrides: TestFoodOverrides): Food => makeTestFood(overrides, 0);

const buildInput = (
  meals: Record<MealTime, Food[]>,
  options?: Omit<TestInputOptions, "meals">,
) =>
  buildTestRecommendationInput({
    date: options?.date ?? "2026-12-18",
    now: options?.now === undefined ? new Date("2026-12-18T08:00:00") : options.now,
    waterMl: options?.waterMl ?? 400,
    ...options,
    meals,
  });

describe("Reference Lookup — NOVA & Unverified Isolation", () => {
  beforeEach(() => {
    clearReferenceLookupCache();
  });

  it("classifies plain cottage cheese as context_dependent NOVA 3 (FAO 2019) with positives", () => {
    const meals = createEmptyTestMeals();
    meals[MealTime.Breakfast] = [
      makeFood({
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
      buildInput(meals, { now: new Date("2026-12-18T19:30:00") }),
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
      food: makeFood({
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
      food: makeFood({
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
    const meals = createEmptyTestMeals();
    meals[MealTime.Lunch] = [row.food];
    const rec = generateStructuredAIRecommendation(
      buildInput(meals, { now: new Date("2026-12-18T14:00:00") }),
      row.lang,
    );
    const impact = rec.foodImpacts.find((f) => f.id === row.food.id)!;
    expect(impact.lookupStatus).toBe(row.expectedStatus);
    expect(impact.novaGroup).toBe(row.expectedNova);
    expect(impact.qualityTier).toBe(row.expectedTier);
    if (row.expectedSource) {
      expect(impact.lookupSource).toBe(row.expectedSource);
    }
    if (row.expectHomeFryNote) {
      expect(
        impact.cookingAndNutrientNoteRefs.some((r) => r.key.includes("homemadeFryingFatNote")),
      ).toBe(true);
      expect(
        impact.positiveHighlightRefs.some(
          (r) => r.key.includes("potassiumRich") || r.key.includes("wholeBaseEnergy"),
        ),
      ).toBe(true);
    }
    expect(rec.foodQualitySummary.ultraProcessedCount).toBe(0);
    expect(rec.recommendations.some((r) => r.id === "food_quality_ultra_processed")).toBe(false);
  });

  it("returns unverified_lookup with null novaGroup and null sourceName for unknown foods", () => {
    const meals = createEmptyTestMeals();
    meals[MealTime.Lunch] = [
      makeFood({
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
      buildInput(meals, { now: new Date("2026-12-18T19:00:00") }),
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

  it("supports an injected external referenceLookup provider hook, caches results, and handles 429 fallback", () => {
    const customMeals = createEmptyTestMeals();
    customMeals[MealTime.Lunch] = [
      makeFood({ id: "ext-1", name: "Custom Branded Item", category_id: undefined }),
    ];
    const mockProvider: FoodReferenceLookupProvider = () => ({
      lookupStatus: "verified",
      novaGroup: 1,
      sourceName: "USDA FoodData Central #123456",
      sourceNoteKey: "aiRecommendation.lookup.wholeFoodNote",
      isContextDependent: false,
      cookingMethodFlag: null,
    });
    const customRec = generateStructuredAIRecommendation(
      buildInput(customMeals, {
        now: new Date("2026-12-18T19:00:00"),
        referenceLookup: mockProvider,
      }),
      "en",
    );
    expect(customRec.foodImpacts[0]).toMatchObject({
      lookupStatus: "verified",
      novaGroup: 1,
      lookupSource: "USDA FoodData Central #123456",
      qualityTier: "whole_nutrient_dense",
    });

    clearReferenceLookupCache();
    const chicken = makeFood({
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
    const meals = createEmptyTestMeals();
    meals[MealTime.Lunch] = [chicken];

    const calls: string[] = [];
    const countingProvider: FoodReferenceLookupProvider = (q) => {
      calls.push(q.name);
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

    const rec = generateStructuredAIRecommendation(
      buildInput(meals, {
        now: new Date("2026-12-18T13:00:00"),
        referenceLookup: countingProvider,
      }),
      "en",
    );
    expect(rec.foodImpacts[0]).toMatchObject({
      sourceType: "external_provider",
      matchConfidence: "high",
      nutrientSourceType: "usda_fdc",
      nutrientMatchConfidence: "high",
      lookupErrorReason: null,
    });
    expect(getReferenceLookupCacheSize()).toBe(1);

    generateStructuredAIRecommendation(
      buildInput(meals, {
        now: new Date("2026-12-18T13:00:00"),
        referenceLookup: countingProvider,
      }),
      "en",
    );
    expect(calls).toHaveLength(1);
    const cachedRes = resolveWithExternalLookupCache(countingProvider, {
      name: `${chicken.name_en} ${chicken.name_ar}`,
      categoryId: 5,
      dataType: "foundation",
    });
    expect(calls).toHaveLength(1);
    expect(cachedRes?.fromCache).toBe(true);

    const rateLimitedProvider: FoodReferenceLookupProvider = () => {
      throw new Error("HTTP 429 Too Many Requests: rate limit exceeded");
    };
    const rateLimitedRec = generateStructuredAIRecommendation(
      buildInput(meals, {
        now: new Date("2026-12-18T13:00:00"),
        referenceLookup: rateLimitedProvider,
      }),
      "en",
    );
    expect(rateLimitedRec).toBeDefined();

    clearReferenceLookupCache();
    const freshMeals = createEmptyTestMeals();
    freshMeals[MealTime.Lunch] = [
      makeFood({ id: "rate-limited-item", name: "Artisan Granola Bar", category_id: 23 }),
    ];
    const failedRec = generateStructuredAIRecommendation(
      buildInput(freshMeals, {
        now: new Date("2026-12-18T13:00:00"),
        referenceLookup: rateLimitedProvider,
      }),
      "en",
    );
    expect(failedRec.foodImpacts[0]).toMatchObject({
      lookupStatus: "unverified_lookup",
      groundingStatus: "unverified",
      sourceType: "unverified",
      novaGroup: null,
      lookupSource: null,
      lookupErrorReason: "rate_limited",
    });
    expect(failedRec.evaluationScope).toBe("partial_day");
    expect(failedRec.diagnostics.lookupFailureCount).toBe(1);
    expect(failedRec.diagnostics.verdictMode).toBe("provisional");
  });
});

describe("Time-Aware Advisor Guardrails (a)–(f)", () => {
  beforeEach(() => {
    clearReferenceLookupCache();
  });

  it("suppresses final day verdicts on first morning meal and re-enables with 2 evening meals", () => {
    const eggs = makeFood({
      id: "eggs-1",
      name: "Boiled Eggs",
      name_ar: "بيض مسلوق",
      category_id: 1,
      energy: 155,
      protein: 13,
      carbohydrate: 1,
      total_fat: 11,
      fatty_acids: 3.3,
      sodium: 124,
    });
    const morningMeals = createEmptyTestMeals();
    morningMeals[MealTime.Breakfast] = [eggs];

    for (const lang of ["en", "ar"] as const) {
      const rec = generateStructuredAIRecommendation(
        buildInput(morningMeals, { now: new Date("2026-12-18T08:00:00") }),
        lang,
      );
      expect(rec.dailyContext).toMatchObject({
        localTime: "08:00",
        timeOfDay: "morning",
        loggedMealsCount: 1,
        isFirstMealOfDay: true,
        isEarlyInDay: true,
        suppressDayVerdict: true,
      });
      expect(rec.dailyContext.remainingCalories).toBeGreaterThan(0);
      expect(rec.scoreBreakdown.overall).toBeNull();
      expect(rec.scoreBreakdown.macroAlignment).toBeNull();
      expect(rec["healthiness-point"]).toBeNull();
      expect(rec.commentsRef.key).toBe("aiRecommendation.summary.earlyDayMealFocus");
      const loc = localizeForTest(rec, lang);
      assertNoLocalizationLeaks([loc.comments, loc.foodImpacts[0].lookupNote]);
    }

    const twoMeals = createEmptyTestMeals();
    twoMeals[MealTime.Breakfast] = [eggs];
    twoMeals[MealTime.Dinner] = [
      makeFood({
        id: "salmon-dinner",
        name: "Wild Baked Salmon",
        category_id: 15,
        energy: 320,
        protein: 36,
        carbohydrate: 0,
        total_fat: 18,
      }),
    ];
    const eveningRec = generateStructuredAIRecommendation(
      buildInput(twoMeals, { now: new Date("2026-12-18T19:30:00"), waterMl: 1800 }),
      "en",
    );
    expect(eveningRec.dailyContext.suppressDayVerdict).toBe(false);
    expect(typeof eveningRec.scoreBreakdown.overall).toBe("number");
    expect(typeof eveningRec["healthiness-point"]).toBe("number");
  });

  it("(a) differentiates heavy meal at 09:00 vs 23:00 and spares light late-night snacks", () => {
    const steak = makeFood({
      id: "heavy-steak",
      name: "Ribeye Steak & Butter Mash",
      category_id: 13,
      energy: 950,
      protein: 52,
      carbohydrate: 58,
      total_fat: 48,
      fatty_acids: 18,
      sodium: 780,
    });
    const morningMeals = createEmptyTestMeals();
    morningMeals[MealTime.Breakfast] = [steak];
    const rec9am = generateStructuredAIRecommendation(
      buildInput(morningMeals, { now: new Date("2026-12-18T09:00:00"), waterMl: 1200 }),
      "en",
    );
    const nightMeals = createEmptyTestMeals();
    nightMeals[MealTime.Dinner] = [steak];
    const rec11pm = generateStructuredAIRecommendation(
      buildInput(nightMeals, { now: new Date("2026-12-18T23:00:00"), waterMl: 1200 }),
      "en",
    );

    expect(rec9am.dailyContext.timeOfDay).toBe("morning");
    expect(rec9am.recommendations.some((r) => r.id === "late_night_circadian")).toBe(false);
    expect(rec11pm.dailyContext.timeOfDay).toBe("late_night");
    expect(rec11pm.recommendations.some((r) => r.id === "late_night_circadian")).toBe(true);
    expect(rec11pm.activeScenarios.some((s) => s.id === "late_heavy_meal")).toBe(true);
    expect(rec11pm.dailyContext.appliedConflictPrecedence).toContain(
      "late_night_caveat > first_meal_leniency",
    );
    expect(rec11pm.scoreBreakdown.recoveryAndTiming!).toBeLessThan(
      rec9am.scoreBreakdown.recoveryAndTiming!,
    );

    const lightNight = createEmptyTestMeals();
    lightNight[MealTime.Dinner] = [
      makeFood({
        id: "light-yogurt",
        name: "Plain Yogurt",
        category_id: 1,
        energy: 140,
        protein: 14,
        carbohydrate: 12,
        total_fat: 3,
        fatty_acids: 1.5,
        sodium: 70,
      }),
    ];
    const lightRec = generateStructuredAIRecommendation(
      buildInput(lightNight, { now: new Date("2026-12-18T23:00:00"), waterMl: 1800 }),
      "en",
    );
    expect(lightRec.recommendations.some((r) => r.id === "late_night_circadian")).toBe(false);
    expect(lightRec.scoreBreakdown.recoveryAndTiming).toBe(rec9am.scoreBreakdown.recoveryAndTiming);
  });

  it("(b)–(d) handles late first meal pacing, over_budget precedence, and unverified timestamps/timezones", () => {
    const lateMeals = createEmptyTestMeals();
    lateMeals[MealTime.Lunch] = [
      makeFood({
        id: "late-first-chicken",
        name: "Grilled Chicken Salad Bowl",
        category_id: 5,
        energy: 520,
        protein: 45,
        carbohydrate: 36,
        total_fat: 18,
        fiber_total: 7,
        sodium: 340,
        loggedAt: "2026-12-18T14:30:00",
      }),
    ];
    const lateRec = generateStructuredAIRecommendation(
      buildInput(lateMeals, { now: new Date("2026-12-18T15:00:00"), waterMl: 1100 }),
      "en",
    );
    expect(lateRec.dailyContext).toMatchObject({
      loggedMealsCount: 1,
      isFirstMealOfDay: true,
      firstMealLocalTime: "14:30",
      hoursSinceLastMeal: 0.5,
      budgetState: "within_budget",
      suppressDayVerdict: true,
    });
    expect(lateRec.dailyContext.remainingBudgetRatio).toBeGreaterThan(0.5);
    expect(lateRec.recommendations.some((r) => r.id === "late_first_meal_pacing")).toBe(true);
    expect(lateRec.recommendations.some((r) => r.id === "skipped_breakfast_pattern")).toBe(false);

    const overMeals = createEmptyTestMeals();
    overMeals[MealTime.Dinner] = [
      makeFood({
        id: "giant-feast",
        name: "Giant Restaurant Combo",
        category_id: 21,
        energy: 2850,
        protein: 90,
        carbohydrate: 280,
        total_fat: 135,
        fatty_acids: 44,
        sodium: 3100,
      }),
    ];
    const overRec = generateStructuredAIRecommendation(
      buildInput(overMeals, { now: new Date("2026-12-18T22:30:00"), waterMl: 1400 }),
      "en",
    );
    expect(overRec.dailyContext.budgetState).toBe("over_budget");
    expect(overRec.dailyContext.suppressDayVerdict).toBe(false);
    expect(overRec.scoreBreakdown.overall).not.toBeNull();
    expect(overRec.dailyContext.appliedConflictPrecedence).toContain(
      "over_budget > late_night_caveat",
    );
    expect(overRec.dailyContext.appliedConflictPrecedence).toContain(
      "over_budget > first_meal_leniency",
    );
    expect(overRec.recommendations[0].id).toBe("calorie_surplus_alert");
    expect(overRec.recommendations.some((r) => r.id === "late_night_circadian")).toBe(true);

    const unvMeals = createEmptyTestMeals();
    unvMeals[MealTime.Breakfast] = [
      makeFood({ id: "eggs-unverified", name: "Boiled Eggs", category_id: 1, energy: 210 }),
    ];
    const missingNowRec = generateStructuredAIRecommendation(
      buildInput(unvMeals, { now: null, waterMl: 800 }),
      "en",
    );
    const badTzRec = generateStructuredAIRecommendation(
      buildInput(unvMeals, {
        now: new Date("2026-12-18T14:00:00"),
        timezone: "Invalid/FakeZone",
        waterMl: 800,
      }),
      "ar",
    );
    for (const rec of [missingNowRec, badTzRec]) {
      expect(rec.dailyContext).toMatchObject({
        timeBindingApplied: false,
        timeBasis: "time_unverified",
        timeOfDay: "unverified",
        localTime: null,
        firstMealLocalTime: null,
        hoursSinceLastMeal: null,
      });
      expect(rec.timeOfDayPhase).toBe("unverified");
      expect(rec.commentsRef.key).toBe("aiRecommendation.summary.timeUnverifiedMealFocus");
      for (const forbidden of [
        "late_night_circadian",
        "skipped_breakfast_pattern",
        "late_first_meal_pacing",
        "morning_start_fuel",
      ]) {
        expect(rec.recommendations.some((r) => r.id === forbidden)).toBe(false);
      }
    }
    const locAr = localizeForTest(badTzRec, "ar");
    assertNoLocalizationLeaks([locAr.comments]);
    expect(locAr.comments).not.toContain("null");
  });

  it("(f) emits day_plan, handles unconfigured targets, and maps groundingStatus cleanly", () => {
    const empty = createEmptyTestMeals();
    for (const lang of ["en", "ar"] as const) {
      const rec = generateStructuredAIRecommendation(
        buildInput(empty, { now: new Date("2026-12-18T09:00:00"), timezone: "UTC", waterMl: 0 }),
        lang,
      );
      expect(rec.evaluationScope).toBe("day_plan");
      expect(rec.dailyContext.verdictMode).toBe("opening_plan");
      expect(rec.recommendations.some((r) => r.id === "morning_start_fuel")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "strong_daily_alignment")).toBe(false);
      const loc = localizeForTest(rec, lang);
      expect(loc.comments).not.toMatch(/not[_\s]?(evaluated|rated)[_\s]?yet|لم\s*يُ?قي[َّ]?م\s*بعد/i);
      assertNoLocalizationLeaks([loc.comments, loc.suggestions]);
    }

    const unverifiedEmpty = generateStructuredAIRecommendation(
      buildInput(empty, { now: null, waterMl: 0 }),
      "en",
    );
    expect(unverifiedEmpty.recommendations[0].id).toBe("day_plan_unverified_time");

    const unconfiguredRec = generateStructuredAIRecommendation(
      buildInput(empty, {
        now: new Date("2026-12-18T09:00:00"),
        waterMl: 0,
        mutateState: (s) => {
          s.profile.weightKg = 0;
          s.profile.heightCm = 0;
        },
      }),
      "en",
    );
    expect(unconfiguredRec.dailyContext.targetsConfigured).toBe(false);
    expect(unconfiguredRec.dailyContext.budgetState).toBe("unconfigured");
    expect(unconfiguredRec.diagnostics.remainingBudgetRatio).toBeNull();
    expect(unconfiguredRec.commentsRef.key).toBe("aiRecommendation.summary.noFoodQualitative");
    expect(unconfiguredRec.recommendations[0].body.key).toBe(
      "aiRecommendation.recs.morningStartQualitativeBody",
    );

    const mixedMeals = createEmptyTestMeals();
    mixedMeals[MealTime.Lunch] = [
      makeFood({ id: "g-verified", name: "Boiled Eggs", category_id: 1 }),
      makeFood({ id: "g-ambiguous", name: "Plain Cottage Cheese", category_id: 1 }),
      makeFood({ id: "g-unverified", name: "Zyxq Unknown Dish", category_id: undefined }),
    ];
    const mixedRec = generateStructuredAIRecommendation(
      buildInput(mixedMeals, { now: new Date("2026-12-18T13:00:00") }),
      "en",
    );
    expect(mixedRec.foodImpacts.find((f) => f.id === "g-verified")?.groundingStatus).toBe(
      "verified",
    );
    expect(mixedRec.foodImpacts.find((f) => f.id === "g-ambiguous")?.groundingStatus).toBe(
      "ambiguous",
    );
    expect(mixedRec.foodImpacts.find((f) => f.id === "g-unverified")?.groundingStatus).toBe(
      "unverified",
    );
    expect(mixedRec.foodQualitySummary.groundingStatus).toBe("low_confidence");

    const lowConfRec = generateStructuredAIRecommendation(
      buildInput(
        {
          ...createEmptyTestMeals(),
          [MealTime.Lunch]: [makeFood({ id: "g-low", name: "Homemade Lentil Soup" })],
        },
        {
          now: new Date("2026-12-18T13:00:00"),
          referenceLookup: () => ({
            lookupStatus: "verified",
            novaGroup: 1,
            sourceName: "Approximate Category Match",
            sourceNoteKey: "aiRecommendation.lookup.wholeFoodNote",
            isContextDependent: false,
            matchConfidence: "low",
          }),
        },
      ),
      "en",
    );
    expect(lowConfRec.foodImpacts[0].groundingStatus).toBe("low_confidence");
    expect(lowConfRec.foodQualitySummary.lowConfidenceCount).toBe(1);
    expect(lowConfRec.foodQualitySummary.groundingStatus).toBe("low_confidence");
  });
});

describe("Meal Timeline Sequencing (g) & 100% Calorie Accounting", () => {
  beforeEach(() => {
    clearReferenceLookupCache();
  });

  const buildTwoTimedMeals = (firstIso: string, secondIso: string) => {
    const m = createEmptyTestMeals();
    m[MealTime.Breakfast] = [
      makeFood({
        id: "sp-1",
        name: "Oats and Yogurt",
        category_id: 1,
        energy: 450,
        protein: 28,
        carbohydrate: 54,
        total_fat: 12,
        fiber_total: 7,
        sodium: 200,
        loggedAt: firstIso,
      }),
    ];
    m[MealTime.Lunch] = [
      makeFood({
        id: "sp-2",
        name: "Grilled Chicken Salad",
        category_id: 1,
        energy: 500,
        protein: 42,
        carbohydrate: 36,
        total_fat: 16,
        fiber_total: 6,
        sodium: 450,
        loggedAt: secondIso,
      }),
    ];
    return m;
  };

  it("(g) couples sequence index, spacing patterns, cumulative pacing, and unverified timestamps", () => {
    const singleMeals = createEmptyTestMeals();
    singleMeals[MealTime.Breakfast] = [
      makeFood({
        id: "seq-chicken",
        name: "Grilled Chicken Salad",
        category_id: 1,
        energy: 420,
        protein: 40,
        carbohydrate: 24,
        total_fat: 14,
        fiber_total: 6,
        sodium: 380,
        loggedAt: "2026-12-18T10:10:00Z",
      }),
    ];
    const singleRec = generateStructuredAIRecommendation(
      buildInput(singleMeals, {
        now: new Date("2026-12-18T10:30:00Z"),
        timezone: "UTC",
        waterMl: 400,
      }),
      "en",
    );
    expect(singleRec.dailyContext.mealSequenceIndex).toBe(1);
    expect(singleRec.dailyContext.mealTimestampsLocal).toEqual(["10:10"]);
    expect(singleRec.dailyContext.remainingDayFraction).toBeCloseTo(0.78, 1);
    expect(singleRec.diagnostics.sequenceVerified).toBe(true);
    expect(localizeForTest(singleRec, "en").sequenceFact).toContain("Meal 1 of 1 at 10:10");

    const noTsMeals = createEmptyTestMeals();
    noTsMeals[MealTime.Breakfast] = [
      makeFood({ id: "seq-no-ts", name: "Grilled Chicken Salad", category_id: 1, energy: 420 }),
    ];
    const noTsRec = generateStructuredAIRecommendation(
      buildInput(noTsMeals, { now: new Date("2026-12-18T10:30:00Z"), timezone: "UTC" }),
      "en",
    );
    expect(noTsRec.diagnostics.sequenceVerified).toBe(false);
    expect(localizeForTest(noTsRec, "en").sequenceFact.toLowerCase()).toContain(
      "could not be verified",
    );

    const clustered = generateStructuredAIRecommendation(
      buildInput(buildTwoTimedMeals("2026-12-18T11:00:00Z", "2026-12-18T11:45:00Z"), {
        now: new Date("2026-12-18T18:30:00Z"),
        timezone: "UTC",
        waterMl: 1200,
      }),
      "en",
    );
    const balanced = generateStructuredAIRecommendation(
      buildInput(buildTwoTimedMeals("2026-12-18T08:30:00Z", "2026-12-18T13:30:00Z"), {
        now: new Date("2026-12-18T18:30:00Z"),
        timezone: "UTC",
        waterMl: 1200,
      }),
      "en",
    );
    const longGap = generateStructuredAIRecommendation(
      buildInput(buildTwoTimedMeals("2026-12-18T07:30:00Z", "2026-12-18T17:30:00Z"), {
        now: new Date("2026-12-18T18:30:00Z"),
        timezone: "UTC",
        waterMl: 1200,
      }),
      "en",
    );
    expect(clustered.dailyContext.mealTimeline.spacingPattern).toBe("clustered");
    expect(balanced.dailyContext.mealTimeline.spacingPattern).toBe("balanced");
    expect(longGap.dailyContext.mealTimeline.spacingPattern).toBe("long_gap");
    expect(clustered.dailyContext.mealSpacingHours).toEqual([0.8]);
    expect(balanced.dailyContext.mealSpacingHours).toEqual([5]);
    expect(longGap.dailyContext.mealSpacingHours).toEqual([10]);
    expect(clustered.scoreBreakdown.recoveryAndTiming!).toBeLessThan(
      balanced.scoreBreakdown.recoveryAndTiming!,
    );
    expect(longGap.scoreBreakdown.recoveryAndTiming!).toBeLessThan(
      balanced.scoreBreakdown.recoveryAndTiming!,
    );
    expect(localizeForTest(balanced, "en").sequenceFact).toContain(
      "Meal 2 of 2 at 13:30 after a 5h gap",
    );

    const buildEvening = (priorCalories: number) => {
      const m = createEmptyTestMeals();
      m[MealTime.Lunch] = [
        makeFood({
          id: "prior-meal",
          name: "Chicken Rice Bowl",
          category_id: 1,
          energy: priorCalories,
          protein: 50,
          carbohydrate: 80,
          total_fat: 18,
          fiber_total: 6,
          sodium: 500,
          loggedAt: "2026-12-18T13:00:00Z",
        }),
      ];
      m[MealTime.Dinner] = [
        makeFood({
          id: "shared-dinner",
          name: "Grilled Chicken Salad",
          category_id: 1,
          energy: 520,
          protein: 44,
          carbohydrate: 30,
          total_fat: 18,
          fiber_total: 7,
          sodium: 420,
          loggedAt: "2026-12-18T20:00:00Z",
        }),
      ];
      return m;
    };
    const lowCum = generateStructuredAIRecommendation(
      buildInput(buildEvening(450), {
        now: new Date("2026-12-18T20:30:00Z"),
        timezone: "UTC",
        waterMl: 1800,
      }),
      "en",
    );
    const highCum = generateStructuredAIRecommendation(
      buildInput(buildEvening(1450), {
        now: new Date("2026-12-18T20:30:00Z"),
        timezone: "UTC",
        waterMl: 1800,
      }),
      "en",
    );
    expect(lowCum.dailyContext.mealTimeline.pacingStatus).toBe("on_pace");
    expect(highCum.dailyContext.mealTimeline.pacingStatus).toBe("late_low_budget");
    expect(highCum.scoreBreakdown.overall!).toBeLessThan(lowCum.scoreBreakdown.overall!);
    expect(highCum.diagnostics.dayFitDelta).toBeLessThan(0);
    expect(highCum.foodImpacts.find((f) => f.id === "shared-dinner")?.groundingStatus).toBe(
      "verified",
    );

    const frontMeals = createEmptyTestMeals();
    frontMeals[MealTime.Breakfast] = [
      makeFood({
        id: "fl-1",
        name: "Steak and Eggs",
        category_id: 1,
        energy: 850,
        protein: 52,
        carbohydrate: 40,
        total_fat: 48,
        sodium: 700,
        loggedAt: "2026-12-18T09:00:00Z",
      }),
    ];
    frontMeals[MealTime.Lunch] = [
      makeFood({
        id: "fl-2",
        name: "Chicken Rice Bowl",
        category_id: 1,
        energy: 800,
        protein: 46,
        carbohydrate: 85,
        total_fat: 26,
        sodium: 700,
        loggedAt: "2026-12-18T14:00:00Z",
      }),
    ];
    const frontRec = generateStructuredAIRecommendation(
      buildInput(frontMeals, {
        now: new Date("2026-12-18T15:30:00Z"),
        timezone: "UTC",
        waterMl: 1400,
      }),
      "en",
    );
    expect(frontRec.dailyContext.mealTimeline.pacingStatus).toBe("front_loaded");
    expect(frontRec.recommendations.some((r) => r.id === "budget_front_loaded")).toBe(true);
    expect(localizeForTest(frontRec, "en").sequenceFact).toContain("before evening");
  });

  it("accounts for 100% of logged calories across whole, moderate, processed, and unverified buckets", () => {
    const mixedMeals = createEmptyTestMeals();
    mixedMeals[MealTime.Breakfast] = [
      makeFood({
        id: "whole-oats",
        name: "Fresh Apple",
        category_id: 9,
        energy: 350,
        protein: 1,
        carbohydrate: 90,
        total_fat: 1,
        fiber_total: 12,
        sodium: 5,
      }),
    ];
    mixedMeals[MealTime.Lunch] = [
      makeFood({
        id: "moderate-cottage",
        name: "Plain Cottage Cheese",
        category_id: 26,
        energy: 650,
        protein: 65,
        carbohydrate: 18,
        total_fat: 25,
        sodium: 300,
      }),
    ];
    mixedMeals[MealTime.Dinner] = [
      makeFood({
        id: "mystery-dish",
        name: "Unlisted Local Dish",
        category_id: undefined,
        energy: 333,
        protein: 12,
        carbohydrate: 40,
        total_fat: 12,
        sodium: 200,
      }),
    ];

    for (const lang of ["en", "ar"] as const) {
      const rec = generateStructuredAIRecommendation(
        buildInput(mixedMeals, {
          now: new Date("2026-12-18T20:00:00Z"),
          timezone: "UTC",
          waterMl: 1800,
        }),
        lang,
      );
      const fq = rec.foodQualitySummary;
      expect(
        fq.wholeCaloriesPct +
          fq.moderateCaloriesPct +
          fq.processedCaloriesPct +
          fq.unverifiedCaloriesPct,
      ).toBe(100);
      expect(fq.wholeCaloriesPct).toBeGreaterThan(0);
      expect(fq.moderateCaloriesPct).toBeGreaterThan(0);
      expect(fq.unverifiedCaloriesPct).toBeGreaterThan(0);
      expect(fq.processedCaloriesPct).toBe(0);
      expect(rec.commentsRef.key).toBe("aiRecommendation.summary.loggedOverviewWithUnverified");
      const loc = localizeForTest(rec, lang);
      assertNoLocalizationLeaks([loc.comments]);
      expect(loc.comments).toContain(`${fq.wholeCaloriesPct}%`);
      expect(loc.comments).toContain(`${fq.moderateCaloriesPct}%`);
      expect(loc.comments).toContain(`${fq.unverifiedCaloriesPct}%`);
    }

    const verifiedMeals = createEmptyTestMeals();
    verifiedMeals[MealTime.Breakfast] = mixedMeals[MealTime.Breakfast];
    verifiedMeals[MealTime.Lunch] = mixedMeals[MealTime.Lunch];
    const verifiedRec = generateStructuredAIRecommendation(
      buildInput(verifiedMeals, {
        now: new Date("2026-12-18T20:00:00Z"),
        timezone: "UTC",
        waterMl: 1800,
      }),
      "ar",
    );
    expect(verifiedRec.foodQualitySummary.unverifiedCaloriesPct).toBe(0);
    expect(
      verifiedRec.foodQualitySummary.wholeCaloriesPct +
        verifiedRec.foodQualitySummary.moderateCaloriesPct +
        verifiedRec.foodQualitySummary.processedCaloriesPct,
    ).toBe(100);
    expect(verifiedRec.commentsRef.key).toBe("aiRecommendation.summary.loggedOverview");
    const locAr = localizeForTest(verifiedRec, "ar");
    assertNoLocalizationLeaks([locAr.comments]);
    expect(locAr.comments).toContain(`${verifiedRec.foodQualitySummary.wholeCaloriesPct}%`);
    expect(locAr.comments).toContain(`${verifiedRec.foodQualitySummary.moderateCaloriesPct}%`);
  });
});
