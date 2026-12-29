import { Text } from "react-native";
import type { NutritionLabSessionRecord } from "@/src/utils/nutritionLabel/labSessions";
import type { LabTranslate } from "./labHelpers";

export const NutritionLabelLabMeta = ({
  record,
  t,
}: {
  record: NutritionLabSessionRecord;
  t: LabTranslate;
}) => (
  <>
    <Text className="my-3 text-sm text-gray-500">
      {t("nutritionLabelLab.scanMetadata", {
        engine: record.result.engineVersion,
        ruleset: record.result.rulesetVersion,
      })}
    </Text>
    <Text className="mb-3 text-xs text-gray-500">
      {t("nutritionLabelLab.scanProvenance", {
        session: record.sessionId,
        width: record.originalDimensions.width,
        height: record.originalDimensions.height,
        x: record.region.x,
        y: record.region.y,
        roiWidth: record.region.width,
        roiHeight: record.region.height,
        stability: t(
          record.stable
            ? "nutritionLabelLab.stable"
            : "nutritionLabelLab.unstable",
        ),
        reads: record.stabilizationReads,
      })}
    </Text>
    {record.result.unsupportedScripts.length > 0 ? (
      <Text className="mb-3 text-amber-700">
        {t("nutritionLabelLab.unsupportedLanguage")}
      </Text>
    ) : null}
  </>
);
