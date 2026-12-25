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
  areDuplicatePortions,
  collectRecordResults,
  compressJson,
  convertAmountToTargetUnit,
  createCatalogMetadata,
  createDiagnostic,
  IngestDataError,
  isFiniteNumeric,
  loadNutrientRanks,
  normalizeCanonicalName,
  normalizeUnit,
  readCompressedJson,
  roundNum,
  writeQuarantineReport,
} from "./shared/ingestPipelineCore.mjs";

function collectFoundationNutrients(food, nutrientRanks) {
  const rawById = new Map();
  for (const foodNutrient of food.foodNutrients || []) {
    const nutrient = foodNutrient?.nutrient;
    if (!nutrient || !isFiniteNumeric(nutrient.id)) {
      throw new Error("Foundation nutrient row requires a numeric nutrient id.");
    }
    const amount = Number(foodNutrient.amount);
    if (!isFiniteNumeric(foodNutrient.amount)) {
      throw new Error(`Foundation nutrient ${nutrient.id} has a non-numeric amount.`);
    }
    if (amount <= 0) continue;

    if (isFiniteNumeric(nutrient.rank) && !nutrientRanks.has(nutrient.id)) {
      nutrientRanks.set(nutrient.id, nutrient.rank);
    }
    const targetUnit =
      USDA_NUTRIENTS[nutrient.id]?.unitEn ?? normalizeUnit(nutrient.unitName);
    const normalizedAmount = convertAmountToTargetUnit(
      amount,
      nutrient.unitName,
      targetUnit,
    );
    if (normalizedAmount > 0) rawById.set(nutrient.id, normalizedAmount);
  }
  return rawById;
}

function resolveFoundationMacros(rawById) {
  const firstPositive = (...ids) => ids.map((id) => rawById.get(id) ?? 0).find((n) => n > 0) ?? 0;
  return {
    energyKcal: firstPositive(2047, 2048, 1008),
    protein: firstPositive(1003),
    fat: firstPositive(1004, 1085),
    carbohydrate: firstPositive(1005, 1050),
    fiber: firstPositive(1079, 2033),
    sugars: firstPositive(2000, 1063),
    starch: firstPositive(1009),
  };
}

function buildCanonicalNutrientMap(rawById, macros) {
  const canonicalMap = new Map();
  const skippedIds = new Set([2047, 2048, 1085, 1050, 1063, 2033]);
  for (const [nutrientId, amount] of rawById) {
    if (!skippedIds.has(nutrientId) && amount > 0) {
      canonicalMap.set(nutrientId, amount);
    }
  }
  if (macros.energyKcal > 0) canonicalMap.set(1008, macros.energyKcal);
  if (macros.fat > 0) canonicalMap.set(1004, macros.fat);
  if (macros.carbohydrate > 0) canonicalMap.set(1005, macros.carbohydrate);
  if (macros.fiber > 0) canonicalMap.set(1079, macros.fiber);
  if (macros.sugars > 0) canonicalMap.set(2000, macros.sugars);
  return canonicalMap;
}

function buildFoundationPortions(food) {
  const rawPortions = food.foodPortions || [];
  if (!Array.isArray(rawPortions)) {
    throw new Error("Foundation foodPortions must be an array.");
  }
  const hasInvalidPortion = rawPortions.some(
    (portion) => !portion || !isFiniteNumeric(portion.gramWeight),
  );
  if (hasInvalidPortion) {
    throw new Error("Foundation portion row requires a numeric gramWeight.");
  }
  const sorted = [...rawPortions]
    .filter((portion) => Number(portion.gramWeight) > 0)
    .sort(
      (a, b) =>
        (Number(a.sequenceNumber) || 999) - (Number(b.sequenceNumber) || 999),
    );
  return sorted.map((portion) => {
    const amount = Number(portion.amount) || Number(portion.value) || 1;
    const measureUnitId = Number(portion.measureUnit?.id) || 9999;
    const modifier = String(portion.modifier || "").trim();
    const description = String(portion.portionDescription || "").trim();
    const gramWeight = Number(portion.gramWeight);
    const labels = translatePortionLabel({
      amount,
      measureUnitId,
      portionDescription: description,
      modifier,
      gramWeight: roundNum(gramWeight, 1),
    });
    return [
      roundNum(amount, 3),
      measureUnitId,
      resolvePortionIconType(measureUnitId, modifier, description),
      labels.enLabel,
      labels.arLabel,
      roundNum(gramWeight, 2),
    ];
  });
}

