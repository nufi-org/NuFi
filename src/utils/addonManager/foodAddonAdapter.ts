import type { LocalFoodDetails } from "@/src/mocks/foodCatalog";
import type { SearchableFoodInput } from "@/src/utils/foodSearch/indexBuilder";
import {
  getInstalledAddons,
  getInstalledEmbeddedData,
} from "./inspectionAndAudit";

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

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const toFiniteNonNegative = (value: unknown): number => {
  if (isRecord(value)) {
    return toFiniteNonNegative(
      value.amount ?? value.value ?? value.quantity ?? value.grams ?? value.unit,
    );
  }
  if (typeof value === "string") {
    const normalized = value.replace(",", ".");
    const match = normalized.match(/-?\d+(?:\.\d+)?/);
    if (!match) return 0;
    const parsed = Number(match[0]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const roundValue = (value: number): number => {
  if (!Number.isFinite(value) || value <= 0) return 0;
  if (value >= 100) return Math.round(value * 10) / 10;
  if (value >= 1) return Math.round(value * 100) / 100;
  if (value >= 0.01) return Math.round(value * 1000) / 1000;
  return Number(value.toPrecision(3));
};

const normalizeText = (value: unknown): string =>
  typeof value === "string" ? value.trim() : "";

const pickString = (...values: unknown[]): string | undefined => {
  for (const value of values) {
    const text = normalizeText(value);
    if (text) return text;
  }
  return undefined;
};

const splitAliases = (value: unknown): string[] => {
  if (typeof value === "string") {
    return value
      .split(/[,;،|]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) {
    return value.flatMap(splitAliases);
  }
  if (isRecord(value)) {
    return Object.values(value).flatMap(splitAliases);
  }
  return [];
};

const hashString = (input: string): number => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
};

const stableSyntheticId = (input: string): number =>
  500_000_000 + (hashString(input) % 400_000_000);

const normalizeUnit = (raw: unknown): string => {
  if (typeof raw !== "string") return "";
  const unit = raw.trim().toLowerCase().replace(/[μµ]/g, "u");
  if (!unit) return "";
  if (
    unit === "mcg" ||
    unit === "ug" ||
    unit === "microgram" ||
    unit === "micrograms" ||
    unit === "مكغ" ||
    unit === "مايكروغرام"
  ) {
    return "mcg";
  }
  if (
    unit === "mg" ||
    unit === "milligram" ||
    unit === "milligrams" ||
    unit === "ملغ" ||
    unit === "مغ"
  ) {
    return "mg";
  }
  if (
    unit === "g" ||
    unit === "gram" ||
    unit === "grams" ||
    unit === "غرام" ||
    unit === "جرام" ||
    unit === "غ" ||
    unit === "جم"
  ) {
    return "g";
  }
  if (unit === "iu" || unit === "international unit" || unit === "units") {
    return "iu";
  }
  if (
    unit === "kcal" ||
    unit === "cal" ||
    unit === "calorie" ||
    unit === "calories" ||
    unit === "كالوري" ||
    unit === "سعرة"
  ) {
    return "kcal";
  }
  if (unit === "kj" || unit === "kilojoule" || unit === "kilojoules" || unit === "كيلوجول") {
    return "kj";
  }
  if (unit === "%" || unit === "percent" || unit === "dv" || unit === "%dv") {
    return "percent";
  }
  return unit;
};

const inferUnitFromKey = (key: string): string => {
  const snake = key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").toLowerCase();
  if (/(^|_)(mcg|ug)$/.test(snake)) return "mcg";
  if (/(^|_)mg$/.test(snake)) return "mg";
  if (/(^|_)(g|grams?)$/.test(snake)) return "g";
  if (/(^|_)kj$/.test(snake)) return "kj";
  if (/(^|_)(kcal|cal|calories?)$/.test(snake)) return "kcal";
  if (/(^|_)iu$/.test(snake)) return "iu";
  if (/(^|_)(dv|percent)$/.test(snake)) return "percent";
  return "";
};

const parseAmountAndUnit = (
  value: unknown,
  explicitUnit?: unknown,
): { amount: number; unit: string } => {
  let amount = 0;
  let unit = normalizeUnit(explicitUnit);
  if (isRecord(value)) {
    amount = toFiniteNonNegative(
      value.amount ?? value.value ?? value.quantity ?? value.total,
    );
    unit = normalizeUnit(value.unit ?? value.units ?? explicitUnit);
  } else if (typeof value === "string") {
    const match = value.replace(",", ".").match(/(-?\d+(?:\.\d+)?)\s*([a-zA-Zμµ%]+)?/);
    if (match) {
      const parsed = Number(match[1]);
      amount = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
      if (!unit && match[2]) unit = normalizeUnit(match[2]);
    }
  } else {
    amount = toFiniteNonNegative(value);
  }
  return { amount, unit };
};

const CONVERSION_FACTORS: Record<string, number> = {
  g: 1,
  mg: 0.001,
  mcg: 0.000001,
};

const convertUnitAmount = (
  amount: number,
  fromUnit: string,
  toUnit: string,
  nutrientId?: number,
): number => {
  if (!(amount > 0)) return 0;
  if (!fromUnit || !toUnit || fromUnit === toUnit) return amount;
  if (fromUnit === "percent") return 0;
  if (CONVERSION_FACTORS[fromUnit] && CONVERSION_FACTORS[toUnit]) {
    return (
      (amount * CONVERSION_FACTORS[fromUnit]) /
      CONVERSION_FACTORS[toUnit]
    );
  }
  if (fromUnit === "kj" && toUnit === "kcal") return amount / 4.184;
  if (fromUnit === "kcal" && toUnit === "kj") return amount * 4.184;
  if (fromUnit === "iu" && toUnit === "mcg") {
    if (nutrientId === 1114) return amount / 40;
    if (nutrientId === 1106) return amount * 0.3;
    return amount;
  }
  if (fromUnit === "iu" && toUnit === "mg") {
    if (nutrientId === 1109) return amount * 0.67;
    return amount;
  }
  return amount;
};

type CanonicalNutrient = {
  id: number;
  nameEn: string;
  nameAr: string;
  unit: string;
  group: "macro" | "vitamin" | "mineral" | "carbohydrate" | "fatty_acid" | "amino_acid" | "other";
  field?: string;
  aliases: string[];
  coreMacro?: "energy" | "protein" | "carbohydrate" | "fat";
  secondaryIds?: number[];
};

const CANONICAL_NUTRIENTS: readonly CanonicalNutrient[] = [
  {
    id: 1008,
    nameEn: "Calories",
    nameAr: "السعرات الحرارية",
    unit: "kcal",
    group: "macro",
    coreMacro: "energy",
    aliases: ["energy", "calories", "calorie", "kcal", "kilocalories"],
  },
  {
    id: 1003,
    nameEn: "Protein",
    nameAr: "البروتين",
    unit: "g",
    group: "macro",
    coreMacro: "protein",
    aliases: ["protein", "proteins", "total protein"],
  },
  {
    id: 1005,
    nameEn: "Carbohydrate",
    nameAr: "الكربوهيدرات",
    unit: "g",
    group: "macro",
    coreMacro: "carbohydrate",
    aliases: [
      "carbohydrate",
      "carbohydrates",
      "carbs",
      "carb",
      "total carbohydrate",
      "carbohydrate by difference",
      "carbohydrate by summation",
      "net carbs",
    ],
    secondaryIds: [1050],
  },
  {
    id: 1004,
    nameEn: "Total Fat",
    nameAr: "إجمالي الدهون",
    unit: "g",
    group: "macro",
    coreMacro: "fat",
    aliases: ["fat", "fats", "total fat", "total lipid fat", "lipids", "total lipids"],
    secondaryIds: [1085],
  },
  {
    id: 1253,
    nameEn: "Cholesterol",
    nameAr: "الكوليسترول",
    unit: "mg",
    group: "fatty_acid",
    field: "cholesterol",
    aliases: ["cholesterol"],
  },
  {
    id: 1079,
    nameEn: "Dietary Fiber",
    nameAr: "الألياف الغذائية",
    unit: "g",
    group: "carbohydrate",
    field: "fiber_total",
    aliases: ["dietary fiber", "fiber", "fibre", "total dietary fiber", "total fiber"],
    secondaryIds: [2033],
  },
  {
    id: 2000,
    nameEn: "Total Sugars",
    nameAr: "إجمالي السكريات",
    unit: "g",
    group: "carbohydrate",
    field: "sugars_total",
    aliases: [
      "sugars",
      "sugar",
      "total sugars",
      "total sugar",
      "sugars total",
      "total sugars nlea",
    ],
    secondaryIds: [1063],
  },
  {
    id: 1258,
    nameEn: "Saturated Fat",
    nameAr: "الدهون المشبعة",
    unit: "g",
    group: "fatty_acid",
    field: "fatty_acids",
    aliases: ["saturated fat", "saturated fats", "saturates", "saturated fatty acids"],
  },
  {
    id: 1257,
    nameEn: "Trans Fat",
    nameAr: "الدهون المتحولة",
    unit: "g",
    group: "fatty_acid",
    aliases: ["trans fat", "trans fats", "trans fatty acids"],
  },
  {
    id: 1292,
    nameEn: "Monounsaturated Fat",
    nameAr: "الدهون الأحادية غير المشبعة",
    unit: "g",
    group: "fatty_acid",
    aliases: [
      "monounsaturated fat",
      "monounsaturated fats",
      "mono fat",
      "monounsaturated fatty acids",
    ],
  },
  {
    id: 1293,
    nameEn: "Polyunsaturated Fat",
    nameAr: "الدهون المتعددة غير المشبعة",
    unit: "g",
    group: "fatty_acid",
    aliases: [
      "polyunsaturated fat",
      "polyunsaturated fats",
      "poly fat",
      "polyunsaturated fatty acids",
    ],
  },
  {
    id: 1278,
    nameEn: "EPA",
    nameAr: "حمض إيكوسابنتينويك",
    unit: "g",
    group: "fatty_acid",
    aliases: ["epa", "eicosapentaenoic acid", "omega 3 epa"],
  },
  {
    id: 1272,
    nameEn: "DHA",
    nameAr: "حمض الدوكوساهيكسانويك",
    unit: "g",
    group: "fatty_acid",
    aliases: ["dha", "docosahexaenoic acid", "omega 3 dha"],
  },
  {
    id: 1404,
    nameEn: "Omega-3 ALA",
    nameAr: "أوميغا 3 (ALA)",
    unit: "g",
    group: "fatty_acid",
    aliases: [
      "ala",
      "alpha linolenic acid",
      "alpha-linolenic acid",
      "omega 3",
      "omega-3",
      "omega 3 fatty acids",
      "omega-3 fatty acids",
      "ala omega 3",
    ],
  },
  {
    id: 1051,
    nameEn: "Water",
    nameAr: "الماء",
    unit: "g",
    group: "other",
    field: "water",
    aliases: ["water", "moisture"],
  },
  {
    id: 1057,
    nameEn: "Caffeine",
    nameAr: "الكافيين",
    unit: "mg",
    group: "other",
    field: "caffeine",
    aliases: ["caffeine"],
  },
  {
    id: 1018,
    nameEn: "Alcohol",
    nameAr: "الكحول الإيثيلي",
    unit: "g",
    group: "other",
    field: "alcohol",
    aliases: ["alcohol", "alcohol ethyl", "ethyl alcohol", "ethanol"],
  },
  {
    id: 1093,
    nameEn: "Sodium",
    nameAr: "الصوديوم",
    unit: "mg",
    group: "mineral",
    field: "sodium",
    aliases: ["sodium"],
  },
  {
    id: 1092,
    nameEn: "Potassium",
    nameAr: "البوتاسيوم",
    unit: "mg",
    group: "mineral",
    field: "potassium",
    aliases: ["potassium"],
  },
  {
    id: 1090,
    nameEn: "Magnesium",
    nameAr: "المغنيسيوم",
    unit: "mg",
    group: "mineral",
    field: "magnesium",
    aliases: ["magnesium"],
  },
  {
    id: 1089,
    nameEn: "Iron",
    nameAr: "الحديد",
    unit: "mg",
    group: "mineral",
    field: "iron",
    aliases: ["iron"],
  },
  {
    id: 1095,
    nameEn: "Zinc",
    nameAr: "الزنك",
    unit: "mg",
    group: "mineral",
    field: "zinc",
    aliases: ["zinc"],
  },
  {
    id: 1087,
    nameEn: "Calcium",
    nameAr: "الكالسيوم",
    unit: "mg",
    group: "mineral",
    field: "calcium",
    aliases: ["calcium"],
  },
  {
    id: 1091,
    nameEn: "Phosphorus",
    nameAr: "الفوسفور",
    unit: "mg",
    group: "mineral",
    field: "phosphorus",
    aliases: ["phosphorus", "phosphate"],
  },
  {
    id: 1100,
    nameEn: "Iodine",
    nameAr: "اليود",
    unit: "mcg",
    group: "mineral",
    field: "iodine",
    aliases: ["iodine"],
  },
  {
    id: 1103,
    nameEn: "Selenium",
    nameAr: "السيلينيوم",
    unit: "mcg",
    group: "mineral",
    field: "selenium",
    aliases: ["selenium"],
  },
  {
    id: 1098,
    nameEn: "Copper",
    nameAr: "النحاس",
    unit: "mg",
    group: "mineral",
    field: "copper",
    aliases: ["copper"],
  },
  {
    id: 1101,
    nameEn: "Manganese",
    nameAr: "المنغنيز",
    unit: "mg",
    group: "mineral",
    aliases: ["manganese"],
  },
  {
    id: 1099,
    nameEn: "Fluoride",
    nameAr: "الفلوريد",
    unit: "mg",
    group: "mineral",
    aliases: ["fluoride"],
  },
  {
    id: 1165,
    nameEn: "Vitamin B1 (Thiamin)",
    nameAr: "فيتامين ب1 (الثيامين)",
    unit: "mg",
    group: "vitamin",
    aliases: ["vitamin b1", "thiamin", "thiamine", "b1", "vitamin b 1"],
  },
  {
    id: 1166,
    nameEn: "Vitamin B2 (Riboflavin)",
    nameAr: "فيتامين ب2 (الريبوفلافين)",
    unit: "mg",
    group: "vitamin",
    aliases: ["vitamin b2", "riboflavin", "b2", "vitamin b 2"],
  },
  {
    id: 1167,
    nameEn: "Vitamin B3 (Niacin)",
    nameAr: "فيتامين ب3 (النياسين)",
    unit: "mg",
    group: "vitamin",
    aliases: ["vitamin b3", "niacin", "nicotinic acid", "b3", "vitamin b 3"],
  },
  {
    id: 1170,
    nameEn: "Vitamin B5 (Pantothenic Acid)",
    nameAr: "فيتامين ب5 (حمض البانتوثنيك)",
    unit: "mg",
    group: "vitamin",
    aliases: [
      "vitamin b5",
      "pantothenic acid",
      "pantothenate",
      "b5",
      "vitamin b 5",
    ],
  },
  {
    id: 1175,
    nameEn: "Vitamin B6",
    nameAr: "فيتامين ب6",
    unit: "mg",
    group: "vitamin",
    aliases: ["vitamin b6", "pyridoxine", "b6", "vitamin b 6"],
  },
  {
    id: 1178,
    nameEn: "Vitamin B12",
    nameAr: "فيتامين ب12",
    unit: "mcg",
    group: "vitamin",
    field: "vitamin_b_12",
    aliases: ["vitamin b12", "cobalamin", "b12", "vitamin b 12"],
  },
  {
    id: 1176,
    nameEn: "Biotin",
    nameAr: "البيوتين",
    unit: "mcg",
    group: "vitamin",
    aliases: ["biotin", "vitamin b7", "b7"],
  },
  {
    id: 1190,
    nameEn: "Folate",
    nameAr: "الفولات",
    unit: "mcg",
    group: "vitamin",
    field: "folate",
    aliases: [
      "folate",
      "folic acid",
      "folate dfe",
      "dietary folate equivalent",
      "dietary folate equivalents",
      "vitamin b9",
      "b9",
    ],
  },
  {
    id: 1177,
    nameEn: "Folate, food",
    nameAr: "الفولات الطبيعي",
    unit: "mcg",
    group: "vitamin",
    field: "folate",
    aliases: ["folate food", "food folate", "natural folate", "folate natural"],
  },
  {
    id: 1106,
    nameEn: "Vitamin A",
    nameAr: "فيتامين أ",
    unit: "mcg",
    group: "vitamin",
    field: "vitamin_a",
    aliases: [
      "vitamin a",
      "vitamin a rae",
      "retinol equivalent",
      "retinol activity equivalent",
      "retinol activity equivalents",
    ],
  },
  {
    id: 1104,
    nameEn: "Vitamin A (IU)",
    nameAr: "فيتامين أ (وحدة دولية)",
    unit: "mcg",
    group: "vitamin",
    aliases: ["vitamin a iu"],
  },
  {
    id: 1114,
    nameEn: "Vitamin D",
    nameAr: "فيتامين د",
    unit: "mcg",
    group: "vitamin",
    field: "vitamin_d",
    aliases: [
      "vitamin d",
      "vitamin d2",
      "vitamin d3",
      "cholecalciferol",
      "ergocalciferol",
      "vitamin d total",
    ],
  },
  {
    id: 1110,
    nameEn: "Vitamin D (IU)",
    nameAr: "فيتامين د (وحدة دولية)",
    unit: "mcg",
    group: "vitamin",
    aliases: ["vitamin d iu"],
  },
  {
    id: 1109,
    nameEn: "Vitamin E",
    nameAr: "فيتامين هـ",
    unit: "mg",
    group: "vitamin",
    field: "vitamin_e",
    aliases: ["vitamin e", "alpha tocopherol", "alpha-tocopherol", "tocopherol"],
  },
  {
    id: 1185,
    nameEn: "Vitamin K",
    nameAr: "فيتامين ك",
    unit: "mcg",
    group: "vitamin",
    field: "vitamin_k",
    aliases: ["vitamin k", "phylloquinone", "vitamin k1", "menaquinone"],
  },
  {
    id: 1162,
    nameEn: "Vitamin C",
    nameAr: "فيتامين سي",
    unit: "mg",
    group: "vitamin",
    field: "vitamin_c",
    aliases: ["vitamin c", "ascorbic acid", "ascorbate"],
  },
  {
    id: 1180,
    nameEn: "Choline",
    nameAr: "الكولين",
    unit: "mg",
    group: "other",
    aliases: ["choline"],
  },
];

const CANONICAL_BY_ID = new Map<number, CanonicalNutrient>();
const CANONICAL_BY_SECONDARY_ID = new Map<number, CanonicalNutrient>();
const CANONICAL_ALIAS_LIST: { alias: string; def: CanonicalNutrient }[] = [];

for (const def of CANONICAL_NUTRIENTS) {
  CANONICAL_BY_ID.set(def.id, def);
  for (const secondaryId of def.secondaryIds ?? []) {
    CANONICAL_BY_SECONDARY_ID.set(secondaryId, def);
  }
  for (const alias of def.aliases) {
    CANONICAL_ALIAS_LIST.push({
      alias: alias.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(),
      def,
    });
  }
}
CANONICAL_ALIAS_LIST.sort((a, b) => b.alias.length - a.alias.length);

const normalizeNutrientName = (rawName: string): string =>
  rawName
    .replace(/\([^)]*\)/g, " ")
    .replace(/[µμ]/g, "u")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/\b(mg|mcg|ug|g|grams?|iu|kcal|kj|dv|percent)\b/g, " ")
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, " ")
    .trim();

