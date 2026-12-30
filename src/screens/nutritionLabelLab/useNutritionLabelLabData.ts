import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import { reconcileNutritionFrames } from "@/src/utils/nutritionLabel";
import { listNutritionLabRecords } from "@/src/utils/nutritionLabel/labSessionStore";
import type {
  NutritionFieldConflict,
  NutritionLabSessionRecord,
} from "@/src/utils/nutritionLabel/labSessions";
import type { NutritionField } from "@/src/utils/nutritionLabel/types";
import { resolveReviewFields, type LabTranslate } from "./labHelpers";

export const useNutritionLabelLabData = ({
  sessionId,
  t,
}: {
  sessionId: string;
  t: LabTranslate;
}) => {
  const [record, setRecord] = useState<NutritionLabSessionRecord | null>(null);
  const [reconciledFields, setReconciledFields] = useState<
    NutritionField[] | null
  >(null);
  const [conflicts, setConflicts] = useState<NutritionFieldConflict[]>([]);
  const [error, setError] = useState("");
  const translateRef = useRef(t);

  useEffect(() => {
    translateRef.current = t;
  }, [t]);

  const applyReconciliation = useCallback(
    (records: NutritionLabSessionRecord[]) => {
      const reconciliation = reconcileNutritionFrames(records);
      setConflicts(reconciliation.conflicts);
      setReconciledFields(reconciliation.fields);
    },
    [],
  );

  const applyLoadedRecords = useCallback(
    (records: NutritionLabSessionRecord[]) => {
      setRecord(records.at(-1) ?? null);
      applyReconciliation(records);
    },
    [applyReconciliation],
  );

  useEffect(() => {
    if (!getFeatureFlag("nutritionLabelLabEnabled")) return;
    let active = true;
    const loadRecords = async () => {
      try {
        const records = await listNutritionLabRecords(sessionId);
        if (active) applyLoadedRecords(records);
      } catch (loadError: unknown) {
        if (!active) return;
        console.warn("Unable to load nutrition-label lab records.", {
          errorName: loadError instanceof Error ? loadError.name : typeof loadError,
        });
        setError(translateRef.current("nutritionLabelLab.scanFailed"));
      }
    };
    void loadRecords();
    return () => {
      active = false;
    };
  }, [applyLoadedRecords, sessionId]);

  const reviewFields = useMemo(
    () => resolveReviewFields({ record, reconciledFields }),
    [record, reconciledFields],
  );

  return {
    record,
    setRecord,
    reconciledFields,
    setReconciledFields,
    conflicts,
    setConflicts,
    error,
    setError,
    reviewFields,
    applyReconciliation,
  };
};
