import type { LocalFoodDetails } from "@/src/mocks/foodCatalog";

export type MicronutrientGroup =
  | "vitamin"
  | "mineral"
  | "carbohydrate"
  | "fatty_acid"
  | "amino_acid"
  | "other";

export type NutrientIconKey =
  | "caffeine"
  | "calcium"
  | "iron"
  | "magnesium"
  | "phosphorus"
  | "potassium"
  | "sodium"
  | "zinc"
  | "copper"
  | "fluoride"
  | "manganese"
  | "selenium"
  | "vitamin_a"
  | "carotenoid"
  | "vitamin_e"
  | "vitamin_d"
  | "vitamin_c"
  | "vitamin_b1"
  | "vitamin_b2"
  | "vitamin_b3"
  | "vitamin_b5"
  | "vitamin_b6"
  | "folate"
  | "vitamin_b12"
  | "choline"
  | "vitamin_k"
  | "vitamin_b"
  | "cholesterol"
  | "fiber"
  | "sugar"
  | "starch_carb"
  | "water"
  | "energy"
  | "fatty_acid"
  | "amino_acid"
  | "generic";

export interface ScaledMacroSummary {
  calories: number;
  protein: number;
  carbohydrate: number;
  fat: number;
}

export interface ScaledMicronutrient {
  id: number;
  amount: number;
  name_en: string;
  name_ar: string;
  unit_en: string;
  unit_ar: string;
  group: MicronutrientGroup;
  iconKey: NutrientIconKey;
  nutritionInfoKey?: string;
}

export interface GroupedMicronutrients {
  group: MicronutrientGroup;
  items: ScaledMicronutrient[];
}

export const CORE_MACRO_NUTRIENT_IDS = new Set<number>([
  1003, // Protein
  1004, // Total Fat
  1005, // Carbohydrates
  1008, // Calories (kcal)
  1050, // Carbohydrate, by summation
  1085, // Total fat (NLEA)
  2047, // Energy (Atwater General Factors)
  2048, // Energy (Atwater Specific Factors)
]);

export const MICRONUTRIENT_GROUP_ORDER: MicronutrientGroup[] = [
  "vitamin",
  "mineral",
  "carbohydrate",
  "fatty_acid",
  "amino_acid",
  "other",
];

const USDA_TO_NUTRITION_INFO_KEY: Record<number, string> = {
  2000: "sugars",
  1087: "calcium",
  1093: "sodium",
  1253: "cholesterol",
  1079: "fiber",
  1089: "iron",
  1090: "magnesium",
  1057: "caffeine",
  1092: "potassium",
  1103: "selenium",
  1162: "vitamin_c",
  1114: "vitamin_d",
  1110: "vitamin_d",
  1185: "vitamin_k",
  1106: "vitamin_a",
  1104: "vitamin_a",
  1109: "vitamin_e",
};

