// v3.2 Phase 4: per-dish transition matrix for the 8 quick-win dishes (pre-v32 backup vs current).
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const OUT = path.resolve("dish-pipeline-data");
const DB = path.join(OUT, "nufi-v2.2.sqlite");
const BAK = path.join(OUT, "nufi-v2.2.sqlite.pre-v32.bak");

const TARGETS = [
  { key: "dish.gulf.machboos", group: 1, transition: "blocked:missing_second_source -> resolved:dual_source_consensus", evidence: { type: "dual_source_consensus", sources: ["https://www.unicornsinthekitchen.com/machboos/", "https://www.hungrypaprikas.com/chicken-machboos/"], parent: "dish.gulf.kabsa" } },
  { key: "dish.ma.couscous", group: 1, transition: "blocked:missing_second_source -> resolved:single_source_verified_composition_gate", evidence: { type: "single_source_composition_gate", sources: ["https://tasteofmaroc.com/moroccan-couscous-with-seven-vegetables/"], rejected_sources: ["https://www.unicornsinthekitchen.com/how-to-cook-couscous/", "https://tasteofmaroc.com/how-to-steam-couscous/"], rejected_reason: "plain steamed couscous side / no extracted quantities; Allrecipes vegetarian outlier excluded" } },
  { key: "dish.lev.manakish-cheese", group: 2, transition: "blocked:missing_second_source -> linked_variant:parent_not_full_yet", evidence: { type: "variant_parent", requested_ref: "dish.levant.manakish-zaatar", canonical_parent: "dish.lev.manakish-zaatar" } },
  { key: "dish.lev.fattet-hummus", group: 2, transition: "blocked:missing_second_source -> linked_variant:parent_not_full_yet", evidence: { type: "variant_parent", requested_ref: "dish.egypt.fattah", canonical_parent: "dish.eg.fattah" } },
  { key: "dish.gulf.luqaimat", group: 2, transition: "blocked:missing_second_source -> linked_variant:parent_not_full_yet", evidence: { type: "variant_parent", requested_ref: "dish.egypt.luqmet-el-qadi", canonical_parent: "dish.eg.luqmet-el-qadi" } },
  { key: "dish.tr.lahmacun-turkish", group: 2, transition: "blocked:missing_second_source -> linked_variant:parent_not_full_yet", evidence: { type: "variant_parent", requested_ref: "dish.levant.lahm-bi-ajein", canonical_parent: "dish.lev.lahm-bi-ajein" } },
  { key: "dish.lev.zaatar", group: 3, transition: "blocked:missing_second_source -> blocked:no_local_zaatar_fdc_no_evidence", evidence: { type: "external_evidence_required", fdc_id: null, blocker: "zaatar spice blend and sumac absent from local usda_foods; no local FDC fabricated" } },
  { key: "dish.gulf.laban-drink", group: 3, transition: "blocked:missing_second_source -> resolved:local_close_proxy_fdc_172225_single_source_verified", evidence: { type: "local_close_proxy_fdc", fdc_id: 172225, dataset: "SR Legacy", branded: false } },
];

let dishState;
const db = new DatabaseSync(DB, { readOnly: true });
const beforeDb = new DatabaseSync(BAK, { readOnly: true });
db.exec("PRAGMA query_only = ON");
beforeDb.exec("PRAGMA query_only = ON");

function getDishRow(conn, key) {
  return conn.prepare("SELECT dish_id, record_kind, trust_tier, variant_of FROM dishes WHERE canonical_key=?").get(key);
}

function getReviewRow(conn, key) {
  return conn.prepare("SELECT status, review_reasons_json, decision_type FROM review_queue WHERE canonical_key=? ORDER BY review_id DESC LIMIT 1").get(key);
}

function getComponentRows(conn, dishId) {
  const rows = conn
    .prepare("SELECT canonical_key, role, share_pct, overrides_json FROM dish_components WHERE dish_id=? ORDER BY position")
    .all(dishId);
  return rows.map((c) => ({
    canonical_key: c.canonical_key,
    role: c.role,
    share_pct: c.share_pct,
    usda_mapping: JSON.parse(c.overrides_json || "{}").usda_mapping ?? null,
  }));
}

function getParentRow(conn, variantOf) {
  if (!variantOf) return null;
  return conn.prepare("SELECT canonical_key, record_kind, trust_tier, dish_family_key FROM dishes WHERE canonical_key=?").get(variantOf);
}

