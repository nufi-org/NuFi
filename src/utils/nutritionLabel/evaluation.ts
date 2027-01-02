import type { NutritionField, OcrRead } from "./types";

export interface GroundTruthNutrient {
  nutrientId: string;
  basisId: string;
  value: number | null;
  unit: string | null;
  glareOccluded?: boolean;
}

export interface EvaluationFixture {
  id: string;
  failureModes: string[];
  cropUri: string;
  rawOcr: OcrRead;
  ocrEngineVersion: string;
  rulesetVersion: string;
  rawText: string;
  expectedText?: string;
  groundTruth: GroundTruthNutrient[];
}

export type NutritionRegressionFixture = EvaluationFixture;

export type BenchmarkStage =
  | "baseline_ocr"
  | "segmented_preprocessed_ocr"
  | "rule_normalized";

export interface NutrientEvaluation {
  nutrientId: string;
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  missing: number;
  abstentions: number;
  glareOccluded: number;
  coverage: number;
  exactMatchRate: number;
}

export interface BenchmarkReport {
  perNutrient: NutrientEvaluation[];
  characterErrorRate: number | null;
  wordErrorRate: number | null;
  manualEditRate: number | null;
  p50LatencyMs: number | null;
  p95LatencyMs: number | null;
  stageLatency: Partial<
    Record<BenchmarkStage, { p50Ms: number | null; p95Ms: number | null }>
  >;
}

const KNOWN_FAILURE_MODES = new Set([
  "bold_blur",
  "cylinder_curve",
  "specular_glare",
  "column_swap",
  "rtl_ltr_mix",
  "edge_clip",
  "alias_collision",
  "sub_line_leakage",
]);

const fieldBasis = (field: NutritionField): string =>
  field.provenance[0]?.basisId ?? "unknown";

const levenshtein = (left: string[], right: string[]): number => {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        current[column - 1] + 1,
        previous[column] + 1,
        previous[column - 1] + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length];
};

const errorRate = (actual: string, expected: string, words: boolean): number | null => {
  if (!expected) return null;
  const actualUnits = words ? actual.trim().split(/\s+/).filter(Boolean) : [...actual];
  const expectedUnits = words
    ? expected.trim().split(/\s+/).filter(Boolean)
    : [...expected];
  if (expectedUnits.length === 0) return null;
  return levenshtein(actualUnits, expectedUnits) / expectedUnits.length;
};

const percentile = (values: number[], percentileValue: number): number | null => {
  if (values.length === 0) return null;
  const ordered = [...values].sort((left, right) => left - right);
  return ordered[Math.min(Math.ceil(percentileValue * ordered.length) - 1, ordered.length - 1)];
};

interface NutrientCounts {
  truePositives: number;
  falsePositives: number;
  falseNegatives: number;
  missing: number;
  abstentions: number;
  glareOccluded: number;
}

type Prediction = NutritionField | undefined;

const hasGlareOcclusion = (
  target: GroundTruthNutrient,
  prediction: Prediction,
): boolean => {
  if (target.glareOccluded) return true;
  return prediction?.flags?.includes("glare_occluded") === true;
};

const applyNullTargetOutcome = (
  counts: NutrientCounts,
  prediction: Prediction,
): void => {
  if (prediction !== undefined && prediction.observedAmount !== null) {
    counts.falsePositives += 1;
    return;
  }
  counts.missing += 1;
  counts.abstentions += 1;
};

const outcomeMatchesTarget = (
  target: GroundTruthNutrient,
  prediction: Prediction,
): boolean => {
  if (!prediction || prediction.observedAmount === null) return false;
  if (prediction.observedAmount !== target.value) return false;
  return prediction.unit === target.unit;
};

const applyPresentTargetOutcome = (
  counts: NutrientCounts,
  target: GroundTruthNutrient,
  prediction: Prediction,
): void => {
  if (!prediction || prediction.observedAmount === null) {
    counts.missing += 1;
    counts.abstentions += 1;
    counts.falseNegatives += 1;
    return;
  }
  if (outcomeMatchesTarget(target, prediction)) {
    counts.truePositives += 1;
    return;
  }
  counts.falsePositives += 1;
  counts.falseNegatives += 1;
};

const applyTargetOutcome = (
  counts: NutrientCounts,
  target: GroundTruthNutrient,
  prediction: Prediction,
): void => {
  if (hasGlareOcclusion(target, prediction)) {
    counts.glareOccluded += 1;
    return;
  }
  if (target.value === null) {
    applyNullTargetOutcome(counts, prediction);
    return;
  }
  applyPresentTargetOutcome(counts, target, prediction);
};

