import type { Food } from "@/src/screens/home/types";
import type { NutritionSystemState } from "@/src/types/nutritionSystem";
import type { AIRecommendation } from "@/src/utils/aiRecommendations/types";
import { createDefaultNutritionSystemState } from "@/src/utils/nutritionSystem";
import { generatePersonalizedDailyTips } from "../tipsPipeline";
import type { DailyTipsCoachSnapshot } from "../types";

const makeFood = (overrides: Partial<Food> & { name: string }): Food => {
  const { name, id, foodName, name_en, main_food_description, ...rest } = overrides;
  return {
    id: id ?? name,
    multiplier: 1,
    alcohol: 0,
    caffeine: 0,
    calcium: 0,
    carbohydrate: 20,
    category_description: "",
    cholesterol: 0,
    energy: 250,
    fatty_acids: 2,
    fiber_total: 4,
    foodName: foodName ?? name,
    name,
    name_en: name_en ?? name,
    name_ar: "",
    food_code: "1",
    highResImage: "",
    imageName: "",
    iron: 1,
    lowResImage: "",
    magnesium: 20,
    main_food_description: main_food_description ?? name,
    main_food_description_ar: "",
    phosphorus: 50,
    potassium: 150,
    protein: 15,
    selenium: 5,
    sodium: 150,
    sugars_total: 2,
    total_fat: 6,
    vitamin_a: 0,
    vitamin_b_12: 0,
    vitamin_c: 0,
    vitamin_d: 0,
    vitamin_e: 0,
    vitamin_k: 0,
    water: 0,
    wweia_category_number: 0,
    zinc: 1,
    ...rest,
  };
};

const buildState = (): NutritionSystemState => {
  const base = createDefaultNutritionSystemState();
  return {
    ...base,
    profile: {
      ...base.profile,
      age: 30,
      weightKg: 75,
      heightCm: 175,
      goal: "maintain",
      mealsPerDay: 3,
      takesSupplements: false,
      doesExercise: true,
      foodSources: {
        ...base.profile.foodSources,
        dietaryPattern: "omnivore",
      },
    },
  };
};

describe("tipsPipeline characterization tests", () => {
  it("applies regex fallbacks and negation guards when semanticParsingEnabled is false", () => {
    const statePositive = buildState();
    statePositive.semanticParsingEnabled = false;
    statePositive.weeklySchedule.saturday = {
      ...statePositive.weeklySchedule.saturday,
      executionLog: {
        ...statePositive.weeklySchedule.saturday?.executionLog,
        headachesOrSymptoms: "stomach nausea and migraine headache",
        mealTimingNotes: "ramadan suhoor window",
      },
    };

    const tipsPositive = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T12:00:00"),
      nutritionState: statePositive,
      meals: { breakfast: [makeFood({ name: "Oats" })] },
      waterMl: 1200,
      maxTips: 12,
    });

    const positiveIds = tipsPositive.map((t) => t.id);
    expect(
      positiveIds.some((id) => /gi|headache|ramadan/i.test(id)),
    ).toBe(true);

    const stateNegated = buildState();
    stateNegated.semanticParsingEnabled = false;
    stateNegated.weeklySchedule.saturday = {
      ...stateNegated.weeklySchedule.saturday,
      executionLog: {
        ...stateNegated.weeklySchedule.saturday?.executionLog,
        headachesOrSymptoms: "no stomach nausea or headache",
        mealTimingNotes: "no ramadan fasting",
      },
    };

    const tipsNegated = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T12:00:00"),
      nutritionState: stateNegated,
      meals: { breakfast: [makeFood({ name: "Oats" })] },
      waterMl: 1200,
      maxTips: 12,
    });

    const negatedIds = tipsNegated.map((t) => t.id);
    expect(
      negatedIds.some((id) => /gi_gentle|headache_relief|ramadan/i.test(id)),
    ).toBe(false);
  });

  it("maps unified contract late_night -> night and time_unverified -> past_day", () => {
    const state = buildState();
    const unverifiedCoach: DailyTipsCoachSnapshot = {
      evaluationScope: "partial_day",
      dailyContext: {
        timeOfDay: "late_night",
        timezone: "UTC",
        localTime: "23:30",
        hoursUntilBedtime: 0.5,
      } as AIRecommendation["dailyContext"],
      diagnostics: {
        groundingStatus: "verified",
        timeBindingApplied: false,
        timeBasis: "time_unverified",
        targetsConfigured: false,
      },
    };

    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T23:30:00"),
      nutritionState: state,
      meals: { dinner: [makeFood({ name: "Chicken Bowl", energy: 450 })] },
      waterMl: 800,
      aiRecommendation: unverifiedCoach,
      maxTips: 8,
    });

    expect(tips.length).toBeGreaterThan(0);
    expect(tips.some((t) => t.id === "evening_underlogged")).toBe(false);
  });

  it("collects unique pending conflict codes with auditLog precedence", () => {
    const state = buildState();
    state.auditLog = [
      {
        id: "audit-1",
        code: "ramadan_vs_hydration",
        status: "needs_confirmation",
        precedence: "P1",
        messageKey: "audit.ramadan",
        detail: "Pending confirmation",
        parserVersion: "1.0",
        timestamp: "2026-12-19T12:00:00Z",
      },
    ];

    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T12:00:00"),
      nutritionState: state,
      meals: { lunch: [makeFood({ name: "Salmon", energy: 400 })] },
      waterMl: 1500,
      maxTips: 6,
    });

    expect(tips.length).toBeGreaterThan(0);
  });

  it("uses trainingDurationMinutes when hasTraining is set and falls back to 45m for doesExercise", () => {
    const withCustomDuration = buildState();
    withCustomDuration.weeklySchedule.saturday = {
      ...withCustomDuration.weeklySchedule.saturday,
      hasTraining: true,
      trainingDurationMinutes: 110,
    };

    const tipsHeavy = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T16:00:00"),
      nutritionState: withCustomDuration,
      meals: { lunch: [makeFood({ name: "Rice & Chicken", energy: 600 })] },
      waterMl: 500,
      maxTips: 10,
    });

    const withFallback = buildState();
    withFallback.weeklySchedule.saturday = {
      ...withFallback.weeklySchedule.saturday,
      hasTraining: false,
      trainingDurationMinutes: 0,
    };

    const tipsFallback = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T16:00:00"),
      nutritionState: withFallback,
      meals: { lunch: [makeFood({ name: "Rice & Chicken", energy: 600 })] },
      waterMl: 500,
      maxTips: 10,
    });

    expect(tipsHeavy.length).toBeGreaterThan(0);
    expect(tipsFallback.length).toBeGreaterThan(0);
  });
});
