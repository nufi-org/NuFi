import type { FoodItem } from "../../voiceMatcher";
import { escapeRegexLiteral, mergeVoiceLocalePacks } from "../locales/registry";
import type { VoiceDetectedMealSlot } from "../locales/types";
import type {
  VoiceConfiguredMealSlot,
  VoiceTimeClock,
  VoiceTimeOfDayPeriod,
} from "../schemas/contracts";
import { convertDigits, normalizeForMatch } from "./normalizeAndSegment";

export interface NormalizedConfiguredMealSlot {
  readonly id: string;
  readonly index: number; // 0-based live user order
  readonly position: number; // 1-based live user order
  readonly semanticType?: string;
  readonly label?: string;
  readonly aliases: readonly string[];
}

export interface DetectedMealSlotSpan {
  readonly slotId: string;
  readonly startIndex: number;
  readonly endIndex: number;
  readonly matchedPhrase: string;
}

export interface ExtractedTimeOfDay {
  readonly period?: VoiceTimeOfDayPeriod;
  readonly clock?: VoiceTimeClock;
  readonly rawLabel?: string;
}

const DEFAULT_FALLBACK_SLOTS: readonly VoiceConfiguredMealSlot[] = [
  { id: "breakfast", semanticType: "breakfast", label: "Breakfast" },
  { id: "lunch", semanticType: "lunch", label: "Lunch" },
  { id: "dinner", semanticType: "dinner", label: "Dinner" },
  { id: "snack", semanticType: "snack", label: "Snack" },
];

const ORDINAL_TO_POSITION: Readonly<Record<string, number>> = {
  // English ordinals (1..12; numeric forms like "meal 7", "meal #10" have no cap)
  first: 1,
  "1st": 1,
  second: 2,
  "2nd": 2,
  third: 3,
  "3rd": 3,
  fourth: 4,
  "4th": 4,
  fifth: 5,
  "5th": 5,
  sixth: 6,
  "6th": 6,
  seventh: 7,
  "7th": 7,
  eighth: 8,
  "8th": 8,
  ninth: 9,
  "9th": 9,
  tenth: 10,
  "10th": 10,
  eleventh: 11,
  "11th": 11,
  twelfth: 12,
  "12th": 12,
  // Arabic ordinals (normalized without hamza / taa marbuta issues)
  اول: 1,
  اولى: 1,
  الاول: 1,
  الاولى: 1,
  ثاني: 2,
  ثانيه: 2,
  ثانية: 2,
  الثاني: 2,
  الثانيه: 2,
  الثانية: 2,
  ثالث: 3,
  ثالثه: 3,
  ثالثة: 3,
  الثالث: 3,
  الثالثه: 3,
  الثالثة: 3,
  رابع: 4,
  رابعه: 4,
  رابعة: 4,
  الرابع: 4,
  الرابعه: 4,
  الرابعة: 4,
  خامس: 5,
  خامسه: 5,
  خامسة: 5,
  الخامس: 5,
  الخامسه: 5,
  الخامسة: 5,
  سادس: 6,
  سادسه: 6,
  سادسة: 6,
  السادس: 6,
  السادسه: 6,
  السادسة: 6,
  سابع: 7,
  سابعه: 7,
  سابعة: 7,
  السابع: 7,
  السابعه: 7,
  السابعة: 7,
  ثامن: 8,
  ثامنه: 8,
  ثامنة: 8,
  الثامن: 8,
  الثامنه: 8,
  الثامنة: 8,
  تاسع: 9,
  تاسعه: 9,
  تاسعة: 9,
  التاسع: 9,
  التاسعه: 9,
  التاسعة: 9,
  عاشر: 10,
  عاشره: 10,
  عاشرة: 10,
  العاشر: 10,
  العاشره: 10,
  العاشرة: 10,
};

const KNOWN_SEMANTIC_IDS: ReadonlySet<string> = new Set([
  "breakfast",
  "lunch",
  "dinner",
  "snack",
  "quick_meal",
  "pre_workout",
  "post_workout",
  "drink",
]);

