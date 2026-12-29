import * as testHarness from "../__fixtures__/testHarness";
import { MealTime } from "@/src/screens/home/types";
import { clearReferenceLookupCache, generateStructuredAIRecommendation } from "@/src/utils/aiRecommendations";

describe("Time-Aware Advisor Guardrails (a)–(f)", () => {
  beforeEach(() => {
    clearReferenceLookupCache();
  });

  it("suppresses final day verdicts on first morning meal and re-enables with 2 evening meals", () => {
    const eggs = testHarness.makeReferenceFood({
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
    const morningMeals = testHarness.createEmptyTestMeals();
    morningMeals[MealTime.Breakfast] = [eggs];

    for (const lang of ["en", "ar"] as const) {
      const rec = generateStructuredAIRecommendation(
        testHarness.buildReferenceInput(morningMeals, { now: new Date("2026-12-18T08:00:00") }),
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
      const loc = testHarness.localizeForTest(rec, lang);
      testHarness.assertNoLocalizationLeaks([
        loc.comments,
        loc.foodImpacts[0].lookupNote,
      ]);
    }

    const twoMeals = testHarness.createEmptyTestMeals();
    twoMeals[MealTime.Breakfast] = [eggs];
    twoMeals[MealTime.Dinner] = [
      testHarness.makeReferenceFood({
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
      testHarness.buildReferenceInput(twoMeals, { now: new Date("2026-12-18T19:30:00"), waterMl: 1800 }),
      "en",
    );
    expect(eveningRec.dailyContext.suppressDayVerdict).toBe(false);
    expect(typeof eveningRec.scoreBreakdown.overall).toBe("number");
    expect(typeof eveningRec["healthiness-point"]).toBe("number");
  });

  it("(a) differentiates heavy meal at 09:00 vs 23:00 and spares light late-night snacks", () => {
    const steak = testHarness.makeReferenceFood({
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
    const morningMeals = testHarness.createEmptyTestMeals();
    morningMeals[MealTime.Breakfast] = [steak];
    const rec9am = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(morningMeals, { now: new Date("2026-12-18T09:00:00"), waterMl: 1200 }),
      "en",
    );
    const nightMeals = testHarness.createEmptyTestMeals();
    nightMeals[MealTime.Dinner] = [steak];
    const rec11pm = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(nightMeals, { now: new Date("2026-12-18T23:00:00"), waterMl: 1200 }),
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

    const lightNight = testHarness.createEmptyTestMeals();
    lightNight[MealTime.Dinner] = [
      testHarness.makeReferenceFood({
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
      testHarness.buildReferenceInput(lightNight, { now: new Date("2026-12-18T23:00:00"), waterMl: 1800 }),
      "en",
    );
    expect(lightRec.recommendations.some((r) => r.id === "late_night_circadian")).toBe(false);
    expect(lightRec.scoreBreakdown.recoveryAndTiming).toBe(rec9am.scoreBreakdown.recoveryAndTiming);
  });

  it("(b) handles late first meal pacing", () => {
    const lateMeals = testHarness.createEmptyTestMeals();
    lateMeals[MealTime.Lunch] = [
      testHarness.makeReferenceFood({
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
      testHarness.buildReferenceInput(lateMeals, { now: new Date("2026-12-18T15:00:00"), waterMl: 1100 }),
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
  });

  it("(c) enforces over_budget precedence", () => {
    const overMeals = testHarness.createEmptyTestMeals();
    overMeals[MealTime.Dinner] = [
      testHarness.makeReferenceFood({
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
      testHarness.buildReferenceInput(overMeals, { now: new Date("2026-12-18T22:30:00"), waterMl: 1400 }),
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
  });

  it("(d) handles unverified timestamps and timezones", () => {
    const unvMeals = testHarness.createEmptyTestMeals();
    unvMeals[MealTime.Breakfast] = [
      testHarness.makeReferenceFood({ id: "eggs-unverified", name: "Boiled Eggs", category_id: 1, energy: 210 }),
    ];
    const missingNowRec = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(unvMeals, { now: null, waterMl: 800 }),
      "en",
    );
    const badTzRec = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(unvMeals, {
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
    const locAr = testHarness.localizeForTest(badTzRec, "ar");
    testHarness.assertNoLocalizationLeaks([locAr.comments]);
    expect(locAr.comments).not.toContain("null");
  });

  it("(f) emits day_plan and handles unconfigured targets", () => {
    const empty = testHarness.createEmptyTestMeals();
    for (const lang of ["en", "ar"] as const) {
      const rec = generateStructuredAIRecommendation(
        testHarness.buildReferenceInput(empty, { now: new Date("2026-12-18T09:00:00"), timezone: "UTC", waterMl: 0 }),
        lang,
      );
      expect(rec.evaluationScope).toBe("day_plan");
      expect(rec.dailyContext.verdictMode).toBe("opening_plan");
      expect(rec.recommendations.some((r) => r.id === "morning_start_fuel")).toBe(true);
      expect(rec.recommendations.some((r) => r.id === "strong_daily_alignment")).toBe(false);
      const loc = testHarness.localizeForTest(rec, lang);
      expect(loc.comments).not.toMatch(/not[_\s]?(evaluated|rated)[_\s]?yet|لم\s*يُ?قي[َّ]?م\s*بعد/i);
      testHarness.assertNoLocalizationLeaks([loc.comments, loc.suggestions]);
    }

    const unverifiedEmpty = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(empty, { now: null, waterMl: 0 }),
      "en",
    );
    expect(unverifiedEmpty.recommendations[0].id).toBe("day_plan_unverified_time");

    const unconfiguredRec = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(empty, {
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
  });

  it("(f) maps groundingStatus cleanly", () => {
    const mixedMeals = testHarness.createEmptyTestMeals();
    mixedMeals[MealTime.Lunch] = [
      testHarness.makeReferenceFood({ id: "g-verified", name: "Boiled Eggs", category_id: 1 }),
      testHarness.makeReferenceFood({ id: "g-ambiguous", name: "Plain Cottage Cheese", category_id: 1 }),
      testHarness.makeReferenceFood({ id: "g-unverified", name: "Zyxq Unknown Dish", category_id: undefined }),
    ];
    const mixedRec = generateStructuredAIRecommendation(
      testHarness.buildReferenceInput(mixedMeals, { now: new Date("2026-12-18T13:00:00") }),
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
      testHarness.buildReferenceInput(
        {
          ...testHarness.createEmptyTestMeals(),
          [MealTime.Lunch]: [testHarness.makeReferenceFood({ id: "g-low", name: "Homemade Lentil Soup" })],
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
