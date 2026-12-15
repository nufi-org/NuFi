import Storage from "@/src/storage";
import { _queryClient } from "@/src/query/QueryProvider";
import { useNutritionSystemStore } from "./nutritionSystemStore";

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

    // Schedule text edit skips energy/macros recompute
    useNutritionSystemStore
      .getState()
      .updateDaySchedule("saturday", { sportType: "Upper Body" });
    expect(useNutritionSystemStore.getState().plan).toBe(afterHealth);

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

  it("supports switching between Tier 1 Standard and Tier 3 Advanced with incremental recompute and Home target sync", () => {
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
    const afterActivity = useNutritionSystemStore.getState().plan;
    expect(afterActivity.standard).not.toBe(beforeStandard.standard);
    expect(afterActivity.bodyComposition).toBe(beforeStandard.bodyComposition);
    expect(afterActivity.energy).toBe(beforeStandard.energy);
    expect(afterActivity.macros).toBe(beforeStandard.macros);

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

  it("supports switching to Tier 2 Recommended with isolated recompute and synchronization to Home cache", () => {
    useNutritionSystemStore.getState().setSystemTier("recommended");
    expect(useNutritionSystemStore.getState().state.systemTier).toBe("recommended");

    const initialPlan = useNutritionSystemStore.getState().plan;

    // Updating Tier-2-only profile parameters triggers recommended slice recompute without touching Tier 3 weekly energy/macros
    useNutritionSystemStore.getState().updateProfile({
      dailyWorkLevel: "moderate_active",
      exerciseIntensity: "heavy",
      currentEatingHabit: "high_protein_clean",
    });

    const afterRecommendedEdit = useNutritionSystemStore.getState().plan;
    expect(afterRecommendedEdit.recommended).not.toBe(initialPlan.recommended);
    expect(afterRecommendedEdit.bodyComposition).toBe(initialPlan.bodyComposition);
    expect(afterRecommendedEdit.energy).toBe(initialPlan.energy);
    expect(afterRecommendedEdit.macros).toBe(initialPlan.macros);

    useNutritionSystemStore.getState().flushPersistence();

    // Verify synchronization of recommended targets to storage and queryClient
    expect(mockedStorage.setItem).toHaveBeenCalledWith(
      "LOCAL_TDEE",
      String(afterRecommendedEdit.recommended.targetCalories),
    );
    expect(mockedStorage.setItem).toHaveBeenCalledWith(
      "NUTRITION_SYSTEM_STATE",
      expect.any(String),
    );
    expect(mockedSetQueryData).toHaveBeenCalled();
  });
});