export function parseFoundationFood(food, categoryLookup, nutrientRanks) {
  const nameEn = String(food.description ?? "").trim();
  const fdcId = Number(food.fdcId);
  if (!isFiniteNumeric(food.fdcId) || !nameEn) {
    throw new Error("Foundation food requires a numeric fdcId and non-empty description.");
  }
  const categoryDescription = String(food.foodCategory?.description ?? "").trim();
  const categoryId = categoryLookup.get(categoryDescription.toLowerCase()) || 0;
  const ndbNumber = food.ndbNumber ? String(food.ndbNumber) : "";
  const rawById = collectFoundationNutrients(food, nutrientRanks);
  const macros = resolveFoundationMacros(rawById);

  return {
    ffFdcId: fdcId,
    ndbNumber,
    categoryId,
    nameEn,
    ...macros,
    canonicalMap: buildCanonicalNutrientMap(rawById, macros),
    portions: buildFoundationPortions(food),
  };
}

function buildCategoryLookup() {
  return new Map(
    Object.entries(USDA_CATEGORIES).map(([id, category]) => [
      category.en.toLowerCase(),
      Number(id),
    ]),
  );
}

function mergeAndDeduplicatePortions(primaryPortions, fallbackPortions = []) {
  const result = [];
  for (const portion of [...primaryPortions, ...fallbackPortions]) {
    if (!portion || !(portion[5] > 0)) continue;
    if (!result.some((existing) => areDuplicatePortions(portion, existing))) {
      result.push(portion);
    }
  }
  return result;
}

function readJsonFile(filePath) {
  const contents = fs.readFileSync(filePath, "utf8");
  try {
    return JSON.parse(contents);
  } catch (error) {
    throw new IngestDataError(`Unable to parse ${filePath}.`, [
      createDiagnostic("JSON_PARSE_FAILED", null,
        error instanceof Error ? error.message : String(error),
        { file: filePath }),
    ]);
  }
}

function loadFoundationInputs(rootDir) {
  const foundationPath = path.join(rootDir, "Foundation_Foods.json");
  if (!fs.existsSync(foundationPath)) throw new Error(`Missing ${foundationPath}`);
  const foundationData = readJsonFile(foundationPath);
  const foundationFoods = foundationData?.FoundationFoods || [];
  if (!Array.isArray(foundationFoods) || foundationFoods.length === 0) {
    throw new IngestDataError("Foundation_Foods.json has no FoundationFoods array.", [
      createDiagnostic("FOUNDATION_INPUT_MISSING", null,
        "Expected a non-empty FoundationFoods array.", { file: foundationPath }),
    ]);
  }

  const outDir = path.join(rootDir, "src", "assets", "data");
  const metadataPath = path.join(outDir, "usda_metadata.json");
  const metadata = readJsonFile(metadataPath);
  const searchIndexPath = path.join(outDir, "usda_search_index.bin");
  const searchRows = readCompressedJson(searchIndexPath);
  return { foundationFoods, outDir, metadataPath, metadata, searchIndexPath, searchRows };
}

