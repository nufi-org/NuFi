import type { FoodVisualAssetKey, FoodVisualInput, FoodVisualVariant } from "./types";
import { resolvePureFoodVisual } from "./resolveFoodVisual";

export type FoodVisualSource = number | { uri: string };

type AssetPair = { light: FoodVisualSource; dark: FoodVisualSource };

const lightSources: Record<FoodVisualAssetKey, FoodVisualSource> = {
  dish_apple: require("../../assets/foodVisuals/dish_apple_light.png"),
  dish_banana: require("../../assets/foodVisuals/dish_banana_light.png"),
  dish_egg: require("../../assets/foodVisuals/dish_egg_light.png"),
  dish_chicken: require("../../assets/foodVisuals/dish_chicken_light.png"),
  dish_rice: require("../../assets/foodVisuals/dish_rice_light.png"),
  dish_oats: require("../../assets/foodVisuals/dish_oats_light.png"),
  dish_bread: require("../../assets/foodVisuals/dish_bread_light.png"),
  dish_milk: require("../../assets/foodVisuals/dish_milk_light.png"),
  dish_fish: require("../../assets/foodVisuals/dish_fish_light.png"),
  dish_beef: require("../../assets/foodVisuals/dish_beef_light.png"),
  cat_fruits: require("../../assets/foodVisuals/cat_fruits_light.png"),
  cat_vegetables: require("../../assets/foodVisuals/cat_vegetables_light.png"),
  cat_dairy: require("../../assets/foodVisuals/cat_dairy_light.png"),
  cat_grains: require("../../assets/foodVisuals/cat_grains_light.png"),
  cat_meat_poultry: require("../../assets/foodVisuals/cat_meat_poultry_light.png"),
  cat_seafood: require("../../assets/foodVisuals/cat_seafood_light.png"),
  cat_bakery: require("../../assets/foodVisuals/cat_bakery_light.png"),
  cat_beverage: require("../../assets/foodVisuals/cat_beverage_light.png"),
  cat_snacks_sweets: require("../../assets/foodVisuals/cat_snacks_sweets_light.png"),
  cat_legumes_nuts: require("../../assets/foodVisuals/cat_legumes_nuts_light.png"),
  cat_fats_oils: require("../../assets/foodVisuals/cat_fats_oils_light.png"),
  cat_prepared_meals: require("../../assets/foodVisuals/cat_prepared_meals_light.png"),
  indicator_packaged: require("../../assets/foodVisuals/indicator_packaged_light.png"),
  badge_micronutrient: require("../../assets/foodVisuals/badge_micronutrient_light.png"),
};

const darkSources: Record<FoodVisualAssetKey, FoodVisualSource> = {
  dish_apple: require("../../assets/foodVisuals/dish_apple_dark.png"),
  dish_banana: require("../../assets/foodVisuals/dish_banana_dark.png"),
  dish_egg: require("../../assets/foodVisuals/dish_egg_dark.png"),
  dish_chicken: require("../../assets/foodVisuals/dish_chicken_dark.png"),
  dish_rice: require("../../assets/foodVisuals/dish_rice_dark.png"),
  dish_oats: require("../../assets/foodVisuals/dish_oats_dark.png"),
  dish_bread: require("../../assets/foodVisuals/dish_bread_dark.png"),
  dish_milk: require("../../assets/foodVisuals/dish_milk_dark.png"),
  dish_fish: require("../../assets/foodVisuals/dish_fish_dark.png"),
  dish_beef: require("../../assets/foodVisuals/dish_beef_dark.png"),
  cat_fruits: require("../../assets/foodVisuals/cat_fruits_dark.png"),
  cat_vegetables: require("../../assets/foodVisuals/cat_vegetables_dark.png"),
  cat_dairy: require("../../assets/foodVisuals/cat_dairy_dark.png"),
  cat_grains: require("../../assets/foodVisuals/cat_grains_dark.png"),
  cat_meat_poultry: require("../../assets/foodVisuals/cat_meat_poultry_dark.png"),
  cat_seafood: require("../../assets/foodVisuals/cat_seafood_dark.png"),
  cat_bakery: require("../../assets/foodVisuals/cat_bakery_dark.png"),
  cat_beverage: require("../../assets/foodVisuals/cat_beverage_dark.png"),
  cat_snacks_sweets: require("../../assets/foodVisuals/cat_snacks_sweets_dark.png"),
  cat_legumes_nuts: require("../../assets/foodVisuals/cat_legumes_nuts_dark.png"),
  cat_fats_oils: require("../../assets/foodVisuals/cat_fats_oils_dark.png"),
  cat_prepared_meals: require("../../assets/foodVisuals/cat_prepared_meals_dark.png"),
  indicator_packaged: require("../../assets/foodVisuals/indicator_packaged_dark.png"),
  badge_micronutrient: require("../../assets/foodVisuals/badge_micronutrient_dark.png"),
};

const ASSET_PAIRS: Record<FoodVisualAssetKey, AssetPair> = Object.fromEntries(
  (Object.keys(lightSources) as FoodVisualAssetKey[]).map((key) => [
    key,
    { light: lightSources[key], dark: darkSources[key] },
  ]),
) as Record<FoodVisualAssetKey, AssetPair>;

export const getFoodVisualSource = (
  key: FoodVisualAssetKey,
  variant: FoodVisualVariant,
): FoodVisualSource => ASSET_PAIRS[key][variant];

export interface ResolvedFoodVisualAsset {
  tier: "exact" | "canonical" | "category" | "micronutrient" | "packaged" | "fallback";
  key: FoodVisualAssetKey | null;
  source: FoodVisualSource | null;
  variant: FoodVisualVariant;
  symbolic: boolean;
}

export const resolveFoodVisualAsset = (
  input: FoodVisualInput,
  options: { isDark?: boolean } = {},
): ResolvedFoodVisualAsset => {
  const variant: FoodVisualVariant = options.isDark ? "dark" : "light";
  const resolution = resolvePureFoodVisual(input);
  if (resolution.key) {
    return {
      tier: resolution.tier,
      key: resolution.key,
      source: getFoodVisualSource(resolution.key, variant),
      variant,
      symbolic: resolution.symbolic,
    };
  }
  if (resolution.imageUri) {
    return {
      tier: resolution.tier,
      key: null,
      source: { uri: resolution.imageUri },
      variant,
      symbolic: false,
    };
  }
  return {
    tier: resolution.tier,
    key: null,
    source: null,
    variant,
    symbolic: resolution.symbolic,
  };
};
