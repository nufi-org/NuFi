export type WeightUnit = "kg" | "lb" | "st";
export type HeightUnit = "cm" | "in" | "ft";
export type AgeUnit = "yrs" | "birthYear" | "months";

export type WheelPickerOption = {
  value: number;
  label: string;
};

export const MIN_WEIGHT_KG = 20;
export const MAX_WEIGHT_KG = 500;
export const DEFAULT_WEIGHT_KG = 70;

export const MIN_HEIGHT_CM = 50;
export const MAX_HEIGHT_CM = 300;
export const DEFAULT_HEIGHT_CM = 175;

export const MIN_AGE_YEARS = 1;
export const MAX_AGE_YEARS = 120;
export const DEFAULT_AGE_YEARS = 20;

const KG_PER_POUND = 0.45359237;
const KG_PER_STONE = 6.35029318;
const CM_PER_INCH = 2.54;
const CM_PER_FOOT = 30.48;

const roundToOneDecimal = (value: number): number =>
  Math.round(value * 10) / 10;

export const clampCanonicalWeightKg = (kg: number): number => {
  if (!Number.isFinite(kg)) return DEFAULT_WEIGHT_KG;
  return Math.min(MAX_WEIGHT_KG, Math.max(MIN_WEIGHT_KG, roundToOneDecimal(kg)));
};

export const clampCanonicalHeightCm = (cm: number): number => {
  if (!Number.isFinite(cm)) return DEFAULT_HEIGHT_CM;
  return Math.min(MAX_HEIGHT_CM, Math.max(MIN_HEIGHT_CM, roundToOneDecimal(cm)));
};

export const clampCanonicalAgeYears = (years: number): number => {
  if (!Number.isFinite(years)) return DEFAULT_AGE_YEARS;
  return Math.min(MAX_AGE_YEARS, Math.max(MIN_AGE_YEARS, Math.round(years)));
};

/**
 * Converts any supported user weight input into canonical kilograms (kg)
 * used internally across all app calculations and storage.
 */
export const convertWeightToKg = (value: number, unit: WeightUnit): number => {
  if (!Number.isFinite(value)) return DEFAULT_WEIGHT_KG;
  switch (unit) {
    case "lb":
      return clampCanonicalWeightKg(value * KG_PER_POUND);
    case "st":
      return clampCanonicalWeightKg(value * KG_PER_STONE);
    case "kg":
    default:
      return clampCanonicalWeightKg(value);
  }
};

export const convertKgToWeightUnit = (kg: number, unit: WeightUnit): number => {
  const safeKg = clampCanonicalWeightKg(kg);
  switch (unit) {
    case "lb":
      return Math.round(safeKg / KG_PER_POUND);
    case "st":
      return Math.round((safeKg / KG_PER_STONE) * 2) / 2;
    case "kg":
    default:
      return Math.round(safeKg);
  }
};

/**
 * Converts any supported height input into canonical centimeters (cm)
 * used internally across all app calculations and storage.
 * Note: For wheel selection in `"ft"`, use `convertFeetInchesToCm` or pass `"in"` with total inches.
 */
export const convertHeightToCm = (value: number, unit: HeightUnit): number => {
  if (!Number.isFinite(value)) return DEFAULT_HEIGHT_CM;
  switch (unit) {
    case "in":
      return clampCanonicalHeightCm(value * CM_PER_INCH);
    case "ft":
      return clampCanonicalHeightCm(value * CM_PER_FOOT);
    case "cm":
    default:
      return clampCanonicalHeightCm(value);
  }
};

export const convertFeetInchesToCm = (feet: number, inches = 0): number => {
  if (!Number.isFinite(feet) || !Number.isFinite(inches)) {
    return DEFAULT_HEIGHT_CM;
  }
  return clampCanonicalHeightCm((feet * 12 + inches) * CM_PER_INCH);
};

export const convertCmToHeightUnit = (
  cm: number,
  unit: HeightUnit,
): number => {
  const safeCm = clampCanonicalHeightCm(cm);
  switch (unit) {
    case "in":
    case "ft":
      return Math.round(safeCm / CM_PER_INCH);
    case "cm":
    default:
      return Math.round(safeCm);
  }
};

export const formatTotalInchesAsFeetInches = (totalInches: number): string => {
  const safeInches = Math.max(0, Math.round(totalInches));
  const feet = Math.floor(safeInches / 12);
  const inches = safeInches % 12;
  return `${feet}' ${inches}"`;
};

/**
 * Converts any supported age input (years, birth year, months) into canonical integer years.
 */
export const convertAgeToYears = (
  value: number,
  unit: AgeUnit,
  currentYear = new Date().getFullYear(),
): number => {
  if (!Number.isFinite(value)) return DEFAULT_AGE_YEARS;
  switch (unit) {
    case "birthYear":
      return clampCanonicalAgeYears(currentYear - Math.round(value));
    case "months":
      return clampCanonicalAgeYears(Math.round(value / 12));
    case "yrs":
    default:
      return clampCanonicalAgeYears(value);
  }
};

export const convertYearsToAgeUnit = (
  years: number,
  unit: AgeUnit,
  currentYear = new Date().getFullYear(),
): number => {
  const safeYears = clampCanonicalAgeYears(years);
  switch (unit) {
    case "birthYear":
      return currentYear - safeYears;
    case "months":
      return safeYears * 12;
    case "yrs":
    default:
      return safeYears;
  }
};