function loadSrChunks({ outDir, metadata, searchRows }) {
  const srChunkCount = Math.min(8, metadata.chunkCount || 8);
  const chunkRanges = metadata.chunkRanges.slice(0, srChunkCount);
  const chunkData = [];
  for (let index = 0; index < srChunkCount; index++) {
    const chunkPath = path.join(outDir, `usda_chunk_${index}.bin`);
    chunkData.push(readCompressedJson(chunkPath));
  }

  const findSrChunkIdx = (fdcId) =>
    chunkRanges.findIndex(([minimum, maximum]) => fdcId >= minimum && fdcId <= maximum);
  const baseSrRows = [];
  const srIndexByNorm = new Map();
  for (const row of searchRows) {
    if (findSrChunkIdx(row[0]) < 0) continue;
    const cleanRow = row.slice(0, 9);
    const rowIndex = baseSrRows.length;
    baseSrRows.push(cleanRow);
    const key = normalizeCanonicalName(cleanRow[2]);
    if (!srIndexByNorm.has(key)) srIndexByNorm.set(key, rowIndex);
  }
  return {
    srChunkCount,
    chunkRanges,
    chunkData,
    chunkDirty: new Array(srChunkCount).fill(false),
    findSrChunkIdx,
    baseSrRows,
    srIndexByNorm,
  };
}

function sortedNutrientEntries(nutrientMap, nutrientRanks) {
  return [...nutrientMap.entries()]
    .map(([id, amount]) => [id, roundNum(amount, 4)])
    .sort(
      (a, b) =>
        (nutrientRanks.get(a[0]) ?? 99999) - (nutrientRanks.get(b[0]) ?? 99999),
    );
}

function mergeMatchedFoundationFood(parsed, matchIndex, state) {
  const srRow = state.baseSrRows[matchIndex];
  const srFdcId = srRow[0];
  const chunkIndex = state.findSrChunkIdx(srFdcId);
  const record = state.chunkData[chunkIndex]?.[String(srFdcId)];
  if (!record) throw new Error(`Missing SR chunk record for fdcId=${srFdcId}`);

  const [srNdb, srCategoryId, srNameEn, srNameAr, srAliases, srNutrients, srPortions] =
    record;
  const nutrientMap = new Map(
    [...parsed.canonicalMap].filter(([, amount]) => amount > 0),
  );
  for (const [nutrientId, amount] of srNutrients || []) {
    if (amount > 0 && !nutrientMap.has(nutrientId)) nutrientMap.set(nutrientId, amount);
  }

  const finalCategoryId = srCategoryId || parsed.categoryId;
  const aliases = [
    ...new Set([
      ...(srAliases || []),
      ...generateFoodAliases(srNameEn, srNameAr, finalCategoryId),
    ]),
  ];
  const mergedPortions = mergeAndDeduplicatePortions(parsed.portions, srPortions || []);
  const finalMacros = [
    roundNum(nutrientMap.get(1008) ?? srRow[5] ?? 0, 1),
    roundNum(nutrientMap.get(1003) ?? srRow[6] ?? 0, 2),
    roundNum(nutrientMap.get(1005) ?? srRow[7] ?? 0, 2),
    roundNum(nutrientMap.get(1004) ?? srRow[8] ?? 0, 2),
  ];

  state.baseSrRows[matchIndex] = [
    srFdcId,
    finalCategoryId,
    srNameEn,
    srNameAr,
    aliases,
    ...finalMacros,
    "foundation",
  ];
  state.chunkData[chunkIndex][String(srFdcId)] = [
    parsed.ndbNumber || srNdb,
    finalCategoryId,
    srNameEn,
    srNameAr,
    aliases,
    sortedNutrientEntries(nutrientMap, state.nutrientRanks),
    mergedPortions,
    "foundation",
  ];
  state.chunkDirty[chunkIndex] = true;
}

