import { strFromU8, unzlibSync } from "fflate";
import usdaMetadata from "@/src/assets/data/usda_metadata.json";
import { FOOD_CATALOG, LocalFoodDetails } from "@/src/mocks/foodCatalog";
import {
  buildFoodSearchIndex,
  FoodHabitSignal,
  FoodSearchIndex,
  queryFoodSearchIndex,
  SearchableFoodInput,
  SearchPaginatedResponse,
} from "./foodSearchEngine";

export type UsdaNutrientGroup =
  | "macro"
  | "vitamin"
  | "mineral"
  | "carbohydrate"
  | "fatty_acid"
  | "amino_acid"
  | "other";

export interface UsdaNutrientMeta {
  en: string;
  ar: string;
  unitEn: string;
  unitAr: string;
  group: UsdaNutrientGroup;
}

export interface UsdaCategoryMeta {
  en: string;
  ar: string;
  icon: string;
}

export interface UsdaFoodNutrient {
  id: number;
  amount: number;
  name_en: string;
  name_ar: string;
  unit_en: string;
  unit_ar: string;
  group: UsdaNutrientGroup;
}

type PackedSearchRow = [
  fdcId: number,
  categoryId: number,
  nameEn: string,
  nameAr: string,
  aliases: string[],
  energy: number,
  protein: number,
  carbohydrate: number,
  fat: number,
  source?: "foundation" | "sr_legacy" | "fndds",
];

type PackedPortion = [
  amount: number,
  measureUnitId: number,
  iconType: string,
  enLabel: string,
  arLabel: string,
  gramWeight: number,
];

type PackedChunkRecord = [
  ndbNumber: string,
  categoryId: number,
  nameEn: string,
  nameAr: string,
  aliases: string[],
  nutrients: [number, number][],
  portions: PackedPortion[],
  source?: "foundation" | "sr_legacy" | "fndds",
];

export type UsdaAssetKey =
  | "usda_search_index.bin"
  | "usda_chunk_0.bin"
  | "usda_chunk_1.bin"
  | "usda_chunk_2.bin"
  | "usda_chunk_3.bin"
  | "usda_chunk_4.bin"
  | "usda_chunk_5.bin"
  | "usda_chunk_6.bin"
  | "usda_chunk_7.bin"
  | "usda_chunk_8.bin"
  | "usda_chunk_9.bin"
  | "usda_chunk_10.bin"
  | "usda_chunk_11.bin"
  | "usda_chunk_12.bin"
  | "usda_chunk_13.bin";

// Lazy static require() is required so Metro bundles .bin assets while keeping Node/tsx tests from parsing binary files at import time.
/* eslint-disable @typescript-eslint/no-require-imports */
function getAssetModule(key: UsdaAssetKey): number {
  switch (key) {
    case "usda_search_index.bin":
      return require("@/src/assets/data/usda_search_index.bin");
    case "usda_chunk_0.bin":
      return require("@/src/assets/data/usda_chunk_0.bin");
    case "usda_chunk_1.bin":
      return require("@/src/assets/data/usda_chunk_1.bin");
    case "usda_chunk_2.bin":
      return require("@/src/assets/data/usda_chunk_2.bin");
    case "usda_chunk_3.bin":
      return require("@/src/assets/data/usda_chunk_3.bin");
    case "usda_chunk_4.bin":
      return require("@/src/assets/data/usda_chunk_4.bin");
    case "usda_chunk_5.bin":
      return require("@/src/assets/data/usda_chunk_5.bin");
    case "usda_chunk_6.bin":
      return require("@/src/assets/data/usda_chunk_6.bin");
    case "usda_chunk_7.bin":
      return require("@/src/assets/data/usda_chunk_7.bin");
    case "usda_chunk_8.bin":
      return require("@/src/assets/data/usda_chunk_8.bin");
    case "usda_chunk_9.bin":
      return require("@/src/assets/data/usda_chunk_9.bin");
    case "usda_chunk_10.bin":
      return require("@/src/assets/data/usda_chunk_10.bin");
    case "usda_chunk_11.bin":
      return require("@/src/assets/data/usda_chunk_11.bin");
    case "usda_chunk_12.bin":
      return require("@/src/assets/data/usda_chunk_12.bin");
    case "usda_chunk_13.bin":
      return require("@/src/assets/data/usda_chunk_13.bin");
  }
}
/* eslint-enable @typescript-eslint/no-require-imports */

export type UsdaAssetByteLoader = (key: UsdaAssetKey) => Promise<Uint8Array>;

