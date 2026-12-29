import type { Food as FoodType } from "@/src/query/hooks/useFoodSearch";
import {
  addOrToggleMealFood,
  computeSelectedMealTotals,
  formatQuantityValue,
  getMealTimeMeta,
  inferMealTimeFromDate,
  normalizeFoodMealTime,
  removeMealFood,
  resolveVoiceMealTime,
  setMealFoodQuantity,
  updateMealFoodQuantity,
} from "../selectionUtils";

const makeFood = (
  id: string,
  energy: number,
  macros: { p: number; c: number; f: number },
): FoodType => ({
  id,
  name: id,
  energy,
  protein: macros.p,
  carbohydrate: macros.c,
  fat: macros.f,
  image: "",
});

describe("addMeal selectionUtils", () => {
  it("normalizes meal times across main meals, extras, workout meals, and drinks", () => {
    expect(normalizeFoodMealTime("breakfast")).toBe("breakfast");
    expect(normalizeFoodMealTime("lunch")).toBe("lunch");
    expect(normalizeFoodMealTime("dinner")).toBe("dinner");
    expect(normalizeFoodMealTime("meal_4")).toBe("meal_4");
    expect(normalizeFoodMealTime("pre_workout")).toBe("pre_workout");
    expect(normalizeFoodMealTime("post_workout")).toBe("post_workout");
    expect(normalizeFoodMealTime("drink")).toBe("drink");
    expect(normalizeFoodMealTime(undefined)).toBe("breakfast");
  });

  it("returns distinct metadata for breakfast, lunch, dinner, workout, and drink slots", () => {
    const b = getMealTimeMeta("breakfast");
    const l = getMealTimeMeta("lunch");
    const d = getMealTimeMeta("dinner");
    const pre = getMealTimeMeta("pre_workout");
    const post = getMealTimeMeta("post_workout");
    const dr = getMealTimeMeta("drink");
    expect(b.mealOrder).toBe(1);
    expect(l.mealOrder).toBe(2);
    expect(d.mealOrder).toBe(3);
    expect(pre.mealEmojiNameKey).toBe("Meals.PRE_WORKOUT");
    expect(post.mealEmojiNameKey).toBe("Meals.POST_WORKOUT");
    expect(dr.mealEmojiNameKey).toBe("Meals.DRINK");
    expect(b.mealEmojiNameKey).toBe("Meals.BREAKFAST");
    expect(l.mealEmojiNameKey).toBe("Meals.LUNCH");
    expect(d.mealEmojiNameKey).toBe("Meals.DINNER");
    expect(b.preSearchTitleKey).not.toBe(l.preSearchTitleKey);
    expect(l.preSearchTitleKey).not.toBe(d.preSearchTitleKey);
    expect(pre.preSearchTitleKey).not.toBe(post.preSearchTitleKey);
    expect(dr.preSearchTitleKey).not.toBe(b.preSearchTitleKey);
  });

  it("adds, toggles off, and enforces the 3-item meal limit", () => {
    const f1 = makeFood("a", 52, { p: 0.3, c: 14, f: 0.2 });
    const f2 = makeFood("b", 89, { p: 1.1, c: 23, f: 0.3 });
    const f3 = makeFood("c", 165, { p: 31, c: 0, f: 3.6 });
    const f4 = makeFood("d", 155, { p: 13, c: 1.1, f: 11 });

    let r = addOrToggleMealFood([], f1);
    expect(r.status).toBe("added");
    expect(r.items).toHaveLength(1);
    expect(r.items[0].quantity).toBe(1);

    r = addOrToggleMealFood(r.items, f2);
    r = addOrToggleMealFood(r.items, f3);
    expect(r.items).toHaveLength(3);

    const limitRes = addOrToggleMealFood(r.items, f4);
    expect(limitRes.status).toBe("limit");
    expect(limitRes.items).toHaveLength(3);

    const toggleRes = addOrToggleMealFood(r.items, f2);
    expect(toggleRes.status).toBe("removed");
    expect(toggleRes.items.map((x) => x.food.id)).toEqual(["a", "c"]);
  });

  it("updates quantities with 0.5 stepping and removes when hitting zero", () => {
    const f1 = makeFood("apple", 52, { p: 0.3, c: 14, f: 0.2 });
    let items = addOrToggleMealFood([], f1).items;

    items = updateMealFoodQuantity(items, "apple", 0.5);
    expect(items[0].quantity).toBe(1.5);
    expect(formatQuantityValue(items[0].quantity)).toBe("1.5");

    items = updateMealFoodQuantity(items, "apple", -1);
    expect(items[0].quantity).toBe(0.5);
    expect(formatQuantityValue(items[0].quantity)).toBe("0.5");

    items = updateMealFoodQuantity(items, "apple", -0.5);
    expect(items).toHaveLength(0);
  });

  it("sets exact quantity clamped and removes items cleanly", () => {
    const f1 = makeFood("oats", 71, { p: 2.5, c: 12, f: 1.5 });
    let items = addOrToggleMealFood([], f1).items;

    items = setMealFoodQuantity(items, "oats", 25);
    expect(items[0].quantity).toBe(20);

    items = setMealFoodQuantity(items, "oats", 0);
    expect(items).toHaveLength(0);

    items = addOrToggleMealFood([], f1).items;
    items = removeMealFood(items, "oats");
    expect(items).toHaveLength(0);
  });

  it("computes scaled calories, macros, and total grams accurately", () => {
    const f1 = makeFood("apple", 52, { p: 0.3, c: 13.8, f: 0.2 });
    const f2 = makeFood("egg", 155, { p: 12.6, c: 1.1, f: 10.6 });
    const totals = computeSelectedMealTotals([
      { food: f1, quantity: 1.5 },
      { food: f2, quantity: 2 },
    ]);

    expect(totals.count).toBe(2);
    expect(totals.totalGrams).toBe(350);
    expect(totals.totalCalories).toBe(388);
    expect(totals.totalProtein).toBe(25.7);
    expect(totals.totalCarbs).toBe(22.9);
    expect(totals.totalFat).toBe(21.5);
  });

  it("resolves voice target meal time explicitly and falls back to clock time", () => {
    const morning = new Date(2026, 11, 23, 8, 30);
    const afternoon = new Date(2026, 11, 23, 13, 0);
    const evening = new Date(2026, 11, 23, 19, 15);

    expect(inferMealTimeFromDate(morning)).toBe("breakfast");
    expect(inferMealTimeFromDate(afternoon)).toBe("lunch");
    expect(inferMealTimeFromDate(evening)).toBe("dinner");

    expect(resolveVoiceMealTime("breakfast", evening)).toBe("breakfast");
    expect(resolveVoiceMealTime("lunch", morning)).toBe("lunch");
    expect(resolveVoiceMealTime("dinner", morning)).toBe("dinner");
    expect(resolveVoiceMealTime("meal_4", morning)).toBe("meal_4");
    expect(resolveVoiceMealTime("meal_5", afternoon)).toBe("meal_5");
    expect(resolveVoiceMealTime("meal_6", morning)).toBe("meal_6");
    expect(resolveVoiceMealTime("quick_meal", evening)).toBe("quick_meal");
    expect(resolveVoiceMealTime("snack", evening)).toBe("snack");
    expect(resolveVoiceMealTime("drink", afternoon)).toBe("drink");
    expect(resolveVoiceMealTime("pre_workout", evening)).toBe("pre_workout");
    expect(resolveVoiceMealTime("post_workout", morning)).toBe("post_workout");
    expect(resolveVoiceMealTime("supplements", morning)).toBe("breakfast");
    expect(resolveVoiceMealTime(undefined, evening)).toBe("dinner");
  });
});
