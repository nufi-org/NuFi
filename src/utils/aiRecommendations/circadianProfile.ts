import {
  CLOCK_BOUNDS,
  formatDecimalHourHHMM,
  matchChronotypeTierHint,
  normalizeHour24,
  parseHHMMToDecimalHour,
  parseScheduleFromText,
  resolveMatchedClockHour,
  roundToQuarterHour,
  type ChronotypeTier,
} from "./circadianClockParsers";

export {
  CLOCK_BOUNDS,
  formatDecimalHourHHMM,
  matchChronotypeTierHint,
  normalizeHour24,
  parseHHMMToDecimalHour,
  parseScheduleFromText,
  resolveMatchedClockHour,
  roundToQuarterHour,
  type ChronotypeTier,
};

export type CircadianScheduleSource =
  | "user_schedule"
  | "timezone_norm"
  | "default_standard"
  | "night_shift";

export interface CircadianSchedule {
  tier: ChronotypeTier;
  source: CircadianScheduleSource;
  timezone: string | null;
  wakeHour: number;
  bedHour: number;
  wakeLocalTime: string;
  bedLocalTime: string;
  wakingSpanHours: number;
  eveningStartLocalTime: string;
  dinnerBufferStartHour: number;
  lastMealCutoffLocalTime: string;
  lateCaffeineCutoffHour: number;
  lateFirstMealLocalTime: string;
  preWakeBufferHours: number;
}

export interface RelativeDayPosition {
  dayProgress: number;
  remainingDayFraction: number;
  hoursUntilBedtime: number;
  isSleepWindow: boolean;
  isPreWake: boolean;
  isDinnerBufferOrLater: boolean;
  isPastCaffeineCutoff: boolean;
  timeOfDayPhase: "morning" | "midday" | "afternoon" | "evening" | "night";
  timeOfDay: "morning" | "afternoon" | "evening" | "late_night";
}

interface TierNorm {
  tier: ChronotypeTier;
  wakeHour: number;
  bedHour: number;
}

const TIER_NORMS: Record<ChronotypeTier, TierNorm> = {
  very_early: { tier: "very_early", wakeHour: 5.75, bedHour: 21.75 },
  early: { tier: "early", wakeHour: 6.5, bedHour: 22.5 },
  standard: { tier: "standard", wakeHour: 7.0, bedHour: 23.0 },
  late: { tier: "late", wakeHour: 8.0, bedHour: 0.25 },
  very_late: { tier: "very_late", wakeHour: 8.5, bedHour: 1.0 },
};

const TIMEZONE_TIER_MAP: Record<string, ChronotypeTier> = {
  "Africa/Cairo": "very_late",
  "Asia/Riyadh": "very_late",
  "Asia/Kuwait": "very_late",
  "Europe/Istanbul": "very_late",
  "Asia/Istanbul": "very_late",
  "Europe/Madrid": "very_late",
  "Atlantic/Canary": "very_late",
  "America/Buenos_Aires": "very_late",
  "America/Argentina/Buenos_Aires": "very_late",
  "America/Argentina/Cordoba": "very_late",
  "America/Argentina/Mendoza": "very_late",
  "America/Argentina/Rosario": "very_late",

  "Asia/Dubai": "late",
  "Asia/Qatar": "late",
  "Asia/Bahrain": "late",
  "Asia/Muscat": "late",
  "Asia/Amman": "late",
  "Asia/Beirut": "late",
  "Asia/Damascus": "late",
  "Asia/Baghdad": "late",
  "Asia/Gaza": "late",
  "Asia/Hebron": "late",
  "Asia/Aden": "late",
  "Africa/Tripoli": "late",
  "Africa/Tunis": "late",
  "Africa/Algiers": "late",
  "Africa/Casablanca": "late",
  "Africa/Khartoum": "late",
  "Europe/Rome": "late",
  "Europe/Athens": "late",
  "Europe/Lisbon": "late",
  "Europe/Moscow": "late",
  "Europe/Kyiv": "late",
  "Europe/Bucharest": "late",
  "Europe/Belgrade": "late",
  "America/Mexico_City": "late",
  "America/Monterrey": "late",
  "America/Cancun": "late",
  "America/Santiago": "late",
  "America/Montevideo": "late",
  "Asia/Shanghai": "late",
  "Asia/Chongqing": "late",
  "Asia/Hong_Kong": "late",
  "Asia/Macau": "late",
  "Asia/Taipei": "late",

  "Pacific/Auckland": "early",
  "Pacific/Chatham": "early",
  "Australia/Sydney": "early",
  "Australia/Melbourne": "early",
  "Australia/Brisbane": "early",
  "Australia/Perth": "early",
  "Australia/Adelaide": "early",
  "Australia/Hobart": "early",
  "Australia/Darwin": "early",
  "America/Sao_Paulo": "early",
  "America/Fortaleza": "early",
  "America/Recife": "early",
  "America/Bahia": "early",
  "America/Manaus": "early",
  "America/Belem": "early",
  "America/Bogota": "early",
  "America/Lima": "early",
  "Europe/Zurich": "early",
  "Europe/Berlin": "early",
  "Europe/Vienna": "early",
  "Europe/Amsterdam": "early",
  "Europe/Stockholm": "early",
  "Europe/Oslo": "early",
  "Europe/Copenhagen": "early",
  "Europe/Helsinki": "early",
  "Europe/Warsaw": "early",
  "Europe/Prague": "early",

  "Africa/Johannesburg": "very_early",
  "Africa/Harare": "very_early",
  "Africa/Gaborone": "very_early",
  "Africa/Maputo": "very_early",
  "Africa/Nairobi": "very_early",
  "Africa/Dar_es_Salaam": "very_early",
  "Africa/Kampala": "very_early",
  "Africa/Kigali": "very_early",
  "Africa/Addis_Ababa": "very_early",
};

