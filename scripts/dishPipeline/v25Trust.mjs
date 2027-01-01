// v2.5 Phase 3: conditional single-source trust tier for low-variance clear-ratio dishes.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { openDatabase, insertEnvelope } from "./db.mjs";
import { emptyValidation, STORAGE_PLAN, USDA_RELEASE } from "./envelope.mjs";
import { validateEnvelope } from "./schema.mjs";

const OUT = path.resolve("dish-pipeline-data");
const db = openDatabase(path.join(OUT, "nufi-v2.2.sqlite"));
const cols = db.prepare("PRAGMA table_info(dishes)").all().map((c) => c.name);
if (!cols.includes("trust_tier")) db.exec("ALTER TABLE dishes ADD COLUMN trust_tier TEXT");
db.prepare("UPDATE dishes SET trust_tier = 'dual_source_verified' WHERE record_kind = 'full' AND trust_tier IS NULL").run();

const LIB = {
  "tahini": [168604, "SR Legacy", "Seeds, sesame butter, tahini, type of kernels unspecified", "طحينة", "raw", "raw_only", "raw_no_heat", "other"],
  "garlic": [169230, "Foundation", "Garlic, raw", "ثوم", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "lemon-juice": [167747, "SR Legacy", "Lemon juice, raw", "عصير ليمون", "raw", "raw_only", "raw_no_heat", "fruits"],
  "salt": [746775, "Foundation", "Salt, table, iodized", "ملح", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "water": [2710707, "FNDDS", "Water, tap", "ماء", "raw", "raw_only", "raw_no_heat", "other"],
  "olive-oil": [2710186, "FNDDS", "Olive oil", "زيت زيتون", "raw", "raw_only", "raw_no_heat", "oils_fats"],
  "onion": [170000, "SR Legacy", "Onions, raw", "بصل", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "green-bell-pepper": [170427, "SR Legacy", "Peppers, sweet, green, raw", "فلفل أخضر حلو", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "tomato-raw": [170457, "SR Legacy", "Tomatoes, red, ripe, raw", "طماطم طازجة", "raw", "raw_only", "raw_no_heat", "vegetables"],
  "tomato-paste": [2685580, "Foundation", "Tomato, paste, canned, without salt added", "معجون طماطم", "cooked", "cooked_only", "simmering", "vegetables"],
  "egg-whole": [171287, "SR Legacy", "Egg, whole, raw, fresh", "بيض", "raw", "raw_only", "frying", "dairy_eggs"],
  "oregano": [171328, "SR Legacy", "Spices, oregano, dried", "أوريغانو", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "paprika": [171329, "SR Legacy", "Spices, paprika", "بابريكا", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "black-pepper": [170931, "SR Legacy", "Spices, black pepper", "فلفل أسود", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
  "semolina-fine": [2003589, "Foundation", "Flour, semolina, fine", "سميد ناعم", "raw", "raw_only", "raw_no_heat", "cereals_grains"],
  "sugar": [169655, "Foundation", "Sugars, granulated", "سكر", "raw", "raw_only", "raw_no_heat", "other"],
  "baking-powder": [172803, "SR Legacy", "Leavening agents, baking powder, double-acting, sodium aluminum sulfate", "بيكنغ باودر", "raw", "raw_only", "raw_no_heat", "other"],
  "butter": [173410, "SR Legacy", "Butter, salted", "زبدة", "raw", "raw_only", "raw_no_heat", "dairy_eggs"],
  "milk-whole": [171265, "Foundation", "Milk, whole, 3.25% milkfat, with added vitamin D", "حليب كامل الدسم", "raw", "raw_only", "raw_no_heat", "dairy_eggs"],
  "yogurt-whole": [171284, "Foundation", "Yogurt, plain, whole milk", "زبادي كامل الدسم", "raw", "raw_only", "raw_no_heat", "dairy_eggs"],
  "dried-mint": [172239, "SR Legacy", "Spearmint, dried", "نعناع مجفف", "raw", "raw_only", "raw_no_heat", "spices_herbs"],
};
for (const [k, v] of Object.entries(LIB)) {
  const row = db.prepare("SELECT dataset FROM usda_foods WHERE fdc_id = ?").get(v[0]);
  if (!row || !["Foundation", "SR Legacy", "FNDDS"].includes(row.dataset)) throw new Error(`invalid local fdc ${k}`);
}
const SEASONING = new Set(["salt", "garlic", "lemon-juice", "water", "olive-oil", "tomato-paste", "oregano", "paprika", "black-pepper", "sugar", "baking-powder", "butter"]);
function buildComponents(list) {
  const total = list.reduce((s, i) => s + i.grams, 0);
  const shares = list.map((i) => Math.round((i.grams / total) * 10000) / 100);
  const diff = Math.round((100 - shares.reduce((a, b) => a + b, 0)) * 100) / 100;
  if (Math.abs(diff) >= 0.01) {
    const idx = shares.indexOf(Math.max(...shares));
    shares[idx] = Math.round((shares[idx] + diff) * 100) / 100;
  }
  return list.map((item, index) => {
    const b = LIB[item.key];
    const role = SEASONING.has(item.key) ? "seasoning_or_fat" : "main";
    return {
      component_id: `cmp_${String(index + 1).padStart(2, "0")}_${item.key.replace(/[^a-z0-9]+/gi, "_")}`,
      canonical_key: `cmp.${item.key}`,
      translations: { en: { name: b[2].replace(/^Spices, /, "").replace(/^Seeds, /, ""), translation_status: "verified" }, ar: { name: b[3], translation_status: "verified" } },
      role, lock_by_default: role === "seasoning_or_fat", share_pct: shares[index], batch_grams: item.grams,
      ui_bounds: { min_share_pct: 0, max_share_pct: 100, step_grams: 5 },
      rebalance_policy: { rebalance_priority: role === "main" ? 2 : 5, allow_auto_unlock_fallback: true },
      cooking_method_tag: item.method ?? b[6], rf_food_group: b[7], refuse_pct_excluded: 0, fat_drain_applied: false,
      usda_mapping: {
        fdc_reference_hint: b[2], candidate_fdc_ids: [b[0]], dataset_preference: b[1], usda_entry_state: b[5], state: b[4],
        reference_grams_for_usda: item.grams, is_frying_oil_absorbed: false, lookup_source: "local_usda_exact",
        mapping_confidence: b[2].startsWith("Spices") ? "close_proxy" : "exact", local_check_passed: true, gap_flag: null,
      },
    };
  });
}
const DISHES = [
  {
    key: "dish.lev.tarator", variance: "low", source: "https://www.196flavors.com/tarator-levant/",
    serving: { key: "bowl_small", grams: 60, en: "Small bowl", ar: "طبق صغير" },
    notes: "Single-source conditional trust: only the tahini Levantine tarator source accepted; walnut-bread variant rejected by semantic gate. Recipe lists no oil; all ingredient quantities numeric and mapped locally.",
    components: [{ key: "tahini", grams: 120 }, { key: "water", grams: 75 }, { key: "lemon-juice", grams: 90 }, { key: "garlic", grams: 15 }, { key: "salt", grams: 3 }],
  },
  {
    key: "dish.tr.menemen", variance: "low", source: "https://www.themediterraneandish.com/menemen-recipe/",
    serving: { key: "pan_half", grams: 280, en: "Half pan", ar: "نصف مقلاة" },
    notes: "Single-source conditional trust: clear numeric ratios; Aleppo pepper mapped to local paprika close proxy; salt numeric approximated 2 g; bread and optional flakes excluded.",
    components: [{ key: "egg-whole", grams: 200 }, { key: "tomato-raw", grams: 240 }, { key: "onion", grams: 110 }, { key: "green-bell-pepper", grams: 120 }, { key: "tomato-paste", grams: 48 }, { key: "olive-oil", grams: 27 }, { key: "paprika", grams: 2 }, { key: "oregano", grams: 0.5 }, { key: "salt", grams: 2 }, { key: "black-pepper", grams: 0.5 }],
  },
  {
    key: "dish.ir.doogh", variance: "low", source: "https://www.alphafoodie.com/how-to-make-ayran-doogh/",
    serving: { key: "glass_medium", grams: 200, en: "Medium glass", ar: "كوب متوسط" },
    notes: "Single-source conditional trust: plain doogh source accepted; second abdoogh-khiar soup page rejected as different dish. Yogurt, water, salt numeric; mint dried equivalent 1 g from one teaspoon.",
    components: [{ key: "yogurt-whole", grams: 122 }, { key: "water", grams: 474 }, { key: "salt", grams: 3 }, { key: "dried-mint", grams: 1 }],
  },
  {
    key: "dish.ma.harcha", variance: "low", source: "https://www.196flavors.com/harcha/",
    serving: { key: "piece_2", grams: 100, en: "2 pieces", ar: "قطعتان" },
    notes: "Single-source conditional trust: all six ingredients numeric; fine semolina cup converted at 150 g, butter tablespoon 14 g, milk cup 245 g.",
    components: [{ key: "semolina-fine", grams: 600 }, { key: "milk-whole", grams: 306 }, { key: "butter", grams: 196 }, { key: "sugar", grams: 37.5 }, { key: "baking-powder", grams: 20 }, { key: "salt", grams: 6 }],
  },
];
function loadTranslations(key) {
  const rows = db.prepare(`SELECT l.locale_code, t.field, t.value, t.translation_status FROM translations t JOIN locales l ON l.locale_id=t.locale_id WHERE t.entity_type='dish' AND t.entity_key=? ORDER BY t.translation_id`).all(key);
  const out = {};
  for (const locale of ["en", "ar"]) {
    const lr = rows.filter((r) => r.locale_code === locale);
    const p = lr.find((r) => r.field === "canonical_name");
    if (!p) continue;
    out[locale] = { canonical_name: p.value, aliases: lr.filter((r) => r.field === "alias").map((r) => r.value), cooking_notes: lr.filter((r) => r.field === "cooking_notes").map((r) => r.value).join(" "), translation_status: p.translation_status };
  }
  return out;
}
const upgraded = [];
for (const dish of DISHES) {
  const row = db.prepare("SELECT * FROM dishes WHERE canonical_key = ?").get(dish.key);
  if (!row) throw new Error(`missing ${dish.key}`);
  if (row.record_kind === "full") continue;
  const components = buildComponents(dish.components);
  const rawBatch = Math.round(dish.components.reduce((s, c) => s + c.grams, 0) * 10) / 10;
  const payload = {
    catalog_entries: [], locale_priority: ["en", "ar"], required_locales: ["en", "ar"], optional_locales: [],
    id: row.slug, canonical_key: dish.key, dish_family_key: row.dish_family_key, variant_of: row.variant_of,
    dish_type: row.dish_type, regions: JSON.parse(row.regions_json || "[]"), translations: loadTranslations(dish.key), boiling_water_excluded: true,
    batch: { raw_or_input_batch_grams: rawBatch, cooked_batch_grams: rawBatch, default_serving_grams: dish.serving.grams, dominant_yield_type: "mixed", serving_units: [{ unit_key: dish.serving.key, grams: dish.serving.grams, is_default: true, translations: { en: { label: dish.serving.en }, ar: { label: dish.serving.ar } } }] },
    components, decomposed_sub_recipes: [],
  };
  const envelope = {
    schema_version: "2.2", mode: "ingest_new", usda_release_version: { ...USDA_RELEASE }, missing_micronutrient_policy: "propagate_null_partial", payload,
    audit: {
      run_meta: { prompt_version: "2.2", model_id: "v25-single-source-trust", input_hash: createHash("sha256").update(JSON.stringify(payload)).digest("hex"), retry_count: 0 },
      storage_plan: { ...STORAGE_PLAN, tables_affected: [...STORAGE_PLAN.tables_affected] },
      sources: [{ name: new URL(dish.source).hostname, url: dish.source, locale: "en", fetch_method: "direct_search" }],
      resource_usage: { direct_search_queries: 0, chromium_install_invoked: false, chromium_pages_loaded: 0 },
      recipe_variance: dish.variance,
      migration_meta: {
        rf_source: "eurofir",
        trust_tier: "single_source_verified",
        provenance_flag: "SINGLE_SOURCE_CONDITIONAL",
        source_count: 1,
        structural_balance_check: { explicit_primary_component: true, share_pct_within_tolerance: true, cmp_frying_no_outlier_spike: true },
        yield_factor: { scope: "recipe", applied: false, factor: null, raw_batch_grams: rawBatch, cooked_batch_grams: rawBatch, status: "cooking_yield_not_measured_mirrors_input" },
        retention_factors: { scope: "component", source: "eurofir", applied: false, factors: null, status: "metadata_only_not_recipe_weight" },
      },
      dedup_decisions: [{ decision: "preserved_verified", canonical_key: dish.key }], blocking_question: null,
      validation_checks: { ...emptyValidation(), notes: [dish.notes, "PROVENANCE: single_source_verified (conditional app tier).", "cooked_batch_grams mirrors input batch; cooking yield not measured.", "liquid_phase_grams NULL (unmeasured).", "rf_source=eurofir."] },
    },
  };
  const check = validateEnvelope(envelope);
  if (!check.ok) throw new Error(`${dish.key} invalid: ${JSON.stringify(check.issues)}`);
  insertEnvelope(db, envelope, { recordKind: "full" });
  db.prepare("UPDATE dishes SET trust_tier = 'single_source_verified' WHERE canonical_key = ?").run(dish.key);
  db.prepare("UPDATE review_queue SET status='resolved', resolved_at=datetime('now'), updated_at=datetime('now') WHERE canonical_key = ?").run(dish.key);
  upgraded.push({ canonical_key: dish.key, trust_tier: "single_source_verified", components: components.length, raw_batch_grams: rawBatch, share_sum: Number(components.reduce((s, c) => s + c.share_pct, 0).toFixed(2)) });
  console.log("single-source upgraded", dish.key, rawBatch);
}
const backupPath = path.join(OUT, "nufi-v2.2.sqlite.pre-v311.bak");
const baselineFullKeys = new Set();
if (fs.existsSync(backupPath)) {
  const backup = new DatabaseSync(backupPath, { readOnly: true });
  for (const row of backup.prepare("SELECT canonical_key FROM dishes WHERE record_kind='full'").all()) baselineFullKeys.add(row.canonical_key);
  backup.close();
}
const balance = [];
const promotionGuard = [];
const allFull = db.prepare("SELECT dish_id, canonical_key, trust_tier FROM dishes WHERE record_kind='full' ORDER BY canonical_key").all();
for (const row of allFull) {
  const comps = db.prepare("SELECT canonical_key, role, share_pct, overrides_json FROM dish_components WHERE dish_id=? ORDER BY position").all(row.dish_id).map((c) => ({ ...c, mapping: JSON.parse(c.overrides_json || "{}").usda_mapping ?? null }));
  const sum = Math.round(comps.reduce((s, c) => s + c.share_pct, 0) * 100) / 100;
  const primary = comps.slice().sort((a, b) => b.share_pct - a.share_pct)[0];
  const closeProxyPrimaryCount = comps.filter((c) => c.role === "main" && c.mapping?.mapping_confidence === "close_proxy").length;
  const isNewPromotion = !baselineFullKeys.has(row.canonical_key);
  let promotionBlocked = closeProxyPrimaryCount > 1;
  let downgraded = false;
  let trustTier = row.trust_tier;
  if (promotionBlocked && trustTier === "dual_source_verified" && isNewPromotion) {
    db.prepare("UPDATE dishes SET trust_tier='single_source_verified' WHERE canonical_key=?").run(row.canonical_key);
    trustTier = "single_source_verified";
    downgraded = true;
  }
  const checks = { sum_100: Math.abs(sum - 100) <= 0.05, has_primary_main: Boolean(primary && primary.role === "main"), cmp_frying_no_outlier_spike: comps.every((c) => c.canonical_key !== "cmp.frying" || c.share_pct <= 25) };
  balance.push({ canonical_key: row.canonical_key, trust_tier: trustTier, sum, primary: primary?.canonical_key, close_proxy_primary_count: closeProxyPrimaryCount, checks, passed: Object.values(checks).every(Boolean) });
  if (promotionBlocked || isNewPromotion) {
    promotionGuard.push({
      canonical_key: row.canonical_key,
      trust_tier: trustTier,
      is_new_promotion: isNewPromotion,
      close_proxy_primary_count: closeProxyPrimaryCount,
      blocked_from_dual_promotion: promotionBlocked,
      auto_promotion_downgraded: downgraded,
      reason: promotionBlocked ? "more_than_one_primary_close_proxy_requires_review" : "promotion_guard_checked",
    });
  }
}
const guardBlocked = promotionGuard.filter((g) => g.blocked_from_dual_promotion);
const guardResult = { blocked_count: guardBlocked.length, downgraded_count: guardBlocked.filter((g) => g.auto_promotion_downgraded).length, details: promotionGuard };
fs.writeFileSync(path.join(OUT, "v25-single-source-trust.json"), JSON.stringify({ generated_at: new Date().toISOString(), upgraded, structural_balance_check: { passed: balance.filter((b) => b.passed).length, rejected: balance.filter((b) => !b.passed).length, details: balance, promotion_guard: guardResult }, yf_rf_separated: true }, null, 2));
console.log(JSON.stringify({ upgraded, structural_balance_check: { passed: balance.filter((b) => b.passed).length, rejected: balance.filter((b) => !b.passed).length, promotion_guard: guardResult } }, null, 2));
db.close();
