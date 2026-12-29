import fs from "node:fs";
import { Buffer } from "node:buffer";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  USDA_NUTRIENTS,
  translateFoodNameToArabic,
  generateFoodAliases,
} from "./usda-arabic-lexicon.mjs";
import {
  loadFnddsFiles,
  loadNutrientRanks,
  parseFnddsFood,
  resolveFnddsCategoryId,
  translateFnddsPortion,
} from "./fnddsIngest/fnddsParsers.mjs";
import {
  convertAmountToTargetUnit,
  normalizeCanonicalName,
  normalizePortionLabelForDedup,
  normalizeUnit,
  roundNum,
  singularize,
} from "./fnddsIngest/fnddsUnits.mjs";
import {
  areDuplicatePortions,
  collectRecordResults,
  compressJson,
  createDiagnostic,
  createCatalogMetadata,
  isFiniteNumeric,
  IngestDataError,
  hasText,
  writeQuarantineReport,
  readCompressedJson,
} from "./shared/ingestPipelineCore.mjs";

export {
  convertAmountToTargetUnit,
  loadFnddsFiles,
  loadNutrientRanks,
  normalizeCanonicalName,
  normalizePortionLabelForDedup,
  normalizeUnit,
  parseFnddsFood,
  resolveFnddsCategoryId,
  roundNum,
  singularize,
  translateFnddsPortion,
};

const TARGET_CHUNK_SIZE = 1056;
const UPDATED_DB_VERSION = "sr_legacy_2018_04+foundation_2025+fndds_2023";

function resolveIngestDirs(rootDir) {
  const fnndsDir = [
    path.join(rootDir, "fnns"),
    path.join(rootDir, "fnnds"),
  ].find((d) => fs.existsSync(d));

  if (!fnndsDir) {
    throw new Error("Neither ./fnns nor ./fnnds directory exists.");
  }

  return {
    fnndsDir,
    csvDir: path.join(rootDir, "public", "assets", "aistudio"),
    outDir: path.join(rootDir, "src", "assets", "data"),
  };
}

function loadExistingUsdaAssets(outDir) {
  const metadataPath = path.join(outDir, "usda_metadata.json");
  const metadata = JSON.parse(fs.readFileSync(metadataPath, "utf8"));
  const searchIndexPath = path.join(outDir, "usda_search_index.bin");
  const existingSearchRows = readCompressedJson(searchIndexPath);

  const existingChunkCount = metadata.chunkCount || 9;
  const chunkRanges = [...metadata.chunkRanges];
  const existingChunks = [];
  for (let i = 0; i < existingChunkCount; i++) {
    const chunkPath = path.join(outDir, `usda_chunk_${i}.bin`);
    existingChunks.push(readCompressedJson(chunkPath));
  }

  return {
    metadataPath,
    metadata,
    searchIndexPath,
    existingSearchRows,
    existingChunkCount,
    chunkRanges,
    existingChunks,
  };
}

function buildExistingFoodIndex(existingSearchRows) {
  const existingByNorm = new Map();
  for (let i = 0; i < existingSearchRows.length; i++) {
    const row = existingSearchRows[i];
    const norm = normalizeCanonicalName(row[2]);
    if (!existingByNorm.has(norm)) {
      existingByNorm.set(norm, {
        fdcId: row[0],
        rowIdx: i,
        source: row[9] || "sr_legacy",
      });
    }
  }
  return existingByNorm;
}

function findExistingChunkIdx(fdcId, chunkRanges, chunk8Ids) {
  if (chunk8Ids.has(fdcId)) return 8;
  for (let i = 0; i < Math.min(8, chunkRanges.length); i++) {
    const [minId, maxId] = chunkRanges[i];
    if (fdcId >= minId && fdcId <= maxId) return i;
  }
  return -1;
}

function isDuplicatePortionEntry(fnddsPortion, existingPortions) {
  return existingPortions.some((existing) =>
    areDuplicatePortions(fnddsPortion, existing),
  );
}

function enrichDuplicatePortions({
  parsed,
  match,
  assets,
  chunk8Ids,
  chunkDirty,
}) {
  const primaryChunkIdx = findExistingChunkIdx(
    match.fdcId,
    assets.chunkRanges,
    chunk8Ids,
  );
  if (primaryChunkIdx < 0) return 0;

  const record = assets.existingChunks[primaryChunkIdx]?.[String(match.fdcId)];
  if (!record) return 0;

  const existingPortions = record[6] || [];
  let portionsEnriched = 0;
  for (const fnddsPortion of parsed.portions) {
    if (!isDuplicatePortionEntry(fnddsPortion, existingPortions)) {
      existingPortions.push(fnddsPortion);
      portionsEnriched++;
    }
  }
  if (portionsEnriched > 0) {
    record[6] = existingPortions;
    chunkDirty[primaryChunkIdx] = true;
  }
  return portionsEnriched;
}

