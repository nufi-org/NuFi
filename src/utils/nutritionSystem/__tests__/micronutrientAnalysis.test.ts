import {
  analyzeMicronutrients,
  computeMinPlausibleDayCalories,
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
  isDayUnderlogged,
} from "../index";
import type { DailyTrackedNutritionTotals } from "../capabilities";

const buildLog = (
  date: string,
  overrides: Partial<DailyTrackedNutritionTotals> = {},
): DailyTrackedNutritionTotals => ({
  date,
  mealsCount: 2,
  calories: 2100,
  proteinGrams: 130,
  carbsGrams: 220,
  fatGrams: 70,
  waterMl: 2400,
  hasMicronutrientData: true,
  micronutrientTotals: {
    sodium: 1800,
    potassium: 3400,
    magnesium: 410,
    iron: 12,
    zinc: 12,
    vitamin_b1: 1.3,
    vitamin_b2: 1.4,
    vitamin_b3: 18,
    vitamin_b5: 6,
    vitamin_b6: 1.5,
    vitamin_b12: 3.0,
    vitamin_a: 950,
    vitamin_d: 16,
    vitamin_e: 16,
    vitamin_k: 130,
    vitamin_c: 100,
    folate: 420,
    calcium: 1050,
    phosphorus: 900,
    iodine: 160,
    selenium: 65,
    copper: 1100,
  },
  foodsWithMicroDataCount: 4,
  totalFoodsCount: 4,
  ...overrides,
});

