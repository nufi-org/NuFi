export interface NutritionList {
  food: Food[];
  id: string;
  createdAt: Date;
  mealTime: MealTime;
}

export interface SupplementEntryMeta {
  catalogId?: string;
  nutrientId: string;
  formId?: string;
  formLabel?: string;
  enteredDose: number;
  enteredUnit: "mg" | "mcg" | "IU";
  canonicalDose: number;
  canonicalUnit: "mg" | "mcg";
  isCompoundWeight?: boolean;
  elementalAmount?: number;
  isPreformedRetinol?: boolean;
  preformedRetinolMcg?: number;
  syntheticFolicAcidMcg?: number;
}

export interface Food {
  id: string;
  storedMealId?: string;
  storedFoodIndex?: number;
  loggedDay?: string;
  loggedAt?: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  ingredients_text?: string;
  source?: "food" | "supplement";
  supplementMeta?: SupplementEntryMeta;
  multiplier: number;
  alcohol: number;
  caffeine: number;
  calcium: number;
  carbohydrate: number;
  category_id?: number;
  category_description: string;
  category_ar?: string;
  cholesterol: number;
  energy: number;
  fatty_acids: number;
  fiber_total: number;
  foodName: string;
  name?: string;
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
  food_code: number | string;
  food_source?: "foundation" | "sr_legacy" | "fndds";
  highResImage: string;
  imageName: string;
  iron: number;
  lowResImage: string;
  magnesium: number;
  main_food_description: string;
  main_food_description_ar?: string;
  phosphorus: number;
  potassium: number;
  protein: number;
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
}

export enum MealTime {
  Breakfast = "breakfast",
  Dinner = "dinner",
  Lunch = "lunch",
  Meal4 = "meal_4",
  Meal5 = "meal_5",
  Meal6 = "meal_6",
  Snack = "snack",
  QuickMeal = "quick_meal",
  PreWorkout = "pre_workout",
  PostWorkout = "post_workout",
  Drink = "drink",
  Supplements = "supplements",
}
