import type { ComponentProps } from "react";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  BowlIcon,
  CupIcon,
  DozenIcon,
  GramIcon,
  OunceIcon,
  PieceIcon,
  PlateIcon,
  PortionIcon,
  ServingIcon,
  SliceIcon,
} from "@/src/assets/icons";

export type Measurement = {
  id?: string;
  type: string;
  unit: number;
  description: string;
  description_en?: string;
  description_ar?: string;
  amount: number;
};

export type MeasurementRouteParams = {
  food?: string | string[];
  mealTime?: string | string[];
  startDate?: string | string[];
  preserveTimestamp?: string | string[];
};

export type IoniconName = ComponentProps<typeof Ionicons>["name"];

export const MeasurementIcons = {
  serving: ServingIcon,
  ounce: OunceIcon,
  cup: CupIcon,
  gram: GramIcon,
  piece: PieceIcon,
  slice: SliceIcon,
  dozen: DozenIcon,
  bowl: BowlIcon,
  portion: PortionIcon,
  plate: PlateIcon,
} as const;

export const getParam = (value?: string | string[]): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export const resolveCategoryIconName = (icon?: string): IoniconName => {
  if (!icon) return "nutrition";
  if (!Ionicons.glyphMap) return "nutrition";
  const hasGlyph = Object.prototype.hasOwnProperty.call(Ionicons.glyphMap, icon);
  return hasGlyph ? (icon as IoniconName) : "nutrition";
};

export const buildMeasurementList = (
  rawMeasurements: Omit<Measurement, "amount">[] | undefined,
  amounts: Record<string, number>,
): Measurement[] =>
  (rawMeasurements ?? []).map((measurement, index) => {
    const itemKey = measurement.id || `${measurement.type}-${index}`;
    return {
      ...measurement,
      id: itemKey,
      amount: amounts[itemKey] ?? 0,
    };
  });

export const calculateStandardWeight = (measurements: Measurement[]): number =>
  measurements.reduce(
    (acc, measurement) => acc + measurement.amount * measurement.unit,
    0,
  );

export const calculateEffectiveWeight = (
  measurements: Measurement[],
  activeHandOverrideGrams: number | null,
): number => {
  if (activeHandOverrideGrams !== null && activeHandOverrideGrams > 0) {
    return activeHandOverrideGrams;
  }
  return calculateStandardWeight(measurements);
};

export const calculateMeasurementTotals = (
  measurements: Measurement[],
  activeHandOverrideGrams: number | null,
  energyPer100g = 0,
): {
  rawWeight: number;
  totalWeight: number;
  totalCalories: number;
  multiplier: number;
} => {
  const rawWeight = calculateEffectiveWeight(
    measurements,
    activeHandOverrideGrams,
  );
  const multiplier = rawWeight / 100;
  const totalWeight = Math.round(rawWeight * 10) / 10;
  const totalCalories = Math.round(multiplier * energyPer100g * 10) / 10;
  return { rawWeight, totalWeight, totalCalories, multiplier };
};

export const applyMeasurementAmountChange = (
  amountsByFood: Record<string, Record<string, number>>,
  foodKey: string,
  measurementKey: string,
  delta: number,
): Record<string, Record<string, number>> => {
  const previous = amountsByFood[foodKey] ?? {};
  return {
    ...amountsByFood,
    [foodKey]: {
      ...previous,
      [measurementKey]: Math.max(0, (previous[measurementKey] ?? 0) + delta),
    },
  };
};
