import { zipSync } from "fflate";
import type { NutritionLabSessionRecord } from "./labSessions";

export type NutritionArtifactReader = (
  uri: string,
) => Promise<Uint8Array | null>;

const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];

export const buildNutritionReplayBundle = async (
  record: NutritionLabSessionRecord,
  readArtifact: NutritionArtifactReader,
): Promise<Uint8Array> => {
  if (!record.cropRef) {
    throw new Error("A retained EXIF-stripped crop is required for replay export.");
  }
  const crop = await requirePng(readArtifact, record.cropRef, "crop.png");
  const files: Record<string, Uint8Array> = {
    "crop.png": crop,
    "glare-mask.json": encodeJson(record.result.diagnostics.glareMask),
    "raw-ocr.json": encodeJson(record.result.diagnostics.rawOcr),
    "scan.json": encodeJson({
      session_id: record.sessionId,
      frame_id: record.frameId,
      ocr_engine_version: record.result.engineVersion,
      ruleset_version: record.result.rulesetVersion,
      original_dimensions: record.originalDimensions,
      roi: record.region,
      winning_variant: record.result.selectedVariant,
      stage_latencies_ms: record.result.stageLatenciesMs,
      stable: record.stable,
      stabilization_reads: record.stabilizationReads,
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

const requirePng = async (
  readArtifact: NutritionArtifactReader,
  uri: string,
  label: string,
): Promise<Uint8Array> => {
  const data = await readArtifact(uri);
  if (!data) throw new Error(`Replay export artifact is unavailable: ${label}`);
  if (!PNG_SIGNATURE.every((byte, index) => data[index] === byte)) {
    throw new Error(`Replay export only accepts EXIF-free PNG artifacts: ${label}`);
  }
  return data;
};

const encodeJson = (value: unknown): Uint8Array =>
  new TextEncoder().encode(JSON.stringify(value, null, 2));

const safeFileName = (value: string): string =>
  value.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 80) || "variant";
