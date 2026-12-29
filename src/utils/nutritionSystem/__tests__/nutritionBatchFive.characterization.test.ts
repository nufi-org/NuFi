import {
  areTier1RequiredFieldsComplete,
  areTier2RequiredFieldsComplete,
  computeBodyComposition,
  computeCalibration,
  computeEnergyExpenditure,
  computeFatBreakdown,
  computeFiberTarget,
  computeIntegratedNutritionPlan,
  computeMacrosAndFiber,
  computeProteinReferenceMass,
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
  distributeAcrossMeals,
  evaluateDataStability,
  evaluateNutritionCapabilities,
  evaluateTierFieldCompleteness,
  indexUsageDates,
  normalizeMealItemSource,
  isPureMicronutrientSupplement,
  isSupplementFoodEntry,
  buildSupplementMealFoodItem,
  convertSupplementDoseToCanonical,
  summarizeWeeklyScheduleState,
} from "../index";
import {
  diffCalendarDays,
  diffCalendarWeeksFloor,
  getLocalTodayMidnightMs,
  isValidIsoDayString,
  parseIsoDayMs,
  parseIsoMs,
} from "../dayReference";
import type { SupplementUnit } from "@/src/data/genericSupplements";
import type { CalibrationCheckIn } from "@/src/types/nutritionSystem";
import type { DailyTrackedNutritionTotals } from "../capabilities";

const buildCalibrationCheckIns = (
  dates: readonly string[],
  overrides: Partial<CalibrationCheckIn> = {},
): CalibrationCheckIn[] =>
  dates.map((date, idx) => ({
    id: `ci-${idx}`,
    date,
    morningWeightKg: Number((80 - idx * 0.08).toFixed(2)),
    waistCm: idx === 0 ? 86 : idx === dates.length - 1 ? 84.5 : null,
    caloriesLogged: 2150,
    adherencePct: 92,
    fastedMorningWeighIn: true,
    hydrationConsistent: true,
    sleepHours: 7.5,
    hasSymptomsOrDisruption: false,
    ...overrides,
  }));

