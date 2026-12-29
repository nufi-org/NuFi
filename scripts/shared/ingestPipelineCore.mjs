import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const UNIT_ALIASES = new Map([
  ["ug", "µg"],
  ["mcg", "µg"],
  ["µg", "µg"],
  ["μg", "µg"],
  ["mg", "mg"],
  ["g", "g"],
  ["kcal", "kcal"],
  ["kj", "kJ"],
  ["iu", "IU"],
  ["sp gr", "sp gr"],
]);

const UNIT_CONVERSIONS = new Map([
  ["mg->µg", 1000],
  ["µg->mg", 1 / 1000],
  ["g->mg", 1000],
  ["mg->g", 1 / 1000],
  ["g->µg", 1_000_000],
  ["µg->g", 1 / 1_000_000],
  ["kJ->kcal", 1 / 4.184],
  ["kcal->kJ", 4.184],
]);

const ES_SINGULAR_ENDINGS = ["shes", "ches", "sses", "xes", "toes"];

export class IngestDataError extends Error {
  constructor(message, diagnostics = []) {
    super(message);
    this.name = "IngestDataError";
    this.diagnostics = diagnostics;
  }
}

export const hasText = (value) => String(value ?? "").trim().length > 0;
export const isFiniteNumeric = (value) => hasText(value) && Number.isFinite(Number(value));
export const createDiagnostic = (code, record, reason, details = {}) => ({
  code, record, ...details, reason,
});
export const readCompressedJson = (filePath) =>
  JSON.parse(zlib.inflateSync(fs.readFileSync(filePath)).toString("utf8"));
export const compressJson = (value) => zlib.deflateSync(JSON.stringify(value), { level: 9 });

export function createCatalogMetadata({ version, totalFoods, chunkRanges, catalog, extra = {}, includeCatalog = true }) {
  const metadata = {
    version,
    totalFoods,
    ...extra,
    totalNutrientsCatalog: Object.keys(catalog.nutrients).length,
    chunkCount: chunkRanges.length,
    chunkRanges,
  };
  if (includeCatalog) Object.assign(metadata, catalog);
  return metadata;
}

export function collectRecordResults(items, transform, { reasonCode, getDetails } = {}) {
  const records = [];
  const diagnostics = [];
  items.forEach((item, index) => {
    try {
      records.push(transform(item, index));
    } catch (error) {
      diagnostics.push(createDiagnostic(
        reasonCode ?? "INGEST_RECORD_INVALID", index,
        error instanceof Error ? error.message : String(error),
        getDetails?.(item, index) ?? {},
      ));
    }
  });
  return { records, diagnostics };
}

function createCsvParserState() {
  return {
    records: [],
    errors: [],
    row: [],
    field: "",
    mode: "field",
    recordLine: 1,
    line: 1,
    rawRecord: "",
    malformedReason: "",
  };
}

function reportCsvRecordError(state, reason) {
  if (!state.malformedReason) state.malformedReason = reason;
}

function resetCsvRecordState(state) {
  state.row = [];
  state.field = "";
  state.rawRecord = "";
  state.malformedReason = "";
  state.recordLine = state.line;
  state.mode = "field";
}

function pushCsvRecord(state) {
  const isEmptyRecord = state.row.length === 0 && state.field === "";
  if (isEmptyRecord) {
    state.rawRecord = "";
    state.recordLine = state.line;
    state.mode = "field";
    return;
  }
  state.row.push(state.field);
  state.records.push({
    fields: state.row,
    line: state.recordLine,
    raw: state.rawRecord,
    error: state.malformedReason,
  });
  resetCsvRecordState(state);
}

function consumeEscapedQuote(state, source, index) {
  state.field += '"';
  state.rawRecord += source[++index];
  return index;
}

function consumeQuotedContent(state, source, index, char) {
  state.field += char;
  if (char === "\n") state.line++;
  const isCrLf = char === "\r" && source[index + 1] === "\n";
  if (isCrLf) {
    state.field += source[++index];
    state.rawRecord += source[index];
    state.line++;
  }
  return index;
}

function processQuotedChar(state, source, index, char) {
  if (char !== '"') return consumeQuotedContent(state, source, index, char);
  const isEscapedQuote = source[index + 1] === '"';
  if (isEscapedQuote) return consumeEscapedQuote(state, source, index);
  state.mode = "closed";
  return index;
}

