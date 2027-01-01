// migrate_database_compact: audit, normalize, deduplicate, and restructure records
// into the compact SQLite blueprint plus a zstd-compressed OTA bundle.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import zlib from "node:zlib";
import { pathToFileURL } from "node:url";
import { compareStrings } from "./textUtils.mjs";
import {
  insertEnvelope,
  openDatabase,
  upsertUsdaFood,
  validateCandidateIds,
} from "./db.mjs";
import {
  buildReviewEnvelope,
  recomputeValidationChecks,
} from "./envelope.mjs";
import { missingRequiredLocales, validateEnvelope } from "./schema.mjs";

export const DICT_META = { dict_id: "nufi-v22-zstd-dict", dict_version: 1 };

const BUNDLE_DICTIONARY = Buffer.from(
  [
    "canonical_key", "share_pct", "component_id", "locale_id", "translation_status",
    "cooking_method_tag", "rf_food_group", "rebalance_priority", "ui_bounds",
    "usda_mapping", "candidate_fdc_ids", "local_check_passed", "gap_flag",
    "main", "seasoning_or_fat", "verified", "machine_draft", "needs_review",
    "amount", "slot", "dataset", "flags", "raw_no_heat", "boiling", "simmering",
    "frying", "deep_frying", "baking", "roasting", "grilling", "stewing",
  ].join(" "),
);

