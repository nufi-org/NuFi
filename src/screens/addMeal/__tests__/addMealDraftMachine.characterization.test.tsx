import React from "react";
import { Alert } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import { useAddMealController } from "../useAddMealController";
import type { Food as FoodType } from "@/src/query/hooks/useFoodSearch";

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockInitializeForDay = jest.fn();
const mockResetToNow = jest.fn();
const mockInsertMeal = jest.fn();
const mockFetchNextPage = jest.fn();
const mockSaveHistoricalTargetSnapshot = jest.fn();
const mockRecordCommittedMealRouting = jest.fn();

let mockSearchParams: {
  mealTime: string;
  startDate?: string;
  endDate?: string;
  focusSection?: string;
  focusTs?: string;
} = {
  mealTime: "breakfast",
  startDate: "2026-12-23",
  endDate: "2026-12-23",
};

let mockProfile = {
  mealsPerDay: 3,
  mainMealOrder: ["breakfast", "lunch", "dinner"],
  showWorkoutMeals: false,
  showDrinkShortcut: true,
};

let mockInsertMealState = {
  insertMeal: mockInsertMeal,
  isPending: false,
  isSuccess: false,
  isError: false,
  error: null as Error | null,
};

let mockSearchResults: FoodType[] = [];
let mockHasNextPage = false;
let mockIsFetchingNextPage = false;
let mockPreSearchGroups: {
  mode: "fallback" | "history";
  group1: { food: FoodType; frequency: number }[];
  group2: { food: FoodType; frequency: number }[];
  fallback: FoodType[];
} = {
  mode: "fallback",
  group1: [],
  group2: [],
  fallback: [],
};

const makeFood = (id: string, overrides: Partial<FoodType> = {}): FoodType => ({
  id,
  name: `Food ${id}`,
  name_en: `Food ${id}`,
  name_ar: `طعام ${id}`,
  carbohydrate: 20,
  protein: 10,
  fat: 5,
  energy: 165,
  image: "",
  categoryId: 1,
  category: "Cereals",
  ...overrides,
});

jest.mock("expo-router", () => {
  const ReactActual = jest.requireActual("react") as typeof React;
  return {
    router: {
      push: (...args: unknown[]) => mockPush(...args),
      back: (...args: unknown[]) => mockBack(...args),
    },
    useLocalSearchParams: () => mockSearchParams,
    useFocusEffect: (cb: () => (() => void) | void) => {
      ReactActual.useEffect(() => {
        const cleanup = cb();
        return () => {
          if (typeof cleanup === "function") cleanup();
        };
      }, [cb]);
    },
  };
});

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual(
    "@react-native-async-storage/async-storage/jest/async-storage-mock",
  ),
);

jest.mock("@/src/hooks/useDebounce", () => ({
  __esModule: true,
  default: (val: unknown) => val,
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: {
      dir: () => "ltr",
      language: "en",
    },
  }),
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({
    responsiveSize: (value: number) => value,
  }),
}));

jest.mock("@/src/context/EntryTimestampContext", () => ({
  useEntryTimestamp: () => ({
    consumedAt: new Date("2026-12-23T08:30:00.000Z"),
    initializeForDay: mockInitializeForDay,
    resetToNow: mockResetToNow,
    getSubmitPayload: () => ({
      date: new Date("2026-12-23T08:30:00.000Z"),
      day: "2026-12-23",
      consumedAt: "2026-12-23T08:30:00.000Z",
      timezone: "UTC",
      utcOffsetMinutes: 0,
    }),
  }),
}));

jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: (
    selector: (store: { state: unknown; plan: unknown }) => unknown,
  ) =>
    selector({
      state: {
        systemTier: "standard",
        profile: {
          ...mockProfile,
          dailyWaterTargetMl: 2500,
        },
        dayLogs: {},
        appUsageSignals: {
          daysTracked: 0,
          streakDays: 0,
          missedMealRatio: 0,
          lastActiveDate: null,
        },
        macroGoals: null,
        supplements: [],
      },
      plan: {
        standard: {
          targetCalories: 2000,
          tdeeKcal: 2000,
          bmrKcal: 1600,
          proteinGrams: 150,
          carbsGrams: 200,
          fatGrams: 65,
        },
        recommended: {
          targetCalories: 2000,
          tdeeKcal: 2000,
          combinedBmrKcal: 1600,
          proteinGrams: 150,
          carbsGrams: 200,
          fatGrams: 65,
          fiberGrams: 30,
          saturatedCapGrams: 22,
          recommendedHydrationMl: 2500,
        },
      },
    }),
}));

jest.mock("@/src/query/hooks/useInsertMeal", () => ({
  __esModule: true,
  default: () => mockInsertMealState,
}));

