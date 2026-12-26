import { FOOD_CATALOG, findFood } from "@/src/mocks/foodCatalog";
import { _queryClient } from "@/src/query/QueryProvider";
import {
  normalizeFoodMealTime,
  resolveVoiceMealTime,
  type FoodMealTime,
} from "@/src/screens/addMeal/selectionUtils";
import type { Food as MealFood, MealTime } from "@/src/screens/home/types";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { getInstalledEmbeddedData } from "@/src/utils/addonManager";
import {
  deleteMealById,
  fetchFoodSearch,
  fetchMeals,
  insertMeal,
} from "@/src/utils/services";
import { normalizeSearchText } from "@/src/utils/foodSearchEngine";
import {
  getUsdaFoodDetails,
  hydrateLocalFoodDetails,
  localizeFoodDisplayName,
  searchAllFoods,
} from "@/src/utils/usdaDatabase";
import type { FoodItem, FoodMeasurement } from "@/src/utils/voiceMatcher";
import {
  computeVoiceItemMultiplier,
  detectPreparationCueSuggestions,
  getQuickOptionsForUnit,
  mapMeasurementTypeToVoiceUnit,
  matchFoodPortion,
  parseVoiceFollowUpEdit,
  parseVoiceMealTranscript,
  withVoiceFoodParts,
  type VoiceDetectedMealSlot,
  type VoiceHiddenCalorieSuggestion,
  type VoiceParsedAlternative,
  type VoiceParsedItem,
  type VoiceParseResult,
  type VoiceRepeatMealRequest,
} from "@/src/utils/voiceMealParser";

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const getFiniteNumber = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const MAX_VOICE_ADDON_FOODS = 500;
const MAX_ENRICHMENT_SEGMENTS = 4;
const MAX_SEARCH_RESULTS_PER_SEGMENT = 3;
type FoodSearchResult = Awaited<ReturnType<typeof fetchFoodSearch>>["data"][number];

const pickNonEmptyString = (candidates: unknown[]): string | undefined =>
  candidates.find(
    (candidate): candidate is string =>
      typeof candidate === "string" && candidate.trim().length > 0,
  );

const parseMeasurement = (entry: unknown): FoodMeasurement | undefined => {
  if (!isRecord(entry)) return undefined;
  const unit = getFiniteNumber(entry.unit);
  if (unit <= 0) return undefined;

  const description = parseMeasurementDescription(entry);
  if (!description) return undefined;

  return {
    id: getOptionalString(entry.id),
    type: getOptionalString(entry.type) ?? "serving",
    unit,
    description,
    description_en: getOptionalString(entry.description_en),
    description_ar: getOptionalString(entry.description_ar),
  };
};

const parseMeasurementDescription = (
  entry: Record<string, unknown>,
): string | undefined =>
  pickNonEmptyString([
    entry.description,
    entry.description_en,
    entry.description_ar,
    entry.type,
  ]);

const getOptionalString = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined;

const parseMeasurements = (raw: unknown): FoodMeasurement[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  const measurements = raw
    .map(parseMeasurement)
    .filter((entry): entry is FoodMeasurement => Boolean(entry));
  return measurements.length > 0 ? measurements : undefined;
};

const resolveAddonFoodId = (
  value: Record<string, unknown>,
  addonId: string,
  index: number,
): string =>
  typeof value.id === "string" || typeof value.id === "number"
    ? String(value.id)
    : `${addonId}_${index}`;

const parseAliases = (value: unknown): string[] | undefined => {
  if (!Array.isArray(value)) return undefined;
  const aliases = Array.from(
    new Set(
      value
        .filter((alias): alias is string => typeof alias === "string")
        .map((alias) => alias.trim())
        .filter(Boolean),
    ),
  );
  return aliases.length > 0 ? aliases : undefined;
};

export const buildBaseFoods = (language: string): FoodItem[] =>
  withVoiceFoodParts(
    FOOD_CATALOG.map((food) => {
      const aliases = parseAliases(food.aliases);
      return {
        id: food.id,
        name: localizeFoodDisplayName(food, language),
        name_en: food.name_en ?? food.name,
        name_ar: food.name_ar ?? food.name,
        calories: food.energy,
        protein: food.protein,
        carbs: food.carbohydrate,
        fat: food.fat,
        ...(aliases ? { aliases } : {}),
        ...(food.measurements?.length ? { measurements: food.measurements } : {}),
      };
    }),
  );

const parseAddonFoodEntry = (
  addonId: string,
  value: unknown,
  index: number,
  language: string,
): FoodItem | null => {
  if (!isRecord(value)) return null;
  const nameEn = pickNonEmptyString([
    value.name_en,
    value.name,
    value.foodName,
    value.title,
  ]);
  const nameAr = pickNonEmptyString([
    value.name_ar,
    value.name,
    value.foodName,
    value.title,
  ]);
  const fallbackName = nameEn ?? nameAr;
  if (!fallbackName) return null;

  const measurements = parseMeasurements(value.measurements);
  const aliases = parseAliases(value.aliases);
  return {
    id: resolveAddonFoodId(value, addonId, index),
    name: localizeFoodDisplayName(
      { name: fallbackName, name_en: nameEn, name_ar: nameAr },
      language,
    ),
    name_en: nameEn ?? fallbackName,
    name_ar: nameAr ?? fallbackName,
    calories: getFiniteNumber(value.calories ?? value.energy),
    protein: getFiniteNumber(value.protein),
    carbs: getFiniteNumber(value.carbs ?? value.carbohydrate),
    fat: getFiniteNumber(value.fat),
    ...(aliases ? { aliases } : {}),
    ...(measurements ? { measurements } : {}),
  };
};

