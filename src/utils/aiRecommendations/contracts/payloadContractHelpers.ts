import type {
  AdvisorTimeBasis,
  CompactSignalCounts,
  DataGapSummary,
  EvaluationScope,
  GroundingStatus,
  IngredientCompleteness,
  NutritionalCaveatNote,
  PreparationOriginContract,
  RecordGroundingStatusContract,
  UsdaSourceDataType,
  VerdictMode,
} from "../types";
import { isPlainObject, recordDeprecatedFieldRead } from "./cacheAndTelemetry";

export type ParseContractResult<T> =
  | {
      ok: true;
      data: T;
      migratedFromLegacy: boolean;
      warnings: string[];
      deprecatedFieldsRead: string[];
    }
  | {
      ok: false;
      error: string;
      warnings: string[];
      deprecatedFieldsRead: string[];
    };

const VALID_DATA_TYPES = new Set<UsdaSourceDataType>([
  "foundation",
  "sr_legacy",
  "fndds",
  "branded",
  "local_catalog",
  "custom_user",
  "unknown",
]);
const VALID_PREPARATION_ORIGINS = new Set<PreparationOriginContract>([
  "homemade",
  "whole_or_minimal",
  "commercial_standard",
  "commercial_ultra_processed",
  "unknown_origin",
]);
const VALID_RECORD_GROUNDING = new Set<RecordGroundingStatusContract>([
  "verified_item",
  "low_confidence",
  "ambiguous",
  "unverified_item",
  "needs_ingredient_check",
]);
const VALID_COARSE_GROUNDING = new Set<GroundingStatus>([
  "verified",
  "low_confidence",
  "ambiguous",
  "unverified",
]);
const VALID_INGREDIENT_COMPLETENESS = new Set<IngredientCompleteness>([
  "complete",
  "partial",
  "missing",
]);
const VALID_EVALUATION_SCOPES = new Set<EvaluationScope>([
  "day_plan",
  "partial_day",
  "full_day",
]);
const VALID_TIME_BASES = new Set<AdvisorTimeBasis>([
  "explicit_timezone",
  "local_clock",
  "past_day",
  "time_unverified",
]);
const VALID_VERDICT_MODES = new Set<VerdictMode>([
  "opening_plan",
  "provisional",
  "full_day",
]);
const orDefault = <T,>(value: T | null | undefined, fallback: T): T =>
  value ?? fallback;

const resolvePreferredValue = <T,>({
  values,
  fallback,
}: {
  values: readonly (T | null | undefined)[];
  fallback: T;
}): T => {
  for (const value of values) {
    if (value !== null && value !== undefined) return value;
  }
  return fallback;
};

const isValidNovaGroup = (value: unknown): value is 1 | 2 | 3 | 4 => {
  if (value === 1) return true;
  if (value === 2) return true;
  if (value === 3) return true;
  return value === 4;
};

const toStringArray = ({
  raw,
  fallback = [],
}: {
  raw: unknown;
  fallback?: string[];
}): string[] =>
  Array.isArray(raw)
    ? raw.filter((item): item is string => typeof item === "string")
    : fallback;

const toNonEmptyString = ({ raw }: { raw: unknown }): string | null => {
  if (typeof raw !== "string") return null;
  if (!raw.trim()) return null;
  return raw;
};

const toFiniteNumberOrNull = ({ raw }: { raw: unknown }): number | null => {
  if (typeof raw !== "number") return null;
  if (!Number.isFinite(raw)) return null;
  return raw;
};

const pickEnumValue = <T extends string>({
  raw,
  allowed,
  fallback,
}: {
  raw: unknown;
  allowed: ReadonlySet<T>;
  fallback: T;
}): T => {
  if (typeof raw !== "string") return fallback;
  if (!allowed.has(raw as T)) return fallback;
  return raw as T;
};

const parseJsonObject = ({
  rawInput,
  label,
}: {
  rawInput: unknown;
  label: string;
}): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } => {
  let raw = rawInput;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw) as unknown;
    } catch {
      return { ok: false, error: `Invalid JSON for ${label} payload.` };
    }
  }
  if (!isPlainObject(raw)) {
    return { ok: false, error: `${label} payload must be an object.` };
  }
  return { ok: true, data: raw };
};

const normalizeDataType = ({ raw }: { raw: unknown }): UsdaSourceDataType => {
  if (typeof raw !== "string") return "unknown";
  const clean = raw.trim().toLowerCase();
  if (VALID_DATA_TYPES.has(clean as UsdaSourceDataType)) {
    return clean as UsdaSourceDataType;
  }
  if (clean === "sr legacy") return "sr_legacy";
  if (clean === "survey") return "fndds";
  if (clean === "survey (fndds)") return "fndds";
  return "unknown";
};

