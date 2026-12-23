import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { MealTime, type Food } from "@/src/screens/home/types";
import {
  getPostSaveMovesCount,
  loadAddMealRoutingPreferences,
  resetAddMealRoutingStoreForTests,
} from "@/src/screens/addMeal/mealRoutingStore";
import { clearLiveMealSnapshotCache } from "@/src/utils/nutritionSystem";
import Meals from "../index";

let mockDir: "ltr" | "rtl" = "ltr";
let mockLanguage = "en";
const mockRouterPush = jest.fn();
const mockInvalidateQueries = jest.fn();

const mockUpdateQuantity = jest.fn(async (_payload: unknown) => undefined);
const mockMoveMealType = jest.fn(async (_payload: unknown) => undefined);
const mockUpdateConsumedAt = jest.fn(async (_payload: unknown) => undefined);
const mockReplaceFood = jest.fn(async (_payload: unknown) => undefined);
const mockDeleteMealItem = jest.fn(async (_payload: unknown) => undefined);
const mockSyncUsageSignals = jest.fn();

let mockMealsBySlot: Record<string, Food[]> = {};
let mockWaterTotal = 1200;
let mockDailyGoal = 2000;
let mockProfile = {
  mealsPerDay: 3,
  mainMealOrder: ["breakfast", "lunch", "dinner"],
  takesSupplements: false,
  doesExercise: false,
  showWorkoutMeals: false,
};

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light", setColorScheme: jest.fn() }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));

jest.mock("expo-image", () => ({
  Image: () => null,
}));

jest.mock("expo-router", () => ({
  router: {
    push: (target: unknown) => mockRouterPush(target),
  },
}));

jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: {
    View: ({ children }: { children?: unknown }) => children,
  },
  LightSpeedInLeft: {},
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: { dir: () => mockDir, language: mockLanguage },
  }),
}));

jest.mock("@/src/i18n", () => ({
  __esModule: true,
  default: { language: "en", dir: () => mockDir },
  translateText: (text: string) => text,
}));

jest.mock("@/src/query/QueryProvider", () => ({
  _queryClient: {
    invalidateQueries: (arg: unknown) => mockInvalidateQueries(arg),
  },
}));

jest.mock("@/src/query/hooks/useMeals", () => ({
  __esModule: true,
  default: () => ({
    meals: mockMealsBySlot,
    isLoading: false,
    isError: false,
  }),
}));

jest.mock("@/src/query/hooks/useWater", () => ({
  __esModule: true,
  default: () => ({
    water: { daily_total: mockWaterTotal },
    isLoading: false,
    isError: false,
  }),
}));

jest.mock("@/src/query/hooks/useMe", () => ({
  __esModule: true,
  default: () => ({
    me: { nutritionalNeed: { calories: mockDailyGoal } },
    isLoading: false,
    isError: false,
  }),
}));

jest.mock("@/src/query/hooks/useFoodSearch", () => ({
  useFoodSearch: () => ({
    results: [],
    isLoading: false,
    hasNextPage: false,
    fetchNextPage: jest.fn(),
    isFetchingNextPage: false,
  }),
}));

jest.mock("@/src/query/hooks/useMealMutations", () => ({
  __esModule: true,
  default: () => ({
    updateQuantity: (payload: unknown) => mockUpdateQuantity(payload),
    moveMealType: (payload: unknown) => mockMoveMealType(payload),
    updateConsumedAt: (payload: unknown) => mockUpdateConsumedAt(payload),
    replaceFood: (payload: unknown) => mockReplaceFood(payload),
    deleteMealItem: (payload: unknown) => mockDeleteMealItem(payload),
    isPending: false,
  }),
}));

jest.mock("@/src/components/ConsumedAtChip", () => ({
  ConsumedAtChip: () => null,
}));

