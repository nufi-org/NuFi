export {
  buildRollingWindowDates,
  computeMinPlausibleDayCalories,
  computeWeeklyTrend,
  isDayUnderlogged,
} from "./micronutrientAnalysis/primitivesAndWindows";
export {
  classifySportType,
  resolveDailyTargetCalories,
  resolveTargetCaloriesMap,
} from "./micronutrientAnalysis/sportAndTargets";
export {
  resolveMicronutrientDayContext,
  type ResolvedMicronutrientDayContext,
  type WorkDemandLevel,
} from "./micronutrientAnalysis/dayContext";
export {
  classifyStatus,
  type StatusClassificationInput,
  type StatusClassificationResult,
  type StatusThreshold,
} from "./micronutrientAnalysis/statusClassifier";
export {
  analyzeMicronutrients,
  type AnalyzeMicronutrientsParams,
} from "./micronutrientAnalysis/analyzerPipeline";
