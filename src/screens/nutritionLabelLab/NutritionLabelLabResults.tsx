import Button from "@/src/components/Button";
import { Text, View } from "react-native";
import type {
  NutritionFieldConflict,
  NutritionLabSessionRecord,
} from "@/src/utils/nutritionLabel/labSessions";
import {
  getFieldBasisId,
  summarizeFieldConfidence,
} from "@/src/utils/nutritionLabel";
import type { NutritionField } from "@/src/utils/nutritionLabel/types";
import { NutritionFieldReview } from "./NutritionFieldReview";
import { NutritionLabelConflictList } from "./NutritionLabelConflictList";
import { NutritionLabelLabMeta } from "./NutritionLabelLabMeta";
import { NutritionLabelLabWarnings } from "./NutritionLabelLabWarnings";
import type { FieldReviewInput, LabTranslate } from "./labHelpers";

export const NutritionLabelLabResults = ({
  record,
  conflicts,
  reviewFields,
  confidenceFields,
  exportLocation,
  t,
  onSelectConflictOption,
  onApplyReview,
  onExportBundle,
  onCaptureAnother,
}: {
  record: NutritionLabSessionRecord;
  conflicts: NutritionFieldConflict[];
  reviewFields: NutritionField[];
  confidenceFields?: NutritionField[];
  exportLocation: string;
  t: LabTranslate;
  onSelectConflictOption: (
    conflict: NutritionFieldConflict,
    frameId: string,
  ) => void;
  onApplyReview: (input: FieldReviewInput) => Promise<void>;
  onExportBundle: () => void;
  onCaptureAnother: () => void;
}) => {
  const confidenceSummary = summarizeFieldConfidence(
    confidenceFields?.length ? confidenceFields : record.result.fields,
  );
  return (
  <>
    <NutritionLabelLabMeta record={record} t={t} />
    <NutritionLabelLabWarnings record={record} t={t} />
    <Text
      testID="nutrition-field-confidence-summary"
      className="mb-3 text-sm text-gray-600 dark:text-gray-300"
    >
      {t("nutritionLabelLab.confidence.summary", {
        verified: confidenceSummary.verified,
        needsReview: confidenceSummary.needsReview,
        empty: confidenceSummary.empty,
      })}
    </Text>
    <NutritionLabelConflictList
      conflicts={conflicts}
      t={t}
      onSelectOption={onSelectConflictOption}
    />
    {reviewFields.length === 0 ? (
      <Text className="my-3 text-gray-600 dark:text-gray-300">
        {t("nutritionLabelLab.noReviewFields")}
      </Text>
    ) : (
      reviewFields.map((field) => (
        <NutritionFieldReview
          key={`${field.nutrientId}:${getFieldBasisId(field)}`}
          field={field}
          t={t}
          onApply={onApplyReview}
        />
      ))
    )}
    <View className="my-4">
      <Button
        label={t("nutritionLabelLab.exportBundle")}
        onPress={onExportBundle}
      />
    </View>
    <View className="mb-4">
      <Button
        label={t("nutritionLabelLab.captureAnotherFrame")}
        onPress={onCaptureAnother}
      />
    </View>
    {exportLocation ? (
      <Text className="mb-4 text-sm text-gray-600 dark:text-gray-300">
        {t("nutritionLabelLab.exportLocation", {
          location: exportLocation,
        })}
      </Text>
    ) : null}
  </>
  );
};
