import { useTranslation } from "react-i18next";
import {
  applyNutritionFieldReview,
  getFieldBasisId,
  getFieldsNeedingReview,
} from "@/src/utils/nutritionLabel";
import type {
  NutritionFieldConflict,
  NutritionLabSessionRecord,
} from "@/src/utils/nutritionLabel/labSessions";
import {
  resolveFieldConfidenceState,
  type FieldConfidenceState,
} from "@/src/utils/nutritionLabel/review";
import type {
  CaptureQualityIssue,
  NutritionBasisId,
  NutritionField,
  NutritionLabelFlag,
} from "@/src/utils/nutritionLabel/types";
import {
  NUTRITION_CAPTURE_QUALITY_WARNING,
  NUTRITION_OCR_ENGINE_FAILURE,
  type NutritionErrorCategory,
  type NutritionLabErrorDiagnostic,
} from "@/src/utils/nutritionLabel/errors";

export type LabTranslate = ReturnType<typeof useTranslation>["t"];

export interface FieldReviewInput {
  field: NutritionField;
  amountText: string;
  basisId: NutritionBasisId;
}

export const FLAG_TRANSLATION_KEYS: Record<NutritionLabelFlag, string> = {
  partial_crop: "nutritionLabelLab.flags.partial_crop",
  glare_occluded: "nutritionLabelLab.flags.glare_occluded",
  missing: "nutritionLabelLab.flags.missing",
  layout_uncertain: "nutritionLabelLab.flags.layout_uncertain",
  ambiguous: "nutritionLabelLab.flags.ambiguous",
  column_order_suspect: "nutritionLabelLab.flags.column_order_suspect",
  consistency_mismatch: "nutritionLabelLab.flags.consistency_mismatch",
};

export const NUTRIENT_TRANSLATION_KEYS: Record<string, string> = {
  calories: "nutritionLabelLab.nutrients.calories",
  protein: "nutritionLabelLab.nutrients.protein",
  carbohydrate: "nutritionLabelLab.nutrients.carbohydrate",
  fat: "nutritionLabelLab.nutrients.fat",
  saturated_fat: "nutritionLabelLab.nutrients.saturated_fat",
  fiber: "nutritionLabelLab.nutrients.fiber",
  sugar: "nutritionLabelLab.nutrients.sugar",
  added_sugar: "nutritionLabelLab.nutrients.added_sugar",
  sodium: "nutritionLabelLab.nutrients.sodium",
  salt: "nutritionLabelLab.nutrients.salt",
};

export const QUALITY_TRANSLATION_KEYS: Record<CaptureQualityIssue, string> = {
  blur_score: "nutritionLabelLab.quality.blur_score",
  glare_ratio: "nutritionLabelLab.quality.glare_ratio",
  roi_coverage: "nutritionLabelLab.quality.roi_coverage",
  dimensions: "nutritionLabelLab.quality.dimensions",
  contrast: "nutritionLabelLab.quality.contrast",
  clipped_glare: "nutritionLabelLab.quality.clipped_glare",
};

export const CONFIDENCE_STATE_TRANSLATION_KEYS: Record<
  FieldConfidenceState,
  string
> = {
  verified: "nutritionLabelLab.confidence.verified",
  needs_review: "nutritionLabelLab.confidence.needs_review",
  empty: "nutritionLabelLab.confidence.empty",
};

export const resolveFieldConfidenceLabel = ({
  field,
  t,
}: {
  field: NutritionField;
  t: LabTranslate;
}): string =>
  t(CONFIDENCE_STATE_TRANSLATION_KEYS[resolveFieldConfidenceState(field)]);

export const MAX_SCAN_RETRIES = 2;
export const SCAN_RETRY_BACKOFF_MS = [500, 1200] as const;

