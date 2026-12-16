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
} from "./usda-arabic-lexicon.mjs";

const ROOT = process.cwd();
const FOUNDATION_JSON_PATH = path.join(ROOT, "Foundation_Foods.json");
const CSV_DIR = path.join(ROOT, "public", "assets", "aistudio");
const OUT_DIR = path.join(ROOT, "src", "assets", "data");

function roundNum(val, decimals = 2) {
  if (!Number.isFinite(val) || val <= 0) return 0;
  const factor = 10 ** decimals;
  const rounded = Math.round(val * factor) / factor;
  if (rounded > 0) return rounded;
  const sig = Number(val.toPrecision(2));
  return sig > 0 ? sig : val;
}

/**
 * Strict canonical normalization:
 * lowercases, trims, replaces punctuation with spaces, and collapses whitespace
 * while preserving % and preparation/state descriptors.
 */
function normalizeCanonicalName(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^\w\s%]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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
  if (!Number.isFinite(amount)) return 0;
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
    // simple extraction for id,...,rank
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

function mergeAndDeduplicatePortions(primaryPortions, fallbackPortions = []) {
  const merged = [];

  const isDuplicate = (candidate) => {
    const candLabel = normalizePortionLabelForDedup(candidate[3]);
    const candWeight = candidate[5];
    for (const existing of merged) {
      const existingLabel = normalizePortionLabelForDedup(existing[3]);
      if (candLabel && existingLabel && candLabel === existingLabel) {
        return true;
      }
      if (Math.abs(candWeight - existing[5]) <= 1) {
        return true;
      }
    }
    return false;
  };

  for (const p of primaryPortions) {
    if (!p || !(p[5] > 0)) continue;
    if (!isDuplicate(p)) merged.push(p);
  }
  for (const p of fallbackPortions) {
    if (!p || !(p[5] > 0)) continue;
    if (!isDuplicate(p)) merged.push(p);
  }

  return merged;
}

function buildCategoryLookup() {
  const map = new Map();
  for (const [idStr, cat] of Object.entries(USDA_CATEGORIES)) {
    map.set(cat.en.toLowerCase(), Number(idStr));
  }
  return map;
}

