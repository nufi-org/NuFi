import fs from "node:fs";
import path from "node:path";
import {
  USDA_NUTRIENTS,
  resolvePortionIconType,
  translateClauseToArabic,
} from "../usda-arabic-lexicon.mjs";
import {
  convertAmountToTargetUnit,
  normalizeUnit,
  roundNum,
} from "./fnddsUnits.mjs";
import {
  areDuplicatePortions,
  IngestDataError,
  loadNutrientRanks,
} from "../shared/ingestPipelineCore.mjs";

const PORTION_ARABIC_PATTERNS = [
  [/^quantity not specified$/i, () => "كمية غير محددة"],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*cup(?:s)?$/i, (_m, q) => `${q || "1"} كوب`],
  [
    /^(\d+(?:\.\d+)?|\d+\/\d+)?\s*fl\s*oz\s*\(no ice\)$/i,
    (_m, q) => `${q || "1"} أونصة سائلة (بدون ثلج)`,
  ],
  [
    /^(\d+(?:\.\d+)?|\d+\/\d+)?\s*fl\s*oz\s*\(with ice\)$/i,
    (_m, q) => `${q || "1"} أونصة سائلة (مع ثلج)`,
  ],
  [
    /^(\d+(?:\.\d+)?|\d+\/\d+)?\s*fl\s*oz(?:\s*\(nfs\))?$/i,
    (_m, q) => `${q || "1"} أونصة سائلة`,
  ],
  [
    /^(\d+(?:\.\d+)?|\d+\/\d+)?\s*tablespoon(?:s)?$/i,
    (_m, q) => `${q || "1"} ملعقة كبيرة`,
  ],
  [
    /^(\d+(?:\.\d+)?|\d+\/\d+)?\s*teaspoon(?:s)?$/i,
    (_m, q) => `${q || "1"} ملعقة صغيرة`,
  ],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*tbsp$/i, (_m, q) => `${q || "1"} ملعقة كبيرة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*tsp$/i, (_m, q) => `${q || "1"} ملعقة صغيرة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*slice(?:s)?$/i, (_m, q) => `${q || "1"} شريحة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*piece(?:s)?$/i, (_m, q) => `${q || "1"} قطعة`],
  [
    /^(\d+(?:\.\d+)?|\d+\/\d+)?\s*sandwich(?:es)?$/i,
    (_m, q) => `${q || "1"} شطيرة`,
  ],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*burger(?:s)?$/i, (_m, q) => `${q || "1"} برجر`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*small$/i, (_m, q) => `${q || "1"} حجم صغير`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*medium$/i, (_m, q) => `${q || "1"} حجم متوسط`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*large$/i, (_m, q) => `${q || "1"} حجم كبير`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*regular$/i, (_m, q) => `${q || "1"} حجم عادي`],
  [
    /^(\d+(?:\.\d+)?|\d+\/\d+)?\s*cubic inch(?:es)?$/i,
    (_m, q) => `${q || "1"} بوصة مكعبة`,
  ],
  [
    /^(\d+(?:\.\d+)?|\d+\/\d+)?\s*individual(?: school)? container$/i,
    (_m, q) => `${q || "1"} عبوة فردية`,
  ],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*bottle(?:s)?$/i, (_m, q) => `${q || "1"} زجاجة`],
  [
    /^(\d+(?:\.\d+)?|\d+\/\d+)?\s*can(?:s)?$/i,
    (_m, q) => `${q || "1"} علبة معدنية`,
  ],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*bar(?:s)?$/i, (_m, q) => `${q || "1"} لوح`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*bowl(?:s)?$/i, (_m, q) => `${q || "1"} وعاء`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*plate(?:s)?$/i, (_m, q) => `${q || "1"} طبق`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*egg(?:s)?$/i, (_m, q) => `${q || "1"} بيضة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*patty|patties$/i, (_m, q) => `${q || "1"} قرص`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*serving(?:s)?$/i, (_m, q) => `${q || "1"} حصة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*package(?:s)?$/i, (_m, q) => `${q || "1"} عبوة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*packet(?:s)?$/i, (_m, q) => `${q || "1"} ظرف`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*roll(?:s)?$/i, (_m, q) => `${q || "1"} لفة خبز`],
];

