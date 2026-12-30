import { updateNutritionLabRecord } from "@/src/utils/nutritionLabel/labSessionStore";
import type { NutritionLabSessionRecord } from "@/src/utils/nutritionLabel/labSessions";
import type { NutritionField } from "@/src/utils/nutritionLabel/types";
import {
  buildReviewedRecord,
  updateReconciledFieldList,
  type FieldReviewInput,
  type LabTranslate,
} from "./labHelpers";

export const useNutritionLabelLabReview = ({
  record,
  setRecord,
  setReconciledFields,
  setError,
  t,
}: {
  record: NutritionLabSessionRecord | null;
  setRecord: (record: NutritionLabSessionRecord) => void;
  setReconciledFields: (
    updater: (current: NutritionField[] | null) => NutritionField[] | null,
  ) => void;
  setError: (error: string) => void;
  t: LabTranslate;
}) => {
  const applyReview = async ({
    field,
    amountText,
    basisId,
  }: FieldReviewInput) => {
    if (!record) return;
    const amount = amountText.trim() === "" ? null : Number(amountText);
    if (amount !== null && !Number.isFinite(amount)) {
      setError(t("nutritionLabelLab.invalidAmount"));
      return;
    }
    const { updatedField, updatedRecord } = buildReviewedRecord({
      record,
      field,
      amount,
      basisId,
    });
    setRecord(updatedRecord);
    setReconciledFields((current) =>
      updateReconciledFieldList({ current, field, updatedField }),
    );
    try {
      await updateNutritionLabRecord(
        record.sessionId,
        record.frameId,
        () => updatedRecord,
      );
    } catch (reviewError) {
      console.warn("Unable to save nutrition-label field review.", {
        errorName:
          reviewError instanceof Error ? reviewError.name : typeof reviewError,
      });
      setError(t("nutritionLabelLab.reviewLocalOnly"));
    }
  };

  return { applyReview };
};