function createNewFnddsItem(parsed) {
  const nameAr = translateFoodNameToArabic(parsed.nameEn);
  const aliases = generateFoodAliases(parsed.nameEn, nameAr, parsed.categoryId);
  return {
    searchRow: [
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
    ],
    record: {
      fdcId: parsed.fdcId,
      ndbNumber: parsed.foodCode,
      categoryId: parsed.categoryId,
      nameEn: parsed.nameEn,
      nameAr,
      aliases,
      nutrients: parsed.nutrients,
      portions: parsed.portions,
      source: "fndds",
    },
  };
}

export function partitionNewChunks(newFnddsRecords, existingChunkCount) {
  if (newFnddsRecords.length === 0) {
    return { newChunkCount: 0, newChunkRanges: [], chunkPayloads: [] };
  }
  const newChunkCount = Math.max(
    1,
    Math.round(newFnddsRecords.length / TARGET_CHUNK_SIZE),
  );
  const newChunkRanges = [];
  const chunkPayloads = [];

  let startItemIdx = 0;
  for (let c = 0; c < newChunkCount; c++) {
    const chunkIdx = existingChunkCount + c;
    const remainingItems = newFnddsRecords.length - startItemIdx;
    const remainingChunks = newChunkCount - c;
    const endItemIdx = startItemIdx + Math.ceil(remainingItems / remainingChunks);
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

    chunkPayloads.push({ chunkIdx, minFdc, maxFdc, count: slice.length, chunkMap });
    startItemIdx = endItemIdx;
  }

  return { newChunkCount, newChunkRanges, chunkPayloads };
}

function validateIngestOutputs({ updatedMetadata, combinedSearchRows, chunkPayloads }) {
  validateMetadataAndSearchRows(updatedMetadata, combinedSearchRows);
  validateChunkPayloads(chunkPayloads);
  validateUtf8Json(combinedSearchRows, "search index");
  validateUtf8Json(updatedMetadata, "metadata");
}

function assertMetadataConsistency(updatedMetadata, combinedSearchRows) {
  if (!Array.isArray(updatedMetadata.chunkRanges)) {
    throwValidationError("chunkRanges must be an array.");
  }
  if (updatedMetadata.totalFoods !== combinedSearchRows.length) {
    throwValidationError("metadata.totalFoods mismatch.");
  }
  if (updatedMetadata.chunkCount !== updatedMetadata.chunkRanges.length) {
    throwValidationError("chunkCount does not match chunkRanges length.");
  }
}

function assertSearchRowValid(row, index) {
  if (!Array.isArray(row)) {
    throwValidationError(`invalid search row ${index}.`);
  }
  if (row.length < 9) {
    throwValidationError(`invalid search row ${index}.`);
  }
  if (row.length > 10) {
    throwValidationError(`invalid search row ${index}.`);
  }
  if (!isFiniteNumeric(row[0])) {
    throwValidationError(`invalid search row ${index}.`);
  }
}

function validateMetadataAndSearchRows(updatedMetadata, combinedSearchRows) {
  if (!Array.isArray(combinedSearchRows)) {
    throwValidationError("combined search rows cannot be empty.");
  }
  if (combinedSearchRows.length === 0) {
    throwValidationError("combined search rows cannot be empty.");
  }
  assertMetadataConsistency(updatedMetadata, combinedSearchRows);
  for (const [index, row] of combinedSearchRows.entries()) {
    assertSearchRowValid(row, index);
  }
}

function throwValidationError(reason) {
  throw new IngestDataError(`Validation failed: ${reason}`, [
    createDiagnostic("FNDDS_OUTPUT_INVALID", null, reason, { stage: "validate/emit" }),
  ]);
}

function isIdInChunkRange(id, minFdc, maxFdc) {
  if (!isFiniteNumeric(id)) return false;
  if (id < minFdc) return false;
  return id <= maxFdc;
}

function isValidChunkRange(payload, ids) {
  if (payload.minFdc > payload.maxFdc) return false;
  if (payload.count <= 0) return false;
  if (ids.length !== payload.count) return false;
  return ids.every((id) => isIdInChunkRange(id, payload.minFdc, payload.maxFdc));
}

function validateChunkPayloads(chunkPayloads) {
  for (const payload of chunkPayloads) {
    const ids = Object.keys(payload.chunkMap).map(Number);
    if (!isValidChunkRange(payload, ids)) {
      throwValidationError(`invalid chunk ${payload.chunkIdx} range.`);
    }
    validateUtf8Json(payload.chunkMap, `chunk ${payload.chunkIdx}`);
  }
}