dishState = (conn, key) => {
  const dish = getDishRow(conn, key);
  if (!dish) return { exists: false };
  const review = getReviewRow(conn, key);
  const comps = getComponentRows(conn, dish.dish_id);
  const parent = getParentRow(conn, dish.variant_of);
  const shareSum = Math.round(comps.reduce((s, c) => s + c.share_pct, 0) * 100) / 100;
  return {
    exists: true,
    record_kind: dish.record_kind,
    trust_tier: dish.trust_tier ?? null,
    variant_of: dish.variant_of ?? null,
    parent: parent ? { canonical_key: parent.canonical_key, record_kind: parent.record_kind, trust_tier: parent.trust_tier ?? null, dish_family_key: parent.dish_family_key } : null,
    review_status: review?.status ?? null,
    review_reasons: JSON.parse(review?.review_reasons_json || "[]"),
    decision_type: review?.decision_type ?? null,
    component_count: comps.length,
    share_pct_sum: shareSum,
    components: comps.map((c) => ({ canonical_key: c.canonical_key, role: c.role, share_pct: c.share_pct, mapping_confidence: c.usda_mapping?.mapping_confidence ?? null, candidate_fdc_ids: c.usda_mapping?.candidate_fdc_ids ?? [] })),
  };
}

const rows = TARGETS.map((t) => {
  const before = dishState(beforeDb, t.key);
  const after = dishState(db, t.key);
  const beforeMap = new Map((before.components ?? []).map((c) => [c.canonical_key, c.share_pct]));
  let maxDelta = 0;
  for (const c of after.components ?? []) {
    if (beforeMap.has(c.canonical_key)) maxDelta = Math.max(maxDelta, Math.abs(c.share_pct - beforeMap.get(c.canonical_key)));
  }
  const flag =
    (after.components ?? []).some((c) => c.usda_mapping?.mapping_confidence === "close_proxy" || c.usda_mapping?.lookup_source === "external_reference") && after.component_count > 0
      ? "close_proxy_or_external"
      : "none";
  return {
    canonical_key: t.key,
    group: t.group,
    before_state: {
      record_kind: before.record_kind,
      trust_tier: before.trust_tier,
      component_count: before.component_count,
      review_status: before.review_status,
      review_reasons: before.review_reasons,
      decision_type: before.decision_type,
      variant_of: before.variant_of,
    },
    after_state: {
      record_kind: after.record_kind,
      trust_tier: after.trust_tier,
      component_count: after.component_count,
      share_pct_sum: after.share_pct_sum,
      review_status: after.review_status,
      review_reasons: after.review_reasons,
      decision_type: after.decision_type,
      variant_of: after.variant_of,
      parent_record_kind: after.parent?.record_kind ?? null,
    },
    max_component_delta_pct: Number(maxDelta.toFixed(4)),
    proxy_or_external_flag: flag,
    blocker_transition: t.transition,
    evidence_or_parent_ref: { ...t.evidence, parent_record_kind: after.parent?.record_kind ?? null },
  };
});

beforeDb.close();
db.close();

const matrix = {
  generated_at: new Date().toISOString(),
  pipeline_version: "v3.2-quick-wins-closeout",
  target_count: TARGETS.length,
  group_counts: rows.reduce((acc, r) => {
    acc[`group_${r.group}`] = (acc[`group_${r.group}`] ?? 0) + 1;
    return acc;
  }, {}),
  transition_summary: rows.reduce((acc, r) => {
    acc[r.blocker_transition] = (acc[r.blocker_transition] ?? 0) + 1;
    return acc;
  }, {}),
  max_component_delta_pct: Math.max(...rows.map((r) => r.max_component_delta_pct)),
  dishes: rows,
};
fs.writeFileSync(path.join(OUT, "v32-transition-matrix.json"), `${JSON.stringify(matrix, null, 2)}\n`);
console.log(
  JSON.stringify(
    {
      target_count: matrix.target_count,
      group_counts: matrix.group_counts,
      max_component_delta_pct: matrix.max_component_delta_pct,
      rows: rows.map((r) => ({
        key: r.canonical_key,
        before: `${r.before_state.record_kind}/${r.before_state.trust_tier ?? "-"}`,
        after: `${r.after_state.record_kind}/${r.after_state.trust_tier ?? "-"}`,
        sum: r.after_state.share_pct_sum,
        blocker: r.blocker_transition,
        ref: r.evidence_or_parent_ref,
      })),
    },
    null,
    2,
  ),
);
if (rows.some((r) => r.after_state.record_kind === "full" && Math.abs(r.after_state.share_pct_sum - 100) > 0.05)) process.exit(1);
