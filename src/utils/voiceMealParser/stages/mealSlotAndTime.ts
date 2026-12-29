import type { FoodItem } from "../../voiceMatcher";
import { escapeRegexLiteral, mergeVoiceLocalePacks } from "../locales/registry";
import type { VoiceDetectedMealSlot } from "../locales/types";
import type {
  VoiceConfiguredMealSlot,
  VoiceTimeClock,
  VoiceTimeOfDayPeriod,
} from "../schemas/contracts";
import { convertDigits, normalizeForMatch } from "./normalizeAndSegment";

type TextArg = string | { readonly text: string };
type NumberArg = number | { readonly value: number };
type BooleanArg = boolean | { readonly value: boolean };
const readText = (input: TextArg): string =>
  typeof input === "string" ? input : input.text;
const readNumber = (input: NumberArg): number =>
  typeof input === "number" ? input : input.value;
const readBoolean = (input: BooleanArg): boolean =>
  typeof input === "boolean" ? input : input.value;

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
  String.raw`(?:^|\s)${MEAL_NOUN_PATTERN}\s*(?:#|no\.?|number|رقم)?\s*(\d+)(?=\s|$)`,
  "gi",
);

const ORDINAL_MEAL_REF_REGEX = new RegExp(
  String.raw`(?:^|\s)(?:(?:${Object.keys(ORDINAL_TO_POSITION).sort((a, b) => b.length - a.length).map(escapeRegexLiteral).join("|")})\s+${MEAL_NOUN_PATTERN}|${MEAL_NOUN_PATTERN}\s+(?:${Object.keys(ORDINAL_TO_POSITION).sort((a, b) => b.length - a.length).map(escapeRegexLiteral).join("|")}))(?=\s|$)`,
  "gi",
);

const normalizeForClock = (textInput: TextArg): string =>
  convertDigits(readText(textInput))
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replaceAll("ة", "ه")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();

const CLOCK_PREFIX = "(?:at|@|الساعه|ساعه)";
const ENGLISH_MERIDIEM = String.raw`(?:am|pm|a\.m\.|p\.m\.)`;
const ARABIC_MERIDIEM =
  "(?:صباحا|صباح|مساءا|مساء|ظهرا|ظهر|عصرا|عصر|ليلا|ليل)";
const ALL_MERIDIEM = `(?:${ENGLISH_MERIDIEM}|${ARABIC_MERIDIEM})`;
const CLOCK_WITH_MINUTES = new RegExp(
  String.raw`(?:^|\s)(?:${CLOCK_PREFIX}\s*)?(\d{1,2}):(\d{2})\s*(${ALL_MERIDIEM})?(?=\s|$)`,
  "i",
);
const CLOCK_WITH_MERIDIEM = new RegExp(
  String.raw`(?:^|\s)${CLOCK_PREFIX}\s*(\d{1,2})\s*(${ALL_MERIDIEM})(?=\s|$)`,
  "i",
);
const ARABIC_CLOCK = new RegExp(
  String.raw`(?:^|\s)(?:الساعه|ساعه)\s*(\d{1,2})(?::(\d{2}))?(?:\s*(${ARABIC_MERIDIEM}))?(?=\s|$)`,
  "i",
);
const CLOCK_TOKEN_PATTERNS = [
  new RegExp(
    String.raw`(?:^|\s)(?:${CLOCK_PREFIX}\s*)?\d{1,2}:\d{2}\s*${ALL_MERIDIEM}(?=\s|$)`,
    "gi",
  ),
  new RegExp(
    String.raw`(?:^|\s)(?:${CLOCK_PREFIX}\s*)?\d{1,2}:\d{2}(?=\s|$)`,
    "gi",
  ),
  new RegExp(
    String.raw`(?:^|\s)(?:${CLOCK_PREFIX}\s*)?\d{1,2}\s*${ENGLISH_MERIDIEM}(?=\s|$)`,
    "gi",
  ),
  new RegExp(
    String.raw`(?:^|\s)(?:الساعه|ساعه)\s*\d{1,2}(?:\s*${ARABIC_MERIDIEM})?(?=\s|$)`,
    "gi",
  ),
];
const ARABIC_MERIDIEM_PERIODS: Readonly<
  Record<string, VoiceTimeOfDayPeriod>
