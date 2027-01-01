// Normalized SQLite storage layer for the dish pipeline v2.2.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import {
  COMPONENT_FLAGS,
  DATASET_FLAGS,
  DISH_FLAGS,
  USDA_FLAGS,
  hasFlag,
  packSparseNutrients,
  setFlag,
  unpackSparseNutrients,
} from "./nutrients.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DDL_PATH = path.join(HERE, "ddl.sql");
export const DEFAULT_LOCALES = [
  { code: "en", required: 1 },
  { code: "ar", required: 1 },
];

export function applySchema(db) {
  db.exec(fs.readFileSync(DDL_PATH, "utf8"));
  const upsert = db.prepare(
    "INSERT INTO locales (locale_code, is_required) VALUES (?, ?) ON CONFLICT(locale_code) DO UPDATE SET is_required = excluded.is_required",
  );
  for (const locale of DEFAULT_LOCALES) upsert.run(locale.code, locale.required);
}

export function openDatabase(dbPath) {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  applySchema(db);
  return db;
}

export function localeId(db, code) {
  const row = db.prepare("SELECT locale_id FROM locales WHERE locale_code = ?").get(code);
  if (row) return row.locale_id;
  const info = db
    .prepare("INSERT INTO locales (locale_code, is_required) VALUES (?, 0)")
    .run(code);
  return Number(info.lastInsertRowid);
}

const upsertTranslation = (db) =>
  db.prepare(
    `INSERT INTO translations
       (entity_type, entity_key, locale_id, field, value, translation_status, is_primary)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(entity_type, entity_key, locale_id, field, value)
     DO UPDATE SET translation_status = excluded.translation_status,
                   is_primary = MAX(translations.is_primary, excluded.is_primary)`,
  );

export function writeTranslations(db, { entityType, entityKey, translations, notesField } = {}) {
  const stmt = upsertTranslation(db);
  for (const [locale, text] of Object.entries(translations ?? {})) {
    if (!text) continue;
    const id = localeId(db, locale);
    const status = text.translation_status ?? "verified";
    const name = text.canonical_name ?? text.name ?? text.label;
    if (name) stmt.run(entityType, entityKey, id, entityType === "dish" ? "canonical_name" : "name", name, status, 1);
    for (const alias of text.aliases ?? []) {
      stmt.run(entityType, entityKey, id, "alias", alias, status, 0);
    }
    if (notesField && text[notesField]) {
      stmt.run(entityType, entityKey, id, notesField, text[notesField], status, 0);
    }
  }
}

export function usdaFlagsFor(dataset, extra = {}) {
  let flags = DATASET_FLAGS[dataset] ?? 0;
  flags = setFlag(flags, USDA_FLAGS.VERIFIED_LOCAL);
  if (extra.hasPortion) flags = setFlag(flags, USDA_FLAGS.HAS_PORTION);
  if (extra.hasMissing) flags = setFlag(flags, USDA_FLAGS.HAS_MISSING_NUTRIENTS);
  if (extra.hasNutrients !== false) flags = setFlag(flags, USDA_FLAGS.HAS_NUTRIENTS);
  return flags;
}

/** Insert a local USDA food with sparse Missing != Zero nutrient storage. */
export function upsertUsdaFood(db, food) {
  const { slots, bitmask, packed } = packSparseNutrients(food.nutrients ?? []);
  const flags = usdaFlagsFor(food.dataset, food);
  db.prepare(
    `INSERT INTO usda_foods
       (fdc_id, dataset, canonical_key, description_en, description_ar, food_category_id,
        flags, nutrient_slots, nutrient_present_bitmask, nutrients_sparse)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(fdc_id) DO UPDATE SET
       dataset = excluded.dataset,
       canonical_key = excluded.canonical_key,
       description_en = excluded.description_en,
       description_ar = excluded.description_ar,
       food_category_id = excluded.food_category_id,
       flags = excluded.flags,
       nutrient_slots = excluded.nutrient_slots,
       nutrient_present_bitmask = excluded.nutrient_present_bitmask,
       nutrients_sparse = excluded.nutrients_sparse,
       updated_at = datetime('now')`,
  ).run(
    food.fdc_id,
    food.dataset,
    food.canonical_key ?? `usda.${food.fdc_id}`,
    food.description_en ?? "",
    food.description_ar ?? null,
    food.food_category_id ?? null,
    flags,
    slots,
    bitmask,
    packed,
  );
}