jest.mock("@/src/query/hooks/useMeals", () => ({
  __esModule: true,
  default: () => ({
    meals: { breakfast: [], lunch: [], dinner: [], snack: [], drink: [] },
  }),
}));

jest.mock("@/src/query/hooks/useWater", () => ({
  __esModule: true,
  default: () => ({
    water: { daily_total: 600 },
  }),
}));

jest.mock("@/src/query/hooks/useFoodSearch", () => ({
  FOOD_SEARCH_PAGE_SIZE: 2,
  useFoodSearch: () => ({
    results: mockSearchResults,
    isLoading: false,
    fetchNextPage: mockFetchNextPage,
    hasNextPage: mockHasNextPage,
    isFetchingNextPage: mockIsFetchingNextPage,
    isError: false,
  }),
}));

jest.mock("@/src/utils/foodSearchHistory", () => ({
  getPreSearchFoodGroups: () => mockPreSearchGroups,
  subscribeFoodLogHistory: () => () => undefined,
}));

jest.mock("@/src/utils/usdaDatabase", () => ({
  getAvailableFoodCategories: async () => [
    { id: 1, name: "Cereals", name_ar: "حبوب", count: 5 },
    { id: 14, name: "Beverages", name_ar: "مشروبات", count: 5 },
  ],
  getStaticFoodCategories: () => [
    { id: 1, name: "Cereals", name_ar: "حبوب", count: 5 },
    { id: 14, name: "Beverages", name_ar: "مشروبات", count: 5 },
  ],
  getUsdaCategoryInfo: () => ({ name: "Beverages", name_ar: "مشروبات" }),
  localizeFoodDisplayName: (item: { name: string }) => item.name,
  searchAllFoods: async () => ({ data: [], total: 0 }),
}));

jest.mock("../mealRoutingStore", () => {
  const actual = jest.requireActual("../mealRoutingStore");
  return {
    ...actual,
    saveHistoricalTargetSnapshot: (...args: unknown[]) =>
      mockSaveHistoricalTargetSnapshot(...args),
    recordCommittedMealRouting: (...args: unknown[]) =>
      mockRecordCommittedMealRouting(...args),
  };
});

type ControllerApi = ReturnType<typeof useAddMealController>;

const renderController = () => {
  let latest!: ControllerApi;
  const Harness = () => {
    latest = useAddMealController();
    return null;
  };
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(<Harness />);
  });
  return {
    get current() {
      return latest;
    },
    rerender: () => {
      act(() => {
        renderer.update(<Harness />);
      });
    },
    unmount: () => {
      act(() => {
        renderer.unmount();
      });
    },
  };
};

