import {
  analyzeMicronutrients,
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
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
    expect(ironItem.evaluatedIntake).toBe(8);
    expect(ironItem.status).toBe("optimal");
    expect(vitCItem.todayIntake).toBeNull();
    expect(vitCItem.evaluatedIntake).toBeNull();
    expect(vitCItem.status).toBe("no_data");
  });
});
