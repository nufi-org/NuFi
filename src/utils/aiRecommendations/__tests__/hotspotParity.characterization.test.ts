import { MealTime, type Food } from "@/src/screens/home/types";
import type { SurfaceConsumerScope } from "../types";
import {
  analyzeMicronutrients,
  computeIntegratedNutritionPlan,
  createDefaultNutritionSystemState,
} from "@/src/utils/nutritionSystem";
import {
  evaluateRelativeDayPosition,
  isHourInPersonalDinnerBuffer,
  isHourPastPersonalCaffeineCutoff,
  isLocalTimePastFirstMealThreshold,
  resolveCircadianSchedule,
} from "../circadianProfile";
import { buildMealTimeline, deriveBudgetState } from "../contextExtractors/mealTimeline";
import {
  buildAdvisorCacheKey,
  buildAdvisorQueryKey,
  computeMealSnapshotHash,
  parseFoodReferenceLookupPayload,
  parsePersistedAdvisorPayload,
  resetDeprecatedFieldCounters,
  resetSecondaryShimDiagnostics,
  selectUnifiedAdvisorState,
} from "../contracts";
import { generateStructuredAIRecommendation } from "../recommendationEngine";
import {
  clearReferenceLookupCache,
  lookupFoodClassification,
  resolveNutrientMathGrounding,
  resolveWithExternalLookupCache,
} from "../referenceLookup";

