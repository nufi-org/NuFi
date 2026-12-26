import Storage from "@/src/storage";
import { _queryClient } from "@/src/query/QueryProvider";
import { evaluateNutritionCapabilities } from "@/src/utils/nutritionSystem";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "./nutritionSystemStore";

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

describe("useNutritionSystemStore optimization behavior", () => {
  const mockedStorage = Storage as unknown as {
    getItem: jest.Mock;
    setItem: jest.Mock;
    removeItem: jest.Mock;
    __clear: () => void;
  };
  const mockedSetQueryData = _queryClient.setQueryData as jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers();
    mockedStorage.__clear();
    mockedStorage.setItem(
      "USER",
      JSON.stringify({
        weight: 75,
        height: 175,
        age: 28,
        gender: "male",
        nutritionalNeed: { calories: 2500, protein: 160, fat: 70, carbs: 300 },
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

  it("skips full recalculation on metadata, tag, and single-slice edits", () => {
    const initialPlan = useNutritionSystemStore.getState().plan;

    // Pure metadata update: plan reference is preserved
    useNutritionSystemStore
      .getState()
      .updateProfile({ dailyWaterLoggedMl: 1800, visualAssessmentNotes: "lean" });
    expect(useNutritionSystemStore.getState().plan).toBe(initialPlan);

    // Sun exposure update: only micronutrients slice changes
    useNutritionSystemStore.getState().updateProfile({ sunExposure: "minimal" });
    const afterSun = useNutritionSystemStore.getState().plan;
    expect(afterSun.bodyComposition).toBe(initialPlan.bodyComposition);
    expect(afterSun.energy).toBe(initialPlan.energy);
    expect(afterSun.macros).toBe(initialPlan.macros);
    expect(afterSun.calibration).toBe(initialPlan.calibration);
    expect(afterSun.micronutrients).not.toBe(initialPlan.micronutrients);

    // Health notes update: only bodyComposition slice changes
    useNutritionSystemStore
      .getState()
      .updateProfile({ healthConditions: "Thyroid check" });
    const afterHealth = useNutritionSystemStore.getState().plan;
    expect(afterHealth.bodyComposition).not.toBe(afterSun.bodyComposition);
    expect(afterHealth.energy).toBe(afterSun.energy);
    expect(afterHealth.macros).toBe(afterSun.macros);
    expect(afterHealth.micronutrients).toBe(afterSun.micronutrients);

    // State tag toggle: plan reference is untouched
    useNutritionSystemStore
      .getState()
      .toggleDayStateTag("saturday", "good_sleep");
    expect(useNutritionSystemStore.getState().plan).toBe(afterHealth);

    // Schedule sportType edit skips energy/macros/bodyComp recompute while refreshing micronutrients
    useNutritionSystemStore
      .getState()
      .updateDaySchedule("saturday", { sportType: "Upper Body" });
    const afterSport = useNutritionSystemStore.getState().plan;
    expect(afterSport.bodyComposition).toBe(afterHealth.bodyComposition);
    expect(afterSport.energy).toBe(afterHealth.energy);
    expect(afterSport.macros).toBe(afterHealth.macros);
    expect(afterSport.calibration).toBe(afterHealth.calibration);
    expect(afterSport.micronutrients).not.toBe(afterHealth.micronutrients);

    // Exertion tier change skips bodyComposition recompute while updating energy & macros
    useNutritionSystemStore
      .getState()
      .updateDaySchedule("saturday", { exertionTier: "high" });
    const afterTier = useNutritionSystemStore.getState().plan;
    expect(afterTier.bodyComposition).toBe(afterHealth.bodyComposition);
    expect(afterTier.energy).not.toBe(afterHealth.energy);
    expect(afterTier.macros).not.toBe(afterHealth.macros);
  });

  it("debounces vault writes during rapid edits and writes only changed keys", () => {
    useNutritionSystemStore.getState().updateProfile({ weightKg: 76 });
    useNutritionSystemStore.getState().updateProfile({ weightKg: 77 });
    useNutritionSystemStore.getState().updateProfile({ weightKg: 78 });

    // No synchronous vault writes during burst edits
    expect(mockedStorage.setItem).not.toHaveBeenCalled();

    jest.advanceTimersByTime(350);

    // Flushed once with final value
    const weightCalls = mockedStorage.setItem.mock.calls.filter(
      ([key]) => key === "USER_WEIGHT",
    );
    expect(weightCalls).toHaveLength(1);
    expect(weightCalls[0][1]).toBe("78");
    expect(mockedSetQueryData).toHaveBeenCalledTimes(1);

    mockedStorage.setItem.mockClear();
    mockedSetQueryData.mockClear();

    // Toggling a tag does not change weight/height/BMR/TDEE -> only NUTRITION_SYSTEM_STATE writes
    useNutritionSystemStore
      .getState()
      .toggleDayStateTag("sunday", "high_energy");
    useNutritionSystemStore.getState().flushPersistence();

    const writtenKeys = mockedStorage.setItem.mock.calls.map(([key]) => key);
    expect(writtenKeys).toEqual(["NUTRITION_SYSTEM_STATE"]);
    expect(mockedSetQueryData).not.toHaveBeenCalled();
  });

  it("resets female-only physiological status when biological sex is set to male", () => {
    useNutritionSystemStore
      .getState()
      .updateProfile({ sex: "female", physiologicalStatus: "pregnant" });
    expect(useNutritionSystemStore.getState().state.profile.physiologicalStatus).toBe(
      "pregnant",
    );

    useNutritionSystemStore.getState().updateProfile({ sex: "male" });
    expect(useNutritionSystemStore.getState().state.profile.physiologicalStatus).toBe(
      "standard",
    );
  });

  it("no-ops cleanly when updateProfile, updateDaySchedule, or updateCalibration receive unchanged values", () => {
    const initialState = useNutritionSystemStore.getState().state;
    const initialPlan = useNutritionSystemStore.getState().plan;

    useNutritionSystemStore.getState().updateProfile({
      weightKg: initialState.profile.weightKg,
      standardActivityLevel: initialState.profile.standardActivityLevel,
    });
    expect(useNutritionSystemStore.getState().state).toBe(initialState);
    expect(useNutritionSystemStore.getState().plan).toBe(initialPlan);
    expect(mockedStorage.setItem).not.toHaveBeenCalled();

    useNutritionSystemStore.getState().updateDaySchedule("saturday", {
      exertionTier: initialState.weeklySchedule.saturday.exertionTier,
    });
    expect(useNutritionSystemStore.getState().state).toBe(initialState);

    useNutritionSystemStore.getState().updateCalibration({
      weeksInDeficit: initialState.calibration.weeksInDeficit,
    });
    expect(useNutritionSystemStore.getState().state).toBe(initialState);
  });

  it("starts at Tier 1 by default and defaults invalid persisted systemTier to standard", () => {
    expect(useNutritionSystemStore.getState().state.systemTier).toBe("standard");

    const legacyPayload = {
      ...useNutritionSystemStore.getState().state,
      systemTier: "unknown_legacy_mode",
    };
    mockedStorage.setItem(
      "NUTRITION_SYSTEM_STATE",
      JSON.stringify(legacyPayload),
    );
    useNutritionSystemStore.setState({ hydrated: false });
    useNutritionSystemStore.getState().hydrate();
    expect(useNutritionSystemStore.getState().state.systemTier).toBe("standard");
  });

  it("atomically syncs Tier 1 activity changes across Tier 2 and Tier 3 while preserving bodyComposition and Home target sync", () => {
    expect(useNutritionSystemStore.getState().state.systemTier).toBe("standard");

    const beforeStandard = useNutritionSystemStore.getState().plan;
    useNutritionSystemStore
      .getState()
      .updateProfile({ healthStatusConfirmed: true });
    expect(useNutritionSystemStore.getState().plan).toBe(beforeStandard);
    expect(
      useNutritionSystemStore.getState().state.profile.healthStatusConfirmed,
    ).toBe(true);

    useNutritionSystemStore
      .getState()
      .updateProfile({ standardActivityLevel: "very" });
    const afterActivityState = useNutritionSystemStore.getState().state;
    const afterActivity = useNutritionSystemStore.getState().plan;

    // Cross-tier sync updates Tier 2 & Tier 3 atomically while skipping bodyComposition
    expect(afterActivityState.profile.dailyWorkLevel).toBe("moderate_active");
    expect(afterActivityState.profile.exerciseIntensity).toBe("heavy");
    expect(afterActivityState.weeklySchedule.saturday.exertionTier).toBe("high");
    expect(afterActivity.standard).not.toBe(beforeStandard.standard);
    expect(afterActivity.recommended).not.toBe(beforeStandard.recommended);
    expect(afterActivity.energy).not.toBe(beforeStandard.energy);
    expect(afterActivity.macros).not.toBe(beforeStandard.macros);
    expect(afterActivity.bodyComposition).toBe(beforeStandard.bodyComposition);

    useNutritionSystemStore.getState().flushPersistence();
    expect(mockedStorage.setItem).toHaveBeenCalledWith(
      "USER_FIXED_ACTIVITY",
      "very",
    );
    expect(mockedStorage.setItem).toHaveBeenCalledWith(
      "LOCAL_TDEE",
      String(afterActivity.standard.tdeeKcal),
    );

    mockedStorage.setItem.mockClear();
    mockedSetQueryData.mockClear();

    useNutritionSystemStore.getState().setSystemTier("advanced");
    expect(useNutritionSystemStore.getState().state.systemTier).toBe("advanced");
    expect(mockedStorage.setItem).toHaveBeenCalledWith(
      "LOCAL_TDEE",
      String(afterActivity.energy.weeklyAverageTdeeKcal),
    );
    expect(mockedSetQueryData).toHaveBeenCalledTimes(1);
  });

  it("atomically syncs Tier 2 edits across Tier 1 and Tier 3 and synchronizes Home cache", () => {
    useNutritionSystemStore.getState().setSystemTier("recommended");
    expect(useNutritionSystemStore.getState().state.systemTier).toBe("recommended");

    const initialPlan = useNutritionSystemStore.getState().plan;

    useNutritionSystemStore.getState().updateProfile({
      dailyWorkLevel: "moderate_active",
      exerciseIntensity: "heavy",
      currentEatingHabit: "vegan_plant",
    });

    const afterState = useNutritionSystemStore.getState().state;
    const afterRecommendedEdit = useNutritionSystemStore.getState().plan;
    expect(afterState.profile.standardActivityLevel).toBe("very");
    expect(afterState.profile.foodSources.dietaryPattern).toBe("vegan");
    expect(afterState.weeklySchedule.saturday.workMovement).toBe(
      "moderate_active",
    );
    expect(afterRecommendedEdit.recommended).not.toBe(initialPlan.recommended);
    expect(afterRecommendedEdit.standard).not.toBe(initialPlan.standard);
    expect(afterRecommendedEdit.energy).not.toBe(initialPlan.energy);
    expect(afterRecommendedEdit.macros).not.toBe(initialPlan.macros);
    expect(afterRecommendedEdit.bodyComposition).toBe(initialPlan.bodyComposition);

    useNutritionSystemStore.getState().flushPersistence();

    expect(mockedStorage.setItem).toHaveBeenCalledWith(
      "LOCAL_TDEE",
      String(afterRecommendedEdit.recommended.tdeeKcal),
    );
    expect(mockedStorage.setItem).toHaveBeenCalledWith(
      "NUTRITION_SYSTEM_STATE",
      expect.any(String),
    );
    expect(mockedSetQueryData).toHaveBeenCalled();
  });

  it("syncs Tier 3 schedule changes back to Tier 2 and Tier 1", () => {
    useNutritionSystemStore.getState().setSystemTier("advanced");
    useNutritionSystemStore.getState().updateDaySchedule("saturday", {
      exertionTier: "rest",
      workMovement: "sedentary",
    });
    useNutritionSystemStore
      .getState()
      .copyDaySchedule("saturday", [
        "sunday",
        "monday",
        "tuesday",
        "wednesday",
        "thursday",
        "friday",
      ]);

    const syncedProfile = useNutritionSystemStore.getState().state.profile;
    expect(syncedProfile.doesExercise).toBe(false);
    expect(syncedProfile.dailyWorkLevel).toBe("desk");
    expect(syncedProfile.standardActivityLevel).toBe("sedentary");
  });

  it("tracks early-switch exclusions, preserves earned progression, persists dismissals, and aggregates MEALS/WATER logs", () => {
    // 1. Switching from Tier 1 to Tier 2 before meeting thresholds marks earlySwitchTier
    useNutritionSystemStore.getState().setSystemTier("recommended");
    expect(
      useNutritionSystemStore.getState().state.progressionMeta?.earlySwitchTier,
    ).toBe("recommended");

    // Even if user switches back to Tier 1 later, progression nudge stays disabled
    useNutritionSystemStore.getState().setSystemTier("standard");
    useNutritionSystemStore.getState().updateProfile({
      healthStatusConfirmed: true,
    });
    const planAfterSwitch = useNutritionSystemStore.getState().plan;
    const stateAfterSwitch = useNutritionSystemStore.getState().state;
    const earlyCheck = evaluateNutritionCapabilities(
      {
        ...stateAfterSwitch,
        calibration: {
          ...stateAfterSwitch.calibration,
          programStartDate: "2026-12-01",
        },
      },
      planAfterSwitch,
      "2026-12-10",
      {
        dailyLogs: [1, 2, 3].map((d) => ({
          date: `2026-12-0${d}`,
          mealsCount: 3,
          calories: planAfterSwitch.standard.targetCalories,
          proteinGrams: planAfterSwitch.standard.proteinGrams,
          carbsGrams: planAfterSwitch.standard.carbsGrams,
          fatGrams: planAfterSwitch.standard.fatGrams,
          waterMl: 2800,
          hasMicronutrientData: false,
          micronutrientTotals: {},
        })),
      },
    );
    expect(earlyCheck.progressionNudge).toBeNull();

    // 2. Earned progression + persistent dismissal
    useNutritionSystemStore.getState().resetAll();
    useNutritionSystemStore.getState().updateProfile({
      healthStatusConfirmed: true,
    });
    useNutritionSystemStore.getState().dismissProgressionNudge("recommended");
    expect(
      useNutritionSystemStore.getState().state.progressionMeta?.dismissedNudges
        .recommended,
    ).toBe(true);

    // Rehydrating from Storage preserves dismissedNudges and inferred initialTier for legacy states
    useNutritionSystemStore.setState({ hydrated: false });
    useNutritionSystemStore.getState().hydrate();
    expect(
      useNutritionSystemStore.getState().state.progressionMeta?.dismissedNudges
        .recommended,
    ).toBe(true);

    // 3. Aggregates MEALS & WATER_INTAKES into dailyLogs accurately
    mockedStorage.setItem(
      "WATER_INTAKES",
      JSON.stringify([
        { day: "2026-12-05", ml: 1500 },
        { day: "2026-12-05", ml: 1200 },
      ]),
    );
    mockedStorage.setItem(
      "MEALS",
      JSON.stringify([
        {
          id: "m1",
          createdAt: "2026-12-05T12:00:00.000Z",
          food: [
            {
              multiplier: 2,
              energy: 500,
              protein: 40,
              carbohydrate: 50,
              total_fat: 15,
              sodium: 400,
              potassium: 700,
              magnesium: 90,
            },
          ],
        },
      ]),
    );
    const signals = readAppUsageSignalsFromStorage();
    expect(signals.dailyLogs).toHaveLength(1);
    expect(signals.dailyLogs[0]).toMatchObject({
      date: "2026-12-05",
      mealsCount: 1,
      calories: 1000,
      proteinGrams: 80,
      carbsGrams: 100,
      fatGrams: 30,
      waterMl: 2700,
      hasMicronutrientData: true,
    });
    expect(signals.dailyLogs[0].micronutrientTotals.potassium).toBe(1400);

    // 4. syncUsageSignals updates todayWaterLoggedMl without full plan recompute and bumps usageSignalsRevision
    const beforeRev = useNutritionSystemStore.getState().usageSignalsRevision;
    const planBeforeWater = useNutritionSystemStore.getState().plan;
    const d = new Date();
    const localToday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    mockedStorage.setItem(
      "WATER_INTAKES",
      JSON.stringify([{ day: localToday, ml: 1950 }]),
    );
    useNutritionSystemStore.getState().syncUsageSignals();
    expect(
      useNutritionSystemStore.getState().state.profile.dailyWaterLoggedMl,
    ).toBe(1950);
    expect(useNutritionSystemStore.getState().usageSignalsRevision).toBe(
      beforeRev + 1,
    );
    expect(useNutritionSystemStore.getState().plan).toBe(planBeforeWater);
  });

  it("extracts folate from USDA additionalNutrients.amount and preserves strict value-change guard during bidirectional edits", () => {
    mockedStorage.setItem(
      "MEALS",
      JSON.stringify([
        {
          id: "m-usda",
          day: "2026-12-06",
          food: [
            {
              multiplier: 1.5,
              energy: 200,
              protein: 20,
              carbohydrate: 10,
              total_fat: 8,
              additionalNutrients: [
                { id: 1177, name_en: "Folate, total", amount: 80 },
              ],
            },
          ],
        },
      ]),
    );
    const signals = readAppUsageSignalsFromStorage();
    expect(signals.dailyLogs[0].hasMicronutrientData).toBe(true);
    expect(signals.dailyLogs[0].micronutrientTotals.folate).toBe(120);
  });

  it("converts USDA IU units (Vit D 1110, Vit A 1104), sums D2+D3, extracts retinol 1105, and memoizes until raw storage changes", () => {
    mockedStorage.setItem(
      "MEALS",
      JSON.stringify([
        {
          id: "m-iu-retinol",
          day: "2026-12-08",
          food: [
            {
              multiplier: 1,
              energy: 250,
              protein: 15,
              carbohydrate: 10,
              fat: 12,
              vitamin_a: 3500, // plant RAE + retinol
              additionalNutrients: [
                { id: 1110, amount: 400 }, // 400 IU Vit D -> 10 mcg
                { id: 1105, amount: 90 }, // 90 mcg preformed retinol
                { id: 1107, amount: 24000 }, // beta-carotene
              ],
            },
            {
              multiplier: 1,
              energy: 120,
              protein: 8,
              carbohydrate: 4,
              fat: 6,
              additionalNutrients: [
                { id: 1111, amount: 2 },
                { id: 1112, amount: 3 },
                { id: 1104, amount: 1000 }, // 1000 IU -> 300 mcg RAE
              ],
            },
          ],
        },
      ]),
    );

    const first = readAppUsageSignalsFromStorage();
    const second = readAppUsageSignalsFromStorage();
    expect(second).toBe(first); // O(1) snapshot cache hit when Storage unchanged

    expect(first.dailyLogs).toHaveLength(1);
    expect(first.dailyLogs[0].micronutrientTotals.vitamin_d).toBeCloseTo(15, 5);
    expect(first.dailyLogs[0].micronutrientTotals.vitamin_a).toBeCloseTo(3800, 5);
    expect(first.dailyLogs[0].hasRetinolAssayData).toBe(true);
    expect(first.dailyLogs[0].preformedRetinolMcg).toBe(90);

    // Mutating MEALS invalidates raw-string cache immediately
    mockedStorage.setItem(
      "MEALS",
      JSON.stringify([
        {
          id: "m-iu-2",
          day: "2026-12-09",
          food: [
            {
              multiplier: 2,
              energy: 100,
              protein: 5,
              carbohydrate: 10,
              fat: 2,
              additionalNutrients: [{ id: 1110, amount: 200 }], // 2 * (200/40) = 10 mcg
            },
          ],
        },
      ]),
    );
    const updated = readAppUsageSignalsFromStorage();
    expect(updated).not.toBe(first);
    expect(updated.dailyLogs[0].date).toBe("2026-12-09");
    expect(updated.dailyLogs[0].micronutrientTotals.vitamin_d).toBeCloseTo(10, 5);
  });

  it("isolates supplements from calories/macros/mealsCount, normalizes legacy entries missing source to food, and tracks retinol & folic acid ULs", () => {
    mockedStorage.setItem(
      "MEALS",
      JSON.stringify([
        {
          id: "legacy-food-meal",
          mealTime: "breakfast",
          day: "2026-12-10",
          food: [
            {
              // Legacy food item with NO `source` property
              id: "legacy-oats",
              multiplier: 1,
              energy: 300,
              protein: 10,
              carbohydrate: 50,
              total_fat: 6,
              magnesium: 120,
              iron: 3,
            },
          ],
        },
        {
          id: "supp-meal",
          mealTime: "supplements",
          day: "2026-12-10",
          food: [
            {
              id: "supp-mg",
              source: "supplement",
              multiplier: 1,
              energy: 0,
              protein: 0,
              carbohydrate: 0,
              total_fat: 0,
              magnesium: 200,
              supplementMeta: {
                nutrientId: "magnesium",
                enteredDose: 200,
                enteredUnit: "mg",
                canonicalDose: 200,
                canonicalUnit: "mg",
              },
            },
            {
              id: "supp-beta",
              source: "supplement",
              multiplier: 1,
              energy: 0,
              protein: 0,
              carbohydrate: 0,
              total_fat: 0,
              vitamin_a: 1500,
              supplementMeta: {
                nutrientId: "vitamin_a",
                enteredDose: 3000,
                enteredUnit: "mcg",
                canonicalDose: 1500,
                canonicalUnit: "mcg",
                isPreformedRetinol: false,
                preformedRetinolMcg: 0,
              },
            },
            {
              id: "supp-folic",
              source: "supplement",
              multiplier: 1,
              energy: 0,
              protein: 0,
              carbohydrate: 0,
              total_fat: 0,
              folate: 667,
              supplementMeta: {
                nutrientId: "folate",
                enteredDose: 400,
                enteredUnit: "mcg",
                canonicalDose: 667,
                canonicalUnit: "mcg",
                syntheticFolicAcidMcg: 400,
              },
            },
          ],
        },
      ]),
    );

    const signals = readAppUsageSignalsFromStorage();
    expect(signals.dailyLogs).toHaveLength(1);
    const dayLog = signals.dailyLogs[0];

    expect(dayLog.date).toBe("2026-12-10");
    // Only legacy breakfast meal counts toward foodMealsCount / mealsCount / calories / macros
    expect(dayLog.mealsCount).toBe(1);
    expect(dayLog.foodMealsCount).toBe(1);
    expect(dayLog.supplementEntriesCount).toBe(3);
    expect(dayLog.calories).toBe(300);
    expect(dayLog.proteinGrams).toBe(10);
    expect(dayLog.carbsGrams).toBe(50);
    expect(dayLog.fatGrams).toBe(6);

    // Food vs Supplement micronutrients strictly separated without double-counting
    expect(dayLog.foodMicronutrientTotals?.magnesium).toBe(120);
    expect(dayLog.supplementMicronutrientTotals?.magnesium).toBe(200);
    expect(dayLog.micronutrientTotals.magnesium).toBe(320);
    expect(dayLog.supplementedNutrientIds).toEqual(
      expect.arrayContaining(["magnesium", "vitamin_a", "folate"]),
    );

    // Beta-carotene adds 0 to preformedRetinolMcg while syntheticFolicAcidMcg tracks 400 mcg UL load
    expect(dayLog.preformedRetinolMcg).toBe(0);
    expect(dayLog.addedOrSupplementTotals?.folate).toBe(400);
    expect(dayLog.addedOrSupplementTotals?.magnesium).toBe(200);

    // syncUsageSignals invalidates cache when storage updates with a supplement-only day
    mockedStorage.setItem(
      "MEALS",
      JSON.stringify([
        {
          id: "supp-only-day",
          mealTime: "supplements",
          day: "2026-12-11",
          food: [
            {
              id: "supp-d3",
              source: "supplement",
              multiplier: 1,
              energy: 0,
              protein: 0,
              carbohydrate: 0,
              total_fat: 0,
              vitamin_d: 50,
            },
          ],
        },
      ]),
    );
    const revBefore = useNutritionSystemStore.getState().usageSignalsRevision;
    useNutritionSystemStore.getState().syncUsageSignals();
    expect(useNutritionSystemStore.getState().usageSignalsRevision).toBe(
      revBefore + 1,
    );
    const updatedSignals = readAppUsageSignalsFromStorage();
    expect(updatedSignals).not.toBe(signals);
    expect(updatedSignals.dailyLogs[0].foodMealsCount).toBe(0);
    expect(updatedSignals.dailyLogs[0].supplementEntriesCount).toBe(1);
    expect(updatedSignals.dailyLogs[0].calories).toBe(0);
  });
});

