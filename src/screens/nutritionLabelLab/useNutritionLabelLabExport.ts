import { useState } from "react";
import { getNutritionLabArtifact } from "@/src/utils/nutritionLabel/labSessionStore";
import type { NutritionLabSessionRecord } from "@/src/utils/nutritionLabel/labSessions";
import {
  buildNutritionFailureReplayBundle,
  buildNutritionReplayBundle,
  resolveDisplayExportLocation,
  safeFileName,
} from "@/src/utils/nutritionLabel/replayBundle";
import type { NutritionLabErrorDiagnostic } from "@/src/utils/nutritionLabel/errors";
import type { LabTranslate, NutritionLabScanFailure } from "./labHelpers";
import { saveNutritionReplayArchive } from "./saveReplayArchive";

const resolveExportDiagnostic = (input: {
  diagnosticOverride?: NutritionLabErrorDiagnostic | null;
  failure?: NutritionLabScanFailure | null;
  record: NutritionLabSessionRecord | null;
}): NutritionLabErrorDiagnostic | null =>
  input.diagnosticOverride ??
  input.failure?.diagnostic ??
  input.record?.result.engineFailure ??
  null;

const usesFullRecordArchive = (input: {
  record: NutritionLabSessionRecord;
  diagnostic: NutritionLabErrorDiagnostic | null;
}): boolean => {
  if (input.record.cropRef) return true;
  return !input.diagnostic;
};

const buildFullRecordExport = async (input: {
  record: NutritionLabSessionRecord;
  diagnostic: NutritionLabErrorDiagnostic | null;
}) => ({
  archive: await buildNutritionReplayBundle(
    input.record,
    getNutritionLabArtifact,
    {
      diagnostics: input.diagnostic,
      runId: input.diagnostic?.runId ?? input.record.runId,
    },
  ),
  fileName: `nutrition-label-${safeFileName(input.record.sessionId)}.zip`,
});

const buildFailureExport = (diagnostic: NutritionLabErrorDiagnostic) => ({
  archive: buildNutritionFailureReplayBundle(diagnostic),
  fileName: `nutrition-label-failure-${safeFileName(diagnostic.sessionId || "session")}.zip`,
});

const selectReplayExport = async (input: {
  record: NutritionLabSessionRecord | null;
  diagnostic: NutritionLabErrorDiagnostic | null;
}) => {
  const { record, diagnostic } = input;
  if (record) {
    if (usesFullRecordArchive({ record, diagnostic })) {
      return buildFullRecordExport({ record, diagnostic });
    }
  }
  if (!diagnostic) {
    throw new Error("A replay diagnostic is required for failure export.");
  }
  return buildFailureExport(diagnostic);
};

export const useNutritionLabelLabExport = ({
  record,
  failure = null,
  setError,
  t,
}: {
  record: NutritionLabSessionRecord | null;
  failure?: NutritionLabScanFailure | null;
  setError: (error: string) => void;
  t: LabTranslate;
}) => {
  const [exportLocation, setExportLocation] = useState("");

  const exportBundle = async (
    diagnosticOverride?: NutritionLabErrorDiagnostic | null,
  ) => {
    const diagnostic = resolveExportDiagnostic({
      diagnosticOverride,
      failure,
      record,
    });
    if (!record && !diagnostic) return;
    try {
      const { archive, fileName } = await selectReplayExport({
        record,
        diagnostic,
      });
      const location = await saveNutritionReplayArchive(archive, fileName);
      setExportLocation(resolveDisplayExportLocation(location));
    } catch (exportError) {
      console.warn("Nutrition-label replay export failed.", {
        errorName:
          exportError instanceof Error ? exportError.name : typeof exportError,
      });
      setError(t("nutritionLabelLab.exportFailed"));
    }
  };

  return { exportLocation, exportBundle };
};
