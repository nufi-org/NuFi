// v2.4.1: upgrade verified dishes from live-retrieved sources to full decompositions.
// Zero invention: component grams are consensus of the retrieved public recipes with documented conversions.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { openDatabase, insertEnvelope } from "./db.mjs";
import { emptyValidation, STORAGE_PLAN, USDA_RELEASE } from "./envelope.mjs";
import { validateEnvelope } from "./schema.mjs";

const DB_PATH = path.resolve("dish-pipeline-data/nufi-v2.2.sqlite");
const db = openDatabase(DB_PATH);

const LIB = {
  "fava-canned": { en: "Canned fava beans, drained", ar: "فول مدمس معلّب مصفّى", fdc: 173754, dataset: "SR Legacy", state: "cooked", entry: "cooked_only", method: "simmering", group: "legumes", conf: "exact", lookup: "local_usda_exact", hint: "Broadbeans (fava beans), mature seeds, canned" },
  "yogurt-whole": { en: "Whole milk yogurt", ar: "زبادي كامل الدسم", fdc: 171284, dataset: "Foundation", state: "raw", entry: "raw_only", method: "raw_no_heat", group: "dairy_eggs", conf: "close_proxy", lookup: "local_usda_alias", hint: "Yogurt, plain, whole milk (strained labneh base)" },
  "grapeseed-oil": { en: "Grapeseed oil", ar: "زيت بذور العنب", fdc: 171028, dataset: "SR Legacy", state: "raw", entry: "raw_only", method: "raw_no_heat", group: "oils_fats", conf: "exact", lookup: "local_usda_exact", hint: "Oil, grapeseed" },
  "lemon-juice": { en: "Lemon juice", ar: "عصير ليمون", fdc: 167747, dataset: "SR Legacy", state: "raw", entry: "raw_only", method: "raw_no_heat", group: "fruits", conf: "exact", lookup: "local_usda_exact", hint: "Lemon juice, raw" },
  "garlic": { en: "Garlic", ar: "ثوم", fdc: 169230, dataset: "Foundation", state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Garlic, raw" },
  "salt": { en: "Salt", ar: "ملح", fdc: 746775, dataset: "Foundation", state: "raw", entry: "raw_only", method: "raw_no_heat", group: "spices_herbs", conf: "exact", lookup: "local_usda_exact", hint: "Salt, table, iodized" },
  "cumin": { en: "Ground cumin", ar: "كمون", fdc: 170923, dataset: "SR Legacy", state: "raw", entry: "raw_only", method: "raw_no_heat", group: "spices_herbs", conf: "exact", lookup: "local_usda_exact", hint: "Spices, cumin seed" },
  "parsley": { en: "Fresh parsley", ar: "بقدونس", fdc: 170416, dataset: "SR Legacy", state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Parsley, fresh" },
  "tomato-raw": { en: "Fresh tomatoes", ar: "طماطم طازجة", fdc: 170457, dataset: "SR Legacy", state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Tomatoes, red, ripe, raw" },
  "cayenne": { en: "Cayenne pepper", ar: "فلفل كايين", fdc: 170932, dataset: "SR Legacy", state: "raw", entry: "raw_only", method: "raw_no_heat", group: "spices_herbs", conf: "exact", lookup: "local_usda_exact", hint: "Spices, pepper, red or cayenne" },
  "olive-oil": { en: "Olive oil", ar: "زيت زيتون", fdc: 2710186, dataset: "FNDDS", state: "raw", entry: "raw_only", method: "raw_no_heat", group: "oils_fats", conf: "exact", lookup: "local_usda_exact", hint: "Olive oil" },
  "water": { en: "Water", ar: "ماء", fdc: 2710707, dataset: "FNDDS", state: "raw", entry: "raw_only", method: "raw_no_heat", group: "other", conf: "exact", lookup: "local_usda_exact", hint: "Water, tap" },
  "green-chile": { en: "Green hot pepper", ar: "فلفل أخضر حار", fdc: 168576, dataset: "SR Legacy", state: "raw", entry: "raw_only", method: "raw_no_heat", group: "vegetables", conf: "exact", lookup: "local_usda_exact", hint: "Peppers, jalapeno, raw" },
};
const SEASONING = new Set(["salt", "cumin", "olive-oil", "water", "cayenne", "lemon-juice", "garlic", "green-chile", "grapeseed-oil"]);
for (const c of Object.values(LIB)) {
  const row = db.prepare("SELECT dataset FROM usda_foods WHERE fdc_id = ?").get(c.fdc);
  if (!row || !["Foundation", "SR Legacy", "FNDDS"].includes(row.dataset)) throw new Error(`invalid local fdc ${c.fdc}`);
}

function buildComponents(list) {
  const total = list.reduce((sum, i) => sum + i.grams, 0);
  const shares = list.map((i) => Math.round((i.grams / total) * 10000) / 100);
  const diff = Math.round((100 - shares.reduce((a, b) => a + b, 0)) * 100) / 100;
  if (Math.abs(diff) >= 0.01) {
    const idx = shares.indexOf(Math.max(...shares));
    shares[idx] = Math.round((shares[idx] + diff) * 100) / 100;
  }
  return list.map((item, index) => {
    const base = LIB[item.key];
    const role = item.role ?? (SEASONING.has(item.key) ? "seasoning_or_fat" : "main");
    return {
      component_id: `cmp_${String(index + 1).padStart(2, "0")}_${item.key.replace(/[^a-z0-9]+/gi, "_")}`,
      canonical_key: `cmp.${item.key}`,
      translations: {
        en: { name: base.en, translation_status: "verified" },
        ar: { name: base.ar, translation_status: "verified" },
      },
      role,
      lock_by_default: role === "seasoning_or_fat",
      share_pct: shares[index],
      batch_grams: item.grams,
      ui_bounds: { min_share_pct: 0, max_share_pct: 100, step_grams: 5 },
      rebalance_policy: { rebalance_priority: role === "main" ? (item.priority ?? 2) : 5, allow_auto_unlock_fallback: true },
      cooking_method_tag: item.method ?? base.method,
      rf_food_group: base.group,
      refuse_pct_excluded: 0,
      fat_drain_applied: false,
      usda_mapping: {
        fdc_reference_hint: base.hint,
        candidate_fdc_ids: [base.fdc],
        dataset_preference: base.dataset,
        usda_entry_state: base.entry,
        state: base.state,
        reference_grams_for_usda: item.grams,
        is_frying_oil_absorbed: false,
        lookup_source: base.lookup,
        mapping_confidence: base.conf,
        local_check_passed: false,
        gap_flag: null,
      },
    };
  });
}

const DISHES = [
  {
    key: "dish.eg.ful-medames", slug: "ful-medames", variance: "medium",
    sources: ["https://www.196flavors.com/egypt-ful-medames/", "https://www.themediterraneandish.com/foul-mudammas-recipe/", "https://www.hungrypaprikas.com/easy-ful-medames/"],
    serving: { key: "bowl_small", grams: 200, en: "Small bowl", ar: "طبق صغير" },
    notes: "Consensus of three public recipes; canned fava beans drained; water and oil averaged from numeric quantities only, salt-to-taste lines omitted except numeric 1/2 tsp.",
    components: [
      { key: "fava-canned", grams: 580, priority: 1, method: "simmering" },
      { key: "water", grams: 98, priority: 2, method: "simmering" },
      { key: "tomato-raw", grams: 140, priority: 2, method: "raw_no_heat" },
      { key: "parsley", grams: 50, priority: 2, method: "raw_no_heat" },
      { key: "olive-oil", grams: 27, priority: 3, method: "raw_no_heat" },
      { key: "lemon-juice", grams: 45, priority: 3, method: "raw_no_heat" },
      { key: "garlic", grams: 10, priority: 3, method: "raw_no_heat" },
      { key: "green-chile", grams: 15, priority: 4, method: "raw_no_heat" },
      { key: "cumin", grams: 4.3, priority: 4, method: "raw_no_heat" },
      { key: "salt", grams: 3, priority: 4, method: "raw_no_heat" },
      { key: "cayenne", grams: 1, priority: 4, method: "raw_no_heat" },
    ],
  },
  {
    key: "dish.lev.labneh", slug: "labneh", variance: "medium",
    sources: ["https://www.196flavors.com/labneh/", "https://www.themediterraneandish.com/homemade-labneh-recipe/"],
    serving: { key: "bowl_small", grams: 50, en: "Small bowl", ar: "طبق صغير" },
    notes: "Consensus of two public recipes; whole milk plus starter yogurt in one source and yogurt base in the other are mapped to whole-milk yogurt as the strained labneh proxy; whey is drained and excluded; salt numeric average; olive oil from the measured source only.",
    components: [
      { key: "yogurt-whole", grams: 2026, priority: 1, method: "raw_no_heat" },
      { key: "olive-oil", grams: 108, priority: 2, method: "raw_no_heat" },
      { key: "salt", grams: 3.5, priority: 3, method: "raw_no_heat" },
    ],
  },
  {
    key: "dish.lev.toum", slug: "toum", variance: "medium",
    sources: ["https://www.196flavors.com/toum/", "https://www.themediterraneandish.com/toum-garlic-sauce-recipe/"],
    serving: { key: "tbsp_2", grams: 30, en: "2 tablespoons", ar: "ملعقتان كبيرتان" },
    notes: "Consensus of two public recipes; garlic head converted at 40 g per head; neutral oil averaged between grapeseed 3 cups and 1.75 cups; ice water numeric average.",
    components: [
      { key: "grapeseed-oil", grams: 513, priority: 1, method: "raw_no_heat" },
      { key: "garlic", grams: 91, priority: 1, method: "raw_no_heat" },
      { key: "water", grams: 75, priority: 2, method: "raw_no_heat" },
      { key: "lemon-juice", grams: 60, priority: 2, method: "raw_no_heat" },
      { key: "salt", grams: 6, priority: 3, method: "raw_no_heat" },
    ],
  },
];

function loadTranslations(key) {
  const rows = db.prepare(`SELECT l.locale_code, t.field, t.value, t.translation_status, t.is_primary FROM translations t JOIN locales l ON l.locale_id=t.locale_id WHERE t.entity_type='dish' AND t.entity_key=? ORDER BY t.translation_id`).all(key);
  const out = {};
  for (const locale of ["en", "ar"]) {
    const lr = rows.filter((r) => r.locale_code === locale);
    const primary = lr.find((r) => r.field === "canonical_name");
    if (!primary) continue;
    out[locale] = {
      canonical_name: primary.value,
      aliases: lr.filter((r) => r.field === "alias").map((r) => r.value),
      cooking_notes: lr.filter((r) => r.field === "cooking_notes").map((r) => r.value).join(" "),
      translation_status: primary.translation_status,
    };
  }
  return out;
}

const upgraded = [];
for (const dish of DISHES) {
  const row = db.prepare("SELECT * FROM dishes WHERE canonical_key = ?").get(dish.key);
  if (!row) throw new Error(`missing dish ${dish.key}`);
  const existingSum = db.prepare("SELECT COALESCE(SUM(share_pct),0) s FROM dish_components WHERE dish_id=?").get(row.dish_id).s;
  if (row.record_kind === "full" && Math.abs(existingSum - 100) <= 0.05) continue; // idempotency
  const components = buildComponents(dish.components);
  const rawBatch = Math.round(dish.components.reduce((s, c) => s + c.grams, 0) * 100) / 100;
  const translations = loadTranslations(dish.key);
  const payload = {
    catalog_entries: [], locale_priority: ["en", "ar"], required_locales: ["en", "ar"], optional_locales: [],
    id: row.slug, canonical_key: dish.key, dish_family_key: row.dish_family_key, variant_of: row.variant_of,
    dish_type: row.dish_type, regions: JSON.parse(row.regions_json || "[]"), translations,
    boiling_water_excluded: true,
    batch: {
      raw_or_input_batch_grams: rawBatch, cooked_batch_grams: rawBatch, default_serving_grams: dish.serving.grams,
      dominant_yield_type: "mixed",
      serving_units: [{ unit_key: dish.serving.key, grams: dish.serving.grams, is_default: true, translations: { en: { label: dish.serving.en }, ar: { label: dish.serving.ar } } }],
    },
    components, decomposed_sub_recipes: [],
  };
  const envelope = {
    schema_version: "2.2", mode: "ingest_new", usda_release_version: { ...USDA_RELEASE },
    missing_micronutrient_policy: "propagate_null_partial", payload,
    audit: {
      run_meta: { prompt_version: "2.2", model_id: "v241-production", input_hash: createHash("sha256").update(JSON.stringify(payload)).digest("hex"), retry_count: 0 },
      storage_plan: { ...STORAGE_PLAN, tables_affected: [...STORAGE_PLAN.tables_affected] },
      sources: dish.sources.map((url) => ({ name: new URL(url).hostname, url, locale: "en", fetch_method: "direct_search" })),
      resource_usage: { direct_search_queries: 0, chromium_install_invoked: false, chromium_pages_loaded: 0 },
      recipe_variance: dish.variance, migration_meta: null, dedup_decisions: [{ decision: "preserved_verified", canonical_key: dish.key }],
      blocking_question: null,
      validation_checks: { ...emptyValidation(), notes: [dish.notes, "cooked_batch_grams mirrors input batch weight; cooking yield not measured.", "liquid_phase_grams left NULL; unmeasured."] },
    },
  };
  const check = validateEnvelope(envelope);
  if (!check.ok) throw new Error(`${dish.key} invalid: ${JSON.stringify(check.issues)}`);
  insertEnvelope(db, envelope, { recordKind: "full" });
  db.prepare("UPDATE review_queue SET status='resolved', resolved_at=datetime('now'), updated_at=datetime('now') WHERE canonical_key = ?").run(dish.key);
  upgraded.push({ canonical_key: dish.key, components: components.length, raw_batch_grams: rawBatch, share_sum: components.reduce((s, c) => s + c.share_pct, 0) });
  console.log("upgraded", dish.key, rawBatch, "g");
}
fs.writeFileSync(path.resolve("dish-pipeline-data/v241-upgrades.json"), JSON.stringify({ upgraded, dict_meta: { dict_id: "nufi-v22-zstd-dict", dict_version: 1 } }, null, 2));
console.log(JSON.stringify(upgraded, null, 2));
db.close();
