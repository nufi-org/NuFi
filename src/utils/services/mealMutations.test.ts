import { FOOD_CATALOG } from "@/src/mocks/foodCatalog";
import { MealTime } from "@/src/screens/home/types";
import {
  applyDeleteMealItem,
  applyMoveMealItemType,
  applyReplaceMealItem,
  applyUpdateMealItemQuantity,
  type StoredMealRecord,
} from "./mealMutations";

const makeMeal = (
  id: string,
  mealTime: MealTime,
  day: string,
  foodIndices: number[],
): StoredMealRecord => ({
  id,
  mealTime,
  createdAt: `${day}T10:00:00.000Z`,
  day,
  food: foodIndices.map((idx) => ({
    ...FOOD_CATALOG[idx],
    multiplier: 1,
  })),
});

describe("mealMutations", () => {
  it("updates quantity multiplier for exact stored item even when duplicates exist", () => {
    const meals: StoredMealRecord[] = [
      makeMeal("m1", MealTime.Breakfast, "2026-12-15", [0]),
      makeMeal("m2", MealTime.Dinner, "2026-12-15", [0, 1]),
    ];

    const updated = applyUpdateMealItemQuantity(
      meals,
      {
        storedMealId: "m2",
        storedFoodIndex: 0,
        foodId: FOOD_CATALOG[0].id,
      },
      2.25,
    );

    expect(updated[0].food[0].multiplier).toBe(1);
    expect(updated[1].food[0].multiplier).toBe(2.25);
    expect(updated[1].food[1].multiplier).toBe(1);
  });

  it("rejects non-positive multipliers", () => {
    const meals: StoredMealRecord[] = [
      makeMeal("m1", MealTime.Breakfast, "2026-12-15", [0]),
    ];
    expect(() =>
      applyUpdateMealItemQuantity(
        meals,
        { storedMealId: "m1", storedFoodIndex: 0, foodId: FOOD_CATALOG[0].id },
        0,
      ),
    ).toThrow();
  });

  it("deletes item from multi-item meal or removes empty stored meal record", () => {
    const meals: StoredMealRecord[] = [
      makeMeal("m1", MealTime.Breakfast, "2026-12-15", [0]),
      makeMeal("m2", MealTime.Lunch, "2026-12-15", [0, 1]),
    ];

    const afterSingleDelete = applyDeleteMealItem(meals, {
      storedMealId: "m1",
      storedFoodIndex: 0,
      foodId: FOOD_CATALOG[0].id,
    });
    expect(afterSingleDelete).toHaveLength(1);
    expect(afterSingleDelete[0].id).toBe("m2");

    const afterMultiDelete = applyDeleteMealItem(afterSingleDelete, {
      storedMealId: "m2",
      storedFoodIndex: 0,
      foodId: FOOD_CATALOG[0].id,
    });
    expect(afterMultiDelete).toHaveLength(1);
    expect(afterMultiDelete[0].food).toHaveLength(1);
    expect(afterMultiDelete[0].food[0].id).toBe(FOOD_CATALOG[1].id);
  });

  it("moves meal item between categories cleanly (in-place or split)", () => {
    const singleItemMeals: StoredMealRecord[] = [
      makeMeal("m1", MealTime.Breakfast, "2026-12-15", [0]),
    ];
    const movedSingle = applyMoveMealItemType(
      singleItemMeals,
      { storedMealId: "m1", storedFoodIndex: 0, foodId: FOOD_CATALOG[0].id },
      MealTime.Dinner,
    );
    expect(movedSingle).toHaveLength(1);
    expect(movedSingle[0].mealTime).toBe(MealTime.Dinner);

    const multiItemMeals: StoredMealRecord[] = [
      makeMeal("m2", MealTime.Breakfast, "2026-12-15", [0, 1]),
    ];
    const movedMulti = applyMoveMealItemType(
      multiItemMeals,
      { storedMealId: "m2", storedFoodIndex: 1, foodId: FOOD_CATALOG[1].id },
      MealTime.Lunch,
      () => "m-moved",
    );
    expect(movedMulti).toHaveLength(2);
    expect(movedMulti[0].food).toHaveLength(1);
    expect(movedMulti[0].food[0].id).toBe(FOOD_CATALOG[0].id);
    expect(movedMulti[1].id).toBe("m-moved");
    expect(movedMulti[1].mealTime).toBe(MealTime.Lunch);
    expect(movedMulti[1].food[0].id).toBe(FOOD_CATALOG[1].id);
  });

  it("replaces a logged meal item in-place with another hydrated food", () => {
    const meals: StoredMealRecord[] = [
      makeMeal("m1", MealTime.Lunch, "2026-12-15", [0, 1]),
    ];
    const replacement = { ...FOOD_CATALOG[2], multiplier: 1.5 };
    const replaced = applyReplaceMealItem(
      meals,
      { storedMealId: "m1", storedFoodIndex: 0, foodId: FOOD_CATALOG[0].id },
      replacement,
    );

    expect(replaced[0].food[0].id).toBe(FOOD_CATALOG[2].id);
    expect(replaced[0].food[0].multiplier).toBe(1.5);
    expect(replaced[0].food[1].id).toBe(FOOD_CATALOG[1].id);
  });
});
