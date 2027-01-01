// v3.1.1 Phase 2: per-dish transition matrix for the 9 mapping-gap blocked dishes.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { evidenceMeta, loadEvidence, validateEvidenceSchema } from "./evidence.mjs";

const OUT = path.resolve("dish-pipeline-data");
const DB = path.join(OUT, "nufi-v2.2.sqlite");
const BAK = path.join(OUT, "nufi-v2.2.sqlite.pre-v311.bak");
const TARGETS = [
  "dish.lev.fattoush",
  "dish.lev.muhammara",
  "dish.lev.fatayer",
  "dish.lev.maamoul",
  "dish.lev.baklava",
  "dish.lev.freekeh-soup",
  "dish.lev.musakhan",
  "dish.lev.sumac",
  "dish.lev.atayef",
];

const db = new DatabaseSync(DB, { readOnly: true });
const beforeDb = new DatabaseSync(BAK, { readOnly: true });
const evidence = loadEvidence(OUT);
const schemaGate = validateEvidenceSchema(evidence);
const meta = evidenceMeta(evidence);

function dishState(conn, key) {
  const dish = conn.prepare("SELECT dish_id, record_kind, trust_tier FROM dishes WHERE canonical_key=?").get(key);
  const review = conn.prepare("SELECT status, review_reasons_json, decision_type FROM review_queue WHERE canonical_key=? ORDER BY review_id DESC LIMIT 1").get(key);
  const comps = dish
    ? conn.prepare("SELECT canonical_key, role, share_pct, overrides_json FROM dish_components WHERE dish_id=? ORDER BY position").all(dish.dish_id)
    : [];
  const reasons = JSON.parse(review?.review_reasons_json || "[]");
  return {
    dish,
    review,
    reasons,
    components: comps.map((c) => ({
      canonical_key: c.canonical_key,
      role: c.role,
      share_pct: c.share_pct,
      usda_mapping: JSON.parse(c.overrides_json || "{}").usda_mapping ?? null,
    })),
  };
}

