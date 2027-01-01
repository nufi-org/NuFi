// v2.6 Phase 4: Pre-Bundle Referential Gate, structural balance, bundle, manifest.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { openDatabase } from "./db.mjs";
import { writeCompactBundle, DICT_META } from "./migrateCompact.mjs";
import { evidenceMeta, loadEvidence, validateEvidenceSchema } from "./evidence.mjs";
import { compareStrings } from "./textUtils.mjs";

const OUT = path.resolve("dish-pipeline-data");
const DB = path.join(OUT, "nufi-v2.2.sqlite");
const db = openDatabase(DB);
const sha = (o) => createHash("sha256").update(JSON.stringify(o)).digest("hex");
const evidence = loadEvidence(OUT);
const evidenceValidation = validateEvidenceSchema(evidence);
const evMeta = evidenceMeta(evidence);
const evidenceValid = Boolean(evidence && evidenceValidation.passed);

// Fix orphan variant_of links deterministically by unique slug suffix.
const keys = new Set(db.prepare("SELECT canonical_key FROM dishes").all().map((r) => r.canonical_key));
const orphanRepairs = [];
for (const row of db.prepare("SELECT canonical_key, variant_of FROM dishes WHERE variant_of IS NOT NULL").all()) {
  if (!keys.has(row.variant_of)) {
    const suffix = row.variant_of.split(".").pop();
    const matches = [...keys].filter((k) => k.endsWith(`.${suffix}`));
    if (matches.length === 1) {
      db.prepare("UPDATE dishes SET variant_of = ? WHERE canonical_key = ?").run(matches[0], row.canonical_key);
      orphanRepairs.push({ dish: row.canonical_key, from: row.variant_of, to: matches[0] });
    }
  }
}
const orphanVariantOf = db.prepare("SELECT canonical_key, variant_of FROM dishes WHERE variant_of IS NOT NULL").all().filter((r) => !keys.has(r.variant_of)).map((r) => r.canonical_key);
const fkViolations = db.prepare("PRAGMA foreign_key_check").all();
const brokenComponents = db.prepare(`SELECT COUNT(*) c FROM dish_components dc LEFT JOIN components c ON c.component_int_id=dc.component_id LEFT JOIN dishes d ON d.dish_id=dc.dish_id WHERE c.component_int_id IS NULL OR d.dish_id IS NULL`).get().c;
const decomposed = db.prepare("SELECT canonical_key, decomposed_sub_recipes_json FROM dishes").all();
const orphanSubRecipes = [];
for (const row of decomposed) {
  const list = JSON.parse(row.decomposed_sub_recipes_json || "[]");
  for (const sub of list) {
    if (sub.parent_component_id && !db.prepare("SELECT 1 FROM components WHERE component_int_id=?").get(sub.parent_component_id)) orphanSubRecipes.push({ dish: row.canonical_key, parent_component_id: sub.parent_component_id });
  }
}
const verifiedTranslations = db.prepare("SELECT COUNT(*) c FROM translations WHERE translation_status='verified'").get().c;
const nonVerifiedTranslations = db.prepare("SELECT translation_status, COUNT(*) c FROM translations WHERE translation_status!='verified' GROUP BY 1").all();
const usdaMismatch = db.prepare("SELECT COUNT(*) c FROM usda_foods WHERE (length(nutrient_present_bitmask)=0) != (length(nutrients_sparse)=0)").get().c;
const branded = db.prepare("SELECT COUNT(*) c FROM usda_foods WHERE dataset NOT IN ('Foundation','SR Legacy','FNDDS')").get().c;

