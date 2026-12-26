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

const parseMeasurements = (raw: unknown): FoodMeasurement[] | undefined => {
  if (!Array.isArray(raw)) return undefined;
  const list: FoodMeasurement[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const unit = getFiniteNumber(entry.unit);
    if (unit <= 0) continue;
    const description = pickNonEmptyString([
      entry.description,
      entry.description_en,
      entry.description_ar,
      entry.type,
    ]);
    if (!description) continue;
    list.push({
      id: typeof entry.id === "string" ? entry.id : undefined,
      type: typeof entry.type === "string" ? entry.type : "serving",
      unit,
      description,
      description_en:
        typeof entry.description_en === "string" ? entry.description_en : undefined,
      description_ar:
        typeof entry.description_ar === "string" ? entry.description_ar : undefined,
    });
  }
  return list.length > 0 ? list : undefined;
};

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
    id: String(value.id ?? `${addonId}_${index}`),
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
    if (typeof segment !== "string" || !segment.trim()) continue;
    const key = normalizeSearchText(segment);
    if (!key || seenSegments.has(key)) continue;
    seenSegments.add(key);
    uniqueSegments.push(segment.trim());
    if (uniqueSegments.length >= MAX_ENRICHMENT_SEGMENTS) break;
  }
  return uniqueSegments;
};

const toEnrichmentCandidate = (entry: FoodSearchResult): FoodItem | null => {
  if (
    typeof entry.id !== "string" ||
    !entry.id.trim() ||
    typeof entry.name !== "string" ||
    !entry.name.trim()
  ) {
    return null;
  }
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
    const aliases = mergeAliases(existing.aliases, candidate.aliases);
    const candidateRank = candidate.searchMetadata?.rank;
    const existingRank = existing.searchMetadata?.rank;
    const preferCandidateMetadata =
      candidateRank !== undefined &&
      (existingRank === undefined ||
        candidateRank < existingRank ||
        (candidateRank === existingRank &&
          candidate.searchMetadata?.fromHistory === true &&
          existing.searchMetadata?.fromHistory !== true));
    if (
      aliases.length !== (existing.aliases?.length ?? 0) ||
      preferCandidateMetadata
    ) {
      candidates.set(candidate.id, {
        ...existing,
        ...(aliases.length > 0 ? { aliases } : {}),
        ...(preferCandidateMetadata
          ? { searchMetadata: candidate.searchMetadata }
          : {}),
      });
      changed = true;
    }
  }

  return changed ? Array.from(candidates.values()) : baseCatalog;
};

const hydrateSingleFoodMeasurements = async (
  food: FoodItem,
): Promise<readonly FoodMeasurement[] | undefined> => {
  if (food.id.startsWith("usda-") && typeof getUsdaFoodDetails === "function") {
    try {
      const details = await getUsdaFoodDetails(food.id);
      if (details?.measurements && details.measurements.length > 0) {
        return details.measurements;
      }
    } catch {
      return undefined;
    }
  }
  if (
    food.id.startsWith("local-") &&
    typeof hydrateLocalFoodDetails === "function" &&
    typeof findFood === "function"
  ) {
    const localDetails = findFood(food.id);
    if (!localDetails) return undefined;
    try {
      const hydrated = await hydrateLocalFoodDetails(localDetails);
      if (hydrated.measurements && hydrated.measurements.length > 0) {
        return hydrated.measurements;
      }
    } catch {
      return undefined;
    }
  }
  return undefined;
};