const isValidRecordGrounding = (
  value: unknown,
): value is RecordGroundingStatusContract => {
  if (typeof value !== "string") return false;
  return VALID_RECORD_GROUNDING.has(value as RecordGroundingStatusContract);
};

const isVerifiedCoarseFallback = (fallbackCoarse: unknown): boolean => {
  if (fallbackCoarse === "verified") return true;
  return fallbackCoarse === "verified_item";
};

const isAmbiguousCoarseFallback = (fallbackCoarse: unknown): boolean => {
  if (fallbackCoarse === "ambiguous") return true;
  return fallbackCoarse === "context_dependent";
};

const normalizeRecordGrounding = ({
  raw,
  fallbackCoarse,
  ingredientsInspected,
}: {
  raw: unknown;
  fallbackCoarse: unknown;
  ingredientsInspected: boolean;
}): RecordGroundingStatusContract => {
  if (isValidRecordGrounding(raw)) return raw;
  if (!ingredientsInspected && fallbackCoarse === "context_dependent") {
    return "needs_ingredient_check";
  }
  if (isVerifiedCoarseFallback(fallbackCoarse)) {
    return ingredientsInspected ? "verified_item" : "ambiguous";
  }
  if (fallbackCoarse === "low_confidence") return "low_confidence";
  if (isAmbiguousCoarseFallback(fallbackCoarse)) return "ambiguous";
  return "unverified_item";
};

const normalizeNutritionalCaveats = ({
  raw,
}: {
  raw: unknown;
}): NutritionalCaveatNote[] => {
  if (!Array.isArray(raw)) return [];
  const notes: NutritionalCaveatNote[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    if (typeof item.kind !== "string" || typeof item.noteKey !== "string") {
      continue;
    }
    notes.push({
      kind: item.kind as NutritionalCaveatNote["kind"],
      noteKey: item.noteKey,
      ...(item.severity === "info" || item.severity === "caution"
        ? { severity: item.severity }
        : {}),
    });
  }
  return notes;
};

export interface NormalizedGroundingFields {
  dataType: UsdaSourceDataType;
  ingredientsInspected: boolean;
  ingredientCompleteness: IngredientCompleteness;
  preparationOrigin: PreparationOriginContract;
  recordGroundingStatus: RecordGroundingStatusContract;
  novaGroup: 1 | 2 | 3 | 4 | null;
  suppressVerifiedBadge: boolean;
}

const isUngroundedNovaStatus = (
  status: RecordGroundingStatusContract,
): boolean => {
  if (status === "needs_ingredient_check") return true;
  return status === "unverified_item";
};

const clearUngroundedNovaGroup = ({
  status,
  novaGroup,
  warnings,
  warning,
}: {
  status: RecordGroundingStatusContract;
  novaGroup: 1 | 2 | 3 | 4 | null;
  warnings: string[];
  warning: string;
}): { novaGroup: 1 | 2 | 3 | 4 | null; suppressVerifiedBadge: boolean } => {
  if (!isUngroundedNovaStatus(status)) {
    return { novaGroup, suppressVerifiedBadge: false };
  }
  if (novaGroup !== 4) return { novaGroup, suppressVerifiedBadge: false };
  warnings.push(warning);
  return { novaGroup: null, suppressVerifiedBadge: true };
};

const hasBrandedVerifiedSignal = ({
  status,
  novaGroup,
}: {
  status: RecordGroundingStatusContract;
  novaGroup: 1 | 2 | 3 | 4 | null;
}): boolean => {
  if (status === "verified_item") return true;
  return novaGroup === 4;
};

const shouldApplyBrandedGroundingGate = ({
  applyBrandedGate,
  dataType,
  ingredientsInspected,
  status,
  novaGroup,
}: {
  applyBrandedGate: boolean;
  dataType: UsdaSourceDataType;
  ingredientsInspected: boolean;
  status: RecordGroundingStatusContract;
  novaGroup: 1 | 2 | 3 | 4 | null;
}): boolean => {
  if (!applyBrandedGate) return false;
  if (dataType !== "branded") return false;
  if (ingredientsInspected) return false;
  return hasBrandedVerifiedSignal({ status, novaGroup });
};

const applyBrandedGroundingGate = ({
  state,
  ingredientsInspected,
  options,
  warnings,
}: {
  state: {
    dataType: UsdaSourceDataType;
    recordGroundingStatus: RecordGroundingStatusContract;
    novaGroup: 1 | 2 | 3 | 4 | null;
    suppressVerifiedBadge: boolean;
  };
  ingredientsInspected: boolean;
  options: { applyBrandedGate: boolean; ungroundedNovaWarning: string };
  warnings: string[];
}): {
  recordGroundingStatus: RecordGroundingStatusContract;
  novaGroup: 1 | 2 | 3 | 4 | null;
  suppressVerifiedBadge: boolean;
} => {
  if (
    !shouldApplyBrandedGroundingGate({
      applyBrandedGate: options.applyBrandedGate,
      dataType: state.dataType,
      ingredientsInspected,
      status: state.recordGroundingStatus,
      novaGroup: state.novaGroup,
    })
  ) {
    return state;
  }
  warnings.push(
    "Downgraded branded record missing inspected ingredients to needs_ingredient_check.",
  );
  return {
    recordGroundingStatus: "needs_ingredient_check",
    novaGroup: null,
    suppressVerifiedBadge: true,
  };
};

