import { sanitizeDiagnosticText } from "./errors";
import type {
  ImageRect,
  NutritionLabelFlag,
  OcrRead,
} from "./types";

export interface NutritionScanDiagnostics {
  cropUri: string;
  candidateUris: { variant: string; uri: string }[];
  glareMask: { width: number; height: number; values: boolean[] } | null;
  rawOcr: OcrRead | null;
  ocrEngineVersion: string;
  rulesetVersion: string;
  selectedVariant: string;
  failureMode: NutritionLabelFlag | string;
  groundTruthSlot: string | null;
  cropBounds: ImageRect;
  errorName?: string | null;
  message?: string | null;
  stage?: string;
  sessionId?: string;
  runId?: string;
  frameDimensions?: { width: number; height: number };
  activeCropBounds?: ImageRect;
}

const sanitizeOptional = (value: string | null | undefined) =>
  typeof value === "string" ? sanitizeDiagnosticText(value) : value;

const assertScanProvenance = (diagnostics: NutritionScanDiagnostics): void => {
  if (!diagnostics.cropUri) {
    throw new Error("Diagnostic export is missing required scan provenance.");
  }
  if (!diagnostics.ocrEngineVersion) {
    throw new Error("Diagnostic export is missing required scan provenance.");
  }
  if (!diagnostics.rulesetVersion) {
    throw new Error("Diagnostic export is missing required scan provenance.");
  }
};

const sanitizeOptionalText = (value: string | undefined): string | undefined => {
  if (value === undefined) return undefined;
  return sanitizeOptional(value) ?? undefined;
};

export const serializeNutritionDiagnostics = (
  diagnostics: NutritionScanDiagnostics,
): string => {
  assertScanProvenance(diagnostics);
  const payload: NutritionScanDiagnostics = {
    ...diagnostics,
    errorName: sanitizeOptional(diagnostics.errorName),
    message: sanitizeOptional(diagnostics.message),
    stage: sanitizeOptionalText(diagnostics.stage),
    sessionId: sanitizeOptionalText(diagnostics.sessionId),
    runId: sanitizeOptionalText(diagnostics.runId),
  };
  return JSON.stringify(payload);
};
