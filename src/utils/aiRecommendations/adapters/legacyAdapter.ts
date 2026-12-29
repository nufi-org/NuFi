import type { Food, MealTime } from "@/src/screens/home/types";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem/activeTargets";
import type { DailyTrackedNutritionTotals } from "@/src/utils/nutritionSystem";
import { isSupplementFoodEntry } from "@/src/utils/nutritionSystem/supplementUtils";

const NEGATION_PATTERN = /\b(no|not|never|without)\b|لا|ما|مش|مو/;
const RAMADAN_PATTERN =
  /(ramadan|suhoor|suhur|iftar|sahoor|رمضان|سحور|إفطار.?صائم|صيام.?رمضان|صائم|صيام.?إسلامي)/;
const NIGHT_SHIFT_PATTERN =
  /(night shift|shift work|graveyard shift|overnight shift|مناوبة.?ليلية|شفت.?ليلي|عمل.?ليلي|دوام.?ليلي|وردية.?ليلية)/;
const LATE_HEAVY_DINNER_PATTERN =
  /(late|heavy|midnight|night dinner|عشاء.?ثقيل|عشاء.?متأخر|أكل.?متأخر)/i;
const DEHYDRATION_PATTERN = /(dehydrat|thirst|dry mouth|جفاف|عطش)/i;
const DIZZINESS_PATTERN = /(dizz|vertigo|lighthead|دوار|دوخة)/i;
export const FASTING_PATTERN_REGEX =
  /(intermittent.?fast|fasting|omad|16:8|صيام.?متقطع)/i;

export interface LegacyReferenceDateResult {
  validNow: Date | null;
  cleanDate: string;
  referenceDateKey: string | undefined;
}

function resolveValidReferenceNow(inputNow: Date | null | undefined): Date | null {
  const rawNow = inputNow === undefined ? new Date() : inputNow;
  return rawNow instanceof Date && !Number.isNaN(rawNow.getTime()) ? rawNow : null;
}

function resolveCleanReferenceDate(date: string, validNow: Date | null): string {
  if (date && /^\d{4}-\d{2}-\d{2}/.test(date)) return date.slice(0, 10);
  if (validNow) return formatLocalDateKey(validNow);
  return "";
}

function resolveReferenceDateKey(cleanDate: string, validNow: Date | null): string | undefined {
  if (cleanDate) return cleanDate;
  if (validNow) return formatLocalDateKey(validNow);
  return undefined;
}

export const resolveLegacyReferenceDate = (
  date: string,
  inputNow: Date | null | undefined,
): LegacyReferenceDateResult => {
  const validNow = resolveValidReferenceNow(inputNow);
  const cleanDate = resolveCleanReferenceDate(date, validNow);
  return {
    validNow,
    cleanDate,
    referenceDateKey: resolveReferenceDateKey(cleanDate, validNow),
  };
};

export interface LegacyLifestyleFallbackInput {
  lifestyleText: string;
  mealTimingText: string;
  adjustmentNotesText: string;
  symptomText: string;
}

export interface LegacyLifestyleFallbackFlags {
  ramadanFasting: boolean;
  nightShift: boolean;
  heavyLateDinnerNote: boolean;
  dehydrationSymptom: boolean;
  dizzinessSymptom: boolean;
  giDistress: boolean;
}

export const resolveLegacyLifestyleFallback = (
  input: LegacyLifestyleFallbackInput,
): LegacyLifestyleFallbackFlags => {
  const { lifestyleText, mealTimingText, adjustmentNotesText, symptomText } =
    input;
  const hasNegation = NEGATION_PATTERN.test(lifestyleText);
  const symptomAndAdjustments = `${symptomText} ${adjustmentNotesText}`;

  return {
    ramadanFasting: RAMADAN_PATTERN.test(lifestyleText) && !hasNegation,
    nightShift: NIGHT_SHIFT_PATTERN.test(lifestyleText) && !hasNegation,
    heavyLateDinnerNote: LATE_HEAVY_DINNER_PATTERN.test(
      `${mealTimingText} ${adjustmentNotesText}`,
    ),
    dehydrationSymptom: DEHYDRATION_PATTERN.test(symptomAndAdjustments),
    dizzinessSymptom: DIZZINESS_PATTERN.test(symptomAndAdjustments),
    giDistress: Boolean(symptomText.trim()),
  };
};

export interface ResolvedFoodTimestamp {
  effectiveFoodTs: string | undefined;
  parsedLoggedAt: number;
  hasValidLoggedAt: boolean;
  itemTsMs: number | null;
  itemTsIso: string | null;
  rawTsList: string[];
}

export const resolveEffectiveFoodTimestamp = (
  food: Food,
  slotTsRaw: string | undefined,
): ResolvedFoodTimestamp => {
  const effectiveFoodTs = food.consumedAt ?? food.loggedAt;
  const parsedLoggedAt = effectiveFoodTs ? Date.parse(effectiveFoodTs) : Number.NaN;
  const hasValidLoggedAt = Number.isFinite(parsedLoggedAt);

  const parsedSlotTs = slotTsRaw ? Date.parse(slotTsRaw) : Number.NaN;
  const hasValidSlotTs = Number.isFinite(parsedSlotTs);

  const itemTsMs = hasValidLoggedAt
    ? parsedLoggedAt
    : hasValidSlotTs
      ? parsedSlotTs
      : null;
  const itemTsIso = hasValidLoggedAt
    ? (effectiveFoodTs ?? null)
    : hasValidSlotTs
      ? (slotTsRaw ?? null)
      : null;

  const rawTsList = [effectiveFoodTs, slotTsRaw].filter(Boolean) as string[];

  return {
    effectiveFoodTs,
    parsedLoggedAt,
    hasValidLoggedAt,
    itemTsMs,
    itemTsIso,
    rawTsList,
  };
};

export const isLegacySupplementFood = (
  food: Food,
  mealTime: MealTime,
): boolean =>
  isSupplementFoodEntry(food as Partial<Food> & Record<string, unknown>, {
    mealTime,
  });

export const normalizeLegacyDailyLogs = (
  dailyLogs: DailyTrackedNutritionTotals[] | undefined,
): DailyTrackedNutritionTotals[] => dailyLogs ?? [];