describe("Micronutrient Analysis & Personalized Calibration Engine", () => {
  it("guards against missing, NaN, or partial inputs without crashes", () => {
    const state = createDefaultNutritionSystemState(
      {
        age: Number.NaN,
        weightKg: 0,
        heightCm: Number.NaN,
      },
      "2026-12-10",
      "advanced",
    );
    // Simulate a missing weekday entry
    delete (state.weeklySchedule as Record<string, unknown>).thursday;

    const result = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: { dailyLogs: [] },
    });

    expect(result.items).toHaveLength(22);
    expect(Number.isFinite(result.recommendedHydrationMl)).toBe(true);
    expect(Number.isFinite(result.completenessScore)).toBe(true);
    expect(result.countsByStatus.no_data).toBe(22);
    expect(result.missingInputKeys).toContain("demographics");
    expect(result.missingInputKeys).toContain("food_micro_logs");
    for (const item of result.items) {
      expect(Number.isFinite(item.personalizedTarget)).toBe(true);
      expect(item.personalizedTarget).toBeGreaterThan(0);
    }
  });

  it("handles non-athletes without sport multipliers while scaling active occupational work", () => {
    const sedentaryWorker = createDefaultNutritionSystemState(
      {
        sex: "male",
        age: 32,
        weightKg: 76,
        doesExercise: false,
        dailyWorkLevel: "desk",
      },
      "2026-12-10",
      "recommended",
    );
    const heavyWorker = createDefaultNutritionSystemState(
      {
        sex: "male",
        age: 32,
        weightKg: 76,
        doesExercise: false,
        dailyWorkLevel: "heavy_physical",
      },
      "2026-12-10",
      "recommended",
    );

    const sedentaryAnalysis = analyzeMicronutrients({
      state: sedentaryWorker,
      isoDate: "2026-12-10",
    });
    const heavyWorkAnalysis = analyzeMicronutrients({
      state: heavyWorker,
      isoDate: "2026-12-10",
    });

    expect(sedentaryAnalysis.dayContext.sportCategory).toBe("none");
    expect(heavyWorkAnalysis.dayContext.sportCategory).toBe("none");
    expect(sedentaryAnalysis.targetDriverKeys).toContain("no_exercise");

    const sedNa = sedentaryAnalysis.items.find((i) => i.id === "sodium")!;
    const heavyNa = heavyWorkAnalysis.items.find((i) => i.id === "sodium")!;
    const sedB1 = sedentaryAnalysis.items.find((i) => i.id === "vitamin_b1")!;
    const heavyB1 = heavyWorkAnalysis.items.find((i) => i.id === "vitamin_b1")!;

    expect(sedNa.personalizedTarget).toBe(1500);
    expect(heavyNa.personalizedTarget).toBeGreaterThan(sedNa.personalizedTarget);
    expect(heavyB1.personalizedTarget).toBeGreaterThan(sedB1.personalizedTarget);
  });

  it("calibrates Tier 3 day-by-day sport type, endurance iron, walking load, and drops uplift on missed days", () => {
    const state = createDefaultNutritionSystemState(
      {
        sex: "female",
        age: 26,
        weightKg: 62,
      },
      "2026-12-10",
      "advanced",
    );

    // Thursday (2026-12-10): High-intensity endurance running + menstrual phase
    state.weeklySchedule.thursday = createDefaultDayScheduleEntry("thursday", {
      exertionTier: "high",
      hasTraining: true,
      sportType: "Long Marathon Running",
      trainingDurationMinutes: 85,
      mandatoryWalkingMinutes: 35,
      walkingPace: "brisk",
      executionLog: {
        ...createDefaultDayScheduleEntry("thursday").executionLog,
        adherenceStatus: "as_planned",
        menstrualCyclePhase: "menstrual",
      },
    });

    // Friday (2026-12-11): Workout planned but MISSED -> sweat uplift dropped
    state.weeklySchedule.friday = createDefaultDayScheduleEntry("friday", {
      exertionTier: "high",
      hasTraining: true,
      sportType: "Running",
      trainingDurationMinutes: 85,
      mandatoryWalkingMinutes: 15,
      executionLog: {
        ...createDefaultDayScheduleEntry("friday").executionLog,
        adherenceStatus: "missed",
      },
    });

    const runDay = analyzeMicronutrients({ state, isoDate: "2026-12-10" });
    const missedDay = analyzeMicronutrients({ state, isoDate: "2026-12-11" });

    expect(runDay.dayContext.sportCategory).toBe("endurance");
    expect(runDay.dayContext.hasTrainingDay).toBe(true);
    expect(runDay.targetDriverKeys).toContain("walking_load");
    expect(runDay.targetDriverKeys).toContain("menstrual_phase");

    expect(missedDay.dayContext.hasTrainingDay).toBe(false);
    expect(missedDay.targetDriverKeys).toContain("missed_training");
    expect(runDay.dayContext.dailySweatMinutes).toBeGreaterThan(
      missedDay.dayContext.dailySweatMinutes,
    );

    const runIron = runDay.items.find((i) => i.id === "iron")!;
    const missedIron = missedDay.items.find((i) => i.id === "iron")!;
    expect(runIron.personalizedTarget).toBeGreaterThan(missedIron.personalizedTarget);

    const runSodium = runDay.items.find((i) => i.id === "sodium")!;
    const missedSodium = missedDay.items.find((i) => i.id === "sodium")!;
    expect(runSodium.personalizedTarget).toBeGreaterThan(
      missedSodium.personalizedTarget,
    );
  });

  it("excludes unlogged days (even with water) while counting true zero-intake logged days as 0", () => {
    const state = createDefaultNutritionSystemState(
      { sex: "male", age: 30 },
      "2026-12-10",
      "recommended",
    );

    // 7-day window ending 2026-12-10 -> [2026-12-04 .. 2026-12-10]
    // 2026-12-04: unlogged (water only!) -> MUST NOT reduce average
    // 2026-12-05: macro-only day -> skipped from micro average & flagged
    // 2026-12-08: logged food containing 100 mg Vit C
    // 2026-12-10: logged food containing 0 mg Vit C (genuine zero intake)
    const dailyLogs: DailyTrackedNutritionTotals[] = [
      buildLog("2026-12-04", {
        mealsCount: 0,
        waterMl: 2500,
        hasMicronutrientData: false,
        micronutrientTotals: {},
      }),
      buildLog("2026-12-05", {
        mealsCount: 2,
        hasMicronutrientData: false,
        micronutrientTotals: {},
      }),
      buildLog("2026-12-08", {
        micronutrientTotals: {
          ...buildLog("2026-12-08").micronutrientTotals,
          vitamin_c: 100,
          iron: 14,
        },
      }),
      buildLog("2026-12-10", {
        micronutrientTotals: {
          ...buildLog("2026-12-10").micronutrientTotals,
          vitamin_c: 0,
          iron: 2,
        },
      }),
    ];

    const analysis = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: { dailyLogs },
    });

    expect(analysis.unloggedDaysCount).toBe(4); // 04, 06, 07, 09
    expect(analysis.waterOnlyDaysCount).toBe(1); // 04
    expect(analysis.macroOnlyDaysCount).toBe(1); // 05
    expect(analysis.microLoggedDaysCount).toBe(2); // 08 and 10

    const vitC = analysis.items.find((i) => i.id === "vitamin_c")!;
    // Weekly avg of (100 + 0) / 2 = 50 (NOT divided by 7!)
    expect(vitC.weeklyAverageIntake).toBe(50);
    expect(vitC.loggedZeroDays).toBe(1);
    expect(vitC.cadence).toBe("daily");
    // Daily vitamin C uses today's intake (0) -> critical_low
    expect(vitC.evaluatedIntake).toBe(0);
    expect(vitC.status).toBe("critical_low");

    const iron = analysis.items.find((i) => i.id === "iron")!;
    // Iron is weekly_averaged with 2 micro-logged days: (14 + 2) / 2 = 8 mg == 8 mg target!
    expect(iron.cadence).toBe("weekly_averaged");
    expect(iron.todayIntake).toBe(2);
    expect(iron.weeklyAverageIntake).toBe(8);
    expect(iron.evaluatedIntake).toBe(8);
    expect(iron.status).toBe("optimal");
  });

  it("classifies two-sided severity accurately while separating food vs supplement UL scopes", () => {
    const state = createDefaultNutritionSystemState(
      { sex: "male", age: 30, sunExposure: "minimal" },
      "2026-12-10",
      "recommended",
    );

    const logs = [
      buildLog("2026-12-09", {
        micronutrientTotals: {
          ...buildLog("2026-12-09").micronutrientTotals,
          magnesium: 520, // High dietary Mg (whole foods only) -> SAFE per IOM!
          sodium: 3600, // Above 3400 mg chronic risk -> critical_high
          calcium: 2250, // Approaching 2500 mg UL -> attention_high
          zinc: 44, // Above 40 mg total UL -> critical_high
          copper: 400, // Below EAR -> critical_low + triggers Zn-Cu antagonism
          vitamin_d: 4, // Low D + minimal sun + high/attention
        },
        addedOrSupplementTotals: {
          magnesium: 0, // zero supplemental Mg
          vitamin_b3: 45, // Supplemental niacin > 35 mg UL -> critical_high!
        },
      }),
      buildLog("2026-12-10", {
        micronutrientTotals: {
          ...buildLog("2026-12-10").micronutrientTotals,
          magnesium: 520,
          sodium: 3600,
          calcium: 2250,
          zinc: 44,
          copper: 400,
          vitamin_d: 4,
        },
        addedOrSupplementTotals: {
          magnesium: 0,
          vitamin_b3: 45,
        },
        caffeineMg: 260,
      }),
    ];

    const analysis = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: { dailyLogs: logs },
    });

    expect(analysis.items.find((i) => i.id === "magnesium")?.status).toBe(
      "optimal",
    );
    expect(analysis.items.find((i) => i.id === "vitamin_b3")?.status).toBe(
      "critical_high",
    );
    expect(analysis.items.find((i) => i.id === "sodium")?.status).toBe(
      "critical_high",
    );
    expect(analysis.items.find((i) => i.id === "calcium")?.status).toBe(
      "attention_high",
    );
    expect(analysis.items.find((i) => i.id === "zinc")?.status).toBe(
      "critical_high",
    );
    expect(analysis.items.find((i) => i.id === "copper")?.status).toBe(
      "critical_low",
    );
    expect(analysis.requiresMedicalReview).toBe(true);
    expect(
      analysis.interactions.some((a) => a.id === "zinc_copper_antagonism"),
    ).toBe(true);
    expect(
      analysis.interactions.some((a) => a.id === "vit_d_sun_calcium"),
    ).toBe(true);
  });

  it("computes rising vs falling weekly trends and teen/older-adult DRI bands", () => {
    const teenState = createDefaultNutritionSystemState(
      { sex: "female", age: 16 },
      "2026-12-10",
      "standard",
    );
    const teenLogs = [
      buildLog("2026-12-07", {
        micronutrientTotals: {
          ...buildLog("2026-12-07").micronutrientTotals,
          iron: 6,
          vitamin_c: 120,
        },
      }),
      buildLog("2026-12-08", {
        micronutrientTotals: {
          ...buildLog("2026-12-08").micronutrientTotals,
          iron: 8,
          vitamin_c: 90,
        },
      }),
      buildLog("2026-12-09", {
        micronutrientTotals: {
          ...buildLog("2026-12-09").micronutrientTotals,
          iron: 14,
          vitamin_c: 55,
        },
      }),
      buildLog("2026-12-10", {
        micronutrientTotals: {
          ...buildLog("2026-12-10").micronutrientTotals,
          iron: 16,
          vitamin_c: 40,
        },
      }),
    ];

    const teenAnalysis = analyzeMicronutrients({
      state: teenState,
      isoDate: "2026-12-10",
      appSignals: { dailyLogs: teenLogs },
    });

    // Teen 14-18 DRI checks: Calcium 1300 mg, Iron 15 mg
    expect(teenAnalysis.items.find((i) => i.id === "calcium")?.baseDri).toBe(
      1300,
    );
    expect(teenAnalysis.items.find((i) => i.id === "iron")?.baseDri).toBe(15);
    expect(teenAnalysis.items.find((i) => i.id === "iron")?.trendDirection).toBe(
      "rising",
    );
    expect(
      teenAnalysis.items.find((i) => i.id === "vitamin_c")?.trendDirection,
    ).toBe("falling");

    const olderState = createDefaultNutritionSystemState(
      { sex: "male", age: 74 },
      "2026-12-10",
      "standard",
    );
    const olderAnalysis = analyzeMicronutrients({
      state: olderState,
      isoDate: "2026-12-10",
    });
    expect(olderAnalysis.items.find((i) => i.id === "vitamin_d")?.baseDri).toBe(
      20,
    );
  });

  it("distinguishes non-toxic plant beta-carotene from preformed retinol UL and handles 1-day weekly_averaged unlogged today", () => {
    const state = createDefaultNutritionSystemState(
      { sex: "male", age: 30 },
      "2026-12-10",
      "recommended",
    );

    // 1. High total Vitamin A from plant beta-carotene (preformedRetinolMcg = 0) -> optimal, NOT critical_high
    const plantCarrotAnalysis = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: {
        dailyLogs: [
          buildLog("2026-12-09", {
            hasRetinolAssayData: true,
            preformedRetinolMcg: 0,
            micronutrientTotals: {
              ...buildLog("2026-12-09").micronutrientTotals,
              vitamin_a: 4200, // beta-carotene RAE
            },
          }),
          buildLog("2026-12-10", {
            hasRetinolAssayData: true,
            preformedRetinolMcg: 0,
            micronutrientTotals: {
              ...buildLog("2026-12-10").micronutrientTotals,
              vitamin_a: 4200,
            },
          }),
        ],
      },
    });
    expect(
      plantCarrotAnalysis.items.find((i) => i.id === "vitamin_a")?.status,
    ).toBe("optimal");

    // 2. High preformed retinol (liver/supplement) -> critical_high
    const highRetinolAnalysis = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: {
        dailyLogs: [
          buildLog("2026-12-09", {
            hasRetinolAssayData: true,
            preformedRetinolMcg: 3900,
            micronutrientTotals: {
              ...buildLog("2026-12-09").micronutrientTotals,
              vitamin_a: 4100,
            },
          }),
          buildLog("2026-12-10", {
            hasRetinolAssayData: true,
            preformedRetinolMcg: 3900,
            micronutrientTotals: {
              ...buildLog("2026-12-10").micronutrientTotals,
              vitamin_a: 4100,
            },
          }),
        ],
      },
    });
    expect(
      highRetinolAnalysis.items.find((i) => i.id === "vitamin_a")?.status,
    ).toBe("critical_high");

    // 3. Single logged day earlier in window while selected day (2026-12-10) is unlogged
    const onePriorDayAnalysis = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: {
        dailyLogs: [
          buildLog("2026-12-08", {
            micronutrientTotals: {
              ...buildLog("2026-12-08").micronutrientTotals,
              iron: 8,
              vitamin_c: 90,
            },
          }),
        ],
      },
    });
    const ironItem = onePriorDayAnalysis.items.find((i) => i.id === "iron")!;
    const vitCItem = onePriorDayAnalysis.items.find((i) => i.id === "vitamin_c")!;
    expect(ironItem.todayIntake).toBeNull();
    expect(ironItem.weeklyAverageIntake).toBe(8);
    expect(ironItem.evaluatedIntake).toBeNull();
    expect(ironItem.status).toBe("no_data");
    expect(vitCItem.todayIntake).toBeNull();
    expect(vitCItem.evaluatedIntake).toBeNull();
    expect(vitCItem.status).toBe("no_data");
    expect(onePriorDayAnalysis.countsByStatus.no_data).toBe(22);
    expect(onePriorDayAnalysis.interactions).toEqual([]);
  });

  it("applies supplement-only day rule cleanly without zero-averaging unlogged food nutrients", () => {
    const state = createDefaultNutritionSystemState(
      { sex: "male", age: 30 },
      "2026-12-10",
      "recommended",
    );

    // Mon (2026-12-08): ONLY Vitamin D supplement logged (50 mcg), zero regular meals
    // Tue (2026-12-09) & Thu (2026-12-10): Regular food logged (Vit D 5 mcg, Vit C 90 mg, Iron 8 mg)
    const logs: DailyTrackedNutritionTotals[] = [
      buildLog("2026-12-08", {
        mealsCount: 0,
        foodMealsCount: 0,
        supplementEntriesCount: 1,
        hasSupplementData: true,
        hasMicronutrientData: true,
        hasFoodMicronutrientData: false,
        calories: 0,
        proteinGrams: 0,
        carbsGrams: 0,
        fatGrams: 0,
        micronutrientTotals: { vitamin_d: 50 },
        foodMicronutrientTotals: {},
        supplementMicronutrientTotals: { vitamin_d: 50 },
        supplementedNutrientIds: ["vitamin_d"],
      }),
      buildLog("2026-12-09", {
        foodMealsCount: 2,
        hasFoodMicronutrientData: true,
        micronutrientTotals: {
          ...buildLog("2026-12-09").micronutrientTotals,
          vitamin_d: 5,
          vitamin_c: 90,
          iron: 8,
        },
        foodMicronutrientTotals: {
          ...buildLog("2026-12-09").micronutrientTotals,
          vitamin_d: 5,
          vitamin_c: 90,
          iron: 8,
        },
      }),
      buildLog("2026-12-10", {
        foodMealsCount: 2,
        hasFoodMicronutrientData: true,
        micronutrientTotals: {
          ...buildLog("2026-12-10").micronutrientTotals,
          vitamin_d: 5,
          vitamin_c: 90,
          iron: 8,
        },
        foodMicronutrientTotals: {
          ...buildLog("2026-12-10").micronutrientTotals,
          vitamin_d: 5,
          vitamin_c: 90,
          iron: 8,
        },
      }),
    ];

    const analysis = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: { dailyLogs: logs },
    });

    expect(analysis.microLoggedDaysCount).toBe(2);
    expect(analysis.supplementOnlyDaysCount).toBe(1);

    // Vitamin D averages across ALL 3 relevant days: (50 + 5 + 5) / 3 = 20 mcg, while food-only avg excludes supplement-only day: (5 + 5) / 2 = 5 mcg
    const vitD = analysis.items.find((i) => i.id === "vitamin_d")!;
    expect(vitD.weeklyAverageIntake).toBe(20);
    expect(vitD.weeklyFoodAverageIntake).toBe(5);

    // Vitamin C & Iron MUST exclude supplement-only day (2026-12-08) instead of averaging 0
    const vitC = analysis.items.find((i) => i.id === "vitamin_c")!;
    expect(vitC.weeklyAverageIntake).toBe(90);
    const iron = analysis.items.find((i) => i.id === "iron")!;
    expect(iron.weeklyAverageIntake).toBe(8);

    // Pure supplement-only week (single Iron supplement, zero food): other 21 nutrients stay no_data
    const pureSuppOnly = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: {
        dailyLogs: [
          buildLog("2026-12-10", {
            mealsCount: 0,
            foodMealsCount: 0,
            supplementEntriesCount: 1,
            hasSupplementData: true,
            hasMicronutrientData: true,
            hasFoodMicronutrientData: false,
            calories: 0,
            proteinGrams: 0,
            carbsGrams: 0,
            fatGrams: 0,
            micronutrientTotals: { iron: 18 },
            foodMicronutrientTotals: {},
            supplementMicronutrientTotals: { iron: 18 },
            supplementedNutrientIds: ["iron"],
          }),
        ],
      },
    });
    expect(pureSuppOnly.items.find((i) => i.id === "iron")?.evaluatedIntake).toBe(
      18,
    );
    expect(
      pureSuppOnly.items.find((i) => i.id === "iron")?.evaluatedFoodIntake,
    ).toBeNull();
    expect(
      pureSuppOnly.items.find((i) => i.id === "iron")?.evaluatedSupplementalIntake,
    ).toBe(18);
    expect(pureSuppOnly.items.find((i) => i.id === "vitamin_c")?.status).toBe(
      "no_data",
    );
    expect(pureSuppOnly.countsByStatus.no_data).toBe(21);
  });

  it("enforces Magnesium 350 mg supplement-only UL and surfaces interactions strictly when both nutrients are co-logged", () => {
    const state = createDefaultNutritionSystemState(
      { sex: "male", age: 30 },
      "2026-12-10",
      "recommended",
    );

    // 1. Magnesium 500 mg food = optimal, whereas Magnesium 400 mg supplement = critical_high
    const mgAnalysis = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: {
        dailyLogs: [
          buildLog("2026-12-10", {
            foodMealsCount: 2,
            hasFoodMicronutrientData: true,
            hasSupplementData: true,
            supplementEntriesCount: 1,
            micronutrientTotals: {
              ...buildLog("2026-12-10").micronutrientTotals,
              magnesium: 900, // 500 food + 400 supp
            },
            foodMicronutrientTotals: {
              ...buildLog("2026-12-10").micronutrientTotals,
              magnesium: 500,
            },
            supplementMicronutrientTotals: { magnesium: 400 },
            addedOrSupplementTotals: { magnesium: 400 },
            supplementedNutrientIds: ["magnesium"],
          }),
        ],
      },
    });
    const mgItem = mgAnalysis.items.find((i) => i.id === "magnesium")!;
    expect(mgItem.status).toBe("critical_high");
    expect(mgItem.evaluatedFoodIntake).toBe(500);
    expect(mgItem.evaluatedSupplementalIntake).toBe(400);

    // 2. Conditional interactions: single nutrient alone must NOT fire co-logged alerts
    const calciumOnly = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: {
        dailyLogs: [
          buildLog("2026-12-10", {
            mealsCount: 0,
            foodMealsCount: 0,
            supplementEntriesCount: 1,
            hasSupplementData: true,
            hasMicronutrientData: true,
            micronutrientTotals: { calcium: 600 },
            foodMicronutrientTotals: {},
            supplementMicronutrientTotals: { calcium: 600 },
            supplementedNutrientIds: ["calcium"],
          }),
        ],
      },
    });
    expect(calciumOnly.interactions).toEqual([]);

    // Calcium + Iron + Vitamin C co-logged on same day triggers both enhancer & timing alerts
    const coLogged = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: {
        dailyLogs: [
          buildLog("2026-12-10", {
            mealsCount: 0,
            foodMealsCount: 0,
            supplementEntriesCount: 3,
            hasSupplementData: true,
            hasMicronutrientData: true,
            micronutrientTotals: { iron: 27, calcium: 500, vitamin_c: 250 },
            foodMicronutrientTotals: {},
            supplementMicronutrientTotals: {
              iron: 27,
              calcium: 500,
              vitamin_c: 250,
            },
            supplementedNutrientIds: ["iron", "calcium", "vitamin_c"],
          }),
        ],
      },
    });
    expect(coLogged.interactions.some((i) => i.id === "iron_vit_c_enhancer")).toBe(
      true,
    );
    expect(
      coLogged.interactions.some((i) => i.id === "iron_inhibitors_timing"),
    ).toBe(true);
    expect(
      coLogged.interactions.some((i) => i.id === "zinc_copper_antagonism"),
    ).toBe(false);
  });

  it("dynamically and realistically adjusts micronutrient targets for all selectable sport types, intensity contexts, and missing input fallbacks", () => {
    const state = createDefaultNutritionSystemState(
      {
        sex: "male",
        age: 30,
        weightKg: 75,
        doesExercise: true,
        exerciseType: "endurance",
        exerciseIntensity: "heavy",
        dailyWorkLevel: "heavy_physical",
      },
      "2026-12-10",
      "recommended",
    );

    const enduranceAnalysis = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
    });

    const enduranceSodium = enduranceAnalysis.items.find((i) => i.id === "sodium")!;
    expect(enduranceSodium.personalizedTarget).toBeGreaterThan(1500);
    expect(enduranceSodium.targetShiftReasonKey).toBeDefined();
    expect(enduranceAnalysis.activityFallbackNotices?.hasMissingActivityInputs).toBe(false);

    // Test missing sport / intensity / work input fallback behavior (no NaN, safe defaults)
    const emptyState = createDefaultNutritionSystemState(
      {
        sex: "male",
        age: 30,
        weightKg: 75,
        doesExercise: false,
        dailyWorkLevel: "desk" as any,
      },
      "2026-12-10",
      "standard",
    );
    emptyState.profile.exerciseType = "" as any;
    emptyState.profile.exerciseIntensity = "" as any;
    emptyState.profile.dailyWorkLevel = "" as any;

    const fallbackAnalysis = analyzeMicronutrients({
      state: emptyState,
      isoDate: "2026-12-10",
    });

    expect(fallbackAnalysis.activityFallbackNotices?.hasMissingActivityInputs).toBe(true);
    for (const item of fallbackAnalysis.items) {
      expect(Number.isFinite(item.personalizedTarget)).toBe(true);
      expect(item.personalizedTarget).toBeGreaterThan(0);
    }
  });

  it("suppresses all evaluations, deltas, medical alerts, and interactions on unlogged days even after multiple prior logged days", () => {
    const state = createDefaultNutritionSystemState(
      { sex: "male", age: 30, sunExposure: "minimal" },
      "2026-12-10",
      "recommended",
    );

    const priorLogs: DailyTrackedNutritionTotals[] = [
      buildLog("2026-12-07", {
        micronutrientTotals: {
          ...buildLog("2026-12-07").micronutrientTotals,
          iron: 27,
          calcium: 600,
          vitamin_c: 250,
          zinc: 48, // exceeds UL on prior day
          copper: 300,
          sodium: 3800,
        },
        addedOrSupplementTotals: { iron: 27 },
      }),
      buildLog("2026-12-08", {
        micronutrientTotals: {
          ...buildLog("2026-12-08").micronutrientTotals,
          iron: 10,
          calcium: 700,
          vitamin_c: 120,
          zinc: 48,
          copper: 300,
          sodium: 3800,
        },
      }),
    ];

    // Selected day 2026-12-10 has NO meals and NO supplements (only water)
    const unloggedDay = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: {
        dailyLogs: [
          ...priorLogs,
          buildLog("2026-12-10", {
            mealsCount: 0,
            foodMealsCount: 0,
            waterMl: 1500,
            hasMicronutrientData: false,
            hasFoodMicronutrientData: false,
            micronutrientTotals: {},
          }),
        ],
      },
    });

    expect(unloggedDay.todayHasMicroData).toBe(false);
    expect(unloggedDay.countsByStatus.no_data).toBe(22);
    expect(unloggedDay.countsByStatus.optimal).toBe(0);
    expect(unloggedDay.countsByStatus.attention_low).toBe(0);
    expect(unloggedDay.countsByStatus.attention_high).toBe(0);
    expect(unloggedDay.countsByStatus.critical_low).toBe(0);
    expect(unloggedDay.countsByStatus.critical_high).toBe(0);
    expect(unloggedDay.interactions).toEqual([]);
    expect(unloggedDay.requiresMedicalReview).toBe(false);

    // Every nutrient preserves its unaffected weekly average (excluding unlogged day)
    // while keeping selected-day evaluation strictly null / no_data.
    const iron = unloggedDay.items.find((i) => i.id === "iron")!;
    expect(iron.todayIntake).toBeNull();
    expect(iron.weeklyAverageIntake).toBe(18.5);
    expect(iron.evaluatedIntake).toBeNull();
    expect(iron.evaluatedFoodIntake).toBeNull();
    expect(iron.evaluatedSupplementalIntake).toBe(0);
    expect(iron.delta).toBeNull();
    expect(iron.deltaPct).toBeNull();
    expect(iron.status).toBe("no_data");
    expect(iron.guidanceKey).toBeNull();

    // Supplement-only day logging ONLY Vitamin D must NOT fire stale Iron/Calcium/Zinc interactions from prior days
    const vitDOnlyDay = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: {
        dailyLogs: [
          ...priorLogs,
          buildLog("2026-12-10", {
            mealsCount: 0,
            foodMealsCount: 0,
            supplementEntriesCount: 1,
            hasSupplementData: true,
            hasMicronutrientData: true,
            hasFoodMicronutrientData: false,
            micronutrientTotals: { vitamin_d: 25 },
            foodMicronutrientTotals: {},
            supplementMicronutrientTotals: { vitamin_d: 25 },
            supplementedNutrientIds: ["vitamin_d"],
          }),
        ],
      },
    });
    expect(vitDOnlyDay.todayHasMicroData).toBe(true);
    expect(vitDOnlyDay.items.find((i) => i.id === "vitamin_d")?.status).not.toBe("no_data");
    expect(vitDOnlyDay.items.find((i) => i.id === "iron")?.status).toBe("no_data");
    expect(vitDOnlyDay.interactions).toEqual([]);
  });

  it("flags past days with implausibly low food logged while sparing today, unlogged, water-only, and supplement-only days", () => {
    expect(computeMinPlausibleDayCalories(1200)).toBe(500);
    expect(computeMinPlausibleDayCalories(2000)).toBe(800);
    expect(computeMinPlausibleDayCalories(3200)).toBe(900);
    expect(computeMinPlausibleDayCalories(0)).toBe(700);

    const state = createDefaultNutritionSystemState(
      { sex: "male", age: 30, weightKg: 75 },
      "2026-12-10",
      "recommended",
    );

    const tinyPastMeal = buildLog("2026-12-08", {
      mealsCount: 1,
      foodMealsCount: 1,
      calories: 220,
    });
    const adequatePastDay = buildLog("2026-12-09", {
      mealsCount: 3,
      foodMealsCount: 3,
      calories: 1850,
    });
    const tinyTodayMeal = buildLog("2026-12-10", {
      mealsCount: 1,
      foodMealsCount: 1,
      calories: 220,
    });
    const suppOnlyPastDay = buildLog("2026-12-07", {
      mealsCount: 0,
      foodMealsCount: 0,
      supplementEntriesCount: 1,
      hasSupplementData: true,
      hasFoodMicronutrientData: false,
      calories: 0,
      micronutrientTotals: { vitamin_d: 25 },
      supplementMicronutrientTotals: { vitamin_d: 25 },
      supplementedNutrientIds: ["vitamin_d"],
    });
    const waterOnlyPastDay = buildLog("2026-12-06", {
      mealsCount: 0,
      foodMealsCount: 0,
      calories: 0,
      waterMl: 1800,
      hasMicronutrientData: false,
      hasFoodMicronutrientData: false,
      micronutrientTotals: {},
    });

    // Direct helper checks
    expect(
      isDayUnderlogged({
        date: "2026-12-08",
        referenceTodayIso: "2026-12-10",
        dayLog: tinyPastMeal,
        dailyTargetKcal: 2200,
      }),
    ).toBe(true);
    expect(
      isDayUnderlogged({
        date: "2026-12-10",
        referenceTodayIso: "2026-12-10",
        dayLog: tinyTodayMeal,
        dailyTargetKcal: 2200,
      }),
    ).toBe(false);
    expect(
      isDayUnderlogged({
        date: "2026-12-07",
        referenceTodayIso: "2026-12-10",
        dayLog: suppOnlyPastDay,
        dailyTargetKcal: 2200,
      }),
    ).toBe(false);
    expect(
      isDayUnderlogged({
        date: "2026-12-06",
        referenceTodayIso: "2026-12-10",
        dayLog: waterOnlyPastDay,
        dailyTargetKcal: 2200,
      }),
    ).toBe(false);
    expect(
      isDayUnderlogged({
        date: "2026-12-05",
        referenceTodayIso: "2026-12-10",
        dayLog: undefined,
        dailyTargetKcal: 2200,
      }),
    ).toBe(false);

    const logs = [
      waterOnlyPastDay,
      suppOnlyPastDay,
      tinyPastMeal,
      adequatePastDay,
      tinyTodayMeal,
    ];

    // Viewing the past underlogged day itself
    const pastAnalysis = analyzeMicronutrients({
      state,
      isoDate: "2026-12-08",
      referenceTodayIso: "2026-12-10",
      appSignals: { dailyLogs: logs },
    });
    expect(pastAnalysis.isSelectedDayUnderlogged).toBe(true);
    expect(pastAnalysis.selectedDayCalories).toBe(220);
    expect(pastAnalysis.underloggedWindowDates).toEqual(["2026-12-08"]);

    // Viewing today (tiny meal logged so far today) -> NOT flagged itself,
    // but surfaces past underlogged day 2026-12-08 in underloggedWindowDates
    const todayAnalysis = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      referenceTodayIso: "2026-12-10",
      appSignals: { dailyLogs: logs },
    });
    expect(todayAnalysis.isSelectedDayUnderlogged).toBe(false);
    expect(todayAnalysis.underloggedWindowDates).toEqual(["2026-12-08"]);

    // Viewing adequate past day -> NOT flagged itself, still reports 2026-12-08
    const adequateAnalysis = analyzeMicronutrients({
      state,
      isoDate: "2026-12-09",
      referenceTodayIso: "2026-12-10",
      appSignals: { dailyLogs: logs },
    });
    expect(adequateAnalysis.isSelectedDayUnderlogged).toBe(false);
    expect(adequateAnalysis.underloggedWindowDates).toEqual(["2026-12-08"]);
  });

  it("evaluates weekly-cadence nutrients and interactions strictly from today when evaluationMode='selected_day_only' while preserving 7-day rolling average in default mode", () => {
    const state = createDefaultNutritionSystemState(
      { sex: "male", age: 30, weightKg: 75, heightCm: 178 },
      "2026-12-10",
      "recommended",
    );

    const priorStrongDays = [
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
      "2026-12-08",
      "2026-12-09",
    ].map((iso) =>
      buildLog(iso, {
        micronutrientTotals: {
          sodium: 1700,
          potassium: 3600,
          magnesium: 420,
          iron: 18,
          zinc: 14,
          vitamin_d: 25,
          calcium: 1300,
          vitamin_c: 120,
          folate: 450,
          iodine: 160,
        },
        coLoggedNutrientPairs: {
          iron_calcium: true,
        },
      }),
    );

    // Today has very low vitamin D, iron, calcium, and NO co-logged iron+calcium pair.
    const todayLowLog = buildLog("2026-12-10", {
      micronutrientTotals: {
        sodium: 1600,
        potassium: 3200,
        magnesium: 390,
        iron: 1,
        zinc: 3,
        vitamin_d: 0.5,
        calcium: 80,
        vitamin_c: 40,
        folate: 120,
        iodine: 20,
      },
    });

    const dailyLogs = [...priorStrongDays, todayLowLog];

    // Default cadence_default (Micronutrients Hub) uses 7-day rolling mean for weekly-averaged items
    const hubResult = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: { dailyLogs },
    });
    expect(hubResult.evaluationMode).toBe("cadence_default");
    const hubVitD = hubResult.items.find((i) => i.id === "vitamin_d");
    const hubIron = hubResult.items.find((i) => i.id === "iron");
    const hubCalcium = hubResult.items.find((i) => i.id === "calcium");
    expect(hubVitD?.evaluatedIntake).toBeGreaterThan(18);
    expect(hubVitD?.evaluatedIntake).toBe(hubVitD?.weeklyAverageIntake);
    expect(hubIron?.evaluatedIntake).toBeGreaterThan(13);
    expect(hubCalcium?.evaluatedIntake).toBeGreaterThan(950);
    expect(hubResult.interactions.some((ix) => ix.id === "iron_inhibitors_timing")).toBe(true);

    // selected_day_only (AI Nutrition Coach) scores strictly from today (1 day)
    const advisorResult = analyzeMicronutrients({
      state,
      isoDate: "2026-12-10",
      appSignals: { dailyLogs },
      evaluationMode: "selected_day_only",
    });
    expect(advisorResult.evaluationMode).toBe("selected_day_only");
    const advVitD = advisorResult.items.find((i) => i.id === "vitamin_d");
    const advIron = advisorResult.items.find((i) => i.id === "iron");
    const advCalcium = advisorResult.items.find((i) => i.id === "calcium");
    expect(advVitD?.evaluatedIntake).toBeCloseTo(0.5, 2);
    expect(advVitD?.evaluatedIntake).toBe(advVitD?.todayIntake);
    expect(advIron?.evaluatedIntake).toBeCloseTo(1, 2);
    expect(advCalcium?.evaluatedIntake).toBeCloseTo(80, 2);
    expect(advVitD?.status).toBe("critical_low");
    expect(advisorResult.interactions.some((ix) => ix.id === "iron_inhibitors_timing")).toBe(false);
  });
});