export function readUsdaFood(db, fdcId) {
  const row = db.prepare("SELECT * FROM usda_foods WHERE fdc_id = ?").get(fdcId);
  if (!row) return null;
  const nutrients = unpackSparseNutrients(
    row.nutrient_present_bitmask,
    row.nutrients_sparse,
  );
  return { ...row, nutrients };
}

/**
 * Validate candidate FDC IDs against local USDA rows.
 * Unknown IDs and Branded datasets are rejected.
 */
export function validateCandidateIds(db, ids = []) {
  const stmt = db.prepare("SELECT fdc_id, dataset FROM usda_foods WHERE fdc_id = ?");
  const accepted = [];
  const rejected = [];
  for (const id of ids) {
    const row = stmt.get(id);
    if (!row) rejected.push({ id, reason: "not_found_local" });
    else if (!(row.dataset in DATASET_FLAGS)) rejected.push({ id, reason: "branded_or_unknown_dataset" });
    else accepted.push({ id, dataset: row.dataset });
  }
  return { accepted, rejected };
}

const flagsForChecks = (bits, checks) =>
  checks.reduce((flags, isSet, index) => (isSet ? setFlag(flags, bits[index]) : flags), 0);

const componentFlagChecks = (item) => [
  Boolean(item.usda_mapping?.is_frying_oil_absorbed),
  Boolean(item.fat_drain_applied),
  Boolean(item.usda_mapping?.local_check_passed),
  Number(item.refuse_pct_excluded) > 0,
  Boolean(item.usda_mapping?.gap_flag),
  item.usda_mapping?.lookup_source === "external_reference",
];

const COMPONENT_FLAG_BITS = [
  COMPONENT_FLAGS.ABSORBED_FRYING_OIL,
  COMPONENT_FLAGS.FAT_DRAIN_APPLIED,
  COMPONENT_FLAGS.LOCAL_CHECK_PASSED,
  COMPONENT_FLAGS.REFUSE_EXCLUDED,
  COMPONENT_FLAGS.GAP_FLAG_PRESENT,
  COMPONENT_FLAGS.EXTERNAL_EVIDENCE,
];

const componentFlagsFor = (item) =>
  flagsForChecks(COMPONENT_FLAG_BITS, componentFlagChecks(item));

const dishFlagChecks = (envelope) => {
  const payload = envelope.payload;
  const status = envelope.audit.validation_checks.computed_status;
  const components = payload.components ?? [];
  const catalogOnly =
    envelope.mode === "discover_catalog" || components.length === 0;
  return [
    components.length > 0,
    Number(payload.batch?.raw_or_input_batch_grams) > 0,
    !envelope.audit.validation_checks.missing_required_locales?.length,
    status === "awaiting_user_input",
    status === "quarantine_review",
    catalogOnly,
    (envelope.audit.sources ?? []).length > 0,
  ];
};

const DISH_FLAG_BITS = [
  DISH_FLAGS.HAS_COMPONENTS,
  DISH_FLAGS.HAS_BATCH,
  DISH_FLAGS.REQUIRED_LOCALES_COMPLETE,
  DISH_FLAGS.AWAITING_USER_INPUT,
  DISH_FLAGS.QUARANTINE_REVIEW,
  DISH_FLAGS.CATALOG_ONLY,
  DISH_FLAGS.VERIFIED_SOURCES,
];

export function dishFlagsFor(envelope) {
  return flagsForChecks(DISH_FLAG_BITS, dishFlagChecks(envelope));
}

const UPSERT_DISH_SQL = `INSERT INTO dishes
    (canonical_key, slug, dish_family_key, variant_of, dish_type, record_kind, regions_json,
     boiling_water_excluded, required_locales_json, optional_locales_json,
     raw_or_input_batch_grams, cooked_batch_grams, default_serving_grams, dominant_yield_type,
     serving_units_json, decomposed_sub_recipes_json, schema_version, flags, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
  ON CONFLICT(canonical_key) DO UPDATE SET
    slug = excluded.slug, dish_family_key = excluded.dish_family_key,
    variant_of = excluded.variant_of, dish_type = excluded.dish_type,
    record_kind = CASE WHEN excluded.record_kind = 'full' THEN 'full' ELSE dishes.record_kind END,
    regions_json = excluded.regions_json,
    boiling_water_excluded = excluded.boiling_water_excluded,
    required_locales_json = excluded.required_locales_json,
    optional_locales_json = excluded.optional_locales_json,
    raw_or_input_batch_grams = excluded.raw_or_input_batch_grams,
    cooked_batch_grams = excluded.cooked_batch_grams,
    default_serving_grams = excluded.default_serving_grams,
    dominant_yield_type = excluded.dominant_yield_type,
    serving_units_json = excluded.serving_units_json,
    decomposed_sub_recipes_json = excluded.decomposed_sub_recipes_json,
    flags = excluded.flags, updated_at = datetime('now')`;

