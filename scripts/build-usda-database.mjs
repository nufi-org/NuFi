import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  USDA_CATEGORIES,
  USDA_MEASURE_UNITS,
  USDA_NUTRIENTS,
  translateFoodNameToArabic,
  generateFoodAliases,
  resolvePortionIconType,
  translatePortionLabel,
} from "./usda-arabic-lexicon.mjs";
import {
  compressJson,
  createDiagnostic,
  createCatalogMetadata,
  hasText,
  IngestDataError,
  isFiniteNumeric,
  loadNutrientRanks,
  parseCsvFile,
  roundNum,
  writeQuarantineReport,
} from "./shared/ingestPipelineCore.mjs";

const BATCH_SIZE = 1000;
const CSV_TABLES = [
  ["foodRows", "food_de8b0390.csv"],
  ["srRows", "sr_legacy_food_ff0fe85a.csv"],
  ["categoryRows", "food_category_a8e05c18.csv"],
  ["measureUnitRows", "measure_unit_c1396ffe.csv"],
  ["nutrientDefRows", "nutrient_466ab9d0.csv"],
  ["foodPortionRows", "food_portion_6332e29d.csv"],
  ["foodNutrientRows", "food_nutrient_6d07e6fc.csv"],
];

function loadSourceTables(csvDir) {
  const tables = {};
  const diagnostics = [];
  for (const [key, fileName] of CSV_TABLES) {
    const parsed = parseCsvFile(path.join(csvDir, fileName));
    tables[key] = parsed.rows;
    diagnostics.push(...parsed.errors);
  }
  if (diagnostics.length > 0) {
    throw new IngestDataError(
      `USDA CSV loading quarantined ${diagnostics.length} malformed row(s).`,
      diagnostics,
    );
  }
  const invalidFoods = tables.foodRows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => !isFiniteNumeric(row.fdc_id) || !hasText(row.description))
    .map(({ row, index }) => createDiagnostic(
      "USDA_FOOD_ROW_INVALID", index + 2,
      "Food row requires a numeric fdc_id and non-empty description.",
      { file: "food_de8b0390.csv", fdcId: row.fdc_id },
    ));
  if (invalidFoods.length > 0) {
    throw new IngestDataError(
      `USDA food table quarantined ${invalidFoods.length} invalid row(s).`,
      invalidFoods,
    );
  }
  return tables;
}

function isNumericTuple(values) {
  return values.every(isFiniteNumeric);
}

function appendNutrientRow(state, row, index) {
  const { fdc_id: fdcIdValue, nutrient_id: nutrientIdValue, amount: amountValue } = row;
  if (!isNumericTuple([fdcIdValue, nutrientIdValue, amountValue])) {
    state.rowDiagnostics.push(createDiagnostic(
      "USDA_NUTRIENT_ROW_INVALID", index + 2,
      "Nutrient row requires numeric fdc_id, nutrient_id, and amount.",
      { file: "food_nutrient_6d07e6fc.csv" },
    ));
    return;
  }
  const fdcId = Number(fdcIdValue);
  const nutrientId = Number(nutrientIdValue);
  const amount = Number(amountValue);
  state.seenNutrientIds.add(nutrientId);
  const nutrients = state.nutrientsByFdc.get(fdcId) ?? [];
  nutrients.push([nutrientId, amount]);
  state.nutrientsByFdc.set(fdcId, nutrients);
}

function buildPortionEntry(row, gramWeight) {
  return {
    seqNum: Number(row.seq_num) || 999,
    amount: Number(row.amount) || 1,
    measureUnitId: Number(row.measure_unit_id) || 9999,
    portionDescription: (row.portion_description || "").trim(),
    modifier: (row.modifier || "").trim(),
    gramWeight,
  };
}

function appendPortionRow(state, row, index) {
  if (!isNumericTuple([row.fdc_id, row.gram_weight])) {
    state.rowDiagnostics.push(createDiagnostic(
      "USDA_PORTION_ROW_INVALID", index + 2,
      "Portion row requires numeric fdc_id and gram_weight.",
      { file: "food_portion_6332e29d.csv" },
    ));
    return;
  }
  const fdcId = Number(row.fdc_id);
  const gramWeight = Number(row.gram_weight);
  if (gramWeight <= 0) return;
  const portions = state.portionsByFdc.get(fdcId) ?? [];
  portions.push(buildPortionEntry(row, gramWeight));
  state.portionsByFdc.set(fdcId, portions);
}

