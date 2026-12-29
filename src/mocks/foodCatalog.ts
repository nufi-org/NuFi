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

interface CreateFoodParams {
  id: string;
  name: string;
  nameAr: string;
  aliases: string[];
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
  fiber: number;
  category: string;
  categoryAr: string;
  categoryId: number;
  foodCode: number;
}

const buildFoodIdentity = (params: CreateFoodParams) => ({
  id: params.id,
  name: params.name,
  name_en: params.name,
  name_ar: params.nameAr,
  aliases: params.aliases,
  foodName: params.name,
});

const buildFoodMacroFields = (params: CreateFoodParams) => ({
  protein: params.protein,
  fat: params.fat,
  energy: params.energy,
  carbohydrate: params.carbohydrate,
  fiber_total: params.fiber,
  total_fat: params.fat,
});

const buildFoodMetadataFields = (params: CreateFoodParams) => ({
  category_id: params.categoryId,
  category_description: params.category,
  category_ar: params.categoryAr,
  food_code: params.foodCode,
  main_food_description: `Nutrition values per 100 g of ${params.name.toLowerCase()}.`,
  main_food_description_ar: `القيم الغذائية لكل 100 غرام من ${params.nameAr}.`,
  wweia_category_number: params.categoryId,
});

const buildFoodZeroNutrients = () => ({
  alcohol: 0,
  caffeine: 0,
  calcium: 0,
  cholesterol: 0,
  // Hydrated from USDA via LOCAL_TO_USDA_FOOD_ID; do not fabricate saturated fat from total fat.
  fatty_acids: 0,
  iron: 0,
  magnesium: 0,
  phosphorus: 0,
  potassium: 0,
  selenium: 0,
  sodium: 0,
  sugars_total: 0,
  vitamin_a: 0,
  vitamin_b_12: 0,
  vitamin_c: 0,
  vitamin_d: 0,
  vitamin_e: 0,
  vitamin_k: 0,
  water: 0,
  zinc: 0,
});

const buildFoodMeasurements = () => [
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
];

const createFood = (params: CreateFoodParams): LocalFoodDetails => ({
  ...buildFoodIdentity(params),
  ...buildFoodMacroFields(params),
  ...buildFoodZeroNutrients(),
  ...buildFoodMetadataFields(params),
  image: "",
  highResImage: "",
  imageName: "",
  lowResImage: "",
  multiplier: 1,
  measurements: buildFoodMeasurements(),
});

export const FOOD_CATALOG: LocalFoodDetails[] = [
  createFood({
  id: "local-apple",
  name: "Apple",
  nameAr: "تفاح",
  aliases: ["تفاح", "تفاحة", "تفاحه", "apple"],
  energy: 52,
  protein: 0.3,
  carbohydrate: 13.8,
  fat: 0.2,
  fiber: 2.4,
  category: "Fruit",
  categoryAr: "الفواكه",
  categoryId: 9,
  foodCode: 1,
}),
  createFood({
  id: "local-banana",
  name: "Banana",
  nameAr: "موز",
  aliases: ["موز", "موزة", "بنان", "banana"],
  energy: 89,
  protein: 1.1,
  carbohydrate: 22.8,
  fat: 0.3,
  fiber: 2.6,
  category: "Fruit",
  categoryAr: "الفواكه",
  categoryId: 9,
  foodCode: 2,
}),
  createFood({
  id: "local-chicken",
  name: "Chicken breast, cooked",
  nameAr: "صدر دجاج مطبوخ",
  aliases: ["دجاج", "فراخ", "فرخة", "صدور دجاج", "جاج", "chicken"],
  energy: 165,
  protein: 31,
  carbohydrate: 0,
  fat: 3.6,
  fiber: 0,
  category: "Meat",
  categoryAr: "الدواجن",
  categoryId: 5,
  foodCode: 3,
}),
  createFood({
  id: "local-brown-rice",
  name: "Brown rice, cooked",
  nameAr: "أرز بني مطبوخ",
  aliases: ["أرز", "رز", "تمن", "أرز بني", "rice"],
  energy: 123,
  protein: 2.7,
  carbohydrate: 25.6,
  fat: 1,
  fiber: 1.6,
  category: "Grain",
  categoryAr: "الحبوب والمعكرونة",
  categoryId: 20,
  foodCode: 4,
}),
  createFood({
  id: "local-egg",
  name: "Egg, boiled",
  nameAr: "بيض مسلوق",
  aliases: ["بيض", "بيضة", "دحي", "بيض مسلوق", "egg"],
  energy: 155,
  protein: 12.6,
  carbohydrate: 1.1,
  fat: 10.6,
  fiber: 0,
  category: "Protein",
  categoryAr: "الألبان والبيض",
  categoryId: 1,
  foodCode: 5,
}),
  createFood({
  id: "local-oats",
  name: "Oats, cooked",
  nameAr: "شوفان مطبوخ",
  aliases: ["شوفان", "خرطال", "عصيدة شوفان", "oats", "oatmeal"],
  energy: 71,
  protein: 2.5,
  carbohydrate: 12,
  fat: 1.5,
  fiber: 1.7,
  category: "Grain",
  categoryAr: "حبوب الإفطار",
  categoryId: 8,
  foodCode: 6,
}),
];

export const findFood = (id: string) =>
  FOOD_CATALOG.find((food) => food.id === id);
