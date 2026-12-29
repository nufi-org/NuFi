import type { SearchableFoodInput } from "@/src/utils/foodSearch/indexBuilder";
import {
  getInstalledAddons,
  getInstalledEmbeddedData,
} from "../inspectionAndAudit";
import type {
  AddonFoodCatalog,
  AddonFoodCatalogEntry,
  AddonFoodRecord,
  UnknownRecord,
} from "./types";
import {
  extractCandidatesFromAddon,
  type RawFoodCandidate,
} from "./foodCandidates";
import { USDA_CATEGORY_FALLBACKS, resolveCategory } from "./classification";
import { buildFoodRecord, finalizeMeasurements } from "./recordBuilder";
import { isRecord, pickString } from "./primitives";

type CategoryMeta = { en: string; ar: string; icon: string };

const buildSearchInput = (record: AddonFoodRecord): SearchableFoodInput => ({
  id: record.id,
  categoryId: record.categoryId,
  name_en: record.name_en,
  name_ar: record.name_ar,
  aliases: record.aliases,
  energy: record.energy,
  protein: record.protein,
  carbohydrate: record.carbohydrate,
  fat: record.fat,
  image: record.image,
  priority: 4,
  source: "addon",
  itemType: record.itemType,
});

const tryBuildFoodRecord = (
  candidate: RawFoodCandidate,
  definitions: Map<string, UnknownRecord>,
): AddonFoodRecord | null => {
  try {
    return buildFoodRecord(candidate, definitions);
  } catch (error) {
    console.warn(
      `Could not parse food from addon ${candidate.addonId}:`,
      error,
    );
    return null;
  }
};

const disambiguateRecordId = (
  record: AddonFoodRecord,
  seenIds: Map<string, number>,
): void => {
  const existingCount = seenIds.get(record.id) ?? 0;
  if (existingCount > 0) {
    record.id = `${record.addonId}_${record.id}_${existingCount}`;
    record.details = { ...record.details, id: record.id };
  }
  seenIds.set(record.id, existingCount + 1);
};

const tryFinalizeMeasurements = async (
  record: AddonFoodRecord,
  candidate: RawFoodCandidate,
  definitions: Map<string, UnknownRecord>,
): Promise<void> => {
  try {
    await finalizeMeasurements(record, candidate, definitions);
  } catch (error) {
    console.warn(
      `Could not parse portions from addon ${candidate.addonId}:`,
      error,
    );
  }
};

const mergeCollectionCategories = (
  target: Map<number, CategoryMeta>,
  source: Map<number, CategoryMeta>,
): void => {
  for (const [id, meta] of source.entries()) target.set(id, meta);
};

const addCategoryFallback = (
  categories: Map<number, CategoryMeta>,
  categoryId: number,
): void => {
  if (!(categoryId > 0)) return;
  if (categories.has(categoryId)) return;
  const fallback = USDA_CATEGORY_FALLBACKS[categoryId];
  if (fallback) categories.set(categoryId, fallback);
};

const collectCatalogCategories = (
  candidateValue: UnknownRecord,
  record: AddonFoodRecord,
  categories: Map<number, CategoryMeta>,
): void => {
  const collectionItems = new Map<number, CategoryMeta>();
  const resolution = resolveCategory({
    record: candidateValue,
    itemType: record.itemType,
    categories: collectionItems,
  });
  mergeCollectionCategories(categories, collectionItems);
  addCategoryFallback(categories, resolution.categoryId);
};

interface CatalogBuildContext {
  definitions: Map<string, UnknownRecord>;
  entries: AddonFoodCatalogEntry[];
  categories: Map<number, CategoryMeta>;
  seenIds: Map<string, number>;
}

const processCatalogCandidate = async (
  candidate: RawFoodCandidate,
  ctx: CatalogBuildContext,
): Promise<void> => {
  const record = tryBuildFoodRecord(candidate, ctx.definitions);
  if (!record) return;
  disambiguateRecordId(record, ctx.seenIds);
  await tryFinalizeMeasurements(record, candidate, ctx.definitions);
  collectCatalogCategories(candidate.value, record, ctx.categories);
  ctx.entries.push({
    record,
    details: record.details,
    searchInput: buildSearchInput(record),
  });
};

const processAddonDefinitions = async (
  addonId: string,
  addon: UnknownRecord,
  ctx: CatalogBuildContext,
): Promise<void> => {
  const candidates = extractCandidatesFromAddon(addonId, addon);
  for (const candidate of candidates) {
    await processCatalogCandidate(candidate, ctx);
  }
};