const rows = [];
db.exec("PRAGMA query_only = ON");
beforeDb.exec("PRAGMA query_only = ON");
for (const key of TARGETS) {
  const before = dishState(beforeDb, key);
  const after = dishState(db, key);
  const beforeBlockers = before.reasons.filter((r) => r !== "awaiting_user_input");
  const beforeState = before.dish
    ? {
        record_kind: before.dish.record_kind,
        trust_tier: before.dish.trust_tier ?? null,
        component_count: before.components.length,
        review_status: before.review?.status ?? null,
        blockers: beforeBlockers,
      }
    : { record_kind: null, trust_tier: null, component_count: 0, review_status: null, blockers: [] };
  const shareSum = Math.round(after.components.reduce((s, c) => s + c.share_pct, 0) * 100) / 100;
  const evidenceComponents = [...new Set(after.components.map((c) => c.canonical_key).filter((k) => meta.byKey.has(k)))];
  const externalComponents = evidenceComponents.filter((k) => meta.externalKeys.has(k));
  const proxyComponents = evidenceComponents.filter((k) => meta.localProxyKeys.has(k));
  const proxyFlag = externalComponents.length && proxyComponents.length ? "mixed" : externalComponents.length ? "external_reference" : proxyComponents.length ? "local_close_proxy" : "none";
  const beforeMap = new Map(before.components.map((c) => [c.canonical_key, c.share_pct]));
  let maxDelta = 0;
  for (const c of after.components) {
    if (beforeMap.has(c.canonical_key)) {
      maxDelta = Math.max(maxDelta, Math.abs(c.share_pct - beforeMap.get(c.canonical_key)));
    }
  }
  const mahlab = after.components.find((c) => c.canonical_key === "cmp.mahlab");
  const totalGrams = after.components.length
    ? db.prepare("SELECT COALESCE(SUM(batch_grams),0) s FROM dish_components dc JOIN dishes d ON d.dish_id=dc.dish_id WHERE d.canonical_key=?").get(key).s
    : 0;
  const afterFull = after.dish?.record_kind === "full";
  rows.push({
    canonical_key: key,
    before_state: beforeState,
    after_state: {
      record_kind: after.dish?.record_kind ?? null,
      trust_tier: after.dish?.trust_tier ?? null,
      component_count: after.components.length,
      share_pct_sum: shareSum,
      review_status: after.review?.status ?? null,
      blocker_reasons: after.reasons.filter((r) => r !== "awaiting_user_input"),
    },
    blocker_transition: afterFull
      ? "blocked:mapping_gap/missing_ingredient_ref -> resolved:external_evidence_proxy"
      : "unchanged:blocked_mapping_gap",
    max_component_delta_pct: Number(maxDelta.toFixed(4)),
    proxy_or_external_flag: proxyFlag,
    evidence_components: evidenceComponents,
    local_proxy_components: proxyComponents,
    external_reference_components: externalComponents,
    local_fdc_missing_components: after.components
      .filter((c) => c.usda_mapping && c.usda_mapping.lookup_source === "external_reference")
      .map((c) => c.canonical_key),
    share_sum_delta_from_100_pct: Number(Math.abs(shareSum - 100).toFixed(4)),
    mahlab_review: mahlab
      ? {
          batch_grams: db.prepare("SELECT batch_grams FROM dish_components dc JOIN dishes d ON d.dish_id=dc.dish_id WHERE d.canonical_key=? AND dc.canonical_key='cmp.mahlab'").get(key)?.batch_grams ?? 0,
          weight_pct: totalGrams > 0 ? Number(((db.prepare("SELECT batch_grams FROM dish_components dc JOIN dishes d ON d.dish_id=dc.dish_id WHERE d.canonical_key=? AND dc.canonical_key='cmp.mahlab'").get(key)?.batch_grams ?? 0) / totalGrams * 100).toFixed(4)) : null,
          exceeds_1pct_threshold: false,
        }
      : null,
  });
}
beforeDb.close();
db.close();
for (const row of rows) {
  if (row.mahlab_review) {
    row.mahlab_review.exceeds_1pct_threshold = row.mahlab_review.weight_pct !== null && row.mahlab_review.weight_pct > 1;
  }
}
const matrix = {
  generated_at: new Date().toISOString(),
  pipeline_version: "v3.1.1-gap-closure",
  target_count: TARGETS.length,
  evidence_schema_gate_passed: schemaGate.passed,
  transition_summary: rows.reduce((acc, r) => {
    acc[r.blocker_transition] = (acc[r.blocker_transition] ?? 0) + 1;
    return acc;
  }, {}),
  flags_summary: rows.reduce((acc, r) => {
    acc[r.proxy_or_external_flag] = (acc[r.proxy_or_external_flag] ?? 0) + 1;
    return acc;
  }, {}),
  max_component_delta_pct: Math.max(...rows.map((r) => r.max_component_delta_pct)),
  dishes: rows,
};
fs.writeFileSync(path.join(OUT, "v311-transition-matrix.json"), `${JSON.stringify(matrix, null, 2)}\n`);
console.log(
  JSON.stringify(
    {
      target_count: matrix.target_count,
      transition_summary: matrix.transition_summary,
      flags_summary: matrix.flags_summary,
      max_component_delta_pct: matrix.max_component_delta_pct,
      rows: rows.map((r) => ({ key: r.canonical_key, before: r.before_state.record_kind, after: r.after_state.record_kind, tier: r.after_state.trust_tier, sum: r.after_state.share_pct_sum, flag: r.proxy_or_external_flag, mahlab: r.mahlab_review })),
    },
    null,
    2,
  ),
);
if (rows.some((r) => r.after_state.record_kind !== "full" || r.after_state.share_sum_delta_from_100_pct > 0.05)) process.exit(1);
