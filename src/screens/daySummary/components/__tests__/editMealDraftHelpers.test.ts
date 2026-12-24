import { MealTime } from "@/src/screens/home/types";
import {
  buildReplacementFoodPayload,
  resolveMealTypeOptions,
  resolveSemanticTagLabelKey,
} from "../useEditMealItemDraft";

describe("useEditMealItemDraft pure helpers", () => {
  it("maps semantic tags via declarative lookup", () => {
    expect(resolveSemanticTagLabelKey("beverage")).toBe("daySummary.tagBeverage");
    expect(resolveSemanticTagLabelKey("fruit_snack")).toBe("daySummary.tagSnack");
    expect(resolveSemanticTagLabelKey("compound_item")).toBe(
      "daySummary.tagCompound",
    );
    expect(resolveSemanticTagLabelKey("supplement")).toBe(
      "daySummary.tagSupplement",
    );
    expect(resolveSemanticTagLabelKey("unknown")).toBe("daySummary.tagMain");
  });

  it("resolves meal type options without duplicates while preserving active special slots", () => {
    const options = resolveMealTypeOptions({
      orderedMainSlots: [MealTime.Breakfast, MealTime.Lunch, MealTime.Dinner],
      itemMealTime: MealTime.PostWorkout,
      doesExercise: false,
      showWorkoutMeals: false,
      takesSupplements: false,
    });
    expect(options).toEqual([
      MealTime.Breakfast,
      MealTime.Lunch,
      MealTime.Dinner,
      MealTime.Snack,
      MealTime.PostWorkout,
      MealTime.Drink,
    ]);
  });

  it("builds replacement food payload preserving multiplier and localized names", () => {
    const payload = buildReplacementFoodPayload(
      {
        id: "f-99",
        name: "Greek Yogurt",
        name_en: "Greek Yogurt",
        name_ar: "زبادي يوناني",
        protein: 10,
        carbohydrate: 4,
        fat: 0.4,
        energy: 59,
      } as never,
      1.5,
    );
    expect(payload).toEqual({
      id: "f-99",
      multiplier: 1.5,
      name: "Greek Yogurt",
      name_en: "Greek Yogurt",
      name_ar: "زبادي يوناني",
      protein: 10,
      carbohydrate: 4,
      fat: 0.4,
      energy: 59,
    });
  });
});