export function normalizeName(value) {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function loadInputRecords(inputPath) {
  const resolved = path.resolve(inputPath);
  const stat = fs.statSync(resolved);
  const files = stat.isDirectory()
    ? fs.readdirSync(resolved).filter((file) => file.endsWith(".json")).sort(compareStrings).map((file) => path.join(resolved, file))
    : [resolved];
  const records = [];
  for (const file of files) {
    const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
    if (Array.isArray(parsed)) records.push(...parsed);
    else if (Array.isArray(parsed.items)) records.push(...parsed.items);
    else if (Array.isArray(parsed.records)) records.push(...parsed.records);
    else records.push(parsed);
  }
  return records.map((entry) =>
    entry && entry.record_type === "usda_food" ? entry : entry?.envelope ?? entry,
  );
}

function mergeAliasTranslations(target, source) {
  for (const locale of ["en", "ar"]) {
    const targetText = target.payload.translations[locale];
    const sourceText = source.payload.translations[locale];
    const aliases = new Set([...(targetText.aliases ?? [])]);
    if (sourceText.canonical_name && sourceText.canonical_name !== targetText.canonical_name) {
      aliases.add(sourceText.canonical_name);
    }
    for (const alias of sourceText.aliases ?? []) aliases.add(alias);
    targetText.aliases = [...aliases].filter(Boolean);
    if (!targetText.cooking_notes && sourceText.cooking_notes) {
      targetText.cooking_notes = sourceText.cooking_notes;
    }
  }
}

const isFullEnvelope = (envelope) =>
  envelope.mode !== "discover_catalog" && envelope.payload.components.length > 0;

const mergeDuplicateEnvelope = ({ envelope, kept, key, byKey, decisions }) => {
  const survivor = isFullEnvelope(envelope) && !isFullEnvelope(kept) ? envelope : kept;
  const merged = survivor === envelope ? kept : envelope;
  mergeAliasTranslations(survivor, merged);
  if (survivor !== kept) byKey.set(key, survivor);
  decisions.push({
    action: "merge_duplicate_key",
    kept: key,
    merged_from: merged.payload.id,
    reason: "same_canonical_key",
  });
};

const findNameMatchKey = (payload, byName) => {
  const enName = normalizeName(payload.translations?.en?.canonical_name);
  const arName = normalizeName(payload.translations?.ar?.canonical_name);
  const enMatch = enName ? byName.get(`en:${enName}`) : undefined;
  if (enMatch) return enMatch;
  return arName ? byName.get(`ar:${arName}`) : undefined;
};

const registerNameKeys = (payload, key, byName) => {
  const enName = normalizeName(payload.translations?.en?.canonical_name);
  const arName = normalizeName(payload.translations?.ar?.canonical_name);
  if (enName) byName.set(`en:${enName}`, key);
  if (arName) byName.set(`ar:${arName}`, key);
};

function deduplicateEnvelopes(envelopes) {
  const byKey = new Map();
  const byName = new Map();
  const decisions = [];
  for (const envelope of envelopes) {
    const key = envelope.payload.canonical_key;
    if (byKey.has(key)) {
      mergeDuplicateEnvelope({ envelope, kept: byKey.get(key), key, byKey, decisions });
      continue;
    }
    const existingKey = findNameMatchKey(envelope.payload, byName);
    if (existingKey && existingKey !== key) {
      mergeAliasTranslations(byKey.get(existingKey), envelope);
      decisions.push({ action: "merge_alias", kept: existingKey, merged: key, reason: "same_canonical_name" });
      continue;
    }
    byKey.set(key, envelope);
    registerNameKeys(envelope.payload, key, byName);
  }
  return { envelopes: [...byKey.values()], decisions };
}

const applyDedupeDecisions = (data, decisions) => {
  if (!data.audit.dedup_decisions?.length) return;
  data.audit.dedup_decisions = [...data.audit.dedup_decisions, ...decisions];
};

const missingLocalesForEnvelope = (data) => {
  if (data.mode === "discover_catalog") {
    return missingRequiredLocales({ ...data.payload, mode: "discover_catalog" });
  }
  return missingRequiredLocales(data.payload);
};

const markComponentNoLocalMatch = (mapping, component, reasons) => {
  mapping.local_check_passed = false;
  mapping.gap_flag = mapping.gap_flag ?? {
    reason: "no_verified_local_usda_match",
    affected_nutrients: [],
  };
  reasons.push(`component_without_local_usda_match:${component.canonical_key}`);
};

const checkAuditedComponent = (db, component, usdaCount, reasons) => {
  const mapping = component.usda_mapping;
  if (!usdaCount) {
    markComponentNoLocalMatch(mapping, component, reasons);
    return;
  }
  if (mapping.candidate_fdc_ids.length === 0) {
    markComponentNoLocalMatch(mapping, component, reasons);
    return;
  }
  const { accepted, rejected } = validateCandidateIds(db, mapping.candidate_fdc_ids);
  mapping.candidate_fdc_ids = accepted.map((entry) => entry.id);
  mapping.local_check_passed = accepted.length > 0 && rejected.length === 0;
  if (rejected.length > 0) reasons.push(`usda_candidate_rejected:${component.canonical_key}`);
  if (accepted.length === 0) {
    reasons.push(`component_without_local_usda_match:${component.canonical_key}`);
  }
};

const auditComponents = (db, data, reasons) => {
  const usdaCount = db.prepare("SELECT COUNT(*) AS c FROM usda_foods").get().c;
  for (const component of data.payload.components) {
    checkAuditedComponent(db, component, usdaCount, reasons);
  }
};

const applyMigrateMeta = (data, notes) => {
  data.audit.migration_meta = {
    ...(data.audit.migration_meta ?? {}),
    migrated_from: "legacy_payload",
    normalized_fields: ["share_pct", "batch_grams", "serving_units", "translations"],
    discrepancies: data.audit.migration_meta?.discrepancies ?? [],
  };
  notes.push("legacy record normalized to flat percentage schema");
};

const applyMissingSourcesCheck = (checks, data) => {
  if (checks.computed_status !== "ready_for_ingest") return;
  if (data.audit.sources.length > 0) return;
  if (data.mode === "discover_catalog") return;
  checks.review_reasons.push("missing_sources");
  checks.needs_human_review = true;
  checks.computed_status = "quarantine_review";
};

function auditEnvelope(db, envelope, decisions) {
  const validation = validateEnvelope(envelope);
  if (!validation.ok) {
    return {
      envelope: null,
      issues: validation.issues.map((issue) => `${issue.path}: ${issue.message}`),
      status: "quarantine_review",
    };
  }
  const data = validation.envelope;
  const reasons = [];
  const notes = [...(data.audit.validation_checks.notes ?? [])];
  applyDedupeDecisions(data, decisions);
  const missing = missingLocalesForEnvelope(data);
  data.audit.validation_checks.missing_required_locales = missing;
  for (const locale of missing) reasons.push(`missing_required_locale:${locale}`);
  auditComponents(db, data, reasons);
  if (data.mode === "migrate_existing") applyMigrateMeta(data, notes);
  const checks = recomputeValidationChecks(data, { reasons, missingLocales: missing, notes });
  applyMissingSourcesCheck(checks, data);
  return { envelope: data, issues: [], status: checks.computed_status };
}

const toBase64 = (value) => (value ? Buffer.from(value).toString("base64") : "");

function exportCompactTables(db) {
  const tables = {};
  tables.locales = db.prepare("SELECT * FROM locales ORDER BY locale_id").all();
  tables.usda_foods = db.prepare("SELECT * FROM usda_foods ORDER BY fdc_id").all().map((row) => ({
    ...row,
    nutrient_present_bitmask: toBase64(row.nutrient_present_bitmask),
    nutrients_sparse: toBase64(row.nutrients_sparse),
  }));
  tables.components = db.prepare("SELECT * FROM components ORDER BY component_int_id").all();
  tables.dishes = db.prepare("SELECT * FROM dishes ORDER BY dish_id").all();
  tables.dish_badge_dictionary = db.prepare("SELECT * FROM dish_badge_dictionary ORDER BY badge_code").all();
  tables.dish_badges = db.prepare("SELECT * FROM dish_badges ORDER BY dish_id").all();
  tables.dish_components = db.prepare("SELECT * FROM dish_components ORDER BY dish_component_id").all();
  tables.translations = db.prepare("SELECT * FROM translations ORDER BY translation_id").all();
  return tables;
}

export function writeCompactBundle(db, bundlePath) {
  const tables = exportCompactTables(db);
  const checksum_sha256 = createHash("sha256").update(JSON.stringify(tables)).digest("hex");
  const bundle = {
    schema_version: "2.2",
    dict_id: DICT_META.dict_id,
    dict_version: DICT_META.dict_version,
    checksum_sha256,
    generated_at: new Date().toISOString(),
    tables,
  };
  const jsonl = JSON.stringify(bundle);
  const compressed = zlib.zstdCompressSync(Buffer.from(jsonl, "utf8"), {
    dictionary: BUNDLE_DICTIONARY,
  });
  fs.mkdirSync(path.dirname(path.resolve(bundlePath)), { recursive: true });
  fs.writeFileSync(path.resolve(bundlePath), compressed);
  return {
    bytes: compressed.length,
    raw_bytes: Buffer.byteLength(jsonl),
    checksum_sha256,
    ...DICT_META,
  };
}

export function readCompactBundle(bundlePath) {
  const raw = zlib.zstdDecompressSync(fs.readFileSync(path.resolve(bundlePath)), {
    dictionary: BUNDLE_DICTIONARY,
  });
  return JSON.parse(raw.toString("utf8"));
}

const upsertUsdaRecords = (db, records, summary) => {
  db.exec("BEGIN");
  for (const record of records) {
    if (isUsdaFoodRecord(record)) {
      upsertUsdaFood(db, record);
      summary.usda_foods += 1;
    }
  }
  db.exec("COMMIT");
};

const isUsdaFoodRecord = (record) => record && record.record_type === "usda_food";

const isEnvelopeRecord = (record) =>
  Boolean(record) && record.record_type !== "usda_food" && Boolean(record.schema_version);

const insertSchemaInvalidStub = ({ db, envelope, audited, modelId, summary }) => {
  summary.schema_invalid += 1;
  const stub = buildReviewEnvelope({
    mode: envelope.mode === "discover_catalog" ? "discover_catalog" : "ingest_new",
    canonicalKey: envelope.payload?.canonical_key ?? "dish.unknown.invalid",
    status: "quarantine_review",
    reasons: ["schema_invalid"],
    notes: audited.issues.slice(0, 3),
    migrationMeta: { discrepancies: audited.issues },
    modelId,
  });
  insertEnvelope(db, stub);
  summary.quarantine_review += 1;
};

const findRelatedDecisions = (decisions, key) =>
  decisions.filter((decision) => decision.kept === key || decision.merged === key);

const processDedupedEnvelope = ({ db, envelope, decisions, summary, modelId }) => {
  const key = envelope.payload.canonical_key;
  const related = findRelatedDecisions(decisions, key);
  if (related.length && envelope.audit) {
    envelope.audit.dedup_decisions = [...(envelope.audit.dedup_decisions ?? []), ...related];
  }
  const audited = auditEnvelope(db, envelope, related);
  if (!audited.envelope) {
    insertSchemaInvalidStub({ db, envelope, audited, modelId, summary });
    return;
  }
  insertEnvelope(db, audited.envelope, {
    recordKind: audited.envelope.mode === "discover_catalog" ? "catalog" : "full",
  });
  summary[audited.status] += 1;
};

/**
 * Full compact migration: deduplicate, audit, then write SQLite + OTA bundle.
 */
export function migrateDatabaseCompact({ input, out, bundle, modelId = "migrate-compact" }) {
  const records = loadInputRecords(input);
  const db = openDatabase(out ?? ":memory:");
  const summary = {
    input_records: records.length,
    usda_foods: 0,
    envelopes: 0,
    ready_for_ingest: 0,
    quarantine_review: 0,
    awaiting_user_input: 0,
    dedup_decisions: [],
    schema_invalid: 0,
  };
  try {
    upsertUsdaRecords(db, records, summary);
    const envelopes = records.filter(isEnvelopeRecord);
    const { envelopes: deduped, decisions } = deduplicateEnvelopes(
      envelopes.filter((entry) => entry.payload?.canonical_key),
    );
    summary.envelopes = envelopes.length;
    summary.dedup_decisions = decisions;
    for (const envelope of deduped) {
      processDedupedEnvelope({ db, envelope, decisions, summary, modelId });
    }
    summary.bundle = bundle ? writeCompactBundle(db, bundle) : null;
    return summary;
  } finally {
    db.close();
  }
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[index + 1];
    if (next === undefined || next.startsWith("--")) args[key] = true;
    else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}

export function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (!args.input) {
    console.error(
      "Usage: node scripts/dishPipeline/migrateCompact.mjs --input <file-or-dir> --out <db.sqlite> [--bundle <path.zst>] [--report <report.json>]",
    );
    return 2;
  }
  const summary = migrateDatabaseCompact({
    input: args.input,
    out: typeof args.out === "string" ? args.out : ":memory:",
    bundle: typeof args.bundle === "string" ? args.bundle : null,
  });
  const json = JSON.stringify(summary, null, 2);
  if (typeof args.report === "string") fs.writeFileSync(path.resolve(args.report), `${json}\n`);
  else process.stdout.write(`${json}\n`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exit(main());
}
