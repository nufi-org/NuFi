import type { StorageKey } from "@/src/storage";
import {
  type AgeUnit,
  type HeightUnit,
  type WeightUnit,
  type WheelPickerOption,
  getAgeWheelOptions,
  getDefaultAgeForUnit,
  getDefaultHeightForUnit,
  getDefaultWeightForUnit,
  getHeightWheelOptions,
  getWeightWheelOptions,
} from "@/src/utils/measurementUnits";
import type { ActiveUnitSelector } from "./components/OnboardingMeasurementsSlide";
import {
  formatCanonicalAgeForUnit,
  formatCanonicalHeightForUnit,
  formatCanonicalWeightForUnit,
  normalizeAgeToCanonicalYears,
  normalizeHeightToCanonicalCm,
  normalizeWeightToCanonicalKg,
} from "./measurementValidation";

export interface MeasurementWheelConfig<Unit extends string> {
  storageKey: StorageKey;
  initialUnit: Unit;
  selectorField: Exclude<ActiveUnitSelector, null>;
  getOptions: (unit: Unit) => WheelPickerOption[];
  getDefault: (unit: Unit) => number;
  formatValue: (value: number, unit: Unit) => number;
  normalizeToCanonical: (valueInUnit: number, unit: Unit) => number;
}

export const WEIGHT_WHEEL_CONFIG: MeasurementWheelConfig<WeightUnit> = {
  storageKey: "USER_WEIGHT",
  initialUnit: "kg",
  selectorField: "weight",
  getOptions: getWeightWheelOptions,
  getDefault: getDefaultWeightForUnit,
  formatValue: formatCanonicalWeightForUnit,
  normalizeToCanonical: normalizeWeightToCanonicalKg,
};

export const HEIGHT_WHEEL_CONFIG: MeasurementWheelConfig<HeightUnit> = {
  storageKey: "USER_HEIGHT",
  initialUnit: "cm",
  selectorField: "height",
  getOptions: getHeightWheelOptions,
  getDefault: getDefaultHeightForUnit,
  formatValue: formatCanonicalHeightForUnit,
  normalizeToCanonical: normalizeHeightToCanonicalCm,
};

export const AGE_WHEEL_CONFIG: MeasurementWheelConfig<AgeUnit> = {
  storageKey: "USER_AGE",
  initialUnit: "yrs",
  selectorField: "age",
  getOptions: getAgeWheelOptions,
  getDefault: getDefaultAgeForUnit,
  formatValue: formatCanonicalAgeForUnit,
  normalizeToCanonical: normalizeAgeToCanonicalYears,
};