export function upsertDishRow(db, envelope, { recordKind } = {}) {
  const payload = envelope.payload;
  const isCatalog =
    recordKind === "catalog" ||
    envelope.mode === "discover_catalog" ||
    !payload.components.length;
  const batch = payload.batch ?? {};
  db.prepare(UPSERT_DISH_SQL).run(
    payload.canonical_key,
    payload.id || payload.canonical_key,
    payload.dish_family_key || null,
    payload.variant_of ?? null,
    payload.dish_type,
    isCatalog ? "catalog" : "full",
    JSON.stringify(payload.regions ?? []),
    payload.boiling_water_excluded ? 1 : 0,
    JSON.stringify(payload.required_locales ?? ["en", "ar"]),
    JSON.stringify(payload.optional_locales ?? []),
    isCatalog ? null : batch.raw_or_input_batch_grams ?? null,
    isCatalog ? null : batch.cooked_batch_grams ?? null,
    batch.default_serving_grams ?? null,
    batch.dominant_yield_type ?? null,
    JSON.stringify(batch.serving_units ?? []),
    JSON.stringify(payload.decomposed_sub_recipes ?? []),
    envelope.schema_version,
    dishFlagsFor(envelope),
  );
  const row = db.prepare("SELECT dish_id FROM dishes WHERE canonical_key = ?").get(payload.canonical_key);
  return row.dish_id;
}

const COMPONENT_OVERRIDE_KEYS = [
  "ui_bounds",
  "rebalance_policy",
  "cooking_method_tag",
  "rf_food_group",
  "refuse_pct_excluded",
  "fat_drain_applied",
  "usda_mapping",
];

const buildComponentOverrides = (item) => {
  const overrides = {};
  for (const key of COMPONENT_OVERRIDE_KEYS) {
    if (key === "cooking_method_tag" || key === "rf_food_group") continue;
    if (item[key] !== undefined) overrides[key] = item[key];
  }
  return overrides;
};

const writeGapReasonForLocale = (db, item, locale, text) => {
  const gap = item.usda_mapping?.gap_flag;
  if (!gap?.reason) return;
  upsertTranslation(db).run(
    "component",
    item.canonical_key,
    localeId(db, locale),
    "gap_reason",
    gap.reason,
    text.translation_status ?? "verified",
    0,
  );
};

const writeComponentGapReasons = (db, item) => {
  for (const [locale, text] of Object.entries(item.translations ?? {})) {
    writeGapReasonForLocale(db, item, locale, text);
  }
};