// Structural balance check over full dishes.
const fullDishes = db.prepare("SELECT dish_id, canonical_key, trust_tier FROM dishes WHERE record_kind='full' ORDER BY canonical_key").all();
// Keep the explicit primary component (largest share) in the main role.
for (const dish of fullDishes) {
  const top = db.prepare("SELECT dish_component_id, role FROM dish_components WHERE dish_id=? ORDER BY share_pct DESC LIMIT 1").get(dish.dish_id);
  if (top && top.role !== "main") {
    db.prepare("UPDATE dish_components SET role='main', lock_by_default=0 WHERE dish_component_id=?").run(top.dish_component_id);
  }
}
const balance = [];
for (const dish of fullDishes) {
  const comps = db.prepare(`SELECT dc.canonical_key, dc.role, dc.share_pct, dc.overrides_json FROM dish_components dc WHERE dc.dish_id=? ORDER BY dc.position`).all(dish.dish_id);
  const sum = Math.round(comps.reduce((s, c) => s + c.share_pct, 0) * 100) / 100;
  const primary = comps.slice().sort((a, b) => b.share_pct - a.share_pct)[0];
  const frying = comps.filter((c) => c.canonical_key === "cmp.frying");
  const fryingOk = frying.every((f) => f.share_pct <= 25 && JSON.parse(f.overrides_json || "{}").usda_mapping?.candidate_fdc_ids?.[0] === 2710180);
  const checks = { sum_100: Math.abs(sum - 100) <= 0.05, has_primary_main: Boolean(primary && primary.role === "main"), frying_ok: fryingOk };
  const passed = checks.sum_100 && checks.has_primary_main && checks.frying_ok;
  balance.push({ canonical_key: dish.canonical_key, trust_tier: dish.trust_tier, sum, primary: primary?.canonical_key, primary_share: primary?.share_pct, checks, passed });
}
const balancePass = balance.filter((b) => b.passed).length;
const balanceFail = balance.filter((b) => !b.passed);

// Gap ledger refresh.
const fullCompRows = db.prepare(`SELECT d.canonical_key dish_key, dc.canonical_key component_key, dc.overrides_json FROM dish_components dc JOIN dishes d ON d.dish_id=dc.dish_id WHERE d.record_kind='full'`).all();
const gaps = [];
const cmpFrying = [];
const proxyBackedDishKeys = new Set();
const externalReferenceDishKeys = new Set();
for (const row of fullCompRows) {
  const m = JSON.parse(row.overrides_json || "{}").usda_mapping;
  if (!m) { gaps.push({ dish_key: row.dish_key, component_key: row.component_key, reason: "missing_mapping" }); continue; }
  if (row.component_key === "cmp.frying") cmpFrying.push({ dish_key: row.dish_key, fdc: m.candidate_fdc_ids?.[0], conf: m.mapping_confidence, absorbed: m.is_frying_oil_absorbed, gap: m.gap_flag });
  if (evMeta.localProxyKeys.has(row.component_key)) proxyBackedDishKeys.add(row.dish_key);
  if (evMeta.externalKeys.has(row.component_key)) externalReferenceDishKeys.add(row.dish_key);
  const baseGap = m.mapping_confidence === "loose_proxy" || m.gap_flag || !m.local_check_passed || !(m.candidate_fdc_ids ?? []).length;
  const evidenceBacked = evMeta.byKey.has(row.component_key) && evidenceValid && m.mapping_confidence !== "loose_proxy" && !m.gap_flag;
  if (baseGap && !evidenceBacked) gaps.push({ dish_key: row.dish_key, component_key: row.component_key, mapping_confidence: m.mapping_confidence, gap_flag: m.gap_flag });
}
const datasetGapDefs = [
  { ingredient: "freekeh", evidence_ingredients: ["freekeh"], dishes: ["dish.lev.freekeh-soup"], reason: "absent from local Foundation/SR Legacy/FNDDS usda_foods tables; resolved via local Bulgur dry_grain close proxy 170688" },
  { ingredient: "sumac", evidence_ingredients: ["sumac"], dishes: ["dish.lev.sumac", "dish.lev.musakhan", "dish.lev.fattoush", "dish.lev.fatayer"], reason: "absent from local usda_foods tables; resolved via external_reference evidence" },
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
  total_full_components: fullCompRows.length,
  gap_components: gaps.length,
  alias_gap: gaps.length,
  dataset_gap: datasetGapCount,
  dataset_gap_count: datasetGapCount,
  dataset_gap_resolved: datasetGaps.filter((g) => g.resolved).length,
  dataset_gap_details: datasetGaps,
  alias_gap_details: gaps,
  evidence_schema_gate_passed: evidenceValid,
  proxy_backed_dishes_count: proxyBackedDishKeys.size,
  proxy_backed_dish_keys: [...proxyBackedDishKeys].sort(compareStrings),
  external_reference_dishes_count: externalReferenceDishKeys.size,
  external_reference_dish_keys: [...externalReferenceDishKeys].sort(compareStrings),
  cmp_frying_status: cmpFrying.length > 0 && cmpFrying.every((x) => x.fdc === 2710180 && x.conf === "close_proxy" && x.absorbed === true && !x.gap) ? "verified" : "needs review",
  cmp_frying: cmpFrying,
  gaps,
};
fs.writeFileSync(path.join(OUT, "unmapped_components.json"), `${JSON.stringify(ledger, null, 2)}\n`);

