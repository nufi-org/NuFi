import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import DaySummary from "@/src/screens/daySummary";
import {
  buildItemRef,
  parseLocalDateKey,
  validateSaveEditPayload,
} from "@/src/screens/daySummary/daySummaryModel";
import { MealTime, type Food } from "@/src/screens/home/types";

const mockUpdateQuantity = jest.fn(async () => undefined);
const mockUpdateConsumedAt = jest.fn(async () => ({
  targetMealId: "meal-2",
  nextDay: "2026-12-21",
}));
const mockMoveMealType = jest.fn(async () => undefined);
const mockReplaceFood = jest.fn(async () => undefined);
const mockDeleteMealItem = jest.fn(async () => undefined);
const mockRouterPush = jest.fn();

let latestModalProps: {
  visible: boolean;
  item: (Food & { mealTime: MealTime }) | null;
  initialConfirmDelete?: boolean;
  onClose: () => void;
  onSave: (p: {
    multiplier: number;
    mealTime: MealTime;
    consumedAt: Date;
  }) => Promise<void>;
  onReplace: (p: {
    replacementFood: Record<string, unknown>;
    targetMealTime: MealTime;
  }) => Promise<void>;
  onDelete: () => Promise<void>;
} | null = null;

jest.mock("expo-router", () => ({
  router: { push: (...args: unknown[]) => mockRouterPush(...args) },
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-native-reanimated", () => {
  const ReactActual = jest.requireActual("react");
  const { View: MockView } = jest.requireActual("react-native");
  const fadeChain = {
    duration: () => fadeChain,
    delay: () => fadeChain,
  };
  return {
    __esModule: true,
    default: {
      View: ({ children, ...props }: { children?: React.ReactNode }) =>
        ReactActual.createElement(MockView, props, children),
    },
    FadeIn: fadeChain,
  };
});

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en", dir: () => "ltr" },
  }),
}));

jest.mock("@/src/components/ScreenView", () => {
  const ReactActual = jest.requireActual("react");
  const { View: MockView } = jest.requireActual("react-native");
  return function MockScreenView({ children }: { children: React.ReactNode }) {
    return ReactActual.createElement(MockView, null, children);
  };
});

jest.mock("@/src/components/AnimatedFloatingButton", () => () => null);

jest.mock("@/src/context/EntryTimestampContext", () => ({
  useEntryTimestamp: () => ({ timeFormat: "24h" }),
}));

const mockSampleFood: Food = {
  id: "food-1",
  name: "Eggs",
  foodName: "Eggs",
  protein: 12,
  carbohydrate: 1,
  total_fat: 10,
  energy: 150,
  multiplier: 1,
  storedMealId: "meal-1",
  storedFoodIndex: 0,
  loggedDay: "2026-12-20",
  consumedAt: "2026-12-20T08:00:00.000Z",
} as Food;

jest.mock("@/src/query/hooks/useMeals", () => () => ({
  meals: {
    breakfast: [mockSampleFood],
    lunch: [],
    dinner: [],
    snack: [],
  },
}));

jest.mock("@/src/query/hooks/useWater", () => () => ({
  water: { daily_total: 1000 },
}));

jest.mock("@/src/query/hooks/useMealMutations", () => () => ({
  updateQuantity: mockUpdateQuantity,
  moveMealType: mockMoveMealType,
  updateConsumedAt: mockUpdateConsumedAt,
  replaceFood: mockReplaceFood,
  deleteMealItem: mockDeleteMealItem,
  isPending: false,
}));

jest.mock("@/src/store/nutritionSystemStore", () => ({
  readAppUsageSignalsFromStorage: () => ({ dailyLogs: {}, todayWaterMl: 1000 }),
  useNutritionSystemStore: (
    selector: (s: {
      state: {
        updatedAt: string;
        profile: {
          mealsPerDay: number;
          mainMealOrder: string[];
          takesSupplements: boolean;
          doesExercise: boolean;
          showWorkoutMeals: boolean;
        };
      };
      plan: Record<string, unknown>;
      usageSignalsRevision: number;
    }) => unknown,
  ) =>
    selector({
      state: {
        updatedAt: "2026-12-20T00:00:00.000Z",
        profile: {
          mealsPerDay: 3,
          mainMealOrder: ["breakfast", "lunch", "dinner"],
          takesSupplements: false,
          doesExercise: false,
          showWorkoutMeals: false,
        },
      },
      plan: {},
      usageSignalsRevision: 1,
    }),
}));

jest.mock("@/src/screens/addMeal/mealRoutingStore", () => ({
  incrementPostSaveMovesCount: jest.fn(),
  recordCommittedMealRouting: jest.fn(),
  useAddMealRoutingStore: () => ({ prefs: {} }),
}));

jest.mock("@/src/utils/nutritionSystem", () => ({
  buildLiveMealSnapshot: () => ({
    historicalSnapshotUsed: true,
    offDayMode: false,
    beverageCalories: 120,
    beverageCalorieSharePct: 8,
    slotBudgets: [{ slotId: "breakfast", target: 500 }],
  }),
  formatLocalDateKey: () => "2026-12-20",
  inferServingBucket: () => "standard",
  isPureMicronutrientSupplement: () => false,
  isQuickExtraMealSlot: () => false,
  normalizeItemKey: () => "eggs",
  normalizeLiveSlots: (s: unknown[]) => s,
  resolveActiveDailyTargets: () => ({
    targetCalories: 2000,
    hydrationTargetMl: 2500,
  }),
  resolveMealSlotLabel: ({ mealTime }: { mealTime: string }) => mealTime,
  resolveVisibleMealSlots: () => ({
    configuredMainSlots: ["breakfast", "lunch", "dinner"],
    mainSlots: ["breakfast", "lunch", "dinner"],
    showWorkoutButtons: false,
    showDrinkButton: false,
    showSupplements: false,
  }),
}));

