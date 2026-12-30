import type { MutableRefObject } from "react";
import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { resetAddMealRoutingStoreForTests } from "@/src/screens/addMeal/mealRoutingStore";
import type { EditableMealItem } from "@/src/screens/daySummary/components/EditMealItemModal";
import { MealTime } from "@/src/screens/home/types";
import type { FoodToInsert } from "@/src/utils/services";
import { useMealsEditActions } from "./useMealsEditActions";

let mockIsPending = false;
const mockUpdateQuantity = jest.fn(async (_payload: unknown) => undefined);
const mockMoveMealType = jest.fn(async (_payload: unknown) => undefined);
const mockUpdateConsumedAt = jest.fn(async (_payload: unknown) => undefined);
const mockReplaceFood = jest.fn(async (_payload: unknown) => undefined);
const mockDeleteMealItem = jest.fn(async (_payload: unknown) => undefined);

jest.mock("@/src/query/hooks/useMealMutations", () => ({
  __esModule: true,
  default: () => ({
    updateQuantity: (payload: unknown) => mockUpdateQuantity(payload),
    moveMealType: (payload: unknown) => mockMoveMealType(payload),
    updateConsumedAt: (payload: unknown) => mockUpdateConsumedAt(payload),
    replaceFood: (payload: unknown) => mockReplaceFood(payload),
    deleteMealItem: (payload: unknown) => mockDeleteMealItem(payload),
    isPending: mockIsPending,
  }),
}));

const makeItem = (
  overrides: Partial<EditableMealItem> = {},
): EditableMealItem =>
  ({
    id: "food-1",
    storedMealId: "meal-1",
    storedFoodIndex: 0,
    loggedDay: "2026-01-01",
    mealTime: MealTime.Breakfast,
    multiplier: 1,
    energy: 320,
    consumedAt: "2026-01-01T08:00:00.000Z",
    foodName: "Oatmeal",
    name_en: "Oatmeal",
    ...overrides,
  }) as unknown as EditableMealItem;

const renderActions = (options: {
  effectiveDate: string;
  getActiveSelectedItem: () => EditableMealItem | null;
  setSelectedItem: (next: EditableMealItem | null) => void;
  isMutatingRef: MutableRefObject<boolean>;
}) => {
  let latest!: ReturnType<typeof useMealsEditActions>;
  const Harness = () => {
    latest = useMealsEditActions(options);
    return null;
  };
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(React.createElement(Harness));
  });
  return {
    get current() {
      return latest;
    },
    unmount: () => act(() => renderer.unmount()),
  };
};