function parseFoundationFood(ff, categoryLookup, nutrientRanks) {
  const nameEn = String(ff.description || "").trim();
  const catDesc = String(ff.foodCategory?.description || "").trim();
  const categoryId = categoryLookup.get(catDesc.toLowerCase()) || 0;
  const ndbNumber = ff.ndbNumber ? String(ff.ndbNumber) : "";

  const rawById = new Map();
  for (const fn of ff.foodNutrients || []) {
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

  // Energy priority: 2047 (Atwater General) -> 2048 (Atwater Specific) -> 1008 (Energy kcal)
  let energyKcal = 0;
  if ((rawById.get(2047) ?? 0) > 0) energyKcal = rawById.get(2047);
  else if ((rawById.get(2048) ?? 0) > 0) energyKcal = rawById.get(2048);
  else if ((rawById.get(1008) ?? 0) > 0) energyKcal = rawById.get(1008);

  const protein = rawById.get(1003) ?? 0;
  const fat = rawById.get(1004) ?? rawById.get(1085) ?? 0;
  const carbohydrate = rawById.get(1005) ?? rawById.get(1050) ?? 0;
  const fiber = rawById.get(1079) ?? rawById.get(2033) ?? 0;
  const sugars = rawById.get(2000) ?? rawById.get(1063) ?? 0;
  const starch = rawById.get(1009) ?? 0;

  // Build canonical nutrient map (non-zero only, normalized to SR Legacy IDs where aliased)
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

  const sortedPortions = [...(ff.foodPortions || [])]
    .filter((p) => Number(p?.gramWeight) > 0)
    .sort((a, b) => (Number(a.sequenceNumber) || 999) - (Number(b.sequenceNumber) || 999));

  const portions = sortedPortions.map((p) => {
    const amount = Number(p.amount) || Number(p.value) || 1;
    const measureUnitId = Number(p.measureUnit?.id) || 9999;
    const modifier = String(p.modifier || "").trim();
    const portionDescription = String(p.portionDescription || "").trim();
    const gramWeight = Number(p.gramWeight);
    const iconType = resolvePortionIconType(measureUnitId, modifier, portionDescription);
    const { enLabel, arLabel } = translatePortionLabel(
      amount,
      measureUnitId,
      portionDescription,
      modifier,
      roundNum(gramWeight, 1),
    );
    return [
      roundNum(amount, 3),
      measureUnitId,
      iconType,
      enLabel,
      arLabel,
      roundNum(gramWeight, 2),
    ];
  });

  return {
    ffFdcId: Number(ff.fdcId),
    ndbNumber,
    categoryId,
    nameEn,
    energyKcal,
    protein,
    carbohydrate,
    fat,
    starch,
    sugars,
    canonicalMap,
    portions,
  };
}

function main() {
  if (!fs.existsSync(FOUNDATION_JSON_PATH)) {
    throw new Error(`Missing ${FOUNDATION_JSON_PATH}`);
  }

  const ffRaw = JSON.parse(fs.readFileSync(FOUNDATION_JSON_PATH, "utf8"));
  const foundationFoods = ffRaw.FoundationFoods || [];
  if (!Array.isArray(foundationFoods) || foundationFoods.length === 0) {
    throw new Error("Foundation_Foods.json has no FoundationFoods array.");
  }

  const metadataPath = path.join(OUT_DIR, "usda_metadata.json");
  const metadata = JSON.parse(fs.readFileSync(metadataPath, "utf8"));
  const searchIndexPath = path.join(OUT_DIR, "usda_search_index.bin");
  const searchRows = JSON.parse(
    zlib.inflateSync(fs.readFileSync(searchIndexPath)).toString("utf8"),
  );

  // Use existing chunkRanges (first 8 SR Legacy chunks) so untouched SR chunks stay intact
  const srChunkCount = Math.min(8, metadata.chunkCount || 8);
  const chunkRanges = metadata.chunkRanges.slice(0, srChunkCount);
  const chunkData = new Array(srChunkCount);
  const chunkDirty = new Array(srChunkCount).fill(false);

  const findSrChunkIdx = (fdcId) => {
    for (let i = 0; i < chunkRanges.length; i++) {
      const [minId, maxId] = chunkRanges[i];
      if (fdcId >= minId && fdcId <= maxId) return i;
    }
    return -1;
  };

  for (let i = 0; i < srChunkCount; i++) {
    const chunkPath = path.join(OUT_DIR, `usda_chunk_${i}.bin`);
    chunkData[i] = JSON.parse(
      zlib.inflateSync(fs.readFileSync(chunkPath)).toString("utf8"),
    );
  }

  // Build strict normalized description index over SR Legacy search rows (skip any previously added > 300000 items if re-run)
  const baseSrRows = [];
  const srIndexByNorm = new Map();
  for (let i = 0; i < searchRows.length; i++) {
    const row = searchRows[i];
    const fdcId = row[0];
    // Reset only previously appended Foundation-only items (> 300000) so script is idempotent
    if (findSrChunkIdx(fdcId) < 0) continue;
    const idx = baseSrRows.length;
    // Strip stale source tag before re-evaluating
    const cleanRow = row.slice(0, 9);
    baseSrRows.push(cleanRow);
    const normKey = normalizeCanonicalName(cleanRow[2]);
    if (!srIndexByNorm.has(normKey)) {
      srIndexByNorm.set(normKey, idx);
    }
  }

  const categoryLookup = buildCategoryLookup();
  const nutrientRanks = loadNutrientRanks();

  let exactMatchesReplaced = 0;
  let newItemsAdded = 0;
  const newChunkMap = {};
  const newSearchRows = [];

  for (const ff of foundationFoods) {
    const parsed = parseFoundationFood(ff, categoryLookup, nutrientRanks);
    const normKey = normalizeCanonicalName(parsed.nameEn);
    const matchedIdx = srIndexByNorm.get(normKey);

    if (matchedIdx !== undefined) {
      // EXACT MATCH REPLACEMENT (in-place on SR Legacy record)
      const srRow = baseSrRows[matchedIdx];
      const srFdcId = srRow[0];
      const chunkIdx = findSrChunkIdx(srFdcId);
      const srRecord = chunkData[chunkIdx]?.[String(srFdcId)];

      if (!srRecord) {
        throw new Error(`Missing SR chunk record for fdcId=${srFdcId}`);
      }

      const [
        srNdb,
        srCategoryId,
        srNameEn,
        srNameAr,
        srAliases,
        srNutrients,
        srPortions,
      ] = srRecord;

      // Merge nutrients: Foundation primary + SR Legacy fallback for any missing/0 nutrient
      const mergedNutrientMap = new Map();
      for (const [nid, amt] of parsed.canonicalMap.entries()) {
        if (amt > 0) mergedNutrientMap.set(nid, amt);
      }
      for (const [nid, amt] of srNutrients || []) {
        if (amt > 0 && !mergedNutrientMap.has(nid)) {
          mergedNutrientMap.set(nid, amt);
        }
      }

      const mergedNutrients = [...mergedNutrientMap.entries()]
        .map(([nid, amt]) => [nid, roundNum(amt, 4)])
        .sort(
          (a, b) =>
            (nutrientRanks.get(a[0]) ?? 99999) -
            (nutrientRanks.get(b[0]) ?? 99999),
        );

      const finalEnergy = roundNum(mergedNutrientMap.get(1008) ?? srRow[5] ?? 0, 1);
      const finalProtein = roundNum(mergedNutrientMap.get(1003) ?? srRow[6] ?? 0, 2);
      const finalCarb = roundNum(mergedNutrientMap.get(1005) ?? srRow[7] ?? 0, 2);
      const finalFat = roundNum(mergedNutrientMap.get(1004) ?? srRow[8] ?? 0, 2);

      // Preserve existing Arabic localization & aliases, enrich with any new alias
      const extraAliases = generateFoodAliases(srNameEn, srNameAr, srCategoryId || parsed.categoryId);
      const mergedAliases = [...new Set([...(srAliases || []), ...extraAliases])];

      // Smart portion deduplication: Foundation portions first, then non-duplicate SR portions
      const mergedPortions = mergeAndDeduplicatePortions(
        parsed.portions,
        srPortions || [],
      );

      // Update search row in-place with source = "foundation"
      baseSrRows[matchedIdx] = [
        srFdcId,
        srCategoryId || parsed.categoryId,
        srNameEn,
        srNameAr,
        mergedAliases,
        finalEnergy,
        finalProtein,
        finalCarb,
        finalFat,
        "foundation",
      ];

      // Update chunk record in-place with source = "foundation"
      chunkData[chunkIdx][String(srFdcId)] = [
        parsed.ndbNumber || srNdb,
        srCategoryId || parsed.categoryId,
        srNameEn,
        srNameAr,
        mergedAliases,
        mergedNutrients,
        mergedPortions,
        "foundation",
      ];
      chunkDirty[chunkIdx] = true;
      exactMatchesReplaced++;
    } else {
      // NEW FOUNDATION ITEM
      const nameAr = translateFoodNameToArabic(parsed.nameEn);
      const aliases = generateFoodAliases(parsed.nameEn, nameAr, parsed.categoryId);

      // If kcal was completely absent in Foundation JSON for a calorie-bearing new food,
      // compute an Atwater fallback so calories never falsely default to 0.
      let finalEnergy = parsed.energyKcal;
      if (finalEnergy <= 0) {
        const effectiveCarb =
          parsed.carbohydrate > 0
            ? parsed.carbohydrate
            : parsed.starch + parsed.sugars;
        const estimated =
          parsed.protein * 4 + effectiveCarb * 4 + parsed.fat * 9;
        if (estimated > 0) {
          finalEnergy = roundNum(estimated, 1);
          parsed.canonicalMap.set(1008, finalEnergy);
        }
      }

      const nutrients = [...parsed.canonicalMap.entries()]
        .map(([nid, amt]) => [nid, roundNum(amt, 4)])
        .sort(
          (a, b) =>
            (nutrientRanks.get(a[0]) ?? 99999) -
            (nutrientRanks.get(b[0]) ?? 99999),
        );

      const portions = mergeAndDeduplicatePortions(parsed.portions, []);

      newSearchRows.push([
        parsed.ffFdcId,
        parsed.categoryId,
        parsed.nameEn,
        nameAr,
        aliases,
        roundNum(finalEnergy, 1),
        roundNum(parsed.protein, 2),
        roundNum(parsed.carbohydrate, 2),
        roundNum(parsed.fat, 2),
        "foundation",
      ]);

      newChunkMap[String(parsed.ffFdcId)] = [
        parsed.ndbNumber,
        parsed.categoryId,
        parsed.nameEn,
        nameAr,
        aliases,
        nutrients,
        portions,
        "foundation",
      ];
      newItemsAdded++;
    }
  }

  // Sort new items deterministically by fdcId ascending
  newSearchRows.sort((a, b) => a[0] - b[0]);
  const combinedSearchRows = [...baseSrRows, ...newSearchRows];

  // Write ONLY modified SR chunks
  let updatedChunksCount = 0;
  for (let i = 0; i < srChunkCount; i++) {
    if (!chunkDirty[i]) continue;
    const chunkPath = path.join(OUT_DIR, `usda_chunk_${i}.bin`);
    const compressed = zlib.deflateSync(JSON.stringify(chunkData[i]), { level: 9 });
    fs.writeFileSync(chunkPath, compressed);
    updatedChunksCount++;
  }

  // Write dedicated Foundation new-items chunk (usda_chunk_8.bin)
  const finalChunkRanges = [...chunkRanges];
  if (newSearchRows.length > 0) {
    const minNewFdc = newSearchRows[0][0];
    const maxNewFdc = newSearchRows[newSearchRows.length - 1][0];
    finalChunkRanges.push([minNewFdc, maxNewFdc]);
    const newChunkPath = path.join(OUT_DIR, `usda_chunk_${srChunkCount}.bin`);
    const compressedNew = zlib.deflateSync(JSON.stringify(newChunkMap), { level: 9 });
    fs.writeFileSync(newChunkPath, compressedNew);
  }

  // Write updated search index
  const compressedIndex = zlib.deflateSync(JSON.stringify(combinedSearchRows), {
    level: 9,
  });
  fs.writeFileSync(searchIndexPath, compressedIndex);

  // Update metadata
  const updatedMetadata = {
    version: "sr_legacy_2018_04+foundation_2025",
    totalFoods: combinedSearchRows.length,
    foundationFoodsCount: exactMatchesReplaced + newItemsAdded,
    srLegacyOnlyCount: combinedSearchRows.length - (exactMatchesReplaced + newItemsAdded),
    totalNutrientsCatalog: Object.keys(USDA_NUTRIENTS).length,
    chunkCount: finalChunkRanges.length,
    chunkRanges: finalChunkRanges,
    categories: USDA_CATEGORIES,
    nutrients: USDA_NUTRIENTS,
    measureUnits: USDA_MEASURE_UNITS,
  };
  fs.writeFileSync(metadataPath, JSON.stringify(updatedMetadata));

  console.log("=== USDA Foundation Foods Ingestion Summary ===");
  console.log(`Exact matches replaced: ${exactMatchesReplaced}`);
  console.log(`New Foundation items added: ${newItemsAdded}`);
  console.log(`Total database count: ${combinedSearchRows.length}`);
  console.log(
    `SR chunks updated: ${updatedChunksCount}/${srChunkCount} (untouched chunks left intact), new chunk: usda_chunk_${srChunkCount}.bin`,
  );
  console.log(
    `Search index size: ${(compressedIndex.length / 1024).toFixed(1)} KB, total chunks: ${finalChunkRanges.length}`,
  );
}

main();
