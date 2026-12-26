export type {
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
export { queryFoodSearchIndex } from "./foodSearch/queryEngine";
export { matchHistoryFoodItem } from "./foodSearch/historyMatcher";
