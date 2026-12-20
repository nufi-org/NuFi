export { generatePersonalizedDailyTips } from "./dailyTipsEngine";
export { DAILY_TIPS_CATALOG_COUNT } from "./tipCatalogRules";
export {
  MIN_BACKGROUND_DURATION_FOR_ADVANCE_MS,
  normalizeTipIndex,
  resolveTipIndexOnAppEntry,
  resolveTipIndexOnDirectSelect,
  resolveTipIndexOnManualMove,
  shouldAdvanceOnForeground,
} from "./tipRotation";
export type {
  DailyTipCategory,
  DailyTipRotationState,
  DailyTipsCoachSnapshot,
  DailyTipsEngineInput,
  DailyTipTextRef,
  PersonalizedDailyTip,
} from "./types";
