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

export type FieldConfidenceState = "verified" | "needs_review" | "empty";

export interface FieldConfidenceSummary {
  verified: number;
  needsReview: number;
  empty: number;
}

export const resolveFieldConfidenceState = (
  field: NutritionField,
  minimumConfidence = 0.65,
): FieldConfidenceState => {
  if (field.observedAmount === null) {
    return field.status === "confirmed" ? "verified" : "empty";
  }
  if (field.status === "confirmed") return "verified";
  if (field.provenance.length === 0) return "needs_review";
  if (field.provenance.some(({ confidence }) => confidence < minimumConfidence)) {
    return "needs_review";
  }
  if (!field.unit) return "needs_review";
  if (field.flags.some((flag) => REVIEW_FLAGS.has(flag))) {
    return "needs_review";
  }
  return "verified";
};

export const summarizeFieldConfidence = (
  fields: NutritionField[],
  minimumConfidence = 0.65,
): FieldConfidenceSummary => {
  const summary: FieldConfidenceSummary = {
    verified: 0,
    needsReview: 0,
    empty: 0,
  };
  for (const field of fields) {
    const state = resolveFieldConfidenceState(field, minimumConfidence);
    if (state === "verified") summary.verified += 1;
    else if (state === "needs_review") summary.needsReview += 1;
    else summary.empty += 1;
  }
  return summary;
};
