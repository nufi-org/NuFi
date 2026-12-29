import { NUTRITION_RULESET_V1 } from "./rulesets/v1";
import { matchNutrient, normalizeLabelText, normalizeNumericToken, normalizeUnit } from "./normalization";
import { groupLinesIntoRows, segmentNutritionTable } from "./segmentation";
import type {
  ImageRect,
  NutritionBasisId,
  NutritionField,
  NutritionLabelFlag,
  NutritionLabelResult,
  NutritionProvenance,
  OcrLine,
  OcrRead,
} from "./types";
import type { NutritionRuleset } from "./rulesets/v1";

export interface ParseNutritionOptions {
  locale: string;
  ruleset?: NutritionRuleset;
  selectedVariant?: string;
  partialCrop?: boolean;
  glareOccluded?: boolean;
  occludedBounds?: ImageRect[];
  minimumConfidence?: number;
  expectedNutrientIds?: string[];
}

interface BasisColumn {
  id: NutritionBasisId;
  x: number;
}

const BASIS_CUES: { id: NutritionBasisId; pattern: RegExp }[] = [
  { id: "per_serving", pattern: /\bper\s+serv(?:ing|e)\b|لكل\s+حصة/iu },
  { id: "per_100g_100ml", pattern: /\bper\s+100\s*(?:g|ml)\b|لكل\s+100/iu },
  { id: "per_pack", pattern: /\bper\s+(?:pack|package)\b|لكل\s+عبوة/iu },
  { id: "as_prepared", pattern: /\bas\s+prepared\b|بعد\s+التحضير/iu },
];

const detectBasisColumns = (
  lines: OcrLine[],
  locale: string,
): BasisColumn[] => {
  const columns = lines.flatMap((line) => {
    return BASIS_CUES.flatMap(({ id, pattern }) =>
      pattern.test(line.text) ? [{ id, x: line.bounds.x }] : [],
    );
  });
  const unique = columns.filter(
    (column, index) =>
      columns.findIndex((candidate) => candidate.id === column.id) === index,
  );
  unique.sort((left, right) =>
    locale.toLowerCase().startsWith("ar")
      ? right.x - left.x
      : left.x - right.x,
  );
  return unique;
};

const isNumericCharacter = ({ character }: { character: string }): boolean =>
  /[0-9٠-٩OoSsIl]/.test(character);

const NUMERIC_SEPARATORS = new Set([".", ",", "٫", "٬"]);

const isNumericTokenCharacter = ({
  character,
}: {
  character: string;
}): boolean =>
  isNumericCharacter({ character }) || NUMERIC_SEPARATORS.has(character);

const isLikelyNumericToken = ({ token }: { token: string }): boolean => {
  if (/[0-9٠-٩]/.test(token)) return true;
  if (/[.,٫٬]/.test(token)) return true;
  return /^[OoSsIl]+[.,][OoSsIl]+$/.test(token);
};

const extractNumericTokens = (text: string): string[] => {
  const tokens: string[] = [];
  let current = "";
  for (const character of text) {
    if (isNumericTokenCharacter({ character })) {
      current += character;
      continue;
    }
    if (current) {
      tokens.push(current);
      current = "";
    }
  }
  if (current) tokens.push(current);
  return tokens.filter((token) => isLikelyNumericToken({ token }));
};

const walkBackward = ({
  text,
  start,
  shouldSkip,
}: {
  text: string;
  start: number;
  shouldSkip: (character: string) => boolean;
}): number => {
  let cursor = start;
  while (cursor >= 0 && shouldSkip(text[cursor]!)) {
    cursor -= 1;
  }
  return cursor;
};

const extractPercentToken = (text: string): string | null => {
  const percentIndex = text.search(/[%٪]/);
  if (percentIndex < 0) return null;
  const trimmedStart = walkBackward({
    text,
    start: percentIndex - 1,
    shouldSkip: (character) => /\s/.test(character),
  });
  const start = walkBackward({
    text,
    start: trimmedStart,
    shouldSkip: (character) => isNumericTokenCharacter({ character }),
  });
  return text.slice(start + 1, percentIndex + 1).trim();
};

