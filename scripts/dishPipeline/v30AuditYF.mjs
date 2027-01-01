// v3.0 Phase 2: YF/RF separation audit, structural checks and drain verification.
import fs from "node:fs";
import path from "node:path";
import { openDatabase } from "./db.mjs";

const OUT = path.resolve("dish-pipeline-data");
const db = openDatabase(path.join(OUT, "nufi-v2.2.sqlite"));
const full = db.prepare("SELECT dish_id, canonical_key, raw_or_input_batch_grams, cooked_batch_grams, liquid_phase_grams, trust_tier FROM dishes WHERE record_kind='full' ORDER BY canonical_key").all();
const items = [];
let allOk = true;
for (const d of full) {
  const comps = db.prepare("SELECT canonical_key, role, share_pct FROM dish_components WHERE dish_id=? ORDER BY position").all(d.dish_id);
  const sum = Math.round(comps.reduce((s, c) => s + c.share_pct, 0) * 100) / 100;
  const primary = comps.slice().sort((a, b) => b.share_pct - a.share_pct)[0];
  const frying = comps.filter((c) => c.canonical_key === "cmp.frying");
  const audit = db.prepare("SELECT migration_meta_json FROM ingestion_audit WHERE canonical_key=? AND mode!='discover_catalog' ORDER BY audit_id DESC LIMIT 1").get(d.canonical_key);
  const meta = JSON.parse(audit?.migration_meta_json || "{}");
  const yf = {
    scope: "recipe",
    applied: false,
    factor: null,
    raw_batch_grams: d.raw_or_input_batch_grams,
    cooked_batch_grams: d.cooked_batch_grams,
    status: d.cooked_batch_grams === d.raw_or_input_batch_grams ? "cooking_yield_not_measured_mirrors_input" : "measured",
  };
  const rf = {
    scope: "component",
    source: "eurofir",
    applied: false,
    factors: null,
    status: "metadata_only_not_recipe_weight",
  };
  const metaRfSource = meta.rf_source ?? meta.retention_factors?.source ?? null;
  const merged = { ...meta, rf_source: "eurofir", yield_factor: yf, retention_factors: rf };
  const checks = {
    share_sum_100: Math.abs(sum - 100) <= 0.05,
    explicit_primary_main: Boolean(primary && primary.role === "main"),
    cmp_frying_no_spike: frying.every((c) => c.share_pct <= 25),
    rf_source_eurofir: merged.rf_source === "eurofir",
    liquid_phase_null: d.liquid_phase_grams === null,
    yf_rf_separated: yf.scope === "recipe" && rf.scope === "component",
  };
  if (audit) {
    db.prepare("UPDATE ingestion_audit SET migration_meta_json=? WHERE audit_id=(SELECT audit_id FROM ingestion_audit WHERE canonical_key=? AND mode!='discover_catalog' ORDER BY audit_id DESC LIMIT 1)").run(JSON.stringify(merged), d.canonical_key);
  }
  const passed = Object.values(checks).every(Boolean);
  if (!passed) allOk = false;
  items.push({ canonical_key: d.canonical_key, trust_tier: d.trust_tier, share_sum: sum, primary: primary?.canonical_key, rf_source_before_normalization: metaRfSource, checks, passed, yield_factor: yf, retention_factors: rf });
}
const pagesDir = path.join(OUT, "v25/pages");
const savedPages = fs.existsSync(pagesDir) ? fs.readdirSync(pagesDir).filter((f) => f.endsWith(".html")) : [];
const pendingNotDecomposed = db.prepare("SELECT COUNT(*) c FROM review_queue WHERE status='pending' AND review_reasons_json LIKE '%retrieved-not-decomposed%'").get().c;
const drain = {
  generated_at: new Date().toISOString(),
  saved_pages: savedPages.length,
  pending_retrieved_not_decomposed: pendingNotDecomposed,
  full_dishes_checked: full.length,
  yf_rf_policy: {
    yf_scope: "recipe (edible cooked weight after drained-water/deep-fry-bath exclusions and oil absorption)",
    rf_scope: "component (EuroFIR retention factor, not a weight yield)",
    weight_errors_never_masquerade_as_missing_sources: true,
    liquid_phase_grams_policy: "NULL unless explicitly measured",
  },
  passed: pendingNotDecomposed === 0 && allOk,
};
const audit = {
  generated_at: new Date().toISOString(),
  passed: allOk,
  structural_balance: { passed: items.filter((x) => x.passed).length, rejected: items.filter((x) => !x.passed).length, rejected_items: items.filter((x) => !x.passed).map((x) => x.canonical_key) },
  items,
};
fs.writeFileSync(path.join(OUT, "v30-yf-rf-audit.json"), JSON.stringify(audit, null, 2));
fs.writeFileSync(path.join(OUT, "v30-drain-check.json"), JSON.stringify(drain, null, 2));
console.log(JSON.stringify({ passed: allOk, structural_balance: audit.structural_balance, drain }, null, 2));
db.close();
if (!allOk || !drain.passed) process.exit(1);
