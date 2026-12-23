export {
  CATALOG_TIP_RULES,
  DAILY_TIPS_CATALOG_COUNT,
  buildCatalogDailyTips,
  defaultWhyForContext,
} from "./catalogBuilder";
export {
  buildTipMetrics,
  isLowScore,
  w,
  type DailyTipCoachEval,
  type DailyTipEvalContext,
  type DailyTipFoodEval,
  type TipRuleMetrics,
  type TipRuleSpec,
  type WhySpec,
} from "./catalogTypes";
export { phaseBoost, round1 } from "./primitivesAndSeeds";