function buildBatchFiveDates(): string[] {
  return Array.from({ length: 16 }, (_, i) => {
    const d = new Date(2026, 10, 1 + i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  });
}

function assertUnstableStabilityBlockers() {
  const unstable = evaluateDataStability(
    buildCalibrationCheckIns(["2026-11-01", "2026-11-02"], {
      adherencePct: 50,
      fastedMorningWeighIn: false,
      hydrationConsistent: false,
      sleepHours: 5.5,
      waistCm: null,
    }),
    [],
  );
  expect(unstable.isStable).toBe(false);
  expect(unstable.blockerKeys).toHaveLength(6);
}

function buildAdjustedScheduleSummary(
  state: ReturnType<typeof createDefaultNutritionSystemState>,
) {
  state.weeklySchedule.monday = createDefaultDayScheduleEntry("monday", {
    executionLog: {
      ...createDefaultDayScheduleEntry("monday").executionLog,
      adherenceStatus: "adjusted",
      stateTags: ["high_stress"],
      adjustmentNotes: "Travel day",
    },
  });
  return summarizeWeeklyScheduleState(state.weeklySchedule);
}

function assertAdjustedScheduleSummary(
  summary: ReturnType<typeof summarizeWeeklyScheduleState>,
) {
  expect(summary.adherenceCounts.adjusted).toBe(1);
  expect(summary.tagCounts.high_stress).toBe(1);
  expect(summary.notesDaysCount).toBe(1);
}

describe("Batch 5 baseline & behavioral characterization", () => {
  it("preserves calibration stability blockers, shift exclusion, and goal adjustment outputs", () => {
    const state = createDefaultNutritionSystemState(
      {
        sex: "male",
        age: 30,
        heightCm: 178,
        weightKg: 80,
        goal: "cut",
        goalPace: "moderate",
        directBodyFatPct: 18,
        bodyFatMethod: "direct",
      },
      "2026-11-01",
      "advanced",
    );
    const bodyComp = computeBodyComposition(state.profile);
    const energy = computeEnergyExpenditure(
      state.profile,
      bodyComp,
      state.weeklySchedule,
    );
    const macros = computeMacrosAndFiber(
      state.profile,
      bodyComp,
      energy,
      state.weeklySchedule,
      state.calibration,
    );

    const dates = buildBatchFiveDates();
    const stableCheckIns = buildCalibrationCheckIns(dates);
    const stableResult = computeCalibration(
      state.profile,
      energy,
      macros,
      stableCheckIns,
      state.calibration,
      "2026-11-16",
    );

    expect(stableResult.excludedShiftDays).toBe(6);
    expect(stableResult.analyzableDays).toBe(10);
    expect(stableResult.stability.isStable).toBe(true);
    expect(stableResult.trueTdeeReady).toBe(true);
    expect(stableResult.trueTdeeKcal).toBeGreaterThan(2400);

    assertUnstableStabilityBlockers();

    const scheduleSummary = buildAdjustedScheduleSummary(state);
    assertAdjustedScheduleSummary(scheduleSummary);
  });

  it("preserves macro, protein basis, fat breakdown, fiber target, and meal distributions", () => {
    const state = createDefaultNutritionSystemState(
      {
        sex: "female",
        age: 29,
        heightCm: 166,
        weightKg: 82,
        goal: "cut",
        goalPace: "moderate",
        mealsPerDay: 4,
        directBodyFatPct: 36,
        bodyFatMethod: "direct",
      },
      "2026-12-01",
      "advanced",
    );
    const bodyComp = computeBodyComposition(state.profile);
    const refMass = computeProteinReferenceMass(state.profile, bodyComp);
    expect(refMass.basis).toBe("adjusted_target_mass");

    const fat = computeFatBreakdown(1800, refMass.massKg, "cut");
    const fiber = computeFiberTarget("female", 1800);
    expect(fat.totalKcal).toBe(fat.totalGrams * 9);
    expect(fiber.targetGrams).toBe(25);

    const energy = computeEnergyExpenditure(
      state.profile,
      bodyComp,
      state.weeklySchedule,
    );
    const macros = computeMacrosAndFiber(
      state.profile,
      bodyComp,
      energy,
      state.weeklySchedule,
      state.calibration,
      { rebalanceWeek: true },
    );

    const sat = macros.days.saturday;
    expect(sat.meals).toHaveLength(4);
    expect(sat.meals.reduce((s, m) => s + m.proteinGrams, 0)).toBe(sat.proteinGrams);
    expect(sat.meals.reduce((s, m) => s + m.fatGrams, 0)).toBe(sat.fatGrams);
    expect(sat.meals.reduce((s, m) => s + m.carbsGrams, 0)).toBe(sat.carbsGrams);
    expect(sat.meals.reduce((s, m) => s + m.fiberGrams, 0)).toBe(sat.fiberGrams);
  });

  it("preserves supplement conversion, food/supplement classification, and meal item fields", () => {
    const copper = convertSupplementDoseToCanonical({
      nutrientId: "copper",
      amount: 1,
      unit: "mg",
    });
    expect(copper.canonicalUnit).toBe("mcg");
    expect(copper.canonicalAmount).toBe(1000);

    const built = buildSupplementMealFoodItem({
      id: "fixed-copper-1",
      name: "Copper Chelate",
      nutrientId: "copper",
      amount: 900,
      unit: "mcg",
    });
    expect(built.id).toBe("fixed-copper-1");
    expect(built.copper).toBe(900);
    expect(built.additionalNutrients).toEqual([
      { id: 1098, name_en: "Copper Chelate", amount: 0.9 },
    ]);
    expect(normalizeMealItemSource(built)).toBe("supplement");
    expect(isSupplementFoodEntry(built)).toBe(true);
    expect(isPureMicronutrientSupplement(built)).toBe(true);
    expect(
      isPureMicronutrientSupplement({ source: "supplement", energy: 120, protein: 20 }),
    ).toBe(false);
  });

  it("preserves capability evaluation, tier completeness, and adherence filtering", () => {
    const state = createDefaultNutritionSystemState(
      { healthStatusConfirmed: true, weightKg: 76, heightCm: 178, age: 30 },
      "2026-12-01",
      "standard",
    );
    const bodyComp = computeBodyComposition(state.profile);
    expect(areTier1RequiredFieldsComplete(state.profile)).toBe(true);
    expect(areTier2RequiredFieldsComplete(state.profile, bodyComp)).toBe(false);

    const plan = computeIntegratedNutritionPlan(state, "2026-12-08");
    const std = plan.standard;

    const logs: DailyTrackedNutritionTotals[] = [
      {
        date: "not-an-iso-date",
        mealsCount: 3,
        calories: std.targetCalories,
        proteinGrams: std.proteinGrams,
        carbsGrams: std.carbsGrams,
        fatGrams: std.fatGrams,
        waterMl: 2800,
        hasMicronutrientData: false,
        micronutrientTotals: {},
      },
      {
        date: "2026-12-02",
        mealsCount: 3,
        calories: std.targetCalories,
        proteinGrams: std.proteinGrams,
        carbsGrams: std.carbsGrams,
        fatGrams: std.fatGrams,
        waterMl: 2800,
        hasMicronutrientData: false,
        micronutrientTotals: {},
      },
    ];
    const capResult = evaluateNutritionCapabilities(state, plan, "2026-12-08", {
      dailyLogs: logs,
    });
    expect(capResult.daysActive).toBe(7);
    expect(capResult.adherence.trackedDaysCount).toBe(1);
    expect(capResult.adherence.adherentDaysCount).toBe(1);
  });

  it("enforces local-midnight & DST-safe day diffs across spring-forward and fall-back boundaries", () => {
    expect(isValidIsoDayString("2026-02-28")).toBe(true);
    expect(isValidIsoDayString("2026-02-30")).toBe(false);
    expect(isValidIsoDayString("not-iso")).toBe(false);

    const todayMs = getLocalTodayMidnightMs();
    expect(parseIsoDayMs("2026-02-30", todayMs)).toBe(todayMs);
    expect(parseIsoMs("2026-03-07", todayMs)).toBe(parseIsoDayMs("2026-03-07", todayMs));

    const springStart = parseIsoDayMs("2026-03-07");
    const springEnd = parseIsoDayMs("2026-03-09");
    expect(diffCalendarDays(springStart, springEnd)).toBe(2);

    const fallStart = parseIsoDayMs("2026-10-31");
    const fallEnd = parseIsoDayMs("2026-11-02");
    expect(diffCalendarDays(fallStart, fallEnd)).toBe(2);
    expect(diffCalendarWeeksFloor(fallStart, parseIsoDayMs("2026-11-29"))).toBe(4);
  });

  it("enforces explicit invalid_unit and out_of_range conversion statuses on UnitConversionSpec", () => {
    const unsupportedIu = convertSupplementDoseToCanonical({
      nutrientId: "magnesium",
      amount: 200,
      unit: "IU",
    });
    expect(unsupportedIu.conversionStatus).toBe("invalid_unit");
    expect(unsupportedIu.canonicalAmount).toBe(0);
    expect(unsupportedIu.ulExceeded).toBe(false);

    const unknownUnit = convertSupplementDoseToCanonical({
      nutrientId: "vitamin_c",
      amount: 500,
      unit: "grams" as unknown as SupplementUnit,
    });
    expect(unknownUnit.conversionStatus).toBe("invalid_unit");
    expect(unknownUnit.canonicalAmount).toBe(0);

    const zeroDose = convertSupplementDoseToCanonical({
      nutrientId: "vitamin_c",
      amount: 0,
      unit: "mg",
    });
    expect(zeroDose.conversionStatus).toBe("out_of_range");
    expect(zeroDose.canonicalAmount).toBe(0);

    const negativeDose = convertSupplementDoseToCanonical({
      nutrientId: "vitamin_c",
      amount: -50,
      unit: "mg",
    });
    expect(negativeDose.conversionStatus).toBe("out_of_range");

    const excessiveDose = convertSupplementDoseToCanonical({
      nutrientId: "vitamin_c",
      amount: 5_000_000,
      unit: "mg",
    });
    expect(excessiveDose.conversionStatus).toBe("out_of_range");
    expect(excessiveDose.canonicalAmount).toBe(0);

    const validDose = convertSupplementDoseToCanonical({
      nutrientId: "vitamin_c",
      amount: 500,
      unit: "mg",
    });
    expect(validDose.conversionStatus).toBe("ok");
    expect(validDose.canonicalAmount).toBe(500);
  });

  it("guarantees exact sum conservation across meal distributions regardless of meal count or workout timing", () => {
    const timings = ["none", "morning", "midday", "afternoon", "evening"] as const;
    for (const mealsPerDay of [1, 2, 3, 4, 5, 6]) {
      for (const workoutTiming of timings) {
        const slices = distributeAcrossMeals({
          mealsPerDay,
          proteinGrams: 173,
          fatGrams: 59,
          carbsGrams: 263,
          fiberGrams: 31,
          hasTraining: workoutTiming !== "none",
          workoutTiming,
        });
        expect(slices).toHaveLength(mealsPerDay);
        expect(slices.reduce((s, m) => s + m.proteinGrams, 0)).toBe(173);
        expect(slices.reduce((s, m) => s + m.fatGrams, 0)).toBe(59);
        expect(slices.reduce((s, m) => s + m.carbsGrams, 0)).toBe(263);
        expect(slices.reduce((s, m) => s + m.fiberGrams, 0)).toBe(31);
        for (const slice of slices) {
          expect(slice.proteinGrams).toBeGreaterThanOrEqual(0);
          expect(slice.fatGrams).toBeGreaterThanOrEqual(0);
          expect(slice.carbsGrams).toBeGreaterThanOrEqual(0);
          expect(slice.fiberGrams).toBeGreaterThanOrEqual(0);
          expect(slice.kcal).toBe(
            slice.proteinGrams * 4 + slice.carbsGrams * 4 + slice.fatGrams * 9,
          );
        }
      }
    }
  });

  it("filters invalid calendar dates during indexUsageDates and shares unified tier gates", () => {
    const state = createDefaultNutritionSystemState(
      { healthStatusConfirmed: true, bodyFatMethod: "direct", directBodyFatPct: 16 },
      "2026-12-01",
      "recommended",
    );
    const bodyComp = computeBodyComposition(state.profile);
    expect(evaluateTierFieldCompleteness(state.profile, bodyComp)).toEqual({
      tier1FieldsComplete: true,
      tier2FieldsComplete: true,
    });

    const indexed = indexUsageDates(
      [
        {
          date: "2026-02-30",
          mealsCount: 3,
          calories: 2000,
          proteinGrams: 120,
          carbsGrams: 200,
          fatGrams: 65,
          waterMl: 2000,
          hasMicronutrientData: false,
          micronutrientTotals: {},
        },
        {
          date: "2026-12-02",
          mealsCount: 2,
          calories: 2100,
          proteinGrams: 130,
          carbsGrams: 220,
          fatGrams: 70,
          waterMl: 2200,
          hasMicronutrientData: false,
          micronutrientTotals: {},
        },
      ],
      [],
    );
    expect(indexed.allUsageDates.has("2026-02-30")).toBe(false);
    expect(indexed.allUsageDates.has("2026-12-02")).toBe(true);
  });
});