export const getScanRetryBackoffMs = (failedAttempts: number): number => {
  const index = Math.max(0, failedAttempts - 1);
  return (
    SCAN_RETRY_BACKOFF_MS[
      Math.min(index, SCAN_RETRY_BACKOFF_MS.length - 1)
    ] ?? SCAN_RETRY_BACKOFF_MS[SCAN_RETRY_BACKOFF_MS.length - 1]!
  );
};

export const canRetryScan = (failedAttempts: number): boolean =>
  failedAttempts <= MAX_SCAN_RETRIES;

export interface NutritionLabScanFailure {
  category: NutritionErrorCategory;
  diagnostic: NutritionLabErrorDiagnostic;
  retryable: boolean;
}

export const buildScanFailure = (
  diagnostic: NutritionLabErrorDiagnostic,
): NutritionLabScanFailure => {
  const category =
    diagnostic.category === NUTRITION_CAPTURE_QUALITY_WARNING
      ? NUTRITION_CAPTURE_QUALITY_WARNING
      : NUTRITION_OCR_ENGINE_FAILURE;
  const retryable =
    category === NUTRITION_CAPTURE_QUALITY_WARNING ||
    diagnostic.code === "ocr_engine_failure" ||
    diagnostic.code === "ocr_circuit_open" ||
    diagnostic.code === "ocr_timeout" ||
    diagnostic.code === "worker_oom" ||
    diagnostic.code === "ocr_unavailable";
  return { category, diagnostic, retryable };
};

export const resolveFailureMessageKey = (
  diagnostic: NutritionLabErrorDiagnostic,
): string => {
  if (diagnostic.category === NUTRITION_CAPTURE_QUALITY_WARNING) {
    return "nutritionLabelLab.recovery.captureTitle";
  }
  switch (diagnostic.code) {
    case "worker_oom":
      return "nutritionLabelLab.workerOom";
    case "ocr_unavailable":
      return "nutritionLabelLab.ocrUnavailable";
    case "ocr_circuit_open":
      return "nutritionLabelLab.recovery.circuitTitle";
    case "ocr_timeout":
      return "nutritionLabelLab.recovery.timeoutTitle";
    case "ocr_budget_exceeded":
      return "nutritionLabelLab.recovery.budgetTitle";
    case "ocr_engine_failure":
      return "nutritionLabelLab.recovery.engineTitle";
    default:
      return "nutritionLabelLab.scanFailed";
  }
};

export const resolveFailureBodyKey = (
  diagnostic: NutritionLabErrorDiagnostic,
): string => {
  if (diagnostic.category === NUTRITION_CAPTURE_QUALITY_WARNING) {
    return "nutritionLabelLab.recovery.captureBody";
  }
  switch (diagnostic.code) {
    case "ocr_circuit_open":
      return "nutritionLabelLab.recovery.circuitBody";
    case "ocr_timeout":
      return "nutritionLabelLab.recovery.timeoutBody";
    case "ocr_budget_exceeded":
      return "nutritionLabelLab.recovery.budgetBody";
    case "worker_oom":
      return "nutritionLabelLab.recovery.memoryBody";
    case "ocr_unavailable":
      return "nutritionLabelLab.recovery.unavailableBody";
    default:
      return "nutritionLabelLab.recovery.engineBody";
  }
};

export const BASIS_OPTIONS: NutritionBasisId[] = [
  "per_serving",
  "per_100g_100ml",
  "per_pack",
  "as_prepared",
];

export const CAPTURE_WARNING_FLAGS: NutritionLabelFlag[] = [
  "partial_crop",
  "glare_occluded",
];

export const getBasisLabel = ({
  basis,
  t,
}: {
  basis: NutritionBasisId;
  t: LabTranslate;
}): string => {
  switch (basis) {
    case "per_serving":
      return t("nutritionLabelLab.bases.per_serving");
    case "per_100g_100ml":
      return t("nutritionLabelLab.bases.per_100g_100ml");
    case "per_pack":
      return t("nutritionLabelLab.bases.per_pack");
    case "as_prepared":
      return t("nutritionLabelLab.bases.as_prepared");
    default:
      return t("nutritionLabelLab.bases.unknown");
  }
};