const resolveNutrientDefinition = (
  rawId: unknown,
  rawName: unknown,
): CanonicalNutrient | undefined => {
  const numericId =
    typeof rawId === "number"
      ? rawId
      : typeof rawId === "string" && /^\d+$/.test(rawId.trim())
        ? Number(rawId)
        : NaN;
  if (Number.isFinite(numericId)) {
    const direct = CANONICAL_BY_ID.get(numericId);
    if (direct) return direct;
    const secondary = CANONICAL_BY_SECONDARY_ID.get(numericId);
    if (secondary) return secondary;
  }
  const name = normalizeNutrientName(
    typeof rawName === "string"
      ? rawName
      : typeof rawId === "string"
        ? rawId
        : "",
  );
  if (!name) return undefined;
  for (const entry of CANONICAL_ALIAS_LIST) {
    if (!entry.alias) continue;
    if (name === entry.alias) return entry.def;
    if (
      entry.alias.length >= 3 &&
      new RegExp(`(^| )${entry.alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`).test(name)
    ) {
      return entry.def;
    }
  }
  return undefined;
};

const inferNutrientGroup = (
  rawGroup: unknown,
  name: string,
  fallback: string,
): string => {
  const group = normalizeText(rawGroup).toLowerCase();
  if (
    group === "vitamin" ||
    group === "vitamins" ||
    /vitamin/.test(group)
  ) {
    return "vitamin";
  }
  if (
    group === "mineral" ||
    group === "minerals" ||
    /mineral/.test(group)
  ) {
    return "mineral";
  }
  if (
    group === "carbohydrate" ||
    group === "carbs" ||
    /fiber|sugar|starch|carb/.test(group)
  ) {
    return "carbohydrate";
  }
  if (group === "fatty_acid" || /fat|lipid|omega|acid/.test(group)) {
    if (/\bamino\b/.test(group)) return "amino_acid";
    if (/vitamin/.test(name.toLowerCase())) return "vitamin";
    if (/mineral|iron|zinc|calcium|sodium|potassium|magnesium|selenium|copper|iodine|phosphorus/.test(name.toLowerCase())) {
      return "mineral";
    }
    return "fatty_acid";
  }
  if (group === "amino_acid" || /amino/.test(group)) return "amino_acid";
  if (group === "other") return "other";
  if (fallback !== "other") return fallback;
  if (/vitamin|folate|thiamin|riboflavin|niacin|biotin|cobalamin|choline/.test(name.toLowerCase())) {
    return "vitamin";
  }
  if (/iron|zinc|calcium|sodium|potassium|magnesium|selenium|copper|iodine|phosphorus|manganese|fluoride/.test(name.toLowerCase())) {
    return "mineral";
  }
  if (/fiber|sugar|starch|carb/.test(name.toLowerCase())) return "carbohydrate";
  if (/fat|omega|cholesterol/.test(name.toLowerCase())) return "fatty_acid";
  return "other";
};

