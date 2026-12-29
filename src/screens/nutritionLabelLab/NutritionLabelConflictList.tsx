import Button from "@/src/components/Button";
import { Text, View } from "react-native";
import type { NutritionFieldConflict } from "@/src/utils/nutritionLabel/labSessions";
import { NUTRIENT_TRANSLATION_KEYS, type LabTranslate } from "./labHelpers";

const ConflictCard = ({
  conflict,
  t,
  onSelectOption,
}: {
  conflict: NutritionFieldConflict;
  t: LabTranslate;
  onSelectOption: (conflict: NutritionFieldConflict, frameId: string) => void;
}) => (
  <View className="mb-3 rounded-xl border border-amber-400 p-3">
    <Text className="mb-2 font-semibold text-amber-800 dark:text-amber-200">
      {t("nutritionLabelLab.conflictTitle", {
        nutrient: t(
          NUTRIENT_TRANSLATION_KEYS[conflict.nutrientId] ??
            "nutritionLabelLab.nutrients.unknown",
        ),
      })}
    </Text>
    {conflict.options.map((option) => (
      <Button
        key={option.frameId}
        label={t("nutritionLabelLab.chooseFrame", {
          frame: option.frameId,
          amount: option.amount ?? "",
          unit: option.unit ?? "",
        })}
        onPress={() => onSelectOption(conflict, option.frameId)}
      />
    ))}
  </View>
);

export const NutritionLabelConflictList = ({
  conflicts,
  t,
  onSelectOption,
}: {
  conflicts: NutritionFieldConflict[];
  t: LabTranslate;
  onSelectOption: (conflict: NutritionFieldConflict, frameId: string) => void;
}) => (
  <>
    {conflicts.map((conflict) => (
      <ConflictCard
        key={`${conflict.nutrientId}:${conflict.basisId}`}
        conflict={conflict}
        t={t}
        onSelectOption={onSelectOption}
      />
    ))}
  </>
);
