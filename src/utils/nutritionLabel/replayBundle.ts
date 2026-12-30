import { zipSync } from "fflate";
import {
  sanitizeDiagnosticText,
  type NutritionLabErrorDiagnostic,
} from "./errors";
import type { NutritionLabSessionRecord } from "./labSessions";

export type NutritionArtifactReader = (
  uri: string,
) => Promise<Uint8Array | null>;

export interface NutritionReplayBundleOptions {
  diagnostics?: NutritionLabErrorDiagnostic | null;
  runId?: string;
}

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

const sanitizeOptionalText = (
  value: string | null | undefined,
): string | null =>
  typeof value === "string" ? sanitizeDiagnosticText(value) : null;

const buildReplayDiagnostics = (
  record: NutritionLabSessionRecord,
  options: NutritionReplayBundleOptions,
) => {
  const failure = options.diagnostics ?? record.result.engineFailure ?? null;
  return {
    errorName: sanitizeOptionalText(failure?.errorName ?? null),
    message: sanitizeOptionalText(failure?.message ?? null),
    stage: sanitizeOptionalText(failure?.stage ?? "complete"),
    sessionId: sanitizeDiagnosticText(record.sessionId),
    runId: sanitizeOptionalText(
      options.runId ?? failure?.runId ?? record.runId ?? null,
    ),
    frameDimensions: record.originalDimensions,
    cropBounds: record.region,
    qualityIssues: failure?.qualityIssues ?? record.result.qualityIssues,
    circuitOpen: failure?.circuitOpen ?? false,
  };
};

export const buildNutritionReplayBundle = async (
  record: NutritionLabSessionRecord,
  readArtifact: NutritionArtifactReader,
  options: NutritionReplayBundleOptions = {},
): Promise<Uint8Array> => {
  if (!record.cropRef) {
    throw new Error("A retained EXIF-stripped crop is required for replay export.");
  }
  const crop = await requirePng(readArtifact, record.cropRef, "crop.png");
  const files: Record<string, Uint8Array> = {
    "crop.png": crop,
    "glare-mask.json": encodeJson(
      sanitizeReplayValue(record.result.diagnostics.glareMask),
    ),
    "raw-ocr.json": encodeJson(
      sanitizeReplayValue(record.result.diagnostics.rawOcr),
    ),
    "scan.json": encodeJson({
      session_id: sanitizeDiagnosticText(record.sessionId),
      frame_id: sanitizeDiagnosticText(record.frameId),
      ocr_engine_version: record.result.engineVersion,
      ruleset_version: record.result.rulesetVersion,
      original_dimensions: record.originalDimensions,
      roi: record.region,
      winning_variant: safeFileName(record.result.selectedVariant),
      stage_latencies_ms: record.result.stageLatenciesMs,
      stable: record.stable,
      stabilization_reads: record.stabilizationReads,
      diagnostics: buildReplayDiagnostics(record, options),
    }),
    "ground_truth.json": encodeJson({}),
  };
  for (const candidate of record.result.diagnostics.candidateUris) {
    const image = await requirePng(
      readArtifact,
      candidate.uri,
      `${candidate.variant}.png`,
    );
    files[`variants/${safeFileName(candidate.variant)}.png`] = image;
  }
  const orderedFiles = Object.fromEntries(
    Object.entries(files).sort(([left], [right]) => left.localeCompare(right)),
  );
  return zipSync(orderedFiles, {
    level: 6,
    mtime: new Date("1980-01-01T00:00:00.000Z"),
  });
};

export const buildNutritionFailureReplayBundle = (
  diagnostic: NutritionLabErrorDiagnostic,
): Uint8Array => {
  const sanitizedDiagnostic: NutritionLabErrorDiagnostic = {
    ...diagnostic,
    errorName: sanitizeDiagnosticText(diagnostic.errorName),
    message: sanitizeDiagnosticText(diagnostic.message),
    stage: sanitizeDiagnosticText(diagnostic.stage),
    sessionId: sanitizeDiagnosticText(diagnostic.sessionId),
    runId: sanitizeDiagnosticText(diagnostic.runId),
  };
  const files: Record<string, Uint8Array> = {
    "diagnostics.json": encodeJson(sanitizedDiagnostic),
    "ground_truth.json": encodeJson({}),
  };
  return zipSync(files, {
    level: 6,
    mtime: new Date("1980-01-01T00:00:00.000Z"),
  });
};

const requirePng = async (
  readArtifact: NutritionArtifactReader,
  uri: string,
  label: string,
): Promise<Uint8Array> => {
  const data = await readArtifact(uri);
  if (!data) throw new Error(`Replay export artifact is unavailable: ${label}`);
  return stripPngMetadata(data, label);
};

const readPngChunkLength = (data: Uint8Array, offset: number): number =>
  data[offset]! * 0x1000000 +
  (data[offset + 1]! << 16) +
  (data[offset + 2]! << 8) +
  data[offset + 3]!;

const isAllowedPngChunk = (data: Uint8Array, offset: number, type: string) =>
  (data[offset + 4]! & 0x20) === 0 &&
  ["IHDR", "PLTE", "IDAT"].includes(type);

const extractPngChunks = (data: Uint8Array, label: string): Uint8Array[] => {
  if (!PNG_SIGNATURE.every((byte, index) => data[index] === byte)) {
    throw new Error(`Replay export only accepts PNG artifacts: ${label}`);
  }
  const chunks: Uint8Array[] = [data.slice(0, PNG_SIGNATURE.length)];
  let offset = PNG_SIGNATURE.length;
  while (offset + 12 <= data.length) {
    const end = offset + readPngChunkLength(data, offset) + 12;
    if (end > data.length) break;
    const type = String.fromCharCode(...data.slice(offset + 4, offset + 8));
    if (type === "IEND") {
      chunks.push(data.slice(offset, end));
      return chunks;
    }
    if (isAllowedPngChunk(data, offset, type)) {
      chunks.push(data.slice(offset, end));
    }
    offset = end;
  }
  throw new Error(`Replay export received a malformed PNG artifact: ${label}`);
};

const concatChunks = (chunks: Uint8Array[]): Uint8Array => {
  const size = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const output = new Uint8Array(size);
  let cursor = 0;
  for (const chunk of chunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  return output;
};

const stripPngMetadata = (data: Uint8Array, label: string): Uint8Array =>
  concatChunks(extractPngChunks(data, label));

const encodeJson = (value: unknown): Uint8Array =>
  new TextEncoder().encode(JSON.stringify(value, null, 2));

export const safeFileName = (value: string): string =>
  value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "variant";

const sanitizeReplayValue = (value: unknown): unknown => {
  if (typeof value === "string") return sanitizeDiagnosticText(value);
  if (Array.isArray(value)) return value.map(sanitizeReplayValue);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, entry]) => [
        key,
        sanitizeReplayValue(entry),
      ]),
    );
  }
  return value;
};

export const resolveDisplayExportLocation = (location: string): string => {
  const sanitized = sanitizeDiagnosticText(location).split(/[?#]/)[0] ?? "";
  const segment = sanitized.split(/[\\/]/).filter(Boolean).pop();
  if (!segment || segment.includes(":")) return "nutrition-label-export.zip";
  return segment;
};