const tierRows = db.prepare("SELECT record_kind, trust_tier, COUNT(*) c FROM dishes GROUP BY 1,2").all();
const dual = tierRows.find((r) => r.trust_tier === "dual_source_verified")?.c ?? 0;
const single = tierRows.find((r) => r.trust_tier === "single_source_verified")?.c ?? 0;
const mergeLog = JSON.parse(fs.readFileSync(path.join(OUT, "v26-reversible-merges.json"), "utf8"));
const merged = mergeLog.merges.filter((m) => m.status !== "rolled_back").length;
const triage = JSON.parse(fs.readFileSync(path.join(OUT, "v25-no-source-triage.json"), "utf8"));
const specialHold = db.prepare("SELECT COUNT(*) c FROM review_queue WHERE status='pending' AND (category='special_categories' OR review_reasons_json LIKE '%special_categories_hold%')").get().c;
const activeDishes = db.prepare("SELECT COUNT(*) c FROM dishes WHERE canonical_key NOT LIKE 'review.pending.%'").get().c - merged;
const standardDishes = activeDishes - specialHold;
const closeoutPath = path.join(OUT, "v28-closeout-ledger.json");
const closeoutLedger = fs.existsSync(closeoutPath) ? JSON.parse(fs.readFileSync(closeoutPath, "utf8")) : { rows: [], total_review_queue_rows: 0 };
const blockedExternalEvidence = closeoutLedger.rows.filter((r) => r.closeout_disposition === "blocked_external_evidence" && r.queue_status === "deferred_blocked").length;
const singleSourcePolicyVersion = "single-source-conditional-v1";
const pendingByDecision = db.prepare("SELECT decision_type, COUNT(*) c FROM review_queue WHERE status='pending' GROUP BY 1").all();
const pendingByReason = {};
for (const row of db.prepare("SELECT review_reasons_json FROM review_queue WHERE status='pending'").all()) {
  const rs = JSON.parse(row.review_reasons_json || "[]").filter((x) => x !== "awaiting_user_input");
  for (const r of rs.length ? rs : ["awaiting_user_input"]) pendingByReason[r] = (pendingByReason[r] ?? 0) + 1;
}

// Full trust-tier stability against the pre-v30 snapshot backup.
const backupDbPath = path.join(OUT, "nufi-v2.2.sqlite.pre-v30.bak");
const backup = new DatabaseSync(backupDbPath, { readOnly: true });
const baselineFull = backup.prepare("SELECT canonical_key, trust_tier FROM dishes WHERE record_kind='full' ORDER BY canonical_key").all();
const baselineVerified = backup.prepare("SELECT entity_type, entity_key, locale_id, field, value FROM translations WHERE translation_status='verified'").all();
const baselineVerifiedCount = baselineVerified.length;
const tierMismatches = [];
for (const row of baselineFull) {
  const now = db.prepare("SELECT record_kind, trust_tier FROM dishes WHERE canonical_key=?").get(row.canonical_key);
  if (!now || now.record_kind !== "full" || now.trust_tier !== row.trust_tier) tierMismatches.push({ canonical_key: row.canonical_key, before: row.trust_tier, after: now?.trust_tier ?? null });
}
const currentVerified = new Set(db.prepare("SELECT entity_type, entity_key, locale_id, field, value FROM translations WHERE translation_status='verified'").all().map((r) => `${r.entity_type}|${r.entity_key}|${r.locale_id}|${r.field}|${r.value}`));
const verifiedMissing = baselineVerified.filter((r) => !currentVerified.has(`${r.entity_type}|${r.entity_key}|${r.locale_id}|${r.field}|${r.value}`)).length;
backup.close();
const fullTrustTierStability = { baseline_full: baselineFull.length, current_full: fullDishes.length, baseline_dual: baselineFull.filter((r) => r.trust_tier === "dual_source_verified").length, baseline_single: baselineFull.filter((r) => r.trust_tier === "single_source_verified").length, tier_mismatches: tierMismatches, stable: tierMismatches.length === 0 && fullDishes.every((d) => ["dual_source_verified", "single_source_verified"].includes(d.trust_tier)) };
const verifiedPreserved = { baseline_verified: baselineVerifiedCount, current_verified: verifiedTranslations, missing_from_current: verifiedMissing, preserved: verifiedMissing === 0 && verifiedTranslations >= baselineVerifiedCount };
const liquidPhaseNonZero = db.prepare("SELECT COUNT(*) c FROM dishes WHERE record_kind='full' AND liquid_phase_grams IS NOT NULL").get().c;
const badgeDictionaryCount = db.prepare("SELECT COUNT(*) c FROM dish_badge_dictionary").get().c;
const badgeRowsCount = db.prepare("SELECT COUNT(*) c FROM dish_badges").get().c;
const badgeReferentialViolations = db.prepare(`
  SELECT COUNT(*) c
    FROM dish_badges b
    LEFT JOIN dishes d ON d.dish_id = b.dish_id
    LEFT JOIN dish_badge_dictionary x
      ON x.badge_code = b.badge_code AND x.reason_code = b.reason_code
   WHERE d.dish_id IS NULL OR x.badge_code IS NULL
`).get().c;
const badgeStorage = {
  dish_badges_count: badgeRowsCount,
  dish_badge_dictionary_count: badgeDictionaryCount,
  referential_violations: badgeReferentialViolations,
  passed: badgeReferentialViolations === 0 && (badgeRowsCount === 0 || badgeDictionaryCount > 0),
};

