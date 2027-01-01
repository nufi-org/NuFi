// v3.2 Phase 3: local usda_foods-only resolution proof for single-item dishes (zaatar, laban-drink).
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { readUsdaFood } from "./db.mjs";
import { getNutrientAmount } from "./nutrients.mjs";

const OUT = path.resolve("dish-pipeline-data");
const db = new DatabaseSync(path.join(OUT, "nufi-v2.2.sqlite"), { readOnly: true });
const APPROVED = ["Foundation", "SR Legacy", "FNDDS"];
const SLOTS = { kcal: 1008, protein_g: 1003, fat_g: 1004, carbs_g: 1005, fiber_g: 1079, sodium_mg: 1093 };

function search(term) {
  return db
    .prepare("SELECT fdc_id, dataset, description_en FROM usda_foods WHERE lower(description_en) LIKE ? AND dataset IN ('Foundation','SR Legacy','FNDDS') ORDER BY fdc_id LIMIT 10")
    .all(`%${term.toLowerCase()}%`);
}
function lookup(fdcId) {
  const row = db
    .prepare("SELECT fdc_id, dataset, description_en, length(nutrient_present_bitmask) bl, length(nutrients_sparse) sl FROM usda_foods WHERE fdc_id=?")
    .get(fdcId);
  if (!row) return { fdc_id: fdcId, exists: false };
  const food = readUsdaFood(db, fdcId);
  const localValues = {};
  for (const [field, slot] of Object.entries(SLOTS)) localValues[field] = getNutrientAmount(food.nutrients, slot);
  const approved = APPROVED.includes(row.dataset);
  return {
    fdc_id: fdcId,
    exists: true,
    dataset: row.dataset,
    dataset_release: row.dataset === "SR Legacy" ? "2018-04" : row.dataset === "Foundation" ? "local_snapshot" : "local_snapshot",
    description_en: row.description_en,
    approved_dataset_tier: approved,
    is_branded: !approved,
    nutrient_basis: "per_100g",
    unit_match: row.bl > 0 && row.sl > 0,
    local_values_per_100g: localValues,
  };
}
function dishState(key) {
  const dish = db.prepare("SELECT dish_id, record_kind, trust_tier, dish_type FROM dishes WHERE canonical_key=?").get(key);
  if (!dish) return { exists: false };
  const comps = db.prepare("SELECT canonical_key, role, share_pct, overrides_json FROM dish_components WHERE dish_id=? ORDER BY position").all(dish.dish_id);
  const review = db.prepare("SELECT status, review_reasons_json, decision_type FROM review_queue WHERE canonical_key=? ORDER BY review_id DESC LIMIT 1").get(key);
  return {
    exists: true,
    dish_id: dish.dish_id,
    record_kind: dish.record_kind,
    trust_tier: dish.trust_tier ?? null,
    dish_type: dish.dish_type,
    review_status: review?.status ?? null,
    review_reasons: JSON.parse(review?.review_reasons_json || "[]"),
    components: comps.map((c) => ({
      canonical_key: c.canonical_key,
      role: c.role,
      share_pct: c.share_pct,
      usda_mapping: JSON.parse(c.overrides_json || "{}").usda_mapping ?? null,
    })),
  };
}

// Za'atar spice blend: local-only search; no za'atar/zaatar blend row exists.
const zaatarTerms = ["za'atar", "zaatar", "zatar", "spice blend", "sumac", "thyme", "sesame seed"];
const zaatarSearch = Object.fromEntries(zaatarTerms.map((t) => [t, { count: search(t).length, top: search(t).slice(0, 5) }]));
const zaatarCandidates = [
  { fdc_id: 170938, reason: "dried thyme only: misses sumac and sesame; za'atar is a multi-ingredient blend, not pure thyme" },
  { fdc_id: 170150, reason: "sesame seeds only: misses thyme and sumac" },
];
const zaatar = {
  canonical_key: "dish.lev.zaatar",
  dish_type: "single",
  local_search_only: true,
  approved_tiers: ["Foundation", "SR Legacy [2018-04]", "FNDDS"],
  search_terms: zaatarSearch,
  exact_match_found: false,
  defensible_close_proxy_found: false,
  rejected_candidates: zaatarCandidates.map((c) => ({ ...c, local: lookup(c.fdc_id) })),
  fdc_id: null,
  branded: false,
  invented_fdc: false,
  decision: "blocked_external_evidence",
  blocker: "local_usda_dataset_gap: no local za'atar spice-blend row and no local sumac row; a single local FDC cannot represent the multi-ingredient blend without fabricating a mapping",
  required_evidence: "external ingredient evidence for the za'atar blend (thyme + sumac + sesame + salt) or a mapped recipe decomposition; do not invent an FDC ID",
  current_dish_state: dishState("dish.lev.zaatar"),
};