const TIMEZONE_PREFIX_TIERS: readonly { prefix: string; tier: ChronotypeTier }[] = [
  { prefix: "America/Argentina/", tier: "very_late" },
  { prefix: "Australia/", tier: "early" },
  { prefix: "Pacific/Auckland", tier: "early" },
];

const BEDTIME_TIER_THRESHOLDS: readonly { maxLinearHour: number; tier: ChronotypeTier }[] = [
  { maxLinearHour: 22.0, tier: "very_early" },
  { maxLinearHour: 22.75, tier: "early" },
  { maxLinearHour: 23.75, tier: "standard" },
  { maxLinearHour: 24.5, tier: "late" },
];

const PROGRESS_PHASE_BANDS: readonly {
  maxProgress: number;
  timeOfDayPhase: RelativeDayPosition["timeOfDayPhase"];
  timeOfDay: RelativeDayPosition["timeOfDay"];
}[] = [
  { maxProgress: 0.25, timeOfDayPhase: "morning", timeOfDay: "morning" },
  { maxProgress: 0.5625, timeOfDayPhase: "midday", timeOfDay: "afternoon" },
  { maxProgress: 0.625, timeOfDayPhase: "afternoon", timeOfDay: "afternoon" },
  { maxProgress: 0.75, timeOfDayPhase: "afternoon", timeOfDay: "evening" },
];

const lookupTimezoneTier = (
  timezone: string | null | undefined,
): ChronotypeTier | null => {
  if (typeof timezone !== "string" || !timezone.trim()) return null;
  const tz = timezone.trim();
  const exact = TIMEZONE_TIER_MAP[tz];
  if (exact) return exact;
  const prefixMatch = TIMEZONE_PREFIX_TIERS.find((entry) =>
    tz.startsWith(entry.prefix),
  );
  return prefixMatch ? prefixMatch.tier : null;
};

const classifyBedtimeTier = (bedHour: number): ChronotypeTier => {
  const normalized = normalizeHour24(bedHour);
  const linear = normalized < 12 ? normalized + CLOCK_BOUNDS.HOURS_PER_DAY : normalized;
  const match = BEDTIME_TIER_THRESHOLDS.find((t) => linear <= t.maxLinearHour);
  return match ? match.tier : "very_late";
};

