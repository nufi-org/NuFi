import {
  computeIntegratedNutritionPlan,
  computeMealCalorieTargets,
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
  evaluateNutritionCapabilities,
  getDayOfWeekFromIsoDate,
  resolveActiveDailyTargets,
} from "../index";
import { calculateTotalCalories } from "@/src/screens/home/utils";
import type { Food } from "@/src/screens/home/types";

describe("resolveActiveDailyTargets & Cross-Screen Dashboard Integration", () => {
  it("resolves Tier 1, Tier 2, and date-specific Tier 3 targets cleanly", () => {
    const baseState = createDefaultNutritionSystemState(
      {
        sex: "male",
        age: 30,
        heightCm: 178,
        weightKg: 78,
        goal: "cut",
        goalPace: "moderate",
        standardActivityLevel: "moderate",
      },
      "2026-12-01",
      "standard",
    );
    const plan = computeIntegratedNutritionPlan(baseState, "2026-12-10");

    // Tier 1 (Standard)
    const tier1Targets = resolveActiveDailyTargets(baseState, plan, "2026-12-12");
    expect(tier1Targets.tier).toBe("standard");
    expect(tier1Targets.targetCalories).toBe(plan.standard.targetCalories);
    expect(tier1Targets.proteinGrams).toBe(plan.standard.proteinGrams);
    expect(tier1Targets.carbsGrams).toBe(plan.standard.carbsGrams);
    expect(tier1Targets.fatGrams).toBe(plan.standard.fatGrams);
    expect(tier1Targets.isDayAdjusted).toBe(false);

    // Tier 2 (Recommended) uses recommended target & hydration
    const tier2State = { ...baseState, systemTier: "recommended" as const };
    const tier2Targets = resolveActiveDailyTargets(tier2State, plan, "2026-12-12");
    expect(tier2Targets.tier).toBe("recommended");
    expect(tier2Targets.targetCalories).toBe(plan.recommended.targetCalories);
    expect(tier2Targets.hydrationTargetMl).toBe(
      plan.recommended.recommendedHydrationMl,
    );

    // Tier 3 (Advanced) switches targets dynamically by selected calendar date (training vs rest day)
    const tier3State = {
      ...baseState,
      systemTier: "advanced" as const,
      weeklySchedule: {
        ...baseState.weeklySchedule,
        saturday: createDefaultDayScheduleEntry("saturday", {
          exertionTier: "high",
          hasTraining: true,
        }),
        friday: createDefaultDayScheduleEntry("friday", {
          exertionTier: "rest",
          hasTraining: false,
        }),
      },
    };
    const tier3Plan = computeIntegratedNutritionPlan(tier3State, "2026-12-10");

    // 2026-12-12 is Saturday (high training) vs 2026-12-11 is Friday (rest)
    expect(getDayOfWeekFromIsoDate("2026-12-12")).toBe("saturday");
    expect(getDayOfWeekFromIsoDate("2026-12-11")).toBe("friday");

    const satTargets = resolveActiveDailyTargets(
      tier3State,
      tier3Plan,
      "2026-12-12",
    );
    const friTargets = resolveActiveDailyTargets(
      tier3State,
      tier3Plan,
      "2026-12-11",
    );

    expect(satTargets.isDayAdjusted).toBe(true);
    expect(satTargets.targetCalories).toBe(
      tier3Plan.macros.days.saturday.targetKcal,
    );
    expect(friTargets.targetCalories).toBe(
      tier3Plan.macros.days.friday.targetKcal,
    );
    expect(satTargets.carbsGrams).toBeGreaterThan(friTargets.carbsGrams);
  });

  it("upgrades Tier 1 hydration target smoothly when hydration insight unlocks", () => {
    const state = createDefaultNutritionSystemState(
      {
        weightKg: 82,
        sunExposure: "minimal",
        standardActivityLevel: "very",
      },
      "2026-12-01",
      "standard",
    );
    const plan = computeIntegratedNutritionPlan(state, "2026-12-01");
    const evalRes = evaluateNutritionCapabilities(state, plan, "2026-12-01");
    const targets = resolveActiveDailyTargets(
      state,
      plan,
      "2026-12-01",
      evalRes,
    );
    expect(targets.hydrationTargetMl).toBe(
      plan.recommended.recommendedHydrationMl,
    );
  });

  it("evaluates Tier 3 daily adherence against the corresponding day-of-week schedule target", () => {
    const state = createDefaultNutritionSystemState(
      { healthStatusConfirmed: true, weightKg: 75 },
      "2026-11-20",
      "advanced",
    );
    state.weeklySchedule.saturday = createDefaultDayScheduleEntry("saturday", {
      exertionTier: "high",
      hasTraining: true,
    });
    const plan = computeIntegratedNutritionPlan(state, "2026-12-10");
    const sat = plan.macros.days.saturday;

    const evalRes = evaluateNutritionCapabilities(state, plan, "2026-12-10", {
      dailyLogs: [
        {
          date: "2026-12-05", // Saturday
          mealsCount: 3,
          calories: sat.targetKcal,
          proteinGrams: sat.proteinGrams,
          carbsGrams: sat.carbsGrams,
          fatGrams: sat.fatGrams,
          waterMl: plan.micronutrients.recommendedHydrationMl,
          hasMicronutrientData: false,
          micronutrientTotals: {},
        },
      ],
    });
    expect(evalRes.adherence.adherentDaysCount).toBe(1);
    expect(evalRes.progressionNudge).toBeNull();
  });

  it("scales food energy, macros, fiber, and saturated fat by food multiplier and splits meal targets 30/40/30", () => {
    const totals = calculateTotalCalories({
      breakfast: [
        {
          id: "f1",
          foodName: "Oats",
          energy: 150,
          carbohydrate: 27,
          protein: 5,
          total_fat: 3,
          fiber_total: 4,
          fatty_acids: 0.5,
          multiplier: 2,
          category_description: "",
          main_food_description: "",
          lowResImage: "",
        } as unknown as Food,
      ],
    });

    expect(totals.total.energy).toBe(300);
    expect(totals.total.carbs).toBe(54);
    expect(totals.total.protein).toBe(10);
    expect(totals.total.fat).toBe(6);
    expect(totals.total.fiber).toBe(8);
    expect(totals.total.saturatedFat).toBe(1);

    expect(computeMealCalorieTargets(2500)).toEqual({
      breakfast: 750,
      lunch: 1000,
      dinner: 750,
    });
  });
});