const UNIT_LABELS: Record<string, { en: string; ar: string }> = {
  g: { en: "g", ar: "غ" },
  mg: { en: "mg", ar: "ملغ" },
  mcg: { en: "µg", ar: "مكغ" },
  kcal: { en: "kcal", ar: "كالوري" },
  iu: { en: "IU", ar: "وحدة دولية" },
  kj: { en: "kJ", ar: "كيلوجول" },
};

const unitLabelsFor = (unit: string): { en: string; ar: string } =>
  UNIT_LABELS[unit] ?? {
    en: unit || "",
    ar: unit || "",
  };

interface ParsedNutrientEntry {
  rawId?: unknown;
  rawName?: unknown;
  amount: number;
  unit: string;
  nameEn?: string;
  nameAr?: string;
}

const NON_NUTRIENT_SCALAR_KEYS = new Set([
  "serving",
  "servings",
  "servinggrams",
  "servingsize",
  "servingsizegrams",
  "servingweight",
  "servingweightgrams",
  "servingdescription",
  "portiongrams",
  "portionweight",
  "gramweight",
  "weight",
  "weightgrams",
  "weightg",
  "netweight",
  "netweightgrams",
  "packageweight",
  "category",
  "categoryid",
  "sortorder",
  "order",
  "displayorder",
  "price",
  "cost",
  "rating",
  "popularity",
  "createdat",
  "updatedat",
  "timestamp",
  "brand",
  "barcode",
  "sku",
  "glycemicindex",
  "glycemicload",
]);

const normalizeScalarKey = (key: string): string =>
  key.replace(/[-_\s]+/g, "").toLowerCase();

const collectNutrientEntries = (
  input: unknown,
  depth = 0,
  seen = new WeakSet<object>(),
): ParsedNutrientEntry[] => {
  if (depth > 4 || !input) return [];
  if (Array.isArray(input)) {
    return input.flatMap((entry) => collectNutrientEntries(entry, depth + 1, seen));
  }
  if (!isRecord(input)) return [];
  if (seen.has(input)) return [];
  seen.add(input);

  const entries: ParsedNutrientEntry[] = [];
  const rawName = pickString(
    input.name_en,
    input.nameEn,
    input.name,
    input.nutrient,
    input.label,
    input.key,
    input.title,
  );
  const rawId = input.id ?? input.nutrientId ?? input.nutrient_id ?? input.usdaId;
  const explicitAmount =
    input.amount ??
    input.value ??
    input.quantity ??
    input.total ??
    input.per100g ??
    input.per100Grams;
  const hasAmountShape =
    explicitAmount !== undefined ||
    typeof input.unit === "string" ||
    typeof input.unit === "number";

  if (rawName && hasAmountShape) {
    const { amount, unit } = parseAmountAndUnit(
      explicitAmount ?? input.unit,
      input.unit && explicitAmount !== undefined ? input.unit : input.units,
    );
    if (amount > 0) {
      entries.push({
        rawId,
        rawName,
        amount,
        unit: unit || inferUnitFromKey(rawName),
        nameEn: pickString(input.name_en, input.nameEn, input.label),
        nameAr: pickString(input.name_ar, input.nameAr),
      });
    }
  }

  for (const [key, value] of Object.entries(input)) {
    if (
      key === "id" ||
      key === "name" ||
      key === "name_en" ||
      key === "name_ar" ||
      key === "title" ||
      key === "label" ||
      key === "description" ||
      key === "translations" ||
      key === "image" ||
      key === "imageUrl" ||
      key === "instructions" ||
      key === "ingredients" ||
      key === "amount" ||
      key === "value" ||
      key === "quantity" ||
      key === "total" ||
      key === "unit" ||
      key === "units" ||
      key === "per" ||
      key === "basis" ||
      key === "nutritionBasis" ||
      key === "per100g" ||
      key === "perServing" ||
      key === "serving"
    ) {
      continue;
    }
    if (value === null || value === undefined) continue;
    if (typeof value === "number" || typeof value === "string") {
      if (NON_NUTRIENT_SCALAR_KEYS.has(normalizeScalarKey(key))) continue;
      const { amount, unit } = parseAmountAndUnit(value, inferUnitFromKey(key));
      if (amount > 0) {
        entries.push({
          rawId: CANONICAL_BY_ID.has(Number(key)) ? Number(key) : undefined,
          rawName: key,
          amount,
          unit,
        });
      }
      continue;
    }
    if (isRecord(value) || Array.isArray(value)) {
      if (
        key === "nutrition" ||
        key === "nutrients" ||
        key === "nutrientProfile" ||
        key === "nutritionFacts" ||
        key === "macros" ||
        key === "macronutrients" ||
        key === "micronutrients" ||
        key === "micros" ||
        key === "vitamins" ||
        key === "minerals" ||
        key === "additionalNutrients" ||
        key === "otherNutrients" ||
        key === "per100g" ||
        key === "per100Grams" ||
        key === "perServing" ||
        key === "nutrientData" ||
        key === "nutritionalInfo" ||
        key === "nutritionInfo" ||
        /^(vitamin|mineral|nutrient|micro|macro)/i.test(key)
      ) {
        entries.push(...collectNutrientEntries(value, depth + 1, seen));
        continue;
      }
      if (
        Array.isArray(value) &&
        value.some(
          (item) =>
            isRecord(item) &&
            (item.id !== undefined || item.name !== undefined) &&
            (item.amount !== undefined || item.value !== undefined),
        )
      ) {
        entries.push(...collectNutrientEntries(value, depth + 1, seen));
      } else if (
        isRecord(value) &&
        (value.amount !== undefined || value.value !== undefined) &&
        (value.unit !== undefined || value.name !== undefined)
      ) {
        const nestedName = pickString(value.name, value.name_en, key);
        const { amount, unit } = parseAmountAndUnit(
          value.amount ?? value.value,
          value.unit ?? inferUnitFromKey(key),
        );
        if (amount > 0) {
          entries.push({
            rawId: value.id,
            rawName: nestedName,
            amount,
            unit,
            nameEn: pickString(value.name_en),
            nameAr: pickString(value.name_ar),
          });
        }
      } else if (isRecord(value)) {
        entries.push(...collectNutrientEntries(value, depth + 1, seen));
      }
    }
  }
  return entries;
};

const buildNutrientProfile = (
  record: UnknownRecord,
  translationNode: unknown,
  scaleForServing: number,
): {
  macros: { energy: number; protein: number; carbohydrate: number; fat: number };
  scalarFields: Record<string, number>;
  additionalNutrients: AddonAdditionalNutrient[];
  valuesById: Map<number, number>;
} => {
  const entries = [
    ...collectNutrientEntries(record),
    ...collectNutrientEntries(translationNode),
  ];
  const valuesById = new Map<number, number>();
  const macros = { energy: 0, protein: 0, carbohydrate: 0, fat: 0 };
  const scalarFields: Record<string, number> = {};
  const additional: AddonAdditionalNutrient[] = [];
  const seenUnknownNames = new Set<string>();

  const readMacroKey = (
    keys: string[],
    targetUnit: string,
  ): { amount: number; unit: string } => {
    for (const key of keys) {
      if (!(key in record)) continue;
      const parsed = parseAmountAndUnit(record[key], inferUnitFromKey(key));
      if (parsed.amount > 0) return parsed;
    }
    return { amount: 0, unit: targetUnit };
  };

  const energyParsed = readMacroKey(
    ["calories", "kcal", "energy_kcal", "energyKcal", "energy", "calories_kcal"],
    "kcal",
  );
  const kjParsed = readMacroKey(
    ["energy_kj", "energyKj", "energy_kJ", "kilojoules", "kilojoule"],
    "kj",
  );
  const energyUnit = energyParsed.unit || (kjParsed.amount > 0 ? "kj" : "kcal");
  const energySourceAmount =
    energyParsed.amount > 0
      ? energyParsed.amount
      : kjParsed.amount > 0
        ? kjParsed.amount
        : 0;
  const energyFromKey =
    energyParsed.amount > 0
      ? convertUnitAmount(energySourceAmount, energyUnit, "kcal", 1008)
      : 0;
  if (energyFromKey > 0) {
    macros.energy = energyFromKey * scaleForServing;
  }

  const proteinParsed = readMacroKey(
    ["protein", "proteins", "protein_g", "proteinGrams", "protein_grams"],
    "g",
  );
  const carbsParsed = readMacroKey(
    [
      "carbohydrate",
      "carbohydrates",
      "carbs",
      "carb",
      "carbohydrate_g",
      "carbs_g",
      "net_carbs",
      "netCarbs",
    ],
    "g",
  );
  const fatParsed = readMacroKey(
    [
      "fat",
      "fats",
      "total_fat",
      "totalFat",
      "fat_g",
      "total_fat_g",
      "totalFatG",
    ],
    "g",
  );
  macros.protein = convertUnitAmount(proteinParsed.amount, proteinParsed.unit || "g", "g") * scaleForServing;
  macros.carbohydrate = convertUnitAmount(carbsParsed.amount, carbsParsed.unit || "g", "g") * scaleForServing;
  macros.fat = convertUnitAmount(fatParsed.amount, fatParsed.unit || "g", "g") * scaleForServing;

  for (const entry of entries) {
    const rawNameText =
      typeof entry.rawName === "string" ? entry.rawName : String(entry.rawId ?? "");
    if (!rawNameText) continue;
    const def = resolveNutrientDefinition(entry.rawId, entry.rawName);
    if (!def) {
      if (entry.unit === "percent") continue;
      const nameEn =
        entry.nameEn || rawNameText.replace(/_/g, " ").trim() || "Nutrient";
      const stableName = nameEn.toLowerCase();
      if (seenUnknownNames.has(stableName)) continue;
      seenUnknownNames.add(stableName);
      const numericId =
        typeof entry.rawId === "number" &&
        Number.isInteger(entry.rawId) &&
        entry.rawId > 0
          ? entry.rawId
          : stableSyntheticId(stableName);
      if (CANONICAL_BY_ID.has(numericId)) continue;
      const group = inferNutrientGroup(undefined, nameEn, "other");
      const labels = unitLabelsFor(entry.unit);
      additional.push({
        id: numericId,
        amount: roundValue(entry.amount * scaleForServing),
        name_en: nameEn,
        name_ar: entry.nameAr || nameEn,
        unit_en: labels.en,
        unit_ar: labels.ar,
        group,
      });
      continue;
    }

    const converted = convertUnitAmount(
      entry.amount,
      entry.unit || def.unit,
      def.unit,
      def.id,
    );
    const scaled = converted * scaleForServing;
    if (!(scaled > 0)) continue;

    if (def.coreMacro) {
      if (def.coreMacro === "energy" && !(macros.energy > 0)) {
        macros.energy = scaled;
      } else if (def.coreMacro === "protein" && !(macros.protein > 0)) {
        macros.protein = scaled;
      } else if (
        def.coreMacro === "carbohydrate" &&
        !(macros.carbohydrate > 0)
      ) {
        macros.carbohydrate = scaled;
      } else if (def.coreMacro === "fat" && !(macros.fat > 0)) {
        macros.fat = scaled;
      }
      continue;
    }

    if (valuesById.has(def.id) && (valuesById.get(def.id) ?? 0) > 0) {
      continue;
    }
    valuesById.set(def.id, roundValue(scaled));
    if (def.field) {
      scalarFields[def.field] = roundValue(scaled);
    }
    const labels = unitLabelsFor(def.unit);
    additional.push({
      id: def.id,
      amount: roundValue(scaled),
      name_en: def.nameEn,
      name_ar: def.nameAr,
      unit_en: labels.en,
      unit_ar: labels.ar,
      group: def.group,
    });
  }

  const dedupedAdditional = Array.from(
    additional
      .reduce((map, item) => {
        const existing = map.get(item.id);
        if (!existing || (existing.amount <= 0 && item.amount > 0)) {
          map.set(item.id, item);
        }
        return map;
      }, new Map<number, AddonAdditionalNutrient>())
      .values(),
  );

  return {
    macros: {
      energy: roundValue(macros.energy),
      protein: roundValue(macros.protein),
      carbohydrate: roundValue(macros.carbohydrate),
      fat: roundValue(macros.fat),
    },
    scalarFields,
    additionalNutrients: dedupedAdditional,
    valuesById,
  };
};

