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
import type {
  CaptureQualityIssue,
  NutritionBasisId,
  NutritionField,
  NutritionLabelFlag,
} from "@/src/utils/nutritionLabel/types";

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
