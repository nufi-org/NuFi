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
  grams: number,
  fallback: number = PORTION_QUANTITY_BOUNDS.defaultGramsPerServing,
): number {
  if (!Number.isFinite(grams) || grams <= 0) return fallback;
  return Math.round(grams * 10) / 10;
}

export function scaleGramsForMultiplier(
  unitGrams: number,
  multiplier: number,
  fallback: number = PORTION_QUANTITY_BOUNDS.defaultGramsPerServing,
): number {
  const safeUnit =
    Number.isFinite(unitGrams) && unitGrams > 0 ? unitGrams : fallback;
  const safeMultiplier =
    Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 0;
  return roundWeightGrams(safeUnit * safeMultiplier, fallback);
}

export function formatMultiplierText(value: number): string {
  if (!Number.isFinite(value)) return "1";
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

export function parseMultiplierInput(raw: string): number {
  const normalized = raw.replace(",", ".").trim();
  if (!normalized) return Number.NaN;
  return Number(normalized);
}

export function isValidMultiplier(
  value: number,
  max: number = PORTION_QUANTITY_BOUNDS.maxEdit,
): boolean {
  return Number.isFinite(value) && value > 0 && value <= max;
}

export function clampMultiplier(
  value: number,
  min: number = PORTION_QUANTITY_BOUNDS.minServing,
  max: number = PORTION_QUANTITY_BOUNDS.maxServing,
  precision: number = 10,
): number {
  const rounded = Math.round(value * precision) / precision;
  return Math.min(max, Math.max(min, rounded));
}

export function stepMultiplier(
  current: number,
  delta: number,
  options?: StepMultiplierOptions,
): number {
  const min = options?.min ?? PORTION_QUANTITY_BOUNDS.minServing;
  const max = options?.max ?? PORTION_QUANTITY_BOUNDS.maxServing;
  const precision = options?.precision ?? 10;
  const base = Number.isFinite(current) && current > 0 ? current : 1;
  return clampMultiplier(base + delta, min, max, precision);
}

export function computeScaledMacroAmount(
  baseAmount: number | null | undefined,
  multiplier: number,
): number {
  const safeBase = Number(baseAmount) || 0;
  const safeQty = Math.max(0, Number(multiplier) || 0);
  return safeBase * safeQty;
}
