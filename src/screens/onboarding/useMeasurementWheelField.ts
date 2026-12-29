import Storage from "@/src/storage";
import { findClosestWheelOptionValue } from "@/src/utils/measurementUnits";
import { useCallback, useMemo, useState } from "react";
import type { MeasurementWheelConfig } from "./measurementWheelConfigs";

export const useMeasurementWheelField = <Unit extends string>(
  config: MeasurementWheelConfig<Unit>,
  initialValue: number,
  closeUnitSelector: () => void,
) => {
  const [value, setValue] = useState<number>(initialValue);
  const [unit, setUnit] = useState<Unit>(config.initialUnit);
  const [isCustom, setIsCustom] = useState(false);

  const options = useMemo(() => config.getOptions(unit), [config, unit]);
  const displayValue = useMemo(() => {
    const rawDisplay = isCustom
      ? config.formatValue(value, unit)
      : config.getDefault(unit);
    return findClosestWheelOptionValue(options, rawDisplay);
  }, [config, isCustom, options, unit, value]);

  const handleSelect = useCallback(
    (valueInUnit: number) => {
      setIsCustom(true);
      const canonicalValue = config.normalizeToCanonical(valueInUnit, unit);
      setValue(canonicalValue);
      Storage.setItem(config.storageKey, String(canonicalValue));
    },
    [config, unit],
  );

  const handleUnitChange = useCallback(
    (nextUnit: Unit) => {
      setUnit(nextUnit);
      if (!isCustom) {
        const defaultDisplay = config.getDefault(nextUnit);
        setValue(
          config.normalizeToCanonical(defaultDisplay, nextUnit),
        );
      }
      closeUnitSelector();
    },
    [closeUnitSelector, config, isCustom],
  );

  return { value, unit, options, displayValue, handleSelect, handleUnitChange };
};
