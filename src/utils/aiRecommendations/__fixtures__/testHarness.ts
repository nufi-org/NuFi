import Storage from "@/src/storage";
import { MealTime, type Food } from "@/src/screens/home/types";
import type { NutritionSystemState } from "@/src/types/nutritionSystem";
import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import {
  assertNoLocalizationLeaks,
  buildTestRecommendationInput,
  collectLocalizedCopyStrings,
  createEmptyTestMeals,
  localizeForTest,
  makeTestFood,
  type TestFoodOverrides,
  type TestInputOptions,
} from "./testFixtures";
import { generateStructuredAIRecommendation } from "../index";

jest.mock("@react-native-async-storage/async-storage", () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("@/src/storage", () => {
  const globalBag = globalThis as typeof globalThis & {
    __aiRecMockStorage?: Map<string, string>;
  };
  globalBag.__aiRecMockStorage ??= new Map<string, string>();
  const store = globalBag.__aiRecMockStorage;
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
    },
  };
});

type InputBuilderFirstArg =
  | ((state: NutritionSystemState) => void)
  | Record<MealTime, Food[]>
  | undefined;

const buildWithDefaults = (
  first: InputBuilderFirstArg,
  options: TestInputOptions,
  defaults: TestInputOptions = {},
) => {
  const merged = { ...defaults, ...options };
  if (typeof first === "function") {
    return buildTestRecommendationInput({ ...merged, mutateState: first });
  }
  if (first !== undefined) {
    return buildTestRecommendationInput({ ...merged, meals: first });
  }
  return buildTestRecommendationInput(merged);
};

export const buildInput = (
  first?: InputBuilderFirstArg,
  options: TestInputOptions = {},
) => buildWithDefaults(first, options);

export const buildReferenceInput = (
  first?: InputBuilderFirstArg,
  options: TestInputOptions = {},
) =>
  buildWithDefaults(first, options, {
    date: "2026-12-18",
    now: new Date("2026-12-18T08:00:00"),
    waterMl: 400,
  });

export const makeFood = (
  overrides: TestFoodOverrides,
  defaultWweiaCategory = 11,
): Food => makeTestFood(overrides, defaultWweiaCategory);

export const makeRecommendationFood = (
  overrides: TestFoodOverrides,
): Food => makeFood(overrides, 11);

export const makeReferenceFood = (
  overrides: TestFoodOverrides,
): Food => makeFood(overrides, 0);

export const makeHistoryEntry = (
  day: string,
  mealOrder: number,
  overrides: Partial<FoodLogHistoryEntry> = {},
): FoodLogHistoryEntry => ({
  foodId: overrides.foodId ?? `h-${day}-${mealOrder}`,
  name: overrides.name ?? "Sample Item",
  name_en: overrides.name_en ?? overrides.name ?? "Sample Item",
  name_ar: overrides.name_ar ?? "عنصر تجريبي",
  categoryId: overrides.categoryId ?? 21,
  day,
  timestamp: overrides.timestamp ?? `${day}T13:00:00Z`,
  mealTime: overrides.mealTime ?? MealTime.Lunch,
  mealOrder,
  energy: overrides.energy ?? 400,
  protein: overrides.protein ?? 15,
  carbohydrate: overrides.carbohydrate ?? 45,
  fat: overrides.fat ?? 18,
});

export const buildTwoTimedMeals = (
  firstIso: string,
  secondIso: string,
): Record<MealTime, Food[]> => {
  const meals = createEmptyTestMeals();
  meals[MealTime.Breakfast] = [
    makeReferenceFood({
      id: "sp-1",
      name: "Oats and Yogurt",
      category_id: 1,
      energy: 450,
      protein: 28,
      carbohydrate: 54,
      total_fat: 12,
      fiber_total: 7,
      sodium: 200,
      loggedAt: firstIso,
    }),
  ];
  meals[MealTime.Lunch] = [
    makeReferenceFood({
      id: "sp-2",
      name: "Grilled Chicken Salad",
      category_id: 1,
      energy: 500,
      protein: 42,
      carbohydrate: 36,
      total_fat: 16,
      fiber_total: 6,
      sodium: 450,
      loggedAt: secondIso,
    }),
  ];
  return meals;
};

export const getMockStorage = (): Map<string, string> =>
  (globalThis as typeof globalThis & {
    __aiRecMockStorage: Map<string, string>;
  }).__aiRecMockStorage;

export const assertCleanInBothLanguages = (
  input: ReturnType<typeof buildInput>,
  check?: (
    recommendation: ReturnType<typeof generateStructuredAIRecommendation>,
    localized: ReturnType<typeof localizeForTest>,
    lang: "en" | "ar",
  ) => void,
): void => {
  for (const lang of ["en", "ar"] as const) {
    const recommendation = generateStructuredAIRecommendation(input, lang);
    const localized = localizeForTest(recommendation, lang);
    check?.(recommendation, localized, lang);
    const copy = collectLocalizedCopyStrings(localized);
    assertNoLocalizationLeaks(copy);
    for (const value of copy) {
      expect(value).not.toMatch(/(^|[^A-Za-z0-9_])aiRecommendation(?:\.|$)/);
    }
  }
};

export {
  assertNoLocalizationLeaks,
  Storage,
  createEmptyTestMeals,
  localizeForTest,
};
