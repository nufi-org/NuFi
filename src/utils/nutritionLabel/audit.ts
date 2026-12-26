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

export const deriveNutritionValues = (
  fields: NutritionField[],
): DerivedNutritionValue[] => {
  const sodium = fields.find(
    (field) =>
      field.nutrientId === "sodium" &&
      field.status === "confirmed" &&
      field.amount !== null &&
      field.unit === "mg",
  );
  return sodium?.amount === null || sodium?.amount === undefined
    ? []
    : [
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

export const checkNutritionConsistency = (
  fields: NutritionField[],
  basisId = "per_serving",
): NutritionAuditResult => {
  const flags = new Set<NutritionLabelFlag>();
  const calories = confirmedAmount(fields, "calories", basisId)?.amount;
  const protein = confirmedAmount(fields, "protein", basisId)?.amount;
  const carbohydrate = confirmedAmount(fields, "carbohydrate", basisId)?.amount;
  const fat = confirmedAmount(fields, "fat", basisId)?.amount;
  if (
    calories !== undefined &&
    calories !== null &&
    protein !== undefined &&
    protein !== null &&
    carbohydrate !== undefined &&
    carbohydrate !== null &&
    fat !== undefined &&
    fat !== null
  ) {
    const macroCalories = protein * 4 + carbohydrate * 4 + fat * 9;
    if (Math.abs(macroCalories - calories) > Math.max(30, calories * 0.2)) {
      flags.add("consistency_mismatch");
    }
  }

  for (const nutrientId of ["protein", "carbohydrate", "fat", "fiber", "sugar"]) {
    const perServing = confirmedAmount(fields, nutrientId, "per_serving");
    const per100 = confirmedAmount(fields, nutrientId, "per_100g_100ml");
    if (
      perServing?.amount !== null &&
      perServing?.amount !== undefined &&
      per100?.amount !== null &&
      per100?.amount !== undefined &&
      perServing.unit === per100.unit &&
      perServing.amount > per100.amount * 2
    ) {
      flags.add("column_order_suspect");
    }
  }
  return { derived: deriveNutritionValues(fields), flags: [...flags] };
};