export const loadAddonFoods = async (language: string): Promise<FoodItem[]> => {
  const addons = await getInstalledEmbeddedData("nutrition");
  const foods: FoodItem[] = [];

  for (const [id, addon] of Object.entries(addons)) {
    if (foods.length >= MAX_VOICE_ADDON_FOODS) {
      console.warn(
        `Voice food candidates capped at ${MAX_VOICE_ADDON_FOODS} addon foods.`,
      );
      break;
    }
    try {
      const addonItems = addon.config.foods;
      if (!Array.isArray(addonItems)) continue;
      const availableSlots = MAX_VOICE_ADDON_FOODS - foods.length;
      addonItems
        .slice(0, availableSlots)
        .forEach((value: unknown, index: number) => {
          const parsed = parseAddonFoodEntry(id, value, index, language);
          if (parsed) foods.push(parsed);
        });
      if (addonItems.length > availableSlots) {
        console.warn(
          `Voice food candidates capped at ${MAX_VOICE_ADDON_FOODS} addon foods.`,
        );
        break;
      }
    } catch (error) {
      console.warn(`Could not read nutrition data from addon ${id}:`, error);
    }
  }
  return foods;
};

const normalizeEnrichmentSegments = (
  segments: readonly string[],
): string[] => {
  const uniqueSegments: string[] = [];
  const seenSegments = new Set<string>();
  for (const segment of segments) {
    const normalized = normalizeUniqueSegment(segment, seenSegments);
    if (!normalized) continue;
    uniqueSegments.push(normalized);
    if (uniqueSegments.length === MAX_ENRICHMENT_SEGMENTS) break;
  }
  return uniqueSegments;
};

const normalizeUniqueSegment = (
  segment: string,
  seenSegments: Set<string>,
): string | undefined => {
  if (typeof segment !== "string") return undefined;
  const trimmed = segment.trim();
  if (!trimmed) return undefined;
  const key = normalizeSearchText(trimmed);
  if (!key || seenSegments.has(key)) return undefined;
  seenSegments.add(key);
  return trimmed;
};

const toEnrichmentCandidate = (entry: FoodSearchResult): FoodItem | null => {
  if (!isValidEnrichmentResult(entry)) return null;
  const aliases = parseAliases(entry.aliases);
  return {
    id: entry.id.trim(),
    name: entry.name,
    name_en: entry.name_en,
    name_ar: entry.name_ar,
    ...(aliases ? { aliases } : {}),
    searchMetadata: entry.searchMetadata,
    calories: getFiniteNumber(entry.energy),
    protein: getFiniteNumber(entry.protein),
    carbs: getFiniteNumber(entry.carbohydrate),
    fat: getFiniteNumber(entry.fat),
  };
};

const isValidEnrichmentResult = (entry: FoodSearchResult): boolean =>
  typeof entry.id === "string" &&
  entry.id.trim().length > 0 &&
  typeof entry.name === "string" &&
  entry.name.trim().length > 0;

export const enrichCatalogWithUsda = async (
  baseCatalog: FoodItem[],
  segments: readonly string[] | VoiceParseResult,
  language: string,
  mealTime?: string,
): Promise<FoodItem[]> => {
  const rawSegments = Array.isArray(segments)
    ? segments
    : (segments as VoiceParseResult).unmatched_segments;
  if (rawSegments.length === 0) {
    return baseCatalog;
  }

  const uniqueSegments = normalizeEnrichmentSegments(rawSegments);
  if (uniqueSegments.length === 0) return baseCatalog;

  const additions = (
    await Promise.all(
      uniqueSegments.map(async (segment) => {
        try {
          const response = await fetchFoodSearch({
            searchTerm: segment,
            page: 1,
            pageSize: MAX_SEARCH_RESULTS_PER_SEGMENT,
            language,
            ...(mealTime ? { mealTime } : {}),
          });
          return (response.data ?? []).flatMap((entry) => {
            const candidate = toEnrichmentCandidate(entry);
            return candidate ? [candidate] : [];
          });
        } catch (error) {
          console.warn(
            `Voice food search enrichment failed for "${segment}".`,
            error,
          );
          return [];
        }
      }),
    )
  ).flat();

  return mergeVoiceCatalogCandidates(baseCatalog, additions);
};

const mergeAliases = (
  ...aliasLists: (readonly string[] | undefined)[]
): string[] =>
  Array.from(
    new Set(
      aliasLists
        .flatMap((aliases) => aliases ?? [])
        .map((alias) => alias.trim())
        .filter(Boolean),
    ),
  );

