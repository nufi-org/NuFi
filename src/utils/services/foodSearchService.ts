import { File, UploadType } from "expo-file-system";
import { Platform } from "react-native";
import { SEARCH_FOOD_BY_IMAGE_API } from "@/src/constants/Api";
import { findFood, type LocalFoodDetails } from "@/src/mocks/foodCatalog";
import { getAddonFoodDetails } from "@/src/utils/addonManager/foodAddonAdapter";
import { MealTime } from "@/src/screens/home/types";
import { queryFoodSearchIndex } from "@/src/utils/foodSearchEngine";
import { getFavorites } from "@/src/utils/favorites";
import type { FoodSearchMetadata } from "@/src/utils/foodSearchEngine";
import { searchFoodHistory } from "@/src/utils/foodSearchHistory";
import { isFoodAllowedForDrinkSearch } from "@/src/utils/nutritionSystem";
import {
  getUsdaCategoryInfo,
  getUsdaFoodDetails,
  hydrateLocalFoodDetails,
  loadUsdaSearchIndex,
  localizeFoodDisplayName,
} from "@/src/utils/usdaDatabase";

export interface Food {
  carbohydrate: number;
  protein: number;
  fat: number;
  energy: number;
  name: string;
  id: string;
  image: string;
  name_en?: string;
  name_ar?: string;
  aliases?: string[];
  searchMetadata?: FoodSearchMetadata;
  categoryId?: number;
  category?: string;
  category_ar?: string;
  fromHistory?: boolean;
  historyTier?: 1 | 2 | 3;
  historyFrequency?: number;
}

export interface PageResponse {
  data: Food[];
  page: number;
  hasNextPage: boolean;
}

interface FoodSearchPageArgs {
  searchTerm: string;
  page: number;
  pageSize?: number;
  language?: string;
  excludedCategoryIds?: number[];
  now?: Date;
  mealTime?: string;
  signal?: AbortSignal;
}

const throwIfAborted = (signal?: AbortSignal): void => {
  if (!signal?.aborted) return;
  const error = new Error("Food search aborted");
  error.name = "AbortError";
  throw error;
};

const resolveSearchPaging = (page: number, pageSize: number) => {
  const effectivePage = Math.max(1, Math.floor(page));
  const effectivePageSize = Math.max(1, Math.min(100, Math.floor(pageSize)));
  return {
    effectivePage,
    effectivePageSize,
    start: (effectivePage - 1) * effectivePageSize,
  };
};

const buildHistoryFoodItem = (
  item: ReturnType<typeof searchFoodHistory>[number],
  rank: number,
): Food => ({
  id: item.food.id,
  name: item.food.name,
  name_en: item.food.name_en,
  name_ar: item.food.name_ar,
  aliases: item.food.aliases,
  searchMetadata: {
    rank,
    fromHistory: true,
    historyTier: item.tier,
    historyFrequency: item.frequency,
  },
  carbohydrate: item.food.carbohydrate,
  protein: item.food.protein,
  fat: item.food.fat,
  energy: item.food.energy,
  image: item.food.image || "",
  categoryId: item.food.categoryId,
  category: item.food.category,
  category_ar: item.food.category_ar,
  fromHistory: true,
  historyTier: item.tier,
  historyFrequency: item.frequency,
});

const buildHistoryFoodSlice = (
  historyMatches: ReturnType<typeof searchFoodHistory>,
  start: number,
  pageSize: number,
): Food[] => {
  if (start >= historyMatches.length) return [];
  return historyMatches
    .slice(start, start + pageSize)
    .map((item, index) => buildHistoryFoodItem(item, start + index));
};

const loadSearchHistoryPage = async ({
  searchTerm,
  language,
  excludedCategoryIds,
  now,
  mealTime,
}: {
  searchTerm: string;
  language?: string;
  excludedCategoryIds?: number[];
  now: Date;
  mealTime?: string;
}) => {
  const index = await loadUsdaSearchIndex();
  const historyMatches = searchTerm.trim()
    ? searchFoodHistory({
        searchTerm,
        now,
        mealTime,
        language,
        excludedCategoryIds,
        catalogIndex: index,
      })
    : [];
  const historyTotal = historyMatches.length;
  const excludedFoodIds =
    historyTotal > 0
      ? new Set(historyMatches.map((item) => item.food.id))
      : undefined;
  return { index, historyMatches, historyTotal, excludedFoodIds };
};

const buildCatalogFoodSlice = (
  data: ReturnType<typeof queryFoodSearchIndex>["data"],
  {
    historyTotal,
    catalogOffset,
    language,
  }: { historyTotal: number; catalogOffset: number; language?: string },
): Food[] =>
  data.map((item, index) => {
    const catInfo = getUsdaCategoryInfo(item.categoryId, language);
    return {
      id: item.id,
      name: localizeFoodDisplayName(item, language),
      name_en: item.name_en,
      name_ar: item.name_ar,
      aliases: item.aliases,
      searchMetadata: {
        rank: historyTotal + catalogOffset + index,
        score: item.score,
        fromHistory: false,
      },
      carbohydrate: item.carbohydrate,
      protein: item.protein,
      fat: item.fat,
      energy: item.energy,
      image: item.image || "",
      categoryId: item.categoryId,
      category: catInfo.name,
      category_ar: catInfo.name_ar,
    };
  });

const buildFavoriteSearchSignals = () => {
  const favorites = getFavorites();
  return {
    favoriteKeys: favorites.map((favorite) => favorite.key),
    favoriteSignals: new Map(
      favorites.map((favorite) => [
        favorite.key,
        { usageCount: favorite.usageCount, lastUsedAtMs: favorite.lastUsedAt },
      ]),
    ),
  };
};

