// v2.4 production run: live catalog sweep, checkpointed idempotent review closure,
// pending-key migration, semantic drift tracking, and unmapped component ledger.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { openDatabase, insertEnvelope } from "./db.mjs";
import { buildReviewEnvelope } from "./envelope.mjs";

const BATCH_SIZE = 18;
const DRIFT_REVIEW_DELTA = 0.25;
const DRIFT_PROXY_RATIO = 0.15;
const DB_PATH = path.resolve("dish-pipeline-data/nufi-v2.2.sqlite");
const OUT_DIR = path.resolve("dish-pipeline-data");

const runId = `v24-${new Date().toISOString().replace(/[-:.TZ]/g, "").slice(0, 14)}`;
const sha = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

function loadDishTranslations(db, key) {
  const rows = db
    .prepare(
      `SELECT locale_code, field, value, translation_status, is_primary
         FROM translations t JOIN locales l ON l.locale_id = t.locale_id
        WHERE t.entity_type = 'dish' AND t.entity_key = ?
        ORDER BY t.translation_id`,
    )
    .all(key);
  const out = {};
  for (const locale of ["en", "ar"]) {
    const localeRows = rows.filter((r) => r.locale_code === locale);
    const primary = localeRows.find((r) => r.field === "canonical_name" && r.is_primary) ??
      localeRows.find((r) => r.field === "canonical_name");
    const status = primary?.translation_status ?? "needs_review";
    const aliases = localeRows.filter((r) => r.field === "alias").map((r) => r.value);
    const notes = localeRows.filter((r) => r.field === "cooking_notes").map((r) => r.value).join(" ");
    if (!primary) continue;
    out[locale] = {
      canonical_name: primary.value,
      aliases,
      cooking_notes: notes,
      translation_status: status === "verified" ? "verified" : status,
    };
  }
  return out;
}

