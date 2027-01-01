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

const normalizeUnit = (unit: string): string => {
  const trimmed = unit.trim();
  const lower = trimmed.toLowerCase();
  if (lower === "kj") return "kj";
  if (lower === "kcal" || lower === "kilocalorie") return "kcal";
  if (lower === "iu") return "IU";
  return lower;
};

export const convertNutrientUnit = (
  amount: number,
  sourceUnit: string | null,
  targetUnit: string | null,
): number | null => {
  if (
    !Number.isFinite(amount) ||
    sourceUnit === null ||
    targetUnit === null ||
    sourceUnit.trim() === "" ||
    targetUnit.trim() === ""
  ) {
    return null;
  }

  const source = normalizeUnit(sourceUnit);
  const target = normalizeUnit(targetUnit);
  if (source === target) return amount;

  const sourceMass = MASS_TO_GRAMS[source];
  const targetMass = MASS_TO_GRAMS[target];
  if (sourceMass !== undefined && targetMass !== undefined) {
    return (amount * sourceMass) / targetMass;
  }
  if (source === "kj" && target === "kcal") return amount / 4.184;
  if (source === "kcal" && target === "kj") return amount * 4.184;
  return null;
};
