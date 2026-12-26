import type { FoodItem } from "../../voiceMatcher";

/**
 * USDA-grounded derived food parts kept outside `FOOD_CATALOG` so existing
 * catalog-length invariants stay intact while sub-part expressions
 * (e.g. egg whites / egg yolks) resolve cleanly as independent nutrition items.
 */
export const VOICE_FOOD_PART_CATALOG: readonly FoodItem[] = [
  {
    id: "local-egg-white",
    name: "Egg white, cooked",
    name_en: "Egg white, cooked",
    name_ar: "بياض بيض مطبوخ",
    calories: 52,
    protein: 10.9,
    carbs: 0.73,
    fat: 0.17,
    measurements: [
      {
        id: "m-egg-white-large",
        type: "piece",
        unit: 33,
        description: "1 large egg white (33g)",
        description_en: "1 large egg white (33g)",
        description_ar: "بياض بيضة كبيرة (33 غرام)",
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
  },
  {
    id: "local-egg-yolk",
    name: "Egg yolk, cooked",
    name_en: "Egg yolk, cooked",
    name_ar: "صفار بيض مطبوخ",
    calories: 322,
    protein: 15.9,
    carbs: 3.6,
    fat: 26.5,
    measurements: [
      {
        id: "m-egg-yolk-large",
        type: "piece",
        unit: 17,
        description: "1 large egg yolk (17g)",
        description_en: "1 large egg yolk (17g)",
        description_ar: "صفار بيضة كبيرة (17 غرام)",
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
  },
];

export const withVoiceFoodParts = (
  catalogFoods: readonly FoodItem[],
): FoodItem[] => {
  const existingIds = new Set(catalogFoods.map((food) => food.id));
  const missingParts = VOICE_FOOD_PART_CATALOG.filter(
    (part) => !existingIds.has(part.id),
  );
  return missingParts.length > 0
    ? [...catalogFoods, ...missingParts]
    : [...catalogFoods];
};
