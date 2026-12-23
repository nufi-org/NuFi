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

export function translateFnddsPortion(portionDescription, gramWeight) {
  const desc = String(portionDescription || "1 serving").trim();
  const gw = roundNum(gramWeight, 1);

  let arDesc = "";
  for (const [re, fn] of PORTION_ARABIC_PATTERNS) {
    const match = desc.match(re);
    if (match) {
      arDesc = fn(...match);
      break;
    }
  }
  if (!arDesc) {
    arDesc = translateClauseToArabic(desc);
  }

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

  if (desc.includes("baby food") || wweiaDesc.includes("baby food")) return 3;
  if (desc.startsWith("soup") || wweiaDesc.includes("soup")) return 6;
  if (
    desc.includes("gravy") ||
    desc.includes("sauce") ||
    desc.includes("dip") ||
    wweiaDesc.includes("sauce")
  ) {
    return 6;
  }

  const d2 = code.slice(0, 2);
  if (d2 === "54") {
    return desc.includes("cereal") || desc.includes("granola") ? 8 : 23;
  }

  const d1 = code.slice(0, 1);
  if (d1 === "1" || d1 === "3") return D1_CATEGORY_MAP.get(d1);
  return D2_CATEGORY_MAP.get(d2) ?? D1_CATEGORY_MAP.get(d1) ?? 22;
}

export function loadNutrientRanks(csvDir) {
  const ranks = new Map();
  const csvPath = path.join(csvDir, "nutrient_466ab9d0.csv");
  if (!fs.existsSync(csvPath)) return ranks;
  const lines = fs.readFileSync(csvPath, "utf8").split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i];
    if (!line) continue;
    const parts = line.split(",");
    if (parts.length < 5) continue;
    const id = Number(parts[0].replace(/"/g, ""));
    const rank = Number(parts[parts.length - 1].replace(/"/g, ""));
    if (Number.isFinite(id) && Number.isFinite(rank)) {
      ranks.set(id, rank);
    }
  }
  return ranks;
}

function collectRawNutrientMap(foodNutrients, nutrientRanks) {
  const rawById = new Map();
  for (const fn of foodNutrients || []) {
    const n = fn?.nutrient;
    if (!n || !Number.isFinite(n.id)) continue;
    const rawAmt = Number(fn.amount);
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) continue;

    if (Number.isFinite(n.rank) && !nutrientRanks.has(n.id)) {
      nutrientRanks.set(n.id, n.rank);
    }
    const targetUnit = USDA_NUTRIENTS[n.id]?.unitEn ?? normalizeUnit(n.unitName);
    const normalizedAmt = convertAmountToTargetUnit(rawAmt, n.unitName, targetUnit);
    if (normalizedAmt > 0) {
      rawById.set(n.id, normalizedAmt);
    }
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

function buildDeduplicatedPortions(foodPortions) {
  const sortedPortions = [...(foodPortions || [])]
    .filter((p) => Number(p?.gramWeight) > 0)
    .sort(
      (a, b) =>
        (Number(a.sequenceNumber) || 999) - (Number(b.sequenceNumber) || 999),
    );

  const portions = [];
  const seenGramWeights = new Set();
  for (const p of sortedPortions) {
    const gw = roundNum(Number(p.gramWeight), 2);
    if (gw <= 0) continue;
    const roundedGw1 = roundNum(gw, 1);
    if (seenGramWeights.has(roundedGw1)) continue;
    seenGramWeights.add(roundedGw1);

    const desc = String(p.portionDescription || "").trim();
    const modifier = String(p.modifier || "").trim();
    const measureUnitId = Number(p.measureUnit?.id) || 9999;
    const iconType = resolvePortionIconType(measureUnitId, modifier, desc);
    const { amount, enLabel, arLabel } = translateFnddsPortion(desc, gw);
    portions.push([
      roundNum(amount, 3),
      measureUnitId,
      iconType,
      enLabel,
      arLabel,
      gw,
    ]);
  }
  return portions;
}

export function parseFnddsFood(f, nutrientRanks) {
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
    fdcId: Number(f.fdcId),
    foodCode: String(f.foodCode || ""),
    nameEn: String(f.description || "").trim(),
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
  return Array.isArray(parsed)
    ? parsed
    : parsed.SurveyFoods || parsed.foods || parsed.SurveyFood || [];
}

export function loadFnddsFiles(dirPath) {
  const files = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith(".json"))
    .sort((a, b) => {
      const numA = parseInt(a, 10);
      const numB = parseInt(b, 10);
      return !Number.isNaN(numA) && !Number.isNaN(numB)
        ? numA - numB
        : a.localeCompare(b);
    });

  if (files.length === 0) {
    throw new Error(`No JSON files found in ${dirPath}`);
  }

  const allFoods = [];
  let concatenatedStr = "";
  let needsConcat = false;

  for (const file of files) {
    const content = fs.readFileSync(path.join(dirPath, file), "utf8");
    concatenatedStr += content;
    try {
      allFoods.push(...extractFoodsArray(JSON.parse(content)));
    } catch {
      needsConcat = true;
    }
  }

  if (needsConcat || allFoods.length === 0) {
    return {
      filesCount: files.length,
      foods: extractFoodsArray(JSON.parse(concatenatedStr)),
    };
  }
  return { filesCount: files.length, foods: allFoods };
}
