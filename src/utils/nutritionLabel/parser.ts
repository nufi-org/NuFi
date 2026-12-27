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

const isNumericCharacter = (character: string): boolean =>
  /[0-9٠-٩OoSsIl]/.test(character);

const extractNumericTokens = (text: string): string[] => {
  const tokens: string[] = [];
  let current = "";
  for (const character of text) {
    if (isNumericCharacter(character) || character === "." || character === "," || character === "٫" || character === "٬") {
      current += character;
    } else if (current) {
      tokens.push(current);
      current = "";
    }
  }
  if (current) tokens.push(current);
  return tokens.filter(
    (token) =>
      /[0-9٠-٩]/.test(token) ||
      /[.,٫٬]/.test(token) ||
      /^[OoSsIl]+[.,][OoSsIl]+$/.test(token),
  );
};

const extractPercentToken = (text: string): string | null => {
  const percentIndex = text.search(/[%٪]/);
  if (percentIndex < 0) return null;
  let start = percentIndex - 1;
  while (start >= 0 && /\s/.test(text[start]!)) {
    start -= 1;
  }
  while (start >= 0 && (isNumericCharacter(text[start]!) || text[start] === "." || text[start] === "," || text[start] === "٫" || text[start] === "٬")) {
    start -= 1;
  }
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

const makeProvenance = (
  line: OcrLine,
  read: OcrRead,
  ruleset: NutritionRuleset,
  selectedVariant: string,
  basisId: NutritionBasisId,
  zone: NutritionProvenance["zone"],
): NutritionProvenance => ({
  rawText: line.text,
  bounds: { ...line.bounds },
  confidence: line.confidence,
  ocrEngineVersion: read.engineVersion,
  rulesetVersion: ruleset.version,
  preprocessingVariant: selectedVariant,
  zone,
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

export const parseNutritionLabel = (
  read: OcrRead,
  options: ParseNutritionOptions,
): NutritionLabelResult => {
  const ruleset = options.ruleset ?? NUTRITION_RULESET_V1;
  const minimumConfidence = options.minimumConfidence ?? 0.65;
  const selectedVariant = options.selectedVariant ?? "raw";
  const table = segmentNutritionTable(read.lines, options.locale);
  const headerLines = table.header.flatMap(({ lines }) => lines);
  const detectedBasisColumns = detectBasisColumns(headerLines, options.locale);
  const basisColumns =
    detectedBasisColumns.length > 0
      ? detectedBasisColumns
      : table.header.length > 0
        ? [{ id: "per_serving" as const, x: 0 }]
        : [{ id: "unknown", x: 0 }];
  const bodyRows = groupLinesIntoRows(
    table.body.flatMap(({ lines }) => lines),
    0.6,
    options.locale,
  );
  const rows: OcrLine[] =
    table.body.length > 0
      ? bodyRows.map((row) => ({
          text: row.text,
          bounds: row.bounds,
          confidence:
            row.lines.reduce((sum, line) => sum + line.confidence, 0) /
            row.lines.length,
        }))
      : read.lines;
  const rowZone = table.body.length > 0 ? "body" : "unknown";
  const fields = rows.flatMap((line) => {
    const match = matchNutrient(line.text, ruleset);
    if (match.ambiguous) {
      const basisId = basisColumns[0]?.id ?? "per_serving";
      return [
        createField({
          nutrientId: `ambiguous:${match.candidates.join("|")}`,
          amount: null,
          percentDailyValue: null,
          unit: null,
          flags: [...fieldFlags(line, options, table.layoutUncertain), "ambiguous"],
          provenance: makeProvenance(
            line,
            read,
            ruleset,
            selectedVariant,
            basisId,
            rowZone,
          ),
          confidence: line.confidence,
          minimumConfidence,
        }),
      ];
    }
    if (!match.nutrient) return [];
    const nutrient = match.nutrient;

    const percentToken = extractPercentToken(line.text);
    const numericText = percentToken ? line.text.replace(percentToken, " ") : line.text;
    const numericTokens = extractNumericTokens(numericText);
    const parsedAmounts = numericTokens.map((token) =>
      normalizeNumericToken(token, options.locale),
    );
    const parsedPercent = percentToken
      ? normalizeNumericToken(percentToken, options.locale)
      : null;
    const explicitUnit = getExplicitUnit(line.text, ruleset);
    const unit = explicitUnit ?? nutrient.unit;
    const flags = fieldFlags(line, options, table.layoutUncertain);
    const unknownUnit = hasUnknownUnit(line.text, ruleset);
    if (unknownUnit) flags.push("ambiguous");
    const hasUncertainNumeric = parsedAmounts.some(
      ({ value, ambiguous }) => value === null || ambiguous,
    );
    if (hasUncertainNumeric) flags.push("ambiguous");
    if (parsedPercent?.ambiguous) flags.push("ambiguous");
    const basisMatches =
      parsedAmounts.length === basisColumns.length
        ? basisColumns
        : parsedAmounts.length === 1 && basisColumns.length === 1
          ? basisColumns
          : [];
    const basisAmbiguous =
      parsedAmounts.length > 1 && basisMatches.length !== parsedAmounts.length;
    if (basisAmbiguous || (basisColumns.length > 1 && parsedAmounts.length === 1)) {
      flags.push("ambiguous");
    }

    if (parsedAmounts.length === 0) {
      return [
        createField({
          nutrientId: nutrient.id,
          amount: null,
          percentDailyValue: parsedPercent?.value ?? null,
          unit,
          flags,
          provenance: makeProvenance(
            line,
            read,
            ruleset,
            selectedVariant,
            basisColumns[0]?.id ?? "per_serving",
            rowZone,
          ),
          confidence: line.confidence,
          minimumConfidence,
        }),
      ];
    }

    if (basisMatches.length === 0) {
      return [
        createField({
          nutrientId: nutrient.id,
          amount: null,
          percentDailyValue: parsedPercent?.value ?? null,
          unit,
          flags: [...flags, "ambiguous"],
          provenance: makeProvenance(
            line,
            read,
            ruleset,
            selectedVariant,
            "unknown",
            rowZone,
          ),
          confidence: line.confidence,
          minimumConfidence,
        }),
      ];
    }

    return parsedAmounts.map(({ value }, index) =>
      createField({
        nutrientId: nutrient.id,
        amount: unknownUnit ? null : value,
        percentDailyValue: parsedPercent?.value ?? null,
        unit,
        flags,
        provenance: makeProvenance(
          line,
          read,
          ruleset,
          selectedVariant,
          basisMatches[index]?.id ?? "per_serving",
          rowZone,
        ),
        confidence: line.confidence,
        minimumConfidence,
      }),
    );
  });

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
        ...(options.partialCrop ? ["partial_crop" as const] : []),
        ...(options.glareOccluded ? ["glare_occluded" as const] : []),
        ...(table.layoutUncertain ? ["layout_uncertain" as const] : []),
      ],
      provenance: [],
    });
  }

  return {
    rulesetVersion: ruleset.version,
    fields,
    rawText: read.text,
    flags: [
      ...(options.partialCrop ? ["partial_crop" as const] : []),
      ...(options.glareOccluded ? ["glare_occluded" as const] : []),
      ...(table.layoutUncertain ? ["layout_uncertain" as const] : []),
    ],
    selectedVariant,
    engineVersion: read.engineVersion,
  };
};

export const confirmNutritionField = (
  field: NutritionField,
  correction?: { amount?: number | null; percentDailyValue?: number | null },
): NutritionField => {
  const amount =
    correction && "amount" in correction
      ? (correction.amount ?? null)
      : field.observedAmount;
  const percentDailyValue =
    correction && "percentDailyValue" in correction
      ? (correction.percentDailyValue ?? null)
      : field.observedPercentDailyValue;
  if (amount !== null && !Number.isFinite(amount)) {
    throw new Error("Confirmed nutrient amount must be a finite number or null.");
  }
  if (percentDailyValue !== null && !Number.isFinite(percentDailyValue)) {
    throw new Error("Confirmed daily value must be a finite number or null.");
  }
  const flags =
    amount === null
      ? [...new Set([...field.flags, "missing" as const])]
      : field.flags.filter((flag) => flag !== "missing");
  return {
    ...field,
    amount,
    percentDailyValue,
    status: amount === null ? "missing" : "confirmed",
    flags,
  };
};

export const getFieldBasisId = (field: NutritionField): NutritionBasisId =>
  field.provenance[0]?.basisId ?? "unknown";
