import { Text } from "react-native";
import type { NutritionLabSessionRecord } from "@/src/utils/nutritionLabel/labSessions";
import {
  FLAG_TRANSLATION_KEYS,
  QUALITY_TRANSLATION_KEYS,
  resolveCaptureWarningFlags,
  type LabTranslate,
} from "./labHelpers";

export const NutritionLabelLabWarnings = ({
  record,
  t,
}: {
  record: NutritionLabSessionRecord;
  t: LabTranslate;
}) => {
  const captureFlags = resolveCaptureWarningFlags({
    flags: record.result.flags,
  });
  return (
    <>
      {captureFlags.length > 0 ? (
        <Text className="mb-3 text-amber-700 dark:text-amber-300">
          {t("nutritionLabelLab.captureWarning", {
            flags: captureFlags
              .map((flag) => t(FLAG_TRANSLATION_KEYS[flag]))
              .join(", "),
          })}
        </Text>
      ) : null}
      {record.result.qualityIssues.length > 0 ? (
        <Text className="mb-3 text-amber-700 dark:text-amber-300">
          {t("nutritionLabelLab.qualityWarning", {
            issues: record.result.qualityIssues
              .map((issue) => t(QUALITY_TRANSLATION_KEYS[issue]))
              .join(", "),
          })}
        </Text>
      ) : null}
    </>
  );
};
