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
const CSV_DIR = path.join(ROOT, "public", "assets", "aistudio");
const DATA_DIR = path.join(ROOT, "scripts", "data");
const OUT_DIR = path.join(ROOT, "src", "assets", "data");
const CHECKPOINT_PATH = path.join(DATA_DIR, "usda-batches-checkpoint.json");

const BATCH_SIZE = 1000;

/**
 * RFC-4180 compliant streaming-safe CSV parser for quoted USDA CSVs.
 */
function parseCsv(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (inQuotes) {
      if (ch === '"') {
        if (raw[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        row.push(field);
        field = "";
      } else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && raw[i + 1] === "\n") {
          i++;
        }
        row.push(field);
        field = "";
        if (row.length > 1 || row[0] !== "") {
          rows.push(row);
        }
        row = [];
      } else {
        field += ch;
      }
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== "") {
      rows.push(row);
    }
  }

  if (rows.length === 0) return [];
  const headers = rows[0];
  const out = new Array(rows.length - 1);
  for (let r = 1; r < rows.length; r++) {
    const values = rows[r];
    const obj = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = values[c] ?? "";
    }
    out[r - 1] = obj;
  }
  return out;
}

function roundNum(val, decimals = 2) {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function main() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log("Phase 2: Loading USDA SR Legacy CSV tables...");

  const foodRows = parseCsv(path.join(CSV_DIR, "food_de8b0390.csv"));
  const srRows = parseCsv(path.join(CSV_DIR, "sr_legacy_food_ff0fe85a.csv"));
  const categoryRows = parseCsv(path.join(CSV_DIR, "food_category_a8e05c18.csv"));
  const measureUnitRows = parseCsv(path.join(CSV_DIR, "measure_unit_c1396ffe.csv"));
  const nutrientDefRows = parseCsv(path.join(CSV_DIR, "nutrient_466ab9d0.csv"));
  const foodPortionRows = parseCsv(path.join(CSV_DIR, "food_portion_6332e29d.csv"));
  const foodNutrientRows = parseCsv(path.join(CSV_DIR, "food_nutrient_6d07e6fc.csv"));

  console.log(
    `Loaded CSVs: foods=${foodRows.length}, sr=${srRows.length}, categories=${categoryRows.length}, ` +
      `units=${measureUnitRows.length}, nutrientDefs=${nutrientDefRows.length}, ` +
      `portions=${foodPortionRows.length}, foodNutrients=${foodNutrientRows.length}`,
  );

  // Build lookup maps
  const ndbByFdc = new Map();
  for (const r of srRows) {
    ndbByFdc.set(Number(r.fdc_id), r.NDB_number);
  }

  const nutrientRankById = new Map();
  for (const r of nutrientDefRows) {
    nutrientRankById.set(Number(r.id), Number(r.rank) || 99999);
  }

  const nutrientsByFdc = new Map();
  const seenNutrientIds = new Set();
  for (const r of foodNutrientRows) {
    const fdcId = Number(r.fdc_id);
    const nutrientId = Number(r.nutrient_id);
    const amount = Number(r.amount);
    if (!Number.isFinite(fdcId) || !Number.isFinite(nutrientId) || !Number.isFinite(amount)) {
      continue;
    }
    seenNutrientIds.add(nutrientId);
    let list = nutrientsByFdc.get(fdcId);
    if (!list) {
      list = [];
      nutrientsByFdc.set(fdcId, list);
    }
    list.push([nutrientId, amount]);
  }

  // Ensure every seen nutrient has metadata in USDA_NUTRIENTS
  const missingNutrientMeta = [...seenNutrientIds].filter((id) => !USDA_NUTRIENTS[id]);
  if (missingNutrientMeta.length > 0) {
    throw new Error(`Missing nutrient translations for IDs: ${missingNutrientMeta.join(", ")}`);
  }

  const portionsByFdc = new Map();
  for (const r of foodPortionRows) {
    const fdcId = Number(r.fdc_id);
    const gramWeight = Number(r.gram_weight);
    if (!Number.isFinite(fdcId) || !Number.isFinite(gramWeight) || gramWeight <= 0) {
      continue;
    }
    const seqNum = Number(r.seq_num) || 999;
    const amount = Number(r.amount) || 1;
    const measureUnitId = Number(r.measure_unit_id) || 9999;
    const portionDescription = (r.portion_description || "").trim();
    const modifier = (r.modifier || "").trim();
    let list = portionsByFdc.get(fdcId);
    if (!list) {
      list = [];
      portionsByFdc.set(fdcId, list);
    }
    list.push({ seqNum, amount, measureUnitId, portionDescription, modifier, gramWeight });
  }

  // Sort foods deterministically by fdc_id ascending so chunk ranges work cleanly
  const sortedFoods = [...foodRows].sort(
    (a, b) => Number(a.fdc_id) - Number(b.fdc_id),
  );
  const totalFoods = sortedFoods.length;
  const totalBatches = Math.ceil(totalFoods / BATCH_SIZE);

  // Resume from checkpoint if already partially processed, otherwise start fresh
  const resumeFlag = process.argv.includes("--resume");
  let checkpoint = {
    totalFoods,
    batchSize: BATCH_SIZE,
    completedBatches: 0,
    items: [],
  };

  if (resumeFlag && fs.existsSync(CHECKPOINT_PATH)) {
    const existing = JSON.parse(fs.readFileSync(CHECKPOINT_PATH, "utf8"));
    if (existing.totalFoods === totalFoods && Array.isArray(existing.items)) {
      checkpoint = existing;
      console.log(
        `Resuming from checkpoint: ${checkpoint.completedBatches}/${totalBatches} batches (${checkpoint.items.length} foods).`,
      );
    }
  }

  const startBatch = resumeFlag ? checkpoint.completedBatches : 0;
  if (!resumeFlag) {
    checkpoint.items = [];
    checkpoint.completedBatches = 0;
  }

  let emptyArCount = 0;
  let residualLatinSamples = [];

  for (let batchIdx = startBatch; batchIdx < totalBatches; batchIdx++) {
    const start = batchIdx * BATCH_SIZE;
    const end = Math.min(start + BATCH_SIZE, totalFoods);
    const batchSlice = sortedFoods.slice(start, end);

    const processedBatch = [];
    for (const row of batchSlice) {
      const fdcId = Number(row.fdc_id);
      const categoryId = Number(row.food_category_id) || 0;
      const nameEn = (row.description || "").trim();
      const nameAr = translateFoodNameToArabic(nameEn);
      if (!nameAr) emptyArCount++;
      if (/[A-Za-z]{2,}/.test(nameAr) && residualLatinSamples.length < 15) {
        residualLatinSamples.push({ fdcId, nameEn, nameAr });
      }

      const aliases = generateFoodAliases(nameEn, nameAr, categoryId);
      const ndbNumber = ndbByFdc.get(fdcId) || "";

      // Sort nutrients by USDA rank so UI shows coherent ordering
      const rawNutrients = nutrientsByFdc.get(fdcId) || [];
      rawNutrients.sort(
        (a, b) => (nutrientRankById.get(a[0]) ?? 99999) - (nutrientRankById.get(b[0]) ?? 99999),
      );

      // Extract core macros for search index summary (Calories 1008, Protein 1003, Carbohydrate 1005, Fat 1004)
      let energy = 0;
      let protein = 0;
      let carbohydrate = 0;
      let fat = 0;
      for (const [nid, amt] of rawNutrients) {
        if (nid === 1008) energy = roundNum(amt, 1);
        else if (nid === 1003) protein = roundNum(amt, 2);
        else if (nid === 1005) carbohydrate = roundNum(amt, 2);
        else if (nid === 1004) fat = roundNum(amt, 2);
      }

      // Portions sorted by seq_num
      const rawPortions = (portionsByFdc.get(fdcId) || []).sort((a, b) => a.seqNum - b.seqNum);
      const portions = rawPortions.map((p) => {
        const iconType = resolvePortionIconType(p.measureUnitId, p.modifier, p.portionDescription);
        const { enLabel, arLabel } = translatePortionLabel(
          p.amount,
          p.measureUnitId,
          p.portionDescription,
          p.modifier,
          roundNum(p.gramWeight, 1),
        );
        return [
          roundNum(p.amount, 3),
          p.measureUnitId,
          iconType,
          enLabel,
          arLabel,
          roundNum(p.gramWeight, 2),
        ];
      });

      processedBatch.push({
        fdcId,
        ndbNumber,
        categoryId,
        nameEn,
        nameAr,
        aliases,
        energy,
        protein,
        carbohydrate,
        fat,
        nutrients: rawNutrients,
        portions,
      });
    }

    checkpoint.items.push(...processedBatch);
    checkpoint.completedBatches = batchIdx + 1;
    checkpoint.updatedAt = new Date().toISOString();
    fs.writeFileSync(CHECKPOINT_PATH, JSON.stringify(checkpoint));
    console.log(
      `Batch ${batchIdx + 1}/${totalBatches} saved (${start + 1}..${end} -> total ${checkpoint.items.length}/${totalFoods})`,
    );
  }

  if (checkpoint.items.length !== totalFoods) {
    throw new Error(`Expected ${totalFoods} foods, got ${checkpoint.items.length}`);
  }

  console.log(`All ${checkpoint.items.length} foods processed. emptyAr=${emptyArCount}, residualLatin=${residualLatinSamples.length}`);
  if (residualLatinSamples.length > 0) {
    console.log("Residual Latin samples:", residualLatinSamples.slice(0, 5));
  }

  // Emit search index + 8 compressed chunk files + metadata.json
  const searchRows = new Array(checkpoint.items.length);
  const chunkRanges = [];
  let totalChunkBytes = 0;

  for (let c = 0; c < totalBatches; c++) {
    const start = c * BATCH_SIZE;
    const end = Math.min(start + BATCH_SIZE, checkpoint.items.length);
    const slice = checkpoint.items.slice(start, end);
    const minFdc = slice[0].fdcId;
    const maxFdc = slice[slice.length - 1].fdcId;
    chunkRanges.push([minFdc, maxFdc]);

    const chunkMap = {};
    for (let i = 0; i < slice.length; i++) {
      const item = slice[i];
      const idx = start + i;
      searchRows[idx] = [
        item.fdcId,
        item.categoryId,
        item.nameEn,
        item.nameAr,
        item.aliases,
        item.energy,
        item.protein,
        item.carbohydrate,
        item.fat,
      ];
      chunkMap[item.fdcId] = [
        item.ndbNumber,
        item.categoryId,
        item.nameEn,
        item.nameAr,
        item.aliases,
        item.nutrients,
        item.portions,
      ];
    }

    const chunkCompressed = zlib.deflateSync(JSON.stringify(chunkMap), { level: 9 });
    const chunkPath = path.join(OUT_DIR, `usda_chunk_${c}.bin`);
    fs.writeFileSync(chunkPath, chunkCompressed);
    totalChunkBytes += chunkCompressed.length;
  }

  const searchIndexCompressed = zlib.deflateSync(JSON.stringify(searchRows), { level: 9 });
  const searchIndexPath = path.join(OUT_DIR, "usda_search_index.bin");
  fs.writeFileSync(searchIndexPath, searchIndexCompressed);

  const metadata = {
    version: "sr_legacy_2018_04",
    totalFoods: checkpoint.items.length,
    totalNutrientsCatalog: Object.keys(USDA_NUTRIENTS).length,
    chunkCount: totalBatches,
    chunkRanges,
    categories: USDA_CATEGORIES,
    nutrients: USDA_NUTRIENTS,
    measureUnits: USDA_MEASURE_UNITS,
  };
  fs.writeFileSync(
    path.join(OUT_DIR, "usda_metadata.json"),
    JSON.stringify(metadata),
  );

  console.log(
    `Generated offline compressed database in src/assets/data/: ` +
      `searchIndex=${(searchIndexCompressed.length / 1024).toFixed(1)} KB, ` +
      `8 chunks=${(totalChunkBytes / 1024).toFixed(1)} KB, ` +
      `metadata=${(fs.statSync(path.join(OUT_DIR, "usda_metadata.json")).size / 1024).toFixed(1)} KB`,
  );
}

main();