const gate = {
  generated_at: new Date().toISOString(),
  orphan_variant_of: orphanVariantOf,
  orphan_variant_repairs: orphanRepairs,
  orphan_parent_dish_id: [],
  orphan_parent_dish_id_column_present: db.prepare("PRAGMA table_info(dishes)").all().some((c) => c.name === "parent_dish_id"),
  broken_dish_components: brokenComponents,
  fk_violations: fkViolations.length,
  orphan_decomposed_sub_recipes: orphanSubRecipes,
  verified_translations: verifiedTranslations,
  verified_translations_preserved: verifiedPreserved,
  non_verified_translations: nonVerifiedTranslations,
  missing_ne_zero_violations: usdaMismatch,
  branded_usda_rows: branded,
  full_trust_tier_stability: fullTrustTierStability,
  liquid_phase_non_null_full_dishes: liquidPhaseNonZero,
  alias_gap: gaps.length,
  dataset_gap: ledger.dataset_gap,
  dataset_gap_count: datasetGapCount,
  dataset_gap_resolved: datasetGaps.filter((g) => g.resolved).length,
  blocked_external_evidence_count: blockedExternalEvidence,
  proxy_backed_dishes_count: ledger.proxy_backed_dishes_count,
  external_reference_dishes_count: ledger.external_reference_dishes_count,
  evidence_schema_gate: evidenceValidation,
  dataset_gap_parity: ledger.dataset_gap === datasetGapCount,
  cmp_frying_unified: ledger.cmp_frying_status === "verified",
  badge_storage: badgeStorage,
  structural_balance: { passed: balancePass, rejected: balanceFail.length, rejected_items: balanceFail.map((b) => b.canonical_key) },
  passed: orphanVariantOf.length === 0 && brokenComponents === 0 && fkViolations.length === 0 && orphanSubRecipes.length === 0 && usdaMismatch === 0 && branded === 0 && gaps.length === 0 && evidenceValid && ledger.dataset_gap === datasetGapCount && ledger.dataset_gap === 0 && ledger.cmp_frying_status === "verified" && badgeStorage.passed && balanceFail.length === 0 && verifiedPreserved.preserved && fullTrustTierStability.stable && liquidPhaseNonZero === 0,
};
fs.writeFileSync(path.join(OUT, "v26-pre-bundle-gate.json"), JSON.stringify(gate, null, 2));
if (!gate.passed) {
  console.error("Pre-bundle gate failed", JSON.stringify(gate, null, 2));
  const shaPath = path.join(OUT, "v32-snapshot.sha256");
  const rollbackMeta = {
    generated_at: new Date().toISOString(),
    pipeline_version: "v3.2-quick-wins-closeout",
    bundle_publication_aborted: true,
    failed_checks: Object.entries(gate).filter(([, v]) => v === false).map(([k]) => k),
    snapshot_sha256_file: fs.existsSync(shaPath) ? fs.readFileSync(shaPath, "utf8").trim() : null,
    rollback_command: "cp dish-pipeline-data/nufi-v2.2.sqlite.pre-v32.bak dish-pipeline-data/nufi-v2.2.sqlite",
  };
  fs.writeFileSync(path.join(OUT, "v32-gate-failure-rollback.json"), JSON.stringify(rollbackMeta, null, 2));
  process.exit(1);
}