function consumeCsvLineBreak(state, source, index, char) {
  const isCrLf = char === "\r" && source[index + 1] === "\n";
  if (isCrLf) state.rawRecord += source[++index];
  state.line++;
  pushCsvRecord(state);
  return index;
}

function processClosedChar(state, source, index, char) {
  if (char === ",") {
    state.row.push(state.field);
    state.field = "";
    state.mode = "field";
    return index;
  }
  const isLineBreak = char === "\n" || char === "\r";
  if (isLineBreak) return consumeCsvLineBreak(state, source, index, char);
  reportCsvRecordError(state, "Unexpected character after a closing quote.");
  state.field += char;
  state.mode = "field";
  return index;
}

function processUnquotedQuote(state, char) {
  if (state.field.length === 0) {
    state.mode = "quoted";
    return;
  }
  reportCsvRecordError(state, "Quote found inside an unquoted field.");
  state.field += char;
}

function processFieldChar(state, source, index, char) {
  if (char === '"') {
    processUnquotedQuote(state, char);
    return index;
  }
  if (char === ",") {
    state.row.push(state.field);
    state.field = "";
    return index;
  }
  const isLineBreak = char === "\n" || char === "\r";
  if (isLineBreak) return consumeCsvLineBreak(state, source, index, char);
  state.field += char;
  return index;
}

function processCsvChar(state, source, index) {
  const char = source[index];
  state.rawRecord += char;
  if (state.mode === "quoted") return processQuotedChar(state, source, index, char);
  if (state.mode === "closed") return processClosedChar(state, source, index, char);
  return processFieldChar(state, source, index, char);
}

function finalizeCsvParsing(state) {
  if (state.mode === "quoted") reportCsvRecordError(state, "Unterminated quoted field.");
  const hasPendingRecord = state.rawRecord || state.row.length > 0 || state.field.length > 0;
  if (hasPendingRecord) {
    state.row.push(state.field);
    state.records.push({
      fields: state.row,
      line: state.recordLine,
      raw: state.rawRecord,
      error: state.malformedReason,
    });
  }
}

function hasInvalidCsvHeader(headerRecord, hasEmptyHeader, duplicateHeader) {
  if (headerRecord.error) return true;
  if (hasEmptyHeader) return true;
  return Boolean(duplicateHeader);
}

function validateCsvHeader(headerRecord, errors) {
  const headers = headerRecord.fields;
  const duplicateHeader = headers.find((header, index) => headers.indexOf(header) !== index);
  const hasEmptyHeader = headers.some((header) => !hasText(header));
  if (hasInvalidCsvHeader(headerRecord, hasEmptyHeader, duplicateHeader)) {
    errors.push(createDiagnostic(
      "CSV_HEADER_INVALID",
      headerRecord.line,
      headerRecord.error || "CSV header contains an empty or duplicate column name.",
      { line: headerRecord.line, raw: headerRecord.raw },
    ));
  }
}

function appendCsvRecordError(errors, record) {
  if (record.error) {
    errors.push(createDiagnostic(
      "CSV_RECORD_MALFORMED",
      record.line,
      record.error,
      { line: record.line, raw: record.raw },
    ));
    return true;
  }
  return false;
}

function appendCsvColumnMismatch(errors, record, expectedCount) {
  if (record.fields.length !== expectedCount) {
    errors.push(createDiagnostic(
      "CSV_COLUMN_COUNT_MISMATCH",
      record.line,
      `Expected ${expectedCount} columns, received ${record.fields.length}.`,
      { line: record.line, raw: record.raw },
    ));
    return true;
  }
  return false;
}

function buildCsvRows(records, headers, errors) {
  const rows = [];
  for (const record of records) {
    if (appendCsvRecordError(errors, record)) continue;
    if (appendCsvColumnMismatch(errors, record, headers.length)) continue;
    rows.push(Object.fromEntries(headers.map((header, index) => [header, record.fields[index]])));
  }
  return rows;
}

export function parseCsv(text) {
  const source = String(text).replace(/^\uFEFF/, "");
  const state = createCsvParserState();
  let index = 0;
  while (index < source.length) {
    index = processCsvChar(state, source, index) + 1;
  }
  finalizeCsvParsing(state);
  if (state.records.length === 0) return { rows: [], errors: state.errors };
  const headerRecord = state.records.shift();
  if (!headerRecord) return { rows: [], errors: state.errors };
  validateCsvHeader(headerRecord, state.errors);
  const rows = buildCsvRows(state.records, headerRecord.fields, state.errors);
  return { rows, errors: state.errors };
}

