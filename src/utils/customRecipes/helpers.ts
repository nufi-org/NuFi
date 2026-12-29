export interface MacroFieldRecord extends Record<string, unknown> {
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
}

interface MacroSnapshotRecord extends Record<string, unknown> {
  servings: number;
  totalVolumeMl: number;
  perServingVolumeMl: number;
}

const MACRO_FIELDS = ["energy", "protein", "carbohydrate", "fat"] as const;

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export const finiteNonNegative = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : 0;

export const isValidMacro = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

export const isMacroRecord = (value: unknown): value is MacroFieldRecord => {
  if (!isRecord(value)) return false;
  return MACRO_FIELDS.every((key) => isValidMacro(value[key]));
};

export const isMacroSnapshotRecord = (
  value: unknown,
): value is MacroSnapshotRecord => {
  if (!isRecord(value)) return false;
  if (!isValidMacro(value.servings)) return false;
  if (!(value.servings > 0)) return false;
  if (!isValidMacro(value.totalVolumeMl)) return false;
  return isValidMacro(value.perServingVolumeMl);
};

export const positiveFinite = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : null;

export const optionalText = (value: unknown): string | undefined =>
  typeof value === "string" && value.trim() ? value.trim() : undefined;

export const roundValue = ({ value }: { value: number }): number => {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
};
