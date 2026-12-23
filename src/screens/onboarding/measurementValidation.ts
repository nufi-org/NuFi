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

export const parseStoredNumber = (
  raw: string | undefined,
  min: number,
  max: number,
  fallback: number,
): number => {
  if (raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max
    ? parsed
    : fallback;
};

export const isWithinRange = (
  value: number,
  min: number,
  max: number,
): boolean => Number.isFinite(value) && value >= min && value <= max;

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
  valueInUnit: number,
  unit: WeightUnit,
): number => convertWeightToKg(valueInUnit, unit);

export const normalizeHeightToCanonicalCm = (
  valueInUnit: number,
  unit: HeightUnit,
): number =>
  unit === "ft"
    ? convertHeightToCm(valueInUnit, "in")
    : convertHeightToCm(valueInUnit, unit);

export const normalizeAgeToCanonicalYears = (
  valueInUnit: number,
  unit: AgeUnit,
): number => convertAgeToYears(valueInUnit, unit);

export const formatCanonicalWeightForUnit = (
  weightKg: number,
  unit: WeightUnit,
): number => convertKgToWeightUnit(weightKg, unit);

export const formatCanonicalHeightForUnit = (
  heightCm: number,
  unit: HeightUnit,
): number => convertCmToHeightUnit(heightCm, unit);

export const formatCanonicalAgeForUnit = (
  ageYears: number,
  unit: AgeUnit,
): number => convertYearsToAgeUnit(ageYears, unit);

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
