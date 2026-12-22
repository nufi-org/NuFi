import { MealTime } from "@/src/screens/home/types";
import {
  clampMealsPerDay,
  computeMealCalorieTargetsForSlots,
  isCustomMainMealOrder,
  moveMainMealSlot,
  resolveConfiguredMainMealSlots,
  resolveMealSlotLabel,
  resolveVisibleMealSlots,
  type TranslateFn,
} from "../mealSlots";

const mockT: TranslateFn = (
  key: string,
  params?: Record<string, string | number>,
): string => {
  const dict: Record<string, string> = {
    "Meals.BREAKFAST": "🥞 Breakfast",
    "Meals.LUNCH": "🥘 Lunch",
    "Meals.DINNER": "🍲 Dinner",
    "Meals.FIRST_MEAL": "🌅 First Meal",
    "Meals.POSITIONAL_MEAL": "🍽️ Meal {{position}}",
    "Meals.SNACK": "🍎 Snack",
    "Meals.PRE_WORKOUT": "🏋️ Pre-Workout",
    "Meals.POST_WORKOUT": "💪 Post-Workout",
    "Meals.DRINK": "🥤 Drink",
    "Meals.SUPPLEMENTS": "💊 Supplements",
    "home.addMeal.MEAL_NAMES_SHORT.BREAKFAST": "Breakfast",
    "home.addMeal.MEAL_NAMES_SHORT.LUNCH": "Lunch",
    "home.addMeal.MEAL_NAMES_SHORT.DINNER": "Dinner",
    "home.addMeal.MEAL_NAMES_SHORT.FIRST_MEAL": "First Meal",
    "home.addMeal.MEAL_NAMES_SHORT.POSITIONAL_MEAL": "Meal {{position}}",
  };
  let text = dict[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      text = text.replace(`{{${k}}}`, String(v));
    }
  }
  return text;
};

