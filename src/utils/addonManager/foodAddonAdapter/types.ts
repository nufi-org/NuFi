import type { LocalFoodDetails } from "@/src/mocks/foodCatalog";
import type { SearchableFoodInput } from "@/src/utils/foodSearch/indexBuilder";

export type UnknownRecord = Record<string, unknown>;

export type AddonFoodSource = "addon";

export interface AddonFoodMeasurement {
  id?: string;
  type: string;
  unit: number;
  description: string;
  description_en?: string;
  description_ar?: string;
}

export interface AddonAdditionalNutrient {
  id: number;
  amount: number;
  name_en: string;
  name_ar: string;
  unit_en: string;
  unit_ar: string;
  group: string;
}

export type AddonFoodDetails = LocalFoodDetails & {
  addon_id?: string;
  addon_name?: string;
  item_type?: "food" | "drink";
  serving_description?: string;
  serving_description_ar?: string;
  ingredients_text?: string;
};

export interface AddonFoodRecord {
  id: string;
  addonId: string;
  addonName?: string;
  name: string;
  name_en: string;
  name_ar: string;
  aliases: string[];
  description?: string;
  description_ar?: string;
  ingredients?: string;
  servingDescription?: string;
  servingDescriptionAr?: string;
  image: string;
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
  fiber_total: number;
  sugars_total: number;
  fatty_acids: number;
  cholesterol: number;
  water: number;
  alcohol: number;
  caffeine: number;
  sodium: number;
  potassium: number;
  magnesium: number;
  iron: number;
  zinc: number;
  calcium: number;
  phosphorus: number;
  iodine: number;
  selenium: number;
  copper: number;
  vitamin_a: number;
  vitamin_b_12: number;
  vitamin_c: number;
  vitamin_d: number;
  vitamin_e: number;
  vitamin_k: number;
  folate: number;
  scalarNutrients: Record<string, number>;
  categoryId: number;
  categoryDescription?: string;
  categoryDescriptionAr?: string;
  itemType: "food" | "drink";
  measurements: AddonFoodMeasurement[];
  additionalNutrients: AddonAdditionalNutrient[];
  details: AddonFoodDetails;
}

export interface AddonFoodCatalogEntry {
  record: AddonFoodRecord;
  details: AddonFoodDetails;
  searchInput: SearchableFoodInput;
}

export interface AddonFoodCatalog {
  entries: AddonFoodCatalogEntry[];
  byId: Map<string, AddonFoodCatalogEntry>;
  categories: Map<number, { en: string; ar: string; icon: string }>;
  signature: string;
}