const EXACT_ICON_KEY_BY_ID: Record<number, NutrientIconKey> = {
  1009: "starch_carb",
  1010: "sugar",
  1011: "sugar",
  1012: "sugar",
  1013: "sugar",
  1014: "sugar",
  1051: "water",
  1057: "caffeine",
  1058: "caffeine",
  1062: "energy",
  1063: "sugar",
  1071: "starch_carb",
  1075: "sugar",
  1076: "starch_carb",
  1077: "starch_carb",
  1079: "fiber",
  1082: "fiber",
  1084: "fiber",
  1087: "calcium",
  1089: "iron",
  1090: "magnesium",
  1091: "phosphorus",
  1092: "potassium",
  1093: "sodium",
  1094: "calcium",
  1095: "zinc",
  1097: "iron",
  1098: "copper",
  1099: "fluoride",
  1100: "selenium",
  1101: "manganese",
  1102: "manganese",
  1103: "selenium",
  1104: "vitamin_a",
  1105: "vitamin_a",
  1106: "vitamin_a",
  1107: "carotenoid",
  1108: "carotenoid",
  1109: "vitamin_e",
  1110: "vitamin_d",
  1111: "vitamin_d",
  1112: "vitamin_d",
  1113: "vitamin_d",
  1114: "vitamin_d",
  1118: "carotenoid",
  1119: "carotenoid",
  1120: "carotenoid",
  1121: "carotenoid",
  1122: "carotenoid",
  1123: "carotenoid",
  1125: "vitamin_e",
  1126: "vitamin_e",
  1127: "vitamin_e",
  1128: "vitamin_e",
  1129: "vitamin_e",
  1130: "vitamin_e",
  1131: "vitamin_e",
  1137: "magnesium",
  1146: "zinc",
  1159: "carotenoid",
  1160: "carotenoid",
  1161: "carotenoid",
  1162: "vitamin_c",
  1165: "vitamin_b1",
  1166: "vitamin_b2",
  1167: "vitamin_b3",
  1170: "vitamin_b5",
  1175: "vitamin_b6",
  1176: "vitamin_b",
  1177: "folate",
  1178: "vitamin_b12",
  1180: "choline",
  1183: "vitamin_k",
  1184: "vitamin_k",
  1185: "vitamin_k",
  1186: "folate",
  1187: "folate",
  1188: "folate",
  1190: "folate",
  1191: "folate",
  1192: "folate",
  1194: "choline",
  1195: "choline",
  1196: "choline",
  1197: "choline",
  1198: "choline",
  1199: "choline",
  1232: "amino_acid",
  1242: "vitamin_e",
  1246: "vitamin_b12",
  1253: "cholesterol",
  1283: "carotenoid",
  1285: "carotenoid",
  1286: "carotenoid",
  1288: "carotenoid",
  2000: "sugar",
  2028: "carotenoid",
  2029: "carotenoid",
  2032: "carotenoid",
  2033: "fiber",
  2038: "fiber",
  2058: "fiber",
  2059: "vitamin_d",
  2063: "starch_carb",
  2065: "fiber",
  2068: "vitamin_e",
};

export function resolveNutrientIconKey(
  nutrientId: number,
  group: string,
): NutrientIconKey {
  if (EXACT_ICON_KEY_BY_ID[nutrientId]) {
    return EXACT_ICON_KEY_BY_ID[nutrientId];
  }
  switch (group) {
    case "vitamin":
      return "vitamin_b";
    case "mineral":
      return "calcium";
    case "fatty_acid":
      return "fatty_acid";
    case "amino_acid":
      return "amino_acid";
    case "carbohydrate":
      return "starch_carb";
    default:
      return "generic";
  }
}

export function getNutritionInfoKeyForUsdaId(
  nutrientId: number,
): string | undefined {
  return USDA_TO_NUTRITION_INFO_KEY[nutrientId];
}

export function roundScaledNutrient(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  let rounded: number;
  if (value >= 10) {
    rounded = Math.round(value * 10) / 10;
  } else if (value >= 1) {
    rounded = Math.round(value * 100) / 100;
  } else if (value >= 0.01) {
    rounded = Math.round(value * 1000) / 1000;
  } else {
    rounded = Number(value.toPrecision(2));
  }
  return rounded > 0 ? rounded : value;
}

const isValidPositiveNumber = (value: unknown): value is number => {
  if (typeof value !== "number") return false;
  if (!Number.isFinite(value)) return false;
  return value > 0;
};

export function scaleNutrientAmount(
  per100gAmount: number | string | null | undefined,
  weightGrams: number,
): number {
  const numericAmount =
    typeof per100gAmount === "string"
      ? Number(per100gAmount)
      : per100gAmount;
  if (!isValidPositiveNumber(numericAmount)) return 0;
  if (!isValidPositiveNumber(weightGrams)) return 0;
  return roundScaledNutrient((numericAmount * weightGrams) / 100);
}

export function computeScaledMacros(
  foodDetails: Partial<LocalFoodDetails> | null | undefined,
  weightGrams: number,
): ScaledMacroSummary {
  if (!foodDetails) {
    return { calories: 0, protein: 0, carbohydrate: 0, fat: 0 };
  }
  return {
    calories: scaleNutrientAmount(foodDetails.energy ?? 0, weightGrams),
    protein: scaleNutrientAmount(foodDetails.protein ?? 0, weightGrams),
    carbohydrate: scaleNutrientAmount(
      foodDetails.carbohydrate ?? 0,
      weightGrams,
    ),
    fat: scaleNutrientAmount(
      foodDetails.total_fat ?? foodDetails.fat ?? 0,
      weightGrams,
    ),
  };
}

function normalizeGroup(group: string | undefined): MicronutrientGroup {
  switch (group) {
    case "vitamin":
    case "mineral":
    case "carbohydrate":
    case "fatty_acid":
    case "amino_acid":
    case "other":
      return group;
    default:
      return "other";
  }
}

