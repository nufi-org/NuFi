import type { AddonFoodMeasurement, UnknownRecord } from "./types";
import { isRecord, pickString, toFiniteNonNegative } from "./primitives";
import { extractTranslationText } from "./translations";

interface RawMeasurementFields {
  rawUnit?: unknown;
  rawDescription?: unknown;
  rawDescriptionEn?: unknown;
  rawDescriptionAr?: unknown;
  rawType?: unknown;
  rawId?: unknown;
}

const GRAM_UNIT_ALIASES = new Set(["g", "gram", "grams", "غرام", "غ"]);

const extractRecordMeasurementFields = (
  entry: UnknownRecord,
): RawMeasurementFields => {
  let rawUnit: unknown =
    entry.unit ??
    entry.grams ??
    entry.gramWeight ??
    entry.gram_weight ??
    entry.weightGrams ??
    entry.weight_g ??
    entry.weight;
  const rawAmount =
    entry.amount ?? entry.quantity ?? entry.count ?? entry.servings;

  if (shouldNormalizeMeasurementUnit(rawUnit, rawAmount)) {
    const parsedUnit = String(rawUnit).trim().toLowerCase();
    if (GRAM_UNIT_ALIASES.has(parsedUnit)) {
      rawUnit = rawAmount;
    } else if (hasNoExplicitGramFields(entry)) {
      rawUnit = rawAmount;
    }
  }

  const rawDescription = entry.description ?? entry.label;
  const fields: RawMeasurementFields = {
    rawUnit,
    rawDescription,
    rawDescriptionEn:
      entry.description_en ?? entry.descriptionEn ?? entry.label_en,
    rawDescriptionAr:
      entry.description_ar ?? entry.descriptionAr ?? entry.label_ar,
    rawType: entry.type ?? entry.iconType ?? entry.kind,
    rawId: entry.id,
  };
  applyMeasurementServingFallback(fields, entry);
  return fields;
};

const shouldNormalizeMeasurementUnit = (
  rawUnit: unknown,
  rawAmount: unknown,
): boolean => {
  if (rawUnit === undefined) return false;
  if (typeof rawUnit === "number") return false;
  return rawAmount !== undefined;
};

const hasNoExplicitGramFields = (entry: UnknownRecord): boolean => {
  if (entry.grams !== undefined) return false;
  if (entry.gramWeight !== undefined) return false;
  return entry.gram_weight === undefined;
};

const applyMeasurementServingFallback = (
  fields: RawMeasurementFields,
  entry: UnknownRecord,
): void => {
  if (fields.rawUnit !== undefined) return;
  if (!entry.serving) return;
  const parsedServing = parseServingGrams(entry.serving);
  fields.rawUnit = parsedServing;
  fields.rawDescription = fields.rawDescription ?? entry.serving;
};

const normalizeMeasurementEntry = (
  entry: unknown,
  keyHint?: string,
): RawMeasurementFields | null => {
  if (typeof entry === "number") return { rawUnit: entry };
  if (!isRecord(entry)) return null;
  const fields = extractRecordMeasurementFields(entry);
  fields.rawType = fields.rawType ?? keyHint;
  return fields;
};

interface MeasurementCollection {
  result: AddonFoodMeasurement[];
  seen: Set<string>;
}

const createMeasurement = (
  fields: RawMeasurementFields,
  params: { index: number; keyHint?: string; seen: Set<string> },
): AddonFoodMeasurement | null => {
  const unit = toFiniteNonNegative(fields.rawUnit);
  if (!(unit > 0)) return null;

  const descriptionEn = pickString(
    fields.rawDescriptionEn,
    fields.rawDescription,
    fields.rawType,
    params.keyHint,
    `${unit} g`,
  );
  const descriptionAr = pickString(fields.rawDescriptionAr, descriptionEn);
  const description = descriptionEn ?? descriptionAr ?? `${unit} g`;
  const descriptionKey = `${unit}:${description}`;
  if (params.seen.has(descriptionKey)) return null;
  params.seen.add(descriptionKey);

  const inferredType = resolveMeasurementType(fields.rawType, description);
  return {
    id: pickString(fields.rawId) ?? `portion-${params.index}`,
    type: inferredType,
    unit,
    description,
    description_en: descriptionEn,
    description_ar: descriptionAr,
  };
};