const mergeVoiceCatalogCandidates = (
  baseCatalog: FoodItem[],
  additions: readonly FoodItem[],
): FoodItem[] => {
  if (additions.length === 0) return baseCatalog;
  const candidates = new Map(baseCatalog.map((food) => [food.id, food]));
  let changed = false;

  for (const candidate of additions) {
    const existing = candidates.get(candidate.id);
    if (!existing) {
      candidates.set(candidate.id, candidate);
      changed = true;
      continue;
    }
    const mergedCandidate = mergeExistingCatalogFood(existing, candidate);
    if (!mergedCandidate) continue;
    candidates.set(candidate.id, mergedCandidate);
    changed = true;
  }

  return changed ? Array.from(candidates.values()) : baseCatalog;
};

const mergeExistingCatalogFood = (
  existing: FoodItem,
  candidate: FoodItem,
): FoodItem | undefined => {
  const aliases = mergeAliases(existing.aliases, candidate.aliases);
  const preferCandidateMetadata = shouldPreferCandidateMetadata(
    existing.searchMetadata,
    candidate.searchMetadata,
  );
  const aliasesChanged = aliases.length !== (existing.aliases?.length ?? 0);
  if (!aliasesChanged && !preferCandidateMetadata) return undefined;

  return {
    ...existing,
    ...(aliases.length > 0 ? { aliases } : {}),
    ...(preferCandidateMetadata
      ? { searchMetadata: candidate.searchMetadata }
      : {}),
  };
};

const shouldPreferCandidateMetadata = (
  existing: FoodItem["searchMetadata"],
  candidate: FoodItem["searchMetadata"],
): boolean => {
  const candidateRank = candidate?.rank;
  if (candidateRank === undefined) return false;
  const existingRank = existing?.rank;
  if (existingRank === undefined || candidateRank < existingRank) return true;
  return (
    candidateRank === existingRank &&
    candidate?.fromHistory === true &&
    existing?.fromHistory !== true
  );
};

const hasUsableMeasurements = (
  measurements: readonly FoodMeasurement[] | undefined,
): measurements is readonly FoodMeasurement[] =>
  Boolean(measurements && measurements.length > 0);

const readHydratedMeasurements = async (
  hydrate: () => Promise<{ measurements?: readonly FoodMeasurement[] } | null>,
): Promise<readonly FoodMeasurement[] | undefined> => {
  try {
    const details = await hydrate();
    return hasUsableMeasurements(details?.measurements)
      ? details.measurements
      : undefined;
  } catch {
    return undefined;
  }
};

const hydrateUsdaMeasurements = async (
  foodId: string,
): Promise<readonly FoodMeasurement[] | undefined> => {
  if (typeof getUsdaFoodDetails !== "function") return undefined;
  return readHydratedMeasurements(() => getUsdaFoodDetails(foodId));
};

const hydrateLocalMeasurements = async (
  foodId: string,
): Promise<readonly FoodMeasurement[] | undefined> => {
  if (
    typeof hydrateLocalFoodDetails !== "function" ||
    typeof findFood !== "function"
  ) {
    return undefined;
  }
  const localDetails = findFood(foodId);
  if (!localDetails) return undefined;
  return readHydratedMeasurements(() =>
    hydrateLocalFoodDetails(localDetails),
  );
};

const hydrateSingleFoodMeasurements = (
  food: FoodItem,
): Promise<readonly FoodMeasurement[] | undefined> => {
  if (food.id.startsWith("usda-")) return hydrateUsdaMeasurements(food.id);
  if (food.id.startsWith("local-")) return hydrateLocalMeasurements(food.id);
  return Promise.resolve(undefined);
};

const hasSufficientMeasurements = (food: FoodItem): boolean =>
  food.measurements !== undefined &&
  (isUsdaFood(food.id)
    ? food.measurements.length > 0
    : isLocalFood(food.id) && food.measurements.length > 2);

const isUsdaFood = (foodId: string): boolean => foodId.startsWith("usda-");

const isLocalFood = (foodId: string): boolean => foodId.startsWith("local-");

const isHydratableFoodId = (id: string | null): id is string =>
  Boolean(id && (isUsdaFood(id) || isLocalFood(id)));

const getMeasurementHydrationTargets = (
  parsed: VoiceParseResult,
): string[] =>
  Array.from(
    new Set(
      parsed.items
        .map((item) => item.matched_meal_id)
        .filter(isHydratableFoodId),
    ),
  ).slice(0, 8);

const hydrateCatalogMeasurements = async (
  catalog: readonly FoodItem[],
  targetIds: readonly string[],
): Promise<Map<string, readonly FoodMeasurement[]>> => {
  const hydrated = new Map<string, readonly FoodMeasurement[]>();
  await Promise.all(
    targetIds.map(async (id) => {
      const food = catalog.find((entry) => entry.id === id);
      if (!food || hasSufficientMeasurements(food)) return;
      const measurements = await hydrateSingleFoodMeasurements(food);
      if (hasUsableMeasurements(measurements)) hydrated.set(id, measurements);
    }),
  );
  return hydrated;
};