function validateUtf8Json(value, label) {
  const json = JSON.stringify(value);
  if (!hasText(json) || Buffer.from(json, "utf8").toString("utf8") !== json) {
    throwValidationError(`${label} is not valid UTF-8 JSON.`);
  }
}

function writeOutputsToDisk({
  outDir,
  chunkPayloads,
  existingChunks,
  chunkDirty,
  searchIndexPath,
  compressedIndex,
  metadataPath,
  updatedMetadata,
  log,
}) {
  for (const payload of chunkPayloads) {
    const chunkPath = path.join(outDir, `usda_chunk_${payload.chunkIdx}.bin`);
    const compressed = compressJson(payload.chunkMap);
    fs.writeFileSync(chunkPath, compressed);
    log(
      `Wrote usda_chunk_${payload.chunkIdx}.bin: ${payload.count} items (${payload.minFdc}..${payload.maxFdc}, ${(compressed.length / 1024).toFixed(1)} KB)`,
    );
  }

  let updatedExistingChunks = 0;
  for (let i = 0; i < existingChunks.length; i++) {
    if (!chunkDirty[i]) continue;
    const chunkPath = path.join(outDir, `usda_chunk_${i}.bin`);
    const compressed = compressJson(existingChunks[i]);
    fs.writeFileSync(chunkPath, compressed);
    updatedExistingChunks++;
  }

  fs.writeFileSync(searchIndexPath, compressedIndex);
  fs.writeFileSync(metadataPath, JSON.stringify(updatedMetadata));
  return updatedExistingChunks;
}

function printSummary(summary, log) {
  log("\n========================================================");
  log("=== USDA FNDDS Survey Foods Integration Summary ===");
  log("========================================================");
  log(`files processed: ${summary.filesCount}`);
  log(`skipped duplicates: ${summary.skippedDuplicates}`);
  log(`portions enriched: ${summary.portionsEnriched}`);
  log(`new fndds items added: ${summary.newFnddsItemsAdded}`);
  log(`total database count: ${summary.totalFoods}`);
  log(
    `total chunks: ${summary.totalChunks} (${summary.updatedExistingChunks} existing enriched chunks re-saved, ${summary.newChunkCount} new chunks created)`,
  );
  log(`search index size: ${(summary.searchIndexBytes / 1024).toFixed(1)} KB`);
  if (summary.dryRun) {
    log("mode: dry-run (no files written)");
  }
  log("========================================================\n");
}

function classifyAndCollectFnddsFoods({ fnddsFoods, nutrientRanks, assets }) {
  const chunk8Ids = new Set(Object.keys(assets.existingChunks[8] || {}).map(Number));
  const chunkDirty = new Array(assets.existingChunkCount).fill(false);
  const existingByNorm = buildExistingFoodIndex(assets.existingSearchRows);

  let skippedDuplicates = 0;
  let portionsEnriched = 0;
  const newFnddsSearchRows = [];
  const newFnddsRecords = [];
  const parsedFoods = collectRecordResults(
    fnddsFoods,
    (food) => parseFnddsFood(food, nutrientRanks),
    {
      reasonCode: "FNDDS_FOOD_INVALID",
      getDetails: (food) => ({ fdcId: food?.fdcId ?? null }),
    },
  );
  for (const parsed of parsedFoods.records) {
    const match = existingByNorm.get(normalizeCanonicalName(parsed.nameEn));
    if (match !== undefined) {
      skippedDuplicates++;
      portionsEnriched += enrichDuplicatePortions({
        parsed,
        match,
        assets,
        chunk8Ids,
        chunkDirty,
      });
      continue;
    }
    const created = createNewFnddsItem(parsed);
    newFnddsSearchRows.push(created.searchRow);
    newFnddsRecords.push(created.record);
  }

  newFnddsSearchRows.sort((a, b) => a[0] - b[0]);
  newFnddsRecords.sort((a, b) => a.fdcId - b.fdcId);

  return {
    records: {
      skippedDuplicates,
      portionsEnriched,
      newFnddsSearchRows,
      newFnddsRecords,
      chunkDirty,
    },
    diagnostics: parsedFoods.diagnostics,
  };
}

function loadFnddsStage(rootDir, log) {
  const { fnndsDir, csvDir, outDir } = resolveIngestDirs(rootDir);
  log(`Reading FNDDS dataset from: ${fnndsDir}...`);
  const { filesCount, foods } = loadFnddsFiles(fnndsDir);
  log(`Loaded ${foods.length} FNDDS survey foods from ${filesCount} files.`);
  return {
    filesCount,
    foods,
    assets: loadExistingUsdaAssets(outDir),
    nutrientRanks: loadNutrientRanks(csvDir),
    outDir,
  };
}

