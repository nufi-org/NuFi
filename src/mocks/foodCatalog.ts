export type LocalFoodDetails = {
  id: string;
  name: string;
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
  protein: number;
  fat: number;
  energy: number;
  image: string;
  alcohol: number;
  caffeine: number;
  calcium: number;
  carbohydrate: number;
  category_id?: number;
  category_description: string;
  category_ar?: string;
  cholesterol: number;
  fatty_acids: number;
  fiber_total: number;
  foodName: string;
  food_code: number;
  food_source?: "foundation" | "sr_legacy" | "fndds" | "addon";
  highResImage: string;
  imageName: string;
  iron: number;
  lowResImage: string;
  magnesium: number;
  main_food_description: string;
  main_food_description_ar?: string;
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
  folate?: number;
  iodine?: number;
  copper?: number;
  vitamin_b_1?: number;
  vitamin_b_2?: number;
  vitamin_b_3?: number;
  vitamin_b_5?: number;
  vitamin_b_6?: number;
  item_type?: "food" | "drink";
  addon_id?: string;
  addon_name?: string;
  serving_description?: string;
  serving_description_ar?: string;
  ingredients_text?: string;
  measurements: {
    id?: string;
    type: string;
    unit: number;
    description: string;
    description_en?: string;
    description_ar?: string;
  }[];
  additionalNutrients?: {
    id: number;
    amount: number;
    name_en: string;
    name_ar: string;
    unit_en: string;
    unit_ar: string;
    group: string;
  }[];
};

const createFood = (
  id: string,
  name: string,
  nameAr: string,
  aliases: string[],
  energy: number,
  protein: number,
  carbohydrate: number,
  fat: number,
  fiber: number,
  category: string,
  categoryAr: string,
  categoryId: number,
  foodCode: number,
): LocalFoodDetails => ({
  id,
  name,
  name_en: name,
  name_ar: nameAr,
  aliases,
  protein,
  fat,
  energy,
  image: "",
  alcohol: 0,
  caffeine: 0,
  calcium: 0,
  carbohydrate,
  category_id: categoryId,
  category_description: category,
  category_ar: categoryAr,
  cholesterol: 0,
  // Hydrated from USDA via LOCAL_TO_USDA_FOOD_ID; do not fabricate saturated fat from total fat.
  fatty_acids: 0,
  fiber_total: fiber,
  foodName: name,
  food_code: foodCode,
  highResImage: "",
  imageName: "",
  iron: 0,
  lowResImage: "",
  magnesium: 0,
  main_food_description: `Nutrition values per 100 g of ${name.toLowerCase()}.`,
  main_food_description_ar: `القيم الغذائية لكل 100 غرام من ${nameAr}.`,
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
  wweia_category_number: categoryId,
  zinc: 0,
  measurements: [
    {
      id: "serving-100",
      type: "serving",
      unit: 100,
      description: "100 g serving",
      description_en: "100 g serving",
      description_ar: "حصة 100 غرام",
    },
    {
      id: "gram-1",
      type: "gram",
      unit: 1,
      description: "1 gram",
      description_en: "1 gram",
      description_ar: "1 غرام",
    },
  ],
});

export const FOOD_CATALOG: LocalFoodDetails[] = [
  createFood(
    "local-apple",
    "Apple",
    "تفاح",
    ["تفاح", "تفاحة", "تفاحه", "apple"],
    52,
    0.3,
    13.8,
    0.2,
    2.4,
    "Fruit",
    "الفواكه",
    9,
    1,
  ),
  createFood(
    "local-banana",
    "Banana",
    "موز",
    ["موز", "موزة", "بنان", "banana"],
    89,
    1.1,
    22.8,
    0.3,
    2.6,
    "Fruit",
    "الفواكه",
    9,
    2,
  ),
  createFood(
    "local-chicken",
    "Chicken breast, cooked",
    "صدر دجاج مطبوخ",
    ["دجاج", "فراخ", "فرخة", "صدور دجاج", "جاج", "chicken"],
    165,
    31,
    0,
    3.6,
    0,
    "Meat",
    "الدواجن",
    5,
    3,
  ),
  createFood(
    "local-brown-rice",
    "Brown rice, cooked",
    "أرز بني مطبوخ",
    ["أرز", "رز", "تمن", "أرز بني", "rice"],
    123,
    2.7,
    25.6,
    1,
    1.6,
    "Grain",
    "الحبوب والمعكرونة",
    20,
    4,
  ),
  createFood(
    "local-egg",
    "Egg, boiled",
    "بيض مسلوق",
    ["بيض", "بيضة", "دحي", "بيض مسلوق", "egg"],
    155,
    12.6,
    1.1,
    10.6,
    0,
    "Protein",
    "الألبان والبيض",
    1,
    5,
  ),
  createFood(
    "local-oats",
    "Oats, cooked",
    "شوفان مطبوخ",
    ["شوفان", "خرطال", "عصيدة شوفان", "oats", "oatmeal"],
    71,
    2.5,
    12,
    1.5,
    1.7,
    "Grain",
    "حبوب الإفطار",
    8,
    6,
  ),
];

export const findFood = (id: string) =>
  FOOD_CATALOG.find((food) => food.id === id);