jest.mock("../components/EditMealItemModal", () => {
  const ReactActual = jest.requireActual("react");
  const { View: MockView } = jest.requireActual("react-native");
  return {
    EditMealItemModal: (props: typeof latestModalProps) => {
      latestModalProps = props;
      return props?.visible
        ? ReactActual.createElement(MockView, { testID: "edit-modal-open" })
        : null;
    },
  };
});

describe("DaySummary characterization", () => {
  beforeEach(() => {
    latestModalProps = null;
    jest.clearAllMocks();
  });

  it("executes edit -> replace -> delete flows and forwards updated ref across time shift and move", async () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <DaySummary startDate="2026-12-20" endDate="2026-12-20" />,
      );
    });

    expect(
      renderer.root.findAllByProps({ testID: "day-summary-header-bar" }).length,
    ).toBeGreaterThan(0);

    // Open edit modal
    act(() => {
      renderer.root
        .findByProps({ testID: "day-summary-edit-item-food-1" })
        .props.onPress();
    });
    expect(latestModalProps?.visible).toBe(true);
    expect(latestModalProps?.initialConfirmDelete).toBe(false);

    // Save edit changing multiplier, consumedAt, and mealTime
    await act(async () => {
      await latestModalProps!.onSave({
        multiplier: 2,
        mealTime: MealTime.Lunch,
        consumedAt: new Date("2026-12-21T09:00:00.000Z"),
      });
    });
    expect(mockUpdateQuantity).toHaveBeenCalledTimes(1);
    expect(mockUpdateConsumedAt).toHaveBeenCalledTimes(1);
    expect(mockMoveMealType).toHaveBeenCalledWith({
      ref: expect.objectContaining({
        storedMealId: "meal-2",
        storedFoodIndex: 0,
        day: "2026-12-21",
      }),
      targetMealTime: MealTime.Lunch,
    });
    expect(latestModalProps?.visible).toBe(false);

    // Replace item flow
    act(() => {
      renderer.root
        .findByProps({ testID: "day-summary-edit-item-food-1" })
        .props.onPress();
    });
    await act(async () => {
      await latestModalProps!.onReplace({
        replacementFood: { id: "food-2" },
        targetMealTime: MealTime.Breakfast,
      });
    });
    expect(mockReplaceFood).toHaveBeenCalledTimes(1);
    expect(latestModalProps?.visible).toBe(false);

    // Delete item flow
    act(() => {
      renderer.root
        .findByProps({ testID: "day-summary-delete-item-food-1" })
        .props.onPress();
    });
    expect(latestModalProps?.initialConfirmDelete).toBe(true);
    await act(async () => {
      await latestModalProps!.onDelete();
    });
    expect(mockDeleteMealItem).toHaveBeenCalledTimes(1);
    expect(latestModalProps?.visible).toBe(false);

    await act(async () => {
      renderer.unmount();
    });
  });

  it("falls back safely on invalid date props without crashing", async () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(
        <DaySummary startDate="bad-date" endDate="bad-end" />,
      );
    });

    expect(
      renderer.root.findAllByProps({ testID: "day-summary-header-bar" }).length,
    ).toBeGreaterThan(0);

    await act(async () => {
      renderer.unmount();
    });
  });

  it("validates parseLocalDateKey DST/invalid dates, buildItemRef, and edit validation rules", () => {
    const valid = parseLocalDateKey("2026-03-08");
    expect(valid.getFullYear()).toBe(2026);
    expect(valid.getMonth()).toBe(2);
    expect(valid.getDate()).toBe(8);

    const invalidCalendar = parseLocalDateKey("2026-02-30");
    expect(invalidCalendar.getDate()).toBe(new Date().getDate());

    const ref = buildItemRef(
      { ...mockSampleFood, mealTime: MealTime.Breakfast },
      "2026-12-20",
    );
    expect(ref).toEqual({
      storedMealId: "meal-1",
      storedFoodIndex: 0,
      foodId: "food-1",
      day: "2026-12-20",
      mealTime: MealTime.Breakfast,
    });

    expect(
      validateSaveEditPayload(null, {
        multiplier: 1,
        mealTime: MealTime.Breakfast,
        consumedAt: new Date(),
      }),
    ).toEqual({ status: "invalid", reason: "no_item" });

    expect(
      validateSaveEditPayload(
        { ...mockSampleFood, mealTime: MealTime.Breakfast },
        {
          multiplier: 0,
          mealTime: MealTime.Breakfast,
          consumedAt: new Date(),
        },
      ),
    ).toEqual({ status: "invalid", reason: "invalid_multiplier" });

    expect(
      validateSaveEditPayload(
        { ...mockSampleFood, mealTime: MealTime.Breakfast },
        {
          multiplier: 1.5,
          mealTime: MealTime.Lunch,
          consumedAt: new Date("invalid"),
        },
      ),
    ).toEqual({ status: "invalid", reason: "invalid_date" });
  });
});