let customByteLoader: UsdaAssetByteLoader | null = null;
let searchIndexPromise: Promise<FoodSearchIndex> | null = null;
let cachedSearchIndex: FoodSearchIndex | null = null;
const chunkPromises = new Map<number, Promise<Record<string, PackedChunkRecord>>>();
const chunkCaches = new Map<number, Record<string, PackedChunkRecord>>();

export function setUsdaAssetByteLoader(loader: UsdaAssetByteLoader | null): void {
  customByteLoader = loader;
  searchIndexPromise = null;
  cachedSearchIndex = null;
  chunkPromises.clear();
  chunkCaches.clear();
}

export function resetUsdaDatabaseCache(): void {
  searchIndexPromise = null;
  cachedSearchIndex = null;
  chunkPromises.clear();
  chunkCaches.clear();
}

export function getCachedUsdaSearchEntry(
  foodId: string,
): SearchableFoodInput | undefined {
  return cachedSearchIndex?.idToEntry.get(foodId)?.raw;
}

async function readAssetBytes(key: UsdaAssetKey): Promise<Uint8Array> {
  if (customByteLoader) {
    return customByteLoader(key);
  }

  // Node.js test environment (Jest, tsx, CLI) direct read fallback
  // Conditional require() prevents pulling Node/native-only modules into incompatible runtimes.
  /* eslint-disable @typescript-eslint/no-require-imports */
  if (
    typeof process !== "undefined" &&
    (process.versions?.node || process.env.JEST_WORKER_ID !== undefined)
  ) {
    try {
      const fs = require("fs");
      const path = require("path");
      const localPath = path.resolve(process.cwd(), "src/assets/data", key);
      if (fs.existsSync(localPath)) {
        return new Uint8Array(fs.readFileSync(localPath));
      }
    } catch {
      // Fall through to Expo Asset loader
    }
  }

  let platformOs = "web";
  try {
    const rn = require("react-native");
    if (rn?.Platform?.OS) platformOs = rn.Platform.OS;
  } catch {
    platformOs = "web";
  }

  const { Asset } = require("expo-asset");
  const moduleRef = getAssetModule(key);
  const asset = Asset.fromModule(moduleRef);

  if (platformOs !== "web") {
    if (!asset.localUri) {
      await asset.downloadAsync();
    }
    const localUri = asset.localUri;
    if (localUri) {
      try {
        const { File: FSFile } = require("expo-file-system");
        const buffer = await new FSFile(localUri).arrayBuffer();
        return new Uint8Array(buffer);
      } catch {
        // Fallback to fetch below
      }
    }
  }
  /* eslint-enable @typescript-eslint/no-require-imports */

  const targetUri = asset.localUri ?? asset.uri;
  if (!targetUri) {
    throw new Error(`Unable to resolve offline database asset: ${key}`);
  }

  const response = await fetch(targetUri);
  if (!response.ok) {
    throw new Error(`Failed to read offline database asset ${key} (${response.status})`);
  }
  const buffer = await response.arrayBuffer();
  return new Uint8Array(buffer);
}

function inflateJson<T>(bytes: Uint8Array): T {
  const decompressed = unzlibSync(bytes);
  const text = strFromU8(decompressed);
  return JSON.parse(text) as T;
}

export function isArabicLanguage(language?: string): boolean {
  return (language ?? "").toLowerCase().startsWith("ar");
}

export function getUsdaCategoriesMap(): Record<string, UsdaCategoryMeta> {
  return usdaMetadata.categories as Record<string, UsdaCategoryMeta>;
}

export function getUsdaNutrientsMap(): Record<string, UsdaNutrientMeta> {
  return usdaMetadata.nutrients as Record<string, UsdaNutrientMeta>;
}

export function getUsdaCategoryInfo(
  categoryId: number | undefined,
  language?: string,
): { name: string; icon: string; name_en: string; name_ar: string } {
  const cats = getUsdaCategoriesMap();
  const entry = categoryId ? cats[String(categoryId)] : undefined;
  if (!entry) {
    return {
      name: isArabicLanguage(language) ? "أطعمة" : "Foods",
      name_en: "Foods",
      name_ar: "أطعمة",
      icon: "nutrition-outline",
    };
  }
  return {
    name: isArabicLanguage(language) ? entry.ar : entry.en,
    name_en: entry.en,
    name_ar: entry.ar,
    icon: entry.icon || "nutrition-outline",
  };
}

