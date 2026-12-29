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

function appendGramSuffix(description, grams, unit) {
  const hasGramsMarker = description.includes("(") && description.includes(`${unit})`);
  if (hasGramsMarker || grams <= 0) return description;
  return `${description} (${grams} ${unit})`;
}

export function translateFnddsPortion(portionDescription, gramWeight) {
  const desc = String(portionDescription || "1 serving").trim();
  const grams = roundNum(gramWeight, 1);
  const arDesc = translatePortionDescription(desc);
  return {
    amount: resolvePortionAmount(desc),
    enLabel: appendGramSuffix(desc, grams, "g"),
    arLabel: appendGramSuffix(arDesc, grams, "غ"),
  };
}

function isBabyFoodDescription(desc, wweiaDesc) {
  return desc.includes("baby food") || wweiaDesc.includes("baby food");
}

function isSoupDescription(desc, wweiaDesc) {
  return desc.startsWith("soup") || wweiaDesc.includes("soup");
}

function isSauceDescription(desc, wweiaDesc) {
  const isSauce = desc.includes("gravy") || desc.includes("sauce") || desc.includes("dip");
  return isSauce || wweiaDesc.includes("sauce");
}

function resolveFnddsDescriptionCategory(desc, wweiaDesc) {
  if (isBabyFoodDescription(desc, wweiaDesc)) return 3;
  if (isSoupDescription(desc, wweiaDesc)) return 6;
  if (isSauceDescription(desc, wweiaDesc)) return 6;
  return null;
}

function resolveFnddsCodeCategory(code, desc) {
  const d2 = code.slice(0, 2);
  if (d2 === "54") return /cereal|granola/.test(desc) ? 8 : 23;
  const d1 = code.slice(0, 1);
  if (d1 === "1" || d1 === "3") return D1_CATEGORY_MAP.get(d1);
  return D2_CATEGORY_MAP.get(d2) ?? D1_CATEGORY_MAP.get(d1) ?? 22;
}

export function resolveFnddsCategoryId(food) {
  const code = String(food.foodCode || "");
  const desc = (food.description || "").toLowerCase();
  const wweiaDesc = (
    food.wweiaFoodCategory?.wweiaFoodCategoryDescription || ""
  ).toLowerCase();

  const descriptionCategory = resolveFnddsDescriptionCategory(desc, wweiaDesc);
  if (descriptionCategory !== null) return descriptionCategory;
  return resolveFnddsCodeCategory(code, desc);
}

export { loadNutrientRanks };

function requireFnddsNutrient(foodNutrient) {
  const nutrient = foodNutrient?.nutrient;
  if (!nutrient || !Number.isFinite(nutrient.id)) {
    throw new Error("FNDDS nutrient row requires a numeric nutrient id.");
  }
  return nutrient;
}

function requireNumericAmount(foodNutrient, nutrientId) {
  const amount = Number(foodNutrient.amount);
  if (!Number.isFinite(amount)) {
    throw new Error(`FNDDS nutrient ${nutrientId} has a non-numeric amount.`);
  }
  return amount;
}

function registerNutrientRank(nutrient, nutrientRanks) {
  const hasNewRank = Number.isFinite(nutrient.rank) && !nutrientRanks.has(nutrient.id);
  if (hasNewRank) {
    nutrientRanks.set(nutrient.id, nutrient.rank);
  }
}