const MEAL_NOUN_PATTERN =
  "(?:meal|slot|وجبه|وجبة|الوجبه|الوجبة)";

const NUMBERED_MEAL_REF_REGEX = new RegExp(
  `(?:^|\\s)${MEAL_NOUN_PATTERN}\\s*(?:#|no\\.?|number|رقم)?\\s*(\\d+)(?=\\s|$)`,
  "gi",
);

const ORDINAL_MEAL_REF_REGEX = new RegExp(
  `(?:^|\\s)(?:(?:${Object.keys(ORDINAL_TO_POSITION).sort((a, b) => b.length - a.length).map(escapeRegexLiteral).join("|")})\\s+${MEAL_NOUN_PATTERN}|${MEAL_NOUN_PATTERN}\\s+(?:${Object.keys(ORDINAL_TO_POSITION).sort((a, b) => b.length - a.length).map(escapeRegexLiteral).join("|")}))(?=\\s|$)`,
  "gi",
);

const normalizeForClock = (text: string): string =>
  convertDigits(text)
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const CLOCK_TIME_REGEX =
  /(?:^|\s)(?:(?:at|@|الساعه|ساعه)\s*)?(\d{1,2})(?::(\d{2}))\s*(am|pm|a\.m\.|p\.m\.|صباحا|صباح|مساءا|مساء|ظهرا|ظهر|عصرا|عصر|ليلا|ليل)?(?=\s|$)|(?:^|\s)(?:(?:at|@|الساعه|ساعه)\s*)(\d{1,2})\s*(am|pm|a\.m\.|p\.m\.|صباحا|صباح|مساءا|مساء|ظهرا|ظهر|عصرا|عصر|ليلا|ليل)(?=\s|$)|(?:^|\s)(?:الساعه|ساعه)\s*(\d{1,2})(?::(\d{2}))?(?:\s*(صباحا|صباح|مساءا|مساء|ظهرا|ظهر|عصرا|عصر|ليلا|ليل))?(?=\s|$)/i;

const CLOCK_MERIDIEM_TO_PERIOD = (
  rawMeridiem: string | undefined,
  hour24: number,
): VoiceTimeOfDayPeriod => {
  const m = rawMeridiem ? normalizeForMatch(rawMeridiem) : "";
  if (m === "صباحا" || m === "صباح") return "morning";
  if (m === "ظهرا" || m === "ظهر") return "noon";
  if (m === "عصرا" || m === "عصر") return "afternoon";
  if (m === "مساءا" || m === "مساء") return "evening";
  if (m === "ليلا" || m === "ليل") return "night";

  if (hour24 >= 5 && hour24 < 12) return "morning";
  if (hour24 >= 12 && hour24 < 14) return "noon";
  if (hour24 >= 14 && hour24 < 17) return "afternoon";
  if (hour24 >= 17 && hour24 < 21) return "evening";
  return "night";
};

const to24Hour = (hour: number, meridiemRaw?: string): number => {
  const m = meridiemRaw ? normalizeForMatch(meridiemRaw).replace(/\./g, "") : "";
  const isPm =
    m === "pm" ||
    m === "مساءا" ||
    m === "مساء" ||
    m === "ظهرا" ||
    m === "ظهر" ||
    m === "عصرا" ||
    m === "عصر" ||
    m === "ليلا" ||
    m === "ليل";
  const isAm = m === "am" || m === "صباحا" || m === "صباح";

  if (isPm && hour >= 1 && hour < 12) {
    return hour + 12;
  }
  if (isAm && hour === 12) {
    return 0;
  }
  return hour;
};