const D2_CATEGORY_MAP = new Map([
  ["21", 13],
  ["22", 10],
  ["23", 17],
  ["24", 5],
  ["25", 7],
  ["26", 15],
  ["27", 22],
  ["28", 22],
  ["41", 16],
  ["42", 12],
  ["50", 18],
  ["51", 18],
  ["52", 18],
  ["53", 18],
  ["55", 18],
  ["56", 20],
  ["57", 22],
  ["58", 22],
  ["71", 11],
  ["72", 11],
  ["73", 11],
  ["74", 11],
  ["75", 11],
  ["76", 22],
  ["77", 22],
  ["91", 19],
  ["92", 14],
  ["94", 14],
  ["93", 28],
]);

const D1_CATEGORY_MAP = new Map([
  ["1", 1],
  ["3", 1],
  ["6", 9],
  ["8", 4],
]);

const SKIP_RAW_NUTRIENT_IDS = new Set([2047, 2048, 1085, 1050, 1063, 2033]);

function resolvePortionAmount(desc) {
  const numMatch = desc.match(/^(\d+(?:\.\d+)?)/);
  if (numMatch) return Number(numMatch[1]);
  if (desc.startsWith("1/2")) return 0.5;
  if (desc.startsWith("1/4")) return 0.25;
  if (desc.startsWith("3/4")) return 0.75;
  return 1;
}

function translatePortionDescription(desc) {
  for (const [re, fn] of PORTION_ARABIC_PATTERNS) {
    const match = desc.match(re);
    if (match) return fn(...match);
  }
  return translateClauseToArabic(desc);
}

export function translateFnddsPortion(portionDescription, gramWeight) {
  const desc = String(portionDescription || "1 serving").trim();
  const gw = roundNum(gramWeight, 1);
  const arDesc = translatePortionDescription(desc);
  const enLabel =
    desc.includes("(") && desc.includes("g)")
      ? desc
      : `${desc}${gw > 0 ? ` (${gw} g)` : ""}`;
  const arLabel =
    arDesc.includes("(") && arDesc.includes("غ)")
      ? arDesc
      : `${arDesc}${gw > 0 ? ` (${gw} غ)` : ""}`;

  return { amount: resolvePortionAmount(desc), enLabel, arLabel };
}

export function resolveFnddsCategoryId(food) {
  const code = String(food.foodCode || "");
  const desc = (food.description || "").toLowerCase();
  const wweiaDesc = (
    food.wweiaFoodCategory?.wweiaFoodCategoryDescription || ""
  ).toLowerCase();

  const descriptionRules = [
    { matches: () => desc.includes("baby food") || wweiaDesc.includes("baby food"), categoryId: 3 },
    { matches: () => desc.startsWith("soup") || wweiaDesc.includes("soup"), categoryId: 6 },
    {
      matches: () =>
        desc.includes("gravy") ||
        desc.includes("sauce") ||
        desc.includes("dip") ||
        wweiaDesc.includes("sauce"),
      categoryId: 6,
    },
  ];
  const descriptionMatch = descriptionRules.find((rule) => rule.matches());
  if (descriptionMatch) return descriptionMatch.categoryId;

  const d2 = code.slice(0, 2);
  if (d2 === "54") return /cereal|granola/.test(desc) ? 8 : 23;
  const d1 = code.slice(0, 1);
  if (d1 === "1" || d1 === "3") return D1_CATEGORY_MAP.get(d1);
  return D2_CATEGORY_MAP.get(d2) ?? D1_CATEGORY_MAP.get(d1) ?? 22;
}

