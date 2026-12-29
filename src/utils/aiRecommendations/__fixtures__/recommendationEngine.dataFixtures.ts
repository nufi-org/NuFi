import { MealTime, type Food } from "@/src/screens/home/types";
import type { NutritionSystemState } from "@/src/types/nutritionSystem";
import {
  buildTestRecommendationInput,
  createEmptyTestMeals,
  makeTestFood,
  type TestFoodOverrides,
  type TestInputOptions,
} from "./testFixtures";

const makeFood = (overrides: TestFoodOverrides): Food => makeTestFood(overrides, 11);

const buildInput = (
  mutateState?: (state: NutritionSystemState) => void,
  overrides?: Omit<TestInputOptions, "mutateState">,
) => buildTestRecommendationInput({ ...overrides, mutateState });

export const buildThyroidMedicationInput = () => {
  const meals = createEmptyTestMeals();
  meals[MealTime.Lunch] = [
    makeFood({
      id: "fries-ar",
      name: "بطاطس مقلية",
      name_en: "Side Dish",
      name_ar: "بطاطس مقلية",
      category_id: 11,
      energy: 360,
      protein: 4,
      carbohydrate: 48,
      total_fat: 18,
      fatty_acids: 4,
      sodium: 340,
    }),
    makeFood({
      id: "liver-1",
      name: "Beef Liver",
      name_ar: "كبدة بقري",
      category_id: 5,
      energy: 220,
      protein: 28,
      carbohydrate: 5,
      total_fat: 6,
      sodium: 110,
    }),
  ];

  return buildInput(
    (state) => {
      state.profile.healthConditions =
        "gout, anemia, IBS acid reflux, PCOS, high LDL cholesterol, hypothyroid";
      state.profile.medications = "levothyroxine, ozempic semaglutide, warfarin";
    },
    { meals, now: new Date("2026-12-18T14:30:00"), waterMl: 1800 },
  );
};

const buildGrapefruitLunchFoodsPartOne = (): Food[] => [
  makeFood({
    id: "gf-1",
    name: "عصير جريب فروت",
    name_en: "Grapefruit Juice",
    name_ar: "عصير جريب فروت",
    category_id: 14,
    energy: 110,
    protein: 1,
    carbohydrate: 26,
    total_fat: 0,
    sugars_total: 22,
    fiber_total: 0,
    sodium: 5,
  }),
  makeFood({
    id: "bread-1",
    name: "خبز قمح",
    name_en: "Wheat Bread",
    name_ar: "خبز قمح",
    category_id: 17,
    energy: 180,
    protein: 6,
    carbohydrate: 34,
    total_fat: 2,
    fiber_total: 3,
    sodium: 280,
  }),
  makeFood({
    id: "pep-1",
    name: "ببروني",
    name_en: "Pepperoni Slices",
    name_ar: "ببروني",
    category_id: 5,
    energy: 210,
    protein: 10,
    carbohydrate: 1,
    total_fat: 18,
    fatty_acids: 7,
    sodium: 700,
  }),
];

const buildGrapefruitLunchFoodsPartTwo = (): Food[] => [
  makeFood({
    id: "spin-1",
    name: "سبانخ",
    name_en: "Fresh Spinach",
    name_ar: "سبانخ",
    category_id: 11,
    energy: 25,
    protein: 3,
    carbohydrate: 4,
    total_fat: 0,
    fiber_total: 2,
    sodium: 70,
  }),
  makeFood({
    id: "soda-fl",
    name: "Sweet Soda",
    name_ar: "مشروب غازي",
    category_id: 14,
    energy: 150,
    protein: 0,
    carbohydrate: 39,
    total_fat: 0,
    sugars_total: 39,
    fiber_total: 0,
  }),
];

export const buildGrapefruitMedicationFixture = () => {
  const meals = createEmptyTestMeals();
  meals[MealTime.Lunch] = [
    ...buildGrapefruitLunchFoodsPartOne(),
    ...buildGrapefruitLunchFoodsPartTwo(),
  ];

  return {
    input: buildInput(
      (state) => {
        state.profile.healthConditions =
          "fatty liver MASLD, حصوات الكلى kidney stones, celiac, lactose intolerance, osteoporosis, migraine, gallbladder stones";
        state.profile.medications =
          "atorvastatin, prednisone, omeprazole, metformin, amoxicillin antibiotic";
        state.profile.goal = "cut";
        state.profile.goalPace = "aggressive";
      },
      { meals, now: new Date("2026-12-18T15:00:00"), waterMl: 1200 },
    ),
    expectedFoodImpacts: [
      ["gf-1", "aiRecommendation.foodImpacts.grapefruitDrugCaution"],
      ["bread-1", "aiRecommendation.foodImpacts.celiacGlutenCaution"],
      ["soda-fl", "aiRecommendation.foodImpacts.fattyLiverFructoseCaution"],
      ["pep-1", "aiRecommendation.foodImpacts.migraineNitrateCaution"],
      ["spin-1", "aiRecommendation.foodImpacts.kidneyStonesOxalateTip"],
    ] as [string, string][],
  };
};