const resolveTranslationNode = (
  translations: unknown,
  language: string,
  translationKey: string | undefined,
  itemId: string | undefined,
  itemName: string | undefined,
): unknown => {
  if (!isRecord(translations)) return undefined;
  const languageKeys =
    language === "ar"
      ? ["ar", "ar-SA", "ar_SA", "ar-sa"]
      : ["en", "en-US", "en_US", "en-us"];
  const languageDict =
    languageKeys
      .map((key) => translations[key])
      .find((value) => isRecord(value)) ??
    translations[language] ??
    translations.en ??
    translations.ar;
  if (!isRecord(languageDict)) return undefined;

  const getPath = (root: unknown, path: string): unknown => {
    let current: unknown = root;
    for (const part of path.split(".")) {
      if (!isRecord(current)) return undefined;
      current = current[part];
    }
    return current;
  };

  if (translationKey) {
    const candidates = [
      translationKey,
      translationKey.replace(/^\$\{?addonId\}?\.?/, ""),
      translationKey.replace(/^@/, ""),
    ];
    for (const candidate of candidates) {
      const found = getPath(languageDict, candidate);
      if (found !== undefined) return found;
      if (isRecord(translations)) {
        for (const dict of Object.values(translations)) {
          if (!isRecord(dict)) continue;
          const alt = getPath(dict, candidate);
          if (alt !== undefined) return alt;
        }
      }
    }
  }

  const targetKeys = [itemId, itemName]
    .map((value) => normalizeText(value).toLowerCase())
    .filter(Boolean);
  if (targetKeys.length === 0) return undefined;

  const queue: [unknown, number][] = [[languageDict, 0]];
  const seen = new WeakSet<object>();
  while (queue.length > 0) {
    const [current, depth] = queue.shift()!;
    if (depth > 6 || !isRecord(current) || seen.has(current)) continue;
    seen.add(current);
    for (const [key, value] of Object.entries(current)) {
      const normalizedKey = key.toLowerCase();
      if (targetKeys.includes(normalizedKey)) return value;
      if (isRecord(value)) queue.push([value, depth + 1]);
    }
  }
  return undefined;
};

const readLocalizedField = (
  value: unknown,
  language: "en" | "ar",
): string | undefined => {
  if (typeof value === "string") return value.trim() || undefined;
  if (!isRecord(value)) return undefined;
  const keys =
    language === "ar"
      ? ["ar", "ar-SA", "ar_SA", "ar-sa", "en"]
      : ["en", "en-US", "en_US", "en-us", "ar"];
  for (const key of keys) {
    const nested = value[key];
    if (typeof nested === "string" && nested.trim()) return nested.trim();
    if (isRecord(nested)) {
      const deeper = pickString(
        nested.name,
        nested.title,
        nested.label,
        nested.value,
        nested.text,
      );
      if (deeper) return deeper;
    }
  }
  return pickString(
    value.name,
    value.title,
    value.label,
    value.text,
    value.description,
  );
};

const extractTranslationText = (
  node: unknown,
  fieldCandidates: string[],
  language: "en" | "ar",
): string | undefined => {
  if (typeof node === "string") {
    if (fieldCandidates.includes("name") || fieldCandidates.includes("title")) {
      return node.trim() || undefined;
    }
    return undefined;
  }
  if (!isRecord(node)) return undefined;
  for (const field of fieldCandidates) {
    if (field in node) {
      const resolved = readLocalizedField(node[field], language);
      if (resolved) return resolved;
    }
  }
  return undefined;
};

const extractNames = (
  record: UnknownRecord,
  translationNodeEn: unknown,
  translationNodeAr: unknown,
): {
  nameEn?: string;
  nameAr?: string;
  name: string;
} => {
  const directNameRaw = record.name;
  const nameEn = pickString(
    readLocalizedField(record.name_en, "en"),
    record.name_en,
    readLocalizedField(directNameRaw, "en"),
    extractTranslationText(translationNodeEn, ["name", "title", "foodName", "label"], "en"),
    readLocalizedField(record.foodName, "en"),
    readLocalizedField(record.title, "en"),
    typeof directNameRaw === "string" ? directNameRaw : undefined,
    extractTranslationText(translationNodeEn, ["description"], "en"),
  );
  const nameAr = pickString(
    readLocalizedField(record.name_ar, "ar"),
    record.name_ar,
    readLocalizedField(directNameRaw, "ar"),
    extractTranslationText(translationNodeAr, ["name", "title", "foodName", "label"], "ar"),
    readLocalizedField(record.foodName, "ar"),
    readLocalizedField(record.title, "ar"),
    typeof directNameRaw === "string" ? directNameRaw : undefined,
    nameEn,
  );
  const resolvedEn = nameEn ?? nameAr;
  const resolvedAr = nameAr ?? resolvedEn;
  if (!resolvedEn || !resolvedAr) {
    return { nameEn, nameAr, name: "" };
  }
  return { nameEn: resolvedEn, nameAr: resolvedAr, name: resolvedEn };
};

const FOOD_CONTAINER_KEYS = new Set([
  "foods",
  "food",
  "meals",
  "meal",
  "items",
  "recipes",
  "recipe",
  "dishes",
  "dish",
  "products",
  "product",
  "drinks",
  "drink",
  "beverages",
  "beverage",
  "snacks",
  "snack",
  "ingredients",
  "ingredient",
  "menu",
  "fooditems",
  "food_items",
  "entries",
  "catalog",
  "data",
]);

const STRICT_FOOD_CONTAINER_KEYS = new Set([
  "foods",
  "meals",
  "recipes",
  "dishes",
  "products",
  "drinks",
  "beverages",
  "snacks",
  "ingredients",
  "fooditems",
  "food_items",
]);

const normalizeContainerKey = (key: string): string =>
  key.replace(/[-_\s]+/g, "").toLowerCase();

const FOOD_RECORD_SIGNAL_KEYS = [
  "calories",
  "kcal",
  "energy",
  "energy_kcal",
  "energyKcal",
  "protein",
  "proteins",
  "carbs",
  "carbohydrate",
  "carbohydrates",
  "fat",
  "total_fat",
  "totalFat",
  "nutrition",
  "nutrients",
  "macros",
  "macronutrients",
  "micronutrients",
  "micros",
  "vitamins",
  "minerals",
  "additionalNutrients",
  "nutritionFacts",
  "nutritionInfo",
  "servingGrams",
  "servingSizeGrams",
  "servingWeightGrams",
  "measurements",
  "portions",
  "portion",
  "foodId",
  "fdcId",
  "foodCode",
];

const hasFoodSignals = (record: UnknownRecord): boolean =>
  FOOD_RECORD_SIGNAL_KEYS.some((key) => key in record && record[key] != null);

const isPotentialFoodRecord = (
  value: unknown,
  containerKey: string,
): value is UnknownRecord => {
  if (!isRecord(value)) return false;
  const normalizedContainer = normalizeContainerKey(containerKey);
  const hasName = Boolean(
    pickString(
      typeof value.name_en === "string" ? value.name_en : undefined,
      typeof value.name_ar === "string" ? value.name_ar : undefined,
      typeof value.name === "string" ? value.name : undefined,
      typeof value.foodName === "string" ? value.foodName : undefined,
      typeof value.title === "string" ? value.title : undefined,
      typeof value.translationKey === "string" ? value.translationKey : undefined,
      isRecord(value.name) ? pickString(value.name.en, value.name.ar) : undefined,
    ),
  );
  if (!hasName) return false;
  const strict = STRICT_FOOD_CONTAINER_KEYS.has(normalizedContainer);
  if (strict) return true;
  if (hasFoodSignals(value)) return true;
  if (FOOD_CONTAINER_KEYS.has(normalizedContainer)) {
    return Boolean(
      value.measurements ||
        value.portions ||
        value.serving ||
        value.description ||
        value.calories !== undefined ||
        value.energy !== undefined,
    );
  }
  return false;
};

interface RawFoodCandidate {
  addonId: string;
  addonName?: string;
  containerKey: string;
  rawIndex: number;
  value: UnknownRecord;
  path: string;
}

const extractCandidatesFromAddon = (
  addonId: string,
  addon: unknown,
): RawFoodCandidate[] => {
  if (!isRecord(addon)) return [];
  const config = isRecord(addon.config) ? addon.config : addon;
  const addonName = pickString(
    addonNameFromDefinition(addon),
    typeof addon.title === "string" ? addon.title : undefined,
  );
  const candidates: RawFoodCandidate[] = [];
  const seenObjects = new WeakSet<object>();
  const seenPaths = new Set<string>();

  const pushCandidate = (
    value: unknown,
    containerKey: string,
    rawIndex: number,
    path: string,
  ) => {
    if (!isPotentialFoodRecord(value, containerKey)) return;
    const key = `${path}:${rawIndex}:${stableIdPreview(value, containerKey, addonId, rawIndex)}`;
    if (seenPaths.has(key)) return;
    seenPaths.add(key);
    seenObjects.add(value);
    candidates.push({
      addonId,
      addonName,
      containerKey,
      rawIndex,
      value,
      path,
    });
  };

  const visitContainer = (
    value: unknown,
    containerKey: string,
    path: string,
    depth: number,
  ): void => {
    if (depth > 6 || value == null) return;
    if (Array.isArray(value)) {
      value.forEach((entry, index) => {
        if (isRecord(entry)) {
          if (seenObjects.has(entry)) return;
          pushCandidate(entry, containerKey, index, path);
        }
      });
      return;
    }
    if (!isRecord(value)) return;
    if (seenObjects.has(value)) return;
    if (isPotentialFoodRecord(value, containerKey)) {
      seenObjects.add(value);
      const fallbackKey =
        typeof value.id === "string" || typeof value.id === "number"
          ? String(value.id)
          : path.split(".").pop() ?? containerKey;
      candidates.push({
        addonId,
        addonName,
        containerKey,
        rawIndex: 0,
        value,
        path: `${path}.${fallbackKey}`,
      });
      return;
    }
    for (const [key, child] of Object.entries(value)) {
      const normalizedKey = normalizeContainerKey(key);
      if (
        key === "translations" ||
        key === "config" ||
        key === "image" ||
        key === "icon"
      ) {
        continue;
      }
      if (
        Array.isArray(child) &&
        (FOOD_CONTAINER_KEYS.has(normalizedKey) ||
          child.some((item) => isPotentialFoodRecord(item, key)))
      ) {
        visitContainer(child, key, path ? `${path}.${key}` : key, depth + 1);
      } else if (isRecord(child) && FOOD_CONTAINER_KEYS.has(normalizedKey)) {
        visitContainer(child, key, path ? `${path}.${key}` : key, depth + 1);
      } else if (isRecord(child) && depth < 3) {
        const hasNestedFood = Object.keys(child).some((nestedKey) => {
          const n = normalizeContainerKey(nestedKey);
          return (
            FOOD_CONTAINER_KEYS.has(n) ||
            (Array.isArray(child[nestedKey]) &&
              child[nestedKey].some((item) =>
                isPotentialFoodRecord(item, nestedKey),
              ))
          );
        });
        if (hasNestedFood) {
          visitContainer(child, key, path ? `${path}.${key}` : key, depth + 1);
        }
      }
    }
  };

  if (isRecord(config)) {
    if (isPotentialFoodRecord(config, "root")) {
      pushCandidate(config, "root", 0, "config");
    }
    visitContainer(config, "root", "config", 1);
  }
  return candidates;
};

