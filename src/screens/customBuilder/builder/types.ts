import type { RecipeComponentSnapshot, RecipeUnit } from "@/src/utils/customRecipes";

export type BuilderComponent = {
  key: string;
  foodId: string;
  quantity: string;
  unit: RecipeUnit;
  snapshot?: RecipeComponentSnapshot;
};
