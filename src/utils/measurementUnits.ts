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

const WEIGHT_TO_KG_FACTORS: Record<WeightUnit, number> = {
  kg: 1,
  lb: KG_PER_POUND,
  st: KG_PER_STONE,
};
const HEIGHT_TO_CM_FACTORS: Record<HeightUnit, number> = {
  cm: 1,
  in: CM_PER_INCH,
  ft: CM_PER_FOOT,
};

type NumericScalar = number | { readonly value: number };
type UnitInput<T extends string> = T | { readonly unit: T };
type GenderInput = string | { readonly gender: string };

const readScalar = (input: NumericScalar): number =>
  typeof input === "number" ? input : input.value;
const readUnit = <T extends string>(input: UnitInput<T>): T =>
  typeof input === "string" ? input : input.unit;
const readGender = (input: GenderInput): string =>
  typeof input === "string" ? input : input.gender;

const roundToOneDecimal = (value: number): number =>
  Math.round(value * 10) / 10;

export const clampCanonicalWeightKg = (kgInput: NumericScalar): number => {
  const kg = readScalar(kgInput);
  if (!Number.isFinite(kg)) return DEFAULT_WEIGHT_KG;
  return Math.min(MAX_WEIGHT_KG, Math.max(MIN_WEIGHT_KG, roundToOneDecimal(kg)));
};

export const clampCanonicalHeightCm = (cmInput: NumericScalar): number => {
  const cm = readScalar(cmInput);
  if (!Number.isFinite(cm)) return DEFAULT_HEIGHT_CM;
  return Math.min(MAX_HEIGHT_CM, Math.max(MIN_HEIGHT_CM, roundToOneDecimal(cm)));
};

export const clampCanonicalAgeYears = (yearsInput: NumericScalar): number => {
  const years = readScalar(yearsInput);
  if (!Number.isFinite(years)) return DEFAULT_AGE_YEARS;
  return Math.min(MAX_AGE_YEARS, Math.max(MIN_AGE_YEARS, Math.round(years)));
};

/**
 * Converts any supported user weight input into canonical kilograms (kg)
 * used internally across all app calculations and storage.
 */
export const convertWeightToKg = (
  valueInput: NumericScalar,
  unitInput: UnitInput<WeightUnit>,
): number => {
  const value = readScalar(valueInput);
  if (!Number.isFinite(value)) return DEFAULT_WEIGHT_KG;
  return clampCanonicalWeightKg(value * WEIGHT_TO_KG_FACTORS[readUnit(unitInput)]);
};

export const convertKgToWeightUnit = (
  kgInput: NumericScalar,
  unitInput: UnitInput<WeightUnit>,
): number => {
  const safeKg = clampCanonicalWeightKg(readScalar(kgInput));
  const unit = readUnit(unitInput);
  if (unit === "st") return Math.round((safeKg / KG_PER_STONE) * 2) / 2;
  if (unit === "lb") return Math.round(safeKg / KG_PER_POUND);
  return Math.round(safeKg);
};

/**
 * Converts any supported height input into canonical centimeters (cm)
 * used internally across all app calculations and storage.
 * Note: For wheel selection in `"ft"`, use `convertFeetInchesToCm` or pass `"in"` with total inches.
 */
export const convertHeightToCm = (
  valueInput: NumericScalar,
  unitInput: UnitInput<HeightUnit>,
): number => {
  const value = readScalar(valueInput);
  if (!Number.isFinite(value)) return DEFAULT_HEIGHT_CM;
  return clampCanonicalHeightCm(
    value * HEIGHT_TO_CM_FACTORS[readUnit(unitInput)],
  );
};

export const convertFeetInchesToCm = (
  feetInput: NumericScalar,
  inchesInput: NumericScalar = 0,
): number => {
  const feet = readScalar(feetInput);
  const inches = readScalar(inchesInput);
  if (!Number.isFinite(feet) || !Number.isFinite(inches)) {
    return DEFAULT_HEIGHT_CM;
  }
  return clampCanonicalHeightCm((feet * 12 + inches) * CM_PER_INCH);
};

