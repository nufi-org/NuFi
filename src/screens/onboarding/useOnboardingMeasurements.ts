import { useCallback, useState } from "react";
import type { ActiveUnitSelector } from "./components/OnboardingMeasurementsSlide";
import type { InitialOnboardingSnapshot } from "./measurementValidation";
import {
  AGE_WHEEL_CONFIG,
  HEIGHT_WHEEL_CONFIG,
  WEIGHT_WHEEL_CONFIG,
} from "./measurementWheelConfigs";
import { useMeasurementWheelField } from "./useMeasurementWheelField";

export const useOnboardingMeasurements = (
  initialSnapshot: InitialOnboardingSnapshot,
) => {
  const [activeUnitSelector, setActiveUnitSelector] =
    useState<ActiveUnitSelector>(null);
  const closeUnitSelector = useCallback(
    () => setActiveUnitSelector(null),
    [],
  );
  const toggleUnitSelector = useCallback(
    (field: Exclude<ActiveUnitSelector, null>) => {
      setActiveUnitSelector((current) => (current === field ? null : field));
    },
    [],
  );

  const weight = useMeasurementWheelField(
    WEIGHT_WHEEL_CONFIG,
    initialSnapshot.weightKg,
    closeUnitSelector,
  );
  const height = useMeasurementWheelField(
    HEIGHT_WHEEL_CONFIG,
    initialSnapshot.heightCm,
    closeUnitSelector,
  );
  const age = useMeasurementWheelField(
    AGE_WHEEL_CONFIG,
    initialSnapshot.ageYears,
    closeUnitSelector,
  );

  return {
    weightKg: weight.value,
    heightCm: height.value,
    ageYears: age.value,
    weightUnit: weight.unit,
    heightUnit: height.unit,
    ageUnit: age.unit,
    weightOptions: weight.options,
    heightOptions: height.options,
    ageOptions: age.options,
    selectedWeightDisplayValue: weight.displayValue,
    selectedHeightDisplayValue: height.displayValue,
    selectedAgeDisplayValue: age.displayValue,
    activeUnitSelector,
    toggleUnitSelector,
    handleWeightSelect: weight.handleSelect,
    handleHeightSelect: height.handleSelect,
    handleAgeSelect: age.handleSelect,
    handleWeightUnitChange: weight.handleUnitChange,
    handleHeightUnitChange: height.handleUnitChange,
    handleAgeUnitChange: age.handleUnitChange,
  };
};
