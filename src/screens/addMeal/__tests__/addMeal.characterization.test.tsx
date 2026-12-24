import React, * as mockReact from "react";
import { Alert, Text } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import AddMeals from "../index";

// Mock dependencies
const mockPush = jest.fn();
const mockBack = jest.fn();
let mockLocalSearchParams: {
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

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
    back: (...args: unknown[]) => mockBack(...args),
  },
  useLocalSearchParams: () => mockLocalSearchParams,
  useFocusEffect: (cb: () => (() => void) | void) => {
    mockReact.useEffect(() => {
      const cleanup = cb();
      return () => {
        if (typeof cleanup === "function") cleanup();
      };
    }, [cb]);
  },
}));

jest.mock("../components/SupplementEntrySection", () => ({
  SupplementEntrySection: (props: Record<string, unknown>) =>
    mockReact.createElement("SupplementEntrySection", {
      testID: "supplement-entry-section",
      ...props,
    }),
}));

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual(
    "@react-native-async-storage/async-storage/jest/async-storage-mock",
  ),
);

jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: {
    View: ({ children }: { children?: React.ReactNode }) => children,
  },
  FadeInUp: {
    duration: () => ({}),
  },
  LightSpeedInLeft: {},
}));

jest.mock("@/src/hooks/useDebounce", () => ({
  __esModule: true,
  default: (val: unknown) => val,
  useDebounce: (val: unknown) => val,
}));

jest.mock("../components/SelectedFoodsList", () => ({
  SelectedFoodsList: (props: {
    selectedItems: { food: { id: string; name: string }; quantity: number }[];
    onSave: () => void;
    onIncrementQuantity: (id: string) => void;
    onDecrementQuantity: (id: string) => void;
    onRemoveFood: (id: string) => void;
    onClearAll: () => void;
  }) =>
    mockReact.createElement(
      "SelectedFoodsList",
      { testID: "selected-foods-list-root", ...props },
      mockReact.createElement("Pressable", {
        testID: "selected-foods-save-btn",
        onPress: props.onSave,
      }),
      mockReact.createElement("Pressable", {
        testID: "selected-foods-clear-btn",
        onPress: props.onClearAll,
      }),
      (props.selectedItems || []).map((item) =>
        mockReact.createElement(
          "View",
          { key: item.food.id, testID: `selected-item-${item.food.id}` },
          mockReact.createElement("Pressable", {
            testID: `selected-item-inc-${item.food.id}`,
            onPress: () => props.onIncrementQuantity(item.food.id),
          }),
        ),
      ),
    ),
}));

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock("expo-speech-recognition", () => ({
  ExpoSpeechRecognitionModule: {
    requestPermissionsAsync: jest.fn(async () => ({ status: "granted" })),
    start: jest.fn(),
    stop: jest.fn(),
  },
  useSpeechRecognitionEvent: jest.fn(),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: {
      dir: () => "ltr",
      language: "en",
    },
  }),
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: "Ionicons",
}));

jest.mock("@expo/vector-icons/Ionicons", () => ({
  __esModule: true,
  default: "Ionicons",
}));

jest.mock("lottie-react-native", () => "LottieView");

jest.mock("@shopify/flash-list", () => ({
  FlashList: ({
    data,
    renderItem,
    ListEmptyComponent,
  }: {
    data: unknown[];
    renderItem: ({ item }: { item: unknown }) => React.ReactNode;
    ListEmptyComponent?: React.ReactNode;
  }) => {
    if (!data || data.length === 0) {
      return ListEmptyComponent || null;
    }
    return mockReact.createElement(
      "FlashListContainer",
      { testID: "mock-flash-list" },
      data.map((item, idx) =>
        mockReact.createElement(
          "FlashListItemContainer",
          { key: idx },
          renderItem({ item }),
        ),
      ),
    );
  },
}));

