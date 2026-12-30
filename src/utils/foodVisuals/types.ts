export type FoodVisualTier =
  | "exact"
  | "canonical"
  | "category"
  | "micronutrient"
  | "packaged"
  | "fallback";

export type FoodVisualAssetKey =
  | "dish_apple"
  | "dish_banana"
  | "dish_egg"
  | "dish_chicken"
  | "dish_rice"
  | "dish_oats"
  | "dish_bread"
  | "dish_milk"
  | "dish_fish"
  | "dish_beef"
  | "cat_fruits"
  | "cat_vegetables"
  | "cat_dairy"
  | "cat_grains"
  | "cat_meat_poultry"
  | "cat_seafood"
  | "cat_bakery"
  | "cat_beverage"
  | "cat_snacks_sweets"
  | "cat_legumes_nuts"
  | "cat_fats_oils"
  | "cat_prepared_meals"
  | "indicator_packaged"
  | "badge_micronutrient";

export type FoodVisualVariant = "light" | "dark";

export interface FoodVisualInput {
  id?: string;
  name?: string;
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
  categoryId?: number | string;
  image?: string;
}

export interface PureFoodVisualResolution {
  tier: FoodVisualTier;
  key: FoodVisualAssetKey | null;
  imageUri?: string;
  symbolic: boolean;
}