jest.mock("@/src/store/nutritionSystemStore", () => {
  const storeImpl = (
    selector: (s: {
      state: {
        updatedAt: string;
        profile: typeof mockProfile;
      };
      plan: null;
      usageSignalsRevision: number;
      syncUsageSignals: () => void;
    }) => unknown,
  ) =>
    selector({
      state: {
        updatedAt: "2026-12-20T08:00:00.000Z",
        profile: mockProfile,
      },
      plan: null,
      usageSignalsRevision: 0,
      syncUsageSignals: mockSyncUsageSignals,
    });
  storeImpl.getState = () => ({
    syncUsageSignals: mockSyncUsageSignals,
  });
  return {
    useNutritionSystemStore: storeImpl,
    readAppUsageSignalsFromStorage: () => ({
      todayWaterMl: mockWaterTotal,
      dailyLogs: [
        {
          date: "2026-12-19",
          calories: 2050,
          protein: 140,
          carbs: 220,
          fat: 65,
          waterMl: 2100,
        },
      ],
    }),
  };
});

jest.mock("@/src/utils/nutritionSystem", () => {
  const actual = jest.requireActual("@/src/utils/nutritionSystem");
  return {
    ...actual,
    resolveActiveDailyTargets: () => ({
      targetCalories: mockDailyGoal,
      proteinGrams: 150,
      carbsGrams: 220,
      fatGrams: 65,
      fiberGrams: 30,
      saturatedFatCapGrams: 22,
      hydrationTargetMl: 2400,
    }),
  };
});

const makeFood = (overrides: Partial<Food>): Food => ({
  id: "food-1",
  storedMealId: "meal-doc-1",
  storedFoodIndex: 0,
  loggedDay: "2026-12-20",
  consumedAt: "2026-12-20T08:30:00.000Z",
  multiplier: 1,
  alcohol: 0,
  caffeine: 0,
  calcium: 0,
  carbohydrate: 30,
  category_id: 1,
  category_description: "Breakfast Foods",
  cholesterol: 0,
  energy: 300,
  fatty_acids: 0,
  fiber_total: 4,
  foodName: "Oatmeal",
  name_en: "Oatmeal",
  name_ar: "شوفان",
  food_code: 1001,
  highResImage: "",
  imageName: "",
  iron: 1,
  lowResImage: "",
  magnesium: 10,
  main_food_description: "Rolled oats",
  phosphorus: 50,
  potassium: 100,
  protein: 10,
  selenium: 5,
  sodium: 10,
  sugars_total: 2,
  total_fat: 5,
  vitamin_a: 0,
  vitamin_b_12: 0,
  vitamin_c: 0,
  vitamin_d: 0,
  vitamin_e: 0,
  vitamin_k: 0,
  water: 50,
  wweia_category_number: 1,
  zinc: 1,
  ...overrides,
});

const findByTestId = (root: TestRenderer.ReactTestInstance, testID: string) =>
  root.findAll((node) => node.props?.testID === testID)[0];

const collectText = (node: TestRenderer.ReactTestInstance | undefined): string => {
  if (!node) return "";
  return node.children
    .map((child) => (typeof child === "string" ? child : collectText(child)))
    .join(" ");
};

const getOrderedHeaderSlotIds = (root: TestRenderer.ReactTestInstance): string[] =>
  root
    .findAll(
      (n) =>
        typeof n.type === "string" &&
        typeof n.props?.testID === "string" &&
        n.props.testID.startsWith("meal-section-header-"),
    )
    .map((n) => n.props.testID.replace("meal-section-header-", ""));

