import type { NutritionField } from "./types";

export const getFieldsNeedingReview = (
  fields: NutritionField[],
  minimumConfidence = 0.65,
): NutritionField[] => {
  const conflictingKeys = new Set<string>();
  const seenValues = new Map<string, number>();
  for (const field of fields) {
    const basis = field.provenance[0]?.basisId ?? "unknown";
    const key = `${field.nutrientId}:${basis}`;
    if (field.observedAmount === null) continue;
    const previous = seenValues.get(key);
    if (previous !== undefined && previous !== field.observedAmount) {
      conflictingKeys.add(key);
    }
    seenValues.set(key, field.observedAmount);
  }
  return fields.filter((field) => {
    const lowConfidence = field.provenance.some(
      ({ confidence }) => confidence < minimumConfidence,
    );
    const basis = field.provenance[0]?.basisId ?? "unknown";
    const conflict = conflictingKeys.has(`${field.nutrientId}:${basis}`);
    return (
      lowConfidence ||
      conflict ||
      field.flags.some((flag) =>
        [
          "missing",
          "glare_occluded",
          "layout_uncertain",
          "ambiguous",
          "column_order_suspect",
          "partial_crop",
          "consistency_mismatch",
        ].includes(flag),
      )
    );
  });
};
