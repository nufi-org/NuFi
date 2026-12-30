import type { Food } from "@/src/screens/home/types";
import { detectFoodSignals } from "../foodSignals";

const makeFood = (overrides: Partial<Food> & { name: string }): Food => {
  const { category_id, sugars_total, energy, name, ...rest } = overrides;
  return {
    id: overrides.name,
    multiplier: 1,
    alcohol: 0,
    caffeine: 0,
    calcium: 0,
    carbohydrate: 20,
    category_description: "",
    category_id,
    cholesterol: 0,
    energy: energy ?? 200,
    fatty_acids: 0,
    fiber_total: 0,
    foodName: overrides.name,
    name: overrides.name,
    name_en: overrides.name,
    name_ar: "",
    food_code: "1",
    highResImage: "",
    imageName: "",
    iron: 0,
    lowResImage: "",
    magnesium: 0,
    main_food_description: overrides.name,
    main_food_description_ar: "",
    phosphorus: 0,
    potassium: 0,
    protein: 0,
    selenium: 0,
    sodium: 0,
    sugars_total: sugars_total ?? 0,
    total_fat: 0,
    vitamin_a: 0,
    vitamin_b_12: 0,
    vitamin_c: 0,
    vitamin_d: 0,
    vitamin_e: 0,
    vitamin_k: 0,
    water: 0,
    wweia_category_number: 0,
    zinc: 0,
    ...rest,
  };
};

describe("detectFoodSignals free/added sugar estimate", () => {
  it("excludes plain dairy/egg and whole fruit from the estimate", () => {
    const result = detectFoodSignals({
      meals: {
        breakfast: [
          makeFood({
            name: "Whole Milk",
            category_id: 9,
            sugars_total: 12,
            energy: 200,
          }),
        ],
        lunch: [
          makeFood({
            name: "Apple",
            category_id: 11,
            sugars_total: 19,
            energy: 100,
          }),
        ],
      },
    });

    expect(result.sugarPct).toBe(0);
  });

  it("counts fruit juice and sugary drinks even inside fruit category", () => {
    const result = detectFoodSignals({
      meals: {
        breakfast: [
          makeFood({
            name: "Orange Juice",
            category_id: 11,
            sugars_total: 24,
            energy: 120,
          }),
        ],
      },
    });

    expect(result.sugarPct).toBeCloseTo(80, 1);
  });

  it("keeps the conservative count when category data is missing", () => {
    const result = detectFoodSignals({
      meals: {
        lunch: [
          makeFood({
            name: "Sweet Dessert",
            sugars_total: 15,
            energy: 200,
          }),
        ],
      },
    });

    expect(result.sugarPct).toBeCloseTo(30, 1);
  });
});