const buildScheduleFromWakeBed = (params: {
  tier: ChronotypeTier;
  source: CircadianScheduleSource;
  timezone: string | null;
  wakeHour: number;
  bedHour: number;
}): CircadianSchedule => {
  const wakeHour = normalizeHour24(params.wakeHour);
  const bedHour = normalizeHour24(params.bedHour);
  const computedSpan = normalizeHour24(bedHour - wakeHour);
  const rawSpan =
    computedSpan < CLOCK_BOUNDS.MIN_WAKING_SPAN_HOURS ||
    computedSpan > CLOCK_BOUNDS.MAX_WAKING_SPAN_HOURS
      ? CLOCK_BOUNDS.DEFAULT_WAKING_SPAN_HOURS
      : computedSpan;
  const wakingSpanHours = Math.round(rawSpan * 100) / 100;

  return {
    tier: params.tier,
    source: params.source,
    timezone: params.timezone,
    wakeHour,
    bedHour,
    wakeLocalTime: formatDecimalHourHHMM(wakeHour),
    bedLocalTime: formatDecimalHourHHMM(bedHour),
    wakingSpanHours,
    eveningStartLocalTime: formatDecimalHourHHMM(
      roundToQuarterHour(wakeHour + wakingSpanHours * CLOCK_BOUNDS.EVENING_PROGRESS_RATIO),
    ),
    dinnerBufferStartHour: normalizeHour24(bedHour - CLOCK_BOUNDS.DINNER_BUFFER_HOURS),
    lastMealCutoffLocalTime: formatDecimalHourHHMM(
      roundToQuarterHour(bedHour - CLOCK_BOUNDS.LAST_MEAL_CUTOFF_HOURS),
    ),
    lateCaffeineCutoffHour: normalizeHour24(bedHour - CLOCK_BOUNDS.CAFFEINE_CUTOFF_HOURS),
    lateFirstMealLocalTime: formatDecimalHourHHMM(
      roundToQuarterHour(wakeHour + CLOCK_BOUNDS.LATE_FIRST_MEAL_HOURS),
    ),
    preWakeBufferHours: CLOCK_BOUNDS.PRE_WAKE_BUFFER_HOURS,
  };
};

const resolvePairedWakeBedHours = (
  wake: number | null,
  bed: number | null,
  fallbackWake: number,
  fallbackBed: number,
): { wakeHour: number; bedHour: number } => {
  if (wake !== null && bed !== null) return { wakeHour: wake, bedHour: bed };
  if (wake !== null) {
    return {
      wakeHour: wake,
      bedHour: normalizeHour24(wake + CLOCK_BOUNDS.DEFAULT_WAKING_SPAN_HOURS),
    };
  }
  if (bed !== null) {
    return {
      wakeHour: normalizeHour24(bed - CLOCK_BOUNDS.DEFAULT_WAKING_SPAN_HOURS),
      bedHour: bed,
    };
  }
  return { wakeHour: fallbackWake, bedHour: fallbackBed };
};

export const resolveCircadianSchedule = (params: {
  timezone?: string | null;
  usualWakeTime?: string | null;
  usualBedtime?: string | null;
  scheduleNotesText?: string | null;
  nightShift?: boolean;
}): CircadianSchedule => {
  const cleanTz =
    typeof params.timezone === "string" && params.timezone.trim()
      ? params.timezone.trim()
      : null;

  const explicitWake = parseHHMMToDecimalHour(params.usualWakeTime);
  const explicitBed = parseHHMMToDecimalHour(params.usualBedtime);

  if (params.nightShift) {
    const paired = resolvePairedWakeBedHours(
      explicitWake,
      explicitBed,
      TIER_NORMS.standard.wakeHour,
      TIER_NORMS.standard.bedHour,
    );
    return buildScheduleFromWakeBed({
      tier: "standard",
      source: "night_shift",
      timezone: cleanTz,
      ...paired,
    });
  }

  const parsedNotes = parseScheduleFromText(params.scheduleNotesText);
  const tzTier = lookupTimezoneTier(cleanTz);
  const baseTier: ChronotypeTier = parsedNotes.tierHint ?? tzTier ?? "standard";
  const baseNorm = TIER_NORMS[baseTier];

  const userWake = explicitWake ?? parsedNotes.wakeHour;
  const userBed = explicitBed ?? parsedNotes.bedHour;

  if (userWake !== null || userBed !== null) {
    const paired = resolvePairedWakeBedHours(
      userWake,
      userBed,
      baseNorm.wakeHour,
      baseNorm.bedHour,
    );
    return buildScheduleFromWakeBed({
      tier: classifyBedtimeTier(paired.bedHour),
      source: "user_schedule",
      timezone: cleanTz,
      ...paired,
    });
  }

  const source: CircadianScheduleSource =
    parsedNotes.tierHint !== null
      ? "user_schedule"
      : tzTier !== null
        ? "timezone_norm"
        : "default_standard";

  return buildScheduleFromWakeBed({
    tier: baseTier,
    source,
    timezone: cleanTz,
    wakeHour: baseNorm.wakeHour,
    bedHour: baseNorm.bedHour,
  });
};