const resolveMeasurementType = (
  rawType: unknown,
  description: string,
): string => {
  const explicit = pickString(rawType);
  if (explicit) return explicit;
  if (/\bcup|كوب/i.test(description)) return "cup";
  return "serving";
};

const addMeasurement = (
  collection: MeasurementCollection,
  entry: unknown,
  params: { index: number; keyHint?: string },
): void => {
  const fields = normalizeMeasurementEntry(entry, params.keyHint);
  if (!fields) return;
  const measurement = createMeasurement(fields, {
    index: params.index,
    keyHint: params.keyHint,
    seen: collection.seen,
  });
  if (measurement) collection.result.push(measurement);
};

const hasDirectMeasurementFields = (record: UnknownRecord): boolean => {
  if (record.unit !== undefined) return true;
  if (record.grams !== undefined) return true;
  if (record.gramWeight !== undefined) return true;
  return record.weight !== undefined;
};

const processRawMeasurementCandidate = (
  collection: MeasurementCollection,
  raw: unknown,
): void => {
  if (Array.isArray(raw)) {
    raw.forEach((entry, index) =>
      addMeasurement(collection, entry, { index }),
    );
    return;
  }
  if (!isRecord(raw)) return;

  if (hasDirectMeasurementFields(raw)) {
    const keyHint = typeof raw.type === "string" ? raw.type : undefined;
    addMeasurement(collection, raw, { index: 0, keyHint });
    return;
  }
  const values = Object.entries(raw);
  values.forEach(([key, entry], index) => {
    const normalized =
      isRecord(entry) && !entry.id ? { ...entry, id: key } : entry;
    addMeasurement(collection, normalized, { index, keyHint: key });
  });
};

const appendFallbackMeasurement = (
  result: AddonFoodMeasurement[],
  params: {
    servingGrams?: number;
    finalServingEn?: string;
    finalServingAr?: string;
  },
): void => {
  if (result.length > 0) return;
  if (params.servingGrams && params.servingGrams > 0) {
    const desc = params.finalServingEn ?? `${params.servingGrams} g serving`;
    result.push({
      id: "serving",
      type: "serving",
      unit: params.servingGrams,
      description: desc,
      description_en: params.finalServingEn ?? desc,
      description_ar: params.finalServingAr ?? desc,
    });
    return;
  }
  if (!params.finalServingEn) return;
  const parsed = parseServingGrams(params.finalServingEn);
  if (!parsed) return;
  if (!(parsed > 0)) return;
  result.push({
    id: "serving",
    type: "serving",
    unit: parsed,
    description: params.finalServingEn,
    description_en: params.finalServingEn,
    description_ar: params.finalServingAr,
  });
};

export interface ParseMeasurementsParams {
  record: UnknownRecord;
  translationNode: unknown;
  servingGrams: number | undefined;
  servingDescription: string | undefined;
  servingDescriptionAr: string | undefined;
}

export const parseMeasurements = async (
  params: ParseMeasurementsParams,
): Promise<AddonFoodMeasurement[]> => {
  const rawCandidates = [
    params.record.measurements,
    params.record.portions,
    params.record.portionOptions,
    params.record.servings,
    params.record.portion,
  ];
  const collection: MeasurementCollection = {
    result: [],
    seen: new Set<string>(),
  };
  for (const raw of rawCandidates) {
    processRawMeasurementCandidate(collection, raw);
  }

  const translationServing = extractTranslationText(
    params.translationNode,
    ["serving", "portion", "servingLabel", "serving_description"],
    "en",
  );
  const translationServingAr = extractTranslationText(
    params.translationNode,
    ["serving", "portion", "servingLabel", "serving_description"],
    "ar",
  );
  const finalServingEn = params.servingDescription ?? translationServing;
  const finalServingAr =
    params.servingDescriptionAr ?? translationServingAr ?? finalServingEn;
  appendFallbackMeasurement(collection.result, {
    servingGrams: params.servingGrams,
    finalServingEn,
    finalServingAr,
  });
  return collection.result;
};