const addonNameFromDefinition = (addon: UnknownRecord): string | undefined => {
  const transEn = isRecord(addon.translations)
    ? addon.translations.en
    : undefined;
  if (isRecord(transEn)) {
    const firstRecord = Object.values(transEn).find(isRecord);
    if (firstRecord) {
      const title = pickString(firstRecord.title, firstRecord.name);
      if (title) return title;
    }
    const direct = pickString(transEn.title, transEn.name);
    if (direct) return direct;
  }
  return pickString(addon.name, addon.id);
};

const stableIdPreview = (
  value: UnknownRecord,
  containerKey: string,
  addonId: string,
  index: number,
): string => {
  if (typeof value.id === "string" || typeof value.id === "number") {
    return String(value.id);
  }
  return `${addonId}_${normalizeContainerKey(containerKey)}_${index}`;
};

const resolveRecordId = (
  value: UnknownRecord,
  containerKey: string,
  addonId: string,
  rawIndex: number,
  occurrenceIndex: number,
): string => {
  if (typeof value.id === "string" && value.id.trim()) {
    return value.id.trim();
  }
  if (typeof value.id === "number" && Number.isFinite(value.id)) {
    return String(value.id);
  }
  const normalizedContainer = normalizeContainerKey(containerKey);
  if (normalizedContainer === "foods" || normalizedContainer === "food") {
    return `${addonId}_${rawIndex}`;
  }
  const slugSource = pickString(
    typeof value.slug === "string" ? value.slug : undefined,
    typeof value.key === "string" ? value.key : undefined,
    typeof value.translationKey === "string" ? value.translationKey : undefined,
    typeof value.name_en === "string" ? value.name_en : undefined,
    typeof value.name === "string" ? value.name : undefined,
  );
  const slug = slugSource
    ? slugSource
        .toLowerCase()
        .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48)
    : "";
  return `${addonId}_${slug || `${normalizedContainer}_${rawIndex || occurrenceIndex}`}`;
};

const parseMeasurements = async (
  record: UnknownRecord,
  translationNode: unknown,
  servingGrams: number | undefined,
  servingDescription: string | undefined,
  servingDescriptionAr: string | undefined,
): Promise<AddonFoodMeasurement[]> => {
  const rawCandidates = [
    record.measurements,
    record.portions,
    record.portionOptions,
    record.servings,
    record.portion,
  ];
  const result: AddonFoodMeasurement[] = [];
  const seen = new Set<string>();

  const addMeasurement = (entry: unknown, index: number, keyHint?: string) => {
    let rawUnit: unknown;
    let rawAmount: unknown;
    let rawDescription: unknown;
    let rawDescriptionEn: unknown;
    let rawDescriptionAr: unknown;
    let rawType: unknown;
    let rawId: unknown;

    if (typeof entry === "number") {
      rawUnit = entry;
    } else if (isRecord(entry)) {
      rawUnit = entry.unit ?? entry.grams ?? entry.gramWeight ?? entry.gram_weight ?? entry.weightGrams ?? entry.weight_g ?? entry.weight;
      rawAmount = entry.amount ?? entry.quantity ?? entry.count ?? entry.servings;
      if (
        rawUnit !== undefined &&
        typeof rawUnit !== "number" &&
        rawAmount !== undefined
      ) {
        const parsedUnit = String(rawUnit).trim().toLowerCase();
        if (
          parsedUnit === "g" ||
          parsedUnit === "gram" ||
          parsedUnit === "grams" ||
          parsedUnit === "غرام" ||
          parsedUnit === "غ"
        ) {
          rawUnit = rawAmount;
        } else if (
          entry.grams === undefined &&
          entry.gramWeight === undefined &&
          entry.gram_weight === undefined
        ) {
          rawUnit = rawAmount;
        }
      }
      rawDescription = entry.description ?? entry.label;
      rawDescriptionEn =
        entry.description_en ?? entry.descriptionEn ?? entry.label_en;
      rawDescriptionAr =
        entry.description_ar ?? entry.descriptionAr ?? entry.label_ar;
      rawType = entry.type ?? entry.iconType ?? entry.kind ?? keyHint;
      rawId = entry.id;
      if (rawUnit === undefined && entry.serving) {
        const parsedServing = parseServingGrams(entry.serving);
        rawUnit = parsedServing;
        rawDescription = rawDescription ?? entry.serving;
      }
    } else {
      return;
    }

    const unit = toFiniteNonNegative(rawUnit);
    if (!(unit > 0)) return;
    const descriptionEn = pickString(
      rawDescriptionEn,
      rawDescription,
      rawType,
      keyHint,
      `${unit} g`,
    );
    const descriptionAr = pickString(rawDescriptionAr, descriptionEn);
    const description = descriptionEn ?? descriptionAr ?? `${unit} g`;
    const descriptionKey = `${unit}:${description}`;
    if (seen.has(descriptionKey)) return;
    seen.add(descriptionKey);
    const inferredType =
      pickString(rawType) ??
      (/\bcup|كوب/i.test(description) ? "cup" : "serving");
    result.push({
      id: pickString(rawId) ?? `portion-${index}`,
      type: inferredType,
      unit,
      description,
      description_en: descriptionEn,
      description_ar: descriptionAr,
    });
  };

  for (const raw of rawCandidates) {
    if (Array.isArray(raw)) {
      raw.forEach((entry, index) => addMeasurement(entry, index));
    } else if (isRecord(raw)) {
      const values = Object.entries(raw);
      if (
        raw.unit !== undefined ||
        raw.grams !== undefined ||
        raw.gramWeight !== undefined ||
        raw.weight !== undefined
      ) {
        addMeasurement(raw, 0, typeof raw.type === "string" ? raw.type : undefined);
      } else {
        values.forEach(([key, entry], index) =>
          addMeasurement(
            isRecord(entry) && !entry.id ? { ...entry, id: key } : entry,
            index,
            key,
          ),
        );
      }
    }
  }

  const translationServing = extractTranslationText(
    translationNode,
    ["serving", "portion", "servingLabel", "serving_description"],
    "en",
  );
  const translationServingAr = extractTranslationText(
    translationNode,
    ["serving", "portion", "servingLabel", "serving_description"],
    "ar",
  );
  const finalServingEn = servingDescription ?? translationServing;
  const finalServingAr =
    servingDescriptionAr ?? translationServingAr ?? finalServingEn;
  if (result.length === 0 && servingGrams && servingGrams > 0) {
    const desc = finalServingEn ?? `${servingGrams} g serving`;
    result.push({
      id: "serving",
      type: "serving",
      unit: servingGrams,
      description: desc,
      description_en: finalServingEn ?? desc,
      description_ar: finalServingAr ?? desc,
    });
  }
  if (result.length === 0 && finalServingEn) {
    const parsed = parseServingGrams(finalServingEn);
    if (parsed && parsed > 0) {
      result.push({
        id: "serving",
        type: "serving",
        unit: parsed,
        description: finalServingEn,
        description_en: finalServingEn,
        description_ar: finalServingAr,
      });
    }
  }

  return result;
};

const parseServingGrams = (value: unknown): number | undefined => {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : undefined;
  }
  if (isRecord(value)) {
    const direct =
      value.grams ??
      value.gramWeight ??
      value.gram_weight ??
      value.weightGrams ??
      value.weight_g ??
      value.weight ??
      value.unit;
    if (typeof direct === "number" && Number.isFinite(direct) && direct > 0) {
      return direct;
    }
    const text = pickString(
      value.description,
      value.label,
      value.name,
      value.serving,
    );
    return text ? parseServingGrams(text) : undefined;
  }
  if (typeof value !== "string") return undefined;
  const match = value.match(
    /(\d+(?:[.,]\d+)?)\s*(g|grams?|غرام|جرام|غ|جم)\b/i,
  );
  if (!match) return undefined;
  const grams = Number(match[1].replace(",", "."));
  return Number.isFinite(grams) && grams > 0 ? grams : undefined;
};

const extractServingGrams = (record: UnknownRecord): number | undefined => {
  const direct =
    parseServingGrams(record.servingGrams) ??
    parseServingGrams(record.serving_grams) ??
    parseServingGrams(record.servingWeightGrams) ??
    parseServingGrams(record.serving_weight_grams) ??
    parseServingGrams(record.servingSizeGrams) ??
    parseServingGrams(record.serving_size_g) ??
    parseServingGrams(record.portionGrams) ??
    parseServingGrams(record.servingWeight) ??
    parseServingGrams(record.servingSize) ??
    parseServingGrams(record.serving_size) ??
    parseServingGrams(record.serving);
  if (direct) return direct;
  const nested = record.nutrition;
  if (isRecord(nested)) {
    return (
      parseServingGrams(nested.servingGrams) ??
      parseServingGrams(nested.servingSize) ??
      parseServingGrams(nested.serving_weight_grams)
    );
  }
  return undefined;
};

const extractServingScale = (
  record: UnknownRecord,
  servingGrams: number | undefined,
): number => {
  const basis = pickString(
    record.basis,
    record.nutritionBasis,
    record.nutrition_basis,
    record.per,
    record.measurementBasis,
    isRecord(record.nutrition) ? record.nutrition.basis : undefined,
    isRecord(record.nutrition) ? record.nutrition.per : undefined,
  );
  if (basis && /100\s*g|100g|per.?100/i.test(basis)) return 1;
  const explicitPerServing =
    record.perServing === true ||
    record.nutritionPerServing === true ||
    record.valuesPerServing === true ||
    (basis !== undefined && /serving|portion|piece|unit/i.test(basis));
  if (explicitPerServing && servingGrams && servingGrams > 0) {
    return 100 / servingGrams;
  }
  return 1;
};

const DRINK_CATEGORY_RE =
  /\b(beverage|beverages|drink|drinks|juice|soda|coffee|tea|smoothie|shake|milkshake|water|kombucha)\b|مشروب|مشروبات|عصير|قهوة|شاي|سموذي|ماء/i;
const DRINK_NAME_RE =
  /\b(juice|soda|cola|lemonade|limeade|coffee|espresso|latte|cappuccino|mocha|americano|tea|chai|matcha|smoothie|milkshake|shake|kombucha|lemonade|drink|beverage|water|milk|kefir|lassi|ayran|horchata)\b|عصير|قهوة|شاي|سموذي|ميلك شيك|مشروب|ماء|حليب|لبن/i;
