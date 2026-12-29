import type {
  NutritionBasisId,
  NutritionField,
  NutritionLabelFlag,
} from "./types";

export interface DerivedNutritionValue {
  nutrientId: string;
  basisId: NutritionBasisId;
  value: number;
  unit: string;
  formula: string;
  sourceNutrientId: string;
}

export interface NutritionAuditResult {
  derived: DerivedNutritionValue[];
  flags: NutritionLabelFlag[];
}

const confirmedAmount = (
  fields: NutritionField[],
  nutrientId: string,
  basisId: string,
): NutritionField | undefined =>
  fields.find(
    (field) =>
      field.nutrientId === nutrientId &&
      (field.provenance[0]?.basisId ?? "unknown") === basisId &&
      field.status === "confirmed" &&
      field.amount !== null,
  );

const isConfirmedSodiumField = (field: NutritionField): boolean => {
  if (field.nutrientId !== "sodium") return false;
  if (field.status !== "confirmed") return false;
  if (field.amount === null) return false;
  return field.unit === "mg";
};

export const deriveNutritionValues = (
  fields: NutritionField[],
): DerivedNutritionValue[] => {
  const sodium = fields.find(isConfirmedSodiumField);
  if (!sodium) return [];
  if (sodium.amount === null) return [];
  return [
    {
      nutrientId: "salt",
      basisId: sodium.provenance[0]?.basisId ?? "unknown",
      value: (sodium.amount * 2.5) / 1000,
      unit: "g",
      formula: "sodium_mg * 2.5 / 1000",
      sourceNutrientId: "sodium",
    },
  ];
};

const isPresentNumber = (
  value: number | null | undefined,
): value is number => {
  if (value === undefined) return false;
  return value !== null;
};

const arePresentNumbers = (
  values: Array<number | null | undefined>,
): values is number[] => values.every(isPresentNumber);

const hasMacroConsistencyMismatch = (
  calories: number | null | undefined,
  protein: number | null | undefined,
  carbohydrate: number | null | undefined,
  fat: number | null | undefined,
): boolean => {
  const values = [calories, protein, carbohydrate, fat];
  if (!arePresentNumbers(values)) return false;
  const [calorieValue, proteinValue, carbValue, fatValue] = values;
  const macroCalories = proteinValue * 4 + carbValue * 4 + fatValue * 9;
  return (
    Math.abs(macroCalories - calorieValue) >
    Math.max(30, calorieValue * 0.2)
  );
};

const isColumnOrderSuspect = (
  perServing: NutritionField | undefined,
  per100: NutritionField | undefined,
): boolean => {
  if (!perServing || !per100) return false;
  if (perServing.unit !== per100.unit) return false;
  const amounts = [perServing.amount, per100.amount];
  if (!arePresentNumbers(amounts)) return false;
  return amounts[0] > amounts[1] * 2;
};

export const checkNutritionConsistency = (
  fields: NutritionField[],
  basisId = "per_serving",
): NutritionAuditResult => {
  const flags = new Set<NutritionLabelFlag>();
  const calories = confirmedAmount(fields, "calories", basisId)?.amount;
  const protein = confirmedAmount(fields, "protein", basisId)?.amount;
  const carbohydrate = confirmedAmount(fields, "carbohydrate", basisId)?.amount;
  const fat = confirmedAmount(fields, "fat", basisId)?.amount;
  if (hasMacroConsistencyMismatch(calories, protein, carbohydrate, fat)) {
    flags.add("consistency_mismatch");
  }
  for (const nutrientId of ["protein", "carbohydrate", "fat", "fiber", "sugar"]) {
    const perServing = confirmedAmount(fields, nutrientId, "per_serving");
    const per100 = confirmedAmount(fields, nutrientId, "per_100g_100ml");
    if (isColumnOrderSuspect(perServing, per100)) {
      flags.add("column_order_suspect");
    }
  }
  return { derived: deriveNutritionValues(fields), flags: [...flags] };
};
