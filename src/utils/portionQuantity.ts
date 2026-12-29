type NumericScalar = number | { readonly value: number };
type RawInput = string | { readonly raw: string };

const readScalar = (input: NumericScalar): number =>
  typeof input === "number" ? input : input.value;
const readRaw = (input: RawInput): string =>
  typeof input === "string" ? input : input.raw;

export const PORTION_QUANTITY_BOUNDS = {
  defaultStep: 0.5,
  fineStep: 0.25,
  minServing: 0.5,
  minFine: 0.25,
  maxServing: 20,
  maxEdit: 100,
  defaultGramsPerServing: 100,
} as const;

export interface StepMultiplierOptions {
  min?: number;
  max?: number;
  precision?: number;
}

export function roundWeightGrams(
  gramsInput: NumericScalar,
  fallbackInput: NumericScalar = PORTION_QUANTITY_BOUNDS.defaultGramsPerServing,
): number {
  const grams = readScalar(gramsInput);
  const fallback = readScalar(fallbackInput);
  if (!Number.isFinite(grams) || grams <= 0) return fallback;
  return Math.round(grams * 10) / 10;
}

export function scaleGramsForMultiplier(
  unitGramsInput: NumericScalar,
  multiplierInput: NumericScalar,
  fallbackInput: NumericScalar = PORTION_QUANTITY_BOUNDS.defaultGramsPerServing,
): number {
  const unitGrams = readScalar(unitGramsInput);
  const multiplier = readScalar(multiplierInput);
  const fallback = readScalar(fallbackInput);
  const safeUnit =
    Number.isFinite(unitGrams) && unitGrams > 0 ? unitGrams : fallback;
  const safeMultiplier =
    Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 0;
  return roundWeightGrams(safeUnit * safeMultiplier, fallback);
}

export function formatMultiplierText(valueInput: NumericScalar): string {
  const value = readScalar(valueInput);
  if (!Number.isFinite(value)) return "1";
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

export function parseMultiplierInput(rawInput: RawInput): number {
  const normalized = readRaw(rawInput).replace(",", ".").trim();
  if (!normalized) return Number.NaN;
  return Number(normalized);
}

export function isValidMultiplier(
  valueInput: NumericScalar,
  maxInput: NumericScalar = PORTION_QUANTITY_BOUNDS.maxEdit,
): boolean {
  const value = readScalar(valueInput);
  const max = readScalar(maxInput);
  return Number.isFinite(value) && value > 0 && value <= max;
}

export function clampMultiplier(
  valueInput: NumericScalar,
  minInput: NumericScalar = PORTION_QUANTITY_BOUNDS.minServing,
  maxInput: NumericScalar = PORTION_QUANTITY_BOUNDS.maxServing,
  precisionInput: NumericScalar = 10,
): number {
  const value = readScalar(valueInput);
  const min = readScalar(minInput);
  const max = readScalar(maxInput);
  const precision = readScalar(precisionInput);
  const rounded = Math.round(value * precision) / precision;
  return Math.min(max, Math.max(min, rounded));
}

export function stepMultiplier(
  currentInput: NumericScalar,
  deltaInput: NumericScalar,
  options?: StepMultiplierOptions,
): number {
  const current = readScalar(currentInput);
  const delta = readScalar(deltaInput);
  const min = options?.min ?? PORTION_QUANTITY_BOUNDS.minServing;
  const max = options?.max ?? PORTION_QUANTITY_BOUNDS.maxServing;
  const precision = options?.precision ?? 10;
  const base = Number.isFinite(current) && current > 0 ? current : 1;
  return clampMultiplier(base + delta, min, max, precision);
}

export function computeScaledMacroAmount(
  baseAmountInput: NumericScalar | null | undefined,
  multiplierInput: NumericScalar,
): number {
  const baseAmount =
    baseAmountInput === null || baseAmountInput === undefined
      ? undefined
      : readScalar(baseAmountInput);
  const multiplier = readScalar(multiplierInput);
  const safeBase = Number(baseAmount) || 0;
  const safeQty = Math.max(0, Number(multiplier) || 0);
  return safeBase * safeQty;
}