describe("mealSlots", () => {
  describe("clampMealsPerDay", () => {
    it("accepts realistic meal counts including 2 and 5", () => {
      expect(clampMealsPerDay(1)).toBe(1);
      expect(clampMealsPerDay(2)).toBe(2);
      expect(clampMealsPerDay(3)).toBe(3);
      expect(clampMealsPerDay(4)).toBe(4);
      expect(clampMealsPerDay(5)).toBe(5);
      expect(clampMealsPerDay(6)).toBe(6);
    });

    it("clamps out-of-range values and falls back on invalid inputs", () => {
      expect(clampMealsPerDay(0)).toBe(1);
      expect(clampMealsPerDay(-2)).toBe(1);
      expect(clampMealsPerDay(9)).toBe(6);
      expect(clampMealsPerDay(undefined)).toBe(3);
      expect(clampMealsPerDay(null)).toBe(3);
      expect(clampMealsPerDay(Number.NaN)).toBe(3);
      expect(clampMealsPerDay(4.6)).toBe(5);
    });
  });

  describe("resolveConfiguredMainMealSlots", () => {
    it("removes lunch when user picks 2 meals", () => {
      expect(resolveConfiguredMainMealSlots(2)).toEqual([
        MealTime.Breakfast,
        MealTime.Dinner,
      ]);
    });

    it("uses breakfast, lunch, dinner for 3 meals", () => {
      expect(resolveConfiguredMainMealSlots(3)).toEqual([
        MealTime.Breakfast,
        MealTime.Lunch,
        MealTime.Dinner,
      ]);
    });

    it("interleaves meal_4 after breakfast, meal_5 after lunch, and meal_6 after dinner by default", () => {
      expect(resolveConfiguredMainMealSlots(4)).toEqual([
        MealTime.Breakfast,
        MealTime.Meal4,
        MealTime.Lunch,
        MealTime.Dinner,
      ]);
      expect(resolveConfiguredMainMealSlots(5)).toEqual([
        MealTime.Breakfast,
        MealTime.Meal4,
        MealTime.Lunch,
        MealTime.Meal5,
        MealTime.Dinner,
      ]);
      expect(resolveConfiguredMainMealSlots(6)).toEqual([
        MealTime.Breakfast,
        MealTime.Meal4,
        MealTime.Lunch,
        MealTime.Meal5,
        MealTime.Dinner,
        MealTime.Meal6,
      ]);
    });

    it("preserves custom meal order when mealsPerDay > 3 and anchors newly added slots", () => {
      const movedUp = moveMainMealSlot(
        resolveConfiguredMainMealSlots(4),
        1,
        "up",
      );
      expect(movedUp).toEqual([
        MealTime.Meal4,
        MealTime.Breakfast,
        MealTime.Lunch,
        MealTime.Dinner,
      ]);

      expect(isCustomMainMealOrder(4, movedUp)).toBe(true);
      expect(isCustomMainMealOrder(4, resolveConfiguredMainMealSlots(4))).toBe(
        false,
      );

      // Upgrading from 4 to 5 preserves Meal4 first and places Meal5 after Lunch
      expect(resolveConfiguredMainMealSlots(5, movedUp)).toEqual([
        MealTime.Meal4,
        MealTime.Breakfast,
        MealTime.Lunch,
        MealTime.Meal5,
        MealTime.Dinner,
      ]);

      // Switching down to 3 ignores custom order and keeps core 3 meals
      expect(resolveConfiguredMainMealSlots(3, movedUp)).toEqual([
        MealTime.Breakfast,
        MealTime.Lunch,
        MealTime.Dinner,
      ]);
    });
  });

  describe("resolveMealSlotLabel", () => {
    it("names extra slots dynamically based on position while keeping classic titles fixed", () => {
      const defaultFive = resolveConfiguredMainMealSlots(5);
      expect(
        resolveMealSlotLabel({
          mealTime: MealTime.Breakfast,
          orderedMainSlots: defaultFive,
          t: mockT,
        }),
      ).toBe("🥞 Breakfast");
      expect(
        resolveMealSlotLabel({
          mealTime: MealTime.Meal4,
          orderedMainSlots: defaultFive,
          t: mockT,
        }),
      ).toBe("🍽️ Meal 2");
      expect(
        resolveMealSlotLabel({
          mealTime: MealTime.Meal5,
          orderedMainSlots: defaultFive,
          t: mockT,
        }),
      ).toBe("🍽️ Meal 4");

      // Move meal_4 to index 0 -> becomes First Meal
      const meal4First = [
        MealTime.Meal4,
        MealTime.Breakfast,
        MealTime.Lunch,
        MealTime.Dinner,
      ];
      expect(
        resolveMealSlotLabel({
          mealTime: MealTime.Meal4,
          orderedMainSlots: meal4First,
          t: mockT,
        }),
      ).toBe("🌅 First Meal");
      expect(
        resolveMealSlotLabel({
          mealTime: MealTime.Meal4,
          orderedMainSlots: meal4First,
          t: mockT,
          variant: "short",
        }),
      ).toBe("First Meal");
      expect(
        resolveMealSlotLabel({
          mealTime: MealTime.Breakfast,
          orderedMainSlots: meal4First,
          t: mockT,
          variant: "short",
        }),
      ).toBe("Breakfast");
    });
  });

  describe("resolveVisibleMealSlots", () => {
    it("hides supplements on Home when takesSupplements is false", () => {
      const result = resolveVisibleMealSlots({
        mealsPerDay: 3,
        takesSupplements: false,
        loggedMealsByType: { [MealTime.Supplements]: [{ id: "s1" }] },
      });
      expect(result.showSupplements).toBe(false);
      expect(result.orderedSections).toEqual([
        MealTime.Breakfast,
        MealTime.Lunch,
        MealTime.Dinner,
      ]);
    });

    it("shows supplements when takesSupplements is true in the interleaved meal order", () => {
      const result = resolveVisibleMealSlots({
        mealsPerDay: 4,
        takesSupplements: true,
      });
      expect(result.showSupplements).toBe(true);
      expect(result.orderedSections).toEqual([
        MealTime.Breakfast,
        MealTime.Meal4,
        MealTime.Lunch,
        MealTime.Dinner,
        MealTime.Supplements,
      ]);
    });

    it("gates workout buttons strictly on BOTH doesExercise and showWorkoutMeals, and always shows drink button", () => {
      const nonExerciser = resolveVisibleMealSlots({
        mealsPerDay: 3,
        takesSupplements: false,
        doesExercise: false,
        showWorkoutMeals: true,
        showDrinkShortcut: true,
      });
      expect(nonExerciser.showWorkoutButtons).toBe(false);
      expect(nonExerciser.showDrinkButton).toBe(true);

      const exerciser = resolveVisibleMealSlots({
        mealsPerDay: 3,
        takesSupplements: false,
        doesExercise: true,
        showWorkoutMeals: true,
        showDrinkShortcut: false,
      });
      expect(exerciser.showWorkoutButtons).toBe(true);
      expect(exerciser.showDrinkButton).toBe(true);

      const defaultState = resolveVisibleMealSlots({
        mealsPerDay: 3,
        takesSupplements: false,
      });
      expect(defaultState.showDrinkButton).toBe(true);
    });

    it("preserves logged overflow mains and logged extras (snack, pre/post workout, drink, legacy quick meal)", () => {
      const result = resolveVisibleMealSlots({
        mealsPerDay: 2,
        takesSupplements: false,
        loggedMealsByType: {
          [MealTime.Lunch]: [{ id: "l1" }],
          [MealTime.Snack]: [{ id: "sn1" }],
          [MealTime.PreWorkout]: [{ id: "pw1" }],
          [MealTime.Drink]: [{ id: "dr1" }],
          [MealTime.QuickMeal]: [{ id: "q1" }],
        },
      });
      expect(result.configuredMainSlots).toEqual([
        MealTime.Breakfast,
        MealTime.Dinner,
      ]);
      expect(result.mainSlots).toEqual([
        MealTime.Breakfast,
        MealTime.Dinner,
        MealTime.Lunch,
      ]);
      expect(result.visibleExtraSlots).toEqual([
        MealTime.Snack,
        MealTime.PreWorkout,
        MealTime.Drink,
        MealTime.QuickMeal,
      ]);
    });

    it("keeps logged supplements visible when keepLoggedSupplements is enabled", () => {
      const result = resolveVisibleMealSlots({
        mealsPerDay: 3,
        takesSupplements: false,
        loggedMealsByType: { [MealTime.Supplements]: [{ id: "s1" }] },
        keepLoggedSupplements: true,
      });
      expect(result.showSupplements).toBe(true);
    });
  });

  describe("computeMealCalorieTargetsForSlots", () => {
    it("matches exact 3-meal split and sums exactly to total calories for default & custom orders", () => {
      expect(
        computeMealCalorieTargetsForSlots(2500, [
          MealTime.Breakfast,
          MealTime.Lunch,
          MealTime.Dinner,
        ]),
      ).toMatchObject({
        [MealTime.Breakfast]: 750,
        [MealTime.Lunch]: 1000,
        [MealTime.Dinner]: 750,
      });

      const reorderedTargets = computeMealCalorieTargetsForSlots(2400, [
        MealTime.Meal4,
        MealTime.Breakfast,
        MealTime.Lunch,
        MealTime.Dinner,
      ]);
      expect(reorderedTargets[MealTime.Lunch]).toBeGreaterThan(
        reorderedTargets[MealTime.Meal4],
      );

      for (const count of [1, 2, 3, 4, 5, 6]) {
        const slots = resolveConfiguredMainMealSlots(count);
        const targets = computeMealCalorieTargetsForSlots(2333, slots);
        const sum = slots.reduce((acc, slot) => acc + targets[slot], 0);
        expect(sum).toBe(2333);
        slots.forEach((slot) => {
          expect(targets[slot]).toBeGreaterThan(0);
        });
      }
    });
  });
});