const applyHydratedCatalogMeasurements = (
  catalog: FoodItem[],
  hydrated: ReadonlyMap<string, readonly FoodMeasurement[]>,
): FoodItem[] =>
  catalog.map((food) => {
    const measurements = hydrated.get(food.id);
    return measurements ? { ...food, measurements } : food;
  });

const hydrateMatchedFoodMeasurements = async (
  catalog: FoodItem[],
  parsed: VoiceParseResult,
): Promise<{ catalog: FoodItem[]; didHydrate: boolean }> => {
  const targetIds = getMeasurementHydrationTargets(parsed);
  if (targetIds.length === 0) return { catalog, didHydrate: false };
  const hydratedMap = await hydrateCatalogMeasurements(catalog, targetIds);
  if (hydratedMap.size === 0) {
    return { catalog, didHydrate: false };
  }

  return {
    didHydrate: true,
    catalog: applyHydratedCatalogMeasurements(catalog, hydratedMap),
  };
};

const formatDateYmd = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const REPEAT_SLOT_PRIORITY: readonly VoiceDetectedMealSlot[] = [
  "breakfast",
  "lunch",
  "dinner",
  "snack",
  "quick_meal",
  "pre_workout",
  "post_workout",
  "drink",
];

type MealFoodWithHistoryMeta = MealFood & {
  fat?: number;
  loggedDay?: string;
  loggedAt?: string;
  consumedAt?: string;
  measurements?: readonly FoodMeasurement[];
};

const hydrateHistoryFood = async (food: FoodItem): Promise<FoodItem> => {
  if (food.measurements && food.measurements.length > 2) return food;
  const measurements = await hydrateSingleFoodMeasurements(food);
  return hasUsableMeasurements(measurements)
    ? { ...food, measurements }
    : food;
};

const buildHistoryFallbackFood = (
  mealFood: MealFoodWithHistoryMeta,
  language: string,
): FoodItem => {
  const localFood =
    typeof findFood === "function" ? findFood(mealFood.id) : undefined;
  const measurements = mealFood.measurements?.length
    ? mealFood.measurements
    : localFood?.measurements;
  return {
    id: mealFood.id,
    name: localizeFoodDisplayName(mealFood, language),
    name_en: mealFood.name_en ?? mealFood.name ?? mealFood.foodName,
    name_ar: mealFood.name_ar ?? mealFood.name ?? mealFood.foodName,
    calories: getFiniteNumber(mealFood.energy),
    protein: getFiniteNumber(mealFood.protein),
    carbs: getFiniteNumber(mealFood.carbohydrate),
    fat: getFiniteNumber(mealFood.fat ?? mealFood.total_fat),
    ...(measurements?.length ? { measurements } : {}),
  };
};

const toHistoryParsedItem = (
  mealFood: MealFoodWithHistoryMeta,
  food: FoodItem,
): VoiceParsedItem => {
  const multiplier = getFiniteNumber(mealFood.multiplier) || 1;
  return {
    raw_name: food.name,
    matched_meal_id: food.id,
    quantity: Math.max(1, Math.round(multiplier * 100)),
    unit: "gram",
    is_default_quantity: false,
    confidence: 0.9,
    quick_options: getQuickOptionsForUnit("gram"),
    alternatives: [],
    matched_food: food,
    was_self_corrected: false,
    needs_verification: true,
  };
};

const mapHistoryMealFoodToParsedItem = async (
  mf: MealFoodWithHistoryMeta,
  language: string,
  catalog: readonly FoodItem[],
): Promise<VoiceParsedItem> => {
  const catalogFood = catalog.find((entry) => entry.id === mf.id);
  const food = catalogFood ?? buildHistoryFallbackFood(mf, language);
  return toHistoryParsedItem(mf, await hydrateHistoryFood(food));
};

export const resolveRepeatMealItems = async (
  repeatRequest: VoiceRepeatMealRequest,
  language: string,
  catalog: readonly FoodItem[],
  referenceDate: Date = new Date(),
): Promise<{
  items: VoiceParsedItem[];
  detectedMealTime: VoiceDetectedMealSlot;
} | null> => {
  if (typeof fetchMeals !== "function") return null;

  const mealsByTime = await loadRepeatMealWindow(repeatRequest, referenceDate);
  if (!mealsByTime) return null;
  const chosenSlot = chooseRepeatMealSlot(repeatRequest.mealTime, mealsByTime);

  if (!chosenSlot) return null;
  const rawEntries = (mealsByTime[chosenSlot as MealTime] ??
    []) as MealFoodWithHistoryMeta[];
  if (rawEntries.length === 0) return null;

  const dayEntries = selectMostRecentMealDay(rawEntries);

  const items = await Promise.all(
    dayEntries
      .slice(0, 10)
      .map((entry) => mapHistoryMealFoodToParsedItem(entry, language, catalog)),
  );

  return items.length > 0 ? { items, detectedMealTime: chosenSlot } : null;
};