export const normalizeConfiguredMealSlots = (
  configuredSlots?: readonly (string | VoiceConfiguredMealSlot)[],
): NormalizedConfiguredMealSlot[] => {
  const source =
    configuredSlots && configuredSlots.length > 0
      ? configuredSlots
      : DEFAULT_FALLBACK_SLOTS;

  return source.map((entry, index) => {
    if (typeof entry === "string") {
      return {
        id: entry,
        index,
        position: index + 1,
        semanticType: KNOWN_SEMANTIC_IDS.has(entry) ? entry : undefined,
        label: entry,
        aliases: [],
      };
    }
    const inferredSemantic =
      entry.semanticType ??
      (KNOWN_SEMANTIC_IDS.has(entry.id) ? entry.id : undefined);
    return {
      id: entry.id,
      index,
      position: index + 1,
      semanticType: inferredSemantic,
      label: entry.label,
      aliases: entry.aliases ?? [],
    };
  });
};

const findSlotBySemantic = (
  semantic: string,
  slots: readonly NormalizedConfiguredMealSlot[],
): string | undefined => {
  const bySemantic = slots.find(
    (slot) => slot.semanticType === semantic || slot.id === semantic,
  );
  if (bySemantic) return bySemantic.id;
  return undefined;
};

const hasPhraseBoundary = (normText: string, normPhrase: string): boolean => {
  if (!normPhrase) return false;
  const re = new RegExp(`(?:^|\\s)${escapeRegexLiteral(normPhrase)}(?:\\s|$)`);
  return re.test(normText);
};

const findPhraseMatchIndex = (
  normText: string,
  normPhrase: string,
): { start: number; end: number } | null => {
  if (!normPhrase) return null;
  const re = new RegExp(`(?:^|\\s)(${escapeRegexLiteral(normPhrase)})(?=\\s|$)`);
  const match = re.exec(normText);
  if (!match || match.index === undefined) return null;
  const leadingSpace = match[0].startsWith(" ") ? 1 : 0;
  const start = match.index + leadingSpace;
  return { start, end: start + match[1].length };
};

const extractOrdinalPosition = (phrase: string): number | null => {
  const norm = normalizeForMatch(phrase);
  const tokens = norm.split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (tok in ORDINAL_TO_POSITION) {
      return ORDINAL_TO_POSITION[tok];
    }
  }
  return null;
};

/**
 * Dynamically resolves a meal reference (numeric position, ordinal, custom label/alias,
 * or semantic name) against the user's live ordered meal slots.
 * Never hardcodes slot 1 to breakfast and never caps slot count (supports 6+ slots).
 */
export const resolveMealSlotFromReference = (
  reference: string,
  configuredSlots?: readonly (string | VoiceConfiguredMealSlot)[],
): string | undefined => {
  const slots = normalizeConfiguredMealSlots(configuredSlots);
  const normRef = normalizeForMatch(reference);
  if (!normRef) return undefined;

  // 1. Direct canonical slot ID match
  const exactId = slots.find((slot) => normalizeForMatch(slot.id) === normRef);
  if (exactId) return exactId.id;

  // 2. Explicit custom label or alias match
  const byLabelOrAlias = slots.find((slot) => {
    const candidates = [slot.label, ...slot.aliases].filter(
      (value): value is string => Boolean(value),
    );
    return candidates.some((c) => normalizeForMatch(c) === normRef);
  });
  if (byLabelOrAlias) return byLabelOrAlias.id;

  // 3. Explicit numbered reference (e.g., "meal 1", "meal #7", "وجبة 1", "الوجبة رقم 3")
  NUMBERED_MEAL_REF_REGEX.lastIndex = 0;
  const numMatch = NUMBERED_MEAL_REF_REGEX.exec(normRef);
  if (numMatch && numMatch[1]) {
    const pos = Number.parseInt(numMatch[1], 10);
    if (Number.isFinite(pos) && pos >= 1 && pos <= slots.length) {
      return slots[pos - 1].id;
    }
    return undefined;
  }

  // 4. Bare numeric reference ("1", "7") when explicitly passed as a reference string
  if (/^\d+$/.test(normRef)) {
    const pos = Number.parseInt(normRef, 10);
    if (Number.isFinite(pos) && pos >= 1 && pos <= slots.length) {
      return slots[pos - 1].id;
    }
    return undefined;
  }

  // 5. Ordinal reference ("first meal", "الوجبة الأولى", "second meal")
  const ordPos = extractOrdinalPosition(normRef);
  if (ordPos !== null && ordPos >= 1 && ordPos <= slots.length) {
    return slots[ordPos - 1].id;
  }

  // 6. Semantic phrase match mapped against configured slots (read dynamically for runtime locale packs)
  const hasExplicitConfiguredList = Boolean(
    configuredSlots && configuredSlots.length > 0,
  );
  const activeMealTimePhrases = mergeVoiceLocalePacks().mealTimePhrases;
  for (const rule of activeMealTimePhrases) {
    if (hasPhraseBoundary(normRef, normalizeForMatch(rule.phrase))) {
      const resolved = findSlotBySemantic(rule.mealTime, slots);
      if (resolved) return resolved;
      return hasExplicitConfiguredList ? undefined : rule.mealTime;
    }
  }

  return undefined;
};