interface FallbackScalarSpec {
  id: number;
  field: keyof LocalFoodDetails;
  name_en: string;
  name_ar: string;
  unit_en: string;
  unit_ar: string;
  group: MicronutrientGroup;
}

const FALLBACK_SCALAR_FIELDS: FallbackScalarSpec[] = [
  { id: 1079, field: "fiber_total", name_en: "Dietary Fiber", name_ar: "الألياف الغذائية", unit_en: "g", unit_ar: "غ", group: "carbohydrate" },
  { id: 2000, field: "sugars_total", name_en: "Total Sugars", name_ar: "إجمالي السكريات", unit_en: "g", unit_ar: "غ", group: "carbohydrate" },
  { id: 1087, field: "calcium", name_en: "Calcium", name_ar: "الكالسيوم", unit_en: "mg", unit_ar: "ملغ", group: "mineral" },
  { id: 1089, field: "iron", name_en: "Iron", name_ar: "الحديد", unit_en: "mg", unit_ar: "ملغ", group: "mineral" },
  { id: 1090, field: "magnesium", name_en: "Magnesium", name_ar: "المغنيسيوم", unit_en: "mg", unit_ar: "ملغ", group: "mineral" },
  { id: 1091, field: "phosphorus", name_en: "Phosphorus", name_ar: "الفوسفور", unit_en: "mg", unit_ar: "ملغ", group: "mineral" },
  { id: 1092, field: "potassium", name_en: "Potassium", name_ar: "البوتاسيوم", unit_en: "mg", unit_ar: "ملغ", group: "mineral" },
  { id: 1093, field: "sodium", name_en: "Sodium", name_ar: "الصوديوم", unit_en: "mg", unit_ar: "ملغ", group: "mineral" },
  { id: 1095, field: "zinc", name_en: "Zinc", name_ar: "الزنك", unit_en: "mg", unit_ar: "ملغ", group: "mineral" },
  { id: 1103, field: "selenium", name_en: "Selenium", name_ar: "السيلينيوم", unit_en: "µg", unit_ar: "مكغ", group: "mineral" },
  { id: 1106, field: "vitamin_a", name_en: "Vitamin A", name_ar: "فيتامين أ", unit_en: "µg", unit_ar: "مكغ", group: "vitamin" },
  { id: 1162, field: "vitamin_c", name_en: "Vitamin C", name_ar: "فيتامين سي", unit_en: "mg", unit_ar: "ملغ", group: "vitamin" },
  { id: 1114, field: "vitamin_d", name_en: "Vitamin D", name_ar: "فيتامين د", unit_en: "µg", unit_ar: "مكغ", group: "vitamin" },
  { id: 1109, field: "vitamin_e", name_en: "Vitamin E", name_ar: "فيتامين هـ", unit_en: "mg", unit_ar: "ملغ", group: "vitamin" },
  { id: 1185, field: "vitamin_k", name_en: "Vitamin K", name_ar: "فيتامين ك", unit_en: "µg", unit_ar: "مكغ", group: "vitamin" },
  { id: 1178, field: "vitamin_b_12", name_en: "Vitamin B12", name_ar: "فيتامين ب12", unit_en: "µg", unit_ar: "مكغ", group: "vitamin" },
  { id: 1253, field: "cholesterol", name_en: "Cholesterol", name_ar: "الكوليسترول", unit_en: "mg", unit_ar: "ملغ", group: "fatty_acid" },
  { id: 1057, field: "caffeine", name_en: "Caffeine", name_ar: "الكافيين", unit_en: "mg", unit_ar: "ملغ", group: "other" },
  { id: 1051, field: "water", name_en: "Water", name_ar: "الماء", unit_en: "g", unit_ar: "غ", group: "other" },
  { id: 1018, field: "alcohol", name_en: "Alcohol, ethyl", name_ar: "الكحول الإيثيلي", unit_en: "g", unit_ar: "غ", group: "other" },
];

type MicronutrientBuckets = Record<
  MicronutrientGroup,
  ScaledMicronutrient[]
>;

const createEmptyBuckets = (): MicronutrientBuckets => ({
  vitamin: [],
  mineral: [],
  carbohydrate: [],
  fatty_acid: [],
  amino_acid: [],
  other: [],
});

