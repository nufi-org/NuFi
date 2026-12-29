import { MealTime, type Food } from "@/src/screens/home/types";
import type {
  IntegratedNutritionPlan,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import {
  RULESET_VERSION,
  TIMING_AND_PACING_THRESHOLDS,
  buildAdvisorCacheKey,
  buildAdvisorQueryKey,
  buildDeterministicAdvisorFallback,
  computeMealSnapshotHash,
  generateStructuredAIRecommendation,
  getSecondaryShimDiagnostics,
  localizeAIRecommendation,
  lookupFoodClassification,
  resetSecondaryShimDiagnostics,
  resolveAdvisorCacheTtlMs,
  selectUnifiedAdvisorState,
} from "@/src/utils/aiRecommendations";
import {
  getMissingI18nKeyDiagnostics,
  isRawTranslationKeyLeak,
  resetMissingI18nKeyDiagnostics,
  safeTranslate,
} from "@/src/i18n/safeTranslate";
import en from "@/src/i18n/locales/en";
import ar from "@/src/i18n/locales/ar";
import { generatePersonalizedDailyTips } from "@/src/utils/dailyTips";
import {
  analyzeMicronutrients,
  computeIntegratedNutritionPlan,
  createDefaultNutritionSystemState,
  createEmptyMealsByTime,
} from "@/src/utils/nutritionSystem";

const makeFood = (
  overrides: Partial<Food> & {
    food_source?: "foundation" | "sr_legacy" | "fndds";
    ingredients?: string;
    brandOwner?: string;
    dataType?: string;
  },
): Food => ({
  id: overrides.id ?? "test-food-1",
  name: overrides.name ?? "Sample Food",
  name_en: overrides.name_en ?? overrides.name ?? "Sample Food",
  name_ar: overrides.name_ar ?? "",
  foodName: overrides.foodName ?? overrides.name ?? "Sample Food",
  food_code: overrides.food_code ?? "1",
  category_description: overrides.category_description ?? "",
  main_food_description:
    overrides.main_food_description ?? overrides.name ?? "Sample Food",
  highResImage: "",
  imageName: "",
  lowResImage: "",
  carbohydrate: overrides.carbohydrate ?? 10,
  protein: overrides.protein ?? 10,
  total_fat: overrides.total_fat ?? 3,
  fatty_acids: overrides.fatty_acids ?? 1,
  cholesterol: overrides.cholesterol ?? 0,
  energy: overrides.energy ?? 150,
  sugars_total: overrides.sugars_total ?? 1,
  fiber_total: overrides.fiber_total ?? 2,
  sodium: overrides.sodium ?? 80,
  potassium: overrides.potassium ?? 200,
  calcium: overrides.calcium ?? 40,
  iron: overrides.iron ?? 1,
  magnesium: overrides.magnesium ?? 20,
  phosphorus: overrides.phosphorus ?? 40,
  selenium: overrides.selenium ?? 5,
  zinc: overrides.zinc ?? 0.5,
  vitamin_a: overrides.vitamin_a ?? 0,
  vitamin_b_12: overrides.vitamin_b_12 ?? 0,
  vitamin_c: overrides.vitamin_c ?? 5,
  vitamin_d: overrides.vitamin_d ?? 0,
  vitamin_e: overrides.vitamin_e ?? 0,
  vitamin_k: overrides.vitamin_k ?? 0,
  water: overrides.water ?? 50,
  caffeine: overrides.caffeine ?? 0,
  alcohol: overrides.alcohol ?? 0,
  wweia_category_number: overrides.wweia_category_number ?? 1,
  multiplier: overrides.multiplier ?? 1,
  ...overrides,
});

const getByPath = (dict: Record<string, unknown>, key: string): unknown => {
  let cursor: unknown = dict;
  for (const seg of key.split(".")) {
    if (!cursor) return undefined;
    if (typeof cursor !== "object") return undefined;
    const record = cursor as Record<string, unknown>;
    if (!(seg in record)) return undefined;
    cursor = record[seg];
  }
  return cursor;
};

const makeTranslator = (lang: "en" | "ar") => {
  const dict = (lang === "ar" ? ar : en) as unknown as Record<string, unknown>;
  return (key: string, params?: Record<string, unknown>): string => {
    const val = getByPath(dict, key);
    if (typeof val !== "string") return key;
    if (!params) return val;
    return val.replace(/\{\{(\w+)\}\}/g, (_, k: string) =>
      params[k] !== undefined ? String(params[k]) : "",
    );
  };
};

type EngineInputOptions = {
  date?: string;
  now?: Date | null;
  timezone?: string | null;
  timeVerified?: boolean;
  meals?: Partial<Record<MealTime, Food[]>>;
  mealTimestamps?: Partial<Record<MealTime, string>>;
  waterMl?: number;
  mutateState?: (state: NutritionSystemState) => void;
  referenceLookup?: Parameters<
    typeof generateStructuredAIRecommendation
  >[0]["referenceLookup"];
};

const buildEngineState = (options: EngineInputOptions | undefined, date: string) => {
  const state = createDefaultNutritionSystemState({}, date, "advanced");
  options?.mutateState?.(state);
  return state;
};

const buildEngineTiming = (options: EngineInputOptions | undefined, date: string) => ({
  date,
  now: options?.now === undefined ? new Date(`${date}T09:00:00Z`) : options.now,
  timezone: options?.timezone === undefined ? "UTC" : options.timezone,
  timeVerified: options?.timeVerified,
});

const buildEngineInput = (options?: EngineInputOptions) => {
  const date = options?.date ?? "2026-12-20";
  const state = buildEngineState(options, date);
  const plan: IntegratedNutritionPlan = computeIntegratedNutritionPlan(state);
  const waterMl = options?.waterMl ?? 600;
  const micro = analyzeMicronutrients({
    state,
    isoDate: date,
    appSignals: { todayWaterMl: waterMl, dailyLogs: [] },
  });
  const meals = {
    ...createEmptyMealsByTime<Food>(),
    ...(options?.meals ?? {}),
  };
  return {
    ...buildEngineTiming(options, date),
    meals,
    mealTimestamps: options?.mealTimestamps,
    waterMl,
    foodHistory: [],
    nutritionState: state,
    nutritionPlan: plan,
    micronutrientAnalysis: micro,
    dailyLogs: [],
    referenceLookup: options?.referenceLookup,
  };
};

describe("Phase 3 & Phase 4 — Deterministic Scope, Timeline, Two-Signal UI, Localization Guards & Failure Separation", () => {
  beforeEach(() => {
    resetSecondaryShimDiagnostics();
    resetMissingI18nKeyDiagnostics();
  });

  // Scenario (a)
  it("(a) 0 meals at 9 AM produces day_plan opening guidance with no stale not_evaluated_yet / لم يُقيّم بعد", () => {
    const input = buildEngineInput({
      date: "2026-12-20",
      now: new Date("2026-12-20T09:00:00Z"),
      timezone: "UTC",
      waterMl: 0,
    });
    const structured = generateStructuredAIRecommendation(input, "ar");
    const localizedAr = localizeAIRecommendation(structured, makeTranslator("ar"), "ar");

    expect(localizedAr.evaluationScope).toBe("day_plan");
    expect(localizedAr.evaluationScope).not.toBe("final_day");
    expect(localizedAr.rulesetVersion).toBe(RULESET_VERSION);
    expect(localizedAr.dailyContext.remainingDayFraction).toBeGreaterThan(0.5);
    expect(localizedAr.comments).not.toMatch(/لم يُقيّم بعد|not_evaluated_yet/i);
    expect(localizedAr.suggestions).not.toMatch(/لم يُقيّم بعد|not_evaluated_yet/i);
    expect(isRawTranslationKeyLeak(localizedAr.comments)).toBe(false);
  });

  // Scenario (b)
  it("(b) 100% apple juice separates Foundation/whole vs commercial packaged without ingredients (needs_ingredient_check)", () => {
    const pureLookup = lookupFoodClassification({
      name: "100% pure unsweetened apple juice",
      dataType: "foundation",
      categoryId: 9,
      nutrients: { calories: 114, sugars: 24, fiber: 0.5, transFat: 0, saturatedFat: 0, sodiumMg: 10, alcoholG: 0 },
    });
    expect(pureLookup.novaGroup).not.toBe(4);
    expect(pureLookup.preparationOrigin).toBe("whole_or_minimal");

    const brandedMissing = lookupFoodClassification({
      name: "Apple Juice Drink",
      dataType: "branded",
      brandOwner: "Acme Beverage Co",
      ingredientsText: "",
      nutrients: { calories: 120, sugars: 26, fiber: 0, transFat: 0, saturatedFat: 0, sodiumMg: 15, alcoholG: 0 },
    });
    expect(brandedMissing.recordGroundingStatus).toBe("needs_ingredient_check");
    expect(brandedMissing.suppressVerifiedBadge).toBe(true);
    expect(brandedMissing.novaGroup).not.toBe(4);
  });

  // Scenario (c)
  it("(c) plain cottage cheese avoids false NOVA 4 and preserves protein/satiety balance", () => {
    const input = buildEngineInput({
      date: "2026-12-20",
      now: new Date("2026-12-20T12:00:00Z"),
      meals: {
        [MealTime.Lunch]: [
          makeFood({
            id: "cottage-1",
            name: "Plain cottage cheese, low fat",
            category_id: 1,
            food_source: "foundation",
            energy: 180,
            protein: 24,
            carbohydrate: 6,
            total_fat: 5,
            fatty_acids: 2.5,
            calcium: 180,
          }),
        ],
      },
    });
    const rec = localizeAIRecommendation(
      generateStructuredAIRecommendation(input, "en"),
      makeTranslator("en"),
      "en",
    );
    const impact = rec.foodImpacts[0];
    expect(impact.novaGroup).not.toBe(4);
    expect(impact.qualityTier).not.toBe("ultra_processed_limit");
    expect(impact.positiveHighlights.length).toBeGreaterThan(0);
    expect(impact.preparationOrigin).toBeDefined();
    expect(impact.recordGroundingStatus).toBeDefined();
  });

  // Scenario (d)
  it("(d) homemade fried potatoes separate cooking-method fat caveat from industrial UPF status", () => {
    const input = buildEngineInput({
      date: "2026-12-20",
      now: new Date("2026-12-20T13:00:00Z"),
      meals: {
        [MealTime.Lunch]: [
          makeFood({
            id: "fries-home-1",
            name: "Homemade fried potatoes",
            name_ar: "بطاطس مقلية بيتي",
            energy: 320,
            protein: 4,
            carbohydrate: 40,
            total_fat: 16,
            fatty_acids: 2.5,
            potassium: 520,
          }),
        ],
      },
    });
    const rec = localizeAIRecommendation(
      generateStructuredAIRecommendation(input, "en"),
      makeTranslator("en"),
      "en",
    );
    const impact = rec.foodImpacts[0];
    expect(impact.preparationOrigin).toBe("homemade");
    expect(impact.novaGroup).not.toBe(4);
    expect(impact.qualityTier).not.toBe("ultra_processed_limit");
    expect(impact.cookingAndNutrientNotes.length).toBeGreaterThan(0);
  });

  // Scenario (e)
  it("(e) identical meal at 9 AM vs 11 PM produces deterministic timing/caveat delta", () => {
    const heavyMeal = {
      [MealTime.Dinner]: [
        makeFood({
          id: "meal-delta-1",
          name: "Grilled Chicken Rice Bowl",
          energy: 720,
          protein: 45,
          carbohydrate: 75,
          total_fat: 24,
          fatty_acids: 6,
          loggedAt: "2026-12-20T09:00:00Z",
        }),
      ],
    };
    const morningRec = generateStructuredAIRecommendation(
      buildEngineInput({
        now: new Date("2026-12-20T09:00:00Z"),
        timezone: "UTC",
        meals: heavyMeal,
      }),
      "en",
    );
    const nightRec = generateStructuredAIRecommendation(
      buildEngineInput({
        now: new Date("2026-12-20T23:00:00Z"),
        timezone: "UTC",
        meals: {
          [MealTime.Dinner]: [
            {
              ...heavyMeal[MealTime.Dinner][0],
              loggedAt: "2026-12-20T23:00:00Z",
            },
          ],
        },
      }),
      "en",
    );

    expect(morningRec.dailyContext.timeOfDay).toBe("morning");
    expect(nightRec.dailyContext.timeOfDay).toBe("late_night");
    expect(morningRec.dailyContext.remainingDayFraction).toBeGreaterThan(
      nightRec.dailyContext.remainingDayFraction ?? 0,
    );
    expect(morningRec.evaluationScope).toBe("partial_day");
    expect(nightRec.commentsRef.key !== morningRec.commentsRef.key || nightRec.activeScenarios.length !== morningRec.activeScenarios.length).toBe(true);
  });

  // Scenario (f) + Dual-Conflict Test
  it("(f) & dual-conflict: plain cottage cheese logged in over-budget late-evening state keeps over_budget top precedence without mutating item origin/grounding", () => {
    const input = buildEngineInput({
      date: "2026-12-20",
      now: new Date("2026-12-20T22:30:00Z"),
      timezone: "UTC",
      mutateState: (s) => {
        s.profile.goal = "cut";
        s.profile.weightKg = 70;
        s.profile.heightCm = 172;
      },
      meals: {
        [MealTime.Lunch]: [
          makeFood({
            id: "lunch-big",
            name: "Rice and Chicken",
            energy: 2100,
            protein: 110,
            carbohydrate: 240,
            total_fat: 65,
            loggedAt: "2026-12-20T13:00:00Z",
          }),
        ],
        [MealTime.Dinner]: [
          makeFood({
            id: "cottage-late",
            name: "Plain cottage cheese",
            category_id: 1,
            food_source: "foundation",
            energy: 300,
            protein: 32,
            carbohydrate: 8,
            total_fat: 12,
            fatty_acids: 6,
            loggedAt: "2026-12-20T22:15:00Z",
          }),
        ],
      },
    });
    const rec = generateStructuredAIRecommendation(input, "en");
    const cottage = rec.foodImpacts.find((f) => f.id === "cottage-late");
    expect(rec.dailyContext.budgetState).toBe("over_budget");
    expect(rec.dailyContext.appliedPrecedenceOrder).toContain(
      "over_budget_goal_guardrails",
    );
    expect(rec.dailyContext.suppressedCaveats.some((c) => c.id === "whole_food_halo_badge")).toBe(true);
    expect(cottage).toBeDefined();
    expect(cottage?.preparationOrigin).toBeDefined();
    expect(cottage?.recordGroundingStatus).toBeDefined();
    expect(cottage?.novaGroup).not.toBe(4);
    expect(cottage?.qualityTier).not.toBe("ultra_processed_limit");
  });

  // Scenario (g)
  it("(g) missing timestamp / invalid timezone sets timeBindingApplied: false and timeBasis: time_unverified", () => {
    const input = buildEngineInput({
      date: "2026-12-20",
      now: null,
      timezone: "Invalid/Zone_XYZ",
      timeVerified: false,
      meals: {
        [MealTime.Lunch]: [
          makeFood({ id: "u-1", name: "Oatmeal", energy: 250, protein: 8 }),
        ],
      },
    });
    const rec = generateStructuredAIRecommendation(input, "en");
    expect(rec.dailyContext.timeBindingApplied).toBe(false);
    expect(rec.dailyContext.timeBasis).toBe("time_unverified");
    expect(rec.diagnostics.timeBindingApplied).toBe(false);
    expect(rec.diagnostics.timeBasis).toBe("time_unverified");
    expect(rec.evaluationScope).toBe("partial_day");
  });

  it("handles unconfigured/zero targets without fabricating numbers or emitting over_budget", () => {
    const input = buildEngineInput({
      mutateState: (s) => {
        s.profile.weightKg = 0;
        s.profile.heightCm = 0;
      },
      meals: {
        [MealTime.Breakfast]: [
          makeFood({ id: "z-1", name: "Eggs", energy: 200, protein: 14 }),
        ],
      },
    });
    const rec = generateStructuredAIRecommendation(input, "en");
    expect(rec.dailyContext.targetsConfigured).toBe(false);
    expect(rec.dailyContext.budgetState).toBe("unconfigured");
    expect(rec.dailyContext.remainingCalories).toBeNull();
    expect(rec.dailyContext.remainingMacros).toBeNull();
    expect(rec.dailyContext.remainingBudgetRatio).toBeNull();
  });

  it("detects timezone shifts across logs and keeps deterministic sequence sorting on out-of-order reloads", () => {
    const mealA = makeFood({
      id: "m-a",
      name: "Apple",
      energy: 95,
      loggedAt: "2026-12-20T08:00:00+02:00",
    });
    const mealB = makeFood({
      id: "m-b",
      name: "Banana",
      energy: 105,
      loggedAt: "2026-12-20T08:30:00-05:00",
    });

    const r1 = generateStructuredAIRecommendation(
      buildEngineInput({
        now: new Date("2026-12-20T15:00:00Z"),
        meals: { [MealTime.Breakfast]: [mealB, mealA] },
      }),
      "en",
    );
    const r2 = generateStructuredAIRecommendation(
      buildEngineInput({
        now: new Date("2026-12-20T15:00:00Z"),
        meals: { [MealTime.Breakfast]: [mealA, mealB] },
      }),
      "en",
    );
    expect(r1.dailyContext.timezoneShiftDetected).toBe(true);
    expect(r1.dailyContext.mealTimeline.mealTimestampsLocal).toEqual(
      r2.dailyContext.mealTimeline.mealTimestampsLocal,
    );
  });

  it("guards missing/malformed i18n keys without raw dot-path leaks or synthetic verified claims", () => {
    const brokenT = (k: string) => k;
    const outEn = safeTranslate(brokenT, "aiRecommendation.mealTimes.missing_slot", undefined, {
      language: "en",
    });
    const outAr = safeTranslate(brokenT, "aiRecommendation.ui.undefined", undefined, {
      language: "ar",
    });
    expect(isRawTranslationKeyLeak(outEn, "aiRecommendation.mealTimes.missing_slot")).toBe(false);
    expect(isRawTranslationKeyLeak(outAr)).toBe(false);
    expect(outEn).not.toMatch(/verified|approved|evaluated/i);
    expect(outAr).not.toMatch(/متحقق|معتمد|مُقيّم/);
    expect(getMissingI18nKeyDiagnostics().length).toBeGreaterThanOrEqual(2);
  });

  it("covers snack/meal_4/meal_5/meal_6 and two-signal labels in both EN and AR dictionaries", () => {
    const enT = makeTranslator("en");
    const arT = makeTranslator("ar");
    for (const key of [
      "aiRecommendation.mealTimes.snack",
      "aiRecommendation.mealTimes.meal_4",
      "aiRecommendation.mealTimes.meal_5",
      "aiRecommendation.mealTimes.meal_6",
      "aiRecommendation.ui.groundingStatusLabels.needs_ingredient_check",
      "aiRecommendation.ui.groundingStatusLabels.verified_item",
      "aiRecommendation.ui.preparationOriginLabels.homemade",
      "aiRecommendation.ui.preparationOriginLabels.whole_or_minimal",
      "aiRecommendation.ui.preparationOriginLabels.commercial_standard",
      "aiRecommendation.ui.preparationOriginLabels.commercial_ultra_processed",
      "aiRecommendation.ui.preparationOriginLabels.unknown_origin",
    ]) {
      expect(isRawTranslationKeyLeak(enT(key), key)).toBe(false);
      expect(isRawTranslationKeyLeak(arT(key), key)).toBe(false);
    }
  });

  it("separates transient failures via deterministic fallback and enforces secondary-surface shim downgrade", () => {
    const fallback0 = buildDeterministicAdvisorFallback({
      date: "2026-12-20",
      loggedMealsCount: 0,
      language: "ar",
      failureReason: "lookup_unavailable",
    });
    expect(fallback0.evaluationScope).toBe("day_plan");
    expect(fallback0.dailyContext.timeBindingApplied).toBe(false);
    expect(fallback0.dailyContext.timeBasis).toBe("time_unverified");

    const fallback1 = buildDeterministicAdvisorFallback({
      date: "2026-12-20",
      loggedMealsCount: 1,
      language: "en",
      failureReason: "transient_generation_error",
    });
    expect(fallback1.evaluationScope).toBe("partial_day");
    expect(fallback1.evaluationScope).not.toBe("final_day");

    // Secondary surface parity + shim diagnostics when unified contract is absent
    const downgraded = selectUnifiedAdvisorState(
      { scoreBreakdown: { overall: 7 } } as never,
      "daily_tips",
    );
    expect(downgraded.downgradedToUnverified).toBe(true);
    const shimDiag = getSecondaryShimDiagnostics();
    expect(shimDiag.daily_tips?.count).toBeGreaterThanOrEqual(1);
    expect(shimDiag.daily_tips?.reasons).toContain(
      "missing_evaluationScope_and_groundingStatus",
    );

    const state = createDefaultNutritionSystemState({}, "2026-12-20", "advanced");
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-20",
      now: new Date("2026-12-20T12:00:00Z"),
      nutritionState: state,
      meals: {},
      aiRecommendation: fallback1,
    });
    expect(tips.some((t) => t.isTimeSensitive)).toBe(false);
  });

  it("binds cache keys to rulesetVersion, evaluationScope, surfaceScope, mealSnapshotHash, and timeBucket with scope-aware TTL", () => {
    const h1 = computeMealSnapshotHash(
      { breakfast: [makeFood({ id: "a", energy: 100 }), makeFood({ id: "b", energy: 200 })] },
      500,
    );
    const h2 = computeMealSnapshotHash(
      { breakfast: [makeFood({ id: "b", energy: 200 }), makeFood({ id: "a", energy: 100 })] },
      500,
    );
    const h3 = computeMealSnapshotHash(
      { breakfast: [makeFood({ id: "a", energy: 100 })] },
      500,
    );
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);

    const morningKey = buildAdvisorCacheKey({
      date: "2026-12-20",
      evaluationScope: "day_plan",
      surfaceScope: "primary_advisor",
      mealSnapshotHash: h1,
      timeBucket: "h09",
    });
    const eveningKey = buildAdvisorCacheKey({
      date: "2026-12-20",
      evaluationScope: "partial_day",
      surfaceScope: "daily_tips",
      mealSnapshotHash: h1,
      timeBucket: "h21",
    });
    expect(morningKey).not.toBe(eveningKey);
    expect(morningKey).toContain(`r:${RULESET_VERSION}`);
    expect(
      buildAdvisorQueryKey({
        date: "2026-12-20",
        surfaceScope: "compact_widget",
        mealSnapshotHash: h1,
        timeBucket: "h09",
      }),
    ).toContain("sf:compact_widget");

    expect(resolveAdvisorCacheTtlMs("partial_day", false, "time_unverified")).toBeLessThan(
      resolveAdvisorCacheTtlMs("full_day", true, "past_day"),
    );
    expect(TIMING_AND_PACING_THRESHOLDS.clusteredGapHours).toBe(1.75);
  });
});