const buildCatalogSignature = (entries: AddonFoodCatalogEntry[]): string =>
  entries
    .map(
      (entry) =>
        `${entry.record.addonId}:${entry.record.id}:${entry.record.name_en}:${entry.record.energy}:${entry.record.protein}:${entry.record.carbohydrate}:${entry.record.fat}:${entry.record.categoryId}:${entry.record.additionalNutrients.length}:${entry.record.measurements.length}`,
    )
    .join("|");

export const buildCatalogFromDefinitionMap = async (
  definitions: Map<string, UnknownRecord>,
): Promise<AddonFoodCatalog> => {
  const ctx: CatalogBuildContext = {
    definitions,
    entries: [],
    categories: new Map<number, CategoryMeta>(),
    seenIds: new Map<string, number>(),
  };

  for (const [addonId, addon] of definitions.entries()) {
    await processAddonDefinitions(addonId, addon, ctx);
  }

  return {
    entries: ctx.entries,
    byId: new Map(
      ctx.entries.map((entry) => [entry.record.id, entry]),
    ),
    categories: ctx.categories,
    signature: buildCatalogSignature(ctx.entries),
  };
};

let latestCategoryCatalog = new Map<number, CategoryMeta>();
let latestCatalogEntryList: AddonFoodCatalogEntry[] = [];
let latestCatalogById = new Map<string, AddonFoodCatalogEntry>();

const setLatestCategories = (categories: Map<number, CategoryMeta>): void => {
  latestCategoryCatalog = new Map(categories);
};

const setLatestCatalogEntries = (entries: AddonFoodCatalogEntry[]): void => {
  latestCatalogEntryList = [...entries];
  latestCatalogById = new Map(entries.map((entry) => [entry.record.id, entry]));
};

export const getCachedAddonFoodEntries = (): AddonFoodCatalogEntry[] => [
  ...latestCatalogEntryList,
];

export const getCachedAddonFoodDetails = (
  foodId: string,
): AddonFoodRecord["details"] | null =>
  latestCatalogById.get(foodId)?.details ?? null;

export const getCachedAddonFoodSearchEntry = (
  foodId: string,
): SearchableFoodInput | undefined =>
  latestCatalogById.get(foodId)?.searchInput;

export const getAddonFoodCategoryMeta = (
  categoryId: number | undefined,
): CategoryMeta | undefined => {
  if (categoryId === undefined) return undefined;
  return (
    latestCategoryCatalog.get(categoryId) ??
    USDA_CATEGORY_FALLBACKS[categoryId]
  );
};

export const getAddonFoodCategories = (): {
  id: number;
  en: string;
  ar: string;
  icon: string;
}[] =>
  Array.from(latestCategoryCatalog.entries()).map(([id, meta]) => ({
    id,
    en: meta.en,
    ar: meta.ar,
    icon: meta.icon,
  }));

const collectRecordDefinitions = (
  addons: UnknownRecord,
): Map<string, UnknownRecord> => {
  const definitions = new Map<string, UnknownRecord>();
  for (const [id, definition] of Object.entries(addons)) {
    if (!isRecord(definition)) continue;
    definitions.set(id, definition);
  }
  return definitions;
};

const collectArrayDefinitions = (
  addons: unknown[],
): Map<string, UnknownRecord> => {
  const definitions = new Map<string, UnknownRecord>();
  for (const definition of addons) {
    if (!isRecord(definition)) continue;
    const id = pickString(definition.id);
    if (id) definitions.set(id, definition);
  }
  return definitions;
};

const collectDefinitionMap = (addons: unknown): Map<string, UnknownRecord> => {
  if (isRecord(addons)) return collectRecordDefinitions(addons);
  if (Array.isArray(addons)) return collectArrayDefinitions(addons);
  return new Map<string, UnknownRecord>();
};

export const extractAddonFoodCatalogFromDefinitions = async (
  addons: Record<string, unknown> | unknown,
  options?: { updateCache?: boolean },
): Promise<AddonFoodCatalog> => {
  const definitions = collectDefinitionMap(addons);
  const catalog = await buildCatalogFromDefinitionMap(definitions);
  if (options?.updateCache !== false) {
    setLatestCategories(catalog.categories);
    setLatestCatalogEntries(catalog.entries);
  }
  return catalog;
};

const isUsableInstalledAddon = (addon: UnknownRecord): boolean => {
  if (isRecord(addon.config)) return true;
  if (addon.id) return true;
  return Boolean(addon.type);
};