const DRINK_NAME_EXCLUDE_RE =
  /\b(cheese|yogurt|milk chocolate|ice cream|soup|sauce|dressing|oil|bread|chicken|beef|fish|rice|salad|cake|cookie)\b|جبن|زبادي|شوكولاتة الحليب|آيس كريم|شوربة|صلصة|زيت|خبز|دجاج|لحم|سمك|أرز|سلطة|كيك|بسكويت/i;

const resolveItemType = (
  record: UnknownRecord,
  categoryText: string,
  nameEn: string,
  containerKey: string,
  categoryId: number,
): "food" | "drink" => {
  const explicit = pickString(
    record.itemType,
    record.item_type,
    record.foodType,
    record.food_type,
    record.type,
    record.kind,
  );
  if (explicit && /drink|beverage|liquid/i.test(explicit)) return "drink";
  if (explicit && /food|meal|recipe|dish|solid/i.test(explicit)) return "food";
  const normalizedContainer = normalizeContainerKey(containerKey);
  if (normalizedContainer.includes("drink") || normalizedContainer.includes("beverage")) {
    return "drink";
  }
  if (categoryId === 14 || DRINK_CATEGORY_RE.test(categoryText)) {
    return "drink";
  }
  if (
    DRINK_NAME_RE.test(nameEn) &&
    !DRINK_NAME_EXCLUDE_RE.test(nameEn)
  ) {
    return "drink";
  }
  return "food";
};

const USDA_CATEGORY_FALLBACKS: Record<number, { en: string; ar: string; icon: string }> = {
  1: { en: "Dairy and Egg Products", ar: "الألبان والبيض", icon: "egg-outline" },
  2: { en: "Spices and Herbs", ar: "التوابل والأعشاب", icon: "leaf-outline" },
  3: { en: "Baby Foods", ar: "أغذية الأطفال", icon: "happy-outline" },
  4: { en: "Fats and Oils", ar: "الدهون والزيوت", icon: "water-outline" },
  5: { en: "Poultry Products", ar: "منتجات الدواجن", icon: "nutrition-outline" },
  6: { en: "Soups, Sauces, and Gravies", ar: "الشوربات والصلصات والمرق", icon: "restaurant-outline" },
  7: { en: "Sausages and Luncheon Meats", ar: "النقانق واللحوم الباردة", icon: "restaurant-outline" },
  8: { en: "Breakfast Cereals", ar: "حبوب الإفطار", icon: "nutrition-outline" },
  9: { en: "Fruits and Fruit Juices", ar: "الفواكه وعصائرها", icon: "nutrition-outline" },
  10: { en: "Pork Products", ar: "منتجات لحم الخنزير", icon: "restaurant-outline" },
  11: { en: "Vegetables and Vegetable Products", ar: "الخضروات ومنتجاتها", icon: "leaf-outline" },
  12: { en: "Nut and Seed Products", ar: "المكسرات والبذور", icon: "nutrition-outline" },
  13: { en: "Beef Products", ar: "منتجات لحم البقر", icon: "restaurant-outline" },
  14: { en: "Beverages", ar: "المشروبات", icon: "water-outline" },
  15: { en: "Finfish and Shellfish Products", ar: "الأسماك والمأكولات البحرية", icon: "fish-outline" },
  16: { en: "Legumes and Legume Products", ar: "البقوليات ومنتجاتها", icon: "leaf-outline" },
  17: { en: "Lamb, Veal, and Game Products", ar: "لحم الضأن والعجل والصيد", icon: "restaurant-outline" },
  18: { en: "Baked Products", ar: "المخبوزات", icon: "restaurant-outline" },
  19: { en: "Sweets", ar: "الحلويات", icon: "ice-cream-outline" },
  20: { en: "Cereal Grains and Pasta", ar: "الحبوب والمعكرونة", icon: "nutrition-outline" },
  21: { en: "Fast Foods", ar: "الوجبات السريعة", icon: "fast-food-outline" },
  22: { en: "Meals, Entrees, and Sides", ar: "الوجبات والأطباق الجانبية", icon: "restaurant-outline" },
  23: { en: "Snacks", ar: "الوجبات الخفيفة", icon: "fast-food-outline" },
  24: { en: "American Indian/Alaska Native Foods", ar: "أطعمة السكان الأصليين", icon: "restaurant-outline" },
  25: { en: "Restaurant Foods", ar: "أطعمة المطاعم", icon: "restaurant-outline" },
  26: { en: "Branded Foods", ar: "الأطعمة المغلفة", icon: "pricetag-outline" },
  27: { en: "Quality Control Materials", ar: "مواد مراقبة الجودة", icon: "flask-outline" },
};

const CATEGORY_RULES: readonly [RegExp, number][] = [
  [/\b(baby|infant)\b|أطفال|رضع/i, 3],
  [/\b(spice|herb|seasoning)\b|توابل|بهارات|أعشاب/i, 2],
  [/\b(fat|oil|butter|ghee)\b|دهون|زيوت|زبدة|سمن/i, 4],
  [/\b(poultry|chicken|turkey|duck)\b|دواجن|دجاج|ديك رومي|بط/i, 5],
  [/\b(soup|sauce|gravy)\b|شوربة|حساء|صلصة|مرق/i, 6],
  [/\b(cured|processed meat|sausage|bacon|luncheon)\b|نقانق|لحوم باردة|لانشون/i, 7],
  [/\b(breakfast cereal)\b|حبوب الإفطار/i, 8],
  [/\b(fruit|fruits)\b|فواكه|فاكهة/i, 9],
  [/\b(pork)\b|خنزير/i, 10],
  [/\b(vegetable|vegetables|veggie|veggies)\b|خضروات|خضار/i, 11],
  [/\b(nut|nuts|seed|seeds)\b|مكسرات|بذور/i, 12],
  [/\b(beef|steak)\b|لحم بقري|لحم بقر|ستيك/i, 13],
  [/\b(beverage|beverages|drink|drinks)\b|مشروبات|مشروب/i, 14],
  [/\b(fish|seafood|shellfish|salmon|tuna|shrimp)\b|أسماك|سمك|مأكولات بحرية|روبيان/i, 15],
  [/\b(legume|legumes|bean|beans|lentil|chickpea)\b|بقوليات|فاصوليا|عدس|حمص/i, 16],
  [/\b(lamb|veal|game)\b|ضأن|عجل|صيد/i, 17],
  [/\b(baked|bakery|bread|pastry|cake|muffin)\b|مخبوزات|خبز|معجنات|كيك/i, 18],
  [/\b(sweet|sweets|candy|dessert|chocolate)\b|حلويات|حلوى|شوكولاتة/i, 19],
  [/\b(cereal|grain|grains|pasta|rice|oats)\b|حبوب|معكرونة|أرز|شوفان/i, 20],
  [/\b(fast food)\b|وجبات سريعة/i, 21],
  [/\b(meal|meals|entree|entrees|dish|dishes|bowl|bowls|recipe|recipes|keto meal|keto meals)\b|وجبات|وجبة|طبق|أطباق|وصفة/i, 22],
  [/\b(snack|snacks|chips|cracker|crisps|popcorn)\b|وجبات خفيفة|سناكس|مقرمشات/i, 23],
  [/\b(restaurant)\b|مطاعم/i, 25],
  [/\b(branded|packaged|commercial)\b|مغلف|تجاري/i, 26],
];

const resolveCategory = (
  record: UnknownRecord,
  nameEn: string,
  itemType: "food" | "drink",
  categories: Map<number, { en: string; ar: string; icon: string }>,
): {
  categoryId: number;
  description?: string;
  descriptionAr?: string;
} => {
  const categoryRaw = record.category ?? record.categoryName ?? record.category_name;
  const categoryTextEn = pickString(
    readLocalizedField(categoryRaw, "en"),
    typeof record.category === "string" ? record.category : undefined,
    typeof record.categoryName === "string" ? record.categoryName : undefined,
    typeof record.category_description === "string"
      ? record.category_description
      : undefined,
  );
  const categoryTextAr = pickString(
    readLocalizedField(categoryRaw, "ar"),
    typeof record.category_ar === "string" ? record.category_ar : undefined,
  );
  const explicitNumericCategory = Number(
    record.categoryId ?? record.category_id ?? record.wweia_category_number,
  );
  if (
    Number.isInteger(explicitNumericCategory) &&
    explicitNumericCategory > 0 &&
    explicitNumericCategory <= 27
  ) {
    const fallback = USDA_CATEGORY_FALLBACKS[explicitNumericCategory];
    if (fallback) categories.set(explicitNumericCategory, fallback);
    return {
      categoryId: explicitNumericCategory,
      description: categoryTextEn ?? fallback?.en,
      descriptionAr: categoryTextAr ?? fallback?.ar,
    };
  }

  const searchableCategoryText = `${categoryTextEn ?? ""} ${categoryTextAr ?? ""}`;
  if (categoryTextEn || categoryTextAr) {
    for (const [regex, id] of CATEGORY_RULES) {
      if (regex.test(searchableCategoryText)) {
        const fallback = USDA_CATEGORY_FALLBACKS[id];
        if (fallback) categories.set(id, fallback);
        return {
          categoryId: id,
          description: categoryTextEn ?? fallback?.en,
          descriptionAr: categoryTextAr ?? fallback?.ar,
        };
      }
    }
    const syntheticId = 100_000 + (hashString(searchableCategoryText) % 800_000);
    const en = categoryTextEn ?? categoryTextAr ?? "Foods";
    const ar = categoryTextAr ?? categoryTextEn ?? "أطعمة";
    categories.set(syntheticId, { en, ar, icon: "restaurant-outline" });
    return {
      categoryId: syntheticId,
      description: en,
      descriptionAr: ar,
    };
  }

  if (itemType === "drink") {
    const fallback = USDA_CATEGORY_FALLBACKS[14];
    categories.set(14, fallback);
    return {
      categoryId: 14,
      description: fallback.en,
      descriptionAr: fallback.ar,
    };
  }

  return { categoryId: 0 };
};

const extractImage = (record: UnknownRecord): string => {
  const direct = pickString(
    record.imageUrl,
    record.image_url,
    record.highResImage,
    record.high_res_image,
    record.image,
    record.photo,
    record.thumbnailUrl,
    record.thumbnail_url,
    record.thumbnail,
    record.imageURL,
  );
  if (direct) {
    if (
      /^(https?:|data:|file:|content:|asset:|\/|\.\/)/i.test(direct) ||
      /\.(png|jpe?g|webp|gif|bmp|svg)(\?|$)/i.test(direct)
    ) {
      return direct;
    }
  }
  const nested =
    (isRecord(record.images) &&
      pickString(
        record.images.high,
        record.images.full,
        record.images.url,
        record.images.thumb,
      )) ||
    undefined;
  if (nested) return nested;
  const imageName = pickString(record.imageName, record.image_name);
  return imageName ?? "";
};

