const MASS_TO_GRAMS: Readonly<Record<string, number>> = {
  g: 1,
  gram: 1,
  grams: 1,
  mg: 0.001,
  milligram: 0.001,
  milligrams: 0.001,
  "µg": 0.000001,
  "μg": 0.000001,
  mcg: 0.000001,
};

interface UnitConversionInput {
  amount: number;
  sourceUnit: string;
  targetUnit: string;
}

const normalizeUnit = (unit: string): string => {
  const lower = unit.trim().toLowerCase();
  if (lower === "kj") return "kj";
  if (lower === "kcal" || lower === "kilocalorie") return "kcal";
  if (lower === "iu") return "IU";
  return lower;
};

const normalizeOptionalUnit = (unit: string | null): string | null => {
  if (unit === null) return null;
  const normalized = normalizeUnit(unit);
  return normalized.length > 0 ? normalized : null;
};

const convertMass = ({
  amount,
  sourceUnit,
  targetUnit,
}: UnitConversionInput): number | null => {
  const sourceMass = MASS_TO_GRAMS[sourceUnit];
  const targetMass = MASS_TO_GRAMS[targetUnit];
  if (sourceMass === undefined) return null;
  if (targetMass === undefined) return null;
  return (amount * sourceMass) / targetMass;
};

const convertEnergy = ({
  amount,
  sourceUnit,
  targetUnit,
}: UnitConversionInput): number | null => {
  if (sourceUnit === "kj" && targetUnit === "kcal") return amount / 4.184;
  if (sourceUnit === "kcal" && targetUnit === "kj") return amount * 4.184;
  return null;
};

export const convertNutrientUnit = (
  amount: number,
  sourceUnit: string | null,
  targetUnit: string | null,
): number | null => {
  if (!Number.isFinite(amount)) return null;
  const source = normalizeOptionalUnit(sourceUnit);
  const target = normalizeOptionalUnit(targetUnit);
  if (source === null || target === null) return null;
  if (source === target) return amount;
  const conversion = { amount, sourceUnit: source, targetUnit: target };
  const massResult = convertMass(conversion);
  if (massResult !== null) return massResult;
  return convertEnergy(conversion);
};