// Laban drink: local-only search; SR Legacy 172225 (buttermilk, fluid, whole) is the close proxy.
const labanTerms = ["buttermilk", "yogurt drink", "laban", "ayran", "kefir", "cultured"];
const labanSearch = Object.fromEntries(labanTerms.map((t) => [t, { count: search(t).length, top: search(t).slice(0, 5) }]));
const labanChosenId = 172225;
const labanProof = lookup(labanChosenId);
const labanState = dishState("dish.gulf.laban-drink");
const labanComponent = labanState.components?.[0] ?? null;
const laban = {
  canonical_key: "dish.gulf.laban-drink",
  dish_type: "single",
  local_search_only: true,
  approved_tiers: ["Foundation", "SR Legacy [2018-04]", "FNDDS"],
  search_terms: labanSearch,
  exact_match_found: false,
  defensible_close_proxy_found: true,
  chosen_proxy: {
    ...labanProof,
    proxy_type: "close_proxy",
    reason: "Gulf laban drink is a cultured dairy beverage close to fluid buttermilk; local usda_foods has no laban/ayran/yogurt-drink entry, so whole fluid buttermilk SR Legacy 172225 is used as close_proxy with per-100g basis",
  },
  fdc_id: labanChosenId,
  branded: labanProof.is_branded,
  invented_fdc: false,
  decision: "promoted_full_single_source_verified",
  decomposition: {
    expected_component: "cmp.buttermilk",
    expected_share_pct: 100,
    current_component: labanComponent,
    share_pct_ok: Boolean(labanComponent && Math.abs(labanComponent.share_pct - 100) <= 0.05),
    fdc_matches: Boolean(labanComponent?.usda_mapping?.candidate_fdc_ids?.includes(labanChosenId)),
    proxy_flagged: labanComponent?.usda_mapping?.mapping_confidence === "close_proxy",
  },
  current_dish_state: labanState,
};

const labanValid =
  labanProof.exists &&
  labanProof.approved_dataset_tier &&
  !labanProof.is_branded &&
  labanProof.unit_match &&
  labanState.record_kind === "full" &&
  labanState.trust_tier === "single_source_verified" &&
  laban.decomposition.share_pct_ok &&
  laban.decomposition.fdc_matches &&
  laban.decomposition.proxy_flagged;
const zaatarValid =
  zaatar.decision === "blocked_external_evidence" &&
  zaatar.current_dish_state.record_kind === "catalog" &&
  zaatar.current_dish_state.review_status === "pending" &&
  zaatar.rejected_candidates.every((c) => c.local.exists && c.local.approved_dataset_tier && !c.local.is_branded);

db.close();
const report = {
  generated_at: new Date().toISOString(),
  pipeline_version: "v3.2-quick-wins-closeout",
  branded_rows_allowed: 0,
  single_dishes_checked: 2,
  dishes: [zaatar, laban],
  summary: {
    promoted_full: labanValid ? ["dish.gulf.laban-drink"] : [],
    blocked_external_evidence: zaatarValid ? ["dish.lev.zaatar"] : [],
    invented_fdc_ids: 0,
  },
  passed: labanValid && zaatarValid,
};
fs.writeFileSync(path.join(OUT, "v32-single-fdc-resolution.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(
  JSON.stringify(
    {
      passed: report.passed,
      summary: report.summary,
      zaatar: { decision: zaatar.decision, blocker: zaatar.blocker },
      laban: {
        decision: laban.decision,
        fdc_id: laban.fdc_id,
        dataset: labanProof.dataset,
        kcal: labanProof.local_values_per_100g?.kcal,
        state: { record_kind: labanState.record_kind, trust_tier: labanState.trust_tier },
        decomposition: laban.decomposition,
      },
    },
    null,
    2,
  ),
);
if (!report.passed) process.exit(1);
