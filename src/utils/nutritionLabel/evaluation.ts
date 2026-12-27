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
  const perNutrient = nutrientIds.map((nutrientId): NutrientEvaluation => {
    const expected = groundTruth.filter((entry) => entry.nutrientId === nutrientId);
    let truePositives = 0;
    let falsePositives = 0;
    let falseNegatives = 0;
    let missing = 0;
    let abstentions = 0;
    let glareOccluded = 0;
    for (const target of expected) {
      const prediction = fields.find(
        (field) =>
          field.nutrientId === nutrientId && fieldBasis(field) === target.basisId,
      );
      if (target.glareOccluded || prediction?.flags.includes("glare_occluded")) {
        glareOccluded += 1;
        continue;
      }
      if (target.value === null) {
        if (prediction?.observedAmount !== null && prediction !== undefined) {
          falsePositives += 1;
        } else {
          missing += 1;
          abstentions += 1;
        }
        continue;
      }
      if (!prediction || prediction.observedAmount === null) {
        missing += 1;
        abstentions += 1;
        falseNegatives += 1;
        continue;
      }
      if (
        prediction.observedAmount === target.value &&
        prediction.unit === target.unit
      ) {
        truePositives += 1;
      } else {
        falsePositives += 1;
        falseNegatives += 1;
      }
    }
    const scorable =
      expected.filter((entry) => entry.value !== null).length - glareOccluded;
    return {
      nutrientId,
      truePositives,
      falsePositives,
      falseNegatives,
      missing,
      abstentions,
      glareOccluded,
      coverage:
        scorable === 0
          ? 0
          : (truePositives + falsePositives) / scorable,
      exactMatchRate: scorable === 0 ? 0 : truePositives / scorable,
    };
  });
  const expectedValues = groundTruth.filter(({ value }) => value !== null);
  const latency = params.latencySamplesMs ?? [];
  return {
    perNutrient,
    characterErrorRate: params.expectedText
      ? errorRate(params.rawText ?? "", params.expectedText, false)
      : null,
    wordErrorRate: params.expectedText
      ? errorRate(params.rawText ?? "", params.expectedText, true)
      : null,
    manualEditRate:
      expectedValues.length === 0 ||
      params.manuallyEditedFieldCount === undefined
        ? null
        : params.manuallyEditedFieldCount / expectedValues.length,
    p50LatencyMs: percentile(latency, 0.5),
    p95LatencyMs: percentile(latency, 0.95),
    stageLatency: Object.fromEntries(
      Object.entries(params.stageLatencySamplesMs ?? {}).map(([stage, samples]) => [
        stage,
        {
          p50Ms: percentile(samples ?? [], 0.5),
          p95Ms: percentile(samples ?? [], 0.95),
        },
      ]),
    ),
  };
};

export const validateEvaluationFixture = (
  fixture: EvaluationFixture,
): void => {
  if (
    !fixture.id.trim() ||
    !fixture.cropUri.trim() ||
    !fixture.ocrEngineVersion.trim() ||
    !fixture.rulesetVersion.trim() ||
    fixture.rawOcr.engineVersion !== fixture.ocrEngineVersion ||
    fixture.rawOcr.text !== fixture.rawText
  ) {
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
