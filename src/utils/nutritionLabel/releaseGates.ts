import { NUTRITION_RULESET_V1 } from "./rulesets/v1";
import type { NutritionField } from "./types";

const ABSTENTION_FLAGS = new Set([
  "missing",
  "glare_occluded",
  "partial_crop",
  "layout_uncertain",
  "column_order_suspect",
  "ambiguous",
]);

export interface NutritionAcceptanceBudgets {
  workerP95Ms: number;
  uiP95Ms: number;
  peakMemoryMb: number;
  timeoutMs: number;
}

export interface NutritionAcceptanceMeasurements {
  workerP95Ms: number;
  uiP95Ms: number;
  peakMemoryMb: number;
  timeoutMs: number;
}

export const DEFAULT_NUTRITION_ACCEPTANCE_BUDGETS: NutritionAcceptanceBudgets = {
  workerP95Ms: 10_000,
  uiP95Ms: 15_000,
  peakMemoryMb: 1_024,
  timeoutMs: 60_000,
};

export class NutritionZeroCoercionError extends Error {
  readonly code = "NUTRITION_ZERO_COERCION";

  constructor(nutrientId: string) {
    super(`Abstained nutrition field "${nutrientId}" was coerced to zero.`);
    this.name = "NutritionZeroCoercionError";
  }
}

export const assertNoZeroCoercion = (fields: NutritionField[]): void => {
  for (const field of fields) {
    const abstained = field.flags.some((flag) => ABSTENTION_FLAGS.has(flag));
    if (
      abstained &&
      (field.amount === 0 || field.percentDailyValue === 0)
    ) {
      throw new NutritionZeroCoercionError(field.nutrientId);
    }
  }
};

export const validateNutritionAcceptance = (
  measurements: NutritionAcceptanceMeasurements,
  budgets: NutritionAcceptanceBudgets = DEFAULT_NUTRITION_ACCEPTANCE_BUDGETS,
): string[] => {
  const failures: string[] = [];
  for (const key of Object.keys(budgets) as (keyof NutritionAcceptanceBudgets)[]) {
    const measured = measurements[key];
    const budget = budgets[key];
    if (!Number.isFinite(measured) || measured < 0) {
      failures.push(`${key} measurement is missing or invalid.`);
    } else if (!Number.isFinite(budget) || budget <= 0) {
      failures.push(`${key} budget is missing or invalid.`);
    } else if (measured > budget) {
      failures.push(`${key} exceeded budget (${measured} > ${budget}).`);
    }
  }
  return failures;
};

export type NutritionRegionalProfile = "eg_gso" | "us_fda" | "eu";

export interface RegionalConsistencyFinding {
  nutrientId: string;
  expectedUnit: string;
  observedUnit: string | null;
}

export interface RegionalConsistencyReport {
  profile: NutritionRegionalProfile;
  rulesetVersion: string;
  findings: RegionalConsistencyFinding[];
}

const REGIONAL_PROFILES: readonly NutritionRegionalProfile[] = [
  "eg_gso",
  "us_fda",
  "eu",
];

export const verifyRegionalConsistency = (
  fields: NutritionField[],
  profile: NutritionRegionalProfile,
): RegionalConsistencyReport => {
  if (!REGIONAL_PROFILES.includes(profile)) {
    throw new Error(`Unsupported nutrition verification profile: ${profile}`);
  }
  const expectedUnits = new Map(
    NUTRITION_RULESET_V1.nutrients.map(({ id, unit }) => [id, unit]),
  );
  const findings = fields.flatMap((field) => {
    const expectedUnit = expectedUnits.get(field.nutrientId);
    return expectedUnit && field.unit && field.unit !== expectedUnit
      ? [{ nutrientId: field.nutrientId, expectedUnit, observedUnit: field.unit }]
      : [];
  });
  return {
    profile,
    rulesetVersion: `${NUTRITION_RULESET_V1.version}+${profile}`,
    findings,
  };
};

export type NutritionFieldOutcome = {
  nutrientId: string;
  basisId: string;
  outcome: "tp" | "fp" | "fn" | "fp_fn" | "abstain" | "glare";
};

