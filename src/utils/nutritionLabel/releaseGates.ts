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

const isAbstainedField = (field: NutritionField): boolean =>
  field.flags.some((flag) => ABSTENTION_FLAGS.has(flag));

const hasZeroCoercedValue = (field: NutritionField): boolean =>
  field.amount === 0 || field.percentDailyValue === 0;

export const assertNoZeroCoercion = (fields: NutritionField[]): void => {
  for (const field of fields) {
    if (!isAbstainedField(field)) continue;
    if (!hasZeroCoercedValue(field)) continue;
    throw new NutritionZeroCoercionError(field.nutrientId);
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

interface GroundTruthField {
  nutrientId: string;
  basisId: string;
  value: number | null;
  unit: string | null;
  glareOccluded?: boolean;
}

type FieldOutcomeCode = NutritionFieldOutcome["outcome"];

const fieldMatchesTarget = ({
  candidate,
  target,
}: {
  candidate: NutritionField;
  target: GroundTruthField;
}): boolean =>
  candidate.nutrientId === target.nutrientId &&
  (candidate.provenance[0]?.basisId ?? "unknown") === target.basisId;

const findMatchingField = ({
  fields,
  target,
}: {
  fields: NutritionField[];
  target: GroundTruthField;
}): NutritionField | undefined =>
  fields.find((candidate) => fieldMatchesTarget({ candidate, target }));

const isGlareOutcome = ({
  target,
  field,
}: {
  target: GroundTruthField;
  field: NutritionField | undefined;
}): boolean => Boolean(target.glareOccluded || field?.flags?.includes("glare_occluded"));

const resolveNullTargetOutcome = (
  field: NutritionField | undefined,
): FieldOutcomeCode => {
  if (!field) return "abstain";
  return field.observedAmount === null ? "abstain" : "fp";
};

const resolvePresentTargetOutcome = ({
  target,
  field,
}: {
  target: GroundTruthField;
  field: NutritionField | undefined;
}): FieldOutcomeCode => {
  if (!field) return "fn";
  if (field.observedAmount === null) return "fn";
  if (field.observedAmount === target.value && field.unit === target.unit) {
    return "tp";
  }
  return "fp_fn";
};

const resolveFieldOutcome = ({
  target,
  field,
}: {
  target: GroundTruthField;
  field: NutritionField | undefined;
}): FieldOutcomeCode => {
  if (isGlareOutcome({ target, field })) return "glare";
  if (target.value === null) return resolveNullTargetOutcome(field);
  return resolvePresentTargetOutcome({ target, field });
};

export const getNutritionFieldOutcomes = (
  fields: NutritionField[],
  groundTruth: GroundTruthField[],
): NutritionFieldOutcome[] =>
  groundTruth.map((target) => {
    const field = findMatchingField({ fields, target });
    return {
      nutrientId: target.nutrientId,
      basisId: target.basisId,
      outcome: resolveFieldOutcome({ target, field }),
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

type NutritionRunDiffFlip = NutritionRunDiff["flippedFields"][number];
type NutritionRunDiffAttribution = NutritionRunDiff["attributionShifts"][number];
type NutritionRunDiffVariant = NutritionRunDiff["winningVariantChanges"][number];

const compareIdentifier = (left: string, right: string): number =>
  left.localeCompare(right);

const collectSortedIds = (
  before: Map<string, NutritionRunImage>,
  after: Map<string, NutritionRunImage>,
): string[] =>
  [...new Set([...before.keys(), ...after.keys()])].sort(compareIdentifier);

const buildFieldOutcomeMap = (
  image: NutritionRunImage | undefined,
): Map<string, NutritionFieldOutcome> =>
  new Map(
    image?.fieldOutcomes?.map((field) => [
      `${field.nutrientId}:${field.basisId}`,
      field,
    ]),
  );

const collectFieldFlips = ({
  id,
  leftFields,
  rightFields,
}: {
  id: string;
  leftFields: Map<string, NutritionFieldOutcome>;
  rightFields: Map<string, NutritionFieldOutcome>;
}): NutritionRunDiffFlip[] => {
  const keys = [
    ...new Set([...leftFields.keys(), ...rightFields.keys()]),
  ].sort(compareIdentifier);
  const flips: NutritionRunDiffFlip[] = [];
  for (const key of keys) {
    const from = leftFields.get(key)?.outcome;
    const to = rightFields.get(key)?.outcome;
    if (!from || !to) continue;
    if (from === to) continue;
    const [nutrientId, basisId] = key.split(/:(.*)/s);
    flips.push({ id, nutrientId: nutrientId!, basisId: basisId!, from, to });
  }
  return flips;
};

const buildAttributionShift = (
  id: string,
  left: NutritionRunImage | undefined,
  right: NutritionRunImage | undefined,
): NutritionRunDiffAttribution | null => {
  const fromAttribution = left?.errorAttribution ?? "none";
  const toAttribution = right?.errorAttribution ?? "none";
  if (fromAttribution === toAttribution) return null;
  return {
    id,
    from: fromAttribution,
    to: toAttribution,
    fromOcrEngineVersion: left?.ocrEngineVersion ?? null,
    toOcrEngineVersion: right?.ocrEngineVersion ?? null,
    fromRulesetVersion: left?.rulesetVersion ?? null,
    toRulesetVersion: right?.rulesetVersion ?? null,
  };
};

const buildVariantChange = (
  id: string,
  left: NutritionRunImage | undefined,
  right: NutritionRunImage | undefined,
): NutritionRunDiffVariant | null => {
  const fromVariant = left?.winningVariant ?? null;
  const toVariant = right?.winningVariant ?? null;
  if (fromVariant === toVariant) return null;
  return { id, from: fromVariant, to: toVariant };
};

export const diffNutritionRuns = (
  runA: NutritionRunImage[],
  runB: NutritionRunImage[],
): NutritionRunDiff => {
  const before = new Map(runA.map((image) => [image.id, image]));
  const after = new Map(runB.map((image) => [image.id, image]));
  const flippedFields: NutritionRunDiff["flippedFields"] = [];
  const attributionShifts: NutritionRunDiff["attributionShifts"] = [];
  const winningVariantChanges: NutritionRunDiff["winningVariantChanges"] = [];

  for (const id of collectSortedIds(before, after)) {
    const left = before.get(id);
    const right = after.get(id);
    flippedFields.push(
      ...collectFieldFlips({
        id,
        leftFields: buildFieldOutcomeMap(left),
        rightFields: buildFieldOutcomeMap(right),
      }),
    );
    const attributionShift = buildAttributionShift(id, left, right);
    if (attributionShift) attributionShifts.push(attributionShift);
    const variantChange = buildVariantChange(id, left, right);
    if (variantChange) winningVariantChanges.push(variantChange);
  }
  return { flippedFields, attributionShifts, winningVariantChanges };
};
