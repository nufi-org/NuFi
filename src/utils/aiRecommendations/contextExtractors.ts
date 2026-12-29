import type { DayScheduleEntry } from "@/src/types/nutritionSystem";
import type { Food, MealTime } from "@/src/screens/home/types";
import type { CircadianSchedule } from "./circadianProfile";
import { detectLateCaffeine } from "./contextExtractors/caffeineDetector";

export {
  computeRemainingDayFraction,
  detectTimezoneShifts,
  extractIsoTimezoneOffset,
  formatLocalTimeHHMM,
  getClockPartsInTimezone,
  isValidDateInstance,
  isValidIanaTimezone,
  resolveAdvisorTimeOfDay,
  resolveTimeOfDayPhase,
  resolveVerifiedTimeContext,
  type ClockParts,
  type VerifiedTimeInput,
  type VerifiedTimeResolution,
} from "./contextExtractors/timeContext";
export {
  buildMealTimeline,
  deriveBudgetState,
  deriveMealTimingSignals,
  type BuildMealTimelineParams,
  type RawTimelineSlotInput,
} from "./contextExtractors/mealTimeline";
export {
  extractClinicalFlags,
  resolveEvaluationScope,
  resolveSportContext,
} from "./contextExtractors/clinicalAndSportContext";
export {
  detectLateCaffeine,
  type LateCaffeineInput,
} from "./contextExtractors/caffeineDetector";

export interface DetectLateCaffeineFromInputsParams {
  dayEntry: DayScheduleEntry | undefined;
  meals: Record<MealTime, Food[]>;
  now: Date | null | undefined;
  targetDateIso: string;
  timeBindingApplied?: boolean;
  timezone?: string | null;
  circadianSchedule?: CircadianSchedule | null;
  semanticParsingEnabled?: boolean;
}

export const detectLateCaffeineFromInputs = (
  params: DetectLateCaffeineFromInputsParams,
): boolean =>
  detectLateCaffeine({
    dayEntry: params.dayEntry,
    meals: params.meals,
    now: params.now,
    targetDateIso: params.targetDateIso,
    timeBindingApplied: params.timeBindingApplied ?? true,
    timezone: params.timezone,
    circadianSchedule: params.circadianSchedule,
    semanticParsingEnabled: params.semanticParsingEnabled ?? true,
  });