function assertNutrientMetadataComplete(seenNutrientIds) {
  const missingNutrientMeta = [...seenNutrientIds].filter((id) => !USDA_NUTRIENTS[id]);
  if (missingNutrientMeta.length === 0) return;
  throw new IngestDataError(
    `Missing nutrient translations for IDs: ${missingNutrientMeta.join(", ")}`,
    missingNutrientMeta.map((id) => createDiagnostic(
      "USDA_NUTRIENT_METADATA_MISSING", id,
      "Nutrient ID is absent from the USDA translation catalog.",
      { nutrientId: id },
    )),
  );
}

function buildSourceIndexes(tables) {
  const ndbByFdc = new Map(
    tables.srRows.map((row) => [Number(row.fdc_id), row.NDB_number]),
  );
  const nutrientRankById = loadNutrientRanks(tables.nutrientDefRows);
  const state = {
    nutrientsByFdc: new Map(),
    portionsByFdc: new Map(),
    seenNutrientIds: new Set(),
    rowDiagnostics: [],
  };
  tables.foodNutrientRows.forEach((row, index) => appendNutrientRow(state, row, index));
  tables.foodPortionRows.forEach((row, index) => appendPortionRow(state, row, index));
  if (state.rowDiagnostics.length > 0) {
    throw new IngestDataError(
      `USDA nutrient/portion tables quarantined ${state.rowDiagnostics.length} invalid row(s).`,
      state.rowDiagnostics,
    );
  }
  assertNutrientMetadataComplete(state.seenNutrientIds);
  return {
    ndbByFdc,
    nutrientRankById,
    nutrientsByFdc: state.nutrientsByFdc,
    portionsByFdc: state.portionsByFdc,
  };
}

function loadCheckpoint(dataDir, totalFoods, resume) {
  const checkpointPath = path.join(dataDir, "usda-batches-checkpoint.json");
  let checkpoint = { totalFoods, batchSize: BATCH_SIZE, completedBatches: 0, items: [] };
  if (resume && fs.existsSync(checkpointPath)) {
    const existing = JSON.parse(fs.readFileSync(checkpointPath, "utf8"));
    if (canResumeCheckpoint(existing, totalFoods)) {
      checkpoint = existing;
    }
  }
  if (!resume) {
    checkpoint.items = [];
    checkpoint.completedBatches = 0;
  }
  return { checkpoint, checkpointPath };
}

export function canResumeCheckpoint(checkpoint, totalFoods) {
  return checkpoint?.totalFoods === totalFoods && Array.isArray(checkpoint.items);
}

const MACRO_NUTRIENT_SETTINGS = {
  1008: ["energy", 1],
  1003: ["protein", 2],
  1005: ["carbohydrate", 2],
  1004: ["fat", 2],
};

function collectMacroValues(nutrients) {
  const macros = { energy: 0, protein: 0, carbohydrate: 0, fat: 0 };
  for (const [nutrientId, amount] of nutrients) {
    const setting = MACRO_NUTRIENT_SETTINGS[nutrientId];
    if (!setting) continue;
    const [field, precision] = setting;
    macros[field] = roundNum(amount, precision);
  }
  return macros;
}

function buildPortionOutputRow(portion) {
  const labels = translatePortionLabel({
    amount: portion.amount,
    measureUnitId: portion.measureUnitId,
    portionDescription: portion.portionDescription,
    modifier: portion.modifier,
    gramWeight: roundNum(portion.gramWeight, 1),
  });
  return [
    roundNum(portion.amount, 3),
    portion.measureUnitId,
    resolvePortionIconType(
      portion.measureUnitId,
      portion.modifier,
      portion.portionDescription,
    ),
    labels.enLabel,
    labels.arLabel,
    roundNum(portion.gramWeight, 2),
  ];
}

function buildPortionOutputRows(portionsByFdc, fdcId) {
  return (portionsByFdc.get(fdcId) || [])
    .sort((a, b) => a.seqNum - b.seqNum)
    .map(buildPortionOutputRow);
}

function normalizeFoodRecord(row, indexes) {
  const fdcId = Number(row.fdc_id);
  const categoryId = Number(row.food_category_id) || 0;
  const nameEn = (row.description || "").trim();
  const nameAr = translateFoodNameToArabic(nameEn);
  const aliases = generateFoodAliases(nameEn, nameAr, categoryId);
  const nutrients = [...(indexes.nutrientsByFdc.get(fdcId) || [])];
  nutrients.sort(
    (a, b) =>
      (indexes.nutrientRankById.get(a[0]) ?? 99999) -
      (indexes.nutrientRankById.get(b[0]) ?? 99999),
  );
  const portions = buildPortionOutputRows(indexes.portionsByFdc, fdcId);
  return {
    fdcId,
    ndbNumber: indexes.ndbByFdc.get(fdcId) || "",
    categoryId,
    nameEn,
    nameAr,
    aliases,
    ...collectMacroValues(nutrients),
    nutrients,
    portions,
  };
}

