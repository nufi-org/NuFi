export interface FoodMicronutrientFields {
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
}

export interface FoodAddonMetadataFields {
  item_type?: "food" | "drink";
  addon_id?: string;
  addon_name?: string;
  serving_description?: string;
  serving_description_ar?: string;
}