> = {
  صباحا: "morning",
  صباح: "morning",
  ظهرا: "noon",
  ظهر: "noon",
  عصرا: "afternoon",
  عصر: "afternoon",
  مساءا: "evening",
  مساء: "evening",
  ليلا: "night",
  ليل: "night",
};
const PM_MERIDIEMS = new Set([
  "pm",
  "مساءا",
  "مساء",
  "ظهرا",
  "ظهر",
  "عصرا",
  "عصر",
  "ليلا",
  "ليل",
]);
const AM_MERIDIEMS = new Set(["am", "صباحا", "صباح"]);

const CLOCK_PERIOD_RANGES: readonly {
  startHour: number;
  endHour: number;
  period: VoiceTimeOfDayPeriod;
}[] = [
  { startHour: 5, endHour: 12, period: "morning" },
  { startHour: 12, endHour: 14, period: "noon" },
  { startHour: 14, endHour: 17, period: "afternoon" },
  { startHour: 17, endHour: 21, period: "evening" },
];

const inferPeriodFromHour = (hour24Input: NumberArg): VoiceTimeOfDayPeriod => {
  const hour24 = readNumber(hour24Input);
  const matchingRange = CLOCK_PERIOD_RANGES.find(
    ({ startHour, endHour }) => hour24 >= startHour && hour24 < endHour,
  );
  if (matchingRange) return matchingRange.period;
  return "night";
};

const resolveClockPeriod = (
  rawMeridiem: TextArg | undefined,
  hour24Input: NumberArg,
): VoiceTimeOfDayPeriod =>
  (rawMeridiem
    ? ARABIC_MERIDIEM_PERIODS[normalizeForMatch(readText(rawMeridiem))]
    : undefined) ?? inferPeriodFromHour(hour24Input);

const to24Hour = (hourInput: NumberArg, meridiemRaw?: TextArg): number => {
  const hour = readNumber(hourInput);
  const normalized = meridiemRaw
    ? normalizeForMatch(readText(meridiemRaw)).replaceAll(".", "")
    : "";
  if (!PM_MERIDIEMS.has(normalized)) {
    return AM_MERIDIEMS.has(normalized) && hour === 12 ? 0 : hour;
  }
  if (hour < 1 || hour >= 12) return hour;
  return hour + 12;
};

interface ClockMatch {
  match: RegExpExecArray;
  hour: string;
  minute: string;
  meridiem?: string;
}

const findClockMatch = (textInput: TextArg): ClockMatch | undefined => {
  const text = readText(textInput);
  const minuteMatch = CLOCK_WITH_MINUTES.exec(text);
  if (minuteMatch) {
    return {
      match: minuteMatch,
      hour: minuteMatch[1],
      minute: minuteMatch[2],
      meridiem: minuteMatch[3],
    };
  }

  const meridiemMatch = CLOCK_WITH_MERIDIEM.exec(text);
  if (meridiemMatch) {
    return {
      match: meridiemMatch,
      hour: meridiemMatch[1],
      minute: "0",
      meridiem: meridiemMatch[2],
    };
  }

  const arabicMatch = ARABIC_CLOCK.exec(text);
  if (!arabicMatch) return undefined;
  return {
    match: arabicMatch,
    hour: arabicMatch[1],
    minute: arabicMatch[2] ?? "0",
    meridiem: arabicMatch[3],
  };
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
  semanticInput: TextArg,
  slots: readonly NormalizedConfiguredMealSlot[],
): string | undefined => {
  const semantic = readText(semanticInput);
  const bySemantic = slots.find(
    (slot) => slot.semanticType === semantic || slot.id === semantic,
  );
  if (bySemantic) return bySemantic.id;
  return undefined;
};

const hasPhraseBoundary = (normTextInput: TextArg, normPhraseInput: TextArg): boolean => {
  const normText = readText(normTextInput);
  const normPhrase = readText(normPhraseInput);
  if (!normPhrase) return false;
  const re = new RegExp(
    String.raw`(?:^|\s)${escapeRegexLiteral(normPhrase)}(?:\s|$)`,
  );
  return re.test(normText);
};

const findPhraseMatchIndex = (
  normText: TextArg,
  normPhrase: TextArg,
): { start: number; end: number } | null => {
  const match = findAllPhraseMatches(normText, normPhrase)[0];
  return match ? { start: match.startIndex, end: match.endIndex } : null;
};