function buildFnddsOutputPlan(stage, classified, log) {
  const { newChunkCount, newChunkRanges, chunkPayloads } = partitionNewChunks(
    classified.newFnddsRecords,
    stage.assets.existingChunkCount,
  );
  const approxPerChunk =
    newChunkCount > 0
      ? Math.round(classified.newFnddsRecords.length / newChunkCount)
      : 0;
  log(
    `Partitioning ${classified.newFnddsRecords.length} new FNDDS items into ${newChunkCount} balanced chunks (~${approxPerChunk} items/chunk)...`,
  );

  const combinedSearchRows = [
    ...stage.assets.existingSearchRows,
    ...classified.newFnddsSearchRows,
  ];
  const compressedIndex = compressJson(combinedSearchRows);
  const totalChunks = stage.assets.existingChunkCount + newChunkCount;
  const updatedMetadata = {
    ...stage.assets.metadata,
    ...createCatalogMetadata({
      version: UPDATED_DB_VERSION,
      totalFoods: combinedSearchRows.length,
      chunkRanges: [...stage.assets.chunkRanges, ...newChunkRanges],
      catalog: {
        nutrients: USDA_NUTRIENTS,
      },
      extra: { fnddsFoodsCount: classified.newFnddsRecords.length },
      includeCatalog: false,
    }),
  };
  return {
    ...classified,
    combinedSearchRows,
    compressedIndex,
    totalChunks,
    chunkPayloads,
    updatedMetadata,
  };
}

function validateAndEmitFnddsPlan(stage, outputPlan, dryRun, log) {
  validateIngestOutputs(outputPlan);
  if (dryRun) return outputPlan.chunkDirty.filter(Boolean).length;
  return writeOutputsToDisk({
    outDir: stage.outDir,
    chunkPayloads: outputPlan.chunkPayloads,
    existingChunks: stage.assets.existingChunks,
    chunkDirty: outputPlan.chunkDirty,
    searchIndexPath: stage.assets.searchIndexPath,
    compressedIndex: outputPlan.compressedIndex,
    metadataPath: stage.assets.metadataPath,
    updatedMetadata: outputPlan.updatedMetadata,
    log,
  });
}

export function main(options = {}) {
  const rootDir = options.rootDir ?? process.cwd();
  const dryRun = Boolean(options.dryRun);
  const log = options.silent ? () => {} : (...args) => console.log(...args);
  const stage = loadFnddsStage(rootDir, log);
  const { records: classified, diagnostics } = classifyAndCollectFnddsFoods({
    fnddsFoods: stage.foods,
    nutrientRanks: stage.nutrientRanks,
    assets: stage.assets,
  });
  if (diagnostics.length > 0) {
    throw new IngestDataError(
      `FNDDS ingestion quarantined ${diagnostics.length} invalid food record(s).`,
      diagnostics,
    );
  }
  const plan = buildFnddsOutputPlan(stage, classified, log);
  const updatedExistingChunks = validateAndEmitFnddsPlan(
    stage,
    plan,
    dryRun,
    log,
  );
  const summary = {
    dryRun,
    filesCount: stage.filesCount,
    skippedDuplicates: classified.skippedDuplicates,
    portionsEnriched: classified.portionsEnriched,
    newFnddsItemsAdded: classified.newFnddsRecords.length,
    totalFoods: plan.combinedSearchRows.length,
    totalChunks: plan.totalChunks,
    updatedExistingChunks,
    newChunkCount: plan.updatedMetadata.chunkCount - stage.assets.existingChunkCount,
    searchIndexBytes: plan.compressedIndex.length,
  };
  printSummary(summary, log);
  return summary;
}

function isDirectCliExecution() {
  if (!process.argv[1]) return false;
  return import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
}

if (isDirectCliExecution()) {
  const args = new Set(process.argv.slice(2));
  if (args.has("--help") || args.has("-h")) {
    console.log(
      "Usage: node scripts/ingest-fndds-foods.mjs [--dry-run] [--help]\n" +
        "Integrates ./fnns or ./fnnds FNDDS survey JSON files into src/assets/data/.",
    );
  } else {
    try {
      main({ dryRun: args.has("--dry-run") });
    } catch (error) {
      if (error instanceof IngestDataError) {
        const reportPath = path.join(process.cwd(), "scripts", "data", "fndds-ingest-quarantine.json");
        writeQuarantineReport(reportPath, error.diagnostics);
        console.error(`${error.message} Details: ${reportPath}`);
      } else {
        console.error(error instanceof Error ? error.message : error);
      }
      process.exitCode = 1;
    }
  }
}
