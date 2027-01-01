import usdaMetadata from "@/src/assets/data/usda_metadata.json";
import { FOOD_CATALOG, LocalFoodDetails } from "@/src/mocks/foodCatalog";
import {
  getAddonFoodCategories,
  getAddonFoodCategoryMeta,
  loadAddonFoodCatalog,
} from "../addonManager/foodAddonAdapter";
import {
  FoodHabitSignal,
  FoodSearchIndex,
  queryFoodSearchIndex,
  SearchableFoodInput,
  SearchPaginatedResponse,
} from "../foodSearchEngine";
import {
  getCachedAvailableCategories,
  getCachedUsdaSearchEntry,
  loadChunk,
  loadOrReuseSearchIndex,
  readAssetBytes,
  setCachedAvailableCategories,
  type FoodCategoryFilterOption,
  type PackedChunkRecord,
  type PackedPortion,
} from "./usdaAssetAndChunkLoader";
import {
  buildSearchCategoryCountsOffThread,
  buildSearchIndexOffThread,
} from "./buildSearchIndexOffThread";
import { buildUsdaSearchIndexFromBytes } from "./usdaIndexPayload";

export interface FoodCandidate {
  id: string;
  name?: string;
  name_en?: string;
  name_ar?: string;
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
  image?: string;
  categoryId?: number;
}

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

export interface SearchAllFoodsRequest {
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
}

const EXCLUDED_STATIC_CATEGORY_IDS = new Set([26, 27, 28]);

const SOURCE_CATEGORY_FALLBACK_LABELS: Readonly<
  Record<"foundation" | "sr_legacy" | "fndds", string>
> = {
  foundation: "USDA Foundation",
  fndds: "USDA FNDDS",
  sr_legacy: "USDA SR Legacy",
};

export const LOCAL_TO_USDA_FOOD_ID: Record<string, string> = {
  "local-apple": "usda-171688",
  "local-banana": "usda-173944",
  "local-chicken": "usda-171477",
  "local-brown-rice": "usda-169704",
  "local-egg": "usda-173424",
  "local-oats": "usda-173905",
};

export function isArabicLanguage(language?: string): boolean {
  return (language ?? "").toLowerCase().startsWith("ar");
}

export function getUsdaCategoriesMap(): Record<string, UsdaCategoryMeta> {
  return usdaMetadata.categories as Record<string, UsdaCategoryMeta>;
}

export function getUsdaNutrientsMap(): Record<string, UsdaNutrientMeta> {
  return usdaMetadata.nutrients as Record<string, UsdaNutrientMeta>;
}

const DEFAULT_CATEGORY_META: UsdaCategoryMeta = {
  en: "Foods",
  ar: "أطعمة",
  icon: "nutrition-outline",
};

const resolveCategoryMeta = (
  categoryId: number | undefined,
): UsdaCategoryMeta => {
  const cats = getUsdaCategoriesMap();
  const entry = categoryId ? cats[String(categoryId)] : undefined;
  if (entry) return entry;
  const addonMeta = getAddonFoodCategoryMeta(categoryId);
  if (addonMeta) return addonMeta;
  return DEFAULT_CATEGORY_META;
};

const buildLocalizedCategoryInfo = (options: {
  meta: UsdaCategoryMeta;
  language?: string;
}) => {
  const { meta, language } = options;
  const isAr = isArabicLanguage(language);
  return {
    name: isAr ? meta.ar : meta.en,
    name_en: meta.en,
    name_ar: meta.ar,
    icon: meta.icon || "nutrition-outline",
  };
};

