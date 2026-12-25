import fs from "node:fs";
import { Buffer } from "node:buffer";
import path from "node:path";
import zlib from "node:zlib";
import { pathToFileURL } from "node:url";

// Curated compact set of essential pork items (14 items across Foundation, SR Legacy, and FNDDS)
const KEPT_PORK_CATEGORY_IDS = new Set([
  // Foundation staples
  746952, // Ham, sliced, restaurant
  749420, // Pork, cured, bacon, cooked, restaurant
  2514745, // Pork, ground, raw
  2646168, // Pork, loin, boneless, raw
  2646169, // Pork, loin, tenderloin, boneless, raw
  2727575, // Pork, chop, center cut, raw
  2727576, // Pork, belly, with skin, raw
  // SR Legacy cooked & roasted essentials
  167827, // Pork, fresh, loin, center loin (chops), bone-in, separable lean and fat, cooked, broiled
  167854, // Pork, fresh, spareribs, separable lean and fat, cooked, braised
  167903, // Pork, fresh, ground, cooked
  167914, // Pork, cured, bacon, cooked, baked
  168250, // Pork, fresh, loin, tenderloin, separable lean only, cooked, roasted
  168284, // Pork, cured, ham, whole, separable lean only, roasted
  // FNDDS dish
  2705864, // Pork, carnitas
]);

function readCompressedJson(filePath) {
  const compressed = fs.readFileSync(filePath);
  const inflated = zlib.inflateSync(compressed);
  return JSON.parse(inflated.toString("utf8"));
}

function writeCompressedJson(filePath, data) {
  const json = JSON.stringify(data);
  const deflated = zlib.deflateSync(Buffer.from(json, "utf8"), { level: 9 });
  fs.writeFileSync(filePath, deflated);
}

export function shouldRemoveFoodRow(row) {
  if (!Array.isArray(row)) return false;
  const [fdcId, categoryId, rawName] = row;
  const nameEn = typeof rawName === "string" ? rawName : "";

  if (categoryId === 10) {
    return !KEPT_PORK_CATEGORY_IDS.has(fdcId);
  }

  // Keep dry seasoning blends that only mention pork as a usage suggestion
  if (/coating for pork/i.test(nameEn)) {
    return false;
  }

  // Keep explicitly non-pork turkey/beef/chicken/plant-based alternatives
  const isNonPorkAlternative =
    /\b(turkey|chicken|beef|veal|lamb|meatless|vegetarian|vegan|soy|imitation|fish|salmon|tuna)\b/i.test(
      nameEn,
    ) && !/\b(pork|lard|prosciutto|pancetta)\b/i.test(nameEn);

  if (isNonPorkAlternative) {
    return false;
  }

  return (
    /\b(pork|prosciutto|pancetta|lard|spareribs|carnitas)\b/i.test(nameEn) ||
    /\b(bacon|ham|pepperoni|salami)\b/i.test(nameEn)
  );
}

function pruneChunk(chunk, removedIds) {
  const kept = {};
  let minId = Infinity;
  let maxId = -Infinity;
  for (const [key, value] of Object.entries(chunk)) {
    const numericId = Number(key);
    if (removedIds.has(numericId)) continue;
    kept[key] = value;
    if (numericId < minId) minId = numericId;
    if (numericId > maxId) maxId = numericId;
  }
  return {
    chunk: kept,
    range: Number.isFinite(minId) ? [minId, maxId] : [0, -1],
  };
}

export function buildPorkPrunePlan({ metadata, searchRows, chunks }) {
  const removedIds = new Set();
  const keptRows = [];
  const sourceCounts = { foundationCount: 0, srLegacyCount: 0, fnddsCount: 0 };
  let cat10Remaining = 0;

  for (const row of searchRows) {
    if (shouldRemoveFoodRow(row)) {
      removedIds.add(row[0]);
      continue;
    }
    keptRows.push(row);
    if (row?.[1] === 10) cat10Remaining++;
    if (row?.[9] === "foundation") sourceCounts.foundationCount++;
    else if (row?.[9] === "fndds") sourceCounts.fnddsCount++;
    else sourceCounts.srLegacyCount++;
  }

  const prunedChunks = chunks.map((chunk) => pruneChunk(chunk, removedIds));
  const updatedMetadata = {
    ...metadata,
    totalFoods: keptRows.length,
    foundationFoodsCount: sourceCounts.foundationCount,
    srLegacyOnlyCount: sourceCounts.srLegacyCount,
    fnddsFoodsCount: sourceCounts.fnddsCount,
    chunkRanges: prunedChunks.map(({ range }) => range),
  };
  return {
    removedIds,
    keptRows,
    chunks: prunedChunks.map(({ chunk }) => chunk),
    metadata: updatedMetadata,
    summary: {
      previousTotal: searchRows.length,
      removedCount: removedIds.size,
      remainingTotal: keptRows.length,
      cat10Remaining,
      ...sourceCounts,
    },
  };
}

export function main(options = {}) {
  const rootDir = options.rootDir ?? process.cwd();
  const dataDir = path.join(rootDir, "src", "assets", "data");
  const metadataPath = path.join(dataDir, "usda_metadata.json");
  const searchIndexPath = path.join(dataDir, "usda_search_index.bin");
  const metadata = JSON.parse(fs.readFileSync(metadataPath, "utf8"));
  const searchRows = readCompressedJson(searchIndexPath);
  const chunks = Array.from({ length: metadata.chunkCount }, (_, index) =>
    readCompressedJson(path.join(dataDir, `usda_chunk_${index}.bin`)),
  );
  const plan = buildPorkPrunePlan({ metadata, searchRows, chunks });

  plan.chunks.forEach((chunk, index) => {
    writeCompressedJson(path.join(dataDir, `usda_chunk_${index}.bin`), chunk);
  });
  writeCompressedJson(searchIndexPath, plan.keptRows);
  fs.writeFileSync(metadataPath, JSON.stringify(plan.metadata));
  (options.log ?? console.log)(JSON.stringify(plan.summary, null, 2));
  return plan.summary;
}

function isDirectCliExecution() {
  if (!process.argv[1]) return false;
  return import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
}

if (isDirectCliExecution()) main();