jest.mock("@/src/components/FocusHighlight", () => ({
  FocusHighlight: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  FocusHighlightProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

jest.mock("@/src/context/EntryTimestampContext", () => ({
  useEntryTimestamp: () => ({
    consumedAt: new Date("2026-12-23T08:30:00.000Z"),
    initializeForDay: jest.fn(),
    resetToNow: jest.fn(),
    getSubmitPayload: () => ({
      date: new Date("2026-12-23T08:30:00.000Z"),
      day: "2026-12-23",
      consumedAt: "2026-12-23T08:30:00.000Z",
      timezone: "UTC",
      utcOffsetMinutes: 0,
    }),
  }),
}));

const mockInsertMeal = jest.fn();
let mockInsertMealResult = {
  insertMeal: mockInsertMeal,
  isPending: false,
  isSuccess: false,
  isError: false,
  error: null as Error | null,
};
jest.mock("@/src/query/hooks/useInsertMeal", () => ({
  __esModule: true,
  default: () => mockInsertMealResult,
}));

jest.mock("@/src/query/hooks/useMeals", () => ({
  __esModule: true,
  default: () => ({
    meals: {
      breakfast: [],
      lunch: [],
      snack: [],
      drink: [],
    },
  }),
}));

jest.mock("@/src/query/hooks/useWater", () => ({
  __esModule: true,
  default: () => ({
    water: { daily_total: 1200 },
  }),
}));

const sampleFoods = [
  {
    id: "food_oatmeal",
    name: "Oatmeal with Berries",
    name_en: "Oatmeal with Berries",
    name_ar: "شوفان مع التوت",
    carbohydrate: 45,
    protein: 8,
    fat: 4,
    energy: 250,
    image: "",
    categoryId: 1,
    category: "Cereals",
  },
  {
    id: "food_boiled_eggs",
    name: "Boiled Eggs",
    name_en: "Boiled Eggs",
    name_ar: "بيض مسلوق",
    carbohydrate: 1,
    protein: 13,
    fat: 10,
    energy: 155,
    image: "",
    categoryId: 2,
    category: "Dairy and Egg",
  },
];

jest.mock("@/src/query/hooks/useFoodSearch", () => ({
  FOOD_SEARCH_PAGE_SIZE: 20,
  useFoodSearch: () => ({
    results: sampleFoods,
    isLoading: false,
    fetchNextPage: jest.fn(),
    hasNextPage: false,
    isFetchingNextPage: false,
    isError: false,
  }),
}));

jest.mock("@/src/utils/foodSearchHistory", () => ({
  getPreSearchFoodGroups: () => ({
    mode: "history",
    group1: sampleFoods.map((food) => ({ food, frequency: 5 })),
    group2: [],
    fallback: [],
  }),
  subscribeFoodLogHistory: () => () => {},
}));

jest.mock("@/src/utils/usdaDatabase", () => ({
  isArabicLanguage: (lang?: string) => lang === "ar" || lang?.startsWith("ar-") || false,
  getAvailableFoodCategories: async () => [
    { id: 1, name: "Cereals", name_ar: "حبوب", count: 10 },
    { id: 2, name: "Dairy and Egg", name_ar: "ألبان وبيض", count: 12 },
  ],
  getStaticFoodCategories: () => [
    { id: 1, name: "Cereals", name_ar: "حبوب", count: 10 },
    { id: 2, name: "Dairy and Egg", name_ar: "ألبان وبيض", count: 12 },
  ],
  getUsdaCategoryInfo: () => ({ name: "General", name_ar: "عام" }),
  localizeFoodDisplayName: (item: { name: string }) => item.name,
  searchAllFoods: async () => ({ data: [], total: 0 }),
}));

const mockSaveHistoricalTargetSnapshot = jest.fn();
const mockRecordCommittedMealRouting = jest.fn();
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

describe("AddMeals Characterization Tests", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockLocalSearchParams = {
      mealTime: "breakfast",
      startDate: "2026-12-23",
      endDate: "2026-12-23",
    };
    mockInsertMealResult = {
      insertMeal: mockInsertMeal,
      isPending: false,
      isSuccess: false,
      isError: false,
      error: null,
    };
  });

  test("renders standard meal screen layout with context bar and pre-search food items", () => {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AddMeals />);
    });

    const contextBar = tree.root.findByProps({ testID: "add-meal-context-bar" });
    expect(contextBar).toBeDefined();
    const contextCopy = contextBar
      .findAllByType(Text)
      .map((node) => node.props.children)
      .find(
        (value): value is string =>
          typeof value === "string" &&
          value.includes("home.addMeal.ADDING_TO_MEAL:"),
      );
    expect(contextCopy).toEqual(
      expect.stringContaining("home.addMeal.ADDING_TO_MEAL:"),
    );

    const flashList = tree.root.findByProps({ testID: "mock-flash-list" });
    expect(flashList).toBeDefined();
  });

  test("shows alert when attempting to save with zero selected items", () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AddMeals />);
    });

    // Save button in SelectedFoodsList
    const saveBtn = tree.root.findByProps({ testID: "selected-foods-save-btn" });
    expect(saveBtn).toBeDefined();

    act(() => {
      saveBtn.props.onPress();
    });

    expect(alertSpy).toHaveBeenCalledWith(
      "home.addMeal.SELECT_FOOD_TITLE",
      "home.addMeal.SELECT_FOOD_MESSAGE",
    );
    expect(mockInsertMeal).not.toHaveBeenCalled();

    alertSpy.mockRestore();
  });

  test("clears selected foods without submitting the meal", () => {
    const alertSpy = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AddMeals />);
    });

    act(() => {
      tree.root
        .findByProps({ testID: `food-list-item-${sampleFoods[0].id}` })
        .props.onPress();
    });
    expect(
      tree.root.findByProps({ testID: `selected-item-${sampleFoods[0].id}` }),
    ).toBeDefined();

    act(() => {
      tree.root.findByProps({ testID: "selected-foods-clear-btn" }).props
        .onPress();
    });
    expect(
      tree.root.findAllByProps({ testID: `selected-item-${sampleFoods[0].id}` }),
    ).toHaveLength(0);

    act(() => {
      tree.root.findByProps({ testID: "selected-foods-save-btn" }).props
        .onPress();
    });
    expect(alertSpy).toHaveBeenCalledWith(
      "home.addMeal.SELECT_FOOD_TITLE",
      "home.addMeal.SELECT_FOOD_MESSAGE",
    );
    expect(mockInsertMeal).not.toHaveBeenCalled();

    alertSpy.mockRestore();
  });

  test("selects food, increments quantity, and submits meal committing target snapshot and routing", () => {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AddMeals />);
    });

    // Press on Oatmeal
    const foodItemPressable = tree.root.findByProps({
      testID: `food-list-item-${sampleFoods[0].id}`,
    });
    act(() => {
      foodItemPressable.props.onPress();
    });

    // SelectedFoodsList should now have 1 item
    const selectedItemNode = tree.root.findByProps({
      testID: `selected-item-${sampleFoods[0].id}`,
    });
    expect(selectedItemNode).toBeDefined();

    // Increment quantity
    const incBtn = tree.root.findByProps({
      testID: `selected-item-inc-${sampleFoods[0].id}`,
    });
    act(() => {
      incBtn.props.onPress();
    });

    // Save meal
    const saveBtn = tree.root.findByProps({ testID: "selected-foods-save-btn" });
    act(() => {
      saveBtn.props.onPress();
    });

    expect(mockSaveHistoricalTargetSnapshot).toHaveBeenCalled();
    expect(mockRecordCommittedMealRouting).toHaveBeenCalled();
    expect(mockInsertMeal).toHaveBeenCalledWith(
      expect.objectContaining({
        mealTime: "breakfast",
        foods: [{ id: "food_oatmeal", multiplier: 1.5 }],
      }),
    );
  });

  test("navigates to measurement on long press", () => {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AddMeals />);
    });

    const foodItemPressable = tree.root.findByProps({
      testID: `food-list-item-${sampleFoods[1].id}`,
    });
    act(() => {
      foodItemPressable.props.onLongPress();
    });

    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/measurement",
      params: {
        food: "food_boiled_eggs",
        mealTime: "breakfast",
        startDate: "2026-12-23",
        preserveTimestamp: "1",
      },
    });
  });

  test("renders supplement entry section when mealTime is supplements", () => {
    mockLocalSearchParams = {
      mealTime: "supplements",
      startDate: "2026-12-23",
      endDate: "2026-12-23",
    };

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AddMeals />);
    });

    const supplementSection = tree.root.findByProps({
      testID: "supplement-entry-section",
    });
    expect(supplementSection).toBeDefined();
  });
});