export function planFoodBatch(rows, indexes, startIndex = 0) {
  const records = rows.map((row) => normalizeFoodRecord(row, indexes));
  const diagnostics = [];
  const counters = { emptyArabic: 0, residualLatin: [] };
  records.forEach((item, index) => {
    if (!isFiniteNumeric(item.fdcId) || !hasText(item.nameEn)) {
      diagnostics.push(createDiagnostic(
        "USDA_NORMALIZED_FOOD_INVALID", startIndex + index + 2,
        "Normalized food requires a numeric fdcId and non-empty name.",
        { fdcId: item.fdcId },
      ));
    }
    if (!item.nameAr) counters.emptyArabic++;
    if (/[A-Za-z]{2,}/.test(item.nameAr) && counters.residualLatin.length < 15) {
      counters.residualLatin.push({
        fdcId: item.fdcId,
        nameEn: item.nameEn,
        nameAr: item.nameAr,
      });
    }
  });
  return {
    records,
    diagnostics,
    counters,
  };
}

function processFoodBatches({ foodRows, indexes, checkpoint, checkpointPath, resume }) {
  const sortedFoods = [...foodRows].sort(
    (a, b) => Number(a.fdc_id) - Number(b.fdc_id),
  );
  const totalBatches = Math.ceil(sortedFoods.length / BATCH_SIZE);
  const startBatch = resume ? checkpoint.completedBatches : 0;
  const counters = { emptyArabic: 0, residualLatin: [] };

  for (let batchIndex = startBatch; batchIndex < totalBatches; batchIndex++) {
    const start = batchIndex * BATCH_SIZE;
    const end = Math.min(start + BATCH_SIZE, sortedFoods.length);
    const planned = planFoodBatch(sortedFoods.slice(start, end), indexes, start);
    if (planned.diagnostics.length > 0) {
      throw new IngestDataError(
        `USDA normalization quarantined ${planned.diagnostics.length} invalid food row(s).`,
        planned.diagnostics,
      );
    }
    counters.emptyArabic += planned.counters.emptyArabic;
    counters.residualLatin.push(
      ...planned.counters.residualLatin.slice(0, 15 - counters.residualLatin.length),
    );
    checkpoint.items.push(...planned.records);
    checkpoint.completedBatches = batchIndex + 1;
    checkpoint.updatedAt = new Date().toISOString();
    fs.writeFileSync(checkpointPath, JSON.stringify(checkpoint));
    console.log(
      `Batch ${batchIndex + 1}/${totalBatches} saved (${start + 1}..${end} -> total ${checkpoint.items.length}/${sortedFoods.length})`,
    );
  }
  if (checkpoint.items.length !== sortedFoods.length) {
    throw new Error(`Expected ${sortedFoods.length} foods, got ${checkpoint.items.length}`);
  }
  return { totalBatches, counters };
}

function isValidDatabaseOutput({ searchRows, metadata, chunkRanges, totalBatches }) {
  const rowsValid = searchRows.every((row) => Array.isArray(row) && row.length === 9);
  return (
    searchRows.length === metadata.totalFoods &&
    rowsValid &&
    chunkRanges.length === totalBatches
  );
}