export function getUsdaCategoryInfo(
  categoryId: number | undefined,
  language?: string,
): { name: string; icon: string; name_en: string; name_ar: string } {
  const meta = resolveCategoryMeta(categoryId);
  return buildLocalizedCategoryInfo({ meta, language });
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

export function buildLocalCatalogSearchInputs(): SearchableFoodInput[] {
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

const resolveSearchIndexBuildContext = async (): Promise<{
  addonInputs: SearchableFoodInput[];
  signature: string;
}> => {
  const addonCatalog = await loadAddonFoodCatalog().catch(() => null);
  return {
    addonInputs: addonCatalog
      ? addonCatalog.entries.map((entry) => entry.searchInput)
      : [],
    signature: `usda-v1|addon:${addonCatalog?.signature ?? ""}`,
  };
};

export async function loadUsdaSearchIndex(): Promise<FoodSearchIndex> {
  const { addonInputs, signature } = await resolveSearchIndexBuildContext();
  return loadOrReuseSearchIndex(async () => {
    const localInputs = buildLocalCatalogSearchInputs();
    const bytes = await readAssetBytes("usda_search_index.bin");
    try {
      return await buildSearchIndexOffThread(
        bytes,
        addonInputs,
        localInputs,
        signature,
      );
    } catch {
      const retryBytes = await readAssetBytes("usda_search_index.bin");
      return buildUsdaSearchIndexFromBytes(retryBytes, addonInputs, localInputs);
    }
  }, signature);
}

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
        !EXCLUDED_STATIC_CATEGORY_IDS.has(cat.id),
    )
    .sort((a, b) => a.id - b.id);
}

const countEntriesByCategory = (
  entries: FoodSearchIndex["entries"],
): Map<number, number> => {
  const counts = new Map<number, number>();
  for (const entry of entries) {
    const categoryId = entry.raw.categoryId;
    if (categoryId > 0) {
      counts.set(categoryId, (counts.get(categoryId) ?? 0) + 1);
    }
  }
  return counts;
};

const toCategoryMeta = (meta: UsdaCategoryMeta): UsdaCategoryMeta => ({
  en: meta.en,
  ar: meta.ar,
  icon: meta.icon || "nutrition-outline",
});

const addStaticCategoryMeta = (
  metaById: Map<number, UsdaCategoryMeta>,
): void => {
  for (const [id, meta] of Object.entries(getUsdaCategoriesMap())) {
    const numericId = Number(id);
    if (!Number.isFinite(numericId)) continue;
    metaById.set(numericId, toCategoryMeta(meta));
  }
};

const addAddonCategoryMeta = (
  metaById: Map<number, UsdaCategoryMeta>,
): void => {
  for (const meta of getAddonFoodCategories()) {
    metaById.set(meta.id, toCategoryMeta(meta));
  }
};

const addMissingCategoryMeta = (options: {
  counts: Map<number, number>;
  metaById: Map<number, UsdaCategoryMeta>;
}): void => {
  const { counts, metaById } = options;
  for (const categoryId of counts.keys()) {
    if (metaById.has(categoryId)) continue;
    const addonMeta = getAddonFoodCategoryMeta(categoryId);
    if (addonMeta) {
      metaById.set(categoryId, toCategoryMeta(addonMeta));
    }
  }
};

const buildCategoryFilterOptions = (options: {
  counts: Map<number, number>;
  metaById: Map<number, UsdaCategoryMeta>;
}): FoodCategoryFilterOption[] => {
  const { counts, metaById } = options;
  return Array.from(metaById.entries())
    .map(([id, meta]) => ({
      id,
      en: meta.en,
      ar: meta.ar,
      icon: meta.icon || "nutrition-outline",
      count: counts.get(id) ?? 0,
    }))
    .filter((option) => option.count > 0)
    .sort((a, b) => a.id - b.id);
};

const buildAvailableCategoriesFromCounts = (
  counts: Map<number, number>,
): FoodCategoryFilterOption[] => {
  const metaById = new Map<number, UsdaCategoryMeta>();
  addStaticCategoryMeta(metaById);
  addAddonCategoryMeta(metaById);
  addMissingCategoryMeta({ counts, metaById });
  return buildCategoryFilterOptions({ counts, metaById });
};