export { loadNutrientRanks };

function normalizeFnddsNutrient(foodNutrient, nutrientRanks) {
  const nutrient = foodNutrient?.nutrient;
  if (!nutrient || !Number.isFinite(nutrient.id)) {
    throw new Error("FNDDS nutrient row requires a numeric nutrient id.");
  }
  const amount = Number(foodNutrient.amount);
  if (!Number.isFinite(amount)) {
    throw new Error(`FNDDS nutrient ${nutrient.id} has a non-numeric amount.`);
  }
  if (amount <= 0) return null;
  if (Number.isFinite(nutrient.rank) && !nutrientRanks.has(nutrient.id)) {
    nutrientRanks.set(nutrient.id, nutrient.rank);
  }
  const targetUnit =
    USDA_NUTRIENTS[nutrient.id]?.unitEn ?? normalizeUnit(nutrient.unitName);
  const normalizedAmount = convertAmountToTargetUnit(
    amount,
    nutrient.unitName,
    targetUnit,
  );
  return normalizedAmount > 0 ? [nutrient.id, normalizedAmount] : null;
}

function collectRawNutrientMap(foodNutrients, nutrientRanks) {
  const rawById = new Map();
  for (const foodNutrient of foodNutrients || []) {
    const entry = normalizeFnddsNutrient(foodNutrient, nutrientRanks);
    if (entry) rawById.set(entry[0], entry[1]);
  }
  return rawById;
}

function buildCanonicalNutrientsList(rawById, energyKcal, macros, nutrientRanks) {
  const canonicalMap = new Map();
  for (const [nid, amt] of rawById.entries()) {
    if (!SKIP_RAW_NUTRIENT_IDS.has(nid) && amt > 0) {
      canonicalMap.set(nid, amt);
    }
  }
  if (energyKcal > 0) canonicalMap.set(1008, energyKcal);
  if (macros.fat > 0) canonicalMap.set(1004, macros.fat);
  if (macros.carbohydrate > 0) canonicalMap.set(1005, macros.carbohydrate);
  if (macros.fiber > 0) canonicalMap.set(1079, macros.fiber);
  if (macros.sugars > 0) canonicalMap.set(2000, macros.sugars);

  return [...canonicalMap.entries()]
    .map(([nid, amt]) => [nid, roundNum(amt, 4)])
    .sort(
      (a, b) =>
        (nutrientRanks.get(a[0]) ?? 99999) - (nutrientRanks.get(b[0]) ?? 99999),
    );
}

function normalizeFnddsPortion(portion) {
  const gramWeight = roundNum(Number(portion.gramWeight), 2);
  if (gramWeight <= 0) return null;
  const description = String(portion.portionDescription || "").trim();
  const modifier = String(portion.modifier || "").trim();
  const measureUnitId = Number(portion.measureUnit?.id) || 9999;
  const iconType = resolvePortionIconType(measureUnitId, modifier, description);
  const { amount, enLabel, arLabel } = translateFnddsPortion(description, gramWeight);
  return [
    roundNum(amount, 3),
    measureUnitId,
    iconType,
    enLabel,
    arLabel,
    gramWeight,
  ];
}

function buildDeduplicatedPortions(foodPortions) {
  const sourcePortions = foodPortions || [];
  if (!Array.isArray(sourcePortions)) {
    throw new Error("FNDDS foodPortions must be an array.");
  }
  if (
    sourcePortions.some(
      (portion) =>
        !portion || !Number.isFinite(Number(portion.gramWeight)),
    )
  ) {
    throw new Error("FNDDS portion row requires a numeric gramWeight.");
  }
  const sortedPortions = [...sourcePortions]
    .filter((portion) => Number(portion.gramWeight) > 0)
    .sort(
      (a, b) =>
        (Number(a.sequenceNumber) || 999) - (Number(b.sequenceNumber) || 999),
    );

  const portions = [];
  for (const p of sortedPortions) {
    const candidate = normalizeFnddsPortion(p);
    if (!candidate) continue;
    if (portions.some((existing) => areDuplicatePortions(candidate, existing))) {
      continue;
    }
    portions.push(candidate);
  }
  return portions;
}

