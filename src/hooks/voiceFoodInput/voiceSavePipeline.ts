import { FOOD_CATALOG } from "@/src/mocks/foodCatalog";
import { _queryClient } from "@/src/query/QueryProvider";
import { resolveVoiceMealTime } from "@/src/screens/addMeal/selectionUtils";
import type { MealTime } from "@/src/screens/home/types";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { getInstalledEmbeddedData } from "@/src/utils/addonManager";
import { deleteMealById, insertMeal } from "@/src/utils/services";
import {
  localizeFoodDisplayName,
  searchAllFoods,
} from "@/src/utils/usdaDatabase";
import type { FoodItem } from "@/src/utils/voiceMatcher";
import {
  computeVoiceItemMultiplier,
  parseVoiceMealTranscript,
  type VoiceParsedAlternative,
  type VoiceParsedItem,
  type VoiceParseResult,
} from "@/src/utils/voiceMealParser";

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const getFiniteNumber = (value: unknown): number => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

const pickNonEmptyString = (candidates: unknown[]): string | undefined =>
  candidates.find(
    (candidate): candidate is string =>
      typeof candidate === "string" && candidate.trim().length > 0,
  );

export const buildBaseFoods = (language: string): FoodItem[] =>
  FOOD_CATALOG.map((food) => ({
    id: food.id,
    name: localizeFoodDisplayName(food, language),
    name_en: food.name_en ?? food.name,
    name_ar: food.name_ar ?? food.name,
    calories: food.energy,
    protein: food.protein,
    carbs: food.carbohydrate,
    fat: food.fat,
  }));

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
  };
};

export const loadAddonFoods = async (language: string): Promise<FoodItem[]> => {
  const addons = await getInstalledEmbeddedData("nutrition");
  const foods: FoodItem[] = [];

  for (const [id, addon] of Object.entries(addons)) {
    try {
      const addonItems = addon.config.foods;
      if (!Array.isArray(addonItems)) continue;
      addonItems.forEach((value: unknown, index: number) => {
        const parsed = parseAddonFoodEntry(id, value, index, language);
        if (parsed) foods.push(parsed);
      });
    } catch (error) {
      console.warn(`Could not read nutrition data from addon ${id}:`, error);
    }
  }
  return foods;
};

export const enrichCatalogWithUsda = async (
  baseCatalog: FoodItem[],
  initialResult: VoiceParseResult,
  language: string,
): Promise<FoodItem[]> => {
  if (
    initialResult.unmatched_segments.length === 0 ||
    typeof searchAllFoods !== "function"
  ) {
    return baseCatalog;
  }

  const existingIds = new Set(baseCatalog.map((food) => food.id));
  const extras: FoodItem[] = [];

  await Promise.all(
    initialResult.unmatched_segments.slice(0, 4).map(async (segment) => {
      try {
        const response = await searchAllFoods({
          searchTerm: segment,
          pageSize: 3,
          language,
        });
        for (const entry of response.data ?? []) {
          if (existingIds.has(entry.id)) continue;
          existingIds.add(entry.id);
          extras.push({
            id: entry.id,
            name: localizeFoodDisplayName(entry, language),
            name_en: entry.name_en,
            name_ar: entry.name_ar,
            calories: getFiniteNumber(entry.energy),
            protein: getFiniteNumber(entry.protein),
            carbs: getFiniteNumber(entry.carbohydrate),
            fat: getFiniteNumber(entry.fat),
          });
        }
      } catch {
        // Optional enrichment when USDA index is ready
      }
    }),
  );

  return extras.length > 0 ? [...baseCatalog, ...extras] : baseCatalog;
};

export const parseTranscriptWithCatalog = async (
  rawText: string,
  language: string,
): Promise<VoiceParseResult> => {
  const localCatalog = [
    ...buildBaseFoods(language),
    ...(await loadAddonFoods(language)),
  ];
  const initial = parseVoiceMealTranscript(rawText, localCatalog);
  const enrichedCatalog = await enrichCatalogWithUsda(
    localCatalog,
    initial,
    language,
  );
  return enrichedCatalog.length > localCatalog.length
    ? parseVoiceMealTranscript(rawText, enrichedCatalog)
    : initial;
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

export const confirmAndSaveVoiceMeal = async (params: {
  items: VoiceParsedItem[];
  targetMealTime?: MealTime;
  payload: VoiceSubmitPayload;
  fallbackErrorMessage: string;
}): Promise<ConfirmVoiceSaveResult> => {
  const matchedItems = params.items.filter(
    (item): item is VoiceParsedItem & { matched_food: FoodItem } =>
      Boolean(item.matched_meal_id && item.matched_food),
  );
  if (matchedItems.length === 0) {
    return { ok: false, kind: "no_matches" };
  }

  try {
    const resolvedMealTime = resolveVoiceMealTime(
      params.targetMealTime,
      params.payload.date,
    ) as MealTime;
    const response = await insertMeal({
      foods: matchedItems.map((item) => {
        const food = item.matched_food;
        return {
          id: food.id,
          multiplier: computeVoiceItemMultiplier(item),
          name: food.name_en ?? food.name,
          name_en: food.name_en ?? food.name,
          name_ar: food.name_ar ?? food.name,
          protein: food.protein,
          carbohydrate: food.carbs,
          fat: food.fat,
          energy: food.calories,
        };
      }),
      mealTime: resolvedMealTime,
      date: params.payload.date,
      consumedAt: params.payload.consumedAt,
      timezone: params.payload.timezone,
      utcOffsetMinutes: params.payload.utcOffsetMinutes,
    });
    await invalidateNutritionQueries();
    return {
      ok: true,
      insertedId: response?.payload?.id ?? "",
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
