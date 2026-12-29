import type { NutritionField } from "./types";

const REVIEW_FLAGS = new Set([
  "missing",
  "glare_occluded",
  "layout_uncertain",
  "ambiguous",
  "column_order_suspect",
  "partial_crop",
  "consistency_mismatch",
]);

const collectConflictingKeys = (fields: NutritionField[]): Set<string> => {
  const conflictingKeys = new Set<string>();
  const seenValues = new Map<string, number>();
  for (const field of fields) {
    if (field.observedAmount === null) continue;
    const basis = field.provenance[0]?.basisId ?? "unknown";
    const key = `${field.nutrientId}:${basis}`;
    const previous = seenValues.get(key);
    if (previous !== undefined && previous !== field.observedAmount) {
      conflictingKeys.add(key);
    }
    seenValues.set(key, field.observedAmount);
  }
  return conflictingKeys;
};

const fieldRequiresReview = (
  field: NutritionField,
  conflictingKeys: Set<string>,
  minimumConfidence: number,
): boolean => {
  if (field.provenance.some(({ confidence }) => confidence < minimumConfidence)) {
    return true;
  }
  const basis = field.provenance[0]?.basisId ?? "unknown";
  if (conflictingKeys.has(`${field.nutrientId}:${basis}`)) return true;
  return field.flags.some((flag) => REVIEW_FLAGS.has(flag));
};

export const getFieldsNeedingReview = (
  fields: NutritionField[],
  minimumConfidence = 0.65,
): NutritionField[] => {
  const conflictingKeys = collectConflictingKeys(fields);
  return fields.filter((field) =>
    fieldRequiresReview(field, conflictingKeys, minimumConfidence),
  );
};
