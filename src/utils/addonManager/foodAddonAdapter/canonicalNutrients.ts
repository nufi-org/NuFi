import { normalizeText } from "./primitives";

export type CanonicalNutrient = {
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

interface NutrientIdParams {
  id: number;
}

export const hasCanonicalNutrientId = ({ id }: NutrientIdParams): boolean =>
  CANONICAL_BY_ID.has(id);

interface NutrientNameParams {
  rawName: string;
}

const stripParenthesized = (value: string): string => {
  let result = "";
  let cursor = 0;
  while (cursor < value.length) {
    const open = value.indexOf("(", cursor);
    if (open === -1) {
      result += value.slice(cursor);
      break;
    }
    const close = value.indexOf(")", open + 1);
    if (close === -1) {
      result += value.slice(cursor);
      break;
    }
    result += value.slice(cursor, open) + " ";
    cursor = close + 1;
  }
  return result;
};

const normalizeNutrientName = ({ rawName }: NutrientNameParams): string =>
  stripParenthesized(rawName)
    .replace(/[µμ]/g, "u")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/\b(mg|mcg|ug|g|grams?|iu|kcal|kj|dv|percent)\b/g, " ")
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, " ")
    .trim();

const parseNumericNutrientId = (rawId: unknown): number => {
  if (typeof rawId === "number") return rawId;
  if (typeof rawId !== "string") return Number.NaN;
  if (!/^\d+$/.test(rawId.trim())) return Number.NaN;
  return Number(rawId);
};

interface CanonicalIdParams {
  numericId: number;
}

const findCanonicalById = ({
  numericId,
}: CanonicalIdParams): CanonicalNutrient | undefined => {
  if (!Number.isFinite(numericId)) return undefined;
  return (
    CANONICAL_BY_ID.get(numericId) ??
    CANONICAL_BY_SECONDARY_ID.get(numericId)
  );
};

const resolveNutrientRawName = (rawId: unknown, rawName: unknown): string => {
  if (typeof rawName === "string") return rawName;
  if (typeof rawId === "string") return rawId;
  return "";
};

interface RegexEscapeParams {
  value: string;
}

const escapeRegex = ({ value }: RegexEscapeParams): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

interface AliasMatchParams {
  name: string;
  alias: string;
}

const aliasMatchesName = ({ name, alias }: AliasMatchParams): boolean => {
  if (!alias) return false;
  if (name === alias) return true;
  if (alias.length < 3) return false;
  const pattern = new RegExp(`(^| )${escapeRegex({ value: alias })}( |$)`);
  return pattern.test(name);
};

export const resolveNutrientDefinition = (
  rawId: unknown,
  rawName: unknown,
): CanonicalNutrient | undefined => {
  const byId = findCanonicalById({
    numericId: parseNumericNutrientId(rawId),
  });
  if (byId) return byId;

  const name = normalizeNutrientName({
    rawName: resolveNutrientRawName(rawId, rawName),
  });
  if (!name) return undefined;
  return CANONICAL_ALIAS_LIST.find((entry) =>
    aliasMatchesName({ name, alias: entry.alias }),
  )?.def;
};

const VITAMIN_EXACT = ["vitamin", "vitamins"] as const;
const MINERAL_EXACT = ["mineral", "minerals"] as const;
const CARB_EXACT = ["carbohydrate", "carbs"] as const;
const FATTY_ACID_EXACT = ["fatty_acid"] as const;
const AMINO_ACID_EXACT = ["amino_acid"] as const;

interface GroupRuleParams {
  group: string;
  exactValues: readonly string[];
  pattern: RegExp;
}

const matchesGroupRule = ({
  group,
  exactValues,
  pattern,
}: GroupRuleParams): boolean =>
  exactValues.includes(group) || pattern.test(group);

const VITAMIN_NAME_RE =
  /vitamin|folate|thiamin|riboflavin|niacin|biotin|cobalamin|choline/;
const MINERAL_NAME_RE =
  /iron|zinc|calcium|sodium|potassium|magnesium|selenium|copper|iodine|phosphorus|manganese|fluoride/;
const MINERAL_PARENT_NAME_RE =
  /mineral|iron|zinc|calcium|sodium|potassium|magnesium|selenium|copper|iodine|phosphorus/;

const inferGroupFromName = ({ name }: { name: string }): string => {
  const lower = name.toLowerCase();
  if (VITAMIN_NAME_RE.test(lower)) return "vitamin";
  if (MINERAL_NAME_RE.test(lower)) return "mineral";
  if (/fiber|sugar|starch|carb/.test(lower)) return "carbohydrate";
  if (/fat|omega|cholesterol/.test(lower)) return "fatty_acid";
  return "other";
};

interface FattyAcidSubtypeParams {
  group: string;
  name: string;
}

const inferFattyAcidSubtype = ({
  group,
  name,
}: FattyAcidSubtypeParams): string => {
  if (/\bamino\b/.test(group)) return "amino_acid";
  const lower = name.toLowerCase();
  if (/vitamin/.test(lower)) return "vitamin";
  if (MINERAL_PARENT_NAME_RE.test(lower)) return "mineral";
  return "fatty_acid";
};

interface InferNutrientGroupParams {
  rawGroup: unknown;
  name: string;
  fallback: string;
}

export const inferNutrientGroup = ({
  rawGroup,
  name,
  fallback,
}: InferNutrientGroupParams): string => {
  const group = normalizeText(rawGroup).toLowerCase();
  if (matchesGroupRule({ group, exactValues: VITAMIN_EXACT, pattern: /vitamin/ })) {
    return "vitamin";
  }
  if (matchesGroupRule({ group, exactValues: MINERAL_EXACT, pattern: /mineral/ })) {
    return "mineral";
  }
  if (
    matchesGroupRule({
      group,
      exactValues: CARB_EXACT,
      pattern: /fiber|sugar|starch|carb/,
    })
  ) {
    return "carbohydrate";
  }
  if (
    matchesGroupRule({
      group,
      exactValues: FATTY_ACID_EXACT,
      pattern: /fat|lipid|omega|acid/,
    })
  ) {
    return inferFattyAcidSubtype({ group, name });
  }
  if (matchesGroupRule({ group, exactValues: AMINO_ACID_EXACT, pattern: /amino/ })) {
    return "amino_acid";
  }
  if (group === "other") return "other";
  if (fallback !== "other") return fallback;
  return inferGroupFromName({ name });
};