const getExplicitUnit = (
  text: string,
  ruleset: NutritionRuleset,
): string | null => {
  const tokens = normalizeLabelText(text).split(" ");
  const matches = tokens
    .map((token) => [token, ruleset.units[token]] as const)
    .filter(([, unit]) => unit !== undefined);
  if (matches[0]) return normalizeUnit(matches[0][0], ruleset);

  const attachedUnits = tokens.flatMap((token) => {
    const match = token.match(/^([\d.,]+)(\p{L}+)$/u);
    return match ? [match[2] ?? ""] : [];
  });
  return attachedUnits
    .map((unit) => normalizeUnit(unit, ruleset))
    .find((unit) => unit !== null) ?? null;
};

const hasUnknownUnit = (text: string, ruleset: NutritionRuleset): boolean => {
  const knownTokens = new Set(
    Object.keys(ruleset.units).map((unit) =>
      normalizeLabelText(unit).replace(/\s/g, ""),
    ),
  );
  const unitLikeTokens = new Set([
    "g",
    "gr",
    "gm",
    "mg",
    "kg",
    "kcal",
    "cal",
    "kj",
    "ug",
    "mcg",
    "μg",
    "ml",
    "l",
    "oz",
  ]);
  return normalizeLabelText(text)
    .split(" ")
    .some((token) => {
      const match = token.match(/^[\d.,]+(\p{L}+)$/u);
      const unit = match?.[1] ?? token;
      return (
        unitLikeTokens.has(unit) &&
        !knownTokens.has(unit.replace(/\s/g, ""))
      );
    });
};

const intersects = (left: ImageRect, right: ImageRect): boolean =>
  left.x < right.x + right.width &&
  left.x + left.width > right.x &&
  left.y < right.y + right.height &&
  left.y + left.height > right.y;

const fieldFlags = (
  line: OcrLine,
  options: ParseNutritionOptions,
  uncertain: boolean,
): NutritionLabelFlag[] => {
  const flags: NutritionLabelFlag[] = [];
  if (options.partialCrop) flags.push("partial_crop");
  if (
    options.glareOccluded ||
    options.occludedBounds?.some((bounds) => intersects(bounds, line.bounds))
  ) {
    flags.push("glare_occluded");
  }
  if (uncertain) flags.push("layout_uncertain");
  return flags;
};

interface NutritionParseContext {
  read: OcrRead;
  options: ParseNutritionOptions;
  ruleset: NutritionRuleset;
  selectedVariant: string;
  basisColumns: BasisColumn[];
  minimumConfidence: number;
  layoutUncertain: boolean;
  rowZone: NutritionProvenance["zone"];
}

const makeLineProvenance = ({
  line,
  context,
  basisId,
}: {
  line: OcrLine;
  context: NutritionParseContext;
  basisId: NutritionBasisId;
}): NutritionProvenance => ({
  rawText: line.text,
  bounds: { ...line.bounds },
  confidence: line.confidence,
  ocrEngineVersion: context.read.engineVersion,
  rulesetVersion: context.ruleset.version,
  preprocessingVariant: context.selectedVariant,
  zone: context.rowZone,
  basisId,
});

const createField = (params: {
  nutrientId: string;
  amount: number | null;
  percentDailyValue: number | null;
  unit: string | null;
  flags: NutritionLabelFlag[];
  provenance: NutritionProvenance;
  confidence: number;
  minimumConfidence: number;
}): NutritionField => {
  const {
    nutrientId,
    amount,
    percentDailyValue,
    unit,
    flags,
    provenance,
    confidence,
    minimumConfidence,
  } = params;
  const fieldFlagsList = [...flags];
  if (amount === null) fieldFlagsList.push("missing");
  if (confidence < minimumConfidence && !fieldFlagsList.includes("ambiguous")) {
    fieldFlagsList.push("ambiguous");
  }
  return {
    nutrientId,
    amount: null,
    observedAmount: amount,
    unit,
    percentDailyValue: null,
    observedPercentDailyValue: percentDailyValue,
    status: amount === null ? "missing" : "unconfirmed",
    flags: [...new Set(fieldFlagsList)],
    provenance: [provenance],
  };
};

interface BuildParsedFieldParams {
  line: OcrLine;
  context: NutritionParseContext;
  nutrientId: string;
  amount: number | null;
  percentDailyValue: number | null;
  unit: string | null;
  flags: NutritionLabelFlag[];
  basisId: NutritionBasisId;
}