const loadRepeatMealWindow = async (
  repeatRequest: VoiceRepeatMealRequest,
  referenceDate: Date,
): Promise<Record<MealTime, MealFood[]> | null> => {
  if (typeof fetchMeals !== "function") return null;
  const start = new Date(referenceDate);
  const end = new Date(referenceDate);
  if (repeatRequest.scope === "yesterday") {
    start.setDate(start.getDate() - 1);
    end.setDate(end.getDate() - 1);
  } else {
    start.setDate(start.getDate() - 14);
  }
  try {
    return await fetchMeals({
      startDate: formatDateYmd(start),
      endDate: formatDateYmd(end),
    });
  } catch {
    return null;
  }
};

const getLatestMealTimestamp = (
  entries: readonly MealFoodWithHistoryMeta[],
): number =>
  entries.reduce((latest, entry) => {
    const timestamp = Date.parse(
      entry.consumedAt ?? entry.loggedAt ?? entry.loggedDay ?? "",
    );
    return Number.isFinite(timestamp) ? Math.max(latest, timestamp) : latest;
  }, 0);

const chooseRepeatMealSlot = (
  requestedSlot: VoiceDetectedMealSlot | undefined,
  mealsByTime: Record<MealTime, MealFood[]>,
): VoiceDetectedMealSlot | undefined => {
  if (requestedSlot && mealsByTime[requestedSlot as MealTime]?.length) {
    return requestedSlot;
  }

  let latestSlot: VoiceDetectedMealSlot | undefined;
  let latestTimestamp = -1;
  for (const slot of REPEAT_SLOT_PRIORITY) {
    const entries = (mealsByTime[slot as MealTime] ??
      []) as MealFoodWithHistoryMeta[];
    if (!entries.length) continue;
    const timestamp = getLatestMealTimestamp(entries);
    if (latestSlot && timestamp <= latestTimestamp) continue;
    latestTimestamp = timestamp;
    latestSlot = slot;
  }
  return latestSlot;
};

const selectMostRecentMealDay = (
  entries: readonly MealFoodWithHistoryMeta[],
): MealFoodWithHistoryMeta[] => {
  const latestDay = entries.reduce(
    (latest, entry) =>
      entry.loggedDay && entry.loggedDay > latest ? entry.loggedDay : latest,
    "",
  );
  return latestDay
    ? entries.filter((entry) => !entry.loggedDay || entry.loggedDay === latestDay)
    : [...entries];
};

const COMPANION_SEARCH_QUERY_OVERRIDE: Readonly<Record<string, string>> = {
  sugar: "granulated sugar",
  "cooking oil": "olive oil",
  "salad dressing": "olive oil",
};

const isFalsePositiveCompanionEntry = (
  companionQuery: string,
  entryName: string,
): boolean => {
  const queryNorm = companionQuery.toLowerCase().trim();
  const nameNorm = entryName.toLowerCase();
  if (queryNorm === "sugar") {
    return /sugar-apple|sweetsop|custard|apple|pea|corn|cane|cookie|cake|cereal|pudding/i.test(
      nameNorm,
    );
  }
  if (queryNorm.includes("oil") || queryNorm === "cooking oil") {
    return /tuna|sardine|anchov|salmon|mayonnaise|chips|potato/i.test(nameNorm);
  }
  return false;
};

export const resolveHiddenCalorieSuggestions = async (
  items: readonly VoiceParsedItem[],
  catalog: readonly FoodItem[],
  rawTranscript: string,
  language: string,
): Promise<VoiceHiddenCalorieSuggestion[]> => {
  const pendingRules = detectPreparationCueSuggestions(items, rawTranscript);
  const suggestions: VoiceHiddenCalorieSuggestion[] = [];
  for (const rule of pendingRules) {
    const suggestion = await resolveHiddenCalorieSuggestion(rule, catalog, language);
    if (suggestion) suggestions.push(suggestion);
  }
  return suggestions;
};

const searchCompanionFood = async (
  companionQuery: string,
  catalog: readonly FoodItem[],
  language: string,
): Promise<FoodItem | null> => {
  const localMatch =
    parseVoiceMealTranscript(companionQuery, catalog, language).items[0]
      ?.matched_food;
  if (localMatch || typeof searchAllFoods !== "function") return localMatch ?? null;

  const searchTerm =
    COMPANION_SEARCH_QUERY_OVERRIDE[companionQuery.toLowerCase()] ??
    companionQuery;
  try {
    const searchRes = await searchAllFoods({ searchTerm, pageSize: 6, language });
    const top =
      searchRes.data?.find(
        (entry) =>
          !isFalsePositiveCompanionEntry(
            companionQuery,
            `${entry.name_en ?? ""} ${entry.name_ar ?? ""}`,
          ),
      ) ?? searchRes.data?.[0];
    if (!top) return null;
    return {
      id: String(top.id),
      name: localizeFoodDisplayName(top, language),
      name_en: top.name_en,
      name_ar: top.name_ar,
      calories: getFiniteNumber(top.energy),
      protein: getFiniteNumber(top.protein),
      carbs: getFiniteNumber(top.carbohydrate),
      fat: getFiniteNumber(top.fat),
    };
  } catch {
    return null;
  }
};