describe("Main Meals screen (LiveMealSnapshot single source of truth)", () => {
  let mountedTrees: TestRenderer.ReactTestRenderer[] = [];

  const renderMeals = (startDate: string, endDate: string) => {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <Meals startDate={startDate} endDate={endDate} />,
      );
    });
    mountedTrees.push(tree);
    return tree;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-20T12:00:00.000Z"));
    mockDir = "ltr";
    mockLanguage = "en";
    mockRouterPush.mockClear();
    mockInvalidateQueries.mockClear();
    mockUpdateQuantity.mockClear();
    mockMoveMealType.mockClear();
    mockUpdateConsumedAt.mockClear();
    mockReplaceFood.mockClear();
    mockDeleteMealItem.mockClear();
    mockWaterTotal = 1200;
    mockDailyGoal = 2000;
    mockProfile = {
      mealsPerDay: 3,
      mainMealOrder: ["breakfast", "lunch", "dinner"],
      takesSupplements: false,
      doesExercise: false,
      showWorkoutMeals: false,
    };
    mockMealsBySlot = {
      [MealTime.Breakfast]: [
        makeFood({
          id: "oatmeal-1",
          foodName: "Oatmeal",
          name_en: "Oatmeal",
          energy: 320,
        }),
      ],
      [MealTime.Lunch]: [],
      [MealTime.Dinner]: [],
      [MealTime.Snack]: [],
      [MealTime.Drink]: [],
    };
    clearLiveMealSnapshotCache();
    act(() => {
      resetAddMealRoutingStoreForTests();
    });
  });

  afterEach(() => {
    mountedTrees.forEach((tree) => {
      act(() => {
        tree.unmount();
      });
    });
    mountedTrees = [];
    jest.useRealTimers();
  });

  test("renders dynamic slot counts and custom ordering (<5 and >5 slots) with full-width quick-extra rows and concise live details", () => {
    // 1. Fewer than 5 main slots: empty quick-extras stay as compact full-width rows (no empty "No records" cards)
    mockProfile = {
      ...mockProfile,
      mealsPerDay: 2,
      mainMealOrder: ["breakfast", "dinner"],
    };

    const tree = renderMeals("2026-12-20", "2026-12-20");

    expect(getOrderedHeaderSlotIds(tree.root)).toEqual([
      "breakfast",
      "dinner",
    ]);
    expect(collectText(findByTestId(tree.root, "meal-slot-progress-breakfast"))).toContain(
      '"consumed":320',
    );
    expect(collectText(findByTestId(tree.root, "meal-slot-delta-breakfast"))).toContain(
      "Meals.SLOT_DELTA_NEG",
    );

    // Quick-extra rows take full width (100%) and display concise live budget + delta
    const snackRow = findByTestId(tree.root, "meal-quick-row-snack");
    const drinkRow = findByTestId(tree.root, "meal-quick-row-drink");
    expect(snackRow.props.style.width).toBe("100%");
    expect(drinkRow.props.style.width).toBe("100%");
    expect(collectText(findByTestId(tree.root, "meal-quick-meta-snack"))).toContain(
      "Meals.SLOT_BUDGET_PROGRESS",
    );
    expect(collectText(findByTestId(tree.root, "meal-quick-meta-snack"))).toContain(
      "Meals.SLOT_DELTA_NEG",
    );

    // Locking a quick-extra slot from its compact row updates snapshot immediately
    act(() => {
      findByTestId(tree.root, "meal-quick-lock-snack").props.onPress();
    });
    expect(findByTestId(tree.root, "meal-quick-locked-snack")).toBeTruthy();

    // 2. More than 5 main slots + workout meals enabled + a logged drink renders logged drink in snapshot order
    mockProfile = {
      mealsPerDay: 6,
      mainMealOrder: [
        "meal_4",
        "breakfast",
        "lunch",
        "meal_5",
        "dinner",
        "meal_6",
      ],
      takesSupplements: false,
      doesExercise: true,
      showWorkoutMeals: true,
    };
    mockMealsBySlot = {
      ...mockMealsBySlot,
      [MealTime.Drink]: [
        makeFood({ id: "latte-1", foodName: "Latte", energy: 140, category_id: 14 }),
      ],
    };

    act(() => {
      tree.update(<Meals startDate="2026-12-20" endDate="2026-12-20" />);
    });

    expect(getOrderedHeaderSlotIds(tree.root)).toEqual([
      "meal_4",
      "breakfast",
      "lunch",
      "meal_5",
      "dinner",
      "meal_6",
      "drink",
    ]);
    expect(findByTestId(tree.root, "meal-quick-row-pre_workout").props.style.width).toBe("100%");
    expect(findByTestId(tree.root, "meal-quick-row-post_workout").props.style.width).toBe("100%");
    expect(collectText(findByTestId(tree.root, "meal-quick-meta-drink"))).toContain(
      '"consumed":140',
    );
  });

  test("inline lock, target override rebalance, absorb delta, and split reset update snapshotVersion and Advisor sync immediately", () => {
    mockMealsBySlot = {
      ...mockMealsBySlot,
      [MealTime.Breakfast]: [
        makeFood({ id: "eggs-1", energy: 650, foodName: "Eggs & Toast" }),
      ],
    };

    const tree = renderMeals("2026-12-20", "2026-12-20");

    const v0 = findByTestId(tree.root, "meals-live-card").props
      .accessibilityValue.text;
    expect(collectText(findByTestId(tree.root, "meal-slot-delta-breakfast"))).toContain(
      "Meals.SLOT_DELTA_POS",
    );

    // Lock breakfast inline on main screen
    act(() => {
      findByTestId(tree.root, "meal-lock-btn-breakfast").props.onPress();
    });
    expect(findByTestId(tree.root, "meal-slot-locked-breakfast")).toBeTruthy();
    const vLocked = findByTestId(tree.root, "meals-live-card").props
      .accessibilityValue.text;
    expect(vLocked).not.toBe(v0);
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ["aiRecommendation"],
    });

    // Open lunch inline target editor and set 800 cal -> rebalances unlocked slots zero-sum
    act(() => {
      findByTestId(tree.root, "meal-rebalance-btn-lunch").props.onPress();
    });
    act(() => {
      findByTestId(tree.root, "meal-target-input-lunch").props.onChangeText(
        "800",
      );
    });
    act(() => {
      findByTestId(tree.root, "meal-target-apply-lunch").props.onPress();
    });

    expect(
      collectText(findByTestId(tree.root, "meal-slot-progress-lunch")),
    ).toContain('"target":800');
    const vRebalanced = findByTestId(tree.root, "meals-live-card").props
      .accessibilityValue.text;
    expect(vRebalanced).not.toBe(vLocked);

    // Open breakfast editor and absorb positive delta across remaining unlocked slots
    act(() => {
      findByTestId(tree.root, "meal-rebalance-btn-breakfast").props.onPress();
    });
    act(() => {
      findByTestId(tree.root, "meal-absorb-btn-breakfast").props.onPress();
    });
    expect(
      collectText(findByTestId(tree.root, "meal-slot-progress-breakfast")),
    ).toContain('"target":650');

    // Reset split restores default distribution
    act(() => {
      findByTestId(tree.root, "meals-reset-distribution-btn").props.onPress();
    });
    expect(findByTestId(tree.root, "meal-slot-locked-breakfast")).toBeUndefined();
  });

  test("renders beverage-share and overage chips, toggles Off-Day live, and auto-resumes on next day", () => {
    mockDailyGoal = 1500;
    mockMealsBySlot = {
      [MealTime.Breakfast]: [
        makeFood({ id: "b1", foodName: "Pancakes", energy: 1200 }),
      ],
      [MealTime.Drink]: [
        makeFood({
          id: "d1",
          foodName: "Orange Juice",
          name_en: "Orange Juice",
          category_id: 14,
          energy: 600,
        }),
      ],
    };

    const tree = renderMeals("2026-12-20", "2026-12-20");

    expect(findByTestId(tree.root, "meals-beverage-share-chip")).toBeTruthy();
    expect(
      collectText(findByTestId(tree.root, "meals-beverage-share-chip")),
    ).toContain('"kcal":600');
    expect(findByTestId(tree.root, "meals-overage-chip")).toBeTruthy();
    expect(
      collectText(findByTestId(tree.root, "meals-overage-chip")),
    ).toContain('"kcal":300');

    const vNormal = findByTestId(tree.root, "meals-live-card").props
      .accessibilityValue.text;

    // Toggle Off-Day directly on main Meals screen
    act(() => {
      findByTestId(tree.root, "meals-off-day-toggle").props.onPress();
    });

    expect(findByTestId(tree.root, "meals-off-day-chip")).toBeTruthy();
    expect(findByTestId(tree.root, "meals-overage-chip")).toBeUndefined();
    const vOffDay = findByTestId(tree.root, "meals-live-card").props
      .accessibilityValue.text;
    expect(vOffDay).not.toBe(vNormal);
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ["aiRecommendation"],
    });

    // Advance to next day: Off-Day auto-resumes to false
    act(() => {
      jest.setSystemTime(new Date("2026-12-21T09:00:00.000Z"));
      tree.update(<Meals startDate="2026-12-21" endDate="2026-12-21" />);
    });
    expect(findByTestId(tree.root, "meals-off-day-chip")).toBeUndefined();
  });

  test("tapping a MealItem opens inline EditMealItemModal, saves move/qty without navigating, and updates snapshotVersion & learned affinity", async () => {
    const initialMoves = getPostSaveMovesCount();
    const item = makeFood({
      id: "oatmeal-move-1",
      foodName: "Oatmeal",
      name_en: "Oatmeal",
      energy: 300,
    });
    mockMealsBySlot = {
      [MealTime.Breakfast]: [item],
      [MealTime.Lunch]: [],
      [MealTime.Dinner]: [],
    };

    const tree = renderMeals("2026-12-20", "2026-12-20");

    const vBefore = findByTestId(tree.root, "meals-live-card").props
      .accessibilityValue.text;

    act(() => {
      findByTestId(tree.root, "meal-item-oatmeal-move-1").props.onPress();
    });

    expect(mockRouterPush).not.toHaveBeenCalled();
    expect(findByTestId(tree.root, "edit-meal-item-modal")).toBeTruthy();

    act(() => {
      findByTestId(tree.root, "edit-meal-qty-input").props.onChangeText("2");
      findByTestId(tree.root, "edit-meal-type-dinner").props.onPress();
    });

    await act(async () => {
      await findByTestId(tree.root, "edit-meal-save-btn").props.onPress();
    });

    expect(mockUpdateQuantity).toHaveBeenCalledTimes(1);
    expect(mockMoveMealType).toHaveBeenCalledWith(
      expect.objectContaining({ targetMealTime: MealTime.Dinner }),
    );
    expect(getPostSaveMovesCount()).toBe(initialMoves + 1);
    expect(
      loadAddMealRoutingPreferences().learnedPreferences["id:oatmeal-move-1"]
        ?.slotCounts?.dinner,
    ).toBe(1);
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ["aiRecommendation"],
    });

    // Simulate updated query data reflected back into Meals
    mockMealsBySlot = {
      [MealTime.Breakfast]: [],
      [MealTime.Lunch]: [],
      [MealTime.Dinner]: [{ ...item, multiplier: 2 }],
    };
    act(() => {
      tree.update(<Meals startDate="2026-12-20" endDate="2026-12-20" />);
    });

    const vAfter = findByTestId(tree.root, "meals-live-card").props
      .accessibilityValue.text;
    expect(vAfter).not.toBe(vBefore);
    expect(
      collectText(findByTestId(tree.root, "meal-slot-progress-dinner")),
    ).toContain('"consumed":600');
  });

  test("renders cleanly in both LTR (EN) and RTL (AR) directions", () => {
    mockDir = "ltr";
    mockLanguage = "en";
    const tree = renderMeals("2026-12-20", "2026-12-20");
    expect(findByTestId(tree.root, "meals-live-card").props.style.direction).toBe(
      "ltr",
    );

    mockDir = "rtl";
    mockLanguage = "ar";
    act(() => {
      tree.update(<Meals startDate="2026-12-20" endDate="2026-12-20" />);
    });
    expect(findByTestId(tree.root, "meals-live-card").props.style.direction).toBe(
      "rtl",
    );
  });
});