describe("useMealsEditActions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockIsPending = false;
    resetAddMealRoutingStoreForTests();
  });

  it("saves edits with the built item ref and reports pending state", async () => {
    mockIsPending = true;
    const activeItem = makeItem();
    const getActiveSelectedItem = jest.fn(() => activeItem);
    const setSelectedItem = jest.fn();
    const isMutatingRef: MutableRefObject<boolean> = { current: false };
    const harness = renderActions({
      effectiveDate: "2026-01-02",
      getActiveSelectedItem,
      setSelectedItem,
      isMutatingRef,
    });
    const expectedRef = {
      storedMealId: "meal-1",
      storedFoodIndex: 0,
      foodId: "food-1",
      day: "2026-01-01",
      mealTime: MealTime.Breakfast,
    };
    const consumedAt = new Date("2026-01-01T09:00:00.000Z");
    try {
      expect(harness.current.isPending).toBe(true);
      await act(async () => {
        await harness.current.handleSaveEdit({
          multiplier: 2,
          mealTime: MealTime.Dinner,
          consumedAt,
        });
      });

      expect(mockUpdateQuantity).toHaveBeenCalledWith({
        ref: expectedRef,
        multiplier: 2,
      });
      expect(mockUpdateConsumedAt).toHaveBeenCalledWith({
        ref: expectedRef,
        consumedAt,
      });
      expect(mockMoveMealType).toHaveBeenCalledWith({
        ref: expectedRef,
        targetMealTime: MealTime.Dinner,
      });
      expect(setSelectedItem).toHaveBeenCalledWith(null);
      expect(isMutatingRef.current).toBe(false);
    } finally {
      harness.unmount();
    }
  });

  it("replaces and deletes items using the effective day fallback", async () => {
    const activeItem = makeItem({ loggedDay: undefined });
    const getActiveSelectedItem = jest.fn(() => activeItem);
    const setSelectedItem = jest.fn();
    const isMutatingRef: MutableRefObject<boolean> = { current: false };
    const harness = renderActions({
      effectiveDate: "2026-01-03",
      getActiveSelectedItem,
      setSelectedItem,
      isMutatingRef,
    });
    const expectedRef = {
      storedMealId: "meal-1",
      storedFoodIndex: 0,
      foodId: "food-1",
      day: "2026-01-03",
      mealTime: MealTime.Breakfast,
    };
    const replacementFood = { id: "replacement-1" } as FoodToInsert;
    try {
      expect(harness.current.isPending).toBe(false);
      await harness.current.handleReplaceItem({
        replacementFood,
        targetMealTime: MealTime.Lunch,
      });
      expect(mockReplaceFood).toHaveBeenCalledWith({
        ref: expectedRef,
        replacementFood,
        targetMealTime: MealTime.Lunch,
      });
      expect(setSelectedItem).toHaveBeenCalledWith(null);

      mockReplaceFood.mockClear();
      setSelectedItem.mockClear();
      await harness.current.handleDeleteItem();
      expect(mockDeleteMealItem).toHaveBeenCalledWith({ ref: expectedRef });
      expect(setSelectedItem).toHaveBeenCalledWith(null);
      expect(isMutatingRef.current).toBe(false);
    } finally {
      harness.unmount();
    }
  });

  it("ignores edits when there is no selected item or a mutation is active", async () => {
    const setSelectedItem = jest.fn();
    const emptyHarness = renderActions({
      effectiveDate: "2026-01-01",
      getActiveSelectedItem: jest.fn(() => null),
      setSelectedItem,
      isMutatingRef: { current: false },
    });
    try {
      await emptyHarness.current.handleSaveEdit({
        multiplier: 2,
        mealTime: MealTime.Breakfast,
        consumedAt: new Date(),
      });
      await emptyHarness.current.handleReplaceItem({
        replacementFood: { id: "replacement" } as FoodToInsert,
        targetMealTime: MealTime.Lunch,
      });
      await emptyHarness.current.handleDeleteItem();
      expect(mockUpdateQuantity).not.toHaveBeenCalled();
      expect(mockReplaceFood).not.toHaveBeenCalled();
      expect(mockDeleteMealItem).not.toHaveBeenCalled();
      expect(setSelectedItem).not.toHaveBeenCalled();
    } finally {
      emptyHarness.unmount();
    }

    const busyRef: MutableRefObject<boolean> = { current: true };
    const busyHarness = renderActions({
      effectiveDate: "2026-01-01",
      getActiveSelectedItem: jest.fn(() => makeItem()),
      setSelectedItem,
      isMutatingRef: busyRef,
    });
    try {
      await busyHarness.current.handleDeleteItem();
      expect(mockDeleteMealItem).not.toHaveBeenCalled();
      expect(setSelectedItem).not.toHaveBeenCalled();
      expect(busyRef.current).toBe(true);
    } finally {
      busyHarness.unmount();
    }
  });

  it("releases the mutation guard without resetting selection on failures", async () => {
    const activeItem = makeItem();
    const setSelectedItem = jest.fn();
    const isMutatingRef: MutableRefObject<boolean> = { current: false };
    const harness = renderActions({
      effectiveDate: "2026-01-01",
      getActiveSelectedItem: () => activeItem,
      setSelectedItem,
      isMutatingRef,
    });
    try {
      mockUpdateQuantity.mockRejectedValueOnce(new Error("save failed"));
      await expect(
        harness.current.handleSaveEdit({
          multiplier: 2,
          mealTime: MealTime.Breakfast,
          consumedAt: new Date("2026-01-01T08:00:30.000Z"),
        }),
      ).rejects.toThrow("save failed");
      expect(isMutatingRef.current).toBe(false);
      expect(setSelectedItem).not.toHaveBeenCalled();

      mockReplaceFood.mockRejectedValueOnce(new Error("replace failed"));
      await expect(
        harness.current.handleReplaceItem({
          replacementFood: { id: "replacement" } as FoodToInsert,
          targetMealTime: MealTime.Lunch,
        }),
      ).rejects.toThrow("replace failed");
      expect(isMutatingRef.current).toBe(false);
      expect(setSelectedItem).not.toHaveBeenCalled();

      mockDeleteMealItem.mockRejectedValueOnce(new Error("delete failed"));
      await expect(harness.current.handleDeleteItem()).rejects.toThrow(
        "delete failed",
      );
      expect(isMutatingRef.current).toBe(false);
      expect(setSelectedItem).not.toHaveBeenCalled();
    } finally {
      harness.unmount();
    }
  });
});
