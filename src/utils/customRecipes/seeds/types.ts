import type { SEED_INGREDIENTS } from "./ingredients";

export type SeedIngredientKey = keyof typeof SEED_INGREDIENTS;

export interface SeedRecipeComponent {
  ingredient: SeedIngredientKey;
  grams: number;
}

export type SeedRecipeDishType = "food" | "drink";

export interface SeedRecipeDish {
  id: string;
  canonicalKey: string;
  dishFamilyKey: string;
  variantOf: string | null;
  type: SeedRecipeDishType;
  regions: string[];
  nameEn: string;
  nameAr: string;
  aliases: string[];
  servings: number;
  servingGrams: number;
  components: SeedRecipeComponent[];
}
