import {
  evaluateRelativeDayPosition,
  formatDecimalHourHHMM,
  parseHHMMToDecimalHour,
  resolveCircadianSchedule,
} from "@/src/utils/aiRecommendations/circadianProfile";
import type { DayScheduleEntry } from "@/src/types/nutritionSystem";
import { readDailyContext } from "./contextShared";
import type { ParsedNotesContext } from "../tipConflictsAndTargets";
import type {
  DailyTipsCoachSnapshot,
  DailyTipsEngineInput,
} from "../types";

const hasTrimmedText = (value?: string | null): boolean =>
  Boolean(value && value.trim());

const resolveExecutionBedtime = ({
  executionLog,
}: {
  executionLog: DayScheduleEntry["executionLog"] | undefined;
}): string | undefined => {
  if (!executionLog) return undefined;
  return executionLog.usualBedtime ?? undefined;
};

const resolveBedtimeProfile = ({
  executionLog,
  profile,
}: {
  executionLog: DayScheduleEntry["executionLog"] | undefined;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
}) => {
  const execBedtime = resolveExecutionBedtime({ executionLog });
  const profileBedtime = profile.usualBedtime ?? null;
  return {
    hasCustomBedtime:
      hasTrimmedText(execBedtime) || hasTrimmedText(profileBedtime),
    scheduleBedtime: execBedtime ?? profileBedtime,
  };
};

const resolveProvidedCircadianSchedule = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}) => {
  const dailyContext = readDailyContext({ aiRecommendation });
  if (!dailyContext) return undefined;
  return dailyContext.circadianSchedule;
};

const resolveScheduleTimezone = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}): string | null => {
  const dailyContext = readDailyContext({ aiRecommendation });
  if (!dailyContext) return null;
  return dailyContext.timezone ?? null;
};

const resolveCircadianScheduleFor = ({
  aiRecommendation,
  usualWakeTime,
  scheduleBedtime,
  notes,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  usualWakeTime: string | null | undefined;
  scheduleBedtime: string | null;
  notes: ParsedNotesContext;
}) => {
  const provided = resolveProvidedCircadianSchedule({ aiRecommendation });
  if (provided) return provided;
  return resolveCircadianSchedule({
    timezone: resolveScheduleTimezone({ aiRecommendation }),
    usualWakeTime: usualWakeTime ?? null,
    usualBedtime: scheduleBedtime,
    scheduleNotesText: [
      notes.mealTimingRaw,
      notes.adjustmentNotesRaw,
      notes.profileNotesRaw,
    ].join(" "),
    nightShift: notes.isNightShift,
  });
};

const resolveLocalTimeDecimalHour = ({
  aiRecommendation,
  now,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  now: Date;
}): number => {
  const dailyContext = readDailyContext({ aiRecommendation });
  const localTime = dailyContext ? dailyContext.localTime : undefined;
  const parsed = parseHHMMToDecimalHour(localTime);
  if (parsed !== null) return parsed;
  return now.getHours() + now.getMinutes() / 60;
};

const resolveProvidedHoursUntilBed = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}): number | undefined => {
  const dailyContext = readDailyContext({ aiRecommendation });
  if (!dailyContext) return undefined;
  if (typeof dailyContext.hoursUntilBedtime !== "number") return undefined;
  return dailyContext.hoursUntilBedtime;
};

const resolveHoursUntilBed = ({
  aiRecommendation,
  isPastDay,
  relativeHours,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  isPastDay: boolean;
  relativeHours: number;
}): number | null => {
  const provided = resolveProvidedHoursUntilBed({ aiRecommendation });
  if (typeof provided === "number") return provided;
  if (isPastDay) return null;
  return relativeHours;
};

const isNearBedtimeCutoff = ({
  isPastDay,
  hoursUntilBed,
  isDinnerBufferOrLater,
}: {
  isPastDay: boolean;
  hoursUntilBed: number | null;
  isDinnerBufferOrLater: boolean;
}): boolean => {
  if (isPastDay) return false;
  if (isDinnerBufferOrLater) return true;
  if (hoursUntilBed === null) return false;
  return hoursUntilBed <= 3.5;
};

const isTimezoneShiftDetected = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}): boolean => {
  const dailyContext = readDailyContext({ aiRecommendation });
  const dailyShift = dailyContext
    ? dailyContext.timezoneShiftDetected
    : undefined;
  const diagnostics = aiRecommendation ? aiRecommendation.diagnostics : undefined;
  const diagnosticShift = diagnostics
    ? diagnostics.timezoneShiftDetected
    : undefined;
  return Boolean(dailyShift || diagnosticShift);
};

export const resolveCircadianSignals = (params: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
  profile: DailyTipsEngineInput["nutritionState"]["profile"];
  executionLog: DayScheduleEntry["executionLog"] | undefined;
  notes: ParsedNotesContext;
  isPastDay: boolean;
  now: Date;
}) => {
  const { aiRecommendation, profile, executionLog, notes, isPastDay, now } =
    params;
  const { hasCustomBedtime, scheduleBedtime } = resolveBedtimeProfile({
    executionLog,
    profile,
  });
  const schedule = resolveCircadianScheduleFor({
    aiRecommendation,
    usualWakeTime: profile.usualWakeTime,
    scheduleBedtime,
    notes,
  });
  const nowDecimalHour = resolveLocalTimeDecimalHour({
    aiRecommendation,
    now,
  });
  const relPos = evaluateRelativeDayPosition(nowDecimalHour, schedule);
  const hoursUntilBed = resolveHoursUntilBed({
    aiRecommendation,
    isPastDay,
    relativeHours: relPos.hoursUntilBedtime,
  });
  const activeNonPast = !isPastDay;
  return {
    hasCustomBedtime,
    circadian: {
      chronotypeTier: schedule.tier,
      hasCustomBedtime,
      bedtimeLabel: schedule.bedLocalTime,
      lastMealCutoffLabel: schedule.lastMealCutoffLocalTime,
      caffeineCutoffLabel: formatDecimalHourHHMM(schedule.lateCaffeineCutoffHour),
      hoursUntilBed,
      isNearBedtimeCutoff: isNearBedtimeCutoff({
        isPastDay,
        hoursUntilBed,
        isDinnerBufferOrLater: relPos.isDinnerBufferOrLater,
      }),
      isPastCaffeineCutoff: activeNonPast && relPos.isPastCaffeineCutoff,
      isSleepWindow: activeNonPast && relPos.isSleepWindow,
      timezoneShiftDetected: isTimezoneShiftDetected({ aiRecommendation }),
    },
  };
};