const resolveRelativePhases = (
  dayProgress: number,
  hoursUntilBedtime: number,
): Pick<RelativeDayPosition, "timeOfDayPhase" | "timeOfDay"> => {
  if (hoursUntilBedtime <= 1.0) {
    return { timeOfDayPhase: "night", timeOfDay: "late_night" };
  }
  const band = PROGRESS_PHASE_BANDS.find((item) => dayProgress < item.maxProgress);
  return band
    ? { timeOfDayPhase: band.timeOfDayPhase, timeOfDay: band.timeOfDay }
    : { timeOfDayPhase: "evening", timeOfDay: "evening" };
};

export const evaluateRelativeDayPosition = (
  decimalHour: number,
  schedule: CircadianSchedule,
): RelativeDayPosition => {
  const h = normalizeHour24(decimalHour);
  const hoursSinceWake = normalizeHour24(h - schedule.wakeHour);
  const hoursUntilWake = CLOCK_BOUNDS.HOURS_PER_DAY - hoursSinceWake;

  if (
    hoursSinceWake >= schedule.wakingSpanHours &&
    hoursUntilWake <= schedule.preWakeBufferHours
  ) {
    return {
      dayProgress: 0,
      remainingDayFraction: 1,
      hoursUntilBedtime: Math.round(schedule.wakingSpanHours * 10) / 10,
      isSleepWindow: false,
      isPreWake: true,
      isDinnerBufferOrLater: false,
      isPastCaffeineCutoff: false,
      timeOfDayPhase: "morning",
      timeOfDay: "morning",
    };
  }

  if (hoursSinceWake >= schedule.wakingSpanHours) {
    return {
      dayProgress: 1,
      remainingDayFraction: 0,
      hoursUntilBedtime: 0,
      isSleepWindow: true,
      isPreWake: false,
      isDinnerBufferOrLater: true,
      isPastCaffeineCutoff: true,
      timeOfDayPhase: "night",
      timeOfDay: "late_night",
    };
  }

  const dayProgress = Math.max(0, Math.min(1, hoursSinceWake / schedule.wakingSpanHours));
  const remainingDayFraction = Math.round((1 - dayProgress) * 100) / 100;
  const hoursUntilBedtime =
    Math.round(Math.max(0, schedule.wakingSpanHours - hoursSinceWake) * 10) / 10;
  const phases = resolveRelativePhases(dayProgress, hoursUntilBedtime);

  return {
    dayProgress: Math.round(dayProgress * 100) / 100,
    remainingDayFraction,
    hoursUntilBedtime,
    isSleepWindow: false,
    isPreWake: false,
    isDinnerBufferOrLater: hoursUntilBedtime <= CLOCK_BOUNDS.DINNER_BUFFER_HOURS,
    isPastCaffeineCutoff: hoursUntilBedtime <= CLOCK_BOUNDS.CAFFEINE_CUTOFF_HOURS,
    ...phases,
  };
};

export const isHourInPersonalDinnerBuffer = (
  decimalHour: number,
  schedule: CircadianSchedule,
): boolean => evaluateRelativeDayPosition(decimalHour, schedule).isDinnerBufferOrLater;

export const isHourPastPersonalCaffeineCutoff = (
  decimalHour: number,
  schedule: CircadianSchedule,
): boolean => evaluateRelativeDayPosition(decimalHour, schedule).isPastCaffeineCutoff;

export const isLocalTimePastFirstMealThreshold = (
  hhmm: string,
  schedule: CircadianSchedule,
): boolean => {
  const mealDec = parseHHMMToDecimalHour(hhmm);
  if (mealDec === null) return false;
  const hoursSinceWake = normalizeHour24(mealDec - schedule.wakeHour);
  return (
    hoursSinceWake >= CLOCK_BOUNDS.LATE_FIRST_MEAL_HOURS &&
    hoursSinceWake < schedule.wakingSpanHours
  );
};
