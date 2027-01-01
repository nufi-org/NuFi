// v2.6-v25 Phase 0 reconciliation: apply semantic gate outcomes to review_queue, explicit gap ledger.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { openDatabase } from "./db.mjs";
import { evidenceMeta, loadEvidence, validateEvidenceSchema } from "./evidence.mjs";
import { compareStrings } from "./textUtils.mjs";

const OUT = path.resolve("dish-pipeline-data");
const db = openDatabase(path.join(OUT, "nufi-v2.2.sqlite"));
const evidence = loadEvidence(OUT);
const evidenceSchema = validateEvidenceSchema(evidence);
const evMeta = evidenceMeta(evidence);
const evidenceValid = Boolean(evidence && evidenceSchema.passed);
const gate = JSON.parse(fs.readFileSync(path.join(OUT, "v25-semantic-gate.json"), "utf8"));
const updated = [];
for (const [key, o] of Object.entries(gate.outcomes)) {
  const row = db.prepare("SELECT review_id, review_reasons_json, decision_type FROM review_queue WHERE canonical_key=? AND status='pending'").get(key);
  if (!row) continue;
  // v3.2: keep explicit variant-parent decisions made by v32VariantResolution.
  if (row.decision_type === "confirm_variant_parent") continue;
  const routeReason = o.outcome === "special_hold" ? "special_categories_hold" : o.reason;
  const decision = o.outcome === "special_hold" ? "confirm_special_hold" : "supply_regional_recipe";
  const category = o.outcome === "special_hold" ? "special_categories" : "standard_dishes";
  let question;
  if (routeReason === "mapping-gap") question = `Local USDA dataset gap blocks decomposition: ${o.note ?? "required ingredient absent from Foundation/SR Legacy/FNDDS"}. Supply mapping decision or verified substitute evidence.`;
  else if (routeReason === "missing-second-source") question = `Semantic title gate rejected unmatched/outlier pages; only one valid authentic source remains. Provide a second independent source.`;
  else if (routeReason === "special_categories_hold") question = `Spice blend held in special_categories_hold outside standard_dishes coverage; confirm scope or supply a matching blend source.`;
  else question = `Semantic title gate rejected retrieved pages as insufficient/mismatched text; provide authentic sources.`;
  db.prepare("UPDATE review_queue SET review_reasons_json=?, question=?, decision_type=?, category=?, updated_at=datetime('now') WHERE review_id=?").run(
    JSON.stringify(["awaiting_user_input", routeReason]),
    question,
    decision,
    category,
    row.review_id,
  );
  updated.push({ canonical_key: key, reason: routeReason, decision_type: decision });
}

