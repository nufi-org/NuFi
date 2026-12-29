import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";

export const makeHistoryEntry = (
  overrides: Partial<FoodLogHistoryEntry> & {
    foodId: string;
    timestamp: string;
    mealOrder: number;
  },
): FoodLogHistoryEntry => ({
  name: overrides.foodId,
  name_en: overrides.foodId,
  name_ar: overrides.foodId,
  energy: 100,
  protein: 5,
  carbohydrate: 10,
  fat: 2,
  image: "",
  categoryId: 9,
  day: overrides.day ?? "2026-05-10",
  ...overrides,
});

const buildContextMatchHistory = (): FoodLogHistoryEntry[] => [
  makeHistoryEntry({
    foodId: "local-chicken",
    name_en: "Chicken",
    day: "2026-05-09",
    mealOrder: 2,
    timestamp: new Date(2026, 4, 9, 13, 0, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "local-chicken",
    name_en: "Chicken",
    day: "2026-05-10",
    mealOrder: 2,
    timestamp: new Date(2026, 4, 10, 12, 45, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "local-chicken",
    name_en: "Chicken",
    day: "2026-05-11",
    mealOrder: 2,
    timestamp: new Date(2026, 4, 11, 13, 30, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "local-brown-rice",
    name_en: "Brown rice",
    day: "2026-05-10",
    mealOrder: 2,
    timestamp: new Date(2026, 4, 10, 12, 45, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "local-brown-rice",
    name_en: "Brown rice",
    day: "2026-05-11",
    mealOrder: 2,
    timestamp: new Date(2026, 4, 11, 13, 30, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "local-apple",
    name_en: "Apple",
    day: "2026-05-11",
    mealOrder: 2,
    timestamp: new Date(2026, 4, 11, 14, 0, 0, 0).toISOString(),
  }),
];

const buildContextMismatchHistory = (): FoodLogHistoryEntry[] => [
  makeHistoryEntry({
    foodId: "local-oats",
    name_en: "Oats",
    day: "2026-05-12",
    mealOrder: 1,
    timestamp: new Date(2026, 4, 12, 8, 30, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "local-banana",
    name_en: "Banana",
    day: "2026-05-08",
    mealOrder: 3,
    timestamp: new Date(2026, 4, 8, 13, 0, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "local-egg",
    name_en: "Egg",
    day: "2026-05-08",
    mealOrder: 2,
    timestamp: new Date(2026, 4, 8, 20, 0, 0, 0).toISOString(),
  }),
];

export const buildContextHistory = (): FoodLogHistoryEntry[] => [
  ...buildContextMismatchHistory(),
  ...buildContextMatchHistory(),
];

export const buildFrequencyHistory = (): FoodLogHistoryEntry[] => [
  makeHistoryEntry({
    foodId: "local-oats",
    day: "2026-05-09",
    mealOrder: 1,
    timestamp: new Date(2026, 4, 9, 8, 15, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "local-oats",
    day: "2026-05-10",
    mealOrder: 1,
    timestamp: new Date(2026, 4, 10, 8, 30, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "local-oats",
    day: "2026-05-11",
    mealOrder: 1,
    timestamp: new Date(2026, 4, 11, 8, 45, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "local-banana",
    day: "2026-05-11",
    mealOrder: 1,
    timestamp: new Date(2026, 4, 11, 8, 0, 0, 0).toISOString(),
  }),
  ...["06", "07", "08", "09", "10"].map((d) =>
    makeHistoryEntry({
      foodId: "local-banana",
      day: `2026-05-${d}`,
      mealOrder: 3,
      timestamp: new Date(2026, 4, Number(d), 20, 0, 0, 0).toISOString(),
    }),
  ),
];

const buildTierUnrelatedHistory = (): FoodLogHistoryEntry[] => [
  makeHistoryEntry({
    foodId: "local-oats",
    name: "Oats, cooked",
    name_en: "Oats, cooked",
    name_ar: "شوفان مطبوخ",
    categoryId: 8,
    day: "2026-05-12",
    mealOrder: 1,
    mealTime: "breakfast",
    timestamp: new Date(2026, 4, 12, 8, 0, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "local-apple",
    name: "Apple",
    name_en: "Apple",
    name_ar: "تفاح",
    categoryId: 9,
    day: "2026-05-11",
    mealOrder: 2,
    mealTime: "lunch",
    timestamp: new Date(2026, 4, 11, 13, 0, 0, 0).toISOString(),
  }),
];

const buildTierChickenHistory = (): FoodLogHistoryEntry[] => [
  makeHistoryEntry({
    foodId: "usda-171477",
    name: "Chicken, broilers or fryers, breast, meat only, cooked, roasted",
    name_en: "Chicken, broilers or fryers, breast, meat only, cooked, roasted",
    name_ar: "دجاج، صدر، مطبوخ، مشوي",
    categoryId: 5,
    day: "2026-05-11",
    mealOrder: 2,
    mealTime: "lunch",
    timestamp: new Date(2026, 4, 11, 13, 15, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "usda-171077",
    name: "Chicken, broilers or fryers, thigh, meat only, cooked, roasted",
    name_en: "Chicken, broilers or fryers, thigh, meat only, cooked, roasted",
    name_ar: "دجاج، فخذ، مطبوخ، مشوي",
    categoryId: 5,
    day: "2026-05-10",
    mealOrder: 2,
    mealTime: "lunch",
    timestamp: new Date(2026, 4, 10, 12, 45, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "usda-171077",
    name: "Chicken, broilers or fryers, thigh, meat only, cooked, roasted",
    name_en: "Chicken, broilers or fryers, thigh, meat only, cooked, roasted",
    name_ar: "دجاج، فخذ، مطبوخ، مشوي",
    categoryId: 5,
    day: "2026-05-09",
    mealOrder: 2,
    mealTime: "lunch",
    timestamp: new Date(2026, 4, 9, 13, 10, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "usda-171077",
    name: "Chicken, broilers or fryers, thigh, meat only, cooked, roasted",
    name_en: "Chicken, broilers or fryers, thigh, meat only, cooked, roasted",
    name_ar: "دجاج، فخذ، مطبوخ، مشوي",
    categoryId: 5,
    day: "2026-05-08",
    mealOrder: 3,
    mealTime: "dinner",
    timestamp: new Date(2026, 4, 8, 20, 0, 0, 0).toISOString(),
  }),
];

const buildTierSideHistory = (): FoodLogHistoryEntry[] => [
  makeHistoryEntry({
    foodId: "usda-171534",
    name: "Chicken, broilers or fryers, wing, meat only, cooked, roasted",
    name_en: "Chicken, broilers or fryers, wing, meat only, cooked, roasted",
    name_ar: "دجاج، جناح، مطبوخ، مشوي",
    categoryId: 5,
    day: "2026-05-10",
    mealOrder: 3,
    mealTime: "dinner",
    timestamp: new Date(2026, 4, 10, 14, 0, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "usda-171450",
    name: "Chicken, broilers or fryers, drumstick, meat only, cooked, roasted",
    name_en: "Chicken, broilers or fryers, drumstick, meat only, cooked, roasted",
    name_ar: "دجاج، دبوس، مطبوخ، مشوي",
    categoryId: 5,
    day: "2026-05-07",
    mealOrder: 2,
    timestamp: new Date(2026, 4, 7, 21, 0, 0, 0).toISOString(),
  }),
  makeHistoryEntry({
    foodId: "local-chicken",
    name: "Chicken breast, cooked",
    name_en: "Chicken breast, cooked",
    name_ar: "صدر دجاج مطبوخ",
    categoryId: 5,
    day: "2026-05-06",
    mealOrder: 1,
    mealTime: "breakfast",
    timestamp: new Date(2026, 4, 6, 7, 30, 0, 0).toISOString(),
  }),
];

export const buildTierRankingHistory = (): FoodLogHistoryEntry[] => [
  ...buildTierUnrelatedHistory(),
  ...buildTierChickenHistory(),
  ...buildTierSideHistory(),
];