const extractFoodNameFromTranslationKey = (
  translationKey: string | undefined,
  id: string | undefined,
): string => {
  const source = translationKey || id || "";
  const segment = source.split(".").filter(Boolean).pop() ?? "";
  return segment
    .replace(/[_\-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
};

const buildFoodRecord = (
  candidate: RawFoodCandidate,
  definitionsByAddon: Map<string, UnknownRecord>,
): AddonFoodRecord | null => {
  const { addonId, containerKey, rawIndex, value: rawRecord, addonName } = candidate;
  const addon = definitionsByAddon.get(addonId);
  const translations = addon && isRecord(addon.translations) ? addon.translations : undefined;
  const translationKey = pickString(rawRecord.translationKey, rawRecord.translation_key);
  const translationNodeEn = resolveTranslationNode(
    translations,
    "en",
    translationKey,
    typeof rawRecord.id === "string" || typeof rawRecord.id === "number"
      ? String(rawRecord.id)
      : undefined,
    pickString(
      typeof rawRecord.name_en === "string" ? rawRecord.name_en : undefined,
      typeof rawRecord.name === "string" ? rawRecord.name : undefined,
    ),
  );
  const translationNodeAr = resolveTranslationNode(
    translations,
    "ar",
    translationKey,
    typeof rawRecord.id === "string" || typeof rawRecord.id === "number"
      ? String(rawRecord.id)
      : undefined,
    pickString(
      typeof rawRecord.name_en === "string" ? rawRecord.name_en : undefined,
      typeof rawRecord.name === "string" ? rawRecord.name : undefined,
    ),
  );
  const names = extractNames(rawRecord, translationNodeEn, translationNodeAr);
  const id = resolveRecordId(
    rawRecord,
    containerKey,
    addonId,
    rawIndex,
    candidate.path.length,
  );
  if (!names.name) {
    const fallbackName = extractFoodNameFromTranslationKey(translationKey, id);
    if (!fallbackName) return null;
    names.name = fallbackName;
    names.nameEn = names.nameEn ?? fallbackName;
    names.nameAr = names.nameAr ?? fallbackName;
  }
  const nameEn = names.nameEn ?? names.name;
  const nameAr = names.nameAr ?? names.name;

  const servingGrams = extractServingGrams(rawRecord);
  const servingScale = extractServingScale(rawRecord, servingGrams);
  const nutrientProfile = buildNutrientProfile(
    rawRecord,
    translationNodeEn,
    servingScale,
  );

  const translationDescriptionEn = extractTranslationText(
    translationNodeEn,
    ["description", "details", "notes", "text"],
    "en",
  );
  const translationDescriptionAr = extractTranslationText(
    translationNodeAr,
    ["description", "details", "notes", "text"],
    "ar",
  );
  const translationServingEn = extractTranslationText(
    translationNodeEn,
    ["serving", "portion", "servingLabel", "serving_description"],
    "en",
  );
  const translationServingAr = extractTranslationText(
    translationNodeAr,
    ["serving", "portion", "servingLabel", "serving_description"],
    "ar",
  );

  const description =
    pickString(
      readLocalizedField(rawRecord.description_en, "en"),
      typeof rawRecord.description === "string" ? rawRecord.description : undefined,
      translationDescriptionEn,
      readLocalizedField(rawRecord.details, "en"),
      readLocalizedField(rawRecord.notes, "en"),
    ) ?? undefined;
  const descriptionAr =
    pickString(
      readLocalizedField(rawRecord.description_ar, "ar"),
      readLocalizedField(rawRecord.description, "ar"),
      translationDescriptionAr,
      readLocalizedField(rawRecord.details, "ar"),
    ) ?? undefined;
  const servingDescription = pickString(
    readLocalizedField(rawRecord.servingDescription, "en"),
    typeof rawRecord.servingDescription === "string"
      ? rawRecord.servingDescription
      : undefined,
    typeof rawRecord.serving === "string" ? rawRecord.serving : undefined,
    translationServingEn,
  );
  const servingDescriptionAr = pickString(
    readLocalizedField(rawRecord.servingDescriptionAr, "ar"),
    translationServingAr,
    readLocalizedField(rawRecord.servingDescription, "ar"),
  );
  const ingredients = pickString(
    typeof rawRecord.ingredients === "string" ? rawRecord.ingredients : undefined,
    Array.isArray(rawRecord.ingredients)
      ? rawRecord.ingredients
          .filter((item): item is string => typeof item === "string")
          .join(", ")
      : undefined,
    typeof rawRecord.ingredientsText === "string"
      ? rawRecord.ingredientsText
      : undefined,
    typeof rawRecord.ingredients_text === "string"
      ? rawRecord.ingredients_text
      : undefined,
  );

  const categoryTextForType = pickString(
    readLocalizedField(rawRecord.category, "en"),
    typeof rawRecord.category === "string" ? rawRecord.category : undefined,
    typeof rawRecord.categoryName === "string" ? rawRecord.categoryName : undefined,
  ) ?? "";
  const prelimItemType = resolveItemType(
    rawRecord,
    categoryTextForType,
    nameEn,
    containerKey,
    0,
  );
  const categories = new Map<number, { en: string; ar: string; icon: string }>();
  const category = resolveCategory(rawRecord, nameEn, prelimItemType, categories);
  const itemType = resolveItemType(
    rawRecord,
    categoryTextForType,
    nameEn,
    containerKey,
    category.categoryId,
  );

  const aliases = Array.from(
    new Set(
      [
        ...splitAliases(rawRecord.aliases),
        ...splitAliases(rawRecord.keywords),
        ...splitAliases(rawRecord.keyword),
        ...splitAliases(rawRecord.tags),
        ...splitAliases(rawRecord.synonyms),
        ...splitAliases(rawRecord.searchTerms),
        ...splitAliases(rawRecord.search_terms),
        ...splitAliases(
          isRecord(translationNodeEn) ? translationNodeEn.aliases : undefined,
        ),
        ...splitAliases(
          isRecord(translationNodeEn) ? translationNodeEn.keywords : undefined,
        ),
        ...splitAliases(
          isRecord(translationNodeAr) ? translationNodeAr.aliases : undefined,
        ),
        ...splitAliases(
          isRecord(translationNodeAr) ? translationNodeAr.keywords : undefined,
        ),
      ]
        .map((alias) => alias.trim())
        .filter((alias) => {
          if (!alias) return false;
          const normalized = alias.toLowerCase();
          return (
            normalized !== nameEn.toLowerCase() &&
            normalized !== nameAr.toLowerCase()
          );
        }),
    ),
  );

  const scalar = nutrientProfile.scalarFields;
  const itemTypeValue = itemType;
  const details: AddonFoodDetails = {
    id,
    name: nameEn,
    name_en: nameEn,
    name_ar: nameAr,
    aliases: aliases.length > 0 ? aliases : undefined,
    protein: nutrientProfile.macros.protein,
    fat: nutrientProfile.macros.fat,
    energy: nutrientProfile.macros.energy,
    image: extractImage(rawRecord),
    alcohol: scalar.alcohol ?? 0,
    caffeine: scalar.caffeine ?? 0,
    calcium: scalar.calcium ?? 0,
    carbohydrate: nutrientProfile.macros.carbohydrate,
    category_id: category.categoryId > 0 ? category.categoryId : undefined,
    category_description:
      category.description ?? category.descriptionAr ?? "Foods",
    category_ar: category.descriptionAr ?? category.description,
    cholesterol: scalar.cholesterol ?? 0,
    fatty_acids: scalar.fatty_acids ?? 0,
    fiber_total: scalar.fiber_total ?? 0,
    foodName: nameEn,
    food_code: 0,
    food_source: "addon",
    highResImage: extractImage(rawRecord),
    imageName: "",
    iron: scalar.iron ?? 0,
    lowResImage: "",
    magnesium: scalar.magnesium ?? 0,
    main_food_description:
      description ??
      servingDescription ??
      `Nutrition values per 100 g of ${nameEn}.`,
    main_food_description_ar:
      descriptionAr ??
      servingDescriptionAr ??
      `القيم الغذائية لكل 100 غرام من ${nameAr}.`,
    multiplier: 1,
    phosphorus: scalar.phosphorus ?? 0,
    potassium: scalar.potassium ?? 0,
    selenium: scalar.selenium ?? 0,
    sodium: scalar.sodium ?? 0,
    sugars_total: scalar.sugars_total ?? 0,
    total_fat: nutrientProfile.macros.fat,
    vitamin_a: scalar.vitamin_a ?? 0,
    vitamin_b_12: scalar.vitamin_b_12 ?? 0,
    vitamin_c: scalar.vitamin_c ?? 0,
    vitamin_d: scalar.vitamin_d ?? 0,
    vitamin_e: scalar.vitamin_e ?? 0,
    vitamin_k: scalar.vitamin_k ?? 0,
    water: scalar.water ?? 0,
    wweia_category_number: category.categoryId,
    zinc: scalar.zinc ?? 0,
    measurements: [],
    additionalNutrients: nutrientProfile.additionalNutrients,
    addon_id: addonId,
    addon_name: pickString(addonName),
    item_type: itemTypeValue,
    serving_description: servingDescription,
    serving_description_ar: servingDescriptionAr,
    ingredients_text: ingredients,
    ...(scalar.vitamin_b_1 !== undefined
      ? { vitamin_b_1: scalar.vitamin_b_1 }
      : {}),
    ...(scalar.vitamin_b_2 !== undefined
      ? { vitamin_b_2: scalar.vitamin_b_2 }
      : {}),
    ...(scalar.vitamin_b_3 !== undefined
      ? { vitamin_b_3: scalar.vitamin_b_3 }
      : {}),
    ...(scalar.vitamin_b_5 !== undefined
      ? { vitamin_b_5: scalar.vitamin_b_5 }
      : {}),
    ...(scalar.vitamin_b_6 !== undefined
      ? { vitamin_b_6: scalar.vitamin_b_6 }
      : {}),
    ...(scalar.folate !== undefined ? { folate: scalar.folate } : {}),
    ...(scalar.iodine !== undefined ? { iodine: scalar.iodine } : {}),
    ...(scalar.copper !== undefined ? { copper: scalar.copper } : {}),
  } as AddonFoodDetails;

  return {
    id,
    addonId,
    addonName: pickString(addonName),
    name: nameEn,
    name_en: nameEn,
    name_ar: nameAr,
    aliases,
    description,
    description_ar: descriptionAr,
    ingredients,
    servingDescription,
    servingDescriptionAr,
    image: details.image,
    energy: nutrientProfile.macros.energy,
    protein: nutrientProfile.macros.protein,
    carbohydrate: nutrientProfile.macros.carbohydrate,
    fat: nutrientProfile.macros.fat,
    fiber_total: details.fiber_total,
    sugars_total: details.sugars_total,
    fatty_acids: details.fatty_acids,
    cholesterol: details.cholesterol,
    water: details.water,
    alcohol: details.alcohol,
    caffeine: details.caffeine,
    sodium: details.sodium,
    potassium: details.potassium,
    magnesium: details.magnesium,
    iron: details.iron,
    zinc: details.zinc,
    calcium: details.calcium,
    phosphorus: details.phosphorus,
    iodine: details.iodine ?? 0,
    selenium: details.selenium,
    copper: details.copper ?? 0,
    vitamin_a: details.vitamin_a,
    vitamin_b_12: details.vitamin_b_12,
    vitamin_c: details.vitamin_c,
    vitamin_d: details.vitamin_d,
    vitamin_e: details.vitamin_e,
    vitamin_k: details.vitamin_k,
    folate: details.folate ?? 0,
    scalarNutrients: scalar,
    categoryId: category.categoryId,
    categoryDescription: category.description,
    categoryDescriptionAr: category.descriptionAr,
    itemType,
    measurements: [],
    additionalNutrients: nutrientProfile.additionalNutrients,
    details,
  };
};

const finalizeMeasurements = async (
  record: AddonFoodRecord,
  candidate: RawFoodCandidate,
  definitionsByAddon: Map<string, UnknownRecord>,
): Promise<void> => {
  const addon = candidate.value;
  const definition = definitionsByAddon.get(candidate.addonId);
  const rawTranslations =
    definition && isRecord(definition.translations)
      ? definition.translations
      : undefined;
  const translationNode = resolveTranslationNode(
    rawTranslations,
    "en",
    pickString(addon.translationKey, addon.translation_key),
    typeof addon.id === "string" || typeof addon.id === "number"
      ? String(addon.id)
      : undefined,
    record.name_en,
  );
  const measurements = await parseMeasurements(
    addon,
    translationNode,
    extractServingGrams(addon),
    record.servingDescription,
    record.servingDescriptionAr,
  );
  record.measurements = measurements;
  const detailMeasurements = measurements.length > 0 ? [...measurements] : [];
  if (!detailMeasurements.some((m) => Math.abs(m.unit - 100) < 0.01)) {
    detailMeasurements.push({
      id: "default-100g",
      type: "serving",
      unit: 100,
      description: "100 g standard serving",
      description_en: "100 g standard serving",
      description_ar: "حصة قياسية (100 غ)",
    });
  }
  if (!detailMeasurements.some((m) => Math.abs(m.unit - 1) < 0.01)) {
    detailMeasurements.push({
      id: "default-1g",
      type: "gram",
      unit: 1,
      description: "1 gram",
      description_en: "1 gram",
      description_ar: "1 غرام",
    });
  }
  record.details = { ...record.details, measurements: detailMeasurements };
};

const buildCatalogFromDefinitionMap = async (
  definitions: Map<string, UnknownRecord>,
): Promise<AddonFoodCatalog> => {
  const categories = new Map<number, { en: string; ar: string; icon: string }>();
  const entries: AddonFoodCatalogEntry[] = [];
  const seenIds = new Map<string, number>();

  for (const [addonId, addon] of definitions.entries()) {
    const candidates = extractCandidatesFromAddon(addonId, addon);
    for (const candidate of candidates) {
      let record: AddonFoodRecord | null = null;
      try {
        record = buildFoodRecord(candidate, definitions);
      } catch (error) {
        console.warn(`Could not parse food from addon ${addonId}:`, error);
      }
      if (!record) continue;
      const existingCount = seenIds.get(record.id) ?? 0;
      if (existingCount > 0) {
        record.id = `${record.addonId}_${record.id}_${existingCount}`;
        record.details = { ...record.details, id: record.id };
      }
      seenIds.set(record.id, existingCount + 1);
      try {
        await finalizeMeasurements(record, candidate, definitions);
      } catch (error) {
        console.warn(`Could not parse portions from addon ${addonId}:`, error);
      }
      const collectionItems = new Map<number, { en: string; ar: string; icon: string }>();
      const categoryResolution = resolveCategory(
        candidate.value,
        record.name_en,
        record.itemType,
        collectionItems,
      );
      for (const [id, meta] of collectionItems.entries()) {
        categories.set(id, meta);
      }
      if (categoryResolution.categoryId > 0) {
        const existing = categories.get(categoryResolution.categoryId);
        if (!existing) {
          const fallback = USDA_CATEGORY_FALLBACKS[categoryResolution.categoryId];
          if (fallback) categories.set(categoryResolution.categoryId, fallback);
        }
      }
      const searchInput: SearchableFoodInput = {
        id: record.id,
        categoryId: record.categoryId,
        name_en: record.name_en,
        name_ar: record.name_ar,
        aliases: record.aliases,
        energy: record.energy,
        protein: record.protein,
        carbohydrate: record.carbohydrate,
        fat: record.fat,
        image: record.image,
        priority: 4,
        source: "addon",
        itemType: record.itemType,
      };
      entries.push({
        record,
        details: record.details,
        searchInput,
      });
    }
  }

  const signature = entries
    .map(
      (entry) =>
        `${entry.record.addonId}:${entry.record.id}:${entry.record.name_en}:${entry.record.energy}:${entry.record.protein}:${entry.record.carbohydrate}:${entry.record.fat}:${entry.record.categoryId}:${entry.record.additionalNutrients.length}:${entry.record.measurements.length}`,
    )
    .join("|");

  return {
    entries,
    byId: new Map(entries.map((entry) => [entry.record.id, entry])),
    categories,
    signature,
  };
};

let latestCategoryCatalog = new Map<number, { en: string; ar: string; icon: string }>();
let latestCatalogEntryList: AddonFoodCatalogEntry[] = [];
let latestCatalogById = new Map<string, AddonFoodCatalogEntry>();

const setLatestCategories = (
  categories: Map<number, { en: string; ar: string; icon: string }>,
): void => {
  latestCategoryCatalog = new Map(categories);
};

const setLatestCatalogEntries = (entries: AddonFoodCatalogEntry[]): void => {
  latestCatalogEntryList = [...entries];
  latestCatalogById = new Map(entries.map((entry) => [entry.record.id, entry]));
};

export const getCachedAddonFoodEntries = (): AddonFoodCatalogEntry[] => [
  ...latestCatalogEntryList,
];

export const getCachedAddonFoodDetails = (
  foodId: string,
): AddonFoodDetails | null =>
  latestCatalogById.get(foodId)?.details ?? null;

export const getCachedAddonFoodSearchEntry = (
  foodId: string,
): SearchableFoodInput | undefined =>
  latestCatalogById.get(foodId)?.searchInput;

export const getAddonFoodCategoryMeta = (
  categoryId: number | undefined,
): { en: string; ar: string; icon: string } | undefined => {
  if (categoryId === undefined) return undefined;
  return (
    latestCategoryCatalog.get(categoryId) ??
    USDA_CATEGORY_FALLBACKS[categoryId]
  );
};

export const getAddonFoodCategories = (): {
  id: number;
  en: string;
  ar: string;
  icon: string;
}[] =>
  Array.from(latestCategoryCatalog.entries()).map(([id, meta]) => ({
    id,
    en: meta.en,
    ar: meta.ar,
    icon: meta.icon,
  }));

export const extractAddonFoodCatalogFromDefinitions = async (
  addons: Record<string, unknown> | unknown,
  options?: { updateCache?: boolean },
): Promise<AddonFoodCatalog> => {
  const definitions = new Map<string, UnknownRecord>();
  if (isRecord(addons)) {
    for (const [id, definition] of Object.entries(addons)) {
      if (!isRecord(definition)) continue;
      definitions.set(id, definition);
    }
  } else if (Array.isArray(addons)) {
    for (const definition of addons) {
      if (!isRecord(definition)) continue;
      const id = pickString(definition.id);
      if (id) definitions.set(id, definition);
    }
  }
  const catalog = await buildCatalogFromDefinitionMap(definitions);
  if (options?.updateCache !== false) {
    setLatestCategories(catalog.categories);
    setLatestCatalogEntries(catalog.entries);
  }
  return catalog;
};

const loadInstalledDefinitions = async (): Promise<Map<string, UnknownRecord>> => {
  const definitions = new Map<string, UnknownRecord>();
  try {
    const installed = await getInstalledAddons();
    if (isRecord(installed)) {
      for (const [id, status] of Object.entries(installed)) {
        if (!isRecord(status)) continue;
        const addon = isRecord(status.addon) ? status.addon : status;
        if (isRecord(addon) && (isRecord(addon.config) || addon.id || addon.type)) {
          definitions.set(id, addon);
        }
      }
    }
  } catch (error) {
    console.warn("Could not read installed addons for food catalog:", error);
  }
  if (definitions.size === 0) {
    try {
      const embedded = await getInstalledEmbeddedData("nutrition");
      if (isRecord(embedded)) {
        for (const [id, addon] of Object.entries(embedded)) {
          if (isRecord(addon)) definitions.set(id, addon);
        }
      }
    } catch (error) {
      console.warn("Could not read nutrition addon data for food catalog:", error);
    }
  } else {
    try {
      const embedded = await getInstalledEmbeddedData("nutrition");
      if (isRecord(embedded)) {
        for (const [id, addon] of Object.entries(embedded)) {
          if (isRecord(addon) && !definitions.has(id)) {
            definitions.set(id, addon);
          }
        }
      }
    } catch {
      // Installed addon definitions are already available.
    }
  }
  return definitions;
};

export const loadAddonFoodCatalog = async (): Promise<AddonFoodCatalog> => {
  const definitions = await loadInstalledDefinitions();
  const catalog = await buildCatalogFromDefinitionMap(definitions);
  setLatestCategories(catalog.categories);
  setLatestCatalogEntries(catalog.entries);
  return catalog;
};

export const loadAddonFoodsForLanguage = async (
  language: string,
): Promise<AddonFoodRecord[]> => {
  const catalog = await loadAddonFoodCatalog();
  const languageIsArabic = language.toLowerCase().startsWith("ar");
  return catalog.entries.map((entry) => ({
    ...entry.record,
    name: languageIsArabic
      ? entry.record.name_ar || entry.record.name_en
      : entry.record.name_en || entry.record.name_ar,
  }));
};

export const extractAddonFoodRecordsFromDefinitionsMap = async (
  definitions: Record<string, unknown> | unknown,
): Promise<AddonFoodRecord[]> => {
  const catalog = await extractAddonFoodCatalogFromDefinitions(definitions);
  return catalog.entries.map((entry) => entry.record);
};

export const findAddonFoodCatalogEntry = (
  catalog: AddonFoodCatalog,
  foodId: string,
): AddonFoodCatalogEntry | undefined => catalog.byId.get(foodId);

export const getAddonFoodDetailsFromCatalog = (
  catalog: AddonFoodCatalog,
  foodId: string,
): AddonFoodDetails | null => catalog.byId.get(foodId)?.details ?? null;

export const getAddonFoodDetails = async (
  foodId: string,
): Promise<AddonFoodDetails | null> => {
  const catalog = await loadAddonFoodCatalog();
  return getAddonFoodDetailsFromCatalog(catalog, foodId);
};

export const getAddonFoodSearchInput = (
  details: Pick<
    AddonFoodDetails,
    "id" | "name" | "category_id" | "name_en" | "name_ar" | "aliases" | "energy" | "protein" | "carbohydrate" | "fat" | "image" | "item_type"
  >,
): SearchableFoodInput => ({
  id: details.id,
  categoryId: details.category_id ?? 0,
  name_en: details.name_en ?? details.name ?? "",
  name_ar: details.name_ar ?? details.name ?? "",
  aliases: details.aliases ?? [],
  energy: details.energy,
  protein: details.protein,
  carbohydrate: details.carbohydrate,
  fat: details.fat,
  image: details.image,
  priority: 4,
  source: "addon",
  itemType: details.item_type,
});

export const resetAddonFoodCategoryRegistry = (): void => {
  latestCategoryCatalog = new Map();
  latestCatalogEntryList = [];
  latestCatalogById = new Map();
};

export const __testing = {
  extractCandidatesFromAddon,
  buildNutrientProfile,
  resolveNutrientDefinition,
  parseServingGrams,
  resolveCategory,
  resolveItemType,
  extractServingScale,
};