function normalizeFnddsNutrient(foodNutrient, nutrientRanks) {
  const nutrient = requireFnddsNutrient(foodNutrient);
  const amount = requireNumericAmount(foodNutrient, nutrient.id);
  if (amount <= 0) return null;
  registerNutrientRank(nutrient, nutrientRanks);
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

function setPositiveNutrient(map, id, amount) {
  if (amount > 0) map.set(id, amount);
}

function canonicalizeNutrientEntries(canonicalMap, nutrientRanks) {
  return [...canonicalMap.entries()]
    .map(([nid, amt]) => [nid, roundNum(amt, 4)])
    .sort(
      (a, b) =>
        (nutrientRanks.get(a[0]) ?? 99999) - (nutrientRanks.get(b[0]) ?? 99999),
    );
}

function buildCanonicalNutrientsList(rawById, energyKcal, macros, nutrientRanks) {
  const canonicalMap = new Map();
  for (const [nid, amt] of rawById.entries()) {
    if (!SKIP_RAW_NUTRIENT_IDS.has(nid) && amt > 0) {
      canonicalMap.set(nid, amt);
    }
  }
  setPositiveNutrient(canonicalMap, 1008, energyKcal);
  setPositiveNutrient(canonicalMap, 1004, macros.fat);
  setPositiveNutrient(canonicalMap, 1005, macros.carbohydrate);
  setPositiveNutrient(canonicalMap, 1079, macros.fiber);
  setPositiveNutrient(canonicalMap, 2000, macros.sugars);
  return canonicalizeNutrientEntries(canonicalMap, nutrientRanks);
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

function validateFoodPortions(foodPortions) {
  const sourcePortions = foodPortions || [];
  if (!Array.isArray(sourcePortions)) {
    throw new Error("FNDDS foodPortions must be an array.");
  }
  const hasInvalidPortion = sourcePortions.some(
    (portion) => !portion || !Number.isFinite(Number(portion.gramWeight)),
  );
  if (hasInvalidPortion) {
    throw new Error("FNDDS portion row requires a numeric gramWeight.");
  }
  return sourcePortions;
}

function sortPortionsBySequence(sourcePortions) {
  return sourcePortions
    .filter((portion) => Number(portion.gramWeight) > 0)
    .sort(
      (a, b) =>
        (Number(a.sequenceNumber) || 999) - (Number(b.sequenceNumber) || 999),
    );
}

function appendUniquePortions(sortedPortions) {
  const portions = [];
  for (const portion of sortedPortions) {
    const candidate = normalizeFnddsPortion(portion);
    if (!candidate) continue;
    const duplicate = portions.some((existing) => areDuplicatePortions(candidate, existing));
    if (!duplicate) portions.push(candidate);
  }
  return portions;
}

function buildDeduplicatedPortions(foodPortions) {
  const sourcePortions = validateFoodPortions(foodPortions);
  return appendUniquePortions(sortPortionsBySequence(sourcePortions));
}

function requireFoodIdentity(food) {
  const fdcId = Number(food?.fdcId);
  const nameEn = String(food?.description || "").trim();
  if (!Number.isFinite(fdcId) || !nameEn) {
    throw new Error("FNDDS food requires a numeric fdcId and non-empty description.");
  }
  return { fdcId, nameEn };
}

function readMacroValues(rawById) {
  return {
    protein: rawById.get(1003) ?? 0,
    fat: rawById.get(1004) ?? rawById.get(1085) ?? 0,
    carbohydrate: rawById.get(1005) ?? rawById.get(1050) ?? 0,
    fiber: rawById.get(1079) ?? rawById.get(2033) ?? 0,
    sugars: rawById.get(2000) ?? rawById.get(1063) ?? 0,
    starch: rawById.get(1009) ?? 0,
  };
}

function resolveEnergyKcal(rawById, macros) {
  const direct = [1008, 2047, 2048]
    .map((id) => rawById.get(id) ?? 0)
    .find((value) => value > 0);
  if (direct) return direct;
  const effectiveCarb = macros.carbohydrate > 0 ? macros.carbohydrate : macros.starch + macros.sugars;
  const estimated = macros.protein * 4 + effectiveCarb * 4 + macros.fat * 9;
  if (estimated > 0) rawById.set(1008, estimated);
  return estimated;
}

export function parseFnddsFood(f, nutrientRanks) {
  const { fdcId, nameEn } = requireFoodIdentity(f);
  const rawById = collectRawNutrientMap(f.foodNutrients, nutrientRanks);
  const macros = readMacroValues(rawById);
  const energyKcal = resolveEnergyKcal(rawById, macros);

  return {
    fdcId,
    foodCode: String(f.foodCode || ""),
    nameEn,
    categoryId: resolveFnddsCategoryId(f),
    energyKcal: roundNum(energyKcal, 1),
    protein: roundNum(macros.protein, 2),
    carbohydrate: roundNum(macros.carbohydrate, 2),
    fat: roundNum(macros.fat, 2),
    nutrients: buildCanonicalNutrientsList(
      rawById,
      energyKcal,
      { fat: macros.fat, carbohydrate: macros.carbohydrate, fiber: macros.fiber, sugars: macros.sugars },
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

function compareFnddsFileNames(a, b) {
  const numA = Number.parseInt(a, 10);
  const numB = Number.parseInt(b, 10);
  const bothNumeric = !Number.isNaN(numA) && !Number.isNaN(numB);
  return bothNumeric ? numA - numB : a.localeCompare(b);
}

function listFnddsFiles(dirPath) {
  const files = fs
    .readdirSync(dirPath)
    .filter((fileName) => fileName.endsWith(".json"))
    .sort(compareFnddsFileNames);
  if (files.length === 0) {
    throw new Error(`No JSON files found in ${dirPath}`);
  }
  return files;
}

function parseFoodFileContents(dirPath, files) {
  const allFoods = [];
  const parseErrors = [];
  let concatenatedStr = "";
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
  return { allFoods, parseErrors, concatenatedStr };
}

function buildFnddsDiagnostics(files, parseErrors, error) {
  return [
    ...parseErrors,
    {
      file: files.join(", "),
      reason: error instanceof Error ? error.message : String(error),
    },
  ];
}

function parseConcatenatedOrThrow(files, concatenatedStr, parseErrors) {
  try {
    const foods = extractFoodsArray(JSON.parse(concatenatedStr));
    return { filesCount: files.length, foods };
  } catch (error) {
    const diagnostics = buildFnddsDiagnostics(files, parseErrors, error);
    throw new IngestDataError(
      `Unable to parse FNDDS input files: ${files.join(", ")}.`,
      diagnostics,
    );
  }
}

export function loadFnddsFiles(dirPath) {
  const files = listFnddsFiles(dirPath);
  const { allFoods, parseErrors, concatenatedStr } = parseFoodFileContents(dirPath, files);
  const canUseParsedFoods = parseErrors.length === 0 && allFoods.length > 0;
  if (canUseParsedFoods) {
    return { filesCount: files.length, foods: allFoods };
  }
  return parseConcatenatedOrThrow(files, concatenatedStr, parseErrors);
}
