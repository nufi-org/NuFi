import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import Storage from "@/src/storage";
import { _queryClient } from "@/src/query/QueryProvider";
import useMe, {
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

describe("useMe hook", () => {
  const mockedStorage = Storage as unknown as {
    getItem: jest.Mock;
    setItem: jest.Mock;
    removeItem: jest.Mock;
    __clear: () => void;
  };
  const mockedSetQueryData = _queryClient.setQueryData as jest.Mock;
  const makeUser = (): User => ({
    email: "user@example.com",
    firstName: "Tariq",
    lastName: "Ali",
    weight: 75,
    height: 175,
    age: 28,
    gender: "male",
    nutritionalNeed: { calories: 2600, protein: 140, carbs: 320, fat: 70 },
    weightHistory: [],
  });

  const renderHarness = () => {
    let latest!: ReturnType<typeof useMe>;
    const Harness = () => {
      latest = useMe();
      return null;
    };
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        React.createElement(
          QueryClientProvider,
          { client: queryClient },
          React.createElement(Harness),
        ),
      );
    });
    return {
      get current() {
        return latest;
      },
      async waitFor(predicate: () => boolean) {
        for (let attempt = 0; attempt < 100; attempt += 1) {
          if (predicate()) return;
          await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
          });
        }
        throw new Error("Timed out waiting for useMe state");
      },
      unmount() {
        act(() => {
          renderer.unmount();
        });
        queryClient.clear();
      },
    };
  };

  beforeEach(() => {
    mockedStorage.__clear();
    mockedSetQueryData.mockClear();
  });

  it("loads the local profile and returns null when no profile exists", async () => {
    const user = makeUser();
    mockedStorage.setItem("USER", JSON.stringify(user));
    const harness = renderHarness();
    try {
      await harness.waitFor(() => !harness.current.isLoading);
      expect(harness.current.me).toEqual(user);
      expect(harness.current.isError).toBe(false);
    } finally {
      harness.unmount();
    }

    mockedStorage.__clear();
    const emptyHarness = renderHarness();
    try {
      await emptyHarness.waitFor(() => !emptyHarness.current.isLoading);
      expect(emptyHarness.current.me).toBeNull();
    } finally {
      emptyHarness.unmount();
    }
  });

  it("updates the profile through mutation and reports success", async () => {
    mockedStorage.setItem("USER", JSON.stringify(makeUser()));
    const harness = renderHarness();
    try {
      await harness.waitFor(() => !harness.current.isLoading);
      await act(async () => {
        harness.current.updateMe({ firstName: "Omar" });
      });
      await harness.waitFor(() => harness.current.updateSuccess);
      expect(harness.current.updatePending).toBe(false);
      expect(harness.current.updateError).toBe(false);
      expect(readUser()?.firstName).toBe("Omar");
      expect(mockedSetQueryData).toHaveBeenCalledWith(["me"], expect.objectContaining({ firstName: "Omar" }));
    } finally {
      harness.unmount();
    }
  });

  it("reports mutation errors when the local profile disappears", async () => {
    mockedStorage.setItem("USER", JSON.stringify(makeUser()));
    const harness = renderHarness();
    try {
      await harness.waitFor(() => !harness.current.isLoading);
      mockedStorage.__clear();
      await act(async () => {
        harness.current.updateMe({ firstName: "Omar" });
      });
      await harness.waitFor(() => harness.current.updateError);
      expect(harness.current.updateErrorDetails?.message).toContain(
        "No local profile is available",
      );
      expect(mockedSetQueryData).not.toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });
});