describe("aiRecommendations hotspot parity characterization", () => {
  beforeEach(() => {
    clearReferenceLookupCache();
    resetDeprecatedFieldCounters();
    resetSecondaryShimDiagnostics();
  });

  it("captures referenceLookup USDA-gate, heuristic, grounding, and cache-error parity", () => {
    const cases = {
      brandedNoIngredients: lookupFoodClassification({
        name: "Acme Protein Bar",
        dataType: "Branded",
        brandOwner: "Acme Foods",
      }),
      brandedWithAdditives: lookupFoodClassification({
        name: "Acme Protein Bar",
        dataType: "Branded",
        ingredientsText: "whey, maltodextrin, modified starch, emulsifier",
      }),
      foundationOliveOil: lookupFoodClassification({
        name: "Oil, olive, salad or cooking",
        dataType: "Foundation",
      }),
      foundationApple: lookupFoodClassification({
        name: "Apple, raw",
        dataType: "Foundation",
      }),
      friedWholeUnmarked: lookupFoodClassification({
        name: "Fried chicken breast",
        dataType: "SR Legacy",
      }),
      cottageAdditives: lookupFoodClassification({
        name: "Cottage cheese",
        ingredientsText: "carrageenan, guar gum, modified starch",
      }),
      cottageDessert: lookupFoodClassification({
        name: "Cottage cheese gelatin dessert with fruit",
      }),
      cottagePlain: lookupFoodClassification({ name: "Cottage cheese" }),
      culinarySugar: lookupFoodClassification({
        name: "Sugars, granulated",
      }),
      unsweetenedJuice: lookupFoodClassification({
        name: "Unsweetened orange juice",
      }),
      homemadeFries: lookupFoodClassification({
        name: "Homemade air-fried potato fries",
      }),
      industrialFries: lookupFoodClassification({
        name: "Fast food french fries",
        categoryId: 21,
      }),
      unspecifiedFries: lookupFoodClassification({ name: "French fries" }),
      sugaryDrink: lookupFoodClassification({
        name: "Mango smoothie",
        nutrients: {
          calories: 210,
          sugars: 28,
          fiber: 0.5,
          transFat: 0,
          saturatedFat: 0,
          sodiumMg: 20,
          alcoholG: 0,
        },
      }),
      highSugarDairy: lookupFoodClassification({
        name: "Sweet yogurt cup",
        categoryId: 1,
        nutrients: {
          calories: 180,
          sugars: 22,
          fiber: 0,
          transFat: 0,
          saturatedFat: 1.5,
          sodiumMg: 70,
          alcoholG: 0,
        },
      }),
      moderateDish: lookupFoodClassification({
        name: "Grilled rice dish",
        categoryId: 22,
      }),
      cautionCategory: lookupFoodClassification({
        name: "Mystery baked puff",
        categoryId: 18,
      }),
      unverifiedUnknown: lookupFoodClassification({
        name: "Quantum Zorb Snack",
      }),
    };

    const microDefaults = {
      ironMg: 0,
      calciumMg: 0,
      vitaminCMg: 0,
      vitaminDMcg: 0,
      omega3G: 0,
    };

    const grounding = {
      zeroMacros: resolveNutrientMathGrounding(
        { id: "usda-1" },
        {
          calories: 0,
          protein: 0,
          carbs: 0,
          fat: 0,
          fiber: 0,
          sugars: 0,
          saturatedFat: 0,
          transFat: 0,
          sodiumMg: 0,
          potassiumMg: 0,
          caffeineMg: 0,
          alcoholG: 0,
          ...microDefaults,
        },
      ),
      usda: resolveNutrientMathGrounding(
        { food_source: "foundation" },
        {
          calories: 100,
          protein: 2,
          carbs: 20,
          fat: 1,
          fiber: 3,
          sugars: 10,
          saturatedFat: 0,
          transFat: 0,
          sodiumMg: 5,
          potassiumMg: 150,
          caffeineMg: 0,
          alcoholG: 0,
          ...microDefaults,
        },
      ),
      catalogHigh: resolveNutrientMathGrounding(
        { food_code: 12345 },
        {
          calories: 120,
          protein: 4,
          carbs: 15,
          fat: 3,
          fiber: 2,
          sugars: 2,
          saturatedFat: 1,
          transFat: 0,
          sodiumMg: 120,
          potassiumMg: 0,
          caffeineMg: 0,
          alcoholG: 0,
          ...microDefaults,
        },
      ),
      catalogMed: resolveNutrientMathGrounding(
        { category_id: 5 },
        {
          calories: 120,
          protein: 20,
          carbs: 0,
          fat: 3,
          fiber: 0,
          sugars: 0,
          saturatedFat: 0,
          transFat: 0,
          sodiumMg: 0,
          potassiumMg: 0,
          caffeineMg: 0,
          alcoholG: 0,
          ...microDefaults,
        },
      ),
      customFallback: resolveNutrientMathGrounding(
        {},
        {
          calories: 80,
          protein: 1,
          carbs: 10,
          fat: 2,
          fiber: 0,
          sugars: 0,
          saturatedFat: 0,
          transFat: 0,
          sodiumMg: 0,
          potassiumMg: 0,
          caffeineMg: 0,
          alcoholG: 0,
          ...microDefaults,
        },
      ),
    };

    const errorCases = {
      rateLimited: resolveWithExternalLookupCache(
        () => {
          throw new Error("HTTP 429 rate limit exceeded");
        },
        { name: "Test Food" },
      ),
      timeout: resolveWithExternalLookupCache(
        () => {
          throw new Error("Request timed out");
        },
        { name: "Test Food 2" },
      ),
      unavailable: resolveWithExternalLookupCache(
        () => {
          throw new Error("Network down");
        },
        { name: "Test Food 3" },
      ),
    };

    expect({ cases, grounding, errorCases }).toMatchSnapshot();
  });

  it("captures contracts payload parsing, safety gates, selection, and order-stable hashes", () => {
    const foodA = {
      id: "f1",
      name: "Eggs",
      energy: 140,
      protein: 12,
      carbohydrate: 1,
      total_fat: 10,
      multiplier: 1,
    } as never;
    const foodB = {
      id: "f2",
      name: "Oats",
      energy: 200,
      protein: 8,
      carbohydrate: 35,
      total_fat: 4,
      multiplier: 1,
    } as never;

    const hashAB = computeMealSnapshotHash({ [MealTime.Breakfast]: [foodA, foodB] }, 500);
    const hashBA = computeMealSnapshotHash({ [MealTime.Breakfast]: [foodB, foodA] }, 500);
    expect(hashAB).toBe(hashBA);

    const parsedLookup = {
      invalidJson: parseFoodReferenceLookupPayload("{bad"),
      brandedDowngrade: parseFoodReferenceLookupPayload({
        dataType: "branded",
        ingredientsInspected: false,
        recordGroundingStatus: "verified_item",
        novaGroup: 4,
        lookupStatus: "verified",
        sourceName: "Legacy Src",
        groundingStatus: "verified",
      }),
      unknownOriginDowngrade: parseFoodReferenceLookupPayload({
        dataType: "local_catalog",
        ingredientsInspected: true,
        preparationOrigin: "unknown_origin",
        recordGroundingStatus: "verified_item",
      }),
    };

    const parsedAdvisor = {
      legacyUnEnveloped: parsePersistedAdvisorPayload({
        foodImpacts: [
          {
            id: "imp-1",
            recordGroundingStatus: "needs_ingredient_check",
            novaGroup: 4,
            qualityTier: "moderate",
          },
        ],
        "healthiness-point": 75,
        timeOfDayPhase: "morning",
        foodQualitySummary: { processedCaloriesPct: 20 },
      }),
      staleStrict: parsePersistedAdvisorPayload(
        {
          schemaVersion: "0.1.0",
          taxonomyVersion: "0.1.0",
          rulesetVersion: "0.1.0",
          payload: {},
        },
        { strictVersionCheck: true },
      ),
      staleMigrate: parsePersistedAdvisorPayload({
        schemaVersion: "0.1.0",
        taxonomyVersion: "0.1.0",
        rulesetVersion: "0.1.0",
        payload: { evaluationScope: "partial_day" },
      }),
    };

    const legacyHomeScope = "home_card" as SurfaceConsumerScope;
    const selections = {
      missing: selectUnifiedAdvisorState(null, legacyHomeScope),
      missingBoth: selectUnifiedAdvisorState({}, "daily_tips"),
      valid: selectUnifiedAdvisorState(
        {
          evaluationScope: "partial_day",
          diagnostics: { groundingStatus: "verified" } as never,
          dailyContext: {
            evaluationScope: "partial_day",
            timeBindingApplied: true,
            timeBasis: "local_clock",
            budgetState: "within_budget",
            targetsConfigured: true,
          } as never,
          rulesetVersion: "2026.12.r4",
        },
        legacyHomeScope,
      ),
    };

    const keyInput = {
      date: "2026-12-23T12:00:00Z",
      language: "AR",
      stateUpdatedAt: "2026-12-23T10:00:00Z",
      usageSignalsRevision: 4,
      evaluationScope: "partial_day" as const,
      surfaceScope: legacyHomeScope,
      mealSnapshotHash: hashAB,
      timeBucket: "12",
    };

    expect({
      hashAB,
      cacheKey: buildAdvisorCacheKey(keyInput),
      queryKey: buildAdvisorQueryKey(keyInput),
      parsedLookup,
      parsedAdvisor,
      selections,
    }).toMatchSnapshot();
  });

  it("captures circadianProfile bilingual notes, negations, timezones, and relative phases", () => {
    const schedules = {
      nightShift: resolveCircadianSchedule({ nightShift: true, timezone: "Africa/Cairo" }),
      explicit: resolveCircadianSchedule({
        usualWakeTime: "06:30",
        usualBedtime: "22:30",
        timezone: "UTC",
      }),
      notesEn: resolveCircadianSchedule({
        scheduleNotesText: "I wake up at 6:15 am and bedtime 10:45 pm",
      }),
      notesAr: resolveCircadianSchedule({
        scheduleNotesText: "اصحى الساعة 7 صباحا و انام الساعة 2 ليلا",
      }),
      negatedEarly: resolveCircadianSchedule({
        scheduleNotesText: "I am not an early sleeper and never a night owl",
      }),
      earlyBird: resolveCircadianSchedule({
        scheduleNotesText: "very early bird",
      }),
      cairoNorm: resolveCircadianSchedule({ timezone: "Africa/Cairo" }),
      sydneyNorm: resolveCircadianSchedule({ timezone: "Australia/Sydney" }),
    };

    const cairo = schedules.cairoNorm;
    const positions = {
      preWake: evaluateRelativeDayPosition(7.0, cairo),
      morning: evaluateRelativeDayPosition(9.5, cairo),
      midday: evaluateRelativeDayPosition(14.0, cairo),
      afternoon: evaluateRelativeDayPosition(19.0, cairo),
      evening: evaluateRelativeDayPosition(22.0, cairo),
      night: evaluateRelativeDayPosition(0.5, cairo),
      sleepWindow: evaluateRelativeDayPosition(3.5, cairo),
      dinnerBufferAt20: isHourInPersonalDinnerBuffer(20.0, cairo),
      dinnerBufferAt22: isHourInPersonalDinnerBuffer(22.0, cairo),
      caffeineAt17: isHourPastPersonalCaffeineCutoff(17.0, cairo),
      caffeineAt19: isHourPastPersonalCaffeineCutoff(19.0, cairo),
      firstMealLate1330: isLocalTimePastFirstMealThreshold("13:30", cairo),
      firstMealEarly1000: isLocalTimePastFirstMealThreshold("10:00", cairo),
    };

    expect({ schedules, positions }).toMatchSnapshot();
  });

  it("captures mealTimeline ordering stability, timezone shifts, pacing, and spacing parity", () => {
    const slotBreakfast = {
      mealTime: MealTime.Breakfast,
      mealId: "m-b",
      loggedAt: "2026-12-23T08:00:00+02:00",
      rawTimestamps: ["2026-12-23T08:00:00+02:00"],
      calories: 500,
      protein: 35,
      carbs: 50,
      fat: 15,
      timestampIso: "2026-12-23T06:00:00.000Z",
      timestampMs: Date.parse("2026-12-23T06:00:00.000Z"),
    };
    const slotLunch = {
      mealTime: MealTime.Lunch,
      mealId: "m-l",
      loggedAt: "2026-12-23T09:15:00+00:00",
      rawTimestamps: ["2026-12-23T09:15:00+00:00"],
      calories: 950,
      protein: 50,
      carbs: 90,
      fat: 35,
      timestampIso: "2026-12-23T09:15:00.000Z",
      timestampMs: Date.parse("2026-12-23T09:15:00.000Z"),
    };

    const baseTimelineParams = {
      timeBindingApplied: true,
      timeOfDayPhase: "midday" as const,
      localTime: "13:00",
      timezone: "UTC",
      caloriesTarget: 2000,
      targetsConfigured: true,
      budgetState: "within_budget" as const,
      remainingBudgetRatio: 0.27,
      lateNightCaveatActive: false,
    };

    const order1 = buildMealTimeline({
      ...baseTimelineParams,
      slots: [slotBreakfast, slotLunch],
    });
    const order2 = buildMealTimeline({
      ...baseTimelineParams,
      slots: [slotLunch, slotBreakfast],
    });
    expect(order1).toEqual(order2);

    const empty = buildMealTimeline({ ...baseTimelineParams, slots: [] });
    const unverified = buildMealTimeline({
      ...baseTimelineParams,
      timeBindingApplied: false,
      slots: [slotBreakfast],
    });
    const lateLowBudget = buildMealTimeline({
      ...baseTimelineParams,
      timeOfDayPhase: "evening",
      localTime: "21:00",
      remainingBudgetRatio: 0.15,
      budgetState: "near_limit",
      slots: [slotBreakfast, { ...slotLunch, calories: 1200 }],
    });

    expect({
      order1,
      empty,
      unverified,
      lateLowBudget,
      budgetUnconfigured: deriveBudgetState(0, 500, "cut", false),
      budgetNear: deriveBudgetState(2000, 1750, "maintain", true),
      budgetOver: deriveBudgetState(2000, 2050, "cut", true),
    }).toMatchSnapshot();
  });

  it("captures recommendationEngine precedence stability under clinical, conflict, and non-meal states", () => {
    const baseState = createDefaultNutritionSystemState({
      sex: "male",
      age: 32,
      heightCm: 178,
      weightKg: 82,
      goal: "cut",
    });

    const clinicalState = {
      ...baseState,
      profile: {
        ...baseState.profile,
        healthConditions: "hypertension and acid reflux",
      },
      auditLog: [
        {
          code: "ALLERGY_TEXT_CONFLICT",
          severity: "critical",
          message: "Conflict",
          rawText: "peanuts",
        } as never,
      ],
    };
    const makeEmptyMeals = (): Record<MealTime, Food[]> =>
      Object.values(MealTime).reduce(
        (acc, slot) => {
          acc[slot] = [];
          return acc;
        },
        {} as Record<MealTime, Food[]>,
      );

    const clinicalPlan = computeIntegratedNutritionPlan(clinicalState);
    const clinicalMicros = analyzeMicronutrients({
      state: clinicalState,
      plan: clinicalPlan,
    });
    const clinicalAndOver = generateStructuredAIRecommendation(
      {
        date: "2026-12-23",
        nutritionState: clinicalState,
        nutritionPlan: clinicalPlan,
        micronutrientAnalysis: clinicalMicros,
        meals: {
          ...makeEmptyMeals(),
          [MealTime.Dinner]: [
            {
              id: "d1",
              name: "Late salty burger",
              energy: 2300,
              protein: 90,
              carbohydrate: 180,
              total_fat: 120,
              sodium: 2800,
              loggedAt: "2026-12-23T22:15:00Z",
            } as never,
          ],
        },
        waterMl: 500,
        foodHistory: [],
        now: new Date("2026-12-23T22:30:00Z"),
        timezone: "UTC",
      },
      "en",
    );

    const basePlan = computeIntegratedNutritionPlan(baseState);
    const baseMicros = analyzeMicronutrients({
      state: baseState,
      plan: basePlan,
    });
    const waterOnly = generateStructuredAIRecommendation(
      {
        date: "2026-12-23",
        nutritionState: baseState,
        nutritionPlan: basePlan,
        micronutrientAnalysis: baseMicros,
        meals: makeEmptyMeals(),
        waterMl: 750,
        foodHistory: [],
        now: new Date("2026-12-23T14:00:00Z"),
        timezone: "UTC",
      },
      "en",
    );

    expect({
      clinicalPrecedence: clinicalAndOver.dailyContext.appliedConflictPrecedence,
      clinicalOrder: clinicalAndOver.dailyContext.appliedPrecedenceOrder,
      clinicalRecIds: clinicalAndOver.recommendations.map((r) => r.id),
      clinicalSuppressed: clinicalAndOver.dailyContext.suppressedCaveats,
      waterOnlyRecIds: waterOnly.recommendations.map((r) => r.id),
      waterOnlyScenarios: waterOnly.activeScenarios.map((s) => s.id),
    }).toMatchSnapshot();
  });
});
