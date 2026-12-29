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
}

export const serializeNutritionDiagnostics = (
  diagnostics: NutritionScanDiagnostics,
): string => {
  if (!diagnostics.cropUri) {
    throw new Error("Diagnostic export is missing required scan provenance.");
  }
  if (!diagnostics.ocrEngineVersion) {
    throw new Error("Diagnostic export is missing required scan provenance.");
  }
  if (!diagnostics.rulesetVersion) {
    throw new Error("Diagnostic export is missing required scan provenance.");
  }
  return JSON.stringify(diagnostics);
};