// Explicit dataset gaps surfaced during local decomposition (never falsely report 0).
const fullComponents = db.prepare(`SELECT d.canonical_key dish_key, dc.canonical_key component_key, dc.overrides_json FROM dish_components dc JOIN dishes d ON d.dish_id=dc.dish_id WHERE d.record_kind='full'`).all();
const componentGaps = [];
const cmpFrying = [];
const proxyBackedDishKeys = new Set();
const externalReferenceDishKeys = new Set();
for (const row of fullComponents) {
  const m = JSON.parse(row.overrides_json || "{}").usda_mapping;
  if (!m) { componentGaps.push({ dish_key: row.dish_key, component_key: row.component_key, reason: "missing_mapping" }); continue; }
  if (row.component_key === "cmp.frying") cmpFrying.push({ dish_key: row.dish_key, fdc_id: m.candidate_fdc_ids?.[0], mapping_confidence: m.mapping_confidence, is_frying_oil_absorbed: m.is_frying_oil_absorbed, gap_flag: m.gap_flag });
  if (evMeta.localProxyKeys.has(row.component_key)) proxyBackedDishKeys.add(row.dish_key);
  if (evMeta.externalKeys.has(row.component_key)) externalReferenceDishKeys.add(row.dish_key);
  const baseGap = m.mapping_confidence === "loose_proxy" || m.gap_flag || !m.local_check_passed || !(m.candidate_fdc_ids ?? []).length;
  const evidenceBacked = evMeta.byKey.has(row.component_key) && evidenceValid && m.mapping_confidence !== "loose_proxy" && !m.gap_flag;
  if (baseGap && !evidenceBacked) componentGaps.push({ dish_key: row.dish_key, component_key: row.component_key, mapping_confidence: m.mapping_confidence, local_check_passed: m.local_check_passed, gap_flag: m.gap_flag });
}
const datasetGapDefs = [
  { ingredient: "freekeh", evidence_ingredients: ["freekeh"], dishes: ["dish.lev.freekeh-soup"], reason: "freekeh absent from local usda_foods tables; resolved via local Bulgur dry_grain close proxy 170688" },
  { ingredient: "sumac", evidence_ingredients: ["sumac"], dishes: ["dish.lev.sumac", "dish.lev.musakhan", "dish.lev.fattoush", "dish.lev.fatayer"], reason: "sumac absent from local usda_foods tables; resolved via external_reference evidence" },
  { ingredient: "pomegranate molasses", evidence_ingredients: ["pomegranate_molasses"], dishes: ["dish.lev.fattoush", "dish.lev.muhammara", "dish.lev.fatayer"], reason: "absent from local usda_foods tables; resolved via external_reference evidence" },
  { ingredient: "Aleppo pepper", evidence_ingredients: ["aleppo_pepper"], dishes: ["dish.lev.muhammara"], reason: "absent as named local entry; resolved via local SR Legacy 170932 close proxy" },
  { ingredient: "rose/orange blossom water and mahlab", evidence_ingredients: ["rose_orange_blossom_water", "mahlab"], dishes: ["dish.lev.maamoul", "dish.lev.baklava", "dish.lev.atayef"], reason: "absent from local usda_foods tables; resolved via separated external_reference entries" },
];
const datasetGaps = datasetGapDefs.map((gap) => {
  const entries = gap.evidence_ingredients.map((key) => evMeta.byIngredient.get(key)).filter(Boolean);
  const resolved = evidenceValid && entries.length === gap.evidence_ingredients.length;
  return {
    ingredient: gap.ingredient,
    classification: resolved ? "resolved_external_evidence_proxy" : "dataset_gap",
    status: resolved ? "resolved_external_evidence_proxy" : "open",
    resolved,
    evidence_ingredients: gap.evidence_ingredients,
    evidence_sources: entries.map((e) => ({ ingredient_key: e.ingredient_key, source_id: e.source_id, proxy_type: e.proxy_type, local_fdc_ids: e.local_fdc_ids ?? [], local_fdc_missing: !(e.local_fdc_ids ?? []).length })),
    dishes: gap.dishes,
    reason: gap.reason,
  };
});
const datasetGapCount = datasetGaps.filter((g) => !g.resolved).length;
const ledger = {
  generated_at: new Date().toISOString(),
  total_full_components: fullComponents.length,
  gap_components: componentGaps.length,
  alias_gap: componentGaps.length,
  dataset_gap: datasetGapCount,
  dataset_gap_count: datasetGapCount,
  dataset_gap_resolved: datasetGaps.filter((g) => g.resolved).length,
  dataset_gap_details: datasetGaps,
  alias_gap_details: componentGaps,
  evidence_schema_gate_passed: evidenceValid,
  proxy_backed_dishes_count: proxyBackedDishKeys.size,
  proxy_backed_dish_keys: [...proxyBackedDishKeys].sort(compareStrings),
  external_reference_dishes_count: externalReferenceDishKeys.size,
  external_reference_dish_keys: [...externalReferenceDishKeys].sort(compareStrings),
  cmp_frying_status: cmpFrying.length > 0 && cmpFrying.every((x) => x.fdc_id === 2710180 && x.mapping_confidence === "close_proxy" && x.is_frying_oil_absorbed === true && !x.gap_flag) ? "verified: all cmp.frying map to FNDDS 2710180 (Vegetable oil, NFS), close_proxy, absorbed=true, no gap_flag" : "needs review",
  cmp_frying: cmpFrying,
};
fs.writeFileSync(path.join(OUT, "unmapped_components.json"), `${JSON.stringify(ledger, null, 2)}\n`);

// v3.0 Phase 3: closeout ledger covering every review_queue row.
const pagesDir = path.join(OUT, "v25/pages");
const shaFile = (p) => createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const rrPath = path.join(OUT, "v25/retrieval-results.json");
const frPath = path.join(OUT, "v26-fetch-results.json");
const rr = fs.existsSync(rrPath) ? JSON.parse(fs.readFileSync(rrPath, "utf8")) : [];
const fr = fs.existsSync(frPath) ? JSON.parse(fs.readFileSync(frPath, "utf8")) : { results: [] };
const rrByKey = new Map(rr.map((r) => [r.canonical_key, r]));
const frByKey = new Map((fr.results ?? []).map((r) => [r.canonical_key, r]));
const pageEvidenceRefs = (key) =>
  (rrByKey.get(key)?.pages ?? []).flatMap((p) => {
    if (!p.ok || !p.url) return [];
    const filePath = p.file ? path.join(pagesDir, p.file) : null;
    return [{ source_id: p.url, sha256: filePath && fs.existsSync(filePath) ? shaFile(filePath) : null, release_date: null }];
  });

const fetchEvidenceRefs = (key) =>
  (frByKey.get(key)?.fetch ?? [])
    .filter((f) => f.ok && f.url)
    .map((f) => ({ source_id: f.url, sha256: null, release_date: null }));

