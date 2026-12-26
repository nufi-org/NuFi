export {
  VOICE_PREVIEW_DURATION_MS,
  type VoiceConfiguredMealSlot,
  type VoiceMealUnit,
  type VoiceParseResult,
  type VoiceParseStatus,
  type VoiceParsedAlternative,
  type VoiceParsedItem,
  type VoiceRepeatMealRequest,
  type VoiceHiddenCalorieSuggestion,
  type VoiceTimeClock,
  type VoiceTimeOfDayPeriod,
} from "./voiceMealParser/schemas/contracts";
export {
  computeVoiceItemMultiplier,
  getQuickOptionsForUnit,
  mapMeasurementTypeToVoiceUnit,
  matchFoodPortion,
} from "./voiceMealParser/stages/extractQuantityAndUnit";
export { registerVoiceLocalePack } from "./voiceMealParser/locales/registry";
export type {
  SubPartBindingRule,
  TimeOfDayPhraseRule,
  VoiceDetectedMealSlot,
  VoiceLocalePack,
} from "./voiceMealParser/locales/types";
export {
  scoreFoodAgainstQuery,
  type ScoreQueryOptions,
} from "./voiceMealParser/stages/matchAndScore";
export {
  VOICE_FOOD_PART_CATALOG,
  withVoiceFoodParts,
} from "./voiceMealParser/tables/foodPartsCatalog";
export {
  bindBidirectionalSubParts,
  detectMealTimeFromTranscript,
  detectPreparationCueSuggestions,
  detectRepeatMealIntent,
  findSharedDishBreakdown,
  type PendingHiddenCompanion,
} from "./voiceMealParser/stages/smartContextAndFollowUp";
export {
  extractAllMealSlotsWithPositions,
  extractTimeOfDayFromTranscript,
  normalizeConfiguredMealSlots,
  resolveMealSlotFromReference,
  resolveMealSlotOverrideUpdate,
  resolveTimeOverrideUpdate,
  type DetectedMealSlotSpan,
  type ExtractedTimeOfDay,
  type NormalizedConfiguredMealSlot,
} from "./voiceMealParser/stages/mealSlotAndTime";
export {
  parseVoiceMealTranscript,
  parseVoiceFollowUpEdit,
  type ParseVoiceMealOptions,
} from "./voiceMealParser/pipeline";
