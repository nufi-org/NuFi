import type { AddonAdditionalNutrient, UnknownRecord } from "./types";
import {
  hasCanonicalNutrientId,
  inferNutrientGroup,
  resolveNutrientDefinition,
  type CanonicalNutrient,
} from "./canonicalNutrients";
import {
  convertUnitAmount,
  inferUnitFromKey,
  isRecord,
  parseAmountAndUnit,
  pickString,
  roundValue,
  stableSyntheticId,
} from "./primitives";

interface ParsedNutrientEntry {
  rawId?: unknown;
  rawName?: unknown;
  amount: number;
  unit: string;
  nameEn?: string;
  nameAr?: string;
}

interface MacroValues {
  energy: number;
  protein: number;
  carbohydrate: number;
  fat: number;
}

export interface NutrientProfile {
  macros: MacroValues;
  scalarFields: Record<string, number>;
  additionalNutrients: AddonAdditionalNutrient[];
  valuesById: Map<number, number>;
}

const UNIT_LABELS: Record<string, { en: string; ar: string }> = {
  g: { en: "g", ar: "غ" },
  mg: { en: "mg", ar: "ملغ" },
  mcg: { en: "µg", ar: "مكغ" },
  kcal: { en: "kcal", ar: "كالوري" },
  iu: { en: "IU", ar: "وحدة دولية" },
  kj: { en: "kJ", ar: "كيلوجول" },
};

const unitLabelsFor = ({
  unit,
}: {
  unit: string;
}): { en: string; ar: string } =>
  UNIT_LABELS[unit] ?? {
    en: unit || "",
    ar: unit || "",
  };

const NON_NUTRIENT_SCALAR_KEYS = new Set([
  "serving",
  "servings",
  "servinggrams",
  "servingsize",
  "servingsizegrams",
  "servingweight",
  "servingweightgrams",
  "servingdescription",
  "portiongrams",
  "portionweight",
  "gramweight",
  "weight",
  "weightgrams",
  "weightg",
  "netweight",
  "netweightgrams",
  "packageweight",
  "category",
  "categoryid",
  "sortorder",
  "order",
  "displayorder",
  "price",
  "cost",
  "rating",
  "popularity",
  "createdat",
  "updatedat",
  "timestamp",
  "brand",
  "barcode",
  "sku",
  "glycemicindex",
  "glycemicload",
]);

const normalizeScalarKey = ({ key }: { key: string }): string =>
  key.replace(/[-_\s]+/g, "").toLowerCase();

const DIRECT_NUTRIENT_SKIP_KEYS = new Set([
  "id",
  "name",
  "name_en",
  "name_ar",
  "title",
  "label",
  "description",
  "translations",
  "image",
  "imageUrl",
  "instructions",
  "ingredients",
  "amount",
  "value",
  "quantity",
  "total",
  "unit",
  "units",
  "per",
  "basis",
  "nutritionBasis",
  "per100g",
  "perServing",
  "serving",
]);

const RECURSIVE_CONTAINER_KEYS = new Set([
  "nutrition",
  "nutrients",
  "nutrientProfile",
  "nutritionFacts",
  "macros",
  "macronutrients",
  "micronutrients",
  "micros",
  "vitamins",
  "minerals",
  "additionalNutrients",
  "otherNutrients",
  "per100g",
  "per100Grams",
  "perServing",
  "nutrientData",
  "nutritionalInfo",
  "nutritionInfo",
]);

const RECURSIVE_CONTAINER_KEY_RE = /^(vitamin|mineral|nutrient|micro|macro)/i;

const resolveDirectUnit = (
  input: UnknownRecord,
  explicitAmount: unknown,
): unknown => {
  if (!input.unit) return input.units;
  if (explicitAmount === undefined) return input.units;
  return input.unit;
};

const hasAmountShape = (
  input: UnknownRecord,
  explicitAmount: unknown,
): boolean => {
  if (explicitAmount !== undefined) return true;
  if (typeof input.unit === "string") return true;
  return typeof input.unit === "number";
};