function buildNewFoundationFood(parsed, state) {
  const nameAr = translateFoodNameToArabic(parsed.nameEn);
  const aliases = generateFoodAliases(parsed.nameEn, nameAr, parsed.categoryId);
  let finalEnergy = parsed.energyKcal;
  if (finalEnergy <= 0) {
    const effectiveCarbohydrate =
      parsed.carbohydrate > 0 ? parsed.carbohydrate : parsed.starch + parsed.sugars;
    const estimated = parsed.protein * 4 + effectiveCarbohydrate * 4 + parsed.fat * 9;
    if (estimated > 0) {
      finalEnergy = roundNum(estimated, 1);
      parsed.canonicalMap.set(1008, finalEnergy);
    }
  }
  state.newSearchRows.push([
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
  state.newChunkMap[String(parsed.ffFdcId)] = [
    parsed.ndbNumber,
    parsed.categoryId,
    parsed.nameEn,
    nameAr,
    aliases,
    sortedNutrientEntries(parsed.canonicalMap, state.nutrientRanks),
    mergeAndDeduplicatePortions(parsed.portions),
    "foundation",
  ];
}

function normalizeAndMergeFoods(foundationFoods, categoryLookup, nutrientRanks, srState) {
  const state = {
    ...srState,
    nutrientRanks,
    newSearchRows: [],
    newChunkMap: {},
    exactMatchesReplaced: 0,
    newItemsAdded: 0,
  };
  const parsedFoods = collectRecordResults(
    foundationFoods,
    (food) => parseFoundationFood(food, categoryLookup, nutrientRanks),
    {
      reasonCode: "FOUNDATION_FOOD_INVALID",
      getDetails: (food) => ({ fdcId: food?.fdcId ?? null }),
    },
  );
  const mergedFoods = collectRecordResults(
    parsedFoods.records,
    (parsed) => {
      const matchIndex = state.srIndexByNorm.get(normalizeCanonicalName(parsed.nameEn));
      if (matchIndex === undefined) {
        buildNewFoundationFood(parsed, state);
        state.newItemsAdded++;
      } else {
        mergeMatchedFoundationFood(parsed, matchIndex, state);
        state.exactMatchesReplaced++;
      }
      return parsed;
    },
    {
      reasonCode: "FOUNDATION_FOOD_MERGE_FAILED",
      getDetails: (parsed) => ({ fdcId: parsed.ffFdcId }),
    },
  );
  const diagnostics = [...parsedFoods.diagnostics, ...mergedFoods.diagnostics];
  if (diagnostics.length > 0) {
    return { state: null, diagnostics };
  }

  state.newSearchRows.sort((a, b) => a[0] - b[0]);
  const combinedSearchRows = [...state.baseSrRows, ...state.newSearchRows];
  return { state: { ...state, combinedSearchRows }, diagnostics };
}

function buildFoundationOutputs(inputs, state) {
  const finalChunkRanges = [...state.chunkRanges];
  if (state.newSearchRows.length > 0) {
    finalChunkRanges.push([
      state.newSearchRows[0][0],
      state.newSearchRows[state.newSearchRows.length - 1][0],
    ]);
  }
  const updatedMetadata = createCatalogMetadata({
    version: "sr_legacy_2018_04+foundation_2025",
    totalFoods: state.combinedSearchRows.length,
    chunkRanges: finalChunkRanges,
    catalog: { categories: USDA_CATEGORIES, nutrients: USDA_NUTRIENTS, measureUnits: USDA_MEASURE_UNITS },
    extra: {
      foundationFoodsCount: state.exactMatchesReplaced + state.newItemsAdded,
      srLegacyOnlyCount: state.combinedSearchRows.length - (state.exactMatchesReplaced + state.newItemsAdded),
    },
  });
  const invalidRowIndex = state.combinedSearchRows.findIndex(
    (row) =>
      !Array.isArray(row) ||
      (row.length !== 9 && row.length !== 10) ||
      !isFiniteNumeric(row[0]),
  );
  if (
    updatedMetadata.totalFoods !== state.combinedSearchRows.length ||
    updatedMetadata.chunkCount !== finalChunkRanges.length ||
    invalidRowIndex >= 0
  ) {
    const reason =
      invalidRowIndex >= 0
        ? `Search row ${invalidRowIndex} has an invalid schema.`
        : "Metadata totals or chunk ranges do not match the output payload.";
    throw new IngestDataError("Foundation output validation failed.", [
      createDiagnostic("FOUNDATION_OUTPUT_INVALID", null, reason, { stage: "validate/emit" }),
    ]);
  }
  const compressedIndex = compressJson(state.combinedSearchRows);
  const compressedChunks = state.chunkData.map((chunk, index) =>
    state.chunkDirty[index]
      ? compressJson(chunk)
      : null,
  );
  const newChunkIndex = state.srChunkCount;
  const compressedNewChunk =
    state.newSearchRows.length > 0
      ? compressJson(state.newChunkMap)
      : null;
  return {
    ...inputs,
    ...state,
    updatedMetadata,
    compressedIndex,
    compressedChunks,
    newChunkIndex,
    compressedNewChunk,
  };
}

function emitFoundationOutputs(outputs) {
  let updatedChunksCount = 0;
  for (let index = 0; index < outputs.compressedChunks.length; index++) {
    const compressed = outputs.compressedChunks[index];
    if (!compressed) continue;
    fs.writeFileSync(
      path.join(outputs.outDir, `usda_chunk_${index}.bin`),
      compressed,
    );
    updatedChunksCount++;
  }
  if (outputs.compressedNewChunk) {
    fs.writeFileSync(
      path.join(outputs.outDir, `usda_chunk_${outputs.newChunkIndex}.bin`),
      outputs.compressedNewChunk,
    );
  }
  fs.writeFileSync(outputs.searchIndexPath, outputs.compressedIndex);
  fs.writeFileSync(outputs.metadataPath, JSON.stringify(outputs.updatedMetadata));
  return updatedChunksCount;
}

export function main(options = {}) {
  const rootDir = options.rootDir ?? process.cwd();
  const inputs = loadFoundationInputs(rootDir);
  const nutrientRanks = loadNutrientRanks(
    path.join(rootDir, "public", "assets", "aistudio"),
  );
  const srState = loadSrChunks(inputs);
  const { state, diagnostics } = normalizeAndMergeFoods(
    inputs.foundationFoods,
    buildCategoryLookup(),
    nutrientRanks,
    srState,
  );
  if (diagnostics.length > 0) {
    throw new IngestDataError(
      `Foundation ingestion quarantined ${diagnostics.length} invalid food record(s).`,
      diagnostics,
    );
  }
  const outputs = buildFoundationOutputs(inputs, state);
  const updatedChunksCount = emitFoundationOutputs(outputs);

  console.log("=== USDA Foundation Foods Ingestion Summary ===");
  console.log(`Exact matches replaced: ${outputs.exactMatchesReplaced}`);
  console.log(`New Foundation items added: ${outputs.newItemsAdded}`);
  console.log(`Total database count: ${outputs.combinedSearchRows.length}`);
  console.log(
    `SR chunks updated: ${updatedChunksCount}/${outputs.srChunkCount} (untouched chunks left intact), new chunk: usda_chunk_${outputs.newChunkIndex}.bin`,
  );
  console.log(
    `Search index size: ${(outputs.compressedIndex.length / 1024).toFixed(1)} KB, total chunks: ${outputs.updatedMetadata.chunkCount}`,
  );
}

function isDirectCliExecution() {
  if (!process.argv[1]) return false;
  return import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
}

if (isDirectCliExecution()) {
  try {
    main();
  } catch (error) {
    if (error instanceof IngestDataError) {
      const reportPath = path.join(process.cwd(), "scripts", "data", "foundation-ingest-quarantine.json");
      writeQuarantineReport(reportPath, error.diagnostics);
      console.error(`${error.message} Details: ${reportPath}`);
    } else {
      console.error(error instanceof Error ? error.message : error);
    }
    process.exitCode = 1;
  }
}