const evidenceFor = (key) => {
  const refs = pageEvidenceRefs(key);
  for (const ref of fetchEvidenceRefs(key)) {
    if (refs.some((r) => r.source_id === ref.source_id)) continue;
    refs.push(ref);
  }
  return refs;
};
const reviewRows = db.prepare(`SELECT r.review_id, r.canonical_key, r.status, r.review_reasons_json, r.decision_type, r.category, r.resolved_at,
  d.record_kind, d.variant_of, d.trust_tier, d.dish_family_key FROM review_queue r LEFT JOIN dishes d ON d.dish_id=r.dish_id ORDER BY r.review_id`).all();
const reviewAfter = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
const ledgerRows = reviewRows.map((row) => {
  const reasons = JSON.parse(row.review_reasons_json || "[]");
  const decision = row.decision_type ?? (reasons.includes("special_categories_hold") ? "confirm_special_hold" : reasons.includes("variant_link_needs_regional_ratio_check") ? "confirm_variant_parent" : "supply_regional_recipe");
  let queue_status;
  let disposition;
  let blocker_code;
  let evidence_refs;
  if (row.status === "resolved") {
    queue_status = "resolved";
    if (reasons.includes("special_categories_hold") || row.category === "special_categories") disposition = "held_special";
    else if (row.variant_of && row.record_kind !== "full") disposition = "linked_variant";
    else disposition = "promoted_full";
    blocker_code = "none";
    const audit = db.prepare("SELECT sources_json FROM ingestion_audit WHERE canonical_key=? AND mode!='discover_catalog' ORDER BY audit_id DESC LIMIT 1").get(row.canonical_key);
    const sources = JSON.parse(audit?.sources_json || "[]");
    evidence_refs = sources.map((s) => ({ source_id: s.url ?? s.name ?? null, sha256: null, release_date: null })).filter((x) => x.source_id);
  } else {
    queue_status = "deferred_blocked";
    if (reasons.includes("special_categories_hold") || row.category === "special_categories" || decision === "confirm_special_hold") {
      disposition = "held_special";
      blocker_code = "none";
    } else if (decision === "confirm_variant_parent" || reasons.includes("variant_link_needs_regional_ratio_check")) {
      disposition = "linked_variant";
      blocker_code = "no_public_source";
    } else if (reasons.includes("mapping-gap")) {
      disposition = "blocked_external_evidence";
      blocker_code = "missing_ingredient_ref";
    } else if (reasons.includes("missing-second-source") || reasons.includes("single-source-only")) {
      disposition = "blocked_external_evidence";
      blocker_code = "missing_second_source";
    } else {
      disposition = "blocked_external_evidence";
      blocker_code = "no_public_source";
    }
    evidence_refs = evidenceFor(row.canonical_key);
  }
  return {
    review_id: row.review_id,
    canonical_key: row.canonical_key,
    queue_status,
    closeout_disposition: disposition,
    blocker_code,
    decision_type: decision,
    evidence_refs,
    review_after: queue_status === "resolved" ? null : reviewAfter,
    resolved_at: row.resolved_at ?? null,
  };
});
const matrix = {};
for (const row of ledgerRows) {
  const key = `${row.queue_status}|${row.closeout_disposition}|${row.blocker_code}`;
  matrix[key] = (matrix[key] ?? 0) + 1;
}
const closeoutLedger = {
  generated_at: new Date().toISOString(),
  proxy_backed_dishes_count: proxyBackedDishKeys.size,
  proxy_backed_dish_keys: [...proxyBackedDishKeys].sort(compareStrings),
  external_reference_dishes_count: externalReferenceDishKeys.size,
  external_reference_dish_keys: [...externalReferenceDishKeys].sort(compareStrings),
  dataset_gap_count: datasetGapCount,
  dataset_gap_details: datasetGaps,
  total_review_queue_rows: ledgerRows.length,
  queue_status_counts: ledgerRows.reduce((a, r) => ({ ...a, [r.queue_status]: (a[r.queue_status] ?? 0) + 1 }), {}),
  closeout_disposition_counts: ledgerRows.reduce((a, r) => ({ ...a, [r.closeout_disposition]: (a[r.closeout_disposition] ?? 0) + 1 }), {}),
  blocker_code_counts: ledgerRows.reduce((a, r) => ({ ...a, [r.blocker_code]: (a[r.blocker_code] ?? 0) + 1 }), {}),
  matrix,
  rows: ledgerRows,
};
fs.writeFileSync(path.join(OUT, "v28-closeout-ledger.json"), JSON.stringify(closeoutLedger, null, 2));
console.log(JSON.stringify({ updatedCount: updated.length, reasonCounts: updated.reduce((a, u) => ({ ...a, [u.reason]: (a[u.reason] ?? 0) + 1 }), {}), ledger: { gap_components: ledger.gap_components, alias_gap: ledger.alias_gap, dataset_gap: ledger.dataset_gap, cmp_frying_status: ledger.cmp_frying_status }, closeout: { total: ledgerRows.length, queue_status: closeoutLedger.queue_status_counts, disposition: closeoutLedger.closeout_disposition_counts, blockers: closeoutLedger.blocker_code_counts } }, null, 2));
db.close();