export interface NonMealScoreScenario {
  label: string;
  waterMl: number;
  mutate?: (state: NutritionSystemState) => void;
  meals?: () => Record<MealTime, Food[]>;
  expectedScenario: string;
  expectedCommentKey?: string;
  expectedHydration?: number;
  checkRecovery: boolean;
  checkHydrationNumber?: boolean;
}

const buildSingleFoodMeals = (
  mealTime: MealTime,
  foodOverrides: TestFoodOverrides,
): Record<MealTime, Food[]> => {
  const meals = createEmptyTestMeals();
  meals[mealTime] = [makeFood(foodOverrides)];
  return meals;
};

const buildSupplementsOnlyMeals = () =>
  buildSingleFoodMeals(MealTime.Supplements, {
    id: "supp-vit-d",
    name: "Vitamin D3 Supplement",
    energy: 0,
    protein: 0,
    carbohydrate: 0,
    total_fat: 0,
    vitamin_d: 25,
  });

const buildZeroCalorieWaterDrinkMeals = () =>
  buildSingleFoodMeals(MealTime.Drink, {
    id: "plain-water-drink",
    name: "Water",
    category_id: 14,
    energy: 0,
    protein: 0,
    carbohydrate: 0,
    total_fat: 0,
    water: 250,
  });

export const nonMealScoreScenarios: NonMealScoreScenario[] = [
  {
    label: "water-only reaching target",
    waterMl: 3000,
    expectedScenario: "water_only_day",
    expectedCommentKey: "aiRecommendation.summary.waterOnly",
    expectedHydration: 10,
    checkRecovery: false,
  },
  {
    label: "recovery-only with sleep",
    waterMl: 0,
    mutate: (s: NutritionSystemState) => {
      s.weeklySchedule.friday.executionLog.sleepHours = 8;
      s.weeklySchedule.friday.executionLog.sleepQuality = 4;
    },
    expectedScenario: "recovery_only_day",
    checkRecovery: true,
  },
  {
    label: "supplements-only",
    waterMl: 0,
    meals: buildSupplementsOnlyMeals,
    expectedScenario: "supplements_only_day",
    checkRecovery: false,
  },
  {
    label: "water + sleep non-meal partial",
    waterMl: 1200,
    mutate: (s: NutritionSystemState) => {
      s.weeklySchedule.friday.executionLog.sleepHours = 7.5;
    },
    expectedScenario: "non_meal_partial_day",
    checkRecovery: true,
    checkHydrationNumber: true,
  },
  {
    label: "zero-calorie water drink",
    waterMl: 500,
    meals: buildZeroCalorieWaterDrinkMeals,
    expectedScenario: "water_only_day",
    checkRecovery: false,
  },
];

export const buildFoodQualityMeals = (): Record<MealTime, Food[]> => {
  const meals = createEmptyTestMeals();
  meals[MealTime.Lunch] = [
    makeFood({
      id: "burger-1",
      name: "Double Cheeseburger & Fries",
      category_id: 21,
      energy: 780,
      protein: 28,
      carbohydrate: 62,
      total_fat: 45,
      fatty_acids: 16,
      sugars_total: 14,
      fiber_total: 1,
      sodium: 1380,
    }),
    makeFood({
      id: "soda-1",
      name: "Cola Soda",
      category_id: 14,
      energy: 150,
      protein: 0,
      carbohydrate: 39,
      total_fat: 0,
      fatty_acids: 0,
      sugars_total: 39,
      fiber_total: 0,
      sodium: 45,
    }),
  ];
  meals[MealTime.Dinner] = [
    makeFood({
      id: "salmon-1",
      name: "Wild Baked Salmon",
      category_id: 15,
      energy: 280,
      protein: 34,
      carbohydrate: 0,
      total_fat: 15,
      fatty_acids: 2.5,
      fiber_total: 0,
      sugars_total: 0,
      sodium: 85,
      potassium: 540,
      vitamin_d: 14,
      additionalNutrients: [{ id: 1278, amount: 1.2 }],
    }),
  ];
  return meals;
};