const extractOrdinalPosition = (phraseInput: TextArg): number | null => {
  const norm = normalizeForMatch(readText(phraseInput));
  const tokens = norm.split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (tok in ORDINAL_TO_POSITION) {
      return ORDINAL_TO_POSITION[tok];
    }
  }
  return null;
};

const getSlotAtPosition = (
  positionInput: NumberArg,
  slots: readonly NormalizedConfiguredMealSlot[],
): string | undefined => {
  const position = readNumber(positionInput);
  return Number.isInteger(position) && position >= 1 && position <= slots.length
    ? slots[position - 1].id
    : undefined;
};

const resolveExplicitMealPosition = (
  normRefInput: TextArg,
  slots: readonly NormalizedConfiguredMealSlot[],
): { matched: boolean; slotId?: string } => {
  const normRef = readText(normRefInput);
  NUMBERED_MEAL_REF_REGEX.lastIndex = 0;
  const numberedMatch = NUMBERED_MEAL_REF_REGEX.exec(normRef);
  if (numberedMatch?.[1]) {
    return {
      matched: true,
      slotId: getSlotAtPosition(Number.parseInt(numberedMatch[1], 10), slots),
    };
  }

  if (/^\d+$/.test(normRef)) {
    return {
      matched: true,
      slotId: getSlotAtPosition(Number.parseInt(normRef, 10), slots),
    };
  }

  const ordinalPosition = extractOrdinalPosition(normRef);
  const slotId =
    ordinalPosition === null
      ? undefined
      : getSlotAtPosition(ordinalPosition, slots);
  return { matched: Boolean(slotId), slotId };
};

const resolveSemanticMealReference = (
  normRef: TextArg,
  slots: readonly NormalizedConfiguredMealSlot[],
  hasExplicitConfiguredListInput: BooleanArg,
): string | undefined => {
  const hasExplicitConfiguredList = readBoolean(hasExplicitConfiguredListInput);
  for (const rule of mergeVoiceLocalePacks().mealTimePhrases) {
    if (!hasPhraseBoundary(normRef, normalizeForMatch(rule.phrase))) continue;
    return (
      findSlotBySemantic(rule.mealTime, slots) ??
      (hasExplicitConfiguredList ? undefined : rule.mealTime)
    );
  }
  return undefined;
};

/**
 * Dynamically resolves a meal reference (numeric position, ordinal, custom label/alias,
 * or semantic name) against the user's live ordered meal slots.
 * Never hardcodes slot 1 to breakfast and never caps slot count (supports 6+ slots).
 */
export const resolveMealSlotFromReference = (
  reference: TextArg,
  configuredSlots?: readonly (string | VoiceConfiguredMealSlot)[],
): string | undefined => {
  const slots = normalizeConfiguredMealSlots(configuredSlots);
  const normRef = normalizeForMatch(readText(reference));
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

  // Numeric and ordinal references resolve against the live configured order.
  const positioned = resolveExplicitMealPosition(normRef, slots);
  if (positioned.matched) return positioned.slotId;

  // Semantic phrases map through the configured slots when the list is explicit.
  const hasExplicitConfiguredList = Boolean(
    configuredSlots && configuredSlots.length > 0,
  );
  return resolveSemanticMealReference(
    normRef,
    slots,
    hasExplicitConfiguredList,
  );
};

const spansOverlap = (
  a: { startIndex: number; endIndex: number },
  b: { startIndex: number; endIndex: number },
): boolean => a.startIndex < b.endIndex && b.startIndex < a.endIndex;

const findAllPhraseMatches = (
  textInput: TextArg,
  phraseInput: TextArg,
): { startIndex: number; endIndex: number }[] => {
  const text = readText(textInput);
  const phrase = readText(phraseInput);
  if (!phrase) return [];
  const regex = new RegExp(
    String.raw`(?:^|\s)(${escapeRegexLiteral(phrase)})(?=\s|$)`,
    "g",
  );
  const matches: { startIndex: number; endIndex: number }[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const startIndex = match.index + Number(match[0].startsWith(" "));
    matches.push({ startIndex, endIndex: startIndex + match[1].length });
  }
  return matches;
};

