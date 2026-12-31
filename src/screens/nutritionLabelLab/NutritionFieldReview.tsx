import Button from "@/src/components/Button";
import { useState } from "react";
import { Text, TextInput, View } from "react-native";
import { resolveManualNutrientConfirmation } from "@/src/modes/safety";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { getFieldBasisId } from "@/src/utils/nutritionLabel";
import type { NutritionField } from "@/src/utils/nutritionLabel/types";
import {
  BASIS_OPTIONS,
  FLAG_TRANSLATION_KEYS,
  NUTRIENT_TRANSLATION_KEYS,
  getBasisLabel,
  resolveFieldConfidenceLabel,
  type FieldReviewInput,
  type LabTranslate,
} from "./labHelpers";

const resolveStatusKey = (field: NutritionField) => {
  if (field.status === "confirmed") return "nutritionLabelLab.status.confirmed";
  if (field.status === "unconfirmed") {
    return "nutritionLabelLab.status.unconfirmed";
  }
  return "nutritionLabelLab.status.missing";
};

export const NutritionFieldReview = ({
  field,
  t,
  onApply,
}: {
  field: NutritionField;
  t: LabTranslate;
  onApply: (input: FieldReviewInput) => Promise<void>;
}) => {
  const tokens = useModeTokens();
  const manualConfirmationRequired = resolveManualNutrientConfirmation(tokens);
  const basisId = getFieldBasisId(field);
  const [amount, setAmount] = useState(
    field.observedAmount === null ? "" : String(field.observedAmount),
  );
  const [selectedBasis, setSelectedBasis] = useState(basisId);
  const basisIndex = BASIS_OPTIONS.indexOf(selectedBasis);
  const nextBasis = BASIS_OPTIONS[(basisIndex + 1) % BASIS_OPTIONS.length]!;
  return (
    <View className="mb-3 rounded-xl border border-gray-300 p-3 dark:border-gray-700">
      <Text className="mb-1 font-semibold text-black dark:text-white">
        {t(
          NUTRIENT_TRANSLATION_KEYS[field.nutrientId] ??
            "nutritionLabelLab.nutrients.unknown",
        )}
      </Text>
      <Text className="mb-1 text-sm text-gray-600 dark:text-gray-300">
        {t("nutritionLabelLab.fieldStatus", {
          status: t(resolveStatusKey(field)),
          flags:
            field.flags
              .map((flag) => t(FLAG_TRANSLATION_KEYS[flag]))
              .join(", ") || t("nutritionLabelLab.none"),
        })}
      </Text>
      <Text
        testID={`nutrition-field-confidence-${field.nutrientId}`}
        className="mb-2 text-xs text-gray-500 dark:text-gray-400"
      >
        {t("nutritionLabelLab.confidence.fieldConfidence", {
          state: resolveFieldConfidenceLabel({ field, t }),
        })}
      </Text>
      {manualConfirmationRequired ? (
        <Text
          testID={`nutrition-field-manual-${field.nutrientId}`}
          className="mb-2 text-xs text-amber-700 dark:text-amber-300"
        >
          {t("nutritionLabelLab.manualConfirmationRequired")}
        </Text>
      ) : null}
      <TextInput
        accessibilityLabel={t("nutritionLabelLab.amount")}
        keyboardType="decimal-pad"
        value={amount}
        onChangeText={setAmount}
        placeholder={t("nutritionLabelLab.amount")}
        className="mb-2 rounded-lg border border-gray-300 px-3 py-2 text-black dark:text-white"
      />
      <View className="flex-row gap-2">
        <Button
          label={t("nutritionLabelLab.basis", {
            basis: getBasisLabel({ basis: selectedBasis, t }),
          })}
          onPress={() => setSelectedBasis(nextBasis)}
        />
        <Button
          label={t("nutritionLabelLab.confirmField")}
          onPress={() =>
            void onApply({ field, amountText: amount, basisId: selectedBasis })
          }
        />
      </View>
    </View>
  );
};