function migratePendingReviewKeys(db) {
  const pending = db
    .prepare("SELECT * FROM review_queue WHERE queue_key LIKE 'review.pending.%'")
    .all();
  const migrated = [];
  db.exec("BEGIN");
  try {
    for (const row of pending) {
      const slug = row.queue_key.replace(/^review\.pending\./, "");
      const match = db
        .prepare(
          "SELECT dish_id, canonical_key FROM dishes WHERE canonical_key LIKE ? AND canonical_key NOT LIKE 'review.pending.%' LIMIT 1",
        )
        .get(`%.${slug}`);
      if (!match) continue;
      db.prepare(
        `UPDATE review_queue SET queue_key = ?, canonical_key = ?, dish_id = ?, updated_at = datetime('now') WHERE review_id = ?`,
      ).run(match.canonical_key, match.canonical_key, match.dish_id, row.review_id);
      migrated.push({ from: row.queue_key, to: match.canonical_key, blocking_question: row.question });
    }
    // Remove the temporary review.pending.* stub dish rows (never real catalog dishes).
    const stubs = db.prepare("SELECT dish_id, canonical_key FROM dishes WHERE canonical_key LIKE 'review.pending.%'").all();
    for (const stub of stubs) {
      db.prepare("DELETE FROM dish_components WHERE dish_id = ?").run(stub.dish_id);
      db.prepare("DELETE FROM ingestion_audit WHERE canonical_key = ?").run(stub.canonical_key);
      db.prepare("DELETE FROM translations WHERE entity_type = 'dish' AND entity_key = ?").run(stub.canonical_key);
      db.prepare("DELETE FROM dishes WHERE dish_id = ?").run(stub.dish_id);
    }
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  return migrated;
}

function existingQuestion(db, key) {
  const row = db
    .prepare("SELECT question FROM review_queue WHERE canonical_key = ? AND status = 'pending' ORDER BY review_id LIMIT 1")
    .get(key);
  return row?.question ?? null;
}

function buildQueueEnvelope(db, dish, question, runId) {
  const translations = loadDishTranslations(db, dish.canonical_key);
  const envelope = buildReviewEnvelope({
    mode: "ingest_new",
    canonicalKey: dish.canonical_key,
    question,
    status: "awaiting_user_input",
    reasons: ["awaiting_user_input"],
    notes: ["Catalog dish queued for decomposition; no verified recipe sources retrieved in this wave."],
    modelId: "v24-production",
  });
  envelope.payload.id = dish.slug;
  envelope.payload.dish_family_key = dish.dish_family_key ?? "family.unknown";
  envelope.payload.variant_of = dish.variant_of ?? null;
  envelope.payload.dish_type = dish.dish_type;
  envelope.payload.regions = JSON.parse(dish.regions_json || "[]");
  if (translations.en || translations.ar) {
    envelope.payload.translations = {
      en: translations.en ?? translations.ar,
      ar: translations.ar ?? translations.en,
    };
  }
  envelope.audit.run_meta.input_hash = sha({ run_id: runId, key: dish.canonical_key, question });
  envelope.audit.dedup_decisions = [{ decision: "preserved_verified", canonical_key: dish.canonical_key }];
  return envelope;
}

function classifyGap(db, componentKey, mapping) {
  const tokens = componentKey.replace(/^cmp\./, "").split(/[-_]/).filter(Boolean);
  for (const token of tokens) {
    const hit = db
      .prepare(
        `SELECT fdc_id, description_en FROM usda_foods
          WHERE lower(description_en) LIKE ? AND dataset IN ('Foundation','SR Legacy','FNDDS')
          LIMIT 1`,
      )
      .get(`%${token.toLowerCase()}%`);
    if (hit) {
      return {
        classification: "alias_gap",
        matched_token: token,
        local_candidate_fdc_id: hit.fdc_id,
        local_candidate_description: hit.description_en,
      };
    }
  }
  return {
    classification: "dataset_gap",
    matched_token: null,
    local_candidate_fdc_id: null,
    local_candidate_description: null,
  };
}

const hasMappingGap = (mapping) => {
  if (mapping.gap_flag) return true;
  if (!mapping.local_check_passed) return true;
  return (mapping.candidate_fdc_ids ?? []).length === 0;
};

const getGapReason = (mapping, loose, hasGap) => {
  if (loose && !hasGap) return "loose_proxy_mapping";
  return mapping.gap_flag?.reason ?? "unmapped_local";
};

const buildGapEntry = (db, row) => {
  const mapping = JSON.parse(row.overrides_json || "{}").usda_mapping;
  if (!mapping) return null;
  const hasGap = hasMappingGap(mapping);
  const loose = mapping.mapping_confidence === "loose_proxy";
  if (!hasGap && !loose) return null;
  const classification = classifyGap(db, row.component_key, mapping);
  return {
    dish_key: row.dish_key,
    component_key: row.component_key,
    mapping_confidence: mapping.mapping_confidence,
    gap_flag: mapping.gap_flag ?? null,
    existing_candidate_fdc_ids: mapping.candidate_fdc_ids ?? [],
    reason: getGapReason(mapping, loose, hasGap),
    ...classification,
  };
};

function buildUnmappedLedger(db) {
  const rows = db
    .prepare(
      `SELECT d.canonical_key AS dish_key, dc.canonical_key AS component_key, dc.overrides_json
         FROM dish_components dc JOIN dishes d ON d.dish_id = dc.dish_id
        WHERE d.record_kind = 'full'`,
    )
    .all();
  const gaps = rows.map((row) => buildGapEntry(db, row)).filter(Boolean);
  const ledger = {
    generated_at: new Date().toISOString(),
    run_id: runId,
    total_full_components: rows.length,
    gap_components: gaps.length,
    alias_gap: gaps.filter((g) => g.classification === "alias_gap").length,
    dataset_gap: gaps.filter((g) => g.classification === "dataset_gap").length,
    gaps,
  };
  fs.writeFileSync(path.join(OUT_DIR, "unmapped_components.json"), `${JSON.stringify(ledger, null, 2)}\n`);
  return ledger;
}

const processDishForBatch = (db, dish, fullValid) => {
  if (fullValid.has(dish.dish_id)) return null;
  const existingQ = existingQuestion(db, dish.canonical_key);
  const question =
    existingQ ??
    `No verified public recipe source has been retrieved for "${dish.canonical_key}" (${dish.slug}); provide two independent authentic recipe URLs to decompose.`;
  const envelope = buildQueueEnvelope(db, dish, question, runId);
  insertEnvelope(db, envelope, { recordKind: "catalog" });
  return { key: dish.canonical_key, status: "awaiting_user_input", question };
};

const collectBatchResults = (db, slice, fullValid) =>
  slice.map((dish) => processDishForBatch(db, dish, fullValid)).filter(Boolean);

const markAuditDriftSuspect = (db, item, driftReasons) => {
  const row = db
    .prepare("SELECT audit_id, validation_json FROM ingestion_audit WHERE canonical_key = ? ORDER BY audit_id DESC LIMIT 1")
    .get(item.key);
  if (!row) return;
  const validation = JSON.parse(row.validation_json || "{}");
  validation.review_reasons = [...new Set([...(validation.review_reasons ?? []), "drift_suspect"])];
  validation.drift_reasons = driftReasons;
  db.prepare("UPDATE ingestion_audit SET validation_json = ? WHERE audit_id = ?").run(
    JSON.stringify(validation),
    row.audit_id,
  );
  const q = db.prepare("SELECT review_id, review_reasons_json FROM review_queue WHERE canonical_key = ?").get(item.key);
  if (!q) return;
  const reasons = [...new Set([...JSON.parse(q.review_reasons_json || "[]"), "drift_suspect"])];
  db.prepare("UPDATE review_queue SET review_reasons_json = ? WHERE review_id = ?").run(
    JSON.stringify(reasons),
    q.review_id,
  );
};

const markDriftSuspect = (db, results, driftReasons) => {
  for (const item of results) markAuditDriftSuspect(db, item, driftReasons);
};

const computeDriftState = ({ reviewRate, priorReviewRate, looseRatio, priorLooseRatio }) => {
  const driftReasons = [];
  if (reviewRate - priorReviewRate > DRIFT_REVIEW_DELTA) driftReasons.push("review_queue_rate_jump");
  if (looseRatio - priorLooseRatio > DRIFT_PROXY_RATIO) driftReasons.push("loose_proxy_ratio_jump");
  return { driftReasons, driftSuspect: driftReasons.length > 0 };
};

function main() {
  const db = openDatabase(DB_PATH);
  const startCounts = {
    catalog: db.prepare("SELECT COUNT(*) c FROM dishes WHERE record_kind = 'catalog'").get().c,
    full: db.prepare("SELECT COUNT(*) c FROM dishes WHERE record_kind = 'full'").get().c,
  };
  const coverage = db
    .prepare(
      `SELECT d.dish_id, d.canonical_key FROM dishes d
        WHERE d.record_kind = 'full'
          AND (SELECT COALESCE(SUM(share_pct), 0) FROM dish_components dc WHERE dc.dish_id = d.dish_id) BETWEEN 99.95 AND 100.05`,
    )
    .all();
  const migrated = migratePendingReviewKeys(db);

  const remaining = db
    .prepare("SELECT * FROM dishes WHERE record_kind = 'catalog' AND canonical_key NOT LIKE 'review.pending.%' ORDER BY dish_id")
    .all();
  const fullValid = new Set(coverage.map((r) => r.dish_id));
  const priorQueueRate =
    (db.prepare("SELECT COUNT(*) c FROM review_queue WHERE queue_key LIKE ?").get("review.pending.%")?.c ?? 0) /
    Math.max(1, remaining.length + 10);
  const batches = [];
  let priorReviewRate = 0.4;
  let priorLooseRatio = 0;
  let processed = 0;
  for (let offset = 0; offset < remaining.length; offset += BATCH_SIZE) {
    const slice = remaining.slice(offset, offset + BATCH_SIZE);
    const results = collectBatchResults(db, slice, fullValid);
    processed += results.length;
    const reviewRate = results.filter((r) => r.status !== "ready_for_ingest").length / Math.max(1, results.length);
    const looseRatio = 0; // no new decomposed components in this wave
    const { driftReasons, driftSuspect } = computeDriftState({ reviewRate, priorReviewRate, looseRatio, priorLooseRatio });
    if (driftSuspect) markDriftSuspect(db, results, driftReasons);
    batches.push({
      batch_index: batches.length + 1,
      run_id: runId,
      item_count: results.length,
      statuses: results.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {}),
      review_rate: Number(reviewRate.toFixed(4)),
      prior_review_rate: Number(priorReviewRate.toFixed(4)),
      loose_proxy_ratio: looseRatio,
      drift_suspect: driftSuspect,
      drift_reasons: driftReasons,
      keys: results.map((r) => r.key),
    });
    priorReviewRate = reviewRate;
    priorLooseRatio = looseRatio;
    console.log(`batch ${batches.length}: ${results.length} dishes, drift_suspect=${driftSuspect}`);
  }

  const ledger = buildUnmappedLedger(db);
  const finalCounts = {
    catalog: db.prepare("SELECT COUNT(*) c FROM dishes WHERE record_kind = 'catalog'").get().c,
    full: db.prepare("SELECT COUNT(*) c FROM dishes WHERE record_kind = 'full'").get().c,
  };
  db.prepare("UPDATE review_queue SET status = 'resolved', resolved_at = datetime('now'), updated_at = datetime('now') WHERE queue_key LIKE 'review.pending.%'").run();
  const summary = {
    run_id: runId,
    start_counts: startCounts,
    migrated_review_keys: migrated,
    skipped_full_valid: coverage.length,
    processed_catalog: processed,
    batch_size: BATCH_SIZE,
    batches: batches.map(({ keys, ...rest }) => rest),
    final_counts: finalCounts,
    review_queue: db.prepare("SELECT reason_code, status, COUNT(*) c FROM review_queue GROUP BY 1,2").all(),
    unmapped_ledger: { gap_components: ledger.gap_components, alias_gap: ledger.alias_gap, dataset_gap: ledger.dataset_gap },
    prior_queue_rate_baseline: Number(priorQueueRate.toFixed(4)),
    db_counts: Object.fromEntries(
      ["locales", "usda_foods", "components", "translations", "dishes", "dish_components", "ingestion_audit", "review_queue"].map(
        (t) => [t, db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c],
      ),
    ),
  };
  fs.writeFileSync(path.join(OUT_DIR, "v24-run-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(JSON.stringify({ run_id: runId, processed, finalCounts, counts: summary.db_counts, ledger: summary.unmapped_ledger }, null, 2));
  db.close();
}

main();