const spansOverlap = (
  a: { startIndex: number; endIndex: number },
  b: { startIndex: number; endIndex: number },
): boolean => a.startIndex < b.endIndex && b.startIndex < a.endIndex;

const findConfiguredLabelCandidates = (
  norm: string,
  slots: readonly NormalizedConfiguredMealSlot[],
): DetectedMealSlotSpan[] => {
  const labelEntries: { phrase: string; slotId: string }[] = [];
  for (const slot of slots) {
    const values = [slot.label, ...slot.aliases].filter(
      (value): value is string => Boolean(value && value.trim()),
    );
    for (const value of values) {
      const phrase = normalizeForMatch(value);
      if (phrase.length >= 2) labelEntries.push({ phrase, slotId: slot.id });
    }
  }
  labelEntries.sort((a, b) => b.phrase.length - a.phrase.length);

  const candidates: DetectedMealSlotSpan[] = [];
  for (const entry of labelEntries) {
    const re = new RegExp(`(?:^|\\s)(${escapeRegexLiteral(entry.phrase)})(?=\\s|$)`, "g");
    let match: RegExpExecArray | null;
    while ((match = re.exec(norm)) !== null) {
      const leading = match[0].startsWith(" ") ? 1 : 0;
      const startIndex = match.index + leading;
      candidates.push({
        slotId: entry.slotId,
        startIndex,
        endIndex: startIndex + match[1].length,
        matchedPhrase: match[1],
      });
    }
  }
  return candidates;
};

const findNumberedMealCandidates = (
  norm: string,
  slots: readonly NormalizedConfiguredMealSlot[],
): DetectedMealSlotSpan[] => {
  const candidates: DetectedMealSlotSpan[] = [];
  NUMBERED_MEAL_REF_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = NUMBERED_MEAL_REF_REGEX.exec(norm)) !== null) {
    const position = Number.parseInt(match[1], 10);
    if (Number.isFinite(position) && position >= 1 && position <= slots.length) {
      const leading = match[0].startsWith(" ") ? 1 : 0;
      const startIndex = match.index + leading;
      const matchedPhrase = match[0].trim();
      candidates.push({
        slotId: slots[position - 1].id,
        startIndex,
        endIndex: startIndex + matchedPhrase.length,
        matchedPhrase,
      });
    }
  }
  return candidates;
};

const findOrdinalMealCandidates = (
  norm: string,
  slots: readonly NormalizedConfiguredMealSlot[],
): DetectedMealSlotSpan[] => {
  const candidates: DetectedMealSlotSpan[] = [];
  ORDINAL_MEAL_REF_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = ORDINAL_MEAL_REF_REGEX.exec(norm)) !== null) {
    const matchedPhrase = match[0].trim();
    const position = extractOrdinalPosition(matchedPhrase);
    if (position !== null && position >= 1 && position <= slots.length) {
      const leading = match[0].startsWith(" ") ? 1 : 0;
      const startIndex = match.index + leading;
      candidates.push({
        slotId: slots[position - 1].id,
        startIndex,
        endIndex: startIndex + matchedPhrase.length,
        matchedPhrase,
      });
    }
  }
  return candidates;
};