export const fetchFoodSearch = async ({
  searchTerm,
  page,
  pageSize = 20,
  language,
  excludedCategoryIds,
  now,
  mealTime,
  signal,
}: FoodSearchPageArgs): Promise<PageResponse> => {
  throwIfAborted(signal);
  const effectiveNow = now ?? new Date();
  const { effectivePage, effectivePageSize, start } = resolveSearchPaging(
    page,
    pageSize,
  );
  const history = await loadSearchHistoryPage({
    searchTerm,
    language,
    excludedCategoryIds,
    now: effectiveNow,
    mealTime,
  });
  throwIfAborted(signal);
  const historySlice = buildHistoryFoodSlice(
    history.historyMatches,
    start,
    effectivePageSize,
  );
  const catalogOffset = Math.max(0, start - history.historyTotal);
  const catalogLimit = effectivePageSize - historySlice.length;
  const { favoriteKeys, favoriteSignals } = buildFavoriteSearchSignals();
  const catalogResult = queryFoodSearchIndex(history.index, searchTerm, {
    page: 1,
    pageSize: catalogLimit,
    offset: catalogOffset,
    language,
    excludedCategoryIds,
    excludedFoodIds: history.excludedFoodIds,
    filterPredicate:
      mealTime === MealTime.Drink ? isFoodAllowedForDrinkSearch : undefined,
    favoriteKeys,
    favoriteSignals,
  });
  throwIfAborted(signal);
  const catalogSlice = buildCatalogFoodSlice(catalogResult.data, {
    historyTotal: history.historyTotal,
    catalogOffset,
    language,
  });
  const data = [...historySlice, ...catalogSlice];
  const total = history.historyTotal + catalogResult.total;
  return { data, page: effectivePage, hasNextPage: start + data.length < total };
};
export const fetchFoodDetails = async (
  foodId: string,
): Promise<LocalFoodDetails> => {
  const localFood = findFood(foodId);
  if (localFood) {
    return hydrateLocalFoodDetails(localFood);
  }
  const usdaFood = await getUsdaFoodDetails(foodId);
  if (usdaFood) {
    return usdaFood;
  }
  const addonFood = await getAddonFoodDetails(foodId).catch(() => null);
  if (addonFood) {
    return addonFood;
  }
  throw new Error(`Food "${foodId}" is not available in the local catalog.`);
};

/* ---------- البحث عن الطعام بالصورة (تفكيك foods) ---------- */

const parseSearchResponse = (body: string): unknown => {
  try {
    return JSON.parse(body);
  } catch {
    throw new Error("Food analysis returned an invalid response.");
  }
};

const isValidSearchPayload = (payload: unknown): payload is { data: any[] } => {
  if (typeof payload !== "object" || payload === null) return false;
  return "data" in payload && Array.isArray(payload.data);
};

const carbohydrateOf = (food: Record<string, unknown>): number =>
  (food.carbohydrate ?? food.carbonhydrate) as number;

const isFoodRecord = (item: unknown): item is Record<string, unknown> => {
  if (typeof item !== "object" || item === null) return false;
  return "id" in item && "name" in item;
};

const REQUIRED_FOOD_STRING_FIELDS = ["id", "name", "image"] as const;
const REQUIRED_FOOD_NUMBER_FIELDS = ["protein", "fat", "energy"] as const;

const hasValidFoodFieldTypes = (food: Record<string, unknown>): boolean => {
  const stringsValid = REQUIRED_FOOD_STRING_FIELDS.every(
    (field) => typeof food[field] === "string",
  );
  const numbersValid = REQUIRED_FOOD_NUMBER_FIELDS.every(
    (field) => typeof food[field] === "number",
  );
  return stringsValid && numbersValid;
};

export const validateSearchFoodItem = (item: any): Food => {
  if (!isFoodRecord(item)) {
    throw new Error("Food analysis returned an invalid food item.");
  }
  const food = item;
  const carbohydrate = carbohydrateOf(food);
  if (typeof carbohydrate !== "number" || !hasValidFoodFieldTypes(food)) {
    throw new Error("Food analysis returned an incomplete food item.");
  }
  return {
    id: food.id as string,
    name: food.name as string,
    carbohydrate,
    protein: food.protein as number,
    fat: food.fat as number,
    energy: food.energy as number,
    image: food.image as string,
  } as Food;
};
const mapSearchFoodItems = (data: any[]): Food[] =>
  data.map(validateSearchFoodItem);

const assertCanUploadFoodImage = (image: string): void => {
  if (Platform.OS === "web") {
    throw new Error("Food photo analysis is available in the mobile app only.");
  }
  if (!image || image === "local-camera-preview") {
    throw new Error("A real photo is required for food analysis.");
  }
};

const uploadFoodImage = async (
  image: string,
  onProgress: (progress: number) => void,
) => {
  assertCanUploadFoodImage(image);

  const response = await new File(image).upload(SEARCH_FOOD_BY_IMAGE_API, {
    fieldName: "image",
    mimeType: "image/jpeg",
    uploadType: UploadType.MULTIPART,
    onProgress: ({ bytesSent, totalBytes }) => {
      if (totalBytes > 0) {
        onProgress(bytesSent / totalBytes);
      }
    },
  });

  if (response.status < 200 || response.status >= 300) {
    throw new Error(`Food analysis failed (HTTP ${response.status}).`);
  }

  return response;
};

export const fetchSearchFoodByImage = async (
  image: string,
  onProgress: (progress: number) => void,
) => {
  const response = await uploadFoodImage(image, onProgress);

  const payload = parseSearchResponse(response.body);

  if (!isValidSearchPayload(payload)) {
    throw new Error("Food analysis returned no valid food results.");
  }

  const foods = mapSearchFoodItems(payload.data);

  onProgress(1);
  return { data: foods };
};