export function localizeFoodDisplayName(
  food: { name?: string; name_en?: string; name_ar?: string },
  language?: string,
): string {
  if (isArabicLanguage(language)) {
    return food.name_ar || food.name_en || food.name || "";
  }
  return food.name_en || food.name || food.name_ar || "";
}

function buildLocalCatalogSearchInputs(): SearchableFoodInput[] {
  return FOOD_CATALOG.map((item) => ({
    id: item.id,
    categoryId: item.category_id ?? 0,
    name_en: item.name_en ?? item.name,
    name_ar: item.name_ar ?? item.name,
    aliases: item.aliases ?? [],
    energy: item.energy,
    protein: item.protein,
    carbohydrate: item.carbohydrate,
    fat: item.fat,
    image: item.image,
    priority: 5,
  }));
}

export async function loadUsdaSearchIndex(): Promise<FoodSearchIndex> {
  if (!searchIndexPromise) {
    searchIndexPromise = (async () => {
      const localInputs = buildLocalCatalogSearchInputs();
      const bytes = await readAssetBytes("usda_search_index.bin");
      const rows = inflateJson<PackedSearchRow[]>(bytes);
      const usdaInputs: SearchableFoodInput[] = new Array(rows.length);

      for (let i = 0; i < rows.length; i++) {
        const [
          fdcId,
          categoryId,
          name_en,
          name_ar,
          aliases,
          energy,
          protein,
          carbohydrate,
          fat,
          source,
        ] = rows[i];
        usdaInputs[i] = {
          id: `usda-${fdcId}`,
          fdcId,
          categoryId,
          name_en,
          name_ar,
          aliases,
          energy,
          protein,
          carbohydrate,
          fat,
          image: "",
          priority: 0,
          source:
            source === "foundation" || source === "fndds"
              ? source
              : "sr_legacy",
        };
      }

      const built = buildFoodSearchIndex([...localInputs, ...usdaInputs]);
      cachedSearchIndex = built;
      return built;
    })().catch((err) => {
      searchIndexPromise = null;
      cachedSearchIndex = null;
      throw err;
    });
  }
  return searchIndexPromise;
}

export interface FoodCategoryFilterOption {
  id: number;
  en: string;
  ar: string;
  icon: string;
  count: number;
}

let cachedAvailableCategories: FoodCategoryFilterOption[] | null = null;

export function getStaticFoodCategories(): FoodCategoryFilterOption[] {
  const cats = getUsdaCategoriesMap();
  return Object.entries(cats)
    .map(([id, meta]) => ({
      id: Number(id),
      en: meta.en,
      ar: meta.ar,
      icon: meta.icon || "nutrition-outline",
      count: 0,
    }))
    .filter(
      (cat) =>
        Number.isFinite(cat.id) &&
        cat.id > 0 &&
        cat.id !== 26 &&
        cat.id !== 27 &&
        cat.id !== 28,
    )
    .sort((a, b) => a.id - b.id);
}

export async function getAvailableFoodCategories(): Promise<
  FoodCategoryFilterOption[]
> {
  if (cachedAvailableCategories) {
    return cachedAvailableCategories;
  }
  const index = await loadUsdaSearchIndex();
  const counts = new Map<number, number>();
  for (const entry of index.entries) {
    const cid = entry.raw.categoryId;
    if (cid > 0) {
      counts.set(cid, (counts.get(cid) ?? 0) + 1);
    }
  }
  const cats = getUsdaCategoriesMap();
  const options: FoodCategoryFilterOption[] = [];
  for (const [id, meta] of Object.entries(cats)) {
    const numericId = Number(id);
    const count = counts.get(numericId) ?? 0;
    if (count > 0) {
      options.push({
        id: numericId,
        en: meta.en,
        ar: meta.ar,
        icon: meta.icon || "nutrition-outline",
        count,
      });
    }
  }
  options.sort((a, b) => a.id - b.id);
  cachedAvailableCategories = options;
  return options;
}

export async function searchAllFoods({
  searchTerm,
  page = 1,
  pageSize = 15,
  offset,
  language,
  categoryId,
  excludedCategoryIds,
  excludedFoodIds,
  filterPredicate,
  habitSignals,
}: {
  searchTerm: string;
  page?: number;
  pageSize?: number;
  offset?: number;
  language?: string;
  categoryId?: number;
  excludedCategoryIds?: number[];
  excludedFoodIds?: string[] | Set<string>;
  filterPredicate?: (item: SearchableFoodInput) => boolean;
  habitSignals?: Map<string, FoodHabitSignal> | Record<string, FoodHabitSignal>;
}): Promise<SearchPaginatedResponse> {
  const index = await loadUsdaSearchIndex();
  return queryFoodSearchIndex(index, searchTerm, {
    page,
    pageSize,
    offset,
    language,
    categoryId,
    excludedCategoryIds,
    excludedFoodIds,
    filterPredicate,
    habitSignals,
  });
}

