export type LocalFoodDetails = {
  id: string;
  name: string;
  protein: number;
  fat: number;
  energy: number;
  image: string;
  alcohol: number;
  caffeine: number;
  calcium: number;
  carbohydrate: number;
  category_description: string;
  cholesterol: number;
  fatty_acids: number;
  fiber_total: number;
  foodName: string;
  food_code: number;
  highResImage: string;
  imageName: string;
  iron: number;
  lowResImage: string;
  magnesium: number;
  main_food_description: string;
  multiplier: number;
  phosphorus: number;
  potassium: number;
  selenium: number;
  sodium: number;
  sugars_total: number;
  total_fat: number;
  vitamin_a: number;
  vitamin_b_12: number;
  vitamin_c: number;
  vitamin_d: number;
  vitamin_e: number;
  vitamin_k: number;
  water: number;
  wweia_category_number: number;
  zinc: number;
  measurements: { type: string; unit: number; description: string }[];
};

const createFood = (
  id: string,
  name: string,
  energy: number,
  protein: number,
  carbohydrate: number,
  fat: number,
  fiber: number,
  category: string,
  foodCode: number,
): LocalFoodDetails => ({
  id,
  name,
  protein,
  fat,
  energy,
  image: "",
  alcohol: 0,
  caffeine: 0,
  calcium: 0,
  carbohydrate,
  category_description: category,
  cholesterol: 0,
  fatty_acids: fat,
  fiber_total: fiber,
  foodName: name,
  food_code: foodCode,
  highResImage: "",
  imageName: "",
  iron: 0,
  lowResImage: "",
  magnesium: 0,
  main_food_description: `Nutrition values per 100 g of ${name.toLowerCase()}.`,
  multiplier: 1,
  phosphorus: 0,
  potassium: 0,
  selenium: 0,
  sodium: 0,
  sugars_total: 0,
  total_fat: fat,
  vitamin_a: 0,
  vitamin_b_12: 0,
  vitamin_c: 0,
  vitamin_d: 0,
  vitamin_e: 0,
  vitamin_k: 0,
  water: 0,
  wweia_category_number: 0,
  zinc: 0,
  measurements: [
    { type: "serving", unit: 100, description: "100 g serving" },
    { type: "gram", unit: 1, description: "1 gram" },
  ],
});

export const FOOD_CATALOG: LocalFoodDetails[] = [
  createFood("local-apple", "Apple", 52, 0.3, 13.8, 0.2, 2.4, "Fruit", 1),
  createFood("local-banana", "Banana", 89, 1.1, 22.8, 0.3, 2.6, "Fruit", 2),
  createFood(
    "local-chicken",
    "Chicken breast, cooked",
    165,
    31,
    0,
    3.6,
    0,
    "Meat",
    3,
  ),
  createFood(
    "local-brown-rice",
    "Brown rice, cooked",
    123,
    2.7,
    25.6,
    1,
    1.6,
    "Grain",
    4,
  ),
  createFood("local-egg", "Egg, boiled", 155, 12.6, 1.1, 10.6, 0, "Protein", 5),
  createFood(
    "local-oats",
    "Oats, cooked",
    71,
    2.5,
    12,
    1.5,
    1.7,
    "Grain",
    6,
  ),
];

export const findFood = (id: string) =>
  FOOD_CATALOG.find((food) => food.id === id);
