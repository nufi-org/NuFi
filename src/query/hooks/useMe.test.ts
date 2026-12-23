import Storage from "@/src/storage";
import { _queryClient } from "@/src/query/QueryProvider";
import {
  readLocalUserList,
  readUser,
  saveUpdatedUser,
  type User,
} from "./useMe";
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
    removeItem: jest.Mock;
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
    mockedStorage.removeItem.mockClear();
    mockedSetQueryData.mockClear();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    useNutritionSystemStore.getState().flushPersistence();
    jest.useRealTimers();
  });

  it("pushes changed weight/height/age/gender from external edits into useNutritionSystemStore, updates nutritionalNeed, and syncs query cache", () => {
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
    expect(mockedStorage.setItem).toHaveBeenCalledWith("USER_WEIGHT", "85");
    expect(mockedStorage.setItem).toHaveBeenCalledWith("USER_AGE", "31");
    expect(mockedSetQueryData).toHaveBeenCalledWith(["me"], updated);
  });

  it("keeps nutrition store references untouched when profile changes only modify non-physiology fields", () => {
    const stateBefore = useNutritionSystemStore.getState().state;
    const planBefore = useNutritionSystemStore.getState().plan;

    const updated = saveUpdatedUser({ firstName: "Omar", weight: 75 });

    expect(useNutritionSystemStore.getState().state).toBe(stateBefore);
    expect(useNutritionSystemStore.getState().plan).toBe(planBefore);
    expect(readUser()?.firstName).toBe("Omar");
    expect(readLocalUserList()[0]?.firstName).toBe("Omar");
    expect(mockedSetQueryData).toHaveBeenCalledWith(["me"], updated);
  });

  it("throws when no local user exists or when the target email already belongs to another profile", () => {
    mockedStorage.__clear();
    expect(() => saveUpdatedUser({ firstName: "Missing" })).toThrow(
      "No local profile is available to update.",
    );
    expect(mockedSetQueryData).not.toHaveBeenCalled();

    const current: User = {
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
    const other: User = {
      ...current,
      email: "other@example.com",
      firstName: "Nadia",
    };
    mockedStorage.setItem("USER", JSON.stringify(current));
    mockedStorage.setItem("LOCAL_USERS", JSON.stringify([current, other]));
    mockedSetQueryData.mockClear();

    expect(() => saveUpdatedUser({ email: "OTHER@example.com" })).toThrow(
      "A local profile already exists for this email.",
    );
    expect(mockedSetQueryData).not.toHaveBeenCalled();
  });

  it("propagates nutrition store sync errors and skips updating the query cache", () => {
    const storeState = useNutritionSystemStore.getState();
    jest.spyOn(storeState, "updateProfile").mockImplementation(() => {
      throw new Error("Store sync failed");
    });

    expect(() => saveUpdatedUser({ weight: 80 })).toThrow("Store sync failed");
    expect(mockedSetQueryData).not.toHaveBeenCalled();
  });
});
