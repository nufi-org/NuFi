import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import zlib from "node:zlib";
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
  const existingSearchRows = JSON.parse(
    zlib.inflateSync(fs.readFileSync(searchIndexPath)).toString("utf8"),
  );

  const existingChunkCount = metadata.chunkCount || 9;
  const chunkRanges = [...metadata.chunkRanges];
  const existingChunks = [];
  for (let i = 0; i < existingChunkCount; i++) {
    const chunkPath = path.join(outDir, `usda_chunk_${i}.bin`);
    existingChunks.push(
      JSON.parse(zlib.inflateSync(fs.readFileSync(chunkPath)).toString("utf8")),
    );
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
  const fnddsGw = fnddsPortion[5];
  const fnddsLabelNorm = normalizePortionLabelForDedup(fnddsPortion[3]);
  return existingPortions.some((ep) => {
    const epLabelNorm = normalizePortionLabelForDedup(ep[3]);
    if (fnddsLabelNorm && epLabelNorm && fnddsLabelNorm === epLabelNorm) {
      return true;
    }
    return Math.abs(fnddsGw - ep[5]) <= 1;
  });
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

function partitionNewChunks(newFnddsRecords, existingChunkCount) {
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
  if (!Array.isArray(combinedSearchRows) || combinedSearchRows.length === 0) {
    throw new Error("Validation failed: combined search rows cannot be empty.");
  }
  if (updatedMetadata.totalFoods !== combinedSearchRows.length) {
    throw new Error("Validation failed: metadata.totalFoods mismatch.");
  }
  if (updatedMetadata.chunkCount !== updatedMetadata.chunkRanges.length) {
    throw new Error("Validation failed: chunkCount does not match chunkRanges length.");
  }
  for (const payload of chunkPayloads) {
    if (payload.minFdc > payload.maxFdc || payload.count <= 0) {
      throw new Error(`Validation failed: invalid chunk ${payload.chunkIdx} range.`);
    }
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
    const compressed = zlib.deflateSync(JSON.stringify(payload.chunkMap), { level: 9 });
    fs.writeFileSync(chunkPath, compressed);
    log(
      `Wrote usda_chunk_${payload.chunkIdx}.bin: ${payload.count} items (${payload.minFdc}..${payload.maxFdc}, ${(compressed.length / 1024).toFixed(1)} KB)`,
    );
  }

  let updatedExistingChunks = 0;
  for (let i = 0; i < existingChunks.length; i++) {
    if (!chunkDirty[i]) continue;
    const chunkPath = path.join(outDir, `usda_chunk_${i}.bin`);
    const compressed = zlib.deflateSync(JSON.stringify(existingChunks[i]), { level: 9 });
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

  for (const food of fnddsFoods) {
    const parsed = parseFnddsFood(food, nutrientRanks);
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
    skippedDuplicates,
    portionsEnriched,
    newFnddsSearchRows,
    newFnddsRecords,
    chunkDirty,
  };
}

export function main(options = {}) {
  const rootDir = options.rootDir ?? process.cwd();
  const dryRun = Boolean(options.dryRun);
  const log = options.silent ? () => {} : (...args) => console.log(...args);

  const { fnndsDir, csvDir, outDir } = resolveIngestDirs(rootDir);
  log(`Reading FNDDS dataset from: ${fnndsDir}...`);
  const { filesCount, foods: fnddsFoods } = loadFnddsFiles(fnndsDir);
  log(`Loaded ${fnddsFoods.length} FNDDS survey foods from ${filesCount} files.`);

  const assets = loadExistingUsdaAssets(outDir);
  const nutrientRanks = loadNutrientRanks(csvDir);
  const {
    skippedDuplicates,
    portionsEnriched,
    newFnddsSearchRows,
    newFnddsRecords,
    chunkDirty,
  } = classifyAndCollectFnddsFoods({ fnddsFoods, nutrientRanks, assets });

  const { newChunkCount, newChunkRanges, chunkPayloads } = partitionNewChunks(
    newFnddsRecords,
    assets.existingChunkCount,
  );
  const approxPerChunk =
    newChunkCount > 0 ? Math.round(newFnddsRecords.length / newChunkCount) : 0;
  log(
    `Partitioning ${newFnddsRecords.length} new FNDDS items into ${newChunkCount} balanced chunks (~${approxPerChunk} items/chunk)...`,
  );

  const combinedSearchRows = [...assets.existingSearchRows, ...newFnddsSearchRows];
  const compressedIndex = zlib.deflateSync(JSON.stringify(combinedSearchRows), {
    level: 9,
  });
  const totalChunks = assets.existingChunkCount + newChunkCount;
  const updatedMetadata = {
    ...assets.metadata,
    version: UPDATED_DB_VERSION,
    totalFoods: combinedSearchRows.length,
    fnddsFoodsCount: newFnddsRecords.length,
    totalNutrientsCatalog: Object.keys(USDA_NUTRIENTS).length,
    chunkCount: totalChunks,
    chunkRanges: [...assets.chunkRanges, ...newChunkRanges],
  };

  validateIngestOutputs({ updatedMetadata, combinedSearchRows, chunkPayloads });

  const updatedExistingChunks = dryRun
    ? chunkDirty.filter(Boolean).length
    : writeOutputsToDisk({
        outDir,
        chunkPayloads,
        existingChunks: assets.existingChunks,
        chunkDirty,
        searchIndexPath: assets.searchIndexPath,
        compressedIndex,
        metadataPath: assets.metadataPath,
        updatedMetadata,
        log,
      });

  const summary = {
    dryRun,
    filesCount,
    skippedDuplicates,
    portionsEnriched,
    newFnddsItemsAdded: newFnddsRecords.length,
    totalFoods: combinedSearchRows.length,
    totalChunks,
    updatedExistingChunks,
    newChunkCount,
    searchIndexBytes: compressedIndex.length,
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
    main({ dryRun: args.has("--dry-run") });
  }
}
