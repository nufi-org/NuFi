export type {
  DailyTip,
  Food,
  PageResponse,
  FoodToInsert,
  WaterIntake,
} from "./localStorageHelpers";
export {
  readLocalUsers,
  saveLocalUser,
  fetchDailyTips,
} from "./localStorageHelpers";
export { fetchWater, addWater } from "./waterService";
export {
  fetchFoodSearch,
  fetchFoodDetails,
  validateSearchFoodItem,
  fetchSearchFoodByImage,
} from "./foodSearchService";
export {
  fetchMeals,
  insertMeal,
  updateLoggedMealItemQuantity,
  moveLoggedMealItemType,
  deleteLoggedMealItem,
  deleteMealById,
  replaceLoggedMealItem,
  updateLoggedMealConsumedAt,
  fetchSummary,
  type LoggedMealItemRef,
} from "./mealsService";
export { fetchAiRecommendation } from "./aiRecommendationService";
