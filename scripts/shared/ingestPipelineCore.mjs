import fs from "node:fs";
import path from "node:path";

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

export function parseCsv(text) {
  const source = String(text).replace(/^\uFEFF/, "");
  const records = [];
  const errors = [];
  let row = [];
  let field = "";
  let state = "field";
  let recordLine = 1;
  let line = 1;
  let rawRecord = "";
  let malformedReason = "";

  const recordError = (reason) => {
    if (!malformedReason) malformedReason = reason;
  };
  const pushRecord = () => {
    if (row.length === 0 && field === "") {
      rawRecord = "";
      recordLine = line;
      state = "field";
      return;
    }
    row.push(field);
    records.push({ fields: row, line: recordLine, raw: rawRecord, error: malformedReason });
    row = [];
    field = "";
    rawRecord = "";
    malformedReason = "";
    recordLine = line;
    state = "field";
  };

  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    rawRecord += char;

    if (state === "quoted") {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          rawRecord += source[++i];
        } else {
          state = "closed";
        }
      } else {
        field += char;
        if (char === "\n") line++;
        if (char === "\r" && source[i + 1] === "\n") {
          field += source[++i];
          rawRecord += source[i];
          line++;
        }
      }
      continue;
    }

    if (state === "closed") {
      if (char === ",") {
        row.push(field);
        field = "";
        state = "field";
      } else if (char === "\n" || char === "\r") {
        if (char === "\r" && source[i + 1] === "\n") {
          rawRecord += source[++i];
        }
        line++;
        pushRecord();
      } else {
        recordError("Unexpected character after a closing quote.");
        field += char;
        state = "field";
      }
      continue;
    }

    if (char === '"') {
      if (field.length === 0) state = "quoted";
      else {
        recordError("Quote found inside an unquoted field.");
        field += char;
      }
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") {
        rawRecord += source[++i];
      }
      line++;
      pushRecord();
    } else {
      field += char;
    }
  }

  if (state === "quoted") {
    recordError("Unterminated quoted field.");
  }
  if (rawRecord || row.length > 0 || field.length > 0) {
    row.push(field);
    records.push({ fields: row, line: recordLine, raw: rawRecord, error: malformedReason });
  }

  if (records.length === 0) return { rows: [], errors };
  const headerRecord = records.shift();
  const headers = headerRecord.fields;
  const duplicateHeader = headers.find((header, index) => headers.indexOf(header) !== index);
  if (headerRecord.error || headers.some((header) => !header.trim()) || duplicateHeader) {
    errors.push({
      line: headerRecord.line,
      raw: headerRecord.raw,
      reason: headerRecord.error || "CSV header contains an empty or duplicate column name.",
    });
  }

  const rows = [];
  for (const record of records) {
    if (record.error) {
      errors.push({ line: record.line, raw: record.raw, reason: record.error });
      continue;
    }
    if (record.fields.length !== headers.length) {
      errors.push({
        line: record.line,
        raw: record.raw,
        reason: `Expected ${headers.length} columns, received ${record.fields.length}.`,
      });
      continue;
    }
    rows.push(Object.fromEntries(headers.map((header, index) => [header, record.fields[index]])));
  }
  return { rows, errors };
}

export function parseCsvFile(filePath) {
  const result = parseCsv(fs.readFileSync(filePath, "utf8"));
  return {
    ...result,
    errors: result.errors.map((error) => ({ ...error, file: filePath })),
  };
}

export function loadNutrientRanks(csvDirOrRows) {
  let rows = csvDirOrRows;
  if (!Array.isArray(rows)) {
    const filePath = path.join(csvDirOrRows, "nutrient_466ab9d0.csv");
    if (!fs.existsSync(filePath)) return new Map();
    const parsed = parseCsvFile(filePath);
    if (parsed.errors.length > 0) {
      throw new IngestDataError(
        "Nutrient-rank CSV contains malformed rows.",
        parsed.errors,
      );
    }
    rows = parsed.rows;
  }
  const ranks = new Map();
  for (const row of rows) {
    const id = Number(row.id);
    const rank = Number(row.rank);
    if (Number.isFinite(id) && Number.isFinite(rank)) ranks.set(id, rank);
  }
  return ranks;
}

export function roundNum(value, decimals = 2) {
  if (!Number.isFinite(value) || value <= 0) return 0;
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

export function convertAmountToTargetUnit(amount, fromUnit, toUnit) {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const source = normalizeUnit(fromUnit);
  const target = normalizeUnit(toUnit);
  if (!target || source === target) return amount;
  const factor = UNIT_CONVERSIONS.get(`${source}->${target}`);
  return factor === undefined ? amount : amount * factor;
}

export function singularize(word) {
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (
    word.endsWith("es") &&
    word.length > 3 &&
    ES_SINGULAR_ENDINGS.some((ending) => word.endsWith(ending))
  ) {
    return word.slice(0, -2);
  }
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 3) {
    return word.slice(0, -1);
  }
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
  fs.writeFileSync(filePath, `${JSON.stringify({ errors: diagnostics }, null, 2)}\n`);
}