describe("useAddMealController characterization", () => {
  let alertSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockSearchParams = {
      mealTime: "breakfast",
      startDate: "2026-12-23",
      endDate: "2026-12-23",
    };
    mockProfile = {
      mealsPerDay: 3,
      mainMealOrder: ["breakfast", "lunch", "dinner"],
      showWorkoutMeals: false,
      showDrinkShortcut: true,
    };
    mockInsertMealState = {
      insertMeal: mockInsertMeal,
      isPending: false,
      isSuccess: false,
      isError: false,
      error: null,
    };
    mockSearchResults = [];
    mockHasNextPage = false;
    mockIsFetchingNextPage = false;
    mockPreSearchGroups = {
      mode: "fallback",
      group1: [],
      group2: [],
      fallback: [],
    };
  });

  afterEach(() => {
    alertSpy.mockRestore();
  });

  it("initializes draft state, formats target date, and builds pre-search history & fallback rows", () => {
    const f1 = makeFood("oats", { energy: 150 });
    const f2 = makeFood("eggs", { energy: 155 });
    mockPreSearchGroups = {
      mode: "history",
      group1: [{ food: f1, frequency: 4 }],
      group2: [{ food: f2, frequency: 2 }],
      fallback: [],
    };

    const hook = renderController();
    expect(mockInitializeForDay).toHaveBeenCalledWith("2026-12-23");
    expect(hook.current.targetDateKey).toBe("2026-12-23");
    expect(hook.current.formattedDateChip).toBe("Dec 23");
    expect(hook.current.isPreSearchMode).toBe(true);
    expect(hook.current.listData.map((r) => r.id)).toEqual([
      "section-contextual-breakfast",
      "group1-oats",
      "section-other-history",
      "group2-eggs",
    ]);

    hook.unmount();
    expect(mockResetToNow).toHaveBeenCalled();
  });

  it("groups search results into history and catalog sections and paginates on end reached", () => {
    const h1 = makeFood("hist-1", { fromHistory: true, historyFrequency: 3 });
    const c1 = makeFood("cat-1", { fromHistory: false });
    const c2 = makeFood("cat-2", { fromHistory: false });
    mockSearchResults = [h1, c1, c2];
    mockHasNextPage = true;

    const hook = renderController();
    act(() => {
      hook.current.setSearchTerm("oat");
    });

    expect(hook.current.isPreSearchMode).toBe(false);
    expect(hook.current.listData.map((r) => r.id)).toEqual([
      "section-search-history",
      "hist-1",
      "section-search-catalog",
      "cat-1",
    ]);

    act(() => {
      hook.current.handleEndReached();
    });
    expect(hook.current.listData.map((r) => r.id)).toEqual([
      "section-search-history",
      "hist-1",
      "section-search-catalog",
      "cat-1",
      "cat-2",
    ]);

    act(() => {
      hook.current.handleEndReached();
    });
    expect(mockFetchNextPage).toHaveBeenCalledTimes(1);
    hook.unmount();
  });

  it("handles zero/negative quantity updates safely and guards empty or pending saves", () => {
    const zeroFood = makeFood("zero", { energy: 0 });
    const hook = renderController();

    // Empty save triggers alert and skips insertMeal
    act(() => {
      hook.current.handleSave();
    });
    expect(alertSpy).toHaveBeenCalledWith(
      "home.addMeal.SELECT_FOOD_TITLE",
      "home.addMeal.SELECT_FOOD_MESSAGE",
    );
    expect(mockInsertMeal).not.toHaveBeenCalled();

    // Select zero-calorie food, decrementing to 0 removes it instead of going negative
    act(() => {
      hook.current.handleFoodPress(zeroFood);
    });
    expect(hook.current.selectedQuantityMap.get("zero")).toBe(1);

    act(() => {
      hook.current.handleDecrementFood(zeroFood);
    });
    expect(hook.current.selectedQuantityMap.get("zero")).toBe(0.5);

    act(() => {
      hook.current.handleDecrementFood(zeroFood);
    });
    expect(hook.current.selectedQuantityMap.get("zero")).toBeUndefined();
    expect(hook.current.selectedItems).toHaveLength(0);

    // Re-select at 0.5 and verify pending guard then save
    act(() => {
      hook.current.handleFoodPress(zeroFood);
      hook.current.handleDecrementFood(zeroFood);
    });
    const qty = hook.current.selectedQuantityMap.get("zero")!;
    expect(qty).toBe(0.5);

    // Pending save guard
    mockInsertMealState = {
      ...mockInsertMealState,
      isPending: true,
    };
    hook.rerender();
    act(() => {
      hook.current.handleSave();
    });
    expect(mockInsertMeal).not.toHaveBeenCalled();

    // Allow save once not pending
    mockInsertMealState = {
      ...mockInsertMealState,
      isPending: false,
    };
    hook.rerender();
    act(() => {
      hook.current.handleSave();
    });
    expect(mockSaveHistoricalTargetSnapshot).toHaveBeenCalledTimes(1);
    expect(mockRecordCommittedMealRouting).toHaveBeenCalledTimes(1);
    expect(mockInsertMeal).toHaveBeenCalledWith(
      expect.objectContaining({
        foods: [{ id: "zero", multiplier: qty }],
        mealTime: "breakfast",
      }),
    );

    hook.unmount();
  });

  it("isolates destination slot override undo stack and invalidates removed slots on config change", () => {
    mockProfile = {
      mealsPerDay: 3,
      mainMealOrder: ["breakfast", "lunch", "dinner"],
      showWorkoutMeals: true,
      showDrinkShortcut: true,
    };

    const hook = renderController();
    expect(hook.current.effectiveMealTime).toBe("breakfast");

    act(() => {
      hook.current.handleSelectDestinationSlot("pre_workout");
    });
    expect(hook.current.effectiveMealTime).toBe("pre_workout");
    expect(hook.current.undoOverrideStack).toEqual([null]);

    act(() => {
      hook.current.handleSelectDestinationSlot("lunch");
    });
    expect(hook.current.effectiveMealTime).toBe("lunch");
    expect(hook.current.undoOverrideStack).toEqual([null, "pre_workout"]);

    act(() => {
      hook.current.handleUndoDraft();
    });
    expect(hook.current.effectiveMealTime).toBe("pre_workout");
    expect(hook.current.undoOverrideStack).toEqual([null]);

    // Removing workout slots invalidates the pre_workout override without crashing
    mockProfile = {
      ...mockProfile,
      showWorkoutMeals: false,
    };
    hook.rerender();
    expect(hook.current.effectiveMealTime).toBe("breakfast");

    hook.unmount();
  });

  it("tracks allCategoriesHidden when clearing and restores when selecting all", () => {
    const hook = renderController();
    expect(hook.current.allCategoriesHidden).toBe(false);

    act(() => {
      hook.current.handleClearAllCategories();
    });
    expect(hook.current.allCategoriesHidden).toBe(true);

    act(() => {
      hook.current.handleSelectAllCategories();
    });
    expect(hook.current.allCategoriesHidden).toBe(false);
    hook.unmount();
  });
});