const buildParsedField = ({
  line,
  context,
  nutrientId,
  amount,
  percentDailyValue,
  unit,
  flags,
  basisId,
}: BuildParsedFieldParams): NutritionField =>
  createField({
    nutrientId,
    amount,
    percentDailyValue,
    unit,
    flags,
    provenance: makeLineProvenance({ line, context, basisId }),
    confidence: line.confidence,
    minimumConfidence: context.minimumConfidence,
  });

const buildAmbiguousLineFields = ({
  line,
  context,
  match,
}: {
  line: OcrLine;
  context: NutritionParseContext;
  match: ReturnType<typeof matchNutrient>;
}): NutritionField[] => {
  const basisId = context.basisColumns[0]?.id ?? "per_serving";
  const flags = [
    ...fieldFlags(line, context.options, context.layoutUncertain),
    "ambiguous" as const,
  ];
  return [
    buildParsedField({
      line,
      context,
      nutrientId: `ambiguous:${match.candidates.join("|")}`,
      amount: null,
      percentDailyValue: null,
      unit: null,
      flags,
      basisId,
    }),
  ];
};

const parseLineNumbers = ({
  line,
  locale,
}: {
  line: OcrLine;
  locale: string;
}): {
  parsedAmounts: ReturnType<typeof normalizeNumericToken>[];
  parsedPercent: ReturnType<typeof normalizeNumericToken> | null;
} => {
  const percentToken = extractPercentToken(line.text);
  const numericText = percentToken
    ? line.text.replace(percentToken, " ")
    : line.text;
  const parsedAmounts = extractNumericTokens(numericText).map((token) =>
    normalizeNumericToken(token, locale),
  );
  const parsedPercent = percentToken
    ? normalizeNumericToken(percentToken, locale)
    : null;
  return { parsedAmounts, parsedPercent };
};

const resolveBasisMatches = ({
  parsedAmounts,
  basisColumns,
}: {
  parsedAmounts: ReturnType<typeof normalizeNumericToken>[];
  basisColumns: BasisColumn[];
}): BasisColumn[] =>
  parsedAmounts.length === basisColumns.length ? basisColumns : [];

const isBasisAmbiguous = ({
  parsedAmounts,
  basisColumns,
  basisMatches,
}: {
  parsedAmounts: ReturnType<typeof normalizeNumericToken>[];
  basisColumns: BasisColumn[];
  basisMatches: BasisColumn[];
}): boolean => {
  if (
    parsedAmounts.length > 1 &&
    basisMatches.length !== parsedAmounts.length
  ) {
    return true;
  }
  return basisColumns.length > 1 && parsedAmounts.length === 1;
};

const resolveLineFlags = ({
  line,
  context,
  parsedAmounts,
  parsedPercent,
  unknownUnit,
  basisMatches,
}: {
  line: OcrLine;
  context: NutritionParseContext;
  parsedAmounts: ReturnType<typeof normalizeNumericToken>[];
  parsedPercent: ReturnType<typeof normalizeNumericToken> | null;
  unknownUnit: boolean;
  basisMatches: BasisColumn[];
}): NutritionLabelFlag[] => {
  const flags = fieldFlags(line, context.options, context.layoutUncertain);
  if (unknownUnit) flags.push("ambiguous");
  const hasUncertainNumeric = parsedAmounts.some(
    ({ value, ambiguous }) => value === null || ambiguous,
  );
  if (hasUncertainNumeric) flags.push("ambiguous");
  if (parsedPercent?.ambiguous) flags.push("ambiguous");
  const basisAmbiguous = isBasisAmbiguous({
    parsedAmounts,
    basisColumns: context.basisColumns,
    basisMatches,
  });
  if (basisAmbiguous) flags.push("ambiguous");
  return flags;
};

const buildNullAmountFields = ({
  line,
  context,
  nutrientId,
  percentDailyValue,
  unit,
  flags,
  basisId,
}: {
  line: OcrLine;
  context: NutritionParseContext;
  nutrientId: string;
  percentDailyValue: number | null;
  unit: string | null;
  flags: NutritionLabelFlag[];
  basisId: NutritionBasisId;
}): NutritionField[] => [
  buildParsedField({
    line,
    context,
    nutrientId,
    amount: null,
    percentDailyValue,
    unit,
    flags,
    basisId,
  }),
];

