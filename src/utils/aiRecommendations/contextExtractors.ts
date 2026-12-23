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

export const detectLateCaffeineFromInputs = (
  dayEntry: DayScheduleEntry | undefined,
  meals: Record<MealTime, Food[]>,
  now: Date | null | undefined,
  targetDateIso: string,
  timeBindingApplied = true,
  timezone?: string | null,
  circadianSchedule?: CircadianSchedule | null,
  semanticParsingEnabled = true,
): boolean =>
  detectLateCaffeine({
    dayEntry,
    meals,
    now,
    targetDateIso,
    timeBindingApplied,
    timezone,
    circadianSchedule,
    semanticParsingEnabled,
  });