function findCandidateChunkIndicesForFdc(fdcId: number): number[] {
  const ranges = usdaMetadata.chunkRanges as [number, number][];
  const matches: number[] = [];
  // Iterate newest/narrower chunks (e.g. FNDDS 9..13) before wider Foundation span (chunk 8)
  for (let i = ranges.length - 1; i >= 0; i--) {
    const [minId, maxId] = ranges[i];
    if (fdcId >= minId && fdcId <= maxId) {
      matches.push(i);
    }
  }
  return matches;
}

async function loadChunk(chunkIdx: number): Promise<Record<string, PackedChunkRecord>> {
  const cached = chunkCaches.get(chunkIdx);
  if (cached) return cached;

  let pending = chunkPromises.get(chunkIdx);
  if (!pending) {
    const key = `usda_chunk_${chunkIdx}.bin` as UsdaAssetKey;
    pending = readAssetBytes(key)
      .then((bytes) => {
        const parsed = inflateJson<Record<string, PackedChunkRecord>>(bytes);
        chunkCaches.set(chunkIdx, parsed);
        return parsed;
      })
      .catch((err) => {
        chunkPromises.delete(chunkIdx);
        throw err;
      });
    chunkPromises.set(chunkIdx, pending);
  }
  return pending;
}

function roundNutrient(value: number, decimals = 2): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  if (rounded > 0) return rounded;
  const sig = Number(value.toPrecision(2));
  return sig > 0 ? sig : value;
}

export function parseUsdaFoodId(foodId: string): number | null {
  if (!foodId.startsWith("usda-")) return null;
  const fdcId = Number(foodId.slice(5));
  return Number.isInteger(fdcId) && fdcId > 0 ? fdcId : null;
}

