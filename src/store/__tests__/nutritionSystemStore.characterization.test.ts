import Storage from "@/src/storage";
import { _queryClient } from "@/src/query/QueryProvider";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "../nutritionSystemStore";

jest.mock("@/src/storage", () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn((key: string) => store.get(key)),
      setItem: jest.fn((key: string, value: string) => {
        store.set(key, value);
      }),
      removeItem: jest.fn((key: string) => {
        store.delete(key);
      }),
      __clear: () => store.clear(),
    },
  };
});

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    setQueryData: jest.fn(),
  },
}));

const FIXED_ISO = "2026-12-15T10:00:00.000Z";

describe("nutritionSystemStore characterization", () => {
  const mockedStorage = Storage as unknown as {
    getItem: jest.Mock;
    setItem: jest.Mock;
    removeItem: jest.Mock;
    __clear: () => void;
  };
  const mockedSetQueryData = _queryClient.setQueryData as jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(FIXED_ISO));
    mockedStorage.__clear();
    mockedStorage.setItem(
      "USER",
      JSON.stringify({
        weight: 74,
        height: 178,
        age: 30,
        gender: "male",
        nutritionalNeed: { calories: 2300, protein: 150, fat: 65, carbs: 270 },
      }),
    );
    mockedStorage.setItem.mockClear();
    mockedSetQueryData.mockClear();
    useNutritionSystemStore.getState().resetAll();
    mockedStorage.setItem.mockClear();
    mockedSetQueryData.mockClear();
  });

  afterEach(() => {
    useNutritionSystemStore.getState().flushPersistence();
    jest.useRealTimers();
  });

  it("loads initial state from seed storage, normalizes legacy snapshots, circumferences, and audit log limits", () => {
    mockedStorage.setItem("USER_GENDER", "female");
    mockedStorage.setItem("USER_AGE", "27");
    mockedStorage.setItem("USER_HEIGHT", "166");
    mockedStorage.setItem("USER_WEIGHT", "62");
    mockedStorage.setItem("USER_TARGET_GOAL", "cut");
    mockedStorage.setItem("USER_FIXED_ACTIVITY", "very");
    mockedStorage.setItem("USER_BODY_FAT", "21");
    mockedStorage.setItem("NUTRITION_SYSTEM_STATE", "{malformed-json");

    useNutritionSystemStore.setState({ hydrated: false });
    useNutritionSystemStore.getState().hydrate();
    const fromMalformed = useNutritionSystemStore.getState().state;

    expect({
      tier: fromMalformed.systemTier,
      sex: fromMalformed.profile.sex,
      age: fromMalformed.profile.age,
      heightCm: fromMalformed.profile.heightCm,
      weightKg: fromMalformed.profile.weightKg,
      goal: fromMalformed.profile.goal,
      bf: fromMalformed.profile.directBodyFatPct,
      activity: fromMalformed.profile.standardActivityLevel,
    }).toMatchSnapshot("seed_fallback");

    const overflowAudit = Array.from({ length: 35 }, (_, idx) => ({
      id: `a-${idx}`,
      code: `c_${idx}`,
      status: "needs_confirmation" as const,
      precedence: "P1" as const,
      messageKey: `k_${idx}`,
      detail: `d_${idx}`,
      rawText: `r_${idx}`,
      parserVersion: "v1",
      timestamp: FIXED_ISO,
    }));

    mockedStorage.setItem(
      "NUTRITION_SYSTEM_STATE",
      JSON.stringify({
        systemTier: "recommended",
        profile: {
          sex: "male",
          age: 32,
          heightCm: 180,
          weightKg: 82,
          goal: "bulk",
          physiologicalStatus: "pregnant",
          standardActivityLevel: "moderate",
          mealsPerDay: 99,
          mainMealOrder: ["breakfast", 123, "dinner"],
          showDrinkShortcut: false,
          allergies: ["peanuts", 42],
          religiousDietaryRules: ["halal"],
          ingredientBans: [null, "pork"],
          practicalConstraints: ["low_prep"],
          circumferences: {
            neck: [38, 39, 40],
            waist: [84, 86],
            hip: 95,
            chest: [100, 102],
            thigh: 56,
          },
          foodSources: { dietaryPattern: "vegetarian" },
        },
        weeklySchedule: {
          monday: {
            day: "monday",
            hasTraining: true,
            executionLog: { stateTags: ["good_sleep"] },
          },
        },
        progressionMeta: {
          initialTier: "invalid_tier",
          earlySwitchTier: "invalid_tier",
          dismissedNudges: { recommended: 1, advanced: 0 },
        },
        auditLog: overflowAudit,
        semanticParsingEnabled: false,
        scheduleBaselineMode: "rebalanced",
      }),
    );

    useNutritionSystemStore.setState({ hydrated: false });
    useNutritionSystemStore.getState().hydrate();
    const migrated = useNutritionSystemStore.getState().state;

    expect({
      systemTier: migrated.systemTier,
      migratedFromLegacy: migrated.migratedFromLegacy,
      physiologicalStatus: migrated.profile.physiologicalStatus,
      mealsPerDay: migrated.profile.mealsPerDay,
      mainMealOrder: migrated.profile.mainMealOrder,
      showDrinkShortcut: migrated.profile.showDrinkShortcut,
      allergies: migrated.profile.allergies,
      ingredientBans: migrated.profile.ingredientBans,
      circumferences: migrated.profile.circumferences,
      mondayTier: migrated.weeklySchedule.monday.exertionTier,
      mondayHasTraining: migrated.weeklySchedule.monday.hasTraining,
      progressionMeta: migrated.progressionMeta,
      auditLogLength: migrated.auditLog?.length,
      firstAuditId: migrated.auditLog?.[0]?.id,
      semanticParsingEnabled: migrated.semanticParsingEnabled,
      scheduleBaselineMode: migrated.scheduleBaselineMode,
    }).toMatchSnapshot("legacy_migration");
  });

  it("parses complex USDA additionalNutrients, priorities, caffeine, copper scaling, fortified IDs, and malformed water safely", () => {
    mockedStorage.setItem(
      "WATER_INTAKES",
      JSON.stringify([
        { day: "2026-12-15", ml: 500 },
        { day: "2026-12-15", ml: 750 },
        { day: "2026-12-14", ml: 1000 },
        { day: "bad-day", ml: 200 },
      ]),
    );
    mockedStorage.setItem(
      "MEALS",
      JSON.stringify([
        {
          id: "m1",
          day: "2026-12-15",
          mealTime: "lunch",
          food: [
            {
              multiplier: 1,
              energy: 420,
              protein: 32,
              carbohydrate: 40,
              total_fat: 14,
              additionalNutrients: [
                { id: 1057, amount: 120 },
                { id: 1104, amount: 500 },
                { id: 1105, amount: 80 },
                { id: 1106, amount: 220 },
                { id: 1110, amount: 400 },
                { id: 1114, amount: 18 },
                { id: 1177, amount: 100 },
                { id: 1190, amount: 160 },
                { id: 1098, amount: 0.45 },
                { id: 1186, amount: 90 },
                { id: 1242, amount: 3 },
                { id: 1246, amount: 2 },
                { id: 1093, amount: 500 },
              ],
            },
            {
              multiplier: 2,
              energy: 150,
              protein: 5,
              carbohydrate: 20,
              fat: 5,
              retinol: 40,
              additionalNutrients: [{ name_en: "Dietary Folate", value: 30 }],
            },
          ],
        },
        {
          id: "m2-supp",
          day: "2026-12-15",
          mealTime: "supplements",
          food: [
            {
              id: "s1",
              source: "supplement",
              multiplier: 1,
              energy: 0,
              protein: 0,
              carbohydrate: 0,
              total_fat: 0,
              vitamin_a: 300,
              folate: 400,
              supplementMeta: {
                nutrientId: "folate",
                enteredDose: 240,
                enteredUnit: "mcg",
                canonicalDose: 400,
                canonicalUnit: "mcg",
                syntheticFolicAcidMcg: 240,
              },
            },
          ],
        },
      ]),
    );

    const signals = readAppUsageSignalsFromStorage();
    expect(signals).toMatchSnapshot("usage_signals_complex");

    mockedStorage.setItem("WATER_INTAKES", "{broken");
    mockedStorage.setItem("MEALS", "{broken");
    const brokenSignals = readAppUsageSignalsFromStorage();
    expect(brokenSignals.waterEntriesCount).toBe(0);
    expect(brokenSignals.dailyLogs).toEqual([]);
  });

  it("handles patch classification, semantic audit deduplication, energy/micros sync, calibration, and queued persistence coalescing", () => {
    const store = useNutritionSystemStore.getState();
    const p0 = store.plan;

    store.updateProfile({
      allergies: ["dairy"],
      foodSources: {
        ...store.state.profile.foodSources,
        notes: "add milk",
      },
    });
    const afterConflict = useNutritionSystemStore.getState();
    const firstConflictCount = afterConflict.state.auditLog?.length ?? 0;
    expect(firstConflictCount).toBeGreaterThan(0);

    // Updating the same conflict note via execution log deduplicates against existing audit entries
    store.updateDayExecutionLog("monday", {
      adjustmentNotes: "add milk",
      mealTimingNotes: "late dinner",
      headachesOrSymptoms: "none",
      caffeineTiming: "morning",
    });
    expect(useNutritionSystemStore.getState().state.auditLog?.length).toBe(
      firstConflictCount,
    );

    // Execution log menstrual phase updates micros only
    const beforeMenstrual = useNutritionSystemStore.getState().plan;
    store.updateDayExecutionLog("tuesday", { menstrualCyclePhase: "menstrual" });
    const afterMenstrual = useNutritionSystemStore.getState().plan;
    expect(afterMenstrual.energy).toBe(beforeMenstrual.energy);
    expect(afterMenstrual.macros).toBe(beforeMenstrual.macros);
    expect(afterMenstrual.micronutrients).not.toBe(beforeMenstrual.micronutrients);

    // Execution log adherenceStatus updates energy/macros/micros/calibration while keeping standard/bodyComp
    store.updateDayExecutionLog("monday", { adherenceStatus: "adjusted" });
    const afterAdh = useNutritionSystemStore.getState().plan;
    expect(afterAdh.bodyComposition).toBe(afterMenstrual.bodyComposition);
    expect(afterAdh.standard).toBe(afterMenstrual.standard);
    expect(afterAdh.energy).not.toBe(afterMenstrual.energy);

    // toggleDayStateTag with menstrual_shift updates micros only
    store.toggleDayStateTag("wednesday", "menstrual_shift");
    const afterToggle = useNutritionSystemStore.getState().plan;
    expect(afterToggle.energy).toBe(afterAdh.energy);
    expect(afterToggle.micronutrients).not.toBe(afterAdh.micronutrients);

    // Pure metadata preserves plan reference
    store.updateProfile({ visualAssessmentNotes: "updated note" });
    expect(useNutritionSystemStore.getState().plan).toBe(afterToggle);

    // Calibration update with manual calorie adjustment recomputes macros/standard/recommended/calibration
    store.updateCalibration({ manualCalorieAdjustmentKcal: 150 });
    const afterCal = useNutritionSystemStore.getState().plan;
    expect(afterCal.energy).toBe(afterToggle.energy);
    expect(afterCal.standard.targetCalories).not.toBe(
      p0.standard.targetCalories,
    );

    // Check-in add/remove & review date
    store.addCheckIn({
      date: "2026-12-10",
      morningWeightKg: 74,
      waistCm: 84,
      caloriesLogged: 2300,
      adherencePct: 90,
      fastedMorningWeighIn: true,
      hydrationConsistent: true,
      sleepHours: 7.5,
      hasSymptomsOrDisruption: false,
    });
    const ciId = useNutritionSystemStore.getState().state.checkIns[0].id;
    store.markComprehensiveReviewDone();
    expect(
      useNutritionSystemStore.getState().state.calibration
        .lastComprehensiveReviewDate,
    ).toBe("2026-12-15");
    store.removeCheckIn(ciId);
    expect(useNutritionSystemStore.getState().state.checkIns).toHaveLength(0);

    // Mode toggles
    store.setScheduleBaselineMode("rebalanced");
    expect(useNutritionSystemStore.getState().state.scheduleBaselineMode).toBe(
      "rebalanced",
    );
    store.setSemanticParsingEnabled(false);
    expect(
      useNutritionSystemStore.getState().state.semanticParsingEnabled,
    ).toBe(false);

    // Debounced coalescing + writeIfChanged idempotency
    mockedStorage.setItem.mockClear();
    mockedSetQueryData.mockClear();
    store.updateProfile({ age: 31 });
    store.updateProfile({ age: 32 });
    store.updateProfile({ age: 33 });
    expect(mockedStorage.setItem).not.toHaveBeenCalled();

    jest.advanceTimersByTime(349);
    expect(mockedStorage.setItem).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    const ageWrites = mockedStorage.setItem.mock.calls.filter(
      ([k]) => k === "USER_AGE",
    );
    expect(ageWrites).toEqual([["USER_AGE", "33"]]);

    // Immediate flush of identical state performs zero duplicate writes
    mockedStorage.setItem.mockClear();
    store.flushPersistence();
    expect(mockedStorage.setItem).not.toHaveBeenCalled();
  });
});