const loadAvailableCategoryCounts = async (): Promise<Map<
  number,
  number
> | null> => {
  try {
    const { addonInputs, signature } = await resolveSearchIndexBuildContext();
    const localInputs = buildLocalCatalogSearchInputs();
    const bytes = await readAssetBytes("usda_search_index.bin");
    const entries = await buildSearchCategoryCountsOffThread(
      bytes,
      addonInputs,
      localInputs,
      signature,
    );
    return entries ? new Map(entries) : null;
  } catch {
    return null;
  }
};

export async function getAvailableFoodCategories(): Promise<
  FoodCategoryFilterOption[]
> {
  const cached = getCachedAvailableCategories();
  if (cached) return cached;

  const offThreadCounts = await loadAvailableCategoryCounts();
  if (offThreadCounts) {
    const options = buildAvailableCategoriesFromCounts(offThreadCounts);
    setCachedAvailableCategories(options);
    return options;
  }

  const index = await loadUsdaSearchIndex();
  const counts = countEntriesByCategory(index.entries);
  const options = buildAvailableCategoriesFromCounts(counts);
  setCachedAvailableCategories(options);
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
}: SearchAllFoodsRequest): Promise<SearchPaginatedResponse> {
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

export function findCandidateChunkIndicesForFdc(fdcId: number): number[] {
  const ranges = usdaMetadata.chunkRanges as [number, number][];
  const matches: number[] = [];
  for (let i = ranges.length - 1; i >= 0; i--) {
    const [minId, maxId] = ranges[i];
    if (fdcId >= minId && fdcId <= maxId) {
      matches.push(i);
    }
  }
  return matches;
}

export function roundNutrient(value: number, decimals = 2): number {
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

function buildNutrientMapAndList(
  nutrientPairs: [number, number][],
): {
  nutrientValues: Map<number, number>;
  additionalNutrients: UsdaFoodNutrient[];
  rawNutrientValues: NonNullable<LocalFoodDetails["rawNutrientValues"]>;
} {
  const nutrientCatalog = getUsdaNutrientsMap();
  const nutrientValues = new Map<number, number>();
  const additionalNutrients: UsdaFoodNutrient[] = [];
  const rawNutrientValues: NonNullable<
    LocalFoodDetails["rawNutrientValues"]
  > = [];

  for (const [nid, rawAmount] of nutrientPairs) {
    const amount = roundNutrient(rawAmount, 3);
    nutrientValues.set(nid, amount);
    const meta = nutrientCatalog[String(nid)];
    rawNutrientValues.push({
      id: nid,
      amount: rawAmount,
      unit: meta?.unitEn ?? null,
    });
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

  return { nutrientValues, additionalNutrients, rawNutrientValues };
}

function buildMeasurementsFromPortions(rawPortions: PackedPortion[]) {
  const measurements = rawPortions.map((portion, idx) => {
    const [, , iconType, enLabel, arLabel, gramWeight] = portion;
    return {
      id: `portion-${idx}`,
      type: iconType || "serving",
      unit: gramWeight,
      description: enLabel,
      description_en: enLabel,
      description_ar: arLabel,
    };
  });

  measurements.push(
    {
      id: "default-100g",
      type: "serving",
      unit: 100,
      description: "100 g standard serving",
      description_en: "100 g standard serving",
      description_ar: "حصة قياسية (100 غ)",
    },
    {
      id: "default-1g",
      type: "gram",
      unit: 1,
      description: "1 gram",
      description_en: "1 gram",
      description_ar: "1 غرام",
    },
  );
  return measurements;
}

function resolveVitaminA(nutrientValues: Map<number, number>): number {
  if (nutrientValues.has(1106)) {
    return roundNutrient(nutrientValues.get(1106) ?? 0, 2);
  }
  if (nutrientValues.has(1105) || nutrientValues.has(1107)) {
    const sum =
      (nutrientValues.get(1105) ?? 0) +
      (nutrientValues.get(1107) ?? 0) / 12 +
      (nutrientValues.get(1108) ?? 0) / 24 +
      (nutrientValues.get(1120) ?? 0) / 24;
    return roundNutrient(sum, 2);
  }
  if (nutrientValues.has(1104)) {
    return roundNutrient((nutrientValues.get(1104) ?? 0) * 0.3, 2);
  }
  return 0;
}

function resolveVitaminD(nutrientValues: Map<number, number>): number {
  if (nutrientValues.has(1114)) {
    return roundNutrient(nutrientValues.get(1114) ?? 0, 2);
  }
  if (nutrientValues.has(1111) || nutrientValues.has(1112)) {
    return roundNutrient(
      (nutrientValues.get(1111) ?? 0) + (nutrientValues.get(1112) ?? 0),
      2,
    );
  }
  if (nutrientValues.has(1110)) {
    return roundNutrient((nutrientValues.get(1110) ?? 0) / 40, 2);
  }
  return 0;
}

const resolveFoodSource = (
  rawSource: PackedChunkRecord[7],
): "foundation" | "sr_legacy" | "fndds" => {
  if (rawSource === "foundation") return "foundation";
  if (rawSource === "fndds") return "fndds";
  return "sr_legacy";
};

const buildStandardNutrientFields = (options: {
  nutrientValues: Map<number, number>;
}) => {
  const { nutrientValues } = options;
  const getVal = (id: number, decimals = 2) =>
    roundNutrient(nutrientValues.get(id) ?? 0, decimals);
  return {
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
    vitamin_a: resolveVitaminA(nutrientValues),
    vitamin_b_12: getVal(1178),
    vitamin_c: getVal(1162),
    vitamin_d: resolveVitaminD(nutrientValues),
    vitamin_e: getVal(1109) || getVal(2068),
    vitamin_k: getVal(1185),
  };
};

function assembleLocalFoodDetails(
  foodId: string,
  fdcId: number,
  record: PackedChunkRecord,
): LocalFoodDetails {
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
  const foodSource = resolveFoodSource(rawSource);
  const { nutrientValues, additionalNutrients, rawNutrientValues } =
    buildNutrientMapAndList(nutrientPairs);
  const standardFields = buildStandardNutrientFields({ nutrientValues });
  const catMeta = getUsdaCategoriesMap()[String(categoryId)];

  return {
    id: foodId,
    name: nameEn,
    name_en: nameEn,
    name_ar: nameAr,
    aliases,
    foodName: nameEn,
    ...standardFields,
    category_id: categoryId,
    category_description:
      catMeta?.en ?? SOURCE_CATEGORY_FALLBACK_LABELS[foodSource],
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
    measurements: buildMeasurementsFromPortions(rawPortions),
    additionalNutrients,
    rawNutrientValues,
  };
}

export async function getUsdaFoodDetails(
  foodId: string,
): Promise<LocalFoodDetails | null> {
  const fdcId = parseUsdaFoodId(foodId);
  if (fdcId === null) return null;

  const candidateChunks = findCandidateChunkIndicesForFdc(fdcId);
  if (candidateChunks.length === 0) return null;

  for (const chunkIdx of candidateChunks) {
    const chunk = await loadChunk(chunkIdx);
    const record = chunk[String(fdcId)];
    if (record) {
      return assembleLocalFoodDetails(foodId, fdcId, record);
    }
  }
  return null;
}

export async function hydrateLocalFoodDetails(
  localFood: LocalFoodDetails,
): Promise<LocalFoodDetails> {
  const mappedUsdaId = LOCAL_TO_USDA_FOOD_ID[localFood.id];
  if (!mappedUsdaId) return localFood;

  const usdaFood = await getUsdaFoodDetails(mappedUsdaId).catch(() => null);
  if (!usdaFood) return localFood;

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

export { getCachedUsdaSearchEntry };