const findConfiguredLabelCandidates = (
  normInput: TextArg,
  slots: readonly NormalizedConfiguredMealSlot[],
): DetectedMealSlotSpan[] => {
  const norm = readText(normInput);
  const labelEntries = slots.flatMap((slot) =>
    [slot.label, ...slot.aliases]
      .filter((value): value is string => Boolean(value?.trim()))
      .map((value) => ({
        phrase: normalizeForMatch(value),
        slotId: slot.id,
      }))
      .filter((entry) => entry.phrase.length >= 2),
  );
  labelEntries.sort((a, b) => b.phrase.length - a.phrase.length);

  return labelEntries.flatMap(({ phrase, slotId }) =>
    findAllPhraseMatches(norm, phrase).map((match) => ({
      slotId,
      ...match,
      matchedPhrase: norm.slice(match.startIndex, match.endIndex),
    })),
  );
};

const findAllPositionedMealCandidates = (
  normInput: TextArg,
  slots: readonly NormalizedConfiguredMealSlot[],
  regex: RegExp,
  resolvePosition: (match: RegExpExecArray) => number | null,
): DetectedMealSlotSpan[] => {
  const norm = readText(normInput);
  const candidates: DetectedMealSlotSpan[] = [];
  regex.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(norm)) !== null) {
    const position = resolvePosition(match);
    const slotId = position === null ? undefined : getSlotAtPosition(position, slots);
    if (!slotId) continue;
    const matchedPhrase = match[0].trim();
    const startIndex = match.index + Number(match[0].startsWith(" "));
    candidates.push({
      slotId,
      startIndex,
      endIndex: startIndex + matchedPhrase.length,
      matchedPhrase,
    });
  }
  return candidates;
};

const findNumberedMealCandidates = (
  norm: TextArg,
  slots: readonly NormalizedConfiguredMealSlot[],
): DetectedMealSlotSpan[] =>
  findAllPositionedMealCandidates(
    norm,
    slots,
    NUMBERED_MEAL_REF_REGEX,
    (match) => Number.parseInt(match[1], 10),
  );

const findOrdinalMealCandidates = (
  norm: TextArg,
  slots: readonly NormalizedConfiguredMealSlot[],
): DetectedMealSlotSpan[] =>
  findAllPositionedMealCandidates(
    norm,
    slots,
    ORDINAL_MEAL_REF_REGEX,
    (match) => extractOrdinalPosition(match[0].trim()),
  );

const findSemanticMealCandidates = (
  normInput: TextArg,
  slots: readonly NormalizedConfiguredMealSlot[],
  hasExplicitConfiguredListInput: BooleanArg,
): DetectedMealSlotSpan[] => {
  const norm = readText(normInput);
  const hasExplicitConfiguredList = readBoolean(hasExplicitConfiguredListInput);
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
  rawTranscript: TextArg,
  configuredSlots?: readonly (string | VoiceConfiguredMealSlot)[],
): DetectedMealSlotSpan[] => {
  const norm = normalizeForMatch(readText(rawTranscript));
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
  rawTranscript: TextArg,
): ExtractedTimeOfDay | undefined => {
  const rawText = readText(rawTranscript);
  const norm = normalizeForMatch(convertDigits(rawText));
  if (!norm) return undefined;

  const clockDetails = extractClockTime(rawText);
  return resolveTimeOfDayPhrase(norm, clockDetails) ?? clockDetails;
};

const resolveTimeOfDayPhrase = (
  normInput: TextArg,
  clockDetails: ExtractedClockTime | undefined,
): ExtractedTimeOfDay | undefined => {
  const norm = readText(normInput);
  for (const rule of mergeVoiceLocalePacks().timeOfDayPhrases) {
    const normPhrase = normalizeForMatch(rule.phrase);
    if (hasPhraseBoundary(norm, normPhrase)) {
      return {
        period: rule.period,
        ...(clockDetails ? { clock: clockDetails.clock } : {}),
        rawLabel: clockDetails?.rawLabel ?? rule.phrase,
      };
    }
  }
  return undefined;
};

interface ExtractedClockTime {
  clock: VoiceTimeClock;
  period: VoiceTimeOfDayPeriod;
  rawLabel: string;
}

const isValidClockParts = (hourInput: NumberArg, minuteInput: NumberArg): boolean => {
  const hour = readNumber(hourInput);
  const minute = readNumber(minuteInput);
  return (
    Number.isInteger(hour) &&
    hour >= 0 &&
    hour <= 23 &&
    Number.isInteger(minute) &&
    minute >= 0 &&
    minute <= 59
  );
};