export function upsertComponents(db, dishId, payload) {
  db.prepare("DELETE FROM dish_components WHERE dish_id = ?").run(dishId);
  const insertComponent = db.prepare(
    `INSERT INTO components (canonical_key, default_role, default_cooking_method_tag, default_rf_food_group)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(canonical_key) DO UPDATE SET
       default_role = excluded.default_role,
       default_cooking_method_tag = excluded.default_cooking_method_tag,
       default_rf_food_group = excluded.default_rf_food_group`,
  );
  const lookupComponent = db.prepare("SELECT component_int_id FROM components WHERE canonical_key = ?");
  const insertLink = db.prepare(
    `INSERT INTO dish_components
       (dish_id, component_id, component_slug, canonical_key, position, role, lock_by_default,
        share_pct, batch_grams, overrides_json, flags)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  (payload.components ?? []).forEach((item, index) => {
    insertComponent.run(
      item.canonical_key,
      item.role,
      item.cooking_method_tag,
      item.rf_food_group,
    );
    const componentId = lookupComponent.get(item.canonical_key).component_int_id;
    insertLink.run(
      dishId,
      componentId,
      item.component_id,
      item.canonical_key,
      index,
      item.role,
      item.lock_by_default ? 1 : 0,
      item.share_pct,
      item.batch_grams,
      JSON.stringify(buildComponentOverrides(item)),
      componentFlagsFor(item),
    );
    writeTranslations(db, {
      entityType: "component",
      entityKey: item.canonical_key,
      translations: item.translations,
    });
    writeComponentGapReasons(db, item);
  });
}

export function writeServingUnitTranslations(db, payload) {
  for (const unit of payload.batch?.serving_units ?? []) {
    const stmt = upsertTranslation(db);
    for (const [locale, text] of Object.entries(unit.translations ?? {})) {
      if (text?.label) stmt.run("serving_unit", unit.unit_key, localeId(db, locale), "label", text.label, "verified", 1);
    }
  }
}

export function hashEnvelope(envelope) {
  const stable = JSON.stringify(envelope, (_key, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
      : value,
  );
  return createHash("sha256").update(stable).digest("hex");
}

export function writeAuditRow(db, envelope, { dishId = null, recordKind = null } = {}) {
  const audit = envelope.audit;
  const status = audit.validation_checks.computed_status;
  db.prepare(
    `INSERT INTO ingestion_audit
       (dish_id, canonical_key, schema_version, mode, envelope_hash, status, blocking_question,
        run_meta_json, sources_json, resource_usage_json, validation_json, migration_meta_json,
        payload_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(envelope_hash, status) DO UPDATE SET
       validation_json = excluded.validation_json,
       dish_id = COALESCE(excluded.dish_id, ingestion_audit.dish_id)`,
  ).run(
    dishId,
    envelope.payload.canonical_key || null,
    envelope.schema_version,
    envelope.mode,
    hashEnvelope(envelope),
    status,
    audit.blocking_question ?? null,
    JSON.stringify({ ...audit.run_meta, record_kind: recordKind ?? null }),
    JSON.stringify(audit.sources ?? []),
    JSON.stringify(audit.resource_usage ?? {}),
    JSON.stringify(audit.validation_checks ?? {}),
    audit.migration_meta ? JSON.stringify(audit.migration_meta) : null,
    JSON.stringify(envelope),
  );
}

export function enqueueReview(db, envelope, { queueKey, reasonCode } = {}) {
  const checks = envelope.audit.validation_checks;
  const canonicalKey = envelope.payload?.canonical_key || null;
  const key = queueKey || canonicalKey || checks?.review_reasons?.[0] || hashEnvelope(envelope);
  db.prepare(
    `INSERT INTO review_queue
       (queue_key, dish_id, canonical_key, reason_code, question, review_reasons_json, payload_json)
     VALUES (?, (SELECT dish_id FROM dishes WHERE canonical_key = ?), ?, ?, ?, ?, ?)
     ON CONFLICT(queue_key) DO UPDATE SET
       reason_code = excluded.reason_code,
       question = excluded.question,
       review_reasons_json = excluded.review_reasons_json,
       payload_json = excluded.payload_json,
       attempts = review_queue.attempts + 1,
       status = 'pending',
       updated_at = datetime('now')`,
  ).run(
    key,
    canonicalKey,
    canonicalKey,
    reasonCode ?? (checks.computed_status === "awaiting_user_input" ? "awaiting_user_input" : "quarantine_review"),
    envelope.audit.blocking_question ?? null,
    JSON.stringify(checks.review_reasons ?? []),
    JSON.stringify(envelope),
  );
}

/**
 * Persist a validated envelope in one transaction:
 * dishes + dish_components + translations + isolated audit row.
 * Items that are awaiting_user_input or quarantine_review also enter review_queue.
 */
export function insertEnvelope(db, envelope, { recordKind = null } = {}) {
  const status = envelope.audit.validation_checks.computed_status;
  db.exec("BEGIN");
  try {
    upsertDishRow(db, envelope, { recordKind });
    const dishId = db
      .prepare("SELECT dish_id FROM dishes WHERE canonical_key = ?")
      .get(envelope.payload.canonical_key)?.dish_id ?? null;
    if (envelope.payload.components?.length) upsertComponents(db, dishId, envelope.payload);
    writeTranslations(db, {
      entityType: "dish",
      entityKey: envelope.payload.canonical_key,
      translations: envelope.payload.translations,
      notesField: "cooking_notes",
    });
    writeServingUnitTranslations(db, envelope.payload);
    for (const entry of envelope.payload.catalog_entries ?? []) {
      writeTranslations(db, {
        entityType: "catalog",
        entityKey: entry.canonical_key,
        translations: entry.translations,
        notesField: "cooking_notes",
      });
    }
    writeAuditRow(db, envelope, { dishId, recordKind });
    if (status === "awaiting_user_input" || status === "quarantine_review") {
      enqueueReview(db, envelope);
    }
    db.exec("COMMIT");
    return { dishId, status };
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function listPendingReview(db) {
  return db
    .prepare(
      `SELECT review_id, queue_key, canonical_key, reason_code, question, review_reasons_json,
              attempts, created_at
         FROM review_queue WHERE status = 'pending' ORDER BY review_id`,
    )
    .all()
    .map((row) => ({ ...row, review_reasons: JSON.parse(row.review_reasons_json) }));
}

export { hasFlag };