const extractDirectNutrientEntry = (
  input: UnknownRecord,
): ParsedNutrientEntry | undefined => {
  const rawName = pickString(
    input.name_en,
    input.nameEn,
    input.name,
    input.nutrient,
    input.label,
    input.key,
    input.title,
  );
  if (!rawName) return undefined;
  const rawId = input.id ?? input.nutrientId ?? input.nutrient_id ?? input.usdaId;
  const explicitAmount =
    input.amount ??
    input.value ??
    input.quantity ??
    input.total ??
    input.per100g ??
    input.per100Grams;
  if (!hasAmountShape(input, explicitAmount)) return undefined;

  const { amount, unit } = parseAmountAndUnit({
    value: explicitAmount ?? input.unit,
    explicitUnit: resolveDirectUnit(input, explicitAmount),
  });
  if (!(amount > 0)) return undefined;
  return {
    rawId,
    rawName,
    amount,
    unit: unit || inferUnitFromKey({ key: rawName }),
    nameEn: pickString(input.name_en, input.nameEn, input.label),
    nameAr: pickString(input.name_ar, input.nameAr),
  };
};

const isScalarNutrientValue = (
  value: unknown,
): value is string | number =>
  typeof value === "number" || typeof value === "string";

const isContainerNutrientValue = (
  value: unknown,
): value is UnknownRecord | unknown[] =>
  isRecord(value) || Array.isArray(value);

const isRecursiveContainerKey = ({ key }: { key: string }): boolean =>
  RECURSIVE_CONTAINER_KEYS.has(key) ||
  RECURSIVE_CONTAINER_KEY_RE.test(key);

const hasNutrientIdentifier = (item: UnknownRecord): boolean => {
  if (item.id !== undefined) return true;
  return item.name !== undefined;
};

const hasNutrientAmount = (item: UnknownRecord): boolean => {
  if (item.amount !== undefined) return true;
  return item.value !== undefined;
};

const isArrayNutrientItem = (item: unknown): boolean => {
  if (!isRecord(item)) return false;
  if (!hasNutrientIdentifier(item)) return false;
  return hasNutrientAmount(item);
};

interface ScalarNutrientEntryParams {
  key: string;
  value: string | number;
}

const extractScalarNutrientEntry = ({
  key,
  value,
}: ScalarNutrientEntryParams): ParsedNutrientEntry | undefined => {
  if (NON_NUTRIENT_SCALAR_KEYS.has(normalizeScalarKey({ key }))) {
    return undefined;
  }
  const { amount, unit } = parseAmountAndUnit({
    value,
    explicitUnit: inferUnitFromKey({ key }),
  });
  if (!(amount > 0)) return undefined;
  const numericKey = Number(key);
  const rawId = hasCanonicalNutrientId({ id: numericKey })
    ? numericKey
    : undefined;
  return { rawId, rawName: key, amount, unit };
}

const hasNestedAmount = (value: UnknownRecord): boolean => {
  if (value.amount !== undefined) return true;
  return value.value !== undefined;
};

const hasNestedUnitOrName = (value: UnknownRecord): boolean => {
  if (value.unit !== undefined) return true;
  return value.name !== undefined;
};

const isNestedNutrientRecord = (
  value: unknown,
): value is UnknownRecord => {
  if (!isRecord(value)) return false;
  if (!hasNestedAmount(value)) return false;
  return hasNestedUnitOrName(value);
};

interface NestedNutrientEntryParams {
  key: string;
  value: UnknownRecord;
}

const extractNestedNutrientEntry = ({
  key,
  value,
}: NestedNutrientEntryParams): ParsedNutrientEntry | undefined => {
  const nestedName = pickString(value.name, value.name_en, key);
  const { amount, unit } = parseAmountAndUnit({
    value: value.amount ?? value.value,
    explicitUnit: value.unit ?? inferUnitFromKey({ key }),
  });
  if (!(amount > 0)) return undefined;
  return {
    rawId: value.id,
    rawName: nestedName,
    amount,
    unit,
    nameEn: pickString(value.name_en),
    nameAr: pickString(value.name_ar),
  };
};

interface CollectNestedEntriesParams {
  key: string;
  value: UnknownRecord | unknown[];
  depth: number;
  seen: WeakSet<object>;
}

