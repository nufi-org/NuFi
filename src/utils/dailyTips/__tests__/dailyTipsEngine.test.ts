import { MealTime, type Food } from "@/src/screens/home/types";
import type { NutritionSystemState } from "@/src/types/nutritionSystem";
import { createDefaultNutritionSystemState } from "@/src/utils/nutritionSystem";
import { dailyTipsCatalogAr } from "@/src/i18n/locales/dailyTipsCatalog.ar";
import { dailyTipsCatalogEn } from "@/src/i18n/locales/dailyTipsCatalog.en";
import { DAILY_TIPS_CATALOG_COUNT } from "../tipCatalogRules";
import { generatePersonalizedDailyTips } from "../dailyTipsEngine";

const makeFood = (
  overrides: Partial<Food> & { name: string; fat?: number },
): Food => ({
  id: overrides.id ?? overrides.name,
  multiplier: 1,
  alcohol: overrides.alcohol ?? 0,
  caffeine: overrides.caffeine ?? 0,
  calcium: 0,
  carbohydrate: overrides.carbohydrate ?? 20,
  category_description: "",
  cholesterol: 0,
  energy: overrides.energy ?? 150,
  fatty_acids: overrides.fatty_acids ?? 0,
  fiber_total: overrides.fiber_total ?? 0,
  foodName: overrides.foodName ?? overrides.name,
  name: overrides.name,
  name_en: overrides.name_en ?? overrides.name,
  name_ar: overrides.name_ar ?? "",
  food_code: overrides.food_code ?? "1",
  highResImage: "",
  imageName: "",
  iron: overrides.iron ?? 0,
  lowResImage: "",
  magnesium: 0,
  main_food_description: overrides.main_food_description ?? overrides.name,
  main_food_description_ar: overrides.main_food_description_ar ?? "",
  phosphorus: 0,
  potassium: 0,
  protein: overrides.protein ?? 5,
  selenium: 0,
  sodium: overrides.sodium ?? 0,
  sugars_total: overrides.sugars_total ?? 0,
  total_fat: overrides.total_fat ?? 4,
  vitamin_a: 0,
  vitamin_b_12: 0,
  vitamin_c: 0,
  vitamin_d: 0,
  vitamin_e: 0,
  vitamin_k: 0,
  water: 0,
  wweia_category_number: 0,
  zinc: 0,
  ...(overrides.fat !== undefined ? { fat: overrides.fat } : {}),
});

const baseState = (): NutritionSystemState => {
  const s = createDefaultNutritionSystemState();
  return {
    ...s,
    profile: {
      ...s.profile,
      age: 30,
      goal: "maintain",
      mealsPerDay: 3,
      takesSupplements: false,
      healthConditions: "",
      medications: "",
      labResults: "",
      foodSources: {
        ...s.profile.foodSources,
        dietaryPattern: "omnivore",
      },
    },
  };
};