const applyUnknownOriginGroundingGate = ({
  preparationOrigin,
  recordGroundingStatus,
  applyBrandedGate,
  warnings,
}: {
  preparationOrigin: PreparationOriginContract;
  recordGroundingStatus: RecordGroundingStatusContract;
  applyBrandedGate: boolean;
  warnings: string[];
}): RecordGroundingStatusContract => {
  if (preparationOrigin !== "unknown_origin") return recordGroundingStatus;
  if (recordGroundingStatus !== "verified_item") return recordGroundingStatus;
  if (applyBrandedGate) {
    warnings.push(
      "Prevented unknown_origin record from being promoted to verified_item.",
    );
  }
  return "ambiguous";
};

const normalizeGroundingContractFields = ({
  raw,
  warnings,
  options,
}: {
  raw: Record<string, unknown>;
  warnings: string[];
  options: { applyBrandedGate: boolean; ungroundedNovaWarning: string };
}): NormalizedGroundingFields => {
  const dataType = normalizeDataType({ raw: raw.dataType });
  const ingredientsInspected = raw.ingredientsInspected === true;
  const ingredientCompleteness = pickEnumValue({
    raw: raw.ingredientCompleteness,
    allowed: VALID_INGREDIENT_COMPLETENESS,
    fallback: ingredientsInspected ? "complete" : "missing",
  });
  const preparationOrigin = pickEnumValue({
    raw: raw.preparationOrigin,
    allowed: VALID_PREPARATION_ORIGINS,
    fallback: "unknown_origin",
  });
  let recordGroundingStatus = normalizeRecordGrounding({
    raw: raw.recordGroundingStatus,
    fallbackCoarse: raw.groundingStatus ?? raw.lookupStatus,
    ingredientsInspected,
  });
  let novaGroup: 1 | 2 | 3 | 4 | null = isValidNovaGroup(raw.novaGroup)
    ? raw.novaGroup
    : null;
  let suppressVerifiedBadge = raw.suppressVerifiedBadge === true;

  const clearedNova = clearUngroundedNovaGroup({
    status: recordGroundingStatus,
    novaGroup,
    warnings,
    warning: options.ungroundedNovaWarning,
  });
  novaGroup = clearedNova.novaGroup;
  suppressVerifiedBadge =
    suppressVerifiedBadge || clearedNova.suppressVerifiedBadge;

  const brandedGate = applyBrandedGroundingGate({
    state: {
      dataType,
      recordGroundingStatus,
      novaGroup,
      suppressVerifiedBadge,
    },
    ingredientsInspected,
    options,
    warnings,
  });
  recordGroundingStatus = brandedGate.recordGroundingStatus;
  novaGroup = brandedGate.novaGroup;
  suppressVerifiedBadge = brandedGate.suppressVerifiedBadge;

  recordGroundingStatus = applyUnknownOriginGroundingGate({
    preparationOrigin,
    recordGroundingStatus,
    applyBrandedGate: options.applyBrandedGate,
    warnings,
  });

  return {
    dataType,
    ingredientsInspected,
    ingredientCompleteness,
    preparationOrigin,
    recordGroundingStatus,
    novaGroup,
    suppressVerifiedBadge,
  };
};

const createDeprecatedTracker = (deprecatedFieldsRead: string[]) => (field: string) => {
  deprecatedFieldsRead.push(field);
  recordDeprecatedFieldRead(field);
};

const hasVersionTriple = (raw: Record<string, unknown>): boolean => {
  if (typeof raw.schemaVersion !== "string") return false;
  if (typeof raw.taxonomyVersion !== "string") return false;
  return typeof raw.rulesetVersion === "string";
};

const resolveStringOrNull = (value: unknown): string | null => {
  if (typeof value === "string") return value;
  return null;
};

export {
  orDefault,
  resolvePreferredValue,
  isValidNovaGroup,
  toStringArray,
  toNonEmptyString,
  toFiniteNumberOrNull,
  pickEnumValue,
  parseJsonObject,
  normalizeDataType,
  normalizeRecordGrounding,
  normalizeNutritionalCaveats,
  normalizeGroundingContractFields,
  createDeprecatedTracker,
  hasVersionTriple,
  resolveStringOrNull,
  VALID_COARSE_GROUNDING,
  VALID_EVALUATION_SCOPES,
  VALID_TIME_BASES,
  VALID_VERDICT_MODES,
};