const collectNestedEntries = ({
  key,
  value,
  depth,
  seen,
}: CollectNestedEntriesParams): ParsedNutrientEntry[] => {
  if (isRecursiveContainerKey({ key })) {
    return collectNutrientEntries({ input: value, depth: depth + 1, seen });
  }
  if (Array.isArray(value)) {
    if (value.some(isArrayNutrientItem)) {
      return collectNutrientEntries({ input: value, depth: depth + 1, seen });
    }
    return [];
  }
  if (isNestedNutrientRecord(value)) {
    const entry = extractNestedNutrientEntry({ key, value });
    return entry ? [entry] : [];
  }
  if (isRecord(value)) {
    return collectNutrientEntries({ input: value, depth: depth + 1, seen });
  }
  return [];
};

interface CollectObjectEntryParams {
  key: string;
  value: unknown;
  depth: number;
  seen: WeakSet<object>;
}

const collectObjectEntry = ({
  key,
  value,
  depth,
  seen,
}: CollectObjectEntryParams): ParsedNutrientEntry[] => {
  if (value === null || value === undefined) return [];
  if (isScalarNutrientValue(value)) {
    const entry = extractScalarNutrientEntry({ key, value });
    return entry ? [entry] : [];
  }
  if (!isContainerNutrientValue(value)) return [];
  return collectNestedEntries({ key, value, depth, seen });
};

const collectObjectEntries = (
  input: UnknownRecord,
  depth: number,
  seen: WeakSet<object>,
): ParsedNutrientEntry[] => {
  const entries: ParsedNutrientEntry[] = [];
  for (const [key, value] of Object.entries(input)) {
    if (DIRECT_NUTRIENT_SKIP_KEYS.has(key)) continue;
    entries.push(...collectObjectEntry({ key, value, depth, seen }));
  }
  return entries;
};

interface CollectNutrientEntriesParams {
  input: unknown;
  depth?: number;
  seen?: WeakSet<object>;
}

const collectNutrientEntries = ({
  input,
  depth = 0,
  seen = new WeakSet<object>(),
}: CollectNutrientEntriesParams): ParsedNutrientEntry[] => {
  if (!input) return [];
  if (depth > 4) return [];
  if (Array.isArray(input)) {
    return input.flatMap((entry) =>
      collectNutrientEntries({ input: entry, depth: depth + 1, seen }),
    );
  }
  if (!isRecord(input)) return [];
  if (seen.has(input)) return [];
  seen.add(input);

  const direct = extractDirectNutrientEntry(input);
  const entries = direct ? [direct] : [];
  entries.push(...collectObjectEntries(input, depth, seen));
  return entries;
};

type MacroReadResult = { amount: number; unit: string };

interface ReadMacroParams {
  record: UnknownRecord;
  keys: readonly string[];
  targetUnit: string;
}

const readMacroFromRecord = ({
  record,
  keys,
  targetUnit,
}: ReadMacroParams): MacroReadResult => {
  for (const key of keys) {
    if (!(key in record)) continue;
    const parsed = parseAmountAndUnit({
      value: record[key],
      explicitUnit: inferUnitFromKey({ key }),
    });
    if (parsed.amount > 0) return parsed;
  }
  return { amount: 0, unit: targetUnit };
};

const resolveEnergyUnit = ({
  unit,
  kjAmount,
}: {
  unit: string;
  kjAmount: number;
}): string => {
  if (unit) return unit;
  if (kjAmount > 0) return "kj";
  return "kcal";
};

interface MacroAmountParams {
  record: UnknownRecord;
  scaleForServing: number;
}

const computeEnergyFromKeys = ({
  record,
  scaleForServing,
}: MacroAmountParams): number => {
  const energyParsed = readMacroFromRecord({
    record,
    keys: [
      "calories",
      "kcal",
      "energy_kcal",
      "energyKcal",
      "energy",
      "calories_kcal",
    ],
    targetUnit: "kcal",
  });
  if (!(energyParsed.amount > 0)) return 0;
  const kjParsed = readMacroFromRecord({
    record,
    keys: ["energy_kj", "energyKj", "energy_kJ", "kilojoules", "kilojoule"],
    targetUnit: "kj",
  });
  const energyUnit = resolveEnergyUnit({
    unit: energyParsed.unit,
    kjAmount: kjParsed.amount,
  });
  const converted = convertUnitAmount({
    amount: energyParsed.amount,
    fromUnit: energyUnit,
    toUnit: "kcal",
    nutrientId: 1008,
  });
  return converted * scaleForServing;
};

