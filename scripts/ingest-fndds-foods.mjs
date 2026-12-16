import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import {
  USDA_CATEGORIES,
  USDA_MEASURE_UNITS,
  USDA_NUTRIENTS,
  translateFoodNameToArabic,
  generateFoodAliases,
  resolvePortionIconType,
  translatePortionLabel,
  translateClauseToArabic,
} from "./usda-arabic-lexicon.mjs";

const ROOT = process.cwd();
const CSV_DIR = path.join(ROOT, "public", "assets", "aistudio");
const OUT_DIR = path.join(ROOT, "src", "assets", "data");

function roundNum(val, decimals = 2) {
  if (!Number.isFinite(val) || val <= 0) return 0;
  const factor = 10 ** decimals;
  const rounded = Math.round(val * factor) / factor;
  if (rounded > 0) return rounded;
  const sig = Number(val.toPrecision(2));
  return sig > 0 ? sig : 0;
}

function singularize(word) {
  if (word.endsWith("ies") && word.length > 4) return word.slice(0, -3) + "y";
  if (
    word.endsWith("es") &&
    word.length > 3 &&
    (word.endsWith("shes") ||
      word.endsWith("ches") ||
      word.endsWith("sses") ||
      word.endsWith("xes") ||
      word.endsWith("toes"))
  ) {
    return word.slice(0, -2);
  }
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 3) {
    return word.slice(0, -1);
  }
  return word;
}

/**
 * Strict canonical normalization:
 * lowercases, trims, cleans punctuation/whitespace, and applies singular/plural normalization
 * while keeping composite/prepared dishes distinct from plain raw or single-prep foods.
 */
function normalizeCanonicalName(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^\w\s%]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map(singularize)
    .join(" ");
}

function normalizeUnit(unitName) {
  const raw = String(unitName || "").trim();
  const low = raw.toLowerCase();
  if (low === "ug" || low === "mcg" || low === "µg" || low === "μg") return "µg";
  if (low === "mg") return "mg";
  if (low === "g") return "g";
  if (low === "kcal") return "kcal";
  if (low === "kj") return "kJ";
  if (low === "iu") return "IU";
  if (low === "sp gr") return "sp gr";
  return raw;
}

function convertAmountToTargetUnit(amount, fromUnit, toUnit) {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const src = normalizeUnit(fromUnit);
  const dst = normalizeUnit(toUnit);
  if (!dst || src === dst) return amount;
  if (src === "mg" && dst === "µg") return amount * 1000;
  if (src === "µg" && dst === "mg") return amount / 1000;
  if (src === "g" && dst === "mg") return amount * 1000;
  if (src === "mg" && dst === "g") return amount / 1000;
  if (src === "g" && dst === "µg") return amount * 1_000_000;
  if (src === "µg" && dst === "g") return amount / 1_000_000;
  if (src === "kJ" && dst === "kcal") return amount / 4.184;
  if (src === "kcal" && dst === "kJ") return amount * 4.184;
  return amount;
}

