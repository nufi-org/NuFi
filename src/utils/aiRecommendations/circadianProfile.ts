/**
 * Circadian & Cultural Sleep-Wake Profile Resolver
 *
 * Replaces global hardcoded clock cutoffs (e.g. "07:00–23:00", "18:00 is evening",
 * "19:00 is late dinner", "16:00 is late caffeine") with a relative biological-day
 * model anchored to:
 *   1. Night-shift flag (disables standard solar-evening judgments)
 *   2. Explicit user wake/bed schedule (profile fields or free-text timing notes)
 *   3. City / IANA timezone cultural sleep-midpoint norms (Sleep Cycle & global
 *      chrononutrition research spanning very early to very late sleeper nations)
 *   4. Safe standard baseline (07:00–23:00) when timezone is UTC / unknown
 *
 * Pure module: zero UI, network, or platform-specific dependencies (iOS / Android / Web safe).
 */

import { normalizeNutritionText } from "@/src/utils/nutritionSystem/semanticParser";

export type ChronotypeTier =
  | "very_early"
  | "early"
  | "standard"
  | "late"
  | "very_late";

export type CircadianScheduleSource =
  | "user_schedule"
  | "timezone_norm"
  | "default_standard"
  | "night_shift";

export interface CircadianSchedule {
  tier: ChronotypeTier;
  source: CircadianScheduleSource;
  timezone: string | null;
  /** Usual wake hour in decimal local hours [0, 24). e.g. 8.5 => 08:30 */
  wakeHour: number;
  /** Usual bedtime in decimal local hours [0, 24). e.g. 1.0 => 01:00 */
  bedHour: number;
  wakeLocalTime: string;
  bedLocalTime: string;
  /** Duration of waking day in hours (typically 15–17h, clamped 12–19h). */
  wakingSpanHours: number;
  /** Approximate local clock hour where evening begins (~75% through waking day). */
  eveningStartLocalTime: string;
  /** Approximate local hour where heavy meals begin conflicting with DLMO/sleep (~bed - 4h). */
  dinnerBufferStartHour: number;
  /** Ideal last-meal cutoff hour (~bed - 2.5h, aligned with 2–3h pre-sleep guidance). */
  lastMealCutoffLocalTime: string;
  /** Personal caffeine cutoff hour (~bed - 7h, aligned with 6–8.8h sleep-impact window). */
  lateCaffeineCutoffHour: number;
  /** Personal late-first-meal threshold (~wake + 4.5h). */
  lateFirstMealLocalTime: string;
  /** Pre-wake dawn buffer in hours where day has not yet started (keeps remainingDayFraction = 1). */
  preWakeBufferHours: number;
}

interface TierNorm {
  tier: ChronotypeTier;
  wakeHour: number;
  bedHour: number;
}

/**
 * Cultural sleep-wake midpoints aggregated from global sleep tracking reports
 * (Sleep Cycle / wearable chronobiology studies) and meal-timing literature:
 *  - very_early: e.g. South Africa, Kenya (early sunrise/early-riser societies)
 *  - early:      e.g. New Zealand, Australia, Brazil, Switzerland, Nordics, Germany
 *  - standard:   e.g. US, Canada, UK, France, Japan, South Korea, India, Southeast Asia, UTC
 *  - late:       e.g. Italy, Greece, Portugal, UAE, Qatar, Jordan, Morocco, Algeria, Tunisia,
 *                     Mexico, Chile, China, Russia
 *  - very_late:  e.g. Egypt (~00:53–01:00 / ~08:30), Saudi Arabia (~01:00 / ~08:30),
 *                     Kuwait, Turkey (~01:02 / ~08:15), Spain (~00:30–01:00 / ~08:30), Argentina
 */