export const getNutritionFieldOutcomes = (
  fields: NutritionField[],
  groundTruth: {
    nutrientId: string;
    basisId: string;
    value: number | null;
    unit: string | null;
    glareOccluded?: boolean;
  }[],
): NutritionFieldOutcome[] =>
  groundTruth.map((target) => {
    const field = fields.find(
      (candidate) =>
        candidate.nutrientId === target.nutrientId &&
        (candidate.provenance[0]?.basisId ?? "unknown") === target.basisId,
    );
    let outcome: NutritionFieldOutcome["outcome"];
    if (target.glareOccluded || field?.flags.includes("glare_occluded")) {
      outcome = "glare";
    } else if (target.value === null) {
      outcome = field?.observedAmount === null || !field ? "abstain" : "fp";
    } else if (field?.observedAmount === null || !field) {
      outcome = "fn";
    } else if (
      field.observedAmount === target.value &&
      field.unit === target.unit
    ) {
      outcome = "tp";
    } else {
      outcome = "fp_fn";
    }
    return {
      nutrientId: target.nutrientId,
      basisId: target.basisId,
      outcome,
    };
  });

export interface NutritionRunImage {
  id: string;
  winningVariant: string | null;
  ocrEngineVersion?: string;
  rulesetVersion?: string;
  errorAttribution?: string;
  fieldOutcomes?: NutritionFieldOutcome[];
}

export interface NutritionRunDiff {
  flippedFields: {
    id: string;
    nutrientId: string;
    basisId: string;
    from: NutritionFieldOutcome["outcome"];
    to: NutritionFieldOutcome["outcome"];
  }[];
  attributionShifts: {
    id: string;
    from: string;
    to: string;
    fromOcrEngineVersion: string | null;
    toOcrEngineVersion: string | null;
    fromRulesetVersion: string | null;
    toRulesetVersion: string | null;
  }[];
  winningVariantChanges: {
    id: string;
    from: string | null;
    to: string | null;
  }[];
}

export const classifyNutritionErrorAttribution = (params: {
  characterErrorRate: number | null;
  wordErrorRate: number | null;
  hasExpectedText: boolean;
  hasParserSignal: boolean;
}): "none" | "raw_ocr" | "parser_layout" | "ocr_and_parser_layout" => {
  const rawOcrFailure =
    params.hasExpectedText &&
    Math.max(params.characterErrorRate ?? 0, params.wordErrorRate ?? 0) > 0;
  if (rawOcrFailure && params.hasParserSignal) return "ocr_and_parser_layout";
  if (rawOcrFailure) return "raw_ocr";
  if (params.hasParserSignal) return "parser_layout";
  return "none";
};

export const diffNutritionRuns = (
  runA: NutritionRunImage[],
  runB: NutritionRunImage[],
): NutritionRunDiff => {
  const before = new Map(runA.map((image) => [image.id, image]));
  const after = new Map(runB.map((image) => [image.id, image]));
  const ids = [...new Set([...before.keys(), ...after.keys()])].sort((left, right) => left.localeCompare(right));
  const flippedFields: NutritionRunDiff["flippedFields"] = [];
  const attributionShifts: NutritionRunDiff["attributionShifts"] = [];
  const winningVariantChanges: NutritionRunDiff["winningVariantChanges"] = [];

  for (const id of ids) {
    const left = before.get(id);
    const right = after.get(id);
    const leftFields = new Map(
      left?.fieldOutcomes?.map((field) => [
        `${field.nutrientId}:${field.basisId}`,
        field,
      ]),
    );
    const rightFields = new Map(
      right?.fieldOutcomes?.map((field) => [
        `${field.nutrientId}:${field.basisId}`,
        field,
      ]),
    );
    for (const key of [...new Set([...leftFields.keys(), ...rightFields.keys()])].sort((left, right) => left.localeCompare(right))) {
      const from = leftFields.get(key)?.outcome;
      const to = rightFields.get(key)?.outcome;
      if (from !== to && from && to) {
        const [nutrientId, basisId] = key.split(/:(.*)/s);
        flippedFields.push({ id, nutrientId: nutrientId!, basisId: basisId!, from, to });
      }
    }
    const fromAttribution = left?.errorAttribution ?? "none";
    const toAttribution = right?.errorAttribution ?? "none";
    if (fromAttribution !== toAttribution) {
      attributionShifts.push({
        id,
        from: fromAttribution,
        to: toAttribution,
        fromOcrEngineVersion: left?.ocrEngineVersion ?? null,
        toOcrEngineVersion: right?.ocrEngineVersion ?? null,
        fromRulesetVersion: left?.rulesetVersion ?? null,
        toRulesetVersion: right?.rulesetVersion ?? null,
      });
    }
    const fromVariant = left?.winningVariant ?? null;
    const toVariant = right?.winningVariant ?? null;
    if (fromVariant !== toVariant) {
      winningVariantChanges.push({ id, from: fromVariant, to: toVariant });
    }
  }
  return { flippedFields, attributionShifts, winningVariantChanges };
};
