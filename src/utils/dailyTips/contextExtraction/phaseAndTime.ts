import { resolveTimeOfDayPhase } from "@/src/utils/aiRecommendations/contextExtractors";
import type { selectUnifiedAdvisorState } from "@/src/utils/aiRecommendations/contracts";
import type {
  AdvisorTimeOfDay,
  TimeOfDayPhase,
} from "@/src/utils/aiRecommendations/types";
import type { DayScheduleEntry } from "@/src/types/nutritionSystem";
import { formatLocalDayKey } from "@/src/utils/consumedAt";
import type { DailyTipsCoachSnapshot } from "../types";
import { readDailyContext } from "./contextShared";

export const resolveCleanDate = (date: string, now: Date): string =>
  /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : formatLocalDayKey(now);

export const isEveningOrNightPhase = (phase: TimeOfDayPhase): boolean =>
  phase === "evening" || phase === "night";

export const isMiddayOrLaterPhase = (phase: TimeOfDayPhase): boolean =>
  phase === "midday" ||
  phase === "afternoon" ||
  phase === "evening" ||
  phase === "night";

const isUnifiedTimeVerified = ({
  unifiedState,
}: {
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>;
}): boolean => {
  if (!unifiedState.isUnifiedContractValid) return true;
  if (!unifiedState.timeBindingApplied) return false;
  return unifiedState.timeBasis !== "time_unverified";
};

const resolvePhaseFromUnified = ({
  unifiedState,
  providedTimeOfDay,
  cleanDate,
  now,
}: {
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>;
  providedTimeOfDay?: AdvisorTimeOfDay;
  cleanDate: string;
  now: Date;
}): TimeOfDayPhase => {
  if (unifiedState.isUnifiedContractValid && providedTimeOfDay) {
    if (providedTimeOfDay === "late_night") return "night";
    return providedTimeOfDay;
  }
  return resolveTimeOfDayPhase(cleanDate, now);
};

export const resolvePhaseAndPastDay = (
  cleanDate: string,
  now: Date,
  aiRecommendation: DailyTipsCoachSnapshot | null,
  unifiedState: ReturnType<typeof selectUnifiedAdvisorState>,
): { phase: TimeOfDayPhase; isPastDay: boolean } => {
  const unifiedTimeVerified = isUnifiedTimeVerified({ unifiedState });
  const dailyContext = readDailyContext({ aiRecommendation });
  const rawUnifiedTimeOfDay = dailyContext
    ? dailyContext.timeOfDay
    : undefined;
  const phase = resolvePhaseFromUnified({
    unifiedState,
    providedTimeOfDay: rawUnifiedTimeOfDay,
    cleanDate,
    now,
  });
  const unverifiedPastDay =
    unifiedState.isUnifiedContractValid && !unifiedTimeVerified;
  return { phase, isPastDay: phase === "past_day" || unverifiedPastDay };
};

const resolveDayTrainingMinutes = ({
  dayEntry,
}: {
  dayEntry: DayScheduleEntry | undefined;
}): number | null => {
  if (!dayEntry) return null;
  if (!dayEntry.hasTraining) return null;
  if (typeof dayEntry.trainingDurationMinutes !== "number") return null;
  if (dayEntry.trainingDurationMinutes <= 0) return null;
  return Math.round(dayEntry.trainingDurationMinutes);
};

export const resolveEstimatedSweatMinutes = (
  dayEntry: DayScheduleEntry | undefined,
  doesExercise: boolean,
): number => {
  const trainingMinutes = resolveDayTrainingMinutes({ dayEntry });
  if (trainingMinutes !== null) return trainingMinutes;
  return doesExercise ? 45 : 0;
};
