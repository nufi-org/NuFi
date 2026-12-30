import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getFeatureFlag } from "@/src/components/shared/featureFlags";
import { reconcileNutritionFrames } from "@/src/utils/nutritionLabel";
import { scheduleAfterInteractions } from "@/src/utils/performance/scheduling";
import { listNutritionLabRecords } from "@/src/utils/nutritionLabel/labSessionStore";
import type {
  NutritionFieldConflict,
  NutritionLabSessionRecord,
} from "@/src/utils/nutritionLabel/labSessions";
import type { NutritionField } from "@/src/utils/nutritionLabel/types";
import { resolveReviewFields, type LabTranslate } from "./labHelpers";

const isCurrentReconciliationRun = (
  mountedRef: React.MutableRefObject<boolean>,
  runRef: React.MutableRefObject<number>,
  run: number,
): boolean => mountedRef.current && runRef.current === run;

const useDeferredReconciliation = ({
  setReconciledFields,
  setConflicts,
}: {
  setReconciledFields: React.Dispatch<
    React.SetStateAction<NutritionField[] | null>
  >;
  setConflicts: React.Dispatch<
    React.SetStateAction<NutritionFieldConflict[]>
  >;
}) => {
  const mountedRef = useRef(true);
  const reconciliationRunRef = useRef(0);
  const cancelReconciliationRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      reconciliationRunRef.current += 1;
      cancelReconciliationRef.current?.();
      cancelReconciliationRef.current = null;
    };
  }, []);

  return useCallback(
    (records: NutritionLabSessionRecord[]) => {
      cancelReconciliationRef.current?.();
      cancelReconciliationRef.current = null;
      const run = reconciliationRunRef.current + 1;
      reconciliationRunRef.current = run;
      cancelReconciliationRef.current = scheduleAfterInteractions(() => {
        cancelReconciliationRef.current = null;
        if (
          !isCurrentReconciliationRun(
            mountedRef,
            reconciliationRunRef,
            run,
          )
        ) {
          return;
        }
        const reconciliation = reconcileNutritionFrames(records);
        if (
          !isCurrentReconciliationRun(
            mountedRef,
            reconciliationRunRef,
            run,
          )
        ) {
          return;
        }
        setConflicts(reconciliation.conflicts);
        setReconciledFields(reconciliation.fields);
      });
    },
    [setConflicts, setReconciledFields],
  );
};

const reportNutritionLabLoadError = (
  loadError: unknown,
  setError: React.Dispatch<React.SetStateAction<string>>,
  translateRef: React.MutableRefObject<LabTranslate>,
) => {
  console.warn("Unable to load nutrition-label lab records.", {
    errorName: loadError instanceof Error ? loadError.name : typeof loadError,
  });
  setError(translateRef.current("nutritionLabelLab.scanFailed"));
};

const loadNutritionLabRecordsIntoState = async (params: {
  sessionId: string;
  isActive: () => boolean;
  applyLoadedRecords: (records: NutritionLabSessionRecord[]) => void;
  setError: React.Dispatch<React.SetStateAction<string>>;
  translateRef: React.MutableRefObject<LabTranslate>;
}) => {
  const {
    sessionId,
    isActive,
    applyLoadedRecords,
    setError,
    translateRef,
  } = params;
  try {
    const records = await listNutritionLabRecords(sessionId);
    if (isActive()) applyLoadedRecords(records);
  } catch (loadError: unknown) {
    if (!isActive()) return;
    reportNutritionLabLoadError(loadError, setError, translateRef);
  }
};

const useNutritionLabRecordsLoad = (params: {
  sessionId: string;
  translateRef: React.MutableRefObject<LabTranslate>;
  applyLoadedRecords: (records: NutritionLabSessionRecord[]) => void;
  setError: React.Dispatch<React.SetStateAction<string>>;
}) => {
  const { sessionId, translateRef, applyLoadedRecords, setError } = params;
  useEffect(() => {
    if (!getFeatureFlag("nutritionLabelLabEnabled")) return;
    let active = true;
    void loadNutritionLabRecordsIntoState({
      sessionId,
      isActive: () => active,
      applyLoadedRecords,
      setError,
      translateRef,
    });
    return () => {
      active = false;
    };
  }, [applyLoadedRecords, sessionId, setError, translateRef]);
};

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

  const applyReconciliation = useDeferredReconciliation({
    setReconciledFields,
    setConflicts,
  });
  const applyLoadedRecords = useCallback(
    (records: NutritionLabSessionRecord[]) => {
      setRecord(records.at(-1) ?? null);
      applyReconciliation(records);
    },
    [applyReconciliation],
  );
  useNutritionLabRecordsLoad({
    sessionId,
    translateRef,
    applyLoadedRecords,
    setError,
  });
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