interface ReadGramMacroParams extends MacroAmountParams {
  keys: readonly string[];
}

const readGramMacro = ({
  record,
  keys,
  scaleForServing,
}: ReadGramMacroParams): number => {
  const parsed = readMacroFromRecord({ record, keys, targetUnit: "g" });
  return (
    convertUnitAmount({
      amount: parsed.amount,
      fromUnit: parsed.unit || "g",
      toUnit: "g",
    }) * scaleForServing
  );
};

const CORE_MACRO_FIELDS: Record<
  NonNullable<CanonicalNutrient["coreMacro"]>,
  keyof MacroValues
> = {
  energy: "energy",
  protein: "protein",
  carbohydrate: "carbohydrate",
  fat: "fat",
};

interface ApplyCoreMacroParams {
  coreMacro: CanonicalNutrient["coreMacro"];
  scaled: number;
  macros: MacroValues;
}

const applyCoreMacro = ({
  coreMacro,
  scaled,
  macros,
}: ApplyCoreMacroParams): void => {
  if (!coreMacro) return;
  const field = CORE_MACRO_FIELDS[coreMacro];
  if (!(macros[field] > 0)) macros[field] = scaled;
};

interface UnknownNutrientNameParams {
  entry: ParsedNutrientEntry;
  rawNameText: string;
}

const resolveUnknownNutrientNameEn = ({
  entry,
  rawNameText,
}: UnknownNutrientNameParams): string => {
  if (entry.nameEn) return entry.nameEn;
  const normalized = rawNameText.replace(/_/g, " ").trim();
  if (normalized) return normalized;
  return "Nutrient";
};

const isPositiveInteger = (value: unknown): value is number => {
  if (typeof value !== "number") return false;
  if (!Number.isInteger(value)) return false;
  return value > 0;
};

interface UnknownNutrientIdParams {
  rawId: unknown;
  stableName: string;
}

const resolveUnknownNutrientId = ({
  rawId,
  stableName,
}: UnknownNutrientIdParams): number => {
  if (isPositiveInteger(rawId)) return rawId;
  return stableSyntheticId({ input: stableName });
};

interface NutrientProfileContext {
  scaleForServing: number;
  macros: MacroValues;
  valuesById: Map<number, number>;
  scalarFields: Record<string, number>;
  additional: AddonAdditionalNutrient[];
  seenUnknownNames: Set<string>;
}

interface HandleUnknownNutrientParams {
  entry: ParsedNutrientEntry;
  rawNameText: string;
  ctx: NutrientProfileContext;
}

const handleUnknownNutrient = ({
  entry,
  rawNameText,
  ctx,
}: HandleUnknownNutrientParams): void => {
  if (entry.unit === "percent") return;
  const nameEn = resolveUnknownNutrientNameEn({ entry, rawNameText });
  const stableName = nameEn.toLowerCase();
  if (ctx.seenUnknownNames.has(stableName)) return;
  ctx.seenUnknownNames.add(stableName);

  const numericId = resolveUnknownNutrientId({ rawId: entry.rawId, stableName });
  if (hasCanonicalNutrientId({ id: numericId })) return;
  const group = inferNutrientGroup({
    rawGroup: undefined,
    name: nameEn,
    fallback: "other",
  });
  const labels = unitLabelsFor({ unit: entry.unit });
  ctx.additional.push({
    id: numericId,
    amount: roundValue({ value: entry.amount * ctx.scaleForServing }),
    name_en: nameEn,
    name_ar: entry.nameAr || nameEn,
    unit_en: labels.en,
    unit_ar: labels.ar,
    group,
  });
};

interface PositiveNutrientValueParams {
  valuesById: Map<number, number>;
  id: number;
}

const hasPositiveNutrientValue = ({
  valuesById,
  id,
}: PositiveNutrientValueParams): boolean => {
  if (!valuesById.has(id)) return false;
  return (valuesById.get(id) ?? 0) > 0;
};