const evaluateNutrient = (
  nutrientId: string,
  fields: NutritionField[],
  groundTruth: GroundTruthNutrient[],
): NutrientEvaluation => {
  const expected = groundTruth.filter((entry) => entry.nutrientId === nutrientId);
  const counts: NutrientCounts = {
    truePositives: 0,
    falsePositives: 0,
    falseNegatives: 0,
    missing: 0,
    abstentions: 0,
    glareOccluded: 0,
  };
  for (const target of expected) {
    const prediction = fields.find(
      (field) =>
        field.nutrientId === nutrientId && fieldBasis(field) === target.basisId,
    );
    applyTargetOutcome(counts, target, prediction);
  }
  const scorable =
    expected.filter((entry) => entry.value !== null).length - counts.glareOccluded;
  return {
    nutrientId,
    ...counts,
    coverage:
      scorable === 0
        ? 0
        : (counts.truePositives + counts.falsePositives) / scorable,
    exactMatchRate: scorable === 0 ? 0 : counts.truePositives / scorable,
  };
};

const buildStageLatency = (
  samplesByStage: Partial<Record<BenchmarkStage, number[]>> | undefined,
): BenchmarkReport["stageLatency"] =>
  Object.fromEntries(
    Object.entries(samplesByStage ?? {}).map(([stage, samples]) => [
      stage,
      {
        p50Ms: percentile(samples ?? [], 0.5),
        p95Ms: percentile(samples ?? [], 0.95),
      },
    ]),
  );

const resolveManualEditRate = (
  expectedCount: number,
  manuallyEditedFieldCount: number | undefined,
): number | null => {
  if (expectedCount === 0) return null;
  if (manuallyEditedFieldCount === undefined) return null;
  return manuallyEditedFieldCount / expectedCount;
};

export const evaluateNutritionFields = (params: {
  fields: NutritionField[];
  groundTruth: GroundTruthNutrient[];
  rawText?: string;
  expectedText?: string;
  manuallyEditedFieldCount?: number;
  latencySamplesMs?: number[];
  stageLatencySamplesMs?: Partial<Record<BenchmarkStage, number[]>>;
}): BenchmarkReport => {
  const { fields, groundTruth } = params;
  const nutrientIds = [...new Set(groundTruth.map(({ nutrientId }) => nutrientId))];
  const perNutrient = nutrientIds.map((nutrientId) =>
    evaluateNutrient(nutrientId, fields, groundTruth),
  );
  const expectedValues = groundTruth.filter(({ value }) => value !== null);
  const latency = params.latencySamplesMs ?? [];
  const rawText = params.rawText ?? "";
  return {
    perNutrient,
    characterErrorRate: params.expectedText
      ? errorRate(rawText, params.expectedText, false)
      : null,
    wordErrorRate: params.expectedText
      ? errorRate(rawText, params.expectedText, true)
      : null,
    manualEditRate: resolveManualEditRate(
      expectedValues.length,
      params.manuallyEditedFieldCount,
    ),
    p50LatencyMs: percentile(latency, 0.5),
    p95LatencyMs: percentile(latency, 0.95),
    stageLatency: buildStageLatency(params.stageLatencySamplesMs),
  };
};

const isNonEmptyText = (value: string): boolean => value.trim().length > 0;

const hasCompleteProvenance = (fixture: EvaluationFixture): boolean => {
  const requiredTexts = [
    fixture.id,
    fixture.cropUri,
    fixture.ocrEngineVersion,
    fixture.rulesetVersion,
  ];
  if (!requiredTexts.every(isNonEmptyText)) return false;
  if (fixture.rawOcr.engineVersion !== fixture.ocrEngineVersion) return false;
  return fixture.rawOcr.text === fixture.rawText;
};

export const validateEvaluationFixture = (
  fixture: EvaluationFixture,
): void => {
  if (!hasCompleteProvenance(fixture)) {
    throw new Error(`Evaluation fixture "${fixture.id}" has incomplete provenance.`);
  }
  const unknownModes = fixture.failureModes.filter(
    (mode) => !KNOWN_FAILURE_MODES.has(mode),
  );
  if (unknownModes.length > 0) {
    throw new Error(
      `Evaluation fixture "${fixture.id}" has unknown failure modes: ${unknownModes.join(", ")}.`,
    );
  }
  if (fixture.groundTruth.length === 0) {
    throw new Error(`Evaluation fixture "${fixture.id}" has no verified ground truth.`);
  }
};
