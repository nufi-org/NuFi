import Storage from "@/src/storage";
import { _queryClient } from "@/src/query/QueryProvider";
import { saveUpdatedUser, type User } from "./useMe";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";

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

describe("saveUpdatedUser bidirectional sync with nutritionSystemStore", () => {
  const mockedStorage = Storage as unknown as {
    getItem: jest.Mock;
    setItem: jest.Mock;
    __clear: () => void;
  };
  const mockedSetQueryData = _queryClient.setQueryData as jest.Mock;

  beforeEach(() => {
    jest.useFakeTimers();
    mockedStorage.__clear();
    const initialUser: User = {
      email: "user@example.com",
      firstName: "Tariq",
      lastName: "Ali",
      weight: 75,
      height: 175,
      age: 28,
      gender: "male",
      nutritionalNeed: { calories: 2600, protein: 140, carbs: 320, fat: 70 },
      weightHistory: [],
    };
    mockedStorage.setItem("USER", JSON.stringify(initialUser));
    mockedStorage.setItem("LOCAL_USERS", JSON.stringify([initialUser]));
    useNutritionSystemStore.getState().resetAll();
    useNutritionSystemStore.getState().flushPersistence();
    mockedStorage.setItem.mockClear();
    mockedSetQueryData.mockClear();
  });

  afterEach(() => {
    useNutritionSystemStore.getState().flushPersistence();
    jest.useRealTimers();
  });

  it("pushes changed weight/height/age/gender from external edits into useNutritionSystemStore and updates nutritionalNeed", () => {
    const beforeState = useNutritionSystemStore.getState().state;
    const beforeCalories =
      useNutritionSystemStore.getState().plan.standard.targetCalories;

    const updated = saveUpdatedUser({ weight: 85, age: 31 });

    const afterState = useNutritionSystemStore.getState().state;
    const afterCalories =
      useNutritionSystemStore.getState().plan.standard.targetCalories;

    expect(afterState.profile.weightKg).toBe(85);
    expect(afterState.profile.age).toBe(31);
    expect(afterState).not.toBe(beforeState);
    expect(afterCalories).not.toBe(beforeCalories);
    expect(updated.nutritionalNeed.calories).toBe(afterCalories);
    expect(updated.weightHistory).toHaveLength(1);
    expect(updated.weightHistory[0]).toMatchObject({
      oldWeight: 75,
      newWeight: 85,
    });
  });

  it("keeps nutrition store references untouched when profile changes only modify non-physiology fields", () => {
    const stateBefore = useNutritionSystemStore.getState().state;
    const planBefore = useNutritionSystemStore.getState().plan;

    saveUpdatedUser({ firstName: "Omar", weight: 75 });

    expect(useNutritionSystemStore.getState().state).toBe(stateBefore);
    expect(useNutritionSystemStore.getState().plan).toBe(planBefore);
  });
});
