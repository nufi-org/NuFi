import { confirmNutritionField } from "./parser";
import { getFieldBasisId } from "./parser";
import type { NutritionScanResult } from "./engine";
import type {
  ImageRect,
  NutritionBasisId,
  NutritionField,
  NutritionLabelFlag,
} from "./types";

export interface NutritionLabSessionRecord {
  sessionId: string;
  frameId: string;
  createdAt: number;
  originalDimensions: { width: number; height: number };
  region: ImageRect;
  stable: boolean;
  stabilizationReads: number;
  result: NutritionScanResult;
  cropRef: string | null;
}

export interface NutritionFieldConflict {
  nutrientId: string;
  basisId: NutritionBasisId;
  options: {
    frameId: string;
    amount: number | null;
    unit: string | null;
    flags: NutritionLabelFlag[];
  }[];
}

export interface NutritionFrameReconciliation {
  fields: NutritionField[];
  conflicts: NutritionFieldConflict[];
}

const OCCLUSION_FLAGS = ["glare_occluded", "partial_crop"] as const;

export const reconcileNutritionFrames = (
  records: NutritionLabSessionRecord[],
): NutritionFrameReconciliation => {
  const fieldsByKey = new Map<
    string,
    { frameId: string; field: NutritionField }[]
  >();
  for (const record of records.filter(({ stable }) => stable)) {
    for (const field of record.result.fields) {
      const basisId = getFieldBasisId(field);
      const key = `${field.nutrientId}:${basisId}`;
      const entries = fieldsByKey.get(key) ?? [];
      entries.push({ frameId: record.frameId, field });
      fieldsByKey.set(key, entries);
    }
  }

  const conflicts: NutritionFieldConflict[] = [];
  const reconciled = [...fieldsByKey.entries()].map(([key, entries]) => {
    if (entries.length === 1) return entries[0]!.field;
    const [nutrientId, basisId] = key.split(/:(.*)/s);
    const first = entries[0]!.field;
    const expectedOcclusion = getOcclusionFlags(first);
    const agrees = entries.every(
      ({ field }) =>
        field.unit === first.unit &&
        field.observedAmount === first.observedAmount &&
        field.observedPercentDailyValue === first.observedPercentDailyValue &&
        equalValues(getOcclusionFlags(field), expectedOcclusion),
    );
    if (agrees) {
      return {
        ...entries.at(-1)!.field,
        provenance: entries.flatMap(({ field }) => field.provenance),
      };
    }
    const conflict: NutritionFieldConflict = {
      nutrientId: nutrientId ?? first.nutrientId,
      basisId: (basisId ?? getFieldBasisId(first)) as NutritionBasisId,
      options: entries.map(({ frameId, field }) => ({
        frameId,
        amount: field.observedAmount,
        unit: field.unit,
        flags: [...field.flags],
      })),
    };
    conflicts.push(conflict);
    return {
      ...entries.at(-1)!.field,
      amount: null,
      observedAmount: null,
      percentDailyValue: null,
      observedPercentDailyValue: null,
      status: "missing" as const,
      flags: [...new Set([...entries.flatMap(({ field }) => field.flags), "ambiguous" as const])],
      provenance: entries.flatMap(({ field }) => field.provenance),
    };
  });
  return { fields: reconciled, conflicts };
};

export const selectNutritionConflictOption = (
  conflict: NutritionFieldConflict,
  frameId: string,
  fields: NutritionField[],
): NutritionField[] => {
  const option = conflict.options.find((entry) => entry.frameId === frameId);
  if (!option) throw new Error("The selected frame is not part of this conflict.");
  return fields.map((field) => {
    if (
      field.nutrientId !== conflict.nutrientId ||
      getFieldBasisId(field) !== conflict.basisId
    ) {
      return field;
    }
    return {
      ...field,
      observedAmount: option.amount,
      unit: option.unit,
      flags: option.flags.filter((flag) => flag !== "ambiguous"),
      status: option.amount === null ? "missing" : "unconfirmed",
      amount: null,
    };
  });
};

export const applyNutritionFieldReview = (
  field: NutritionField,
  amount: number | null,
  basisId: NutritionBasisId,
): NutritionField => {
  if (amount !== null && !Number.isFinite(amount)) {
    throw new Error("Reviewed nutrient amount must be finite or empty.");
  }
  const updated = confirmNutritionField(field, { amount });
  return {
    ...updated,
    amount: updated.status === "confirmed" ? amount : null,
    observedAmount: amount,
    provenance: updated.provenance.map((source, index) =>
      index === 0 ? { ...source, basisId } : source,
    ),
  };
};

const getOcclusionFlags = (field: NutritionField): string[] =>
  OCCLUSION_FLAGS.filter((flag) => field.flags.includes(flag));

const equalValues = (left: string[], right: string[]): boolean =>
  left.length === right.length && left.every((value, index) => value === right[index]);