export const canStartScan = ({
  isRunning,
  labMode,
}: {
  isRunning: boolean;
  labMode: boolean;
}): boolean => {
  if (isRunning) return false;
  return labMode;
};

export const parseNormalizedRoi = ({ value }: { value?: string }): unknown => {
  if (!value) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
};

const resolveScanErrorKey = ({
  code,
}: {
  code: string | null;
}): string => {
  if (code === "worker_oom") return "nutritionLabelLab.workerOom";
  if (code === "ocr_unavailable") return "nutritionLabelLab.ocrUnavailable";
  if (code === "ocr_engine_failure") {
    return "nutritionLabelLab.recovery.engineTitle";
  }
  if (code === "ocr_circuit_open") {
    return "nutritionLabelLab.recovery.circuitTitle";
  }
  if (code === "ocr_timeout") {
    return "nutritionLabelLab.recovery.timeoutTitle";
  }
  if (code === "ocr_budget_exceeded") {
    return "nutritionLabelLab.recovery.budgetTitle";
  }
  if (code === "capture_quality_gate") {
    return "nutritionLabelLab.recovery.captureTitle";
  }
  return "nutritionLabelLab.scanFailed";
};

const getScanErrorCode = ({ error }: { error: unknown }): string | null => {
  if (!(error instanceof Error)) return null;
  if (!("code" in error)) return null;
  return typeof error.code === "string" ? error.code : null;
};

export const resolveScanErrorKeyFromError = ({
  error,
}: {
  error: unknown;
}): string =>
  resolveScanErrorKey({ code: getScanErrorCode({ error }) });

export const resolveReviewFields = ({
  record,
  reconciledFields,
}: {
  record: NutritionLabSessionRecord | null;
  reconciledFields: NutritionField[] | null;
}) => {
  if (!record) return [];
  return getFieldsNeedingReview(
    reconciledFields?.length ? reconciledFields : record.result.fields,
  );
};

const isSameField = (candidate: NutritionField, field: NutritionField) =>
  candidate.nutrientId === field.nutrientId &&
  getFieldBasisId(candidate) === getFieldBasisId(field);

export const updateReconciledFieldList = ({
  current,
  field,
  updatedField,
}: {
  current: NutritionField[] | null;
  field: NutritionField;
  updatedField: NutritionField;
}) =>
  current?.map((candidate) =>
    isSameField(candidate, field) ? updatedField : candidate,
  ) ?? null;

export const buildReviewedRecord = ({
  record,
  field,
  amount,
  basisId,
}: {
  record: NutritionLabSessionRecord;
  field: NutritionField;
  amount: number | null;
  basisId: NutritionBasisId;
}) => {
  const index = record.result.fields.findIndex((candidate) =>
    isSameField(candidate, field),
  );
  const updatedField = applyNutritionFieldReview(field, amount, basisId);
  const updatedFields =
    index < 0
      ? [...record.result.fields, updatedField]
      : record.result.fields.map((candidate, fieldIndex) =>
          fieldIndex === index ? updatedField : candidate,
        );
  const updatedRecord = {
    ...record,
    result: { ...record.result, fields: updatedFields },
  };
  return { updatedField, updatedRecord };
};

export const resolveCaptureWarningFlags = ({
  flags,
}: {
  flags: NutritionLabelFlag[];
}) => flags.filter((flag) => CAPTURE_WARNING_FLAGS.includes(flag));

export const resolveConflictOptionLabel = ({
  conflict,
  option,
  t,
}: {
  conflict: NutritionFieldConflict;
  option: NutritionFieldConflict["options"][number];
  t: LabTranslate;
}) => ({
  frame: option.frameId,
  amount: option.amount ?? "",
  unit: option.unit ?? "",
  nutrientKey:
    NUTRIENT_TRANSLATION_KEYS[conflict.nutrientId] ??
    "nutritionLabelLab.nutrients.unknown",
});