const resolveHiddenCalorieSuggestion = async (
  rule: ReturnType<typeof detectPreparationCueSuggestions>[number],
  catalog: readonly FoodItem[],
  language: string,
): Promise<VoiceHiddenCalorieSuggestion | null> => {
  const food = await searchCompanionFood(rule.companionQuery, catalog, language);
  if (!food) return null;
  const hydratedFood = await hydrateHistoryFood(food);
  const portionMatch = matchFoodPortion(hydratedFood, {
    quantity: rule.defaultQuantity,
    unit: rule.defaultUnit,
    hasExplicitUnit: true,
    isSizeModifier: false,
    foodTokens: [],
    hadLeadingQuantity: false,
    hadTrailingQuantity: false,
  });
  const { quantity, unit } = getSafeCompanionPortion(rule, portionMatch);
  return {
    id: rule.id,
    labelKey: rule.labelKey,
    food: hydratedFood,
    quantity,
    unit,
  };
};

const getSafeCompanionPortion = (
  rule: ReturnType<typeof detectPreparationCueSuggestions>[number],
  portionMatch: ReturnType<typeof matchFoodPortion>,
): { quantity: number; unit: VoiceHiddenCalorieSuggestion["unit"] } => {
  if (portionMatch.portion) {
    return {
      quantity: rule.defaultQuantity,
      unit: portionMatch.resolvedUnit ?? rule.defaultUnit,
    };
  }
  const fallbackQuantity = getFallbackCompanionQuantity(rule);
  const isSmallVolumeUnit =
    rule.defaultUnit === "tablespoon" || rule.defaultUnit === "teaspoon";
  return {
    quantity: fallbackQuantity,
    unit: isSmallVolumeUnit ? "gram" : rule.defaultUnit,
  };
};

const getFallbackCompanionQuantity = (
  rule: ReturnType<typeof detectPreparationCueSuggestions>[number],
): number => {
  if (rule.defaultUnit === "tablespoon") return 14;
  if (rule.defaultUnit === "teaspoon") return 4;
  return rule.defaultQuantity;
};

export const parseTranscriptWithCatalog = async (
  rawText: string,
  language: string,
): Promise<VoiceParseResult> => {
  const localCatalog = mergeVoiceCatalogCandidates(
    buildBaseFoods(language),
    await loadAddonFoods(language),
  );
  const initial = parseVoiceMealTranscript(rawText, localCatalog, language);

  if (initial.repeat_meal_request) {
    const repeated = await resolveRepeatMealItems(
      initial.repeat_meal_request,
      language,
      localCatalog,
    );
    if (repeated) {
      const hiddenSuggestions = await resolveHiddenCalorieSuggestions(
        repeated.items,
        localCatalog,
        rawText,
        language,
      );
      return {
        ...initial,
        items: repeated.items,
        unmatched_segments: [],
        status: "ready_for_review",
        detected_meal_time:
          initial.detected_meal_time ?? repeated.detectedMealTime,
        ...(hiddenSuggestions.length > 0
          ? { hidden_suggestions: hiddenSuggestions }
          : {}),
      };
    }
  }

  const enrichedCatalog = await enrichCatalogWithUsda(
    localCatalog,
    initial,
    language,
    initial.detected_meal_time,
  );
  const enrichedResult =
    enrichedCatalog !== localCatalog
      ? parseVoiceMealTranscript(rawText, enrichedCatalog, language)
      : initial;

  const { catalog: hydratedCatalog, didHydrate } =
    await hydrateMatchedFoodMeasurements(enrichedCatalog, enrichedResult);
  const finalResult = didHydrate
    ? parseVoiceMealTranscript(rawText, hydratedCatalog, language)
    : enrichedResult;

  const hiddenSuggestions = await resolveHiddenCalorieSuggestions(
    finalResult.items,
    hydratedCatalog,
    rawText,
    language,
  );

  return hiddenSuggestions.length > 0
    ? { ...finalResult, hidden_suggestions: hiddenSuggestions }
    : finalResult;
};

export const applyFollowUpWithCatalog = async (
  commandText: string,
  currentItems: readonly VoiceParsedItem[],
  language: string,
): Promise<{
  items: VoiceParsedItem[];
  action: "added" | "removed" | "none";
  detectedMealTime?: VoiceDetectedMealSlot;
  hiddenSuggestions: VoiceHiddenCalorieSuggestion[];
}> => {
  const localCatalog = mergeVoiceCatalogCandidates(
    buildBaseFoods(language),
    await loadAddonFoods(language),
  );
  const preliminary = parseVoiceFollowUpEdit(
    commandText,
    currentItems,
    localCatalog,
    language,
  );

  const { result, catalog } = await enrichFollowUpResult(
    commandText,
    currentItems,
    language,
    localCatalog,
    preliminary,
  );
  const hydratedItems = await hydrateFollowUpItems(result.items);

  const hiddenSuggestions = await resolveHiddenCalorieSuggestions(
    hydratedItems,
    catalog,
    commandText,
    language,
  );

  return {
    items: hydratedItems,
    action: result.action,
    detectedMealTime: result.detectedMealTime,
    hiddenSuggestions,
  };
};

