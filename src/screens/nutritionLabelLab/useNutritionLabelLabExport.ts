import { useState } from "react";
import { getNutritionLabArtifact } from "@/src/utils/nutritionLabel/labSessionStore";
import type { NutritionLabSessionRecord } from "@/src/utils/nutritionLabel/labSessions";
import { buildNutritionReplayBundle } from "@/src/utils/nutritionLabel/replayBundle";
import type { LabTranslate } from "./labHelpers";
import { saveNutritionReplayArchive } from "./saveReplayArchive";

export const useNutritionLabelLabExport = ({
  record,
  setError,
  t,
}: {
  record: NutritionLabSessionRecord | null;
  setError: (error: string) => void;
  t: LabTranslate;
}) => {
  const [exportLocation, setExportLocation] = useState("");

  const exportBundle = async () => {
    if (!record) return;
    try {
      const archive = await buildNutritionReplayBundle(
        record,
        getNutritionLabArtifact,
      );
      const location = await saveNutritionReplayArchive(
        archive,
        `nutrition-label-${record.sessionId}.zip`,
      );
      setExportLocation(location);
    } catch (exportError) {
      console.warn("Nutrition-label replay export failed.", exportError);
      setError(t("nutritionLabelLab.exportFailed"));
    }
  };

  return { exportLocation, exportBundle };
};