const TIER_NORMS: Record<ChronotypeTier, TierNorm> = {
  very_early: { tier: "very_early", wakeHour: 5.75, bedHour: 21.75 }, // 05:45 – 21:45 (16h)
  early: { tier: "early", wakeHour: 6.5, bedHour: 22.5 }, // 06:30 – 22:30 (16h)
  standard: { tier: "standard", wakeHour: 7.0, bedHour: 23.0 }, // 07:00 – 23:00 (16h)
  late: { tier: "late", wakeHour: 8.0, bedHour: 0.25 }, // 08:00 – 00:15 (16.25h)
  very_late: { tier: "very_late", wakeHour: 8.5, bedHour: 1.0 }, // 08:30 – 01:00 (16.5h)
};

const TIMEZONE_TIER_MAP: Record<string, ChronotypeTier> = {
  // Very late sleepers (avg bedtime ~00:30–01:30, dinner ~21:00–22:30)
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

  // Late sleepers (avg bedtime ~23:45–00:30, dinner ~20:00–21:30)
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

  // Early sleepers (avg bedtime ~22:15–22:45, wake ~06:15–06:45)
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

  // Very early sleepers (avg bedtime ~21:30–22:15, wake ~05:30–06:15)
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

const normalizeHour24 = (h: number): number => ((h % 24) + 24) % 24;

const roundToQuarterHour = (h: number): number =>
  normalizeHour24(Math.round(h * 4) / 4);

export const formatDecimalHourHHMM = (decimalHour: number): string => {
  const normalized = normalizeHour24(decimalHour);
  let totalMinutes = Math.round(normalized * 60);
  if (totalMinutes >= 24 * 60) totalMinutes -= 24 * 60;
  const hh = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
};

export const parseHHMMToDecimalHour = (
  raw: string | null | undefined,
): number | null => {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const m = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  return hh + mm / 60;
};

/**
 * Extracts optional wake/bedtime hints from bilingual (Arabic/English) notes
 * so users who write e.g. "sleep at 2am", "bedtime 23:30", "انام الساعة 2",
 * "اصحى 6", "very early sleeper", or "night owl" immediately personalize their schedule.
 */
const parseScheduleFromText = (
  text: string | null | undefined,
): { wakeHour: number | null; bedHour: number | null; tierHint: ChronotypeTier | null } => {
  if (typeof text !== "string" || !text.trim()) {
    return { wakeHour: null, bedHour: null, tierHint: null };
  }
  const lower = normalizeNutritionText(text);
  if (!lower) {
    return { wakeHour: null, bedHour: null, tierHint: null };
  }

  let wakeHour: number | null = null;
  let bedHour: number | null = null;
  let tierHint: ChronotypeTier | null = null;

  // Bedtime patterns (normalized English & Arabic, including Arabic-Indic digits converted to ASCII)
  const bedMatch = lower.match(
    /(?:bedtime|sleep\s*(?:at|around|time)?|go\s+to\s+bed\s*(?:at|around)?|(?:انام|نومي|النوم|موعد\s*النوم)(?:\s*(?:الساعه|حوالي|عند|ب))?)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|ص|م|صباحا|مساء|ليلا)?/i,
  );
  if (bedMatch) {
    let h = Number(bedMatch[1]);
    const min = bedMatch[2] ? Number(bedMatch[2]) : 0;
    const meridiem = (bedMatch[3] ?? "").toLowerCase();
    if (Number.isFinite(h) && h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      if (/^(pm|م|مساء)/.test(meridiem) && h >= 1 && h <= 11) {
        h += 12;
      } else if (/^(am|ص|صباح|ليل)/.test(meridiem) && h === 12) {
        h = 0;
      } else if (!meridiem && h >= 1 && h <= 4) {
        // Bare "bedtime 1" / "انام الساعة 2" unambiguously means 01:00–04:00 AM
      } else if (!meridiem && h >= 7 && h <= 11) {
        // Bare "bedtime 11" / "انام الساعة 10" means PM
        h += 12;
      }
      bedHour = normalizeHour24(h + min / 60);
    }
  }

  // Wake-time patterns (normalized English & Arabic)
  const wakeMatch = lower.match(
    /(?:wake\s*(?:up)?\s*(?:at|around|time)?|(?:اصحي|استيقظ|صحياني|الاستيقاظ)(?:\s*(?:الساعه|حوالي|عند))?)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|ص|م|صباحا|مساء)?/i,
  );
  if (wakeMatch) {
    let h = Number(wakeMatch[1]);
    const min = wakeMatch[2] ? Number(wakeMatch[2]) : 0;
    const meridiem = (wakeMatch[3] ?? "").toLowerCase();
    if (Number.isFinite(h) && h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      if (/^(pm|م|مساء)/.test(meridiem) && h >= 1 && h <= 11) {
        h += 12;
      } else if (/^(am|ص|صباح)/.test(meridiem) && h === 12) {
        h = 0;
      }
      wakeHour = normalizeHour24(h + min / 60);
    }
  }

  // Qualitative chronotype hints with negation guards for both early and late patterns
  const negatedEarlyRe =
    /(?:don'?t|do not|never|not|no|ما|مش|مو|لا)\s+(?:really\s+|actually\s+|even\s+|quite\s+)?(?:an?\s+)?(?:very\s+)?(?:early sleeper|early bird|انام مبكرا|نوم مبكر|بنام بدري)/i;
  const negatedLateRe =
    /(?:don'?t|do not|never|not|no|ما|مش|مو|لا)\s+(?:really\s+|actually\s+|even\s+|quite\s+)?(?:an?\s+)?(?:very\s+)?(?:late sleeper|night owl|سهران|اسهر|انام متاخر|نوم متاخر)/i;
  if (
    !negatedEarlyRe.test(lower) &&
    /(very early sleeper|very early bird|انام مبكرا جدا|نوم مبكر جدا)/.test(
      lower,
    )
  ) {
    tierHint = "very_early";
  } else if (
    !negatedEarlyRe.test(lower) &&
    /(early sleeper|early bird|انام مبكرا|نوم مبكر)/.test(lower)
  ) {
    tierHint = "early";
  } else if (
    !negatedLateRe.test(lower) &&
    /(very late sleeper|insomni|انام متاخرا جدا|نوم متاخر جدا|سهران جدا|اسهر كثيرا)/.test(
      lower,
    )
  ) {
    tierHint = "very_late";
  } else if (
    !negatedLateRe.test(lower) &&
    /(late sleeper|night owl|انام متاخرا|نوم متاخر|اسهر)/.test(lower)
  ) {
    tierHint = "late";
  }

  return { wakeHour, bedHour, tierHint };
};

const lookupTimezoneTier = (timezone: string | null | undefined): ChronotypeTier | null => {
  if (typeof timezone !== "string" || !timezone.trim()) return null;
  const tz = timezone.trim();
  const exact = TIMEZONE_TIER_MAP[tz];
  if (exact) return exact;
  if (tz.startsWith("America/Argentina/")) return "very_late";
  if (tz.startsWith("Australia/")) return "early";
  if (tz.startsWith("Pacific/Auckland")) return "early";
  return null;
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
  let rawSpan = normalizeHour24(bedHour - wakeHour);
  // Protect against nonsensical spans (e.g., wake=08:00, bed=08:00)
  if (rawSpan < 10 || rawSpan > 20) rawSpan = 16;
  const wakingSpanHours = Math.round(rawSpan * 100) / 100;

  const eveningStartHour = roundToQuarterHour(wakeHour + wakingSpanHours * 0.75);
  const dinnerBufferStartHour = normalizeHour24(bedHour - 4.0);
  const lastMealCutoffHour = roundToQuarterHour(bedHour - 2.5);
  const lateCaffeineCutoffHour = normalizeHour24(bedHour - 7.0);
  const lateFirstMealHour = roundToQuarterHour(wakeHour + 4.5);

  return {
    tier: params.tier,
    source: params.source,
    timezone: params.timezone,
    wakeHour,
    bedHour,
    wakeLocalTime: formatDecimalHourHHMM(wakeHour),
    bedLocalTime: formatDecimalHourHHMM(bedHour),
    wakingSpanHours,
    eveningStartLocalTime: formatDecimalHourHHMM(eveningStartHour),
    dinnerBufferStartHour,
    lastMealCutoffLocalTime: formatDecimalHourHHMM(lastMealCutoffHour),
    lateCaffeineCutoffHour,
    lateFirstMealLocalTime: formatDecimalHourHHMM(lateFirstMealHour),
    preWakeBufferHours: 2.5,
  };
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
    const resolvedWake =
      explicitWake !== null
        ? explicitWake
        : explicitBed !== null
          ? normalizeHour24(explicitBed - 16)
          : TIER_NORMS.standard.wakeHour;
    const resolvedBed =
      explicitBed !== null
        ? explicitBed
        : explicitWake !== null
          ? normalizeHour24(explicitWake + 16)
          : TIER_NORMS.standard.bedHour;
    return buildScheduleFromWakeBed({
      tier: "standard",
      source: "night_shift",
      timezone: cleanTz,
      wakeHour: resolvedWake,
      bedHour: resolvedBed,
    });
  }

  const parsedNotes = parseScheduleFromText(params.scheduleNotesText);

  const tzTier = lookupTimezoneTier(cleanTz);
  const baseTier: ChronotypeTier = parsedNotes.tierHint ?? tzTier ?? "standard";
  const baseNorm = TIER_NORMS[baseTier];

  const userWake = explicitWake ?? parsedNotes.wakeHour;
  const userBed = explicitBed ?? parsedNotes.bedHour;

  if (userWake !== null || userBed !== null) {
    const resolvedWake =
      userWake !== null
        ? userWake
        : normalizeHour24((userBed as number) - 16);
    const resolvedBed =
      userBed !== null
        ? userBed
        : normalizeHour24((userWake as number) + 16);
    return buildScheduleFromWakeBed({
      tier: classifyBedtimeTier(resolvedBed),
      source: "user_schedule",
      timezone: cleanTz,
      wakeHour: resolvedWake,
      bedHour: resolvedBed,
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

const classifyBedtimeTier = (bedHour: number): ChronotypeTier => {
  const b = normalizeHour24(bedHour);
  // Linearized relative to noon so 01:00 -> 25.0, 21:30 -> 21.5
  const linear = b < 12 ? b + 24 : b;
  if (linear <= 22.0) return "very_early";
  if (linear <= 22.75) return "early";
  if (linear <= 23.75) return "standard";
  if (linear <= 24.5) return "late";
  return "very_late";
};

export interface RelativeDayPosition {
  /** Fraction of waking day elapsed [0, 1]. 0 = just woke / pre-wake, 1 = bedtime / sleeping. */
  dayProgress: number;
  /** Fraction of waking day remaining [0, 1]. */
  remainingDayFraction: number;
  /** Hours remaining until usual bedtime (0 if sleeping or past bedtime). */
  hoursUntilBedtime: number;
  /** True when user is inside their sleeping window (past bedtime, before pre-wake dawn buffer). */
  isSleepWindow: boolean;
  /** True when user is inside their pre-wake dawn buffer (before wakeHour). */
  isPreWake: boolean;
  /** True when clock hour is inside the user's personal evening dinner-buffer window (~bed - 4h onward). */
  isDinnerBufferOrLater: boolean;
  /** True when clock hour is at or past the user's personal caffeine cutoff (~bed - 7h). */
  isPastCaffeineCutoff: boolean;
  /** Phase of waking day relative to the user's sleep-wake schedule. */
  timeOfDayPhase: "morning" | "midday" | "afternoon" | "evening" | "night";
  /** Coarse advisor time-of-day relative to the user's sleep-wake schedule. */
  timeOfDay: "morning" | "afternoon" | "evening" | "late_night";
}

export const evaluateRelativeDayPosition = (
  decimalHour: number,
  schedule: CircadianSchedule,
): RelativeDayPosition => {
  const h = normalizeHour24(decimalHour);
  const hoursSinceWake = normalizeHour24(h - schedule.wakeHour);
  const hoursUntilWake = 24 - hoursSinceWake;

  // Pre-wake dawn buffer (e.g. 04:30–07:00 for standard, 06:00–08:30 for Cairo)
  const isPreWake =
    hoursSinceWake >= schedule.wakingSpanHours &&
    hoursUntilWake <= schedule.preWakeBufferHours;

  if (isPreWake) {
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

  // Sleeping window (past bedtime until pre-wake dawn buffer)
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

  const isDinnerBufferOrLater = hoursUntilBedtime <= 4.0;
  const isPastCaffeineCutoff = hoursUntilBedtime <= 7.0;

  // Relative phases anchored to waking span & hours-until-bed.
  // For standard (07:00–23:00, 16h):
  //   07:00–11:00 morning | 11:00–16:00 midday | 16:00–19:00 afternoon | 19:00–22:00 evening | 22:00+ night
  // For very_late Cairo/Riyadh/Madrid (08:30–01:00, 16.5h):
  //   08:30–12:38 morning | 12:38–17:47 midday | 17:47–20:53 afternoon | 20:53–00:00 evening | 00:00+ night
  const timeOfDayPhase: RelativeDayPosition["timeOfDayPhase"] =
    hoursUntilBedtime <= 1.0
      ? "night"
      : dayProgress < 0.25
        ? "morning"
        : dayProgress < 0.5625
          ? "midday"
          : dayProgress < 0.75
            ? "afternoon"
            : "evening";

  const timeOfDay: RelativeDayPosition["timeOfDay"] =
    hoursUntilBedtime <= 1.0
      ? "late_night"
      : dayProgress < 0.25
        ? "morning"
        : dayProgress < 0.625
          ? "afternoon"
          : "evening";

  return {
    dayProgress: Math.round(dayProgress * 100) / 100,
    remainingDayFraction,
    hoursUntilBedtime,
    isSleepWindow: false,
    isPreWake: false,
    isDinnerBufferOrLater,
    isPastCaffeineCutoff,
    timeOfDayPhase,
    timeOfDay,
  };
};

/**
 * Checks whether a timestamp's local clock hour sits inside the user's
 * personal late-dinner buffer window (~bed - 4h through sleep window).
 */
export const isHourInPersonalDinnerBuffer = (
  decimalHour: number,
  schedule: CircadianSchedule,
): boolean => evaluateRelativeDayPosition(decimalHour, schedule).isDinnerBufferOrLater;

/**
 * Checks whether a timestamp's local clock hour is at or past the user's
 * personal caffeine cutoff (~bed - 7h through sleep window).
 */
export const isHourPastPersonalCaffeineCutoff = (
  decimalHour: number,
  schedule: CircadianSchedule,
): boolean => evaluateRelativeDayPosition(decimalHour, schedule).isPastCaffeineCutoff;

/**
 * Checks whether a local HH:MM meal timestamp is past the user's personal
 * late-first-meal threshold (~wake + 4.5h).
 */
export const isLocalTimePastFirstMealThreshold = (
  hhmm: string,
  schedule: CircadianSchedule,
): boolean => {
  const mealDec = parseHHMMToDecimalHour(hhmm);
  if (mealDec === null) return false;
  const hoursSinceWake = normalizeHour24(mealDec - schedule.wakeHour);
  return hoursSinceWake >= 4.5 && hoursSinceWake < schedule.wakingSpanHours;
};