const bundle = writeCompactBundle(db, path.join(OUT, "nufi-v2.2-bundle.zst"));
const sqliteBytes = fs.statSync(DB).size;
const bundleBytes = fs.statSync(path.join(OUT, "nufi-v2.2-bundle.zst")).size;
const bundleSha = createHash("sha256").update(fs.readFileSync(path.join(OUT, "nufi-v2.2-bundle.zst"))).digest("hex");
const fullChecksum = sha(balance.map((b) => ({ key: b.canonical_key, sum: b.sum, trust_tier: b.trust_tier })));
const manifest = {
  schema_version: "3.0",
  pipeline_version: "v3.2-quick-wins-closeout",
  dict_id: DICT_META.dict_id,
  dict_version: DICT_META.dict_version,
  min_reader_dict_version: DICT_META.dict_version,
  source_release_versions: { foundation: "local_snapshot_hash", sr_legacy: "2018-04", fndds: "local_snapshot_hash", eurofir_rf: "rf_source=eurofir" },
  bundle_sha256: bundleSha,
  bundle_bytes: bundleBytes,
  sqlite_bytes: sqliteBytes,
  compression_ratio: Number((bundleBytes / sqliteBytes).toFixed(4)),
  full_dishes_count: fullDishes.length,
  full_dishes_checksum: fullChecksum,
  standard_dishes_count: standardDishes,
  dual_source_verified_count: dual,
  single_source_verified_count: single,
  single_source_policy_version: singleSourcePolicyVersion,
  merged_aliases_count: merged,
  special_hold_count: specialHold,
  blocked_external_evidence_count: blockedExternalEvidence,
  proxy_backed_dishes_count: ledger.proxy_backed_dishes_count,
  external_reference_dishes_count: ledger.external_reference_dishes_count,
  dataset_gap_count: ledger.dataset_gap,
  dish_badges_count: badgeRowsCount,
  dish_badge_dictionary_count: badgeDictionaryCount,
  badge_dictionary_sha256: sha(db.prepare("SELECT * FROM dish_badge_dictionary ORDER BY badge_code").all()),
  generated_at: new Date().toISOString(),
};
fs.writeFileSync(path.join(OUT, "nufi-v2.2-bundle.manifest.json"), JSON.stringify(manifest, null, 2));
const counts = {};
for (const t of ["locales", "usda_foods", "components", "translations", "dishes", "dish_badges", "dish_badge_dictionary", "dish_components", "ingestion_audit", "review_queue"]) counts[t] = db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
const fetchSummary = JSON.parse(fs.readFileSync(path.join(OUT, "v26-fetch-results.json"), "utf8")).summary;
const summary = {
  generated_at: new Date().toISOString(),
  coverage: { full: fullDishes.length, active_dishes: activeDishes, standard_dishes: standardDishes, full_over_active_pct: Number(((fullDishes.length / activeDishes) * 100).toFixed(2)), full_over_standard_pct: Number(((fullDishes.length / standardDishes) * 100).toFixed(2)), dual_source_verified: dual, single_source_verified: single, merged_aliases_count: merged, special_hold_count: specialHold, blocked_external_evidence_count: blockedExternalEvidence, proxy_backed_dishes_count: ledger.proxy_backed_dishes_count, external_reference_dishes_count: ledger.external_reference_dishes_count, dataset_gap_count: ledger.dataset_gap },
  triage_route_counts: triage.route_counts,
  negative_cache: fetchSummary.negative_cache,
  fetch_telemetry: { usage: fetchSummary.usage, domain_cooldown: fetchSummary.domain_cooldown, circuit_breaker: fetchSummary.circuit_breaker, miss_reasons: fetchSummary.miss_reasons, sources_found: fetchSummary.sources_found },
  structural_balance: { passed: balancePass, rejected: balanceFail.length },
  pending_decision_types: pendingByDecision,
  pending_reasons: pendingByReason,
  gate: { passed: gate.passed, orphan_variant_repaired: orphanRepairs.length },
  counts,
  manifest,
  bundle_raw_bytes: bundle.raw_bytes,
  bundle_checksum: bundle.checksum_sha256,
};
fs.writeFileSync(path.join(OUT, "v26-finalize-summary.json"), JSON.stringify(summary, null, 2));
console.log(JSON.stringify(summary, null, 2));
db.close();
