// v2.5 Phase 4: review queue reasons, gap ledger, bundle rebuild, summary.
import fs from "node:fs";
import path from "node:path";
import { openDatabase } from "./db.mjs";
import { writeCompactBundle, DICT_META } from "./migrateCompact.mjs";

const OUT = path.resolve("dish-pipeline-data");
const db = openDatabase(path.join(OUT, "nufi-v2.2.sqlite"));
const gate = JSON.parse(fs.readFileSync(path.join(OUT, "v25-semantic-gate.json"), "utf8"));
const r25 = JSON.parse(fs.readFileSync(path.join(OUT, "v25/retrieval-results.json"), "utf8"));
const ret25 = new Map(r25.map((r) => [r.canonical_key, r]));
const mapReason = { sources_retrieved: "retrieved-not-decomposed", single_source_only: "single-source-only", no_public_source_found: "no-public-source-found" };

const pending = db.prepare("SELECT review_id, canonical_key, question, review_reasons_json FROM review_queue WHERE status='pending'").all();
const reasonCounts = {};
for (const row of pending) {
  const g = gate.outcomes?.[row.canonical_key];
  const r = ret25.get(row.canonical_key);
  let reason;
  if (g?.outcome === "rejected") reason = g.reason;
  else if (g?.outcome === "retrieved-not-decomposed") reason = "retrieved-not-decomposed";
  else if (r) reason = mapReason[r.reason] ?? "no-public-source-found";
  else {
    const old = JSON.parse(row.review_reasons_json || "[]");
    reason = ["single-source-only", "no-public-source-found", "mapping-gap", "insufficient-text", "missing-second-source", "retrieved-not-decomposed"].find((x) => old.includes(x)) ?? "awaiting_user_input";
  }
  reasonCounts[reason] = (reasonCounts[reason] ?? 0) + 1;
  const reasons = [...new Set(["awaiting_user_input", reason])];
  const usable = r ? r.pages.filter((p) => p.ok && p.ingredients >= 4 && p.semantic_gate === "passed").map((p) => p.url) : [];
  let question;
  if (reason === "missing-second-source") question = `Semantic title gate rejected unmatched/outlier pages; only one valid source remains. Provide a second independent authentic source.`;
  else if (reason === "insufficient-text") question = `Semantic title gate rejected all retrieved pages as regional/title mismatches (insufficient valid recipe text). Provide authentic sources.`;
  else if (reason === "mapping-gap") question = `Recipe evidence exists but a required component is absent from local USDA Foundation/SR Legacy/FNDDS tables (dataset gap). Provide mapping decision or ingredient substitute.`;
  else if (reason === "retrieved-not-decomposed") question = `Two or more valid pages retrieved (${usable.slice(0, 2).join(", ") || "see v2.5 retrieval log"}); local decomposition pending next wave.`;
  else if (reason === "single-source-only") question = `Only one authentic public recipe source verified; dish variance is medium/high or ratios are incomplete, so it stays awaiting a second independent source.`;
  else if (reason === "no-public-source-found") question = `No authentic public recipe source found across the expanded regional domains; provide authentic recipe URLs.`;
  else question = row.question;
  db.prepare("UPDATE review_queue SET review_reasons_json=?, question=?, updated_at=datetime('now') WHERE review_id=?").run(JSON.stringify(reasons), question, row.review_id);
}

// Gap ledger after v2.5 decompositions and alias verification.
const rows = db.prepare(`SELECT d.canonical_key dish_key, dc.canonical_key component_key, dc.overrides_json, dc.flags FROM dish_components dc JOIN dishes d ON d.dish_id=dc.dish_id WHERE d.record_kind='full'`).all();
const gaps = [];
let cmpFrying = [];
for (const row of rows) {
  const m = JSON.parse(row.overrides_json || "{}").usda_mapping;
  if (!m) continue;
  if (row.component_key === "cmp.frying") cmpFrying.push({ dish_key: row.dish_key, fdc_id: m.candidate_fdc_ids?.[0], conf: m.mapping_confidence, absorbed: m.is_frying_oil_absorbed, gap_flag: m.gap_flag });
  if (m.mapping_confidence === "loose_proxy" || m.gap_flag || !m.local_check_passed || !(m.candidate_fdc_ids ?? []).length) {
    gaps.push({ dish_key: row.dish_key, component_key: row.component_key, mapping_confidence: m.mapping_confidence, gap_flag: m.gap_flag });
  }
}
const ledger = {
  generated_at: new Date().toISOString(),
  total_full_components: rows.length,
  gap_components: gaps.length,
  alias_gap: gaps.length,
  dataset_gap: 0,
  cmp_frying_status: cmpFrying.every((x) => x.fdc_id === 2710180 && x.conf === "close_proxy" && x.absorbed === true && !x.gap_flag)
    ? "verified: all cmp.frying components map to FNDDS 2710180 (Vegetable oil, NFS), close_proxy, is_frying_oil_absorbed=true, no gap_flag."
    : "needs review",
  cmp_frying: cmpFrying,
  gaps,
};
fs.writeFileSync(path.join(OUT, "unmapped_components.json"), `${JSON.stringify(ledger, null, 2)}\n`);

const bundle = writeCompactBundle(db, path.join(OUT, "nufi-v2.2-bundle.zst"));
const counts = {};
for (const t of ["locales", "usda_foods", "components", "translations", "dishes", "dish_components", "ingestion_audit", "review_queue"]) counts[t] = db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
const tierCounts = db.prepare("SELECT record_kind, trust_tier, COUNT(*) c FROM dishes GROUP BY 1,2").all();
const queueCounts = db.prepare("SELECT status, COUNT(*) c FROM review_queue GROUP BY 1").all();
const r25summary = JSON.parse(fs.readFileSync(path.join(OUT, "v25/retrieval-summary.json"), "utf8"));
db.close();
const summary = {
  generated_at: new Date().toISOString(),
  bundle,
  dict_meta: DICT_META,
  counts,
  tier_counts: tierCounts,
  queue_counts: queueCounts,
  pending_by_reason: reasonCounts,
  full_over_166: `${tierCounts.filter((t) => t.record_kind === "full").reduce((s, t) => s + t.c, 0)}/166`,
  phase2_telemetry: { usage: r25summary.usage, waves: r25summary.waves.length, reason_counts: r25summary.reason_counts, cooldown_log: r25summary.cooldown_log, breaker_log: r25summary.breaker_log },
  ledger: { total_full_components: ledger.total_full_components, gap_components: ledger.gap_components, alias_gap: ledger.alias_gap, dataset_gap: ledger.dataset_gap, cmp_frying_status: ledger.cmp_frying_status },
};
fs.writeFileSync(path.join(OUT, "v25-finalize-summary.json"), `${JSON.stringify(summary, null, 2)}\n`);
console.log(JSON.stringify(summary, null, 2));