const extractClockTime = (rawTranscript: TextArg): ExtractedClockTime | undefined => {
  const clockMatch = findClockMatch(normalizeForClock(rawTranscript));
  if (!clockMatch) return undefined;

  const rawHour = Number.parseInt(clockMatch.hour, 10);
  const minute = Number.parseInt(clockMatch.minute, 10);
  if (!isValidClockParts(rawHour, minute)) return undefined;

  const hour = to24Hour(rawHour, clockMatch.meridiem);
  if (hour < 0 || hour > 23) return undefined;

  return {
    clock: { hour, minute },
    period: resolveClockPeriod(clockMatch.meridiem, hour),
    rawLabel: clockMatch.match[0].trim(),
  };
};

const stripClockTokens = (input: TextArg): string =>
  CLOCK_TOKEN_PATTERNS.reduce(
    (text, pattern) => text.replace(pattern, " "),
    readText(input),
  );

const collectCatalogFoodNames = (
  catalogFoods: readonly FoodItem[] | undefined,
): Set<string> => {
  const foodNames = new Set<string>();
  for (const food of catalogFoods ?? []) {
    for (const name of [food.name, food.name_en, food.name_ar]) {
      if (!name) continue;
      const normalized = normalizeForMatch(name);
      if (normalized) foodNames.add(normalized);
    }
  }
  return foodNames;
};

const stripConfiguredSlotLabel = (
  inputArg: TextArg,
  labelArg: TextArg,
  foodNames: ReadonlySet<string>,
): string => {
  const input = readText(inputArg);
  const label = readText(labelArg);
  const matches = new RegExp(
    String.raw`(?:^|\s)${escapeRegexLiteral(label)}(?=\s|$)`,
    "g",
  );
  if (!matches.test(input)) return input;
  matches.lastIndex = 0;
  const remaining = input.replace(matches, " ").replace(/\s+/g, " ").trim();
  const hasRemainingWords = /\p{L}{2,}/u.test(remaining);
  return foodNames.has(label) && !hasRemainingWords ? input : remaining;
};

const stripConfiguredSlotLabels = (
  inputArg: TextArg,
  configuredSlots: readonly (string | VoiceConfiguredMealSlot)[],
  catalogFoods: readonly FoodItem[] | undefined,
): string => {
  const input = readText(inputArg);
  const foodNames = collectCatalogFoodNames(catalogFoods);
  const normalizedLabels = normalizeConfiguredMealSlots(configuredSlots)
    .flatMap((slot) => [slot.label, ...slot.aliases])
    .filter((candidate): candidate is string => Boolean(candidate))
    .map(normalizeForMatch)
    .filter((label) => label.length >= 2);
  return normalizedLabels.reduce(
    (remaining, label) =>
      stripConfiguredSlotLabel(remaining, label, foodNames),
    input,
  );
};

/**
 * Strips standalone explicit numbered/ordinal meal references ("meal 1", "الوجبة الأولى")
 * and clock tokens ("8:30 pm", "الساعة 8") from a segment before food matching.
 */
export const stripMealReferenceAndClockTokens = (
  segment: TextArg,
  configuredSlots?: readonly (string | VoiceConfiguredMealSlot)[],
  catalogFoods?: readonly FoodItem[],
): string => {
  const withoutClocks = normalizeForMatch(stripClockTokens(normalizeForClock(segment)));
  NUMBERED_MEAL_REF_REGEX.lastIndex = 0;
  const withoutNumberedReferences = withoutClocks.replace(
    NUMBERED_MEAL_REF_REGEX,
    " ",
  );
  ORDINAL_MEAL_REF_REGEX.lastIndex = 0;
  let norm = withoutNumberedReferences.replace(ORDINAL_MEAL_REF_REGEX, " ");

  if (configuredSlots?.length) {
    norm = stripConfiguredSlotLabels(norm, configuredSlots, catalogFoods);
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
  slotIdInput: TextArg | undefined,
  configuredSlots?: readonly (string | VoiceConfiguredMealSlot)[],
): VoiceDetectedMealSlot | undefined => {
  if (!slotIdInput) return undefined;
  const slotId = readText(slotIdInput);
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
