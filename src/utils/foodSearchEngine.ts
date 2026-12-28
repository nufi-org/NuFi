export type {
  FavoriteRankSignal,
  FoodHabitSignal,
  FoodSearchMetadata,
  FoodSearchIndex,
  SearchFoodResult,
  SearchPaginatedResponse,
  SearchQueryOptions,
  SearchableFoodInput,
} from "./foodSearch/indexBuilder";
export type { HistoryItemMatchResult } from "./foodSearch/historyMatcher";

export {
  foldSimilarLetters,
  normalizeArabicText,
  normalizeSearchText,
  stripArabicDefiniteArticle,
} from "./foodSearch/normalization";
export { damerauLevenshtein } from "./foodSearch/similarity";
export { buildFoodSearchIndex } from "./foodSearch/indexBuilder";
export {
  FAVORITE_BOOST,
  FAVORITE_RELEVANCE_FLOOR,
  inferSearchItemType,
  queryFoodSearchIndex,
} from "./foodSearch/queryEngine";
export { matchHistoryFoodItem } from "./foodSearch/historyMatcher";
