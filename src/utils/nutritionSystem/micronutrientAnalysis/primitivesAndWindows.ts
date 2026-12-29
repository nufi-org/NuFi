import type { MicronutrientTrendDirection } from "@/src/types/nutritionSystem";
import { formatLocalDateKey } from "../activeTargets";
import type { DailyTrackedNutritionTotals } from "../capabilities";

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

type TextArg = string | { readonly text: string };
type NumberArg = number | { readonly value: number };
const readText = (input: TextArg): string =>
  typeof input === "string" ? input : input.text;
const readNumber = (input: NumberArg): number =>
  typeof input === "number" ? input : input.value;

export const roundTo = (valueInput: NumberArg, decimalsInput: NumberArg = 1): number => {
  const value = readNumber(valueInput);
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** readNumber(decimalsInput);
  return Math.round(value * factor) / factor;
};

export const safeNonNegative = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0;

export const isValidIsoDate = (
  value: TextArg | undefined,
): value is string =>
  typeof value === "string" && ISO_DATE_PATTERN.test(value);

export const resolveIsoDateOrToday = (
  isoDateInput: TextArg | undefined,
): string => {
  const isoDate = typeof isoDateInput === "string" ? isoDateInput : isoDateInput?.text;
  return isValidIsoDate(isoDate) ? isoDate : formatLocalDateKey(new Date());
};

export const buildRollingWindowDates = (
  selectedIsoInput: TextArg,
  daysInput: NumberArg = 7,
): string[] => {
  const clean = resolveIsoDateOrToday(selectedIsoInput);
  const [y, m, d] = clean.split("-").map(Number);
  const days = readNumber(daysInput);
  const dates: string[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    dates.push(formatLocalDateKey(new Date(y, m - 1, d - offset)));
  }
  return dates;
};

export const computeMinPlausibleDayCalories = (
  dailyTargetKcalInput: NumberArg,
): number => {
  const dailyTargetKcal = readNumber(dailyTargetKcalInput);
  if (!Number.isFinite(dailyTargetKcal) || dailyTargetKcal <= 0) {
    return 700;
  }
  return Math.max(500, Math.min(900, Math.round(dailyTargetKcal * 0.4)));
};

export const isDayUnderlogged = (params: {
  date: string;
  referenceTodayIso?: string;
  dayLog?: DailyTrackedNutritionTotals;
  dailyTargetKcal: number;
}): boolean => {
  const todayIso = resolveIsoDateOrToday(params.referenceTodayIso);
  if (!isValidIsoDate(params.date) || params.date >= todayIso) {
    return false;
  }
  const dayLog = params.dayLog;
  if (!dayLog) return false;
  const foodMealsCount = dayLog.foodMealsCount ?? dayLog.mealsCount;
  if (foodMealsCount <= 0) return false;
  return (
    safeNonNegative(dayLog.calories) <
    computeMinPlausibleDayCalories(params.dailyTargetKcal)
  );
};

export const hasAnySupplementEntry = (
  dayLog: DailyTrackedNutritionTotals | undefined,
): boolean => {
  if (!dayLog) return false;
  return (
    (dayLog.supplementEntriesCount ?? 0) > 0 ||
    Boolean(dayLog.hasSupplementData) ||
    (dayLog.supplementedNutrientIds?.length ?? 0) > 0
  );
};

const isSupplementOnlyLog = (dayLog: DailyTrackedNutritionTotals): boolean =>
  (dayLog.foodMealsCount ?? dayLog.mealsCount) === 0 &&
  ((dayLog.supplementEntriesCount ?? 0) > 0 || Boolean(dayLog.hasSupplementData));

export const didSupplementNutrientOnDay = (
  dayLog: DailyTrackedNutritionTotals | undefined,
  nutrientIdInput: TextArg,
): boolean => {
  const nutrientId = readText(nutrientIdInput);
  if (!dayLog) return false;
  if (dayLog.supplementedNutrientIds?.includes(nutrientId)) return true;
  if (safeNonNegative(dayLog.supplementMicronutrientTotals?.[nutrientId]) > 0) {
    return true;
  }
  return (
    isSupplementOnlyLog(dayLog) &&
    safeNonNegative(dayLog.micronutrientTotals?.[nutrientId]) > 0
  );
};

export const getFoodNutrientValue = (
  dayLog: DailyTrackedNutritionTotals | undefined,
  nutrientIdInput: TextArg,
): number => {
  const nutrientId = readText(nutrientIdInput);
  if (!dayLog) return 0;
  if (dayLog.foodMicronutrientTotals !== undefined) {
    return safeNonNegative(dayLog.foodMicronutrientTotals[nutrientId]);
  }
  const totalVal = safeNonNegative(dayLog.micronutrientTotals?.[nutrientId]);
  const suppVal = safeNonNegative(dayLog.supplementMicronutrientTotals?.[nutrientId]);
  return Math.max(0, totalVal - suppVal);
};

export const getSupplementalNutrientValue = (
  dayLog: DailyTrackedNutritionTotals | undefined,
  nutrientIdInput: TextArg,
): number =>
  safeNonNegative(
    dayLog?.addedOrSupplementTotals?.[readText(nutrientIdInput)] ??
      dayLog?.supplementMicronutrientTotals?.[readText(nutrientIdInput)],
  );

const average = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const classifyTrendChange = (
  earlier: number,
  recent: number,
): MicronutrientTrendDirection => {
  if (earlier === 0) return recent === 0 ? "stable" : "rising";
  const relativeChange = (recent - earlier) / Math.max(0.001, earlier);
  if (relativeChange >= 0.12) return "rising";
  if (relativeChange <= -0.12) return "falling";
  return "stable";
};

export const computeWeeklyTrend = (
  values: readonly number[],
): MicronutrientTrendDirection => {
  if (values.length < 3) return "insufficient_data";
  const split = Math.floor(values.length / 2);
  const earlier = values.slice(0, split);
  const recent = values.slice(values.length - split);
  return classifyTrendChange(average(earlier), average(recent));
};
