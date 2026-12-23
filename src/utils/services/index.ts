export type { WaterIntake } from "./waterService";
export { fetchWater, addWater } from "./waterService";
export type { Food, PageResponse } from "./foodSearchService";
export {
  fetchFoodSearch,
  fetchFoodDetails,
  validateSearchFoodItem,
  fetchSearchFoodByImage,
} from "./foodSearchService";
export type { FoodToInsert, LoggedMealItemRef } from "./mealsService";
export {
  readLocalUsers,
  saveLocalUser,
  fetchMeals,
  insertMeal,
  updateLoggedMealItemQuantity,
  moveLoggedMealItemType,
  deleteLoggedMealItem,
  deleteMealById,
  replaceLoggedMealItem,
  updateLoggedMealConsumedAt,
  fetchSummary,
} from "./mealsService";
export type { DailyTip } from "./aiRecommendationService";
export {
  fetchDailyTips,
  fetchAiRecommendation,
} from "./aiRecommendationService";