const hydrateMatchedFoodMeasurements = async (
  catalog: FoodItem[],
  parsed: VoiceParseResult,
): Promise<{ catalog: FoodItem[]; didHydrate: boolean }> => {
  const targetIds = Array.from(
    new Set(
      parsed.items
        .map((item) => item.matched_meal_id)
        .filter(
          (id): id is string =>
            Boolean(id && (id.startsWith("usda-") || id.startsWith("local-"))),
        ),
    ),
  ).slice(0, 8);

  if (targetIds.length === 0) {
    return { catalog, didHydrate: false };
  }

  const hydratedMap = new Map<string, readonly FoodMeasurement[]>();
  await Promise.all(
    targetIds.map(async (id) => {
      const existing = catalog.find((food) => food.id === id);
      if (!existing) return;
      if (
        existing.id.startsWith("usda-") &&
        existing.measurements &&
        existing.measurements.length > 0
      ) {
        return;
      }
      if (
        existing.id.startsWith("local-") &&
        existing.measurements &&
        existing.measurements.length > 2
      ) {
        return;
      }
      const measurements = await hydrateSingleFoodMeasurements(existing);
      if (measurements && measurements.length > 0) {
        hydratedMap.set(id, measurements);
      }
    }),
  );

  if (hydratedMap.size === 0) {
    return { catalog, didHydrate: false };
  }

  return {
    didHydrate: true,
    catalog: catalog.map((food) => {
      const measurements = hydratedMap.get(food.id);
      return measurements ? { ...food, measurements } : food;
    }),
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

const mapHistoryMealFoodToParsedItem = async (
  mf: MealFoodWithHistoryMeta,
  language: string,
  catalog: readonly FoodItem[],
): Promise<VoiceParsedItem> => {
  const catalogFood = catalog.find((entry) => entry.id === mf.id);
  const localDetails = typeof findFood === "function" ? findFood(mf.id) : undefined;
  const fallbackFood: FoodItem = catalogFood ?? {
    id: mf.id,
    name: localizeFoodDisplayName(mf, language),
    name_en: mf.name_en ?? mf.name ?? mf.foodName,
    name_ar: mf.name_ar ?? mf.name ?? mf.foodName,
    calories: getFiniteNumber(mf.energy),
    protein: getFiniteNumber(mf.protein),
    carbs: getFiniteNumber(mf.carbohydrate),
    fat: getFiniteNumber(mf.fat ?? mf.total_fat),
    ...(Array.isArray(mf.measurements) && mf.measurements.length > 0
      ? { measurements: mf.measurements }
      : localDetails?.measurements?.length
        ? { measurements: localDetails.measurements }
        : {}),
  };

  let hydratedFood = fallbackFood;
  if (!hydratedFood.measurements || hydratedFood.measurements.length <= 2) {
    const measurements = await hydrateSingleFoodMeasurements(hydratedFood);
    if (measurements && measurements.length > 0) {
      hydratedFood = { ...hydratedFood, measurements };
    }
  }

  const multiplier = getFiniteNumber(mf.multiplier) || 1;
  const grams = Math.max(1, Math.round(multiplier * 100));

  return {
    raw_name: hydratedFood.name,
    matched_meal_id: hydratedFood.id,
    quantity: grams,
    unit: "gram",
    is_default_quantity: false,
    confidence: 0.9,
    quick_options: getQuickOptionsForUnit("gram"),
    alternatives: [],
    matched_food: hydratedFood,
    was_self_corrected: false,
    needs_verification: true,
  };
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

  const start = new Date(referenceDate);
  const end = new Date(referenceDate);
  if (repeatRequest.scope === "yesterday") {
    start.setDate(start.getDate() - 1);
    end.setDate(end.getDate() - 1);
  } else {
    start.setDate(start.getDate() - 14);
  }

  let mealsByTime: Record<MealTime, MealFood[]>;
  try {
    mealsByTime = await fetchMeals({
      startDate: formatDateYmd(start),
      endDate: formatDateYmd(end),
    });
  } catch {
    return null;
  }

  let chosenSlot: VoiceDetectedMealSlot | undefined = repeatRequest.mealTime;
  if (!chosenSlot || (mealsByTime[chosenSlot as MealTime] ?? []).length === 0) {
    let latestTime = -1;
    for (const slot of REPEAT_SLOT_PRIORITY) {
      const entries = (mealsByTime[slot as MealTime] ?? []) as MealFoodWithHistoryMeta[];
      if (entries.length === 0) continue;
      const maxTs = entries.reduce((acc, entry) => {
        const ts = Date.parse(entry.consumedAt ?? entry.loggedAt ?? entry.loggedDay ?? "");
        return Number.isFinite(ts) ? Math.max(acc, ts) : acc;
      }, 0);
      if (!chosenSlot || maxTs > latestTime) {
        latestTime = maxTs;
        chosenSlot = slot;
      }
    }
  }

  if (!chosenSlot) return null;
  const rawEntries = (mealsByTime[chosenSlot as MealTime] ??
    []) as MealFoodWithHistoryMeta[];
  if (rawEntries.length === 0) return null;

  // For multi-day windows ("usual"), take items from the most recent day logged in this slot
  const latestDay = rawEntries.reduce<string>(
    (acc, entry) => (entry.loggedDay && entry.loggedDay > acc ? entry.loggedDay : acc),
    "",
  );
  const dayEntries = latestDay
    ? rawEntries.filter((entry) => !entry.loggedDay || entry.loggedDay === latestDay)
    : rawEntries;

  const items = await Promise.all(
    dayEntries
      .slice(0, 10)
      .map((entry) => mapHistoryMealFoodToParsedItem(entry, language, catalog)),
  );

  return items.length > 0 ? { items, detectedMealTime: chosenSlot } : null;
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
  if (pendingRules.length === 0) return [];

  const resolved: VoiceHiddenCalorieSuggestion[] = [];
  for (const rule of pendingRules) {
    let matchedFood: FoodItem | null =
      parseVoiceMealTranscript(rule.companionQuery, catalog, language).items[0]
        ?.matched_food ?? null;

    if (!matchedFood && typeof searchAllFoods === "function") {
      try {
        const searchTerm =
          COMPANION_SEARCH_QUERY_OVERRIDE[rule.companionQuery.toLowerCase()] ??
          rule.companionQuery;
        const searchRes = await searchAllFoods({
          searchTerm,
          pageSize: 6,
          language,
        });
        const candidates = (searchRes.data ?? []).filter(
          (entry) =>
            !isFalsePositiveCompanionEntry(
              rule.companionQuery,
              `${entry.name_en ?? ""} ${entry.name_ar ?? ""}`,
            ),
        );
        const top = candidates[0] ?? searchRes.data?.[0];
        if (top) {
          matchedFood = {
            id: top.id,
            name: localizeFoodDisplayName(top, language),
            name_en: top.name_en,
            name_ar: top.name_ar,
            calories: getFiniteNumber(top.energy),
            protein: getFiniteNumber(top.protein),
            carbs: getFiniteNumber(top.carbohydrate),
            fat: getFiniteNumber(top.fat),
          };
        }
      } catch {
        // Optional USDA lookup
      }
    }

    if (!matchedFood) continue;

    if (!matchedFood.measurements || matchedFood.measurements.length <= 2) {
      const measurements = await hydrateSingleFoodMeasurements(matchedFood);
      if (measurements && measurements.length > 0) {
        matchedFood = { ...matchedFood, measurements };
      }
    }

    const portionMatch = matchFoodPortion(matchedFood, {
      quantity: rule.defaultQuantity,
      unit: rule.defaultUnit,
      hasExplicitUnit: true,
      isSizeModifier: false,
      foodTokens: [],
      hadLeadingQuantity: false,
      hadTrailingQuantity: false,
    });

    // Guard against unmeasured 100g-default calorie bombs when adding oils/sugar
    const safeQuantity = portionMatch.portion
      ? rule.defaultQuantity
      : rule.defaultUnit === "tablespoon"
        ? 14
        : rule.defaultUnit === "teaspoon"
          ? 4
          : rule.defaultQuantity;
    const safeUnit: VoiceHiddenCalorieSuggestion["unit"] = portionMatch.portion
      ? portionMatch.resolvedUnit ?? rule.defaultUnit
      : rule.defaultUnit === "tablespoon" || rule.defaultUnit === "teaspoon"
        ? "gram"
        : rule.defaultUnit;

    resolved.push({
      id: rule.id,
      labelKey: rule.labelKey,
      food: matchedFood,
      quantity: safeQuantity,
      unit: safeUnit,
    });
  }

  return resolved;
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

  let nextResult = preliminary;
  let activeCatalog = localCatalog;

  const unmatchedNew = preliminary.items.filter((it) => it.matched_meal_id === null);
  if (unmatchedNew.length > 0 || preliminary.action === "none") {
    const queryWords = commandText
      .trim()
      .split(/\s+/)
      .filter((token) => token.length >= 2)
      .slice(-2)
      .join(" ");
    const hints = [
      ...unmatchedNew.map((it) => it.raw_name),
      ...(queryWords ? [queryWords] : []),
    ];
    activeCatalog = await enrichCatalogWithUsda(
      localCatalog,
      hints,
      language,
      preliminary.detectedMealTime,
    );
    if (activeCatalog !== localCatalog) {
      nextResult = parseVoiceFollowUpEdit(
        commandText,
        currentItems,
        activeCatalog,
        language,
      );
    }
  }

  const hydratedItems = await Promise.all(
    nextResult.items.map(async (item) => {
      const food = item.matched_food;
      if (!food) return item;
      if (food.measurements && food.measurements.length > 2) return item;
      const measurements = await hydrateSingleFoodMeasurements(food);
      if (!measurements || measurements.length === 0) return item;
      return {
        ...item,
        matched_food: { ...food, measurements },
      };
    }),
  );

  const hiddenSuggestions = await resolveHiddenCalorieSuggestions(
    hydratedItems,
    activeCatalog,
    commandText,
    language,
  );

  return {
    items: hydratedItems,
    action: nextResult.action,
    detectedMealTime: nextResult.detectedMealTime,
    hiddenSuggestions,
  };
};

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

    let firstInsertedId = "";
    for (const bucket of buckets) {
      const response = await insertMeal({
        foods: bucket.foods,
        mealTime: bucket.mealTime,
        date: params.payload.date,
        consumedAt: params.payload.consumedAt,
        timezone: params.payload.timezone,
        utcOffsetMinutes: params.payload.utcOffsetMinutes,
      });
      if (!firstInsertedId && response?.payload?.id) {
        firstInsertedId = response.payload.id;
      }
    }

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