export const getWeightWheelOptions = (unit: WeightUnit): WheelPickerOption[] => {
  if (unit === "lb") {
    const min = 44;
    const max = 1102;
    return Array.from({ length: max - min + 1 }, (_, i) => {
      const value = min + i;
      return { value, label: String(value) };
    });
  }
  if (unit === "st") {
    const options: WheelPickerOption[] = [];
    for (let halfStep = 7; halfStep <= 157; halfStep++) {
      const value = halfStep / 2;
      options.push({
        value,
        label: Number.isInteger(value) ? String(value) : value.toFixed(1),
      });
    }
    return options;
  }
  return Array.from({ length: MAX_WEIGHT_KG - MIN_WEIGHT_KG + 1 }, (_, i) => {
    const value = MIN_WEIGHT_KG + i;
    return { value, label: String(value) };
  });
};

export const getHeightWheelOptions = (unit: HeightUnit): WheelPickerOption[] => {
  if (unit === "in") {
    const min = 20;
    const max = 118;
    return Array.from({ length: max - min + 1 }, (_, i) => {
      const value = min + i;
      return { value, label: String(value) };
    });
  }
  if (unit === "ft") {
    const minInches = 20;
    const maxInches = 118;
    return Array.from({ length: maxInches - minInches + 1 }, (_, i) => {
      const totalInches = minInches + i;
      return {
        value: totalInches,
        label: formatTotalInchesAsFeetInches(totalInches),
      };
    });
  }
  return Array.from({ length: MAX_HEIGHT_CM - MIN_HEIGHT_CM + 1 }, (_, i) => {
    const value = MIN_HEIGHT_CM + i;
    return { value, label: String(value) };
  });
};

export const getAgeWheelOptions = (
  unit: AgeUnit,
  currentYear = new Date().getFullYear(),
): WheelPickerOption[] => {
  if (unit === "birthYear") {
    const minYear = currentYear - MAX_AGE_YEARS;
    const maxYear = currentYear - MIN_AGE_YEARS;
    return Array.from({ length: maxYear - minYear + 1 }, (_, i) => {
      const year = minYear + i;
      return { value: year, label: String(year) };
    });
  }
  if (unit === "months") {
    const minMonths = 12;
    const maxMonths = MAX_AGE_YEARS * 12;
    return Array.from({ length: maxMonths - minMonths + 1 }, (_, i) => {
      const months = minMonths + i;
      return { value: months, label: String(months) };
    });
  }
  return Array.from({ length: MAX_AGE_YEARS - MIN_AGE_YEARS + 1 }, (_, i) => {
    const value = MIN_AGE_YEARS + i;
    return { value, label: String(value) };
  });
};

export const DEFAULT_WEIGHT_BY_UNIT: Record<WeightUnit, number> = {
  kg: DEFAULT_WEIGHT_KG,
  lb: 154,
  st: 11,
};

export const DEFAULT_HEIGHT_BY_UNIT: Record<HeightUnit, number> = {
  cm: DEFAULT_HEIGHT_CM,
  in: 69,
  ft: 69, // 5' 9"
};

export const getDefaultWeightForUnit = (unit: WeightUnit): number =>
  DEFAULT_WEIGHT_BY_UNIT[unit];

export const getDefaultHeightForUnit = (unit: HeightUnit): number =>
  DEFAULT_HEIGHT_BY_UNIT[unit];

export const getDefaultAgeForUnit = (
  unit: AgeUnit,
  currentYear = new Date().getFullYear(),
): number => {
  switch (unit) {
    case "birthYear":
      return currentYear - DEFAULT_AGE_YEARS;
    case "months":
      return DEFAULT_AGE_YEARS * 12;
    case "yrs":
    default:
      return DEFAULT_AGE_YEARS;
  }
};

export const findClosestWheelOptionValue = (
  options: WheelPickerOption[],
  targetValue: number,
): number => {
  if (options.length === 0) return targetValue;
  let closest = options[0].value;
  let smallestDiff = Math.abs(targetValue - closest);
  for (let i = 1; i < options.length; i++) {
    const diff = Math.abs(targetValue - options[i].value);
    if (diff < smallestDiff) {
      smallestDiff = diff;
      closest = options[i].value;
    }
  }
  return closest;
};

export type ActivityLevelKey =
  | "sedentary"
  | "light"
  | "moderate"
  | "very"
  | "extra";

export type ActivityLevelOption = {
  key: ActivityLevelKey;
  factor: number;
};

export const ACTIVITY_LEVELS: ActivityLevelOption[] = [
  { key: "sedentary", factor: 1.2 },
  { key: "light", factor: 1.375 },
  { key: "moderate", factor: 1.55 },
  { key: "very", factor: 1.725 },
  { key: "extra", factor: 1.9 },
];

export const DEFAULT_ACTIVITY_LEVEL_KEY: ActivityLevelKey = "moderate";

export const getActivityLevelByKey = (
  key?: string | null,
): ActivityLevelOption =>
  ACTIVITY_LEVELS.find((entry) => entry.key === key) ?? ACTIVITY_LEVELS[2];

export const calculateBMR = (
  weightKg: number,
  heightCm: number,
  ageYears: number,
  gender: string,
): number => {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  if (gender === "male") return base + 5;
  if (gender === "female") return base - 161;
  return base - 78;
};

export const calculateTDEE = (bmr: number, activityFactor: number): number =>
  Math.round(bmr * activityFactor);