const buildFollowUpEnrichmentHints = (
  commandText: string,
  items: readonly VoiceParsedItem[],
): string[] => {
  const unmatched = items
    .filter((item) => item.matched_meal_id === null)
    .map((item) => item.raw_name);
  const queryWords = commandText
    .trim()
    .split(/\s+/)
    .filter((token) => token.length >= 2)
    .slice(-2)
    .join(" ");
  return queryWords ? [...unmatched, queryWords] : unmatched;
};

const enrichFollowUpResult = async (
  commandText: string,
  currentItems: readonly VoiceParsedItem[],
  language: string,
  baseCatalog: FoodItem[],
  preliminary: ReturnType<typeof parseVoiceFollowUpEdit>,
): Promise<{
  result: ReturnType<typeof parseVoiceFollowUpEdit>;
  catalog: FoodItem[];
}> => {
  const hasUnmatchedItems = preliminary.items.some(
    (item) => item.matched_meal_id === null,
  );
  if (!hasUnmatchedItems && preliminary.action !== "none") {
    return { result: preliminary, catalog: baseCatalog };
  }

  const hints = buildFollowUpEnrichmentHints(commandText, preliminary.items);
  const enrichedCatalog = await enrichCatalogWithUsda(
    baseCatalog,
    hints,
    language,
    preliminary.detectedMealTime,
  );
  if (enrichedCatalog === baseCatalog) {
    return { result: preliminary, catalog: baseCatalog };
  }
  return {
    result: parseVoiceFollowUpEdit(
      commandText,
      currentItems,
      enrichedCatalog,
      language,
    ),
    catalog: enrichedCatalog,
  };
};

const hydrateFollowUpItems = async (
  items: readonly VoiceParsedItem[],
): Promise<VoiceParsedItem[]> =>
  Promise.all(
    items.map(async (item) => {
      const food = item.matched_food;
      if (!food || hasSufficientMeasurements(food)) return item;
      const measurements = await hydrateSingleFoodMeasurements(food);
      return hasUsableMeasurements(measurements)
        ? { ...item, matched_food: { ...food, measurements } }
        : item;
    }),
  );

export const buildPortionSwitchedItem = (
  item: VoiceParsedItem,
  measurement: FoodMeasurement,
): VoiceParsedItem => {
  const prevMultiplier = computeVoiceItemMultiplier(item);
  const prevGrams = prevMultiplier * 100;
  const nextUnit = mapMeasurementTypeToVoiceUnit(measurement.type);
  const nextQuantity =
    nextUnit === "gram"
      ? Math.max(1, Math.round(prevGrams))
      : Math.max(
          0.5,
          Math.round((prevGrams / Math.max(1, measurement.unit)) * 2) / 2,
        );

  return {
    ...item,
    quantity: nextQuantity,
    unit: nextUnit,
    matched_portion: measurement,
    raw_unit_text: measurement.description,
    quick_options: getQuickOptionsForUnit(nextUnit),
    is_default_quantity: false,
    needs_verification: false,
  };
};

export const buildSuggestionParsedItem = (
  suggestion: VoiceHiddenCalorieSuggestion,
): VoiceParsedItem => {
  const portionMatch = matchFoodPortion(suggestion.food, {
    quantity: suggestion.quantity,
    unit: suggestion.unit,
    hasExplicitUnit: true,
    isSizeModifier: false,
    foodTokens: [],
    hadLeadingQuantity: false,
    hadTrailingQuantity: false,
  });

  return {
    raw_name: suggestion.food.name,
    matched_meal_id: suggestion.food.id,
    quantity: suggestion.quantity,
    unit: portionMatch.resolvedUnit ?? suggestion.unit,
    is_default_quantity: false,
    confidence: 0.9,
    quick_options: getQuickOptionsForUnit(
      portionMatch.resolvedUnit ?? suggestion.unit,
    ),
    alternatives: [],
    matched_food: suggestion.food,
    ...(portionMatch.portion ? { matched_portion: portionMatch.portion } : {}),
    was_self_corrected: false,
    needs_verification: false,
  };
};

export const resolveAlternativeFoodItem = (
  alternative: VoiceParsedAlternative,
  language: string,
): FoodItem => ({
  id: alternative.id,
  name: localizeFoodDisplayName(alternative, language),
  name_en: alternative.name_en ?? alternative.name,
  name_ar: alternative.name_ar ?? alternative.name,
  calories: alternative.calories,
  protein: alternative.protein,
  carbs: alternative.carbs,
  fat: alternative.fat,
  ...(alternative.measurements?.length
    ? { measurements: alternative.measurements }
    : {}),
});

export const invalidateNutritionQueries = async (): Promise<void> => {
  await Promise.all([
    _queryClient.invalidateQueries({ queryKey: ["meals"] }),
    _queryClient.invalidateQueries({ queryKey: ["summary"] }),
    _queryClient.invalidateQueries({ queryKey: ["aiRecommendation"] }),
    _queryClient.invalidateQueries({ queryKey: ["food", "preSearch"] }),
    _queryClient.invalidateQueries({ queryKey: ["food", "search"] }),
  ]);
  useNutritionSystemStore.getState().syncUsageSignals();
};