interface BuildLineFieldsParams {
  line: OcrLine;
  context: NutritionParseContext;
  nutrientId: string;
  parsedAmounts: ReturnType<typeof normalizeNumericToken>[];
  parsedPercent: ReturnType<typeof normalizeNumericToken> | null;
  unit: string | null;
  flags: NutritionLabelFlag[];
  unknownUnit: boolean;
  basisMatches: BasisColumn[];
}

const buildLineFields = ({
  line,
  context,
  nutrientId,
  parsedAmounts,
  parsedPercent,
  unit,
  flags,
  unknownUnit,
  basisMatches,
}: BuildLineFieldsParams): NutritionField[] => {
  const percentValue = parsedPercent?.value ?? null;
  if (parsedAmounts.length === 0) {
    const basisId = context.basisColumns[0]?.id ?? "per_serving";
    return buildNullAmountFields({
      line,
      context,
      nutrientId,
      percentDailyValue: percentValue,
      unit,
      flags,
      basisId,
    });
  }
  if (basisMatches.length === 0) {
    return buildNullAmountFields({
      line,
      context,
      nutrientId,
      percentDailyValue: percentValue,
      unit,
      flags: [...flags, "ambiguous"],
      basisId: "unknown",
    });
  }
  return parsedAmounts.map(({ value }, index) =>
    buildParsedField({
      line,
      context,
      nutrientId,
      amount: unknownUnit ? null : value,
      percentDailyValue: percentValue,
      unit,
      flags,
      basisId: basisMatches[index]?.id ?? "per_serving",
    }),
  );
};

const parseNutritionLine = ({
  line,
  context,
}: {
  line: OcrLine;
  context: NutritionParseContext;
}): NutritionField[] => {
  const match = matchNutrient(line.text, context.ruleset);
  if (match.ambiguous) {
    return buildAmbiguousLineFields({ line, context, match });
  }
  if (!match.nutrient) return [];
  const nutrient = match.nutrient;
  const { parsedAmounts, parsedPercent } = parseLineNumbers({
    line,
    locale: context.options.locale,
  });
  const explicitUnit = getExplicitUnit(line.text, context.ruleset);
  const unit = explicitUnit ?? nutrient.unit;
  const unknownUnit = hasUnknownUnit(line.text, context.ruleset);
  const basisMatches = resolveBasisMatches({
    parsedAmounts,
    basisColumns: context.basisColumns,
  });
  const flags = resolveLineFlags({
    line,
    context,
    parsedAmounts,
    parsedPercent,
    unknownUnit,
    basisMatches,
  });
  return buildLineFields({
    line,
    context,
    nutrientId: nutrient.id,
    parsedAmounts,
    parsedPercent,
    unit,
    flags,
    unknownUnit,
    basisMatches,
  });
};

const resolveBasisColumns = ({
  detectedBasisColumns,
  hasHeader,
}: {
  detectedBasisColumns: BasisColumn[];
  hasHeader: boolean;
}): BasisColumn[] => {
  if (detectedBasisColumns.length > 0) return detectedBasisColumns;
  if (hasHeader) return [{ id: "per_serving", x: 0 }];
  return [{ id: "unknown", x: 0 }];
};

const buildRowsFromTable = ({
  table,
  locale,
  readLines,
}: {
  table: ReturnType<typeof segmentNutritionTable>;
  locale: string;
  readLines: OcrLine[];
}): OcrLine[] => {
  if (table.body.length === 0) return readLines;
  const bodyRows = groupLinesIntoRows(
    table.body.flatMap(({ lines }) => lines),
    0.6,
    locale,
  );
  return bodyRows.map((row) => ({
    text: row.text,
    bounds: row.bounds,
    confidence:
      row.lines.reduce((sum, line) => sum + line.confidence, 0) /
      row.lines.length,
  }));
};