describe("generatePersonalizedDailyTips", () => {
  it("prioritizes iron-tea separation when user logs coffee and iron-rich meal", () => {
    const state = baseState();
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T12:00:00"),
      nutritionState: state,
      meals: {
        breakfast: [
          makeFood({
            name: "Black Coffee",
            energy: 5,
            carbohydrate: 0,
            total_fat: 0,
            protein: 0,
          }),
        ],
        lunch: [
          makeFood({
            name: "Lentil Soup",
            name_ar: "شوربة عدس",
            energy: 230,
            protein: 14,
            carbohydrate: 38,
            total_fat: 3,
          }),
        ],
      },
      maxTips: 5,
    });

    expect(tips[0]?.id).toBe("iron_vitamin_c_tea_gap");
    expect(tips[0]?.whyRef.key).toBe("dailyTips.why.teaWithIronLogged");
  });

  it("hides supplement-specific tips when takesSupplements is false", () => {
    const state = baseState();
    state.profile.takesSupplements = false;
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T09:00:00"),
      nutritionState: state,
      meals: {},
      maxTips: 10,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).not.toContain("alternate_day_iron");
    expect(ids).not.toContain("vitamin_d_with_fat");
  });

  it("shows alternate-day iron and vitamin D fat pairing when takesSupplements is true with anemia/low vit D", () => {
    const state = baseState();
    state.profile.takesSupplements = true;
    state.profile.healthConditions = "iron deficiency anemia";
    state.profile.labResults = "vitamin D low";

    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T08:30:00"),
      nutritionState: state,
      meals: {},
      maxTips: 6,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).toContain("alternate_day_iron");
    expect(ids).toContain("vitamin_d_with_fat");
  });

  it("detects Arabic food names for cooked rice, broccoli, and tomato synergies", () => {
    const state = baseState();
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T14:00:00"),
      nutritionState: state,
      meals: {
        lunch: [
          makeFood({
            name: "أرز أبيض",
            name_en: "",
            name_ar: "أرز أبيض",
            carbohydrate: 45,
          }),
          makeFood({
            name: "بروكلي مسلوق",
            name_en: "",
            name_ar: "بروكلي مسلوق",
            carbohydrate: 6,
          }),
          makeFood({
            name: "طماطم",
            name_en: "",
            name_ar: "طماطم",
            carbohydrate: 4,
          }),
        ],
      },
      maxTips: 6,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).toContain("broccoli_mustard_myrosinase");
    expect(ids).toContain("resistant_starch_cooling");
    expect(ids).toContain("tomato_olive_oil_lycopene");
  });

  it("reacts to vegan foodSources pattern and recommends soaking/iron/broccoli", () => {
    const state = baseState();
    state.profile.foodSources.dietaryPattern = "vegan";
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T13:00:00"),
      nutritionState: state,
      meals: {},
      maxTips: 10,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).toContain("iron_vitamin_c_tea_gap");
    expect(ids).toContain("soak_legumes_phytate");
    expect(ids).toContain("broccoli_mustard_myrosinase");
  });

  it("blocks pre-meal 500ml water loading for heart failure patients", () => {
    const state = baseState();
    state.profile.goal = "cut";
    state.profile.healthConditions = "heart failure";

    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T12:00:00"),
      nutritionState: state,
      meals: {},
      maxTips: 20,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).not.toContain("pre_meal_water_loading");
  });

  it("blocks pre-sleep protein for users with GERD/reflux", () => {
    const state = baseState();
    state.profile.goal = "bulk";
    state.profile.healthConditions = "GERD acid reflux";

    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T21:30:00"),
      nutritionState: state,
      meals: {},
      maxTips: 20,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).not.toContain("pre_sleep_slow_protein");
    expect(ids).toContain("dinner_bedtime_gap");
  });

  it("omits real-time time-sensitive prompts on past days", () => {
    const state = baseState();
    state.profile.goal = "cut";
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-10",
      now: new Date("2026-12-19T17:00:00"),
      nutritionState: state,
      meals: {
        breakfast: [makeFood({ name: "Coffee" })],
      },
      maxTips: 20,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).not.toContain("post_meal_light_walk");
    expect(ids).not.toContain("caffeine_sleep_cutoff");
    expect(ids).not.toContain("pre_meal_water_loading");
  });

  it("passes user mealsPerDay into protein pacing tip", () => {
    const state = baseState();
    state.profile.mealsPerDay = 4;
    state.profile.goal = "bulk";
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T08:00:00"),
      nutritionState: state,
      meals: {},
      maxTips: 10,
    });

    const pacing = tips.find((t) => t.id === "even_protein_pacing");
    expect(pacing).toBeDefined();
    expect(pacing?.titleRef.params?.meals).toBe(4);
    expect(pacing?.bodyRef.params?.meals).toBe(4);
  });

  it("recognizes fat fallback and reordered first main meal protein for protein pacing", () => {
    const state = baseState();
    state.profile.mealsPerDay = 4;
    state.profile.mainMealOrder = [
      MealTime.Meal4,
      MealTime.Breakfast,
      MealTime.Lunch,
      MealTime.Dinner,
    ];
    state.profile.takesSupplements = true;
    state.profile.labResults = "vitamin D low";

    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T09:00:00"),
      nutritionState: state,
      meals: {
        meal_4: [
          makeFood({
            name: "Eggs & Avocado",
            protein: 28,
            total_fat: 0,
            fat: 14,
            energy: 280,
          }),
        ],
        lunch: [
          makeFood({
            name: "Chicken Rice",
            protein: 35,
            total_fat: 6,
            energy: 420,
          }),
        ],
      },
      maxTips: 10,
    });

    const vitD = tips.find((t) => t.id === "vitamin_d_with_fat");
    expect(vitD).toBeDefined();
    expect(vitD?.whyRef.key).toBe("dailyTips.why.vitDLowProfile");

    const pacing = tips.find((t) => t.id === "even_protein_pacing");
    expect(pacing).toBeDefined();
    expect(pacing?.whyRef.key).not.toBe("dailyTips.why.lowBreakfastProtein");

    const sixMealState = baseState();
    sixMealState.profile.mealsPerDay = 6;
    const eveningTips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T20:00:00"),
      nutritionState: sixMealState,
      meals: {
        meal_6: [
          makeFood({
            name: "Grilled Salmon",
            protein: 32,
            total_fat: 0,
            fat: 14,
            energy: 310,
          }),
        ],
      },
      maxTips: 10,
    });
    const walkTip = eveningTips.find((t) => t.id === "post_meal_light_walk");
    expect(walkTip?.whyRef.key).toBe("dailyTips.why.dinnerLogged");
  });

  it("includes 220 catalog tips with full bilingual coverage and produces 5 diverse daily tips", () => {
    const enIds = Object.keys(dailyTipsCatalogEn.tips);
    const arIds = Object.keys(dailyTipsCatalogAr.tips);
    expect(DAILY_TIPS_CATALOG_COUNT).toBe(220);
    expect(enIds.length).toBe(DAILY_TIPS_CATALOG_COUNT);
    expect(arIds.length).toBe(DAILY_TIPS_CATALOG_COUNT);
    expect(Object.keys(dailyTipsCatalogEn.actions).sort()).toEqual(
      Object.keys(dailyTipsCatalogAr.actions).sort(),
    );
    expect(Object.keys(dailyTipsCatalogEn.why).sort()).toEqual(
      Object.keys(dailyTipsCatalogAr.why).sort(),
    );

    const state = baseState();
    const allTips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T12:30:00"),
      nutritionState: state,
      meals: {
        lunch: [makeFood({ name: "Chicken & Rice", protein: 30, carbohydrate: 40 })],
      },
      maxTips: 250,
    });
    for (const tip of allTips) {
      const tipId = tip.titleRef.key.split(".")[2];
      const actionKey = tip.actionTagRef.key.split(".")[2];
      const whyKey = tip.whyRef.key.split(".")[2];
      expect(tipId).toBeTruthy();
      expect(actionKey).toBeTruthy();
      expect(whyKey).toBeTruthy();
      if (tipId in dailyTipsCatalogEn.tips) {
        expect(dailyTipsCatalogAr.tips).toHaveProperty(tipId);
      }
      if (actionKey in dailyTipsCatalogEn.actions) {
        expect(dailyTipsCatalogAr.actions).toHaveProperty(actionKey);
      }
      if (whyKey in dailyTipsCatalogEn.why) {
        expect(dailyTipsCatalogAr.why).toHaveProperty(whyKey);
      }
    }

    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T12:30:00"),
      nutritionState: state,
      meals: {
        lunch: [makeFood({ name: "Chicken & Rice", protein: 30, carbohydrate: 40 })],
      },
      maxTips: 5,
    });
    expect(tips).toHaveLength(5);
    expect(new Set(tips.map((t) => t.id)).size).toBe(5);
    expect(new Set(tips.map((t) => t.category)).size).toBeGreaterThanOrEqual(4);
  });

  it("adapts tips to AI Coach weak dimensions and dynamic nutrition parameters", () => {
    const state = baseState();
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T13:00:00"),
      nutritionState: state,
      waterMl: 500,
      meals: {
        lunch: [
          makeFood({
            name: "Instant Noodles",
            sodium: 2400,
            fiber_total: 2,
            energy: 480,
          }),
        ],
      },
      aiRecommendation: {
        scoreBreakdown: {
          overall: 4.5,
          foodQuality: 3.8,
          hydration: 3.2,
          macroAlignment: 5.5,
          micronutrients: 4.9,
          recoveryAndTiming: 6.0,
        },
        foodQualitySummary: {
          ultraProcessedCount: 2,
          sodiumMg: 2400,
          freeSugarPctOfEnergy: 14,
          satFatPctOfEnergy: 13,
          transFatGrams: 0.8,
        },
        targetsSnapshot: {
          waterTargetMl: 2500,
          waterConsumedMl: 500,
          fiberConsumed: 2,
          proteinTarget: 130,
          proteinConsumed: 15,
        },
        historyInsights: {
          recentDaysCount: 5,
          uniqueFoodsCount: 4,
          lowProduceDaysCount: 4,
          hasFishInHistory: false,
        },
      },
      maxTips: 25,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).toContain("transFatZero");
    expect(ids).toContain("whoSodiumLimit");
    expect(ids).toContain("whoFiberFloor");
    expect(ids).toContain("upfSwapOne");
    expect(ids).toContain("spreadWaterEvenly");

    const fiberTip = tips.find((t) => t.id === "whoFiberFloor");
    expect(fiberTip?.bodyRef.params?.fiberG).toBe(2);
    const waterTip = tips.find((t) => t.id === "preFillDeskBottle");
    expect(waterTip?.bodyRef.params?.waterGapMl).toBe(2000);
    const sodiumTip = tips.find((t) => t.id === "whoSodiumLimit");
    expect(sodiumTip?.bodyRef.params?.sodiumMg).toBe(2400);
  });

  it("reinforces habits when AI Coach overall score is high", () => {
    const state = baseState();
    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T18:00:00"),
      nutritionState: state,
      meals: {
        lunch: [makeFood({ name: "Salmon Salad", protein: 32, energy: 420 })],
      },
      aiRecommendation: {
        scoreBreakdown: {
          overall: 8.8,
          foodQuality: 9.0,
          hydration: 8.5,
          macroAlignment: 8.7,
        },
      },
      maxTips: 20,
    });

    const winTip = tips.find((t) => t.id === "celebrateHabitStreak");
    expect(winTip).toBeDefined();
    expect(winTip?.bodyRef.params?.aiScore).toBe(8.8);
  });

  it("enforces Ramadan, night-shift, warfarin, and kidney-caution safety rules", () => {
    const ramadanState = baseState();
    ramadanState.weeklySchedule.saturday.executionLog = {
      ...ramadanState.weeklySchedule.saturday.executionLog,
      mealTimingNotes: "Ramadan fasting Suhoor and Iftar",
    };
    const ramadanTips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T12:00:00"),
      nutritionState: ramadanState,
      meals: {},
      maxTips: 30,
    });
    const rIds = ramadanTips.map((t) => t.id);
    expect(rIds).toContain("ramadanSuhoorSlow");
    expect(rIds).toContain("ramadanIftarGentle");
    expect(rIds).not.toContain("pre_meal_water_loading");
    expect(rIds).not.toContain("morningWaterFrontLoad");

    const clinicalState = baseState();
    clinicalState.profile.medications = "warfarin";
    clinicalState.profile.healthConditions = "chronic kidney disease CKD";
    const cTips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T12:00:00"),
      nutritionState: clinicalState,
      meals: {},
      maxTips: 40,
    });
    const cIds = cTips.map((t) => t.id);
    expect(cIds).toContain("warfarinConsistentK");
    expect(cIds).toContain("kidneyProteinCaution");
    expect(cIds).not.toContain("potassiumSodiumRatio");
    expect(cIds).not.toContain("potassiumLowNaSnacks");
    expect(cIds).not.toContain("highSodiumAcuteRecovery");
    expect(cIds).not.toContain("highProteinHydrationFiber");
  });

  it("adapts tips to custom usualBedtime, city chronotype, timezone shifts, and awake-past-bedtime states", () => {
    const lateBedState = baseState();
    lateBedState.profile.usualBedtime = "02:00";
    const lateTips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T23:30:00"),
      nutritionState: lateBedState,
      meals: {
        dinner: [makeFood({ name: "Grilled Chicken", energy: 350, protein: 40 })],
      },
      aiRecommendation: {
        dailyContext: {
          timezone: "Africa/Cairo",
          localTime: "23:30",
          timezoneShiftDetected: true,
        },
      },
      maxTips: 40,
    });
    const lateIds = lateTips.map((t) => t.id);
    expect(lateIds).toContain("personalBedtimeCutoff");
    expect(lateIds).toContain("lateCityChronotypeWindow");
    expect(lateIds).toContain("jetlagDestinationAnchor");

    const cutoffTip = lateTips.find((t) => t.id === "personalBedtimeCutoff");
    expect(cutoffTip?.bodyRef.params?.bedtime).toBe("02:00");

    const pastBedState = baseState();
    pastBedState.profile.usualBedtime = "22:30";
    const awakePastBedTips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T23:45:00"),
      nutritionState: pastBedState,
      meals: {},
      maxTips: 30,
    });
    expect(awakePastBedTips.map((t) => t.id)).toContain("awakePastBedtimeLight");
  });

  it("surfaces recovery guidance when exceeding calorie, protein, or overhydration limits", () => {
    const state = baseState();
    state.profile.weightKg = 70;
    state.profile.takesSupplements = true;

    const tips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T20:00:00"),
      nutritionState: state,
      waterMl: 5200,
      meals: {
        lunch: [
          makeFood({
            name: "Double Steak Feast",
            energy: 2800,
            protein: 205,
            sodium: 2800,
            carbohydrate: 220,
          }),
        ],
      },
      aiRecommendation: {
        targetsSnapshot: {
          caloriesTarget: 2100,
          caloriesConsumed: 2800,
          proteinConsumed: 205,
          waterTargetMl: 2500,
          waterConsumedMl: 5200,
        },
      },
      maxTips: 35,
    });

    const ids = tips.map((t) => t.id);
    expect(ids).toContain("overhydrationSodiumGuard");
    expect(ids).toContain("calorieSurplusNoCrashFast");
    expect(ids).toContain("highProteinHydrationFiber");
    expect(ids).toContain("highSodiumAcuteRecovery");
    expect(ids).toContain("supplementStackingUpperLimits");
  });

  it("detects forgetting-to-log states, sparse profile inputs, goal drift, and diverse life stages", () => {
    const sparseState = baseState();
    sparseState.systemTier = "standard";
    sparseState.profile.healthStatusConfirmed = false;
    sparseState.profile.usualBedtime = null;
    sparseState.profile.waterConsistencyDays = 0;

    const waterOnlyTips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T14:00:00"),
      nutritionState: sparseState,
      waterMl: 900,
      meals: {},
      aiRecommendation: {
        historyInsights: { recentDaysCount: 1 },
      },
      maxTips: 40,
    });
    const waterIds = waterOnlyTips.map((t) => t.id);
    expect(waterIds).toContain("waterOnlyDayAnchorMeal");
    expect(waterIds).toContain("sparseRecentHistoryMomentum");
    expect(waterIds).toContain("setPersonalBedtimeOverride");
    expect(waterIds).toContain("confirmHealthSafetyProfile");
    expect(waterIds).toContain("buildThreeDayWaterStreak");

    const eveningSparseTips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T20:00:00"),
      nutritionState: sparseState,
      meals: {
        breakfast: [makeFood({ name: "Coffee", energy: 40, protein: 2 })],
      },
      aiRecommendation: {
        targetsSnapshot: {
          caloriesTarget: 2200,
          caloriesConsumed: 40,
        },
      },
      maxTips: 40,
    });
    expect(eveningSparseTips.map((t) => t.id)).toContain(
      "eveningUnderloggedBackfillCheck",
    );

    const driftState = baseState();
    driftState.profile.goal = "cut";
    driftState.profile.age = 16;
    driftState.profile.physiologicalStatus = "lactating";
    driftState.calibration.weeksInDeficit = 7;
    driftState.weeklySchedule.saturday.executionLog.adherenceStatus = "missed";
    const driftTips = generatePersonalizedDailyTips({
      date: "2026-12-19",
      now: new Date("2026-12-19T12:00:00"),
      nutritionState: driftState,
      meals: {},
      maxTips: 50,
    });
    const driftIds = driftTips.map((t) => t.id);
    expect(driftIds).toContain("matadorStructuredDietBreak");
    expect(driftIds).toContain("missedTrainingDayFuelShift");
    expect(driftIds).toContain("teenGrowthSafetyNutrition");
    expect(driftIds).toContain("lactationExtraFluidCholine");
  });

  it("permanently filters out retiredTipIds across days and preserves a full 5-tip deck", () => {
    const state = baseState();
    state.systemTier = "standard";
    state.profile.healthStatusConfirmed = false;
    state.profile.usualBedtime = null;

    const baselineAll = generatePersonalizedDailyTips({
      date: "2026-12-23",
      now: new Date("2026-12-23T12:00:00"),
      nutritionState: state,
      meals: {},
      maxTips: 40,
    });
    expect(baselineAll.map((t) => t.id)).toContain(
      "setPersonalBedtimeOverride",
    );
    expect(baselineAll.map((t) => t.id)).toContain(
      "confirmHealthSafetyProfile",
    );

    const retired = [
      baselineAll[0].id,
      "setPersonalBedtimeOverride",
      "confirmHealthSafetyProfile",
    ];
    const nextDayAll = generatePersonalizedDailyTips({
      date: "2026-12-24",
      now: new Date("2026-12-24T12:00:00"),
      nutritionState: state,
      meals: {},
      maxTips: 40,
      retiredTipIds: retired,
    });
    for (const id of retired) {
      expect(nextDayAll.map((t) => t.id)).not.toContain(id);
    }

    const nextDayDeck = generatePersonalizedDailyTips({
      date: "2026-12-24",
      now: new Date("2026-12-24T12:00:00"),
      nutritionState: state,
      meals: {},
      maxTips: 5,
      retiredTipIds: retired,
    });
    expect(nextDayDeck).toHaveLength(5);
    for (const id of retired) {
      expect(nextDayDeck.map((t) => t.id)).not.toContain(id);
    }
  });
});