export interface VoiceSubmitPayload {
  date: Date;
  consumedAt: string;
  timezone?: string;
  utcOffsetMinutes?: number;
}

export type ConfirmVoiceSaveResult =
  | { ok: true; insertedId: string; itemCount: number }
  | { ok: false; kind: "no_matches" | "save_error"; message?: string };

type MatchedVoiceItem = VoiceParsedItem & { matched_food: FoodItem };

interface VoiceMealSaveBucket {
  mealTime: MealTime;
  foods: {
    id: string;
    multiplier: number;
    name: string;
    name_en: string;
    name_ar: string;
    aliases?: string[];
    protein: number;
    carbohydrate: number;
    fat: number;
    energy: number;
  }[];
}

const prepareVoiceMealSaveBuckets = (
  items: readonly MatchedVoiceItem[],
  targetMealTime: MealTime | undefined,
  selectedMealTime: FoodMealTime | undefined,
  date: Date,
): VoiceMealSaveBucket[] => {
  const chosenSlot = selectedMealTime
    ? (normalizeFoodMealTime(selectedMealTime) as MealTime)
    : targetMealTime;
  const defaultMealTime = resolveVoiceMealTime(chosenSlot, date) as MealTime;
  const buckets = new Map<MealTime, VoiceMealSaveBucket["foods"]>();

  for (const item of items) {
    const food = item.matched_food;
    const mealTime = item.meal_slot
      ? (normalizeFoodMealTime(item.meal_slot) as MealTime)
      : defaultMealTime;
    const foods = buckets.get(mealTime) ?? [];
    foods.push({
      id: food.id,
      multiplier: computeVoiceItemMultiplier(item),
      name: food.name_en ?? food.name,
      name_en: food.name_en ?? food.name,
      name_ar: food.name_ar ?? food.name,
      ...(food.aliases ? { aliases: [...food.aliases] } : {}),
      protein: food.protein,
      carbohydrate: food.carbs,
      fat: food.fat,
      energy: food.calories,
    });
    buckets.set(mealTime, foods);
  }

  return Array.from(buckets, ([mealTime, foods]) => ({ mealTime, foods }));
};

export const confirmAndSaveVoiceMeal = async (params: {
  items: VoiceParsedItem[];
  targetMealTime?: MealTime;
  selectedMealTime?: FoodMealTime;
  payload: VoiceSubmitPayload;
  fallbackErrorMessage: string;
}): Promise<ConfirmVoiceSaveResult> => {
  const matchedItems = params.items.filter(
    (item): item is MatchedVoiceItem =>
      Boolean(item.matched_meal_id && item.matched_food),
  );
  if (matchedItems.length === 0) {
    return { ok: false, kind: "no_matches" };
  }

  try {
    const buckets = prepareVoiceMealSaveBuckets(
      matchedItems,
      params.targetMealTime,
      params.selectedMealTime,
      params.payload.date,
    );
    const firstInsertedId = await insertVoiceMealBuckets(buckets, params.payload);
    await invalidateNutritionQueries();
    return {
      ok: true,
      insertedId: firstInsertedId,
      itemCount: matchedItems.length,
    };
  } catch (error) {
    return {
      ok: false,
      kind: "save_error",
      message:
        error instanceof Error ? error.message : params.fallbackErrorMessage,
    };
  }
};

const insertVoiceMealBuckets = async (
  buckets: readonly VoiceMealSaveBucket[],
  payload: VoiceSubmitPayload,
): Promise<string> => {
  let firstInsertedId = "";
  for (const bucket of buckets) {
    const response = await insertMeal({
      foods: bucket.foods,
      mealTime: bucket.mealTime,
      date: payload.date,
      consumedAt: payload.consumedAt,
      timezone: payload.timezone,
      utcOffsetMinutes: payload.utcOffsetMinutes,
    });
    if (!firstInsertedId && response?.payload?.id) {
      firstInsertedId = response.payload.id;
    }
  }
  return firstInsertedId;
};

export const undoSavedVoiceMeal = async (mealId: string): Promise<boolean> => {
  try {
    await deleteMealById(mealId);
    await invalidateNutritionQueries();
    return true;
  } catch {
    return false;
  }
};

const ERROR_MESSAGE_KEYS: Record<string, string> = {
  permission_denied: "voice.permissionMessage",
  https_required: "voice.httpsRequiredMessage",
  no_mic_found: "voice.noMicFoundMessage",
  network: "voice.networkErrorMessage",
  no_speech: "voice.noSpeechMessage",
  no_matches: "voice.noMatchesMessage",
  save_error: "voice.saveError",
  recording_error: "voice.recordingError",
};

export const resolveVoiceErrorMessageKey = (
  errorKind: string | null,
): string => (errorKind && ERROR_MESSAGE_KEYS[errorKind]) || "voice.recordingError";