function buildDatabaseOutputs(checkpoint, totalBatches, outDir) {
  const searchRows = new Array(checkpoint.items.length);
  const chunkRanges = [];
  const compressedChunks = [];
  let totalChunkBytes = 0;
  for (let chunkIndex = 0; chunkIndex < totalBatches; chunkIndex++) {
    const start = chunkIndex * BATCH_SIZE;
    const slice = checkpoint.items.slice(start, Math.min(start + BATCH_SIZE, checkpoint.items.length));
    const minFdc = slice[0].fdcId;
    const maxFdc = slice[slice.length - 1].fdcId;
    chunkRanges.push([minFdc, maxFdc]);
    const chunkMap = {};
    for (let index = 0; index < slice.length; index++) {
      const item = slice[index];
      const rowIndex = start + index;
      searchRows[rowIndex] = [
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
    const compressed = compressJson(chunkMap);
    compressedChunks.push(compressed);
    totalChunkBytes += compressed.length;
  }
  const compressedIndex = compressJson(searchRows);
  const metadata = createCatalogMetadata({
    version: "sr_legacy_2018_04",
    totalFoods: checkpoint.items.length,
    chunkRanges,
    catalog: { categories: USDA_CATEGORIES, nutrients: USDA_NUTRIENTS, measureUnits: USDA_MEASURE_UNITS },
  });
  if (!isValidDatabaseOutput({ searchRows, metadata, chunkRanges, totalBatches })) {
    throw new Error("USDA database output validation failed.");
  }
  return { searchRows, chunkRanges, compressedChunks, compressedIndex, metadata, totalChunkBytes, outDir };
}

function emitDatabaseOutputs(outputs) {
  fs.mkdirSync(outputs.outDir, { recursive: true });
  for (let index = 0; index < outputs.compressedChunks.length; index++) {
    fs.writeFileSync(
      path.join(outputs.outDir, `usda_chunk_${index}.bin`),
      outputs.compressedChunks[index],
    );
  }
  fs.writeFileSync(
    path.join(outputs.outDir, "usda_search_index.bin"),
    outputs.compressedIndex,
  );
  const metadataPath = path.join(outputs.outDir, "usda_metadata.json");
  fs.writeFileSync(metadataPath, JSON.stringify(outputs.metadata));
  return fs.statSync(metadataPath).size;
}

function runBuildPipeline(rootDir, resume) {
  const csvDir = path.join(rootDir, "public", "assets", "aistudio");
  const dataDir = path.join(rootDir, "scripts", "data");
  const outDir = path.join(rootDir, "src", "assets", "data");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(outDir, { recursive: true });

  console.log("Phase 2: Loading USDA SR Legacy CSV tables...");
  const tables = loadSourceTables(csvDir);
  console.log(
    `Loaded CSVs: foods=${tables.foodRows.length}, sr=${tables.srRows.length}, categories=${tables.categoryRows.length}, ` +
      `units=${tables.measureUnitRows.length}, nutrientDefs=${tables.nutrientDefRows.length}, ` +
      `portions=${tables.foodPortionRows.length}, foodNutrients=${tables.foodNutrientRows.length}`,
  );
  const indexes = buildSourceIndexes(tables);
  const { checkpoint, checkpointPath } = loadCheckpoint(
    dataDir,
    tables.foodRows.length,
    resume,
  );
  if (resume && checkpoint.completedBatches > 0) {
    console.log(
      `Resuming from checkpoint: ${checkpoint.completedBatches}/${Math.ceil(tables.foodRows.length / BATCH_SIZE)} batches (${checkpoint.items.length} foods).`,
    );
  }
  const { totalBatches, counters } = processFoodBatches({
    foodRows: tables.foodRows,
    indexes,
    checkpoint,
    checkpointPath,
    resume,
  });
  console.log(
    `All ${checkpoint.items.length} foods processed. emptyAr=${counters.emptyArabic}, residualLatin=${counters.residualLatin.length}`,
  );
  if (counters.residualLatin.length > 0) {
    console.log("Residual Latin samples:", counters.residualLatin.slice(0, 5));
  }
  const outputs = buildDatabaseOutputs(checkpoint, totalBatches, outDir);
  const metadataSize = emitDatabaseOutputs(outputs);
  console.log(
    `Generated offline compressed database in src/assets/data/: ` +
      `searchIndex=${(outputs.compressedIndex.length / 1024).toFixed(1)} KB, ` +
      `${outputs.compressedChunks.length} chunks=${(outputs.totalChunkBytes / 1024).toFixed(1)} KB, ` +
      `metadata=${(metadataSize / 1024).toFixed(1)} KB`,
  );
  return { foods: checkpoint.items.length, chunks: totalBatches, searchIndexBytes: outputs.compressedIndex.length };
}

export function main(options = {}) {
  return runBuildPipeline(
    options.rootDir ?? process.cwd(),
    options.resume ?? process.argv.includes("--resume"),
  );
}

function isDirectCliExecution() {
  if (!process.argv[1]) return false;
  return import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
}

if (isDirectCliExecution()) {
  const args = new Set(process.argv.slice(2));
  if (args.has("--help") || args.has("-h")) {
    console.log("Usage: node scripts/build-usda-database.mjs [--resume] [--help]");
  } else {
    try {
      main({ resume: args.has("--resume") });
    } catch (error) {
      if (error instanceof IngestDataError) {
        const reportPath = path.join(process.cwd(), "scripts", "data", "usda-build-quarantine.json");
        writeQuarantineReport(reportPath, error.diagnostics);
        console.error(`${error.message} Details: ${reportPath}`);
      } else {
        console.error(error instanceof Error ? error.message : error);
      }
      process.exitCode = 1;
    }
  }
}
