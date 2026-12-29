import { useState } from "react";
import { runNutritionLabelLab } from "@/src/utils/nutritionLabel/labRuntime";
import { listNutritionLabRecords } from "@/src/utils/nutritionLabel/labSessionStore";
import type { NutritionLabSessionRecord } from "@/src/utils/nutritionLabel/labSessions";
import {
  canStartScan,
  parseNormalizedRoi,
  resolveScanErrorKeyFromError,
  type LabTranslate,
} from "./labHelpers";

export const useNutritionLabelLabScan = ({
  photo,
  sessionId,
  language,
  normalizedRoi,
  labMode,
  setRecord,
  applyReconciliation,
  setError,
  t,
}: {
  photo?: string;
  sessionId: string;
  language: string;
  normalizedRoi?: string;
  labMode: boolean;
  setRecord: (record: NutritionLabSessionRecord) => void;
  applyReconciliation: (records: NutritionLabSessionRecord[]) => void;
  setError: (error: string) => void;
  t: LabTranslate;
}) => {
  const [isRunning, setIsRunning] = useState(false);

  const runScan = async () => {
    if (!photo) return;
    if (!canStartScan({ isRunning, labMode })) return;
    setError("");
    setIsRunning(true);
    try {
      const savedRecord = await runNutritionLabelLab({
        photoUri: photo,
        sessionId,
        locale: language,
        normalizedRoi: parseNormalizedRoi({ value: normalizedRoi }),
      });
      setRecord(savedRecord);
      const records = await listNutritionLabRecords(sessionId);
      applyReconciliation(records);
    } catch (scanError) {
      console.warn("Offline nutrition-label scan failed.", scanError);
      setError(t(resolveScanErrorKeyFromError({ error: scanError })));
    } finally {
      setIsRunning(false);
    }
  };

  return { isRunning, runScan };
};
