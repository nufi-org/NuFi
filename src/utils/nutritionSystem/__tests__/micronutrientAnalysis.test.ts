import {
  analyzeMicronutrients,
  computeMinPlausibleDayCalories,
  createDefaultNutritionSystemState,
  isDayUnderlogged,
} from "../index";
import {
  buildFoodMicroLog,
  buildLog,
  buildRetinolAssayLog,
  buildSupplementOnlyLog,
  buildWaterOnlyLog,
  createEnduranceMissedTier3State,
  createUnsetActivityFallbackState,
  findMicro,
} from "../__fixtures__/micronutrientTestHelpers";
import type { DailyTrackedNutritionTotals } from "../capabilities";

const PRIOR_HIGH_UL_LOGS: DailyTrackedNutritionTotals[] = [
  buildFoodMicroLog(
    "2026-12-07",
    { iron: 27, calcium: 600, vitamin_c: 250, zinc: 48, copper: 300, sodium: 3800 },
    { addedOrSupplementTotals: { iron: 27 } },
  ),
  buildFoodMicroLog("2026-12-08", {
    iron: 10,
    calcium: 700,
    vitamin_c: 120,
    zinc: 48,
    copper: 300,
    sodium: 3800,
  }),
];

describe("Micronutrient Analysis & Personalized Calibration Engine", () => {
  describe("Input guards & personalized demand scaling", () => {
    it("guards against missing, NaN, or partial inputs without crashes", () => {
      const state = createDefaultNutritionSystemState(
        { age: Number.NaN, weightKg: 0, heightCm: Number.NaN },
        "2026-12-10",
        "advanced",
      );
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
        { sex: "male", age: 32, weightKg: 76, doesExercise: false, dailyWorkLevel: "desk" },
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

      const sed = analyzeMicronutrients({ state: sedentaryWorker, isoDate: "2026-12-10" });
      const heavy = analyzeMicronutrients({ state: heavyWorker, isoDate: "2026-12-10" });

      expect(sed.dayContext.sportCategory).toBe("none");
      expect(heavy.dayContext.sportCategory).toBe("none");
      expect(sed.targetDriverKeys).toContain("no_exercise");
      expect(findMicro(sed, "sodium").personalizedTarget).toBe(1500);
      expect(findMicro(heavy, "sodium").personalizedTarget).toBeGreaterThan(
        findMicro(sed, "sodium").personalizedTarget,
      );
      expect(findMicro(heavy, "vitamin_b1").personalizedTarget).toBeGreaterThan(
        findMicro(sed, "vitamin_b1").personalizedTarget,
      );
    });

    it("calibrates Tier 3 sport type, endurance iron, walking load, and drops uplift on missed days", () => {
      const state = createEnduranceMissedTier3State();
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
      expect(findMicro(runDay, "iron").personalizedTarget).toBeGreaterThan(
        findMicro(missedDay, "iron").personalizedTarget,
      );
      expect(findMicro(runDay, "sodium").personalizedTarget).toBeGreaterThan(
        findMicro(missedDay, "sodium").personalizedTarget,
      );
    });

    it("adjusts targets for selectable sport/intensity contexts and safe empty-input fallbacks", () => {
      const enduranceState = createDefaultNutritionSystemState(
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
        state: enduranceState,
        isoDate: "2026-12-10",
      });
      const enduranceSodium = findMicro(enduranceAnalysis, "sodium");
      expect(enduranceSodium.personalizedTarget).toBeGreaterThan(1500);
      expect(enduranceSodium.targetShiftReasonKey).toBeDefined();
      expect(enduranceAnalysis.activityFallbackNotices?.hasMissingActivityInputs).toBe(false);

      const fallbackAnalysis = analyzeMicronutrients({
        state: createUnsetActivityFallbackState(),
        isoDate: "2026-12-10",
      });
      expect(fallbackAnalysis.activityFallbackNotices?.hasMissingActivityInputs).toBe(true);
      for (const item of fallbackAnalysis.items) {
        expect(Number.isFinite(item.personalizedTarget)).toBe(true);
        expect(item.personalizedTarget).toBeGreaterThan(0);
      }
    });
  });

  describe("Logging cadence, trends & life-stage DRI bands", () => {
    it("excludes unlogged days (even with water) while counting true zero-intake logged days as 0", () => {
      const state = createDefaultNutritionSystemState(
        { sex: "male", age: 30 },
        "2026-12-10",
        "recommended",
      );
      const dailyLogs: DailyTrackedNutritionTotals[] = [
        buildWaterOnlyLog({ date: "2026-12-04", waterMl: 2500 }),
        buildLog("2026-12-05", {
          mealsCount: 2,
          hasMicronutrientData: false,
          micronutrientTotals: {},
        }),
        buildFoodMicroLog("2026-12-08", { vitamin_c: 100, iron: 14 }),
        buildFoodMicroLog("2026-12-10", { vitamin_c: 0, iron: 2 }),
      ];

      const analysis = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        appSignals: { dailyLogs },
      });

      expect(analysis.unloggedDaysCount).toBe(4);
      expect(analysis.waterOnlyDaysCount).toBe(1);
      expect(analysis.macroOnlyDaysCount).toBe(1);
      expect(analysis.microLoggedDaysCount).toBe(2);

      const vitC = findMicro(analysis, "vitamin_c");
      expect(vitC.weeklyAverageIntake).toBe(50);
      expect(vitC.loggedZeroDays).toBe(1);
      expect(vitC.cadence).toBe("daily");
      expect(vitC.evaluatedIntake).toBe(0);
      expect(vitC.status).toBe("critical_low");

      const iron = findMicro(analysis, "iron");
      expect(iron.cadence).toBe("weekly_averaged");
      expect(iron.todayIntake).toBe(2);
      expect(iron.weeklyAverageIntake).toBe(8);
      expect(iron.evaluatedIntake).toBe(8);
      expect(iron.status).toBe("optimal");
    });

    it("computes rising vs falling weekly trends and teen vs older-adult DRI bands", () => {
      const teenState = createDefaultNutritionSystemState(
        { sex: "female", age: 16 },
        "2026-12-10",
        "standard",
      );
      const teenLogs = [
        buildFoodMicroLog("2026-12-07", { iron: 6, vitamin_c: 120 }),
        buildFoodMicroLog("2026-12-08", { iron: 8, vitamin_c: 90 }),
        buildFoodMicroLog("2026-12-09", { iron: 14, vitamin_c: 55 }),
        buildFoodMicroLog("2026-12-10", { iron: 16, vitamin_c: 40 }),
      ];
      const teenAnalysis = analyzeMicronutrients({
        state: teenState,
        isoDate: "2026-12-10",
        appSignals: { dailyLogs: teenLogs },
      });
      expect(findMicro(teenAnalysis, "calcium").baseDri).toBe(1300);
      expect(findMicro(teenAnalysis, "iron").baseDri).toBe(15);
      expect(findMicro(teenAnalysis, "iron").trendDirection).toBe("rising");
      expect(findMicro(teenAnalysis, "vitamin_c").trendDirection).toBe("falling");

      const olderState = createDefaultNutritionSystemState(
        { sex: "male", age: 74 },
        "2026-12-10",
        "standard",
      );
      const olderAnalysis = analyzeMicronutrients({
        state: olderState,
        isoDate: "2026-12-10",
      });
      expect(findMicro(olderAnalysis, "vitamin_d").baseDri).toBe(20);
    });
  });

  describe("Upper limits, Vitamin A forms & supplement-only isolation", () => {
    it("classifies two-sided severity accurately while separating food vs supplement UL scopes", () => {
      const state = createDefaultNutritionSystemState(
        { sex: "male", age: 30, sunExposure: "minimal" },
        "2026-12-10",
        "recommended",
      );
      const microPatch = {
        magnesium: 520,
        sodium: 3600,
        calcium: 2250,
        zinc: 44,
        copper: 400,
        vitamin_d: 4,
      };
      const logs = [
        buildFoodMicroLog("2026-12-09", microPatch, {
          addedOrSupplementTotals: { magnesium: 0, vitamin_b3: 45 },
        }),
        buildFoodMicroLog("2026-12-10", microPatch, {
          addedOrSupplementTotals: { magnesium: 0, vitamin_b3: 45 },
          caffeineMg: 260,
        }),
      ];

      const analysis = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        appSignals: { dailyLogs: logs },
      });

      expect(findMicro(analysis, "magnesium").status).toBe("optimal");
      expect(findMicro(analysis, "vitamin_b3").status).toBe("critical_high");
      expect(findMicro(analysis, "sodium").status).toBe("critical_high");
      expect(findMicro(analysis, "calcium").status).toBe("attention_high");
      expect(findMicro(analysis, "zinc").status).toBe("critical_high");
      expect(findMicro(analysis, "copper").status).toBe("critical_low");
      expect(analysis.requiresMedicalReview).toBe(true);
      expect(analysis.interactions.some((a) => a.id === "zinc_copper_antagonism")).toBe(true);
      expect(analysis.interactions.some((a) => a.id === "vit_d_sun_calcium")).toBe(true);
    });

    it("distinguishes plant beta-carotene from preformed retinol UL", () => {
      const state = createDefaultNutritionSystemState(
        { sex: "male", age: 30 },
        "2026-12-10",
        "recommended",
      );

      const plantAnalysis = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        appSignals: {
          dailyLogs: [
            buildRetinolAssayLog({ date: "2026-12-09", vitaminA: 4200, preformedRetinolMcg: 0 }),
            buildRetinolAssayLog({ date: "2026-12-10", vitaminA: 4200, preformedRetinolMcg: 0 }),
          ],
        },
      });
      expect(findMicro(plantAnalysis, "vitamin_a").status).toBe("optimal");

      const retinolAnalysis = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        appSignals: {
          dailyLogs: [
            buildRetinolAssayLog({ date: "2026-12-09", vitaminA: 4100, preformedRetinolMcg: 3900 }),
            buildRetinolAssayLog({ date: "2026-12-10", vitaminA: 4100, preformedRetinolMcg: 3900 }),
          ],
        },
      });
      expect(findMicro(retinolAnalysis, "vitamin_a").status).toBe("critical_high");
    });

    it("keeps single prior logged day no_data when selected day is unlogged", () => {
      const state = createDefaultNutritionSystemState(
        { sex: "male", age: 30 },
        "2026-12-10",
        "recommended",
      );
      const analysis = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        appSignals: {
          dailyLogs: [buildFoodMicroLog("2026-12-08", { iron: 8, vitamin_c: 90 })],
        },
      });

      const ironItem = findMicro(analysis, "iron");
      const vitCItem = findMicro(analysis, "vitamin_c");
      expect(ironItem.todayIntake).toBeNull();
      expect(ironItem.weeklyAverageIntake).toBe(8);
      expect(ironItem.evaluatedIntake).toBeNull();
      expect(ironItem.status).toBe("no_data");
      expect(vitCItem.todayIntake).toBeNull();
      expect(vitCItem.evaluatedIntake).toBeNull();
      expect(vitCItem.status).toBe("no_data");
      expect(analysis.countsByStatus.no_data).toBe(22);
      expect(analysis.interactions).toEqual([]);
    });

    it("applies supplement-only day rule without zero-averaging unlogged food nutrients", () => {
      const state = createDefaultNutritionSystemState(
        { sex: "male", age: 30 },
        "2026-12-10",
        "recommended",
      );
      const foodPatch = { vitamin_d: 5, vitamin_c: 90, iron: 8 };
      const logs: DailyTrackedNutritionTotals[] = [
        buildSupplementOnlyLog("2026-12-08", { vitamin_d: 50 }),
        buildFoodMicroLog("2026-12-09", foodPatch, {
          foodMealsCount: 2,
          hasFoodMicronutrientData: true,
          foodMicronutrientTotals: buildFoodMicroLog("2026-12-09", foodPatch).micronutrientTotals,
        }),
        buildFoodMicroLog("2026-12-10", foodPatch, {
          foodMealsCount: 2,
          hasFoodMicronutrientData: true,
          foodMicronutrientTotals: buildFoodMicroLog("2026-12-10", foodPatch).micronutrientTotals,
        }),
      ];

      const analysis = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        appSignals: { dailyLogs: logs },
      });
      expect(analysis.microLoggedDaysCount).toBe(2);
      expect(analysis.supplementOnlyDaysCount).toBe(1);
      expect(findMicro(analysis, "vitamin_d").weeklyAverageIntake).toBe(20);
      expect(findMicro(analysis, "vitamin_d").weeklyFoodAverageIntake).toBe(5);
      expect(findMicro(analysis, "vitamin_c").weeklyAverageIntake).toBe(90);
      expect(findMicro(analysis, "iron").weeklyAverageIntake).toBe(8);

      const pureSuppOnly = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        appSignals: { dailyLogs: [buildSupplementOnlyLog("2026-12-10", { iron: 18 })] },
      });
      expect(findMicro(pureSuppOnly, "iron").evaluatedIntake).toBe(18);
      expect(findMicro(pureSuppOnly, "iron").evaluatedFoodIntake).toBeNull();
      expect(findMicro(pureSuppOnly, "iron").evaluatedSupplementalIntake).toBe(18);
      expect(findMicro(pureSuppOnly, "vitamin_c").status).toBe("no_data");
      expect(pureSuppOnly.countsByStatus.no_data).toBe(21);
    });

    it("enforces Magnesium 350 mg supplement-only UL and strict co-logged interactions", () => {
      const state = createDefaultNutritionSystemState(
        { sex: "male", age: 30 },
        "2026-12-10",
        "recommended",
      );

      const mgAnalysis = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        appSignals: {
          dailyLogs: [
            buildFoodMicroLog(
              "2026-12-10",
              { magnesium: 900 },
              {
                foodMealsCount: 2,
                hasFoodMicronutrientData: true,
                hasSupplementData: true,
                supplementEntriesCount: 1,
                foodMicronutrientTotals: buildFoodMicroLog("2026-12-10", { magnesium: 500 })
                  .micronutrientTotals,
                supplementMicronutrientTotals: { magnesium: 400 },
                addedOrSupplementTotals: { magnesium: 400 },
                supplementedNutrientIds: ["magnesium"],
              },
            ),
          ],
        },
      });
      const mgItem = findMicro(mgAnalysis, "magnesium");
      expect(mgItem.status).toBe("critical_high");
      expect(mgItem.evaluatedFoodIntake).toBe(500);
      expect(mgItem.evaluatedSupplementalIntake).toBe(400);

      const calciumOnly = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        appSignals: { dailyLogs: [buildSupplementOnlyLog("2026-12-10", { calcium: 600 })] },
      });
      expect(calciumOnly.interactions).toEqual([]);

      const coLogged = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        appSignals: {
          dailyLogs: [
            buildSupplementOnlyLog("2026-12-10", {
              iron: 27,
              calcium: 500,
              vitamin_c: 250,
            }),
          ],
        },
      });
      expect(coLogged.interactions.some((i) => i.id === "iron_vit_c_enhancer")).toBe(true);
      expect(coLogged.interactions.some((i) => i.id === "iron_inhibitors_timing")).toBe(true);
      expect(coLogged.interactions.some((i) => i.id === "zinc_copper_antagonism")).toBe(false);
    });
  });

  describe("Selected-day isolation, underlogging & evaluation modes", () => {
    it("suppresses alerts and evaluations on unlogged or isolated supplement days after prior UL days", () => {
      const state = createDefaultNutritionSystemState(
        { sex: "male", age: 30, sunExposure: "minimal" },
        "2026-12-10",
        "recommended",
      );

      const unloggedDay = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        appSignals: { dailyLogs: [...PRIOR_HIGH_UL_LOGS, buildWaterOnlyLog({ date: "2026-12-10", waterMl: 1500 })] },
      });
      expect(unloggedDay.todayHasMicroData).toBe(false);
      expect(unloggedDay.countsByStatus).toEqual({
        optimal: 0,
        attention_low: 0,
        attention_high: 0,
        critical_low: 0,
        critical_high: 0,
        no_data: 22,
      });
      expect(unloggedDay.interactions).toEqual([]);
      expect(unloggedDay.requiresMedicalReview).toBe(false);

      const iron = findMicro(unloggedDay, "iron");
      expect(iron.todayIntake).toBeNull();
      expect(iron.weeklyAverageIntake).toBe(18.5);
      expect(iron.evaluatedIntake).toBeNull();
      expect(iron.evaluatedFoodIntake).toBeNull();
      expect(iron.evaluatedSupplementalIntake).toBe(0);
      expect(iron.delta).toBeNull();
      expect(iron.deltaPct).toBeNull();
      expect(iron.status).toBe("no_data");
      expect(iron.guidanceKey).toBeNull();

      const vitDOnlyDay = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        appSignals: {
          dailyLogs: [
            ...PRIOR_HIGH_UL_LOGS,
            buildSupplementOnlyLog("2026-12-10", { vitamin_d: 25 }),
          ],
        },
      });
      expect(vitDOnlyDay.todayHasMicroData).toBe(true);
      expect(findMicro(vitDOnlyDay, "vitamin_d").status).not.toBe("no_data");
      expect(findMicro(vitDOnlyDay, "iron").status).toBe("no_data");
      expect(vitDOnlyDay.interactions).toEqual([]);
    });

    it("flags past underlogged days while sparing today, unlogged, water-only, and supplement-only days", () => {
      expect(computeMinPlausibleDayCalories(1200)).toBe(500);
      expect(computeMinPlausibleDayCalories(2000)).toBe(800);
      expect(computeMinPlausibleDayCalories(3200)).toBe(900);
      expect(computeMinPlausibleDayCalories(0)).toBe(700);

      const tinyPastMeal = buildLog("2026-12-08", { mealsCount: 1, foodMealsCount: 1, calories: 220 });
      const adequatePast = buildLog("2026-12-09", { mealsCount: 3, foodMealsCount: 3, calories: 1850 });
      const tinyToday = buildLog("2026-12-10", { mealsCount: 1, foodMealsCount: 1, calories: 220 });
      const suppOnlyPast = buildSupplementOnlyLog("2026-12-07", { vitamin_d: 25 });
      const waterOnlyPast = buildWaterOnlyLog({ date: "2026-12-06", waterMl: 1800 });

      expect(isDayUnderlogged({ date: "2026-12-08", referenceTodayIso: "2026-12-10", dayLog: tinyPastMeal, dailyTargetKcal: 2200 })).toBe(true);
      expect(isDayUnderlogged({ date: "2026-12-10", referenceTodayIso: "2026-12-10", dayLog: tinyToday, dailyTargetKcal: 2200 })).toBe(false);
      expect(isDayUnderlogged({ date: "2026-12-07", referenceTodayIso: "2026-12-10", dayLog: suppOnlyPast, dailyTargetKcal: 2200 })).toBe(false);
      expect(isDayUnderlogged({ date: "2026-12-06", referenceTodayIso: "2026-12-10", dayLog: waterOnlyPast, dailyTargetKcal: 2200 })).toBe(false);
      expect(isDayUnderlogged({ date: "2026-12-05", referenceTodayIso: "2026-12-10", dayLog: undefined, dailyTargetKcal: 2200 })).toBe(false);

      const state = createDefaultNutritionSystemState(
        { sex: "male", age: 30, weightKg: 75 },
        "2026-12-10",
        "recommended",
      );
      const logs = [waterOnlyPast, suppOnlyPast, tinyPastMeal, adequatePast, tinyToday];

      const pastAnalysis = analyzeMicronutrients({ state, isoDate: "2026-12-08", referenceTodayIso: "2026-12-10", appSignals: { dailyLogs: logs } });
      expect(pastAnalysis.isSelectedDayUnderlogged).toBe(true);
      expect(pastAnalysis.selectedDayCalories).toBe(220);
      expect(pastAnalysis.underloggedWindowDates).toEqual(["2026-12-08"]);

      const todayAnalysis = analyzeMicronutrients({ state, isoDate: "2026-12-10", referenceTodayIso: "2026-12-10", appSignals: { dailyLogs: logs } });
      expect(todayAnalysis.isSelectedDayUnderlogged).toBe(false);
      expect(todayAnalysis.underloggedWindowDates).toEqual(["2026-12-08"]);

      const adequateAnalysis = analyzeMicronutrients({ state, isoDate: "2026-12-09", referenceTodayIso: "2026-12-10", appSignals: { dailyLogs: logs } });
      expect(adequateAnalysis.isSelectedDayUnderlogged).toBe(false);
      expect(adequateAnalysis.underloggedWindowDates).toEqual(["2026-12-08"]);
    });

    it("evaluates strictly from today in selected_day_only mode vs 7-day average in cadence_default mode", () => {
      const state = createDefaultNutritionSystemState(
        { sex: "male", age: 30, weightKg: 75, heightCm: 178 },
        "2026-12-10",
        "recommended",
      );
      const priorDays = [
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
          coLoggedNutrientPairs: { iron_calcium: true },
        }),
      );
      const todayLow = buildLog("2026-12-10", {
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
      const dailyLogs = [...priorDays, todayLow];

      const hub = analyzeMicronutrients({ state, isoDate: "2026-12-10", appSignals: { dailyLogs } });
      expect(hub.evaluationMode).toBe("cadence_default");
      expect(findMicro(hub, "vitamin_d").evaluatedIntake).toBeGreaterThan(18);
      expect(findMicro(hub, "vitamin_d").evaluatedIntake).toBe(findMicro(hub, "vitamin_d").weeklyAverageIntake);
      expect(findMicro(hub, "iron").evaluatedIntake).toBeGreaterThan(13);
      expect(findMicro(hub, "calcium").evaluatedIntake).toBeGreaterThan(950);
      expect(hub.interactions.some((ix) => ix.id === "iron_inhibitors_timing")).toBe(true);

      const advisor = analyzeMicronutrients({
        state,
        isoDate: "2026-12-10",
        appSignals: { dailyLogs },
        evaluationMode: "selected_day_only",
      });
      expect(advisor.evaluationMode).toBe("selected_day_only");
      expect(findMicro(advisor, "vitamin_d").evaluatedIntake).toBeCloseTo(0.5, 2);
      expect(findMicro(advisor, "vitamin_d").evaluatedIntake).toBe(findMicro(advisor, "vitamin_d").todayIntake);
      expect(findMicro(advisor, "iron").evaluatedIntake).toBeCloseTo(1, 2);
      expect(findMicro(advisor, "calcium").evaluatedIntake).toBeCloseTo(80, 2);
      expect(findMicro(advisor, "vitamin_d").status).toBe("critical_low");
      expect(advisor.interactions.some((ix) => ix.id === "iron_inhibitors_timing")).toBe(false);
    });
  });
});
