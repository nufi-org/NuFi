import fs from "node:fs";
import { Buffer } from "node:buffer";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, "src", "assets", "data");
const SEARCH_INDEX_PATH = path.join(DATA_DIR, "usda_search_index.bin");
const METADATA_PATH = path.join(DATA_DIR, "usda_metadata.json");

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

function shouldRemoveFoodRow(row) {
  const [fdcId, categoryId, nameEn = ""] = row;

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

function main() {
  const metadata = JSON.parse(fs.readFileSync(METADATA_PATH, "utf8"));
  const searchRows = readCompressedJson(SEARCH_INDEX_PATH);

  const removedIds = new Set();
  const keptRows = [];

  for (const row of searchRows) {
    if (shouldRemoveFoodRow(row)) {
      removedIds.add(row[0]);
    } else {
      keptRows.push(row);
    }
  }

  let foundationCount = 0;
  let srLegacyCount = 0;
  let fnddsCount = 0;

  for (const row of keptRows) {
    const src = row[9];
    if (src === "foundation") foundationCount++;
    else if (src === "fndds") fnddsCount++;
    else srLegacyCount++;
  }

  const chunkRanges = [];
  for (let i = 0; i < metadata.chunkCount; i++) {
    const chunkPath = path.join(DATA_DIR, `usda_chunk_${i}.bin`);
    const chunkObj = readCompressedJson(chunkPath);
    const updatedChunk = {};
    let minId = Infinity;
    let maxId = -Infinity;

    for (const [key, val] of Object.entries(chunkObj)) {
      const numericId = Number(key);
      if (removedIds.has(numericId)) {
        continue;
      }
      updatedChunk[key] = val;
      if (numericId < minId) minId = numericId;
      if (numericId > maxId) maxId = numericId;
    }

    writeCompressedJson(chunkPath, updatedChunk);
    chunkRanges.push(
      Number.isFinite(minId) ? [minId, maxId] : [0, -1],
    );
  }

  writeCompressedJson(SEARCH_INDEX_PATH, keptRows);

  metadata.totalFoods = keptRows.length;
  metadata.foundationFoodsCount = foundationCount;
  metadata.srLegacyOnlyCount = srLegacyCount;
  metadata.fnddsFoodsCount = fnddsCount;
  metadata.chunkRanges = chunkRanges;

  fs.writeFileSync(METADATA_PATH, JSON.stringify(metadata));

  const cat10Remaining = keptRows.filter((r) => r[1] === 10).length;
  console.log(
    JSON.stringify(
      {
        previousTotal: searchRows.length,
        removedCount: removedIds.size,
        remainingTotal: keptRows.length,
        cat10Remaining,
        foundationCount,
        srLegacyCount,
        fnddsCount,
      },
      null,
      2,
    ),
  );
}

main();