const findSemanticMealCandidates = (
  norm: string,
  slots: readonly NormalizedConfiguredMealSlot[],
  hasExplicitConfiguredList: boolean,
): DetectedMealSlotSpan[] => {
  const candidates: DetectedMealSlotSpan[] = [];
  for (const rule of mergeVoiceLocalePacks().mealTimePhrases) {
    const normPhrase = normalizeForMatch(rule.phrase);
    const match = findPhraseMatchIndex(norm, normPhrase);
    if (!match) continue;
    const resolvedSlot = findSlotBySemantic(rule.mealTime, slots);
    const slotId = resolvedSlot ?? (hasExplicitConfiguredList ? undefined : rule.mealTime);
    if (!slotId) continue;
    candidates.push({
      slotId,
      startIndex: match.start,
      endIndex: match.end,
      matchedPhrase: normPhrase,
    });
  }
  return candidates;
};

const selectNonOverlappingMealCandidates = (
  candidates: DetectedMealSlotSpan[],
): DetectedMealSlotSpan[] => {
  candidates.sort((a, b) => {
    const lenDiff = (b.endIndex - b.startIndex) - (a.endIndex - a.startIndex);
    if (lenDiff !== 0) return lenDiff;
    return a.startIndex - b.startIndex;
  });

  const accepted: DetectedMealSlotSpan[] = [];
  for (const candidate of candidates) {
    if (accepted.some((existing) => spansOverlap(existing, candidate))) continue;
    accepted.push(candidate);
  }
  accepted.sort((a, b) => a.startIndex - b.startIndex);
  return accepted;
};

/**
 * Extracts all explicit meal-slot references from a transcript in utterance order,
 * supporting custom user-ordered slots (e.g. a user-added meal 1 before breakfast),
 * arbitrary slot counts (6+), custom labels/aliases, and semantic meal names.
 */
export const extractAllMealSlotsWithPositions = (
  rawTranscript: string,
  configuredSlots?: readonly (string | VoiceConfiguredMealSlot)[],
): DetectedMealSlotSpan[] => {
  const norm = normalizeForMatch(rawTranscript);
  if (!norm) return [];

  const slots = normalizeConfiguredMealSlots(configuredSlots);
  const hasExplicitConfiguredList = Boolean(
    configuredSlots && configuredSlots.length > 0,
  );
  // Keep configured labels first so an exact label like "Meal 1" wins equal-span ties.
  const candidates = [
    ...findConfiguredLabelCandidates(norm, slots),
    ...findNumberedMealCandidates(norm, slots),
    ...findOrdinalMealCandidates(norm, slots),
    ...findSemanticMealCandidates(norm, slots, hasExplicitConfiguredList),
  ];
  return selectNonOverlappingMealCandidates(candidates);
};

/**
 * Extracts time-of-day / clock schedule independently from meal-slot references.
 * E.g. "الإفطار 5 بيضات مساءً" -> period: "evening" without touching meal slot.
 */