const handleKnownNutrient = (
  def: CanonicalNutrient,
  entry: ParsedNutrientEntry,
  ctx: NutrientProfileContext,
): void => {
  const converted = convertUnitAmount({
    amount: entry.amount,
    fromUnit: entry.unit || def.unit,
    toUnit: def.unit,
    nutrientId: def.id,
  });
  const scaled = converted * ctx.scaleForServing;
  if (!(scaled > 0)) return;

  if (def.coreMacro) {
    applyCoreMacro({ coreMacro: def.coreMacro, scaled, macros: ctx.macros });
    return;
  }
  if (hasPositiveNutrientValue({ valuesById: ctx.valuesById, id: def.id })) {
    return;
  }

  const rounded = roundValue({ value: scaled });
  ctx.valuesById.set(def.id, rounded);
  if (def.field) ctx.scalarFields[def.field] = rounded;
  const labels = unitLabelsFor({ unit: def.unit });
  ctx.additional.push({
    id: def.id,
    amount: rounded,
    name_en: def.nameEn,
    name_ar: def.nameAr,
    unit_en: labels.en,
    unit_ar: labels.ar,
    group: def.group,
  });
};

const handleNutrientEntry = (
  entry: ParsedNutrientEntry,
  ctx: NutrientProfileContext,
): void => {
  const rawNameText =
    typeof entry.rawName === "string"
      ? entry.rawName
      : String(entry.rawId ?? "");
  if (!rawNameText) return;

  const def = resolveNutrientDefinition(entry.rawId, entry.rawName);
  if (!def) {
    handleUnknownNutrient({ entry, rawNameText, ctx });
    return;
  }
  handleKnownNutrient(def, entry, ctx);
};

const shouldReplaceAdditional = (
  existing: AddonAdditionalNutrient | undefined,
  item: AddonAdditionalNutrient,
): boolean => {
  if (!existing) return true;
  if (existing.amount > 0) return false;
  return item.amount > 0;
};

const dedupeAdditionalNutrients = (
  additional: AddonAdditionalNutrient[],
): AddonAdditionalNutrient[] => {
  const map = new Map<number, AddonAdditionalNutrient>();
  for (const item of additional) {
    if (shouldReplaceAdditional(map.get(item.id), item)) {
      map.set(item.id, item);
    }
  }
  return Array.from(map.values());
};

const PROTEIN_MACRO_KEYS = [
  "protein",
  "proteins",
  "protein_g",
  "proteinGrams",
  "protein_grams",
];

const CARB_MACRO_KEYS = [
  "carbohydrate",
  "carbohydrates",
  "carbs",
  "carb",
  "carbohydrate_g",
  "carbs_g",
  "net_carbs",
  "netCarbs",
];

const FAT_MACRO_KEYS = [
  "fat",
  "fats",
  "total_fat",
  "totalFat",
  "fat_g",
  "total_fat_g",
  "totalFatG",
];

const buildInitialMacros = ({
  record,
  scaleForServing,
}: MacroAmountParams): MacroValues => ({
  energy: computeEnergyFromKeys({ record, scaleForServing }),
  protein: readGramMacro({
    record,
    keys: PROTEIN_MACRO_KEYS,
    scaleForServing,
  }),
  carbohydrate: readGramMacro({
    record,
    keys: CARB_MACRO_KEYS,
    scaleForServing,
  }),
  fat: readGramMacro({ record, keys: FAT_MACRO_KEYS, scaleForServing }),
});

export const buildNutrientProfile = (
  record: UnknownRecord,
  translationNode: unknown,
  scaleForServing: number,
): NutrientProfile => {
  const entries = [
    ...collectNutrientEntries({ input: record }),
    ...collectNutrientEntries({ input: translationNode }),
  ];
  const valuesById = new Map<number, number>();
  const scalarFields: Record<string, number> = {};
  const additional: AddonAdditionalNutrient[] = [];
  const seenUnknownNames = new Set<string>();
  const macros = buildInitialMacros({ record, scaleForServing });

  const ctx: NutrientProfileContext = {
    scaleForServing,
    macros,
    valuesById,
    scalarFields,
    additional,
    seenUnknownNames,
  };
  for (const entry of entries) {
    handleNutrientEntry(entry, ctx);
  }

  return {
    macros: {
      energy: roundValue({ value: macros.energy }),
      protein: roundValue({ value: macros.protein }),
      carbohydrate: roundValue({ value: macros.carbohydrate }),
      fat: roundValue({ value: macros.fat }),
    },
    scalarFields,
    additionalNutrients: dedupeAdditionalNutrients(additional),
    valuesById,
  };
};
