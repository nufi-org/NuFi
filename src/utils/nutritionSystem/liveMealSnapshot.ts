export {
  ADD_MEAL_ROUTING_SCHEMA_VERSION,
  DEFAULT_FLEXIBILITY_MARGIN_KCAL,
  DEFAULT_MIN_SLOT_CALORIE_FLOOR,
  HYDRATION_OVERFLOW_ML_THRESHOLD,
  LEARNED_ANTI_THRASH_MIN_EDITS,
  LEARNED_HIGH_CONFIDENCE_THRESHOLD,
  LEARNED_RECENCY_HALF_LIFE_DAYS,
  LEARNED_SWITCH_COST_PENALTY,
  LEARNED_WINDOW_DAYS,
  LIVE_MEAL_SNAPSHOT_SCHEMA_VERSION,
  MAX_FLEXIBILITY_MARGIN_KCAL,
  MAX_HISTORY_EVAL_LOGS,
  MAX_TARGET_SNAPSHOT_DAYS,
  RAPID_FOLLOWUP_WINDOW_MINUTES,
  computeDeterministicHash,
  computeSlotListVersion,
  isWeekendDate,
  normalizeItemKey,
} from "./liveMealSnapshot/primitivesAndGuards";
export type {
  AddMealRoutingPreferences,
  AdvisorLiveMealContext,
  DecoupledMealMetadata,
  HistoricalTargetSnapshot,
  LearnedPreferenceEntry,
  LiveFoodCandidate,
  LiveMealSnapshot,
  LiveSlotDescriptor,
  ReadOnlyHydrationSummary,
  RoutedItemDecision,
  RoutingIntent,
  RoutingNotice,
  RoutingNoticeKind,
  RoutingResolutionSource,
  SemanticMealTag,
  ServingBucket,
  SlotBudgetSnapshot,
  WeeklySmoothingSummary,
} from "./liveMealSnapshot/primitivesAndGuards";

export {
  classifySemanticTag,
  detectRapidFollowUpIntent,
  inferServingBucket,
  inferSlotRole,
  normalizeLiveSlots,
  shouldSuppressCapNudge,
} from "./liveMealSnapshot/slotClassification";

export {
  computeWeeklySmoothingSummary,
  evaluateLearnedAffinity,
  updateLearnedPreferenceRecord,
} from "./liveMealSnapshot/learnedPreferences";
export type {
  AffinityWeightingContext,
  LearnedAffinityScore,
} from "./liveMealSnapshot/learnedPreferences";

export {
  absorbDeltaAcrossUnlockedSlots,
  computeRealisticDefaultSlotTargets,
  rebalanceSlotTargets,
  resolveTargetSlot,
} from "./liveMealSnapshot/slotTargets";
export type { RebalanceResult } from "./liveMealSnapshot/slotTargets";

export {
  buildAdvisorContextFromSnapshot,
  buildLiveMealSnapshot,
  clearLiveMealSnapshotCache,
  coalesceRoutingNotices,
  createDefaultAddMealRoutingPreferences,
} from "./liveMealSnapshot/snapshotBuilder";
export type { BuildLiveMealSnapshotInput } from "./liveMealSnapshot/snapshotBuilder";