const isPositiveFiniteNumber = (value: unknown): value is number => {
  if (typeof value !== "number") return false;
  if (!Number.isFinite(value)) return false;
  return value > 0;
};

const parseServingRecord = (value: UnknownRecord): number | undefined => {
  const direct =
    value.grams ??
    value.gramWeight ??
    value.gram_weight ??
    value.weightGrams ??
    value.weight_g ??
    value.weight ??
    value.unit;
  if (isPositiveFiniteNumber(direct)) return direct;
  const text = pickString(
    value.description,
    value.label,
    value.name,
    value.serving,
  );
  if (!text) return undefined;
  return parseServingGrams(text);
};

const parseServingText = (value: string): number | undefined => {
  const match = value.match(
    /(?:^|\D)(\d{1,64}(?:[.,]\d{1,64})?)\s{0,64}(g|grams?|غرام|جرام|غ|جم)\b/i,
  );
  if (!match) return undefined;
  const grams = Number(match[1].replace(",", "."));
  if (!Number.isFinite(grams)) return undefined;
  if (!(grams > 0)) return undefined;
  return grams;
};

export const parseServingGrams = (value: unknown): number | undefined => {
  if (typeof value === "number") {
    return isPositiveFiniteNumber(value) ? value : undefined;
  }
  if (isRecord(value)) return parseServingRecord(value);
  if (typeof value !== "string") return undefined;
  return parseServingText(value);
};

const DIRECT_SERVING_GRAM_KEYS = [
  "servingGrams",
  "serving_grams",
  "servingWeightGrams",
  "serving_weight_grams",
  "servingSizeGrams",
  "serving_size_g",
  "portionGrams",
  "servingWeight",
  "servingSize",
  "serving_size",
  "serving",
];

const NESTED_SERVING_GRAM_KEYS = [
  "servingGrams",
  "servingSize",
  "serving_weight_grams",
];

const findServingGramsInKeys = (
  record: UnknownRecord,
  keys: readonly string[],
): number | undefined => {
  for (const key of keys) {
    const parsed = parseServingGrams(record[key]);
    if (parsed) return parsed;
  }
  return undefined;
};

export const extractServingGrams = (
  record: UnknownRecord,
): number | undefined => {
  const direct = findServingGramsInKeys(record, DIRECT_SERVING_GRAM_KEYS);
  if (direct) return direct;
  const nested = record.nutrition;
  if (!isRecord(nested)) return undefined;
  return findServingGramsInKeys(nested, NESTED_SERVING_GRAM_KEYS);
};

const isPer100Basis = (basis: string | undefined): boolean => {
  if (!basis) return false;
  return /100\s*g|100g|per.?100/i.test(basis);
};

const isExplicitPerServing = (
  record: UnknownRecord,
  basis: string | undefined,
): boolean => {
  if (record.perServing === true) return true;
  if (record.nutritionPerServing === true) return true;
  if (record.valuesPerServing === true) return true;
  if (basis === undefined) return false;
  return /serving|portion|piece|unit/i.test(basis);
};

export const extractServingScale = (
  record: UnknownRecord,
  servingGrams: number | undefined,
): number => {
  const basis = pickString(
    record.basis,
    record.nutritionBasis,
    record.nutrition_basis,
    record.per,
    record.measurementBasis,
    isRecord(record.nutrition) ? record.nutrition.basis : undefined,
    isRecord(record.nutrition) ? record.nutrition.per : undefined,
  );
  if (isPer100Basis(basis)) return 1;
  if (!isExplicitPerServing(record, basis)) return 1;
  if (!servingGrams) return 1;
  if (!(servingGrams > 0)) return 1;
  return 100 / servingGrams;
};