const buildScaledNutrient = (options: {
  id: number;
  amount: number;
  name_en: string;
  name_ar: string;
  unit_en: string;
  unit_ar: string;
  group: MicronutrientGroup;
}): ScaledMicronutrient => ({
  ...options,
  iconKey: resolveNutrientIconKey(options.id, options.group),
  nutritionInfoKey: getNutritionInfoKeyForUsdaId(options.id),
});

const appendAdditionalNutrient = (options: {
  rawItem: NonNullable<Partial<LocalFoodDetails>["additionalNutrients"]>[number] | null;
  weightGrams: number;
  buckets: MicronutrientBuckets;
  seenIds: Set<number>;
}): void => {
  const { rawItem, weightGrams, buckets, seenIds } = options;
  if (!rawItem) return;
  if (CORE_MACRO_NUTRIENT_IDS.has(rawItem.id)) return;
  if (seenIds.has(rawItem.id)) return;
  seenIds.add(rawItem.id);
  const scaledAmount = scaleNutrientAmount(rawItem.amount, weightGrams);
  if (scaledAmount <= 0) return;
  const group = normalizeGroup(rawItem.group);
  buckets[group].push(
    buildScaledNutrient({
      id: rawItem.id,
      amount: scaledAmount,
      name_en: rawItem.name_en,
      name_ar: rawItem.name_ar,
      unit_en: rawItem.unit_en,
      unit_ar: rawItem.unit_ar,
      group,
    }),
  );
};

const appendAdditionalNutrients = (options: {
  items: NonNullable<Partial<LocalFoodDetails>["additionalNutrients"]>;
  weightGrams: number;
  buckets: MicronutrientBuckets;
}): void => {
  const seenIds = new Set<number>();
  for (const rawItem of options.items) {
    appendAdditionalNutrient({
      rawItem,
      weightGrams: options.weightGrams,
      buckets: options.buckets,
      seenIds,
    });
  }
};

const appendFallbackNutrient = (options: {
  spec: FallbackScalarSpec;
  foodDetails: Partial<LocalFoodDetails>;
  weightGrams: number;
  buckets: MicronutrientBuckets;
}): void => {
  const { spec, foodDetails, weightGrams, buckets } = options;
  const rawVal = foodDetails[spec.field];
  const rawNumber = typeof rawVal === "number" ? rawVal : 0;
  const scaledAmount = scaleNutrientAmount(rawNumber, weightGrams);
  if (scaledAmount <= 0) return;
  buckets[spec.group].push(
    buildScaledNutrient({
      id: spec.id,
      amount: scaledAmount,
      name_en: spec.name_en,
      name_ar: spec.name_ar,
      unit_en: spec.unit_en,
      unit_ar: spec.unit_ar,
      group: spec.group,
    }),
  );
};

const appendFallbackNutrients = (options: {
  foodDetails: Partial<LocalFoodDetails>;
  weightGrams: number;
  buckets: MicronutrientBuckets;
}): void => {
  for (const spec of FALLBACK_SCALAR_FIELDS) {
    appendFallbackNutrient({
      spec,
      foodDetails: options.foodDetails,
      weightGrams: options.weightGrams,
      buckets: options.buckets,
    });
  }
};

const getAdditionalNutrients = (
  foodDetails: Partial<LocalFoodDetails>,
): NonNullable<Partial<LocalFoodDetails>["additionalNutrients"]> | null => {
  const items = foodDetails.additionalNutrients;
  if (!Array.isArray(items)) return null;
  if (items.length === 0) return null;
  return items;
};

const formatGroupedMicronutrients = (
  buckets: MicronutrientBuckets,
): GroupedMicronutrients[] =>
  MICRONUTRIENT_GROUP_ORDER.filter(
    (group) => buckets[group].length > 0,
  ).map((group) => ({
    group,
    items: buckets[group],
  }));

export function buildDynamicMicronutrients(
  foodDetails: Partial<LocalFoodDetails> | null | undefined,
  weightGrams = 100,
): GroupedMicronutrients[] {
  if (!foodDetails) return [];
  if (!isValidPositiveNumber(weightGrams)) return [];
  const buckets = createEmptyBuckets();
  const additionalNutrients = getAdditionalNutrients(foodDetails);
  if (additionalNutrients) {
    appendAdditionalNutrients({
      items: additionalNutrients,
      weightGrams,
      buckets,
    });
  } else {
    appendFallbackNutrients({ foodDetails, weightGrams, buckets });
  }
  return formatGroupedMicronutrients(buckets);
}