export async function getUsdaFoodDetails(
  foodId: string,
): Promise<LocalFoodDetails | null> {
  const fdcId = parseUsdaFoodId(foodId);
  if (fdcId === null) return null;

  const candidateChunks = findCandidateChunkIndicesForFdc(fdcId);
  if (candidateChunks.length === 0) return null;

  let record: PackedChunkRecord | undefined;
  for (const chunkIdx of candidateChunks) {
    const chunk = await loadChunk(chunkIdx);
    if (chunk[String(fdcId)]) {
      record = chunk[String(fdcId)];
      break;
    }
  }
  if (!record) return null;

  const [
    ndbNumber,
    categoryId,
    nameEn,
    nameAr,
    aliases,
    nutrientPairs,
    rawPortions,
    rawSource,
  ] = record;
  const foodSource: "foundation" | "sr_legacy" | "fndds" =
    rawSource === "foundation" || rawSource === "fndds"
      ? rawSource
      : "sr_legacy";

  const nutrientCatalog = getUsdaNutrientsMap();
  const nutrientValues = new Map<number, number>();
  const additionalNutrients: UsdaFoodNutrient[] = [];

  for (const [nid, rawAmount] of nutrientPairs) {
    const amount = roundNutrient(rawAmount, 3);
    nutrientValues.set(nid, amount);
    const meta = nutrientCatalog[String(nid)];
    additionalNutrients.push({
      id: nid,
      amount,
      name_en: meta?.en ?? `Nutrient ${nid}`,
      name_ar: meta?.ar ?? `عنصر غذائي ${nid}`,
      unit_en: meta?.unitEn ?? "",
      unit_ar: meta?.unitAr ?? "",
      group: (meta?.group as UsdaNutrientGroup) ?? "other",
    });
  }

  const getVal = (id: number, decimals = 2) =>
    roundNutrient(nutrientValues.get(id) ?? 0, decimals);

  const catMeta = (usdaMetadata.categories as Record<string, UsdaCategoryMeta>)[
    String(categoryId)
  ];

  const measurements = rawPortions.map((p, idx) => {
    const [, , iconType, enLabel, arLabel, gramWeight] = p;
    return {
      id: `portion-${idx}`,
      type: iconType || "serving",
      unit: gramWeight,
      description: enLabel,
      description_en: enLabel,
      description_ar: arLabel,
    };
  });

  measurements.push({
    id: "default-100g",
    type: "serving",
    unit: 100,
    description: "100 g standard serving",
    description_en: "100 g standard serving",
    description_ar: "حصة قياسية (100 غ)",
  });
  measurements.push({
    id: "default-1g",
    type: "gram",
    unit: 1,
    description: "1 gram",
    description_en: "1 gram",
    description_ar: "1 غرام",
  });

  const vitaminA = nutrientValues.has(1106)
    ? getVal(1106, 2)
    : nutrientValues.has(1105) || nutrientValues.has(1107)
      ? roundNutrient(
          (nutrientValues.get(1105) ?? 0) +
            (nutrientValues.get(1107) ?? 0) / 12 +
            (nutrientValues.get(1108) ?? 0) / 24 +
            (nutrientValues.get(1120) ?? 0) / 24,
          2,
        )
      : nutrientValues.has(1104)
        ? roundNutrient((nutrientValues.get(1104) ?? 0) * 0.3, 2)
        : 0;

  const vitaminD = nutrientValues.has(1114)
    ? getVal(1114, 2)
    : nutrientValues.has(1111) || nutrientValues.has(1112)
      ? roundNutrient(
          (nutrientValues.get(1111) ?? 0) + (nutrientValues.get(1112) ?? 0),
          2,
        )
      : nutrientValues.has(1110)
        ? roundNutrient((nutrientValues.get(1110) ?? 0) / 40, 2)
        : 0;

  return {
    id: foodId,
    name: nameEn,
    name_en: nameEn,
    name_ar: nameAr,
    aliases,
    foodName: nameEn,
    protein: getVal(1003),
    fat: getVal(1004),
    total_fat: getVal(1004),
    energy: getVal(1008, 1) || getVal(2047, 1) || getVal(2048, 1),
    carbohydrate: getVal(1005),
    sugars_total: getVal(2000),
    fiber_total: getVal(1079),
    calcium: getVal(1087),
    iron: getVal(1089),
    magnesium: getVal(1090),
    phosphorus: getVal(1091),
    potassium: getVal(1092),
    sodium: getVal(1093),
    zinc: getVal(1095),
    selenium: getVal(1103),
    caffeine: getVal(1057),
    cholesterol: getVal(1253),
    fatty_acids: getVal(1258),
    alcohol: getVal(1018),
    water: getVal(1051),
    vitamin_a: vitaminA,
    vitamin_b_12: getVal(1178),
    vitamin_c: getVal(1162),
    vitamin_d: vitaminD,
    vitamin_e: getVal(1109) || getVal(2068),
    vitamin_k: getVal(1185),
    category_id: categoryId,
    category_description:
      catMeta?.en ??
      (foodSource === "foundation"
        ? "USDA Foundation"
        : foodSource === "fndds"
          ? "USDA FNDDS"
          : "USDA SR Legacy"),
    category_ar: catMeta?.ar ?? "أطعمة قياسية",
    main_food_description: `Nutrition values per 100 g (USDA #${ndbNumber || fdcId}).`,
    main_food_description_ar: `القيم الغذائية لكل 100 غرام (رمز USDA: ${ndbNumber || fdcId}).`,
    food_code: Number(ndbNumber) || fdcId,
    food_source: foodSource,
    wweia_category_number: categoryId,
    image: "",
    highResImage: "",
    lowResImage: "",
    imageName: "",
    multiplier: 1,
    measurements,
    additionalNutrients,
  };
}

export const LOCAL_TO_USDA_FOOD_ID: Record<string, string> = {
  "local-apple": "usda-171688",
  "local-banana": "usda-173944",
  "local-chicken": "usda-171477",
  "local-brown-rice": "usda-169704",
  "local-egg": "usda-173424",
  "local-oats": "usda-173905",
};

export async function hydrateLocalFoodDetails(
  localFood: LocalFoodDetails,
): Promise<LocalFoodDetails> {
  const mappedUsdaId = LOCAL_TO_USDA_FOOD_ID[localFood.id];
  if (!mappedUsdaId) {
    return localFood;
  }
  const usdaFood = await getUsdaFoodDetails(mappedUsdaId).catch(() => null);
  if (!usdaFood) {
    return localFood;
  }
  return {
    ...usdaFood,
    id: localFood.id,
    name: localFood.name,
    name_en: localFood.name_en ?? localFood.name,
    name_ar: localFood.name_ar ?? usdaFood.name_ar,
    aliases: localFood.aliases ?? usdaFood.aliases,
    foodName: localFood.foodName,
    energy: localFood.energy,
    protein: localFood.protein,
    carbohydrate: localFood.carbohydrate,
    fat: localFood.fat,
    total_fat: localFood.total_fat,
  };
}