export const extractTimeOfDayFromTranscript = (
  rawTranscript: string,
): ExtractedTimeOfDay | undefined => {
  const norm = normalizeForMatch(convertDigits(rawTranscript));
  if (!norm) return undefined;

  // 1. Check explicit clock time (normalize Arabic tanween while keeping ':' intact)
  const clockRawText = normalizeForClock(rawTranscript);
  const clockMatch = CLOCK_TIME_REGEX.exec(clockRawText);
  let clock: VoiceTimeClock | undefined;
  let periodFromClock: VoiceTimeOfDayPeriod | undefined;
  let clockRawLabel: string | undefined;

  if (clockMatch) {
    const hStr = clockMatch[1] ?? clockMatch[4] ?? clockMatch[6];
    const mStr = clockMatch[2] ?? clockMatch[7] ?? "0";
    const meridiem = clockMatch[3] ?? clockMatch[5] ?? clockMatch[8];
    const rawHour = Number.parseInt(hStr, 10);
    const minute = Number.parseInt(mStr, 10);
    if (
      Number.isFinite(rawHour) &&
      rawHour >= 0 &&
      rawHour <= 23 &&
      Number.isFinite(minute) &&
      minute >= 0 &&
      minute <= 59
    ) {
      const hour24 = to24Hour(rawHour, meridiem);
      if (hour24 >= 0 && hour24 <= 23) {
        clock = { hour: hour24, minute };
        periodFromClock = CLOCK_MERIDIEM_TO_PERIOD(meridiem, hour24);
        clockRawLabel = clockMatch[0].trim();
      }
    }
  }

  // 2. Check explicit time-of-day phrase dynamically so runtime locale packs apply
  const activeTimePhrases = mergeVoiceLocalePacks().timeOfDayPhrases;

  for (const rule of activeTimePhrases) {
    const normPhrase = normalizeForMatch(rule.phrase);
    if (hasPhraseBoundary(norm, normPhrase)) {
      return {
        period: rule.period,
        ...(clock ? { clock } : {}),
        rawLabel: clockRawLabel ?? rule.phrase,
      };
    }
  }

  if (clock) {
    return {
      period: periodFromClock,
      clock,
      rawLabel: clockRawLabel,
    };
  }

  return undefined;
};

/**
 * Strips standalone explicit numbered/ordinal meal references ("meal 1", "الوجبة الأولى")
 * and clock tokens ("8:30 pm", "الساعة 8") from a segment before food matching.
 */
export const stripMealReferenceAndClockTokens = (
  segment: string,
  configuredSlots?: readonly (string | VoiceConfiguredMealSlot)[],
  catalogFoods?: readonly FoodItem[],
): string => {
  let clockOut = normalizeForClock(segment);

  // Strip explicit clock expressions while ':' is still preserved
  clockOut = clockOut.replace(
    /(?:^|\s)(?:(?:at|@|الساعه|ساعه)\s*)?\d{1,2}:\d{2}\s*(?:am|pm|a\.m\.|p\.m\.|صباحا|صباح|مساءا|مساء|ظهرا|ظهر|عصرا|عصر|ليلا|ليل)?(?=\s|$)/gi,
    " ",
  );
  clockOut = clockOut.replace(
    /(?:^|\s)(?:(?:at|@|الساعه|ساعه)\s*)?\d{1,2}\s*(?:am|pm|a\.m\.|p\.m\.)(?=\s|$)/gi,
    " ",
  );
  clockOut = clockOut.replace(
    /(?:^|\s)(?:الساعه|ساعه)\s*\d{1,2}(?:\s*(?:صباحا|صباح|مساءا|مساء|ظهرا|ظهر|عصرا|عصر|ليلا|ليل))?(?=\s|$)/gi,
    " ",
  );

  let norm = normalizeForMatch(clockOut);

  // Strip explicit numbered/ordinal meal references
  NUMBERED_MEAL_REF_REGEX.lastIndex = 0;
  norm = norm.replace(NUMBERED_MEAL_REF_REGEX, " ");
  ORDINAL_MEAL_REF_REGEX.lastIndex = 0;
  norm = norm.replace(ORDINAL_MEAL_REF_REGEX, " ");

  // Strip explicit custom slot labels, preserving a label if it matches a catalog food and removing it leaves no food text
  if (configuredSlots && configuredSlots.length > 0) {
    const foodNameSet = new Set<string>();
    if (catalogFoods) {
      for (const food of catalogFoods) {
        for (const name of [food.name, food.name_en, food.name_ar]) {
          if (!name) continue;
          const nn = normalizeForMatch(name);
          if (nn) foodNameSet.add(nn);
        }
      }
    }
    const slots = normalizeConfiguredMealSlots(configuredSlots);
    for (const slot of slots) {
      for (const candidate of [slot.label, ...slot.aliases]) {
        if (!candidate) continue;
        const normLabel = normalizeForMatch(candidate);
        if (!normLabel || normLabel.length < 2) continue;
        const re = new RegExp(`(?:^|\\s)${escapeRegexLiteral(normLabel)}(?=\\s|$)`, "g");
        if (!re.test(norm)) continue;
        re.lastIndex = 0;
        const strippedCandidate = norm.replace(re, " ").replace(/\s+/g, " ").trim();
        const remainingHasLetters = /[\p{L}]{2,}/u.test(strippedCandidate);
        if (foodNameSet.has(normLabel) && !remainingHasLetters) {
          continue;
        }
        norm = strippedCandidate;
      }
    }
  }

  return norm.replace(/\s+/g, " ").trim();
};