export function parseCsvFile(filePath) {
  const result = parseCsv(fs.readFileSync(filePath, "utf8"));
  return {
    ...result,
    errors: result.errors.map((error) => ({ ...error, file: filePath })),
  };
}

function readNutrientRanksFromCsv(csvDir) {
  const filePath = path.join(csvDir, "nutrient_466ab9d0.csv");
  if (!fs.existsSync(filePath)) return null;
  const parsed = parseCsvFile(filePath);
  if (parsed.errors.length > 0) {
    throw new IngestDataError(
      "Nutrient-rank CSV contains malformed rows.",
      parsed.errors,
    );
  }
  return parsed.rows;
}

function collectNutrientRanks(rows) {
  const ranks = new Map();
  for (const row of rows) {
    if (isFiniteNumeric(row.id) && isFiniteNumeric(row.rank)) {
      ranks.set(Number(row.id), Number(row.rank));
    }
  }
  return ranks;
}

export function loadNutrientRanks(csvDirOrRows) {
  if (Array.isArray(csvDirOrRows)) return collectNutrientRanks(csvDirOrRows);
  const rows = readNutrientRanksFromCsv(csvDirOrRows);
  return rows ? collectNutrientRanks(rows) : new Map();
}

function isPositiveNumericValue(value) {
  if (typeof value !== "number") return false;
  if (!isFiniteNumeric(value)) return false;
  return value > 0;
}

export function roundNum(value, decimals = 2) {
  if (!isPositiveNumericValue(value)) return 0;
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  if (rounded > 0) return rounded;
  const significant = Number(value.toPrecision(2));
  return significant > 0 ? significant : value;
}

export function normalizeUnit(unitName) {
  const raw = String(unitName || "").trim();
  return UNIT_ALIASES.get(raw.toLowerCase()) ?? raw;
}

function findUnitConversion(source, target) {
  if (!target) return undefined;
  if (source === target) return undefined;
  return UNIT_CONVERSIONS.get(`${source}->${target}`);
}

export function convertAmountToTargetUnit(amount, fromUnit, toUnit) {
  if (!isPositiveNumericValue(amount)) return 0;
  const source = normalizeUnit(fromUnit);
  const target = normalizeUnit(toUnit);
  const factor = findUnitConversion(source, target);
  if (factor === undefined) return amount;
  return amount * factor;
}

function isIesPlural(word) {
  return word.endsWith("ies") && word.length > 4;
}

function isEsPlural(word) {
  if (!word.endsWith("es") || word.length <= 3) return false;
  return ES_SINGULAR_ENDINGS.some((ending) => word.endsWith(ending));
}

function isSimplePlural(word) {
  return word.endsWith("s") && !word.endsWith("ss") && word.length > 3;
}

export function singularize(word) {
  if (isIesPlural(word)) return `${word.slice(0, -3)}y`;
  if (isEsPlural(word)) return word.slice(0, -2);
  if (isSimplePlural(word)) return word.slice(0, -1);
  return word;
}

export function normalizeCanonicalName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^\w\s%]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map(singularize)
    .join(" ");
}

export function normalizePortionLabelForDedup(label) {
  return String(label || "")
    .replace(/\(\s*\d+(?:\.\d+)?\s*g\s*\)\s*$/i, "")
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function canonicalPortionDedupKey(label) {
  return normalizePortionLabelForDedup(label);
}

export function areDuplicatePortions(candidate, existing) {
  const candidateLabel = canonicalPortionDedupKey(candidate?.[3]);
  const existingLabel = canonicalPortionDedupKey(existing?.[3]);
  return (
    (candidateLabel !== "" && candidateLabel === existingLabel) ||
    Math.abs(Number(candidate?.[5]) - Number(existing?.[5])) <= 1
  );
}

export function writeQuarantineReport(filePath, diagnostics) {
  if (!diagnostics?.length) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const errors = diagnostics.map(({ code, record, reason, ...details }) =>
    createDiagnostic(
      code ?? "INGEST_VALIDATION_ERROR",
      record ?? details.line ?? null,
      reason ?? "Ingestion validation failed.",
      details,
    ),
  );
  fs.writeFileSync(filePath, `${JSON.stringify({ errors }, null, 2)}\n`);
}