const collectInstalledDefinitions = (
  installed: unknown,
  definitions: Map<string, UnknownRecord>,
): void => {
  if (!isRecord(installed)) return;
  for (const [id, status] of Object.entries(installed)) {
    if (!isRecord(status)) continue;
    const addon = isRecord(status.addon) ? status.addon : status;
    if (!isRecord(addon)) continue;
    if (isUsableInstalledAddon(addon)) definitions.set(id, addon);
  }
};

const loadInstalledAddons = async (
  definitions: Map<string, UnknownRecord>,
): Promise<void> => {
  try {
    const installed = await getInstalledAddons();
    collectInstalledDefinitions(installed, definitions);
  } catch (error) {
    console.warn("Could not read installed addons for food catalog:", error);
  }
};

const mergeEmbeddedDefinitions = (
  definitions: Map<string, UnknownRecord>,
  embedded: unknown,
  overwrite: boolean,
): void => {
  if (!isRecord(embedded)) return;
  for (const [id, addon] of Object.entries(embedded)) {
    if (!isRecord(addon)) continue;
    if (!overwrite && definitions.has(id)) continue;
    definitions.set(id, addon);
  }
};

const loadEmbeddedDefinitions = async (
  definitions: Map<string, UnknownRecord>,
  overwrite: boolean,
): Promise<void> => {
  const embedded = await getInstalledEmbeddedData("nutrition");
  mergeEmbeddedDefinitions(definitions, embedded, overwrite);
};

const loadInstalledDefinitions = async (): Promise<
  Map<string, UnknownRecord>
> => {
  const definitions = new Map<string, UnknownRecord>();
  await loadInstalledAddons(definitions);
  if (definitions.size === 0) {
    try {
      await loadEmbeddedDefinitions(definitions, true);
    } catch (error) {
      console.warn(
        "Could not read nutrition addon data for food catalog:",
        error,
      );
    }
    return definitions;
  }
  try {
    await loadEmbeddedDefinitions(definitions, false);
  } catch {
    // Installed addon definitions are already available.
  }
  return definitions;
};

export const loadAddonFoodCatalog = async (): Promise<AddonFoodCatalog> => {
  const definitions = await loadInstalledDefinitions();
  const catalog = await buildCatalogFromDefinitionMap(definitions);
  setLatestCategories(catalog.categories);
  setLatestCatalogEntries(catalog.entries);
  return catalog;
};

export const loadAddonFoodsForLanguage = async (
  language: string,
): Promise<AddonFoodRecord[]> => {
  const catalog = await loadAddonFoodCatalog();
  const languageIsArabic = language.toLowerCase().startsWith("ar");
  return catalog.entries.map((entry) => ({
    ...entry.record,
    name: languageIsArabic
      ? entry.record.name_ar || entry.record.name_en
      : entry.record.name_en || entry.record.name_ar,
  }));
};

export const extractAddonFoodRecordsFromDefinitionsMap = async (
  definitions: Record<string, unknown> | unknown,
): Promise<AddonFoodRecord[]> => {
  const catalog = await extractAddonFoodCatalogFromDefinitions(definitions);
  return catalog.entries.map((entry) => entry.record);
};

export const findAddonFoodCatalogEntry = (
  catalog: AddonFoodCatalog,
  foodId: string,
): AddonFoodCatalogEntry | undefined => catalog.byId.get(foodId);

export const getAddonFoodDetailsFromCatalog = (
  catalog: AddonFoodCatalog,
  foodId: string,
): AddonFoodRecord["details"] | null =>
  catalog.byId.get(foodId)?.details ?? null;

export const getAddonFoodDetails = async (
  foodId: string,
): Promise<AddonFoodRecord["details"] | null> => {
  const catalog = await loadAddonFoodCatalog();
  return getAddonFoodDetailsFromCatalog(catalog, foodId);
};

export const getAddonFoodSearchInput = (
  details: Pick<
    AddonFoodRecord["details"],
    | "id"
    | "name"
    | "category_id"
    | "name_en"
    | "name_ar"
    | "aliases"
    | "energy"
    | "protein"
    | "carbohydrate"
    | "fat"
    | "image"
    | "item_type"
  >,
): SearchableFoodInput => ({
  id: details.id,
  categoryId: details.category_id ?? 0,
  name_en: details.name_en ?? details.name ?? "",
  name_ar: details.name_ar ?? details.name ?? "",
  aliases: details.aliases ?? [],
  energy: details.energy,
  protein: details.protein,
  carbohydrate: details.carbohydrate,
  fat: details.fat,
  image: details.image,
  priority: 4,
  source: "addon",
  itemType: details.item_type,
});

export const resetAddonFoodCategoryRegistry = (): void => {
  latestCategoryCatalog = new Map();
  latestCatalogEntryList = [];
  latestCatalogById = new Map();
};