function loadNutrientRanks() {
  const ranks = new Map();
  const csvPath = path.join(CSV_DIR, "nutrient_466ab9d0.csv");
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

function normalizePortionLabelForDedup(enLabel) {
  return String(enLabel || "")
    .replace(/\(\s*\d+(?:\.\d+)?\s*g\s*\)\s*$/i, "")
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const PORTION_ARABIC_PATTERNS = [
  [/^quantity not specified$/i, () => "كمية غير محددة"],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*cup(?:s)?$/i, (m, q) => `${q || "1"} كوب`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*fl\s*oz\s*\(no ice\)$/i, (m, q) => `${q || "1"} أونصة سائلة (بدون ثلج)`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*fl\s*oz\s*\(with ice\)$/i, (m, q) => `${q || "1"} أونصة سائلة (مع ثلج)`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*fl\s*oz(?:\s*\(nfs\))?$/i, (m, q) => `${q || "1"} أونصة سائلة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*tablespoon(?:s)?$/i, (m, q) => `${q || "1"} ملعقة كبيرة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*teaspoon(?:s)?$/i, (m, q) => `${q || "1"} ملعقة صغيرة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*tbsp$/i, (m, q) => `${q || "1"} ملعقة كبيرة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*tsp$/i, (m, q) => `${q || "1"} ملعقة صغيرة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*slice(?:s)?$/i, (m, q) => `${q || "1"} شريحة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*piece(?:s)?$/i, (m, q) => `${q || "1"} قطعة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*sandwich(?:es)?$/i, (m, q) => `${q || "1"} شطيرة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*burger(?:s)?$/i, (m, q) => `${q || "1"} برجر`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*small$/i, (m, q) => `${q || "1"} حجم صغير`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*medium$/i, (m, q) => `${q || "1"} حجم متوسط`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*large$/i, (m, q) => `${q || "1"} حجم كبير`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*regular$/i, (m, q) => `${q || "1"} حجم عادي`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*cubic inch(?:es)?$/i, (m, q) => `${q || "1"} بوصة مكعبة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*individual(?: school)? container$/i, (m, q) => `${q || "1"} عبوة فردية`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*bottle(?:s)?$/i, (m, q) => `${q || "1"} زجاجة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*can(?:s)?$/i, (m, q) => `${q || "1"} علبة معدنية`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*bar(?:s)?$/i, (m, q) => `${q || "1"} لوح`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*bowl(?:s)?$/i, (m, q) => `${q || "1"} وعاء`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*plate(?:s)?$/i, (m, q) => `${q || "1"} طبق`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*egg(?:s)?$/i, (m, q) => `${q || "1"} بيضة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*patty|patties$/i, (m, q) => `${q || "1"} قرص`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*serving(?:s)?$/i, (m, q) => `${q || "1"} حصة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*package(?:s)?$/i, (m, q) => `${q || "1"} عبوة`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*packet(?:s)?$/i, (m, q) => `${q || "1"} ظرف`],
  [/^(\d+(?:\.\d+)?|\d+\/\d+)?\s*roll(?:s)?$/i, (m, q) => `${q || "1"} لفة خبز`],
];

function translateFnddsPortion(portionDescription, gramWeight) {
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

  const enLabel = desc.includes("(") && desc.includes("g)")
    ? desc
    : `${desc}${gw > 0 ? ` (${gw} g)` : ""}`;
  const arLabel = arDesc.includes("(") && arDesc.includes("غ)")
    ? arDesc
    : `${arDesc}${gw > 0 ? ` (${gw} غ)` : ""}`;

  let amount = 1;
  const numMatch = desc.match(/^(\d+(?:\.\d+)?)/);
  if (numMatch) {
    amount = Number(numMatch[1]);
  } else if (desc.startsWith("1/2")) {
    amount = 0.5;
  } else if (desc.startsWith("1/4")) {
    amount = 0.25;
  } else if (desc.startsWith("3/4")) {
    amount = 0.75;
  }

  return { amount, enLabel, arLabel };
}

function resolveFnddsCategoryId(food) {
  const code = String(food.foodCode || "");
  const desc = (food.description || "").toLowerCase();
  const wweiaDesc = (food.wweiaFoodCategory?.wweiaFoodCategoryDescription || "").toLowerCase();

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
  const d1 = code.slice(0, 1);

  if (d1 === "1") return 1;
  if (d2 === "21") return 13;
  if (d2 === "22") return 10;
  if (d2 === "23") return 17;
  if (d2 === "24") return 5;
  if (d2 === "25") return 7;
  if (d2 === "26") return 15;
  if (d2 === "27" || d2 === "28") return 22;
  if (d1 === "3") return 1;
  if (d2 === "41") return 16;
  if (d2 === "42") return 12;
  if (["50", "51", "52", "53", "55"].includes(d2)) return 18;
  if (d2 === "54") {
    if (desc.includes("cereal") || desc.includes("granola")) return 8;
    return 23;
  }
  if (d2 === "56") return 20;
  if (d2 === "57" || d2 === "58") return 22;
  if (d1 === "6") return 9;
  if (["71", "72", "73", "74", "75"].includes(d2)) return 11;
  if (d2 === "76" || d2 === "77") return 22;
  if (d1 === "8") return 4;
  if (d2 === "91") return 19;
  if (d2 === "92" || d2 === "94") return 14;
  if (d2 === "93") return 28;
  return 22;
}

function parseFnddsFood(f, nutrientRanks) {
  const fdcId = Number(f.fdcId);
  const foodCode = String(f.foodCode || "");
  const nameEn = String(f.description || "").trim();
  const categoryId = resolveFnddsCategoryId(f);

  const rawById = new Map();
  for (const fn of f.foodNutrients || []) {
    const n = fn?.nutrient;
    if (!n || !Number.isFinite(n.id)) continue;
    const rawAmt = Number(fn.amount);
    if (!Number.isFinite(rawAmt) || rawAmt <= 0) continue;

    if (Number.isFinite(n.rank) && !nutrientRanks.has(n.id)) {
      nutrientRanks.set(n.id, n.rank);
    }

    const meta = USDA_NUTRIENTS[n.id];
    const targetUnit = meta?.unitEn ?? normalizeUnit(n.unitName);
    const normalizedAmt = convertAmountToTargetUnit(rawAmt, n.unitName, targetUnit);
    if (normalizedAmt > 0) {
      rawById.set(n.id, normalizedAmt);
    }
  }

  // Energy priority: 1008 (Energy kcal) -> 2047 (Atwater General) -> 2048 (Atwater Specific)
  let energyKcal = 0;
  if ((rawById.get(1008) ?? 0) > 0) energyKcal = rawById.get(1008);
  else if ((rawById.get(2047) ?? 0) > 0) energyKcal = rawById.get(2047);
  else if ((rawById.get(2048) ?? 0) > 0) energyKcal = rawById.get(2048);

  const protein = rawById.get(1003) ?? 0;
  const fat = rawById.get(1004) ?? rawById.get(1085) ?? 0;
  const carbohydrate = rawById.get(1005) ?? rawById.get(1050) ?? 0;
  const fiber = rawById.get(1079) ?? rawById.get(2033) ?? 0;
  const sugars = rawById.get(2000) ?? rawById.get(1063) ?? 0;
  const starch = rawById.get(1009) ?? 0;

  // Fallback kcal calculation if kcal is missing but macronutrients are present
  if (energyKcal <= 0) {
    const effectiveCarb = carbohydrate > 0 ? carbohydrate : starch + sugars;
    const estimated = protein * 4 + effectiveCarb * 4 + fat * 9;
    if (estimated > 0) {
      energyKcal = estimated;
      rawById.set(1008, energyKcal);
    }
  }

  // Canonical nutrient map (non-zero only)
  const canonicalMap = new Map();
  const skipRawIds = new Set([2047, 2048, 1085, 1050, 1063, 2033]);
  for (const [nid, amt] of rawById.entries()) {
    if (skipRawIds.has(nid)) continue;
    if (amt > 0) canonicalMap.set(nid, amt);
  }
  if (energyKcal > 0) canonicalMap.set(1008, energyKcal);
  if (fat > 0) canonicalMap.set(1004, fat);
  if (carbohydrate > 0) canonicalMap.set(1005, carbohydrate);
  if (fiber > 0) canonicalMap.set(1079, fiber);
  if (sugars > 0) canonicalMap.set(2000, sugars);

  const nutrients = [...canonicalMap.entries()]
    .map(([nid, amt]) => [nid, roundNum(amt, 4)])
    .sort(
      (a, b) =>
        (nutrientRanks.get(a[0]) ?? 99999) -
        (nutrientRanks.get(b[0]) ?? 99999),
    );

  const sortedPortions = [...(f.foodPortions || [])]
    .filter((p) => Number(p?.gramWeight) > 0)
    .sort((a, b) => (Number(a.sequenceNumber) || 999) - (Number(b.sequenceNumber) || 999));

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

  return {
    fdcId,
    foodCode,
    nameEn,
    categoryId,
    energyKcal: roundNum(energyKcal, 1),
    protein: roundNum(protein, 2),
    carbohydrate: roundNum(carbohydrate, 2),
    fat: roundNum(fat, 2),
    nutrients,
    portions,
  };
}

function loadFnddsFiles(dirPath) {
  const files = fs
    .readdirSync(dirPath)
    .filter((f) => f.endsWith(".json"))
    .sort((a, b) => {
      const numA = parseInt(a, 10);
      const numB = parseInt(b, 10);
      if (!Number.isNaN(numA) && !Number.isNaN(numB)) {
        return numA - numB;
      }
      return a.localeCompare(b);
    });

  if (files.length === 0) {
    throw new Error(`No JSON files found in ${dirPath}`);
  }

  // Attempt individual file parsing first
  let allFoods = [];
  let concatenatedStr = "";
  let needsConcat = false;

  for (const file of files) {
    const filePath = path.join(dirPath, file);
    const content = fs.readFileSync(filePath, "utf8");
    concatenatedStr += content;
    try {
      const parsed = JSON.parse(content);
      const list = Array.isArray(parsed)
        ? parsed
        : parsed.SurveyFoods || parsed.foods || parsed.SurveyFood || [];
      allFoods.push(...list);
    } catch {
      needsConcat = true;
    }
  }

  if (needsConcat || allFoods.length === 0) {
    const fullParsed = JSON.parse(concatenatedStr);
    allFoods = Array.isArray(fullParsed)
      ? fullParsed
      : fullParsed.SurveyFoods || fullParsed.foods || fullParsed.SurveyFood || [];
  }

  return { filesCount: files.length, foods: allFoods };
}

export function main() {
  const fnndsDir = [
    path.join(ROOT, "fnns"),
    path.join(ROOT, "fnnds"),
  ].find((d) => fs.existsSync(d));

  if (!fnndsDir) {
    throw new Error("Neither ./fnns nor ./fnnds directory exists.");
  }

  console.log(`Reading FNDDS dataset from: ${fnndsDir}...`);
  const { filesCount, foods: fnddsFoods } = loadFnddsFiles(fnndsDir);
  console.log(`Loaded ${fnddsFoods.length} FNDDS survey foods from ${filesCount} files.`);

  // Load existing USDA database assets
  const metadataPath = path.join(OUT_DIR, "usda_metadata.json");
  const metadata = JSON.parse(fs.readFileSync(metadataPath, "utf8"));
  const searchIndexPath = path.join(OUT_DIR, "usda_search_index.bin");
  const existingSearchRows = JSON.parse(
    zlib.inflateSync(fs.readFileSync(searchIndexPath)).toString("utf8"),
  );

  const existingChunkCount = metadata.chunkCount || 9;
  const chunkRanges = [...metadata.chunkRanges];
  const existingChunks = new Array(existingChunkCount);
  const chunkDirty = new Array(existingChunkCount).fill(false);

  for (let i = 0; i < existingChunkCount; i++) {
    const chunkPath = path.join(OUT_DIR, `usda_chunk_${i}.bin`);
    existingChunks[i] = JSON.parse(
      zlib.inflateSync(fs.readFileSync(chunkPath)).toString("utf8"),
    );
  }

  const chunk8Ids = new Set(Object.keys(existingChunks[8] || {}).map(Number));

  function findExistingChunkIdx(fdcId) {
    if (chunk8Ids.has(fdcId)) return 8;
    for (let i = 0; i < 8; i++) {
      const [minId, maxId] = chunkRanges[i];
      if (fdcId >= minId && fdcId <= maxId) return i;
    }
    return -1;
  }

  // Build index over existing Foundation & SR Legacy foods
  const existingByNorm = new Map();
  for (let i = 0; i < existingSearchRows.length; i++) {
    const row = existingSearchRows[i];
    const norm = normalizeCanonicalName(row[2]);
    if (!existingByNorm.has(norm)) {
      existingByNorm.set(norm, { fdcId: row[0], rowIdx: i, source: row[9] || "sr_legacy" });
    }
  }

  const nutrientRanks = loadNutrientRanks();

  let skippedDuplicates = 0;
  let portionsEnriched = 0;
  let newFnddsItemsAdded = 0;
  const newFnddsSearchRows = [];
  const newFnddsRecords = [];

  for (const f of fnddsFoods) {
    const parsed = parseFnddsFood(f, nutrientRanks);
    const norm = normalizeCanonicalName(parsed.nameEn);
    const match = existingByNorm.get(norm);

    if (match !== undefined) {
      // DUPLICATE IDENTIFIED: Keep existing Foundation or SR Legacy record as primary!
      skippedDuplicates++;
      const primaryChunkIdx = findExistingChunkIdx(match.fdcId);
      if (primaryChunkIdx >= 0) {
        const record = existingChunks[primaryChunkIdx][String(match.fdcId)];
        if (record) {
          const existingPortions = record[6] || [];
          let enrichedAny = false;

          for (const fnddsPortion of parsed.portions) {
            const fnddsGw = fnddsPortion[5];
            const fnddsLabelNorm = normalizePortionLabelForDedup(fnddsPortion[3]);

            const isDuplicatePortion = existingPortions.some((ep) => {
              const epLabelNorm = normalizePortionLabelForDedup(ep[3]);
              const epGw = ep[5];
              if (fnddsLabelNorm && epLabelNorm && fnddsLabelNorm === epLabelNorm) {
                return true;
              }
              if (Math.abs(fnddsGw - epGw) <= 1) {
                return true;
              }
              return false;
            });

            if (!isDuplicatePortion) {
              existingPortions.push(fnddsPortion);
              portionsEnriched++;
              enrichedAny = true;
            }
          }

          if (enrichedAny) {
            record[6] = existingPortions;
            chunkDirty[primaryChunkIdx] = true;
          }
        }
      }
    } else {
      // GENUINELY NEW FNDDS ITEM
      const nameAr = translateFoodNameToArabic(parsed.nameEn);
      const aliases = generateFoodAliases(parsed.nameEn, nameAr, parsed.categoryId);

      newFnddsSearchRows.push([
        parsed.fdcId,
        parsed.categoryId,
        parsed.nameEn,
        nameAr,
        aliases,
        parsed.energyKcal,
        parsed.protein,
        parsed.carbohydrate,
        parsed.fat,
        "fndds",
      ]);

      newFnddsRecords.push({
        fdcId: parsed.fdcId,
        ndbNumber: parsed.foodCode,
        categoryId: parsed.categoryId,
        nameEn: parsed.nameEn,
        nameAr,
        aliases,
        nutrients: parsed.nutrients,
        portions: parsed.portions,
        source: "fndds",
      });

      newFnddsItemsAdded++;
    }
  }

  // Sort new FNDDS items deterministically by fdcId ascending
  newFnddsSearchRows.sort((a, b) => a[0] - b[0]);
  newFnddsRecords.sort((a, b) => a.fdcId - b.fdcId);

  // Distribute new FNDDS items evenly across balanced chunks (~1,000–1,200 foods per chunk)
  const TARGET_CHUNK_SIZE = 1056;
  const numNewChunks = Math.max(1, Math.round(newFnddsRecords.length / TARGET_CHUNK_SIZE));
  const newChunkRanges = [];
  const newChunkCount = numNewChunks;

  console.log(
    `Partitioning ${newFnddsRecords.length} new FNDDS items into ${newChunkCount} balanced chunks (~${Math.round(newFnddsRecords.length / newChunkCount)} items/chunk)...`,
  );

  let startItemIdx = 0;
  for (let c = 0; c < newChunkCount; c++) {
    const chunkIdx = existingChunkCount + c;
    const remainingItems = newFnddsRecords.length - startItemIdx;
    const remainingChunks = newChunkCount - c;
    const chunkSize = Math.ceil(remainingItems / remainingChunks);
    const endItemIdx = startItemIdx + chunkSize;

    const slice = newFnddsRecords.slice(startItemIdx, endItemIdx);
    const minFdc = slice[0].fdcId;
    const maxFdc = slice[slice.length - 1].fdcId;
    newChunkRanges.push([minFdc, maxFdc]);

    const chunkMap = {};
    for (const item of slice) {
      chunkMap[String(item.fdcId)] = [
        item.ndbNumber,
        item.categoryId,
        item.nameEn,
        item.nameAr,
        item.aliases,
        item.nutrients,
        item.portions,
        "fndds",
      ];
    }

    const chunkPath = path.join(OUT_DIR, `usda_chunk_${chunkIdx}.bin`);
    const compressed = zlib.deflateSync(JSON.stringify(chunkMap), { level: 9 });
    fs.writeFileSync(chunkPath, compressed);
    console.log(
      `Wrote usda_chunk_${chunkIdx}.bin: ${slice.length} items (${minFdc}..${maxFdc}, ${(compressed.length / 1024).toFixed(1)} KB)`,
    );

    startItemIdx = endItemIdx;
  }

  // Write modified existing chunks (chunks with enriched portions)
  let updatedExistingChunks = 0;
  for (let i = 0; i < existingChunkCount; i++) {
    if (!chunkDirty[i]) continue;
    const chunkPath = path.join(OUT_DIR, `usda_chunk_${i}.bin`);
    const compressed = zlib.deflateSync(JSON.stringify(existingChunks[i]), { level: 9 });
    fs.writeFileSync(chunkPath, compressed);
    updatedExistingChunks++;
  }

  // Combined search rows
  const combinedSearchRows = [...existingSearchRows, ...newFnddsSearchRows];
  const compressedIndex = zlib.deflateSync(JSON.stringify(combinedSearchRows), { level: 9 });
  fs.writeFileSync(searchIndexPath, compressedIndex);

  // Update metadata
  const totalChunks = existingChunkCount + newChunkCount;
  const finalChunkRanges = [...chunkRanges, ...newChunkRanges];

  const updatedMetadata = {
    ...metadata,
    version: "sr_legacy_2018_04+foundation_2025+fndds_2023",
    totalFoods: combinedSearchRows.length,
    fnddsFoodsCount: newFnddsItemsAdded,
    totalNutrientsCatalog: Object.keys(USDA_NUTRIENTS).length,
    chunkCount: totalChunks,
    chunkRanges: finalChunkRanges,
  };
  fs.writeFileSync(metadataPath, JSON.stringify(updatedMetadata));

  console.log("\n========================================================");
  console.log("=== USDA FNDDS Survey Foods Integration Summary ===");
  console.log("========================================================");
  console.log(`files processed: ${filesCount}`);
  console.log(`skipped duplicates: ${skippedDuplicates}`);
  console.log(`portions enriched: ${portionsEnriched}`);
  console.log(`new fndds items added: ${newFnddsItemsAdded}`);
  console.log(`total database count: ${combinedSearchRows.length}`);
  console.log(`total chunks: ${totalChunks} (${updatedExistingChunks} existing enriched chunks re-saved, ${newChunkCount} new chunks created)`);
  console.log(`search index size: ${(compressedIndex.length / 1024).toFixed(1)} KB`);
  console.log("========================================================\n");
}

main();