export interface MealSlotOverrideInput {
  readonly currentSlotId: string;
  readonly isManuallyOverridden: boolean;
  readonly nextDetectedSlotId?: string | null;
  readonly configuredSlots?: readonly (string | VoiceConfiguredMealSlot)[];
}

/**
 * Manual meal-slot override persists EXCEPT when a new utterance explicitly states
 * a concrete meal/slot whose resolved canonical ID differs from that override.
 */
export const resolveMealSlotOverrideUpdate = (
  input: MealSlotOverrideInput,
): { slotId: string; isManuallyOverridden: boolean } => {
  const canonicalCurrent =
    resolveMealSlotFromReference(input.currentSlotId, input.configuredSlots) ??
    input.currentSlotId;

  const rawNext = input.nextDetectedSlotId?.trim();
  if (!rawNext) {
    return {
      slotId: canonicalCurrent,
      isManuallyOverridden: input.isManuallyOverridden,
    };
  }

  const canonicalNext =
    resolveMealSlotFromReference(rawNext, input.configuredSlots) ?? rawNext;

  if (!input.isManuallyOverridden) {
    return {
      slotId: canonicalNext,
      isManuallyOverridden: false,
    };
  }

  if (canonicalNext !== canonicalCurrent) {
    return {
      slotId: canonicalNext,
      isManuallyOverridden: false,
    };
  }

  return {
    slotId: canonicalCurrent,
    isManuallyOverridden: true,
  };
};

export interface TimeOverrideInput {
  readonly currentTime?: string | null;
  readonly isManuallyOverridden: boolean;
  readonly nextTime?: string | null;
}

/**
 * Manual time-of-day / schedule override persists EXCEPT when a new utterance
 * explicitly states a different time.
 */
export const resolveTimeOverrideUpdate = (
  input: TimeOverrideInput,
): { time: string | undefined; isManuallyOverridden: boolean } => {
  const current = input.currentTime?.trim() || undefined;
  const next = input.nextTime?.trim() || undefined;

  if (!next) {
    return {
      time: current,
      isManuallyOverridden: input.isManuallyOverridden,
    };
  }

  if (!input.isManuallyOverridden) {
    return {
      time: next,
      isManuallyOverridden: false,
    };
  }

  if (normalizeForMatch(next) !== normalizeForMatch(current ?? "")) {
    return {
      time: next,
      isManuallyOverridden: false,
    };
  }

  return {
    time: current,
    isManuallyOverridden: true,
  };
};

export const mapSemanticFallbackMealTime = (
  slotId: string | undefined,
  configuredSlots?: readonly (string | VoiceConfiguredMealSlot)[],
): VoiceDetectedMealSlot | undefined => {
  if (!slotId) return undefined;
  if (KNOWN_SEMANTIC_IDS.has(slotId)) {
    return slotId as VoiceDetectedMealSlot;
  }
  const slots = normalizeConfiguredMealSlots(configuredSlots);
  const found = slots.find((s) => s.id === slotId);
  if (found?.semanticType && KNOWN_SEMANTIC_IDS.has(found.semanticType)) {
    return found.semanticType as VoiceDetectedMealSlot;
  }
  return undefined;
};