export function parseFnddsFood(f, nutrientRanks) {
  const fdcId = Number(f?.fdcId);
  const nameEn = String(f?.description || "").trim();
  if (!Number.isFinite(fdcId) || !nameEn) {
    throw new Error("FNDDS food requires a numeric fdcId and non-empty description.");
  }
  const rawById = collectRawNutrientMap(f.foodNutrients, nutrientRanks);

  let energyKcal =
    [1008, 2047, 2048].map((id) => rawById.get(id) ?? 0).find((v) => v > 0) ?? 0;

  const protein = rawById.get(1003) ?? 0;
  const fat = rawById.get(1004) ?? rawById.get(1085) ?? 0;
  const carbohydrate = rawById.get(1005) ?? rawById.get(1050) ?? 0;
  const fiber = rawById.get(1079) ?? rawById.get(2033) ?? 0;
  const sugars = rawById.get(2000) ?? rawById.get(1063) ?? 0;
  const starch = rawById.get(1009) ?? 0;

  if (energyKcal <= 0) {
    const effectiveCarb = carbohydrate > 0 ? carbohydrate : starch + sugars;
    const estimated = protein * 4 + effectiveCarb * 4 + fat * 9;
    if (estimated > 0) {
      energyKcal = estimated;
      rawById.set(1008, energyKcal);
    }
  }

  return {
    fdcId,
    foodCode: String(f.foodCode || ""),
    nameEn,
    categoryId: resolveFnddsCategoryId(f),
    energyKcal: roundNum(energyKcal, 1),
    protein: roundNum(protein, 2),
    carbohydrate: roundNum(carbohydrate, 2),
    fat: roundNum(fat, 2),
    nutrients: buildCanonicalNutrientsList(
      rawById,
      energyKcal,
      { fat, carbohydrate, fiber, sugars },
      nutrientRanks,
    ),
    portions: buildDeduplicatedPortions(f.foodPortions),
  };
}

function extractFoodsArray(parsed) {
  const foods = Array.isArray(parsed)
    ? parsed
    : parsed?.SurveyFoods ?? parsed?.foods ?? parsed?.SurveyFood;
  if (!Array.isArray(foods)) {
    throw new Error("FNDDS JSON must contain a supported foods array.");
  }
  return foods;
}

export function loadFnddsFiles(dirPath) {
  const files = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith(".json"))
    .sort((a, b) => {
      const numA = Number.parseInt(a, 10);
      const numB = Number.parseInt(b, 10);
      return !Number.isNaN(numA) && !Number.isNaN(numB)
        ? numA - numB
        : a.localeCompare(b);
    });

  if (files.length === 0) {
    throw new Error(`No JSON files found in ${dirPath}`);
  }

  const allFoods = [];
  let concatenatedStr = "";
  const parseErrors = [];

  for (const file of files) {
    const content = fs.readFileSync(path.join(dirPath, file), "utf8");
    concatenatedStr += content;
    try {
      allFoods.push(...extractFoodsArray(JSON.parse(content)));
    } catch (error) {
      parseErrors.push({
        file,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (parseErrors.length === 0 && allFoods.length > 0) {
    return { filesCount: files.length, foods: allFoods };
  }
  try {
    const foods = extractFoodsArray(JSON.parse(concatenatedStr));
    return { filesCount: files.length, foods };
  } catch (error) {
    const diagnostics = [
      ...parseErrors,
      {
        file: files.join(", "),
        reason: error instanceof Error ? error.message : String(error),
      },
    ];
    throw new IngestDataError(
      `Unable to parse FNDDS input files: ${files.join(", ")}.`,
      diagnostics,
    );
  }
}
