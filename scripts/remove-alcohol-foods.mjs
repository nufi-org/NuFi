import fs from "node:fs";
import { Buffer } from "node:buffer";
import path from "node:path";
import zlib from "node:zlib";

const DATA_DIR = path.resolve(process.cwd(), "src/assets/data");
const META_PATH = path.join(DATA_DIR, "usda_metadata.json");
const INDEX_PATH = path.join(DATA_DIR, "usda_search_index.bin");

function readCompressedJson(filePath) {
  const bytes = fs.readFileSync(filePath);
  return JSON.parse(zlib.inflateSync(bytes).toString("utf8"));
}

function writeCompressedJson(filePath, data) {
  const json = JSON.stringify(data);
  const compressed = zlib.deflateSync(Buffer.from(json, "utf8"), { level: 9 });
  fs.writeFileSync(filePath, compressed);
}

const SAFE_EXCLUSIONS = [
  /\bvinegar\b/i,
  /\broot beer\b/i,
  /\bginger ale\b/i,
  /\bproduced by alcohol extraction\b/i,
  /\bno alcohol\b/i,
  /\bfruit cocktail\b/i,
  /\bshrimp cocktail\b/i,
  /\btomato juice cocktail\b/i,
  /\bsauce, cocktail\b/i,
  /\bcocktail sauce\b/i,
  /\bcranberry juice cocktail\b/i,
];

const ALCOHOL_NAME_PATTERN =
  /\b(alcoholic|wine|wines|beer|beers|beerwurst|malt liquor|malt beverage|liquor|liqueur|whiskey|whisky|vodka|rum|gin|tequila|brandy|cognac|champagne|prosecco|bourbon|scotch|martini|margarita|mojito|daiquiri|sangria|mimosa|bellini|pina colada|bloody mary|sake|soju|vermouth|absinthe|schnapps|amaretto|kahlua|baileys|campari|aperol|sherry|marsala|merlot|cabernet|chardonnay|pinot|sauvignon|riesling|malbec|shiraz|zinfandel|grappa|ouzo|arak|hard cider|spirits|lager|stout|pilsner|creme de|black russian|white russian|singapore sling|mai tai|long island iced tea|fuzzy navel|wine cooler|wine spritzer)\b/i;

const ARABIC_ALCOHOL_PATTERN =
  /(?:^|[\s،,()\-])(نبيذ|خمر|خمور|كحول|كحولي|كحولية|بيرة|ويسكي|فودكا|براندي|شمبانيا|شامبانيا|كونياك|تكيلا|مارتيني|مارغريتا|موخيتو)(?:$|[\s،,()\-])/;

function isAlcoholFood(record, alcoholGrams) {
  const categoryId = record.categoryId;
  const nameEn = String(record.nameEn || "");
  const nameAr = String(record.nameAr || "");

  if (categoryId === 28) return true;
  if (alcoholGrams >= 1.0) return true;

  if (SAFE_EXCLUSIONS.some((re) => re.test(nameEn))) {
    return false;
  }

  return ALCOHOL_NAME_PATTERN.test(nameEn) || ARABIC_ALCOHOL_PATTERN.test(nameAr);
}

function main() {
  const meta = JSON.parse(fs.readFileSync(META_PATH, "utf8"));
  const indexRows = readCompressedJson(INDEX_PATH);

  const removedIds = new Set();
  const removedSamples = [];
  const chunkContents = [];

  for (let c = 0; c < meta.chunkCount; c++) {
    const chunkPath = path.join(DATA_DIR, `usda_chunk_${c}.bin`);
    const chunk = readCompressedJson(chunkPath);
    chunkContents.push({ chunkPath, chunk });

    for (const [idStr, rec] of Object.entries(chunk)) {
      const fdcId = Number(idStr);
      const nutrients = Array.isArray(rec[5]) ? rec[5] : [];
      const alcEntry = nutrients.find((n) => n[0] === 1018);
      const alcAmount = alcEntry ? Number(alcEntry[1]) || 0 : 0;

      if (
        isAlcoholFood(
          { categoryId: rec[1], nameEn: rec[2], nameAr: rec[3] },
          alcAmount,
        )
      ) {
        removedIds.add(fdcId);
        removedSamples.push({
          fdcId,
          cat: rec[1],
          en: rec[2],
          alc: alcAmount,
        });
      }
    }
  }

  // Also verify against search index rows in case any row wasn't checked
  for (const row of indexRows) {
    const fdcId = row[0];
    if (removedIds.has(fdcId)) continue;
    if (
      isAlcoholFood({ categoryId: row[1], nameEn: row[2], nameAr: row[3] }, 0)
    ) {
      removedIds.add(fdcId);
      removedSamples.push({
        fdcId,
        cat: row[1],
        en: row[2],
        alc: 0,
      });
    }
  }

  const filteredIndexRows = indexRows.filter((row) => !removedIds.has(row[0]));

  const newChunkRanges = [];
  let foundationCount = 0;
  let srLegacyCount = 0;
  let fnddsCount = 0;

  for (const { chunkPath, chunk } of chunkContents) {
    const nextChunk = {};
    let minId = Infinity;
    let maxId = -Infinity;

    for (const [idStr, rec] of Object.entries(chunk)) {
      const fdcId = Number(idStr);
      if (removedIds.has(fdcId)) continue;
      nextChunk[idStr] = rec;
      if (fdcId < minId) minId = fdcId;
      if (fdcId > maxId) maxId = fdcId;

      const source = rec[7];
      if (source === "foundation") foundationCount++;
      else if (source === "fndds") fnddsCount++;
      else srLegacyCount++;
    }

    if (minId === Infinity) {
      newChunkRanges.push([0, 0]);
    } else {
      newChunkRanges.push([minId, maxId]);
    }
    writeCompressedJson(chunkPath, nextChunk);
  }

  writeCompressedJson(INDEX_PATH, filteredIndexRows);

  if (meta.categories) {
    delete meta.categories["28"];
    if (meta.categories["14"]) {
      meta.categories["14"].icon = "cafe-outline";
    }
  }

  meta.totalFoods = filteredIndexRows.length;
  meta.foundationFoodsCount = foundationCount;
  meta.srLegacyOnlyCount = srLegacyCount;
  meta.fnddsFoodsCount = fnddsCount;
  meta.chunkRanges = newChunkRanges;

  fs.writeFileSync(META_PATH, JSON.stringify(meta));

  console.log("Removed alcohol-related foods:", removedIds.size);
  console.log("Remaining totalFoods:", meta.totalFoods);
  console.log("Remaining counts:", {
    foundation: foundationCount,
    srLegacy: srLegacyCount,
    fndds: fnddsCount,
  });
  console.log(
    "Sample non-category-28 removed:",
    removedSamples.filter((s) => s.cat !== 28).map((s) => `${s.fdcId}: ${s.en}`),
  );
}

main();