export const convertCmToHeightUnit = (
  cmInput: NumericScalar,
  unitInput: UnitInput<HeightUnit>,
): number => {
  const safeCm = clampCanonicalHeightCm(cmInput);
  const unit = readUnit(unitInput);
  if (unit === "cm") return Math.round(safeCm);
  return Math.round(safeCm / CM_PER_INCH);
};

export const formatTotalInchesAsFeetInches = (
  totalInchesInput: NumericScalar,
): string => {
  const safeInches = Math.max(0, Math.round(readScalar(totalInchesInput)));
  const feet = Math.floor(safeInches / 12);
  const inches = safeInches % 12;
  return `${feet}' ${inches}"`;
};

/**
 * Converts any supported age input (years, birth year, months) into canonical integer years.
 */
export const convertAgeToYears = (
  valueInput: NumericScalar,
  unitInput: UnitInput<AgeUnit>,
  currentYearInput: NumericScalar = new Date().getFullYear(),
): number => {
  const value = readScalar(valueInput);
  const currentYear = readScalar(currentYearInput);
  if (!Number.isFinite(value)) return DEFAULT_AGE_YEARS;
  switch (readUnit(unitInput)) {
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
  yearsInput: NumericScalar,
  unitInput: UnitInput<AgeUnit>,
  currentYearInput: NumericScalar = new Date().getFullYear(),
): number => {
  const safeYears = clampCanonicalAgeYears(yearsInput);
  const currentYear = readScalar(currentYearInput);
  switch (readUnit(unitInput)) {
    case "birthYear":
      return currentYear - safeYears;
    case "months":
      return safeYears * 12;
    case "yrs":
    default:
      return safeYears;
  }
};

export const getWeightWheelOptions = (
  unitInput: UnitInput<WeightUnit>,
): WheelPickerOption[] => {
  const unit = readUnit(unitInput);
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

export const getHeightWheelOptions = (
  unitInput: UnitInput<HeightUnit>,
): WheelPickerOption[] => {
  const unit = readUnit(unitInput);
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
  unitInput: UnitInput<AgeUnit>,
  currentYearInput: NumericScalar = new Date().getFullYear(),
): WheelPickerOption[] => {
  const unit = readUnit(unitInput);
  const currentYear = readScalar(currentYearInput);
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

export const getDefaultWeightForUnit = (
  unitInput: UnitInput<WeightUnit>,
): number => DEFAULT_WEIGHT_BY_UNIT[readUnit(unitInput)];

export const getDefaultHeightForUnit = (
  unitInput: UnitInput<HeightUnit>,
): number => DEFAULT_HEIGHT_BY_UNIT[readUnit(unitInput)];

export const getDefaultAgeForUnit = (
  unitInput: UnitInput<AgeUnit>,
  currentYearInput: NumericScalar = new Date().getFullYear(),
): number => {
  const currentYear = readScalar(currentYearInput);
  switch (readUnit(unitInput)) {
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
  targetValueInput: NumericScalar,
): number => {
  const targetValue = readScalar(targetValueInput);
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
  keyInput?: string | null | { readonly key?: string | null },
): ActivityLevelOption => {
  const key =
    keyInput && typeof keyInput === "object" ? keyInput.key : keyInput;
  return ACTIVITY_LEVELS.find((entry) => entry.key === key) ?? ACTIVITY_LEVELS[2];
};

export const calculateBMR = (
  weightKgInput: NumericScalar,
  heightCmInput: NumericScalar,
  ageYearsInput: NumericScalar,
  genderInput: GenderInput,
): number => {
  const base =
    10 * readScalar(weightKgInput) +
    6.25 * readScalar(heightCmInput) -
    5 * readScalar(ageYearsInput);
  const gender = readGender(genderInput);
  if (gender === "male") return base + 5;
  if (gender === "female") return base - 161;
  return base - 78;
};

export const calculateTDEE = (
  bmrInput: NumericScalar,
  activityFactorInput: NumericScalar,
): number =>
  Math.round(readScalar(bmrInput) * readScalar(activityFactorInput));