const buildParseFlags = ({
  options,
  layoutUncertain,
}: {
  options: ParseNutritionOptions;
  layoutUncertain: boolean;
}): NutritionLabelFlag[] => [
  ...(options.partialCrop ? ["partial_crop" as const] : []),
  ...(options.glareOccluded ? ["glare_occluded" as const] : []),
  ...(layoutUncertain ? ["layout_uncertain" as const] : []),
];

const appendMissingExpectedNutrients = ({
  fields,
  options,
  layoutUncertain,
}: {
  fields: NutritionField[];
  options: ParseNutritionOptions;
  layoutUncertain: boolean;
}) => {
  for (const nutrientId of options.expectedNutrientIds ?? []) {
    if (fields.some((field) => field.nutrientId === nutrientId)) continue;
    fields.push({
      nutrientId,
      amount: null,
      observedAmount: null,
      unit: null,
      percentDailyValue: null,
      observedPercentDailyValue: null,
      status: "missing",
      flags: [
        "missing",
        ...buildParseFlags({ options, layoutUncertain }),
      ],
      provenance: [],
    });
  }
};

export const parseNutritionLabel = (
  read: OcrRead,
  options: ParseNutritionOptions,
): NutritionLabelResult => {
  const ruleset = options.ruleset ?? NUTRITION_RULESET_V1;
  const table = segmentNutritionTable(read.lines, options.locale);
  const headerLines = table.header.flatMap(({ lines }) => lines);
  const detectedBasisColumns = detectBasisColumns(headerLines, options.locale);
  const context: NutritionParseContext = {
    read,
    options,
    ruleset,
    selectedVariant: options.selectedVariant ?? "raw",
    basisColumns: resolveBasisColumns({
      detectedBasisColumns,
      hasHeader: table.header.length > 0,
    }),
    minimumConfidence: options.minimumConfidence ?? 0.65,
    layoutUncertain: table.layoutUncertain,
    rowZone: table.body.length > 0 ? "body" : "unknown",
  };
  const rows = buildRowsFromTable({
    table,
    locale: options.locale,
    readLines: read.lines,
  });
  const fields = rows.flatMap((line) => parseNutritionLine({ line, context }));
  appendMissingExpectedNutrients({
    fields,
    options,
    layoutUncertain: table.layoutUncertain,
  });
  return {
    rulesetVersion: ruleset.version,
    fields,
    rawText: read.text,
    flags: buildParseFlags({
      options,
      layoutUncertain: table.layoutUncertain,
    }),
    selectedVariant: context.selectedVariant,
    engineVersion: read.engineVersion,
  };
};

const resolveCorrectedAmount = (
  field: NutritionField,
  correction?: { amount?: number | null; percentDailyValue?: number | null },
): number | null => {
  if (!correction || !("amount" in correction)) return field.observedAmount;
  return correction.amount ?? null;
};

const resolveCorrectedPercent = (
  field: NutritionField,
  correction?: { amount?: number | null; percentDailyValue?: number | null },
): number | null => {
  if (!correction || !("percentDailyValue" in correction)) {
    return field.observedPercentDailyValue;
  }
  return correction.percentDailyValue ?? null;
};

const isFiniteOrNull = ({ value }: { value: number | null }): boolean =>
  value === null || Number.isFinite(value);

const resolveConfirmedFlags = (
  field: NutritionField,
  amount: number | null,
): NutritionField["flags"] => {
  if (amount === null) return [...new Set([...field.flags, "missing" as const])];
  return field.flags.filter((flag) => flag !== "missing");
};

export const confirmNutritionField = (
  field: NutritionField,
  correction?: { amount?: number | null; percentDailyValue?: number | null },
): NutritionField => {
  const amount = resolveCorrectedAmount(field, correction);
  const percentDailyValue = resolveCorrectedPercent(field, correction);
  if (!isFiniteOrNull({ value: amount })) {
    throw new Error("Confirmed nutrient amount must be a finite number or null.");
  }
  if (!isFiniteOrNull({ value: percentDailyValue })) {
    throw new Error("Confirmed daily value must be a finite number or null.");
  }
  return {
    ...field,
    amount,
    percentDailyValue,
    status: amount === null ? "missing" : "confirmed",
    flags: resolveConfirmedFlags(field, amount),
  };
};

export const getFieldBasisId = (field: NutritionField): NutritionBasisId =>
  field.provenance[0]?.basisId ?? "unknown";
