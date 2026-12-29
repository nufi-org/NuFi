import Storage from "@/src/storage";
import {
  type ActivityLevelKey,
  type AgeUnit,
  type HeightUnit,
  type WeightUnit,
  DEFAULT_ACTIVITY_LEVEL_KEY,
  DEFAULT_AGE_YEARS,
  DEFAULT_HEIGHT_CM,
  DEFAULT_WEIGHT_KG,
  MAX_AGE_YEARS,
  MAX_HEIGHT_CM,
  MAX_WEIGHT_KG,
  MIN_AGE_YEARS,
  MIN_HEIGHT_CM,
  MIN_WEIGHT_KG,
  convertAgeToYears,
  convertCmToHeightUnit,
  convertHeightToCm,
  convertKgToWeightUnit,
  convertWeightToKg,
  convertYearsToAgeUnit,
  getActivityLevelByKey,
} from "@/src/utils/measurementUnits";

export type MeasurementField = "weight" | "height" | "age";

export type BodyMeasurements = {
  weightKg: number;
  heightCm: number;
  ageYears: number;
};

export type MeasurementValidationError = {
  field: MeasurementField;
  titleKey: string;
  messageKey: string;
};

export type MeasurementValidationResult =
  | { valid: true }
  | { valid: false; error: MeasurementValidationError };

export type InitialOnboardingSnapshot = BodyMeasurements & {
  hasCompletedBefore: boolean;
  gender: string;
  activityLevel: ActivityLevelKey;
};

type NumericScalar = number | { readonly value: number };
type RawScalar = string | undefined | { readonly raw: string | undefined };
type UnitInput<T extends string> = T | { readonly unit: T };

const readScalar = (input: NumericScalar): number =>
  typeof input === "number" ? input : input.value;
const readRaw = (input: RawScalar): string | undefined =>
  typeof input === "string" || input === undefined ? input : input.raw;
const readUnit = <T extends string>(input: UnitInput<T>): T =>
  typeof input === "string" ? input : input.unit;

export const parseStoredNumber = (
  rawInput: RawScalar,
  minInput: NumericScalar,
  maxInput: NumericScalar,
  fallbackInput: NumericScalar,
): number => {
  const raw = readRaw(rawInput);
  const min = readScalar(minInput);
  const max = readScalar(maxInput);
  const fallback = readScalar(fallbackInput);
  if (raw === undefined || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max
    ? parsed
    : fallback;
};

export const isWithinRange = (
  valueInput: NumericScalar,
  minInput: NumericScalar,
  maxInput: NumericScalar,
): boolean => {
  const value = readScalar(valueInput);
  const min = readScalar(minInput);
  const max = readScalar(maxInput);
  return Number.isFinite(value) && value >= min && value <= max;
};

export const validateMeasurements = (
  measurements: BodyMeasurements,
): MeasurementValidationResult => {
  const { weightKg, heightCm, ageYears } = measurements;

  if (!isWithinRange(weightKg, MIN_WEIGHT_KG, MAX_WEIGHT_KG)) {
    return {
      valid: false,
      error: {
        field: "weight",
        titleKey: "onboarding.validation.invalidWeightTitle",
        messageKey: "onboarding.validation.invalidWeightMessage",
      },
    };
  }

  if (!isWithinRange(heightCm, MIN_HEIGHT_CM, MAX_HEIGHT_CM)) {
    return {
      valid: false,
      error: {
        field: "height",
        titleKey: "onboarding.validation.invalidHeightTitle",
        messageKey: "onboarding.validation.invalidHeightMessage",
      },
    };
  }

  if (
    !Number.isInteger(ageYears) ||
    !isWithinRange(ageYears, MIN_AGE_YEARS, MAX_AGE_YEARS)
  ) {
    return {
      valid: false,
      error: {
        field: "age",
        titleKey: "onboarding.validation.invalidAgeTitle",
        messageKey: "onboarding.validation.invalidAgeMessage",
      },
    };
  }

  return { valid: true };
};

export const normalizeWeightToCanonicalKg = (
  valueInUnit: NumericScalar,
  unitInput: UnitInput<WeightUnit>,
): number => convertWeightToKg(readScalar(valueInUnit), readUnit(unitInput));

export const normalizeHeightToCanonicalCm = (
  valueInUnit: NumericScalar,
  unitInput: UnitInput<HeightUnit>,
): number => {
  const unit = readUnit(unitInput);
  const value = readScalar(valueInUnit);
  return unit === "ft"
    ? convertHeightToCm(value, "in")
    : convertHeightToCm(value, unit);
};

export const normalizeAgeToCanonicalYears = (
  valueInUnit: NumericScalar,
  unitInput: UnitInput<AgeUnit>,
): number => convertAgeToYears(readScalar(valueInUnit), readUnit(unitInput));

export const formatCanonicalWeightForUnit = (
  weightKgInput: NumericScalar,
  unitInput: UnitInput<WeightUnit>,
): number => convertKgToWeightUnit(readScalar(weightKgInput), readUnit(unitInput));

export const formatCanonicalHeightForUnit = (
  heightCmInput: NumericScalar,
  unitInput: UnitInput<HeightUnit>,
): number => convertCmToHeightUnit(readScalar(heightCmInput), readUnit(unitInput));

export const formatCanonicalAgeForUnit = (
  ageYearsInput: NumericScalar,
  unitInput: UnitInput<AgeUnit>,
): number => convertYearsToAgeUnit(readScalar(ageYearsInput), readUnit(unitInput));

export const readInitialOnboardingSnapshot = (): InitialOnboardingSnapshot => {
  const hasCompletedBefore =
    Storage.getItem("ONBOARDING_COMPLETED") === "true";

  const weightKg = hasCompletedBefore
    ? parseStoredNumber(
        Storage.getItem("USER_WEIGHT"),
        MIN_WEIGHT_KG,
        MAX_WEIGHT_KG,
        DEFAULT_WEIGHT_KG,
      )
    : DEFAULT_WEIGHT_KG;

  const heightCm = hasCompletedBefore
    ? parseStoredNumber(
        Storage.getItem("USER_HEIGHT"),
        MIN_HEIGHT_CM,
        MAX_HEIGHT_CM,
        DEFAULT_HEIGHT_CM,
      )
    : DEFAULT_HEIGHT_CM;

  const ageYears = hasCompletedBefore
    ? Math.round(
        parseStoredNumber(
          Storage.getItem("USER_AGE"),
          MIN_AGE_YEARS,
          MAX_AGE_YEARS,
          DEFAULT_AGE_YEARS,
        ),
      )
    : DEFAULT_AGE_YEARS;

  const gender = Storage.getItem("USER_GENDER") || "prefer_not_to_say";
  const activityLevel = hasCompletedBefore
    ? getActivityLevelByKey(Storage.getItem("USER_FIXED_ACTIVITY")).key
    : DEFAULT_ACTIVITY_LEVEL_KEY;

  return {
    hasCompletedBefore,
    weightKg,
    heightCm,
    ageYears,
    gender,
    activityLevel,
  };
};
