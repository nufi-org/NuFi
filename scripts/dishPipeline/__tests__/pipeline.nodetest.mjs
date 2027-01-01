import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  insertEnvelope,
  openDatabase,
  readUsdaFood,
  upsertUsdaFood,
  validateCandidateIds,
} from "../db.mjs";
import {
  COMPONENT_FLAGS,
  DISH_FLAGS,
  getNutrientAmount,
  hasFlag,
  packSparseNutrients,
  unpackSparseNutrients,
} from "../nutrients.mjs";
import { runBatch } from "../runner.mjs";
import { validateEnvelope } from "../schema.mjs";
import { createSourceFetcher } from "../sources.mjs";
import {
  migrateDatabaseCompact,
  readCompactBundle,
  writeCompactBundle,
} from "../migrateCompact.mjs";

function makeEnvelope({ key = "dish.egypt.koshari", ids = [169756], required = ["en", "ar"] } = {}) {
  return {
    schema_version: "2.2",
    mode: "ingest_new",
    usda_release_version: { foundation: "local", sr_legacy: "2018-04", fndds: "local" },
    missing_micronutrient_policy: "propagate_null_partial",
    payload: {
      catalog_entries: [],
      locale_priority: ["en", "ar"],
      required_locales: required,
      optional_locales: [],
      id: key.split(".").pop(),
      canonical_key: key,
      dish_family_key: "family.koshari",
      variant_of: null,
      dish_type: "composite",
      regions: ["EG"],
      translations: {
        en: { canonical_name: "Koshari", aliases: ["koshary"], cooking_notes: "", translation_status: "verified" },
        ar: { canonical_name: "كشري", aliases: ["كشرى"], cooking_notes: "", translation_status: "verified" },
      },
      boiling_water_excluded: true,
      batch: {
        raw_or_input_batch_grams: 1000,
        cooked_batch_grams: 900,
        default_serving_grams: 450,
        dominant_yield_type: "mixed",
        serving_units: [
          {
            unit_key: "bowl_medium",
            grams: 450,
            is_default: true,
            translations: { en: { label: "Medium bowl" }, ar: { label: "طبق متوسط" } },
          },
        ],
      },
      components: [
        {
          component_id: "cmp_01",
          canonical_key: "cmp.rice_white_cooked",
          translations: {
            en: { name: "Cooked white rice", translation_status: "verified" },
            ar: { name: "أرز أبيض مطبوخ", translation_status: "verified" },
          },
          role: "main",
          lock_by_default: false,
          share_pct: 60,
          batch_grams: 400,
          ui_bounds: { min_share_pct: 20, max_share_pct: 80, step_grams: 10 },
          rebalance_policy: { rebalance_priority: 1, allow_auto_unlock_fallback: true },
          cooking_method_tag: "boiling",
          rf_food_group: "cereals_grains",
          refuse_pct_excluded: 0,
          fat_drain_applied: false,
          usda_mapping: {
            fdc_reference_hint: "Rice, white, long-grain, regular, cooked",
            candidate_fdc_ids: ids,
            dataset_preference: "SR Legacy",
            usda_entry_state: "cooked_only",
            state: "cooked",
            reference_grams_for_usda: 400,
            is_frying_oil_absorbed: false,
            lookup_source: "local_usda_exact",
            mapping_confidence: "exact",
            local_check_passed: true,
            gap_flag: null,
          },
        },
        {
          component_id: "cmp_02",
          canonical_key: "cmp.lentils_cooked",
          translations: {
            en: { name: "Cooked lentils", translation_status: "verified" },
            ar: { name: "عدس مطبوخ", translation_status: "verified" },
          },
          role: "main",
          lock_by_default: false,
          share_pct: 40,
          batch_grams: 250,
          ui_bounds: { min_share_pct: 10, max_share_pct: 70, step_grams: 10 },
          rebalance_policy: { rebalance_priority: 2, allow_auto_unlock_fallback: false },
          cooking_method_tag: "boiling",
          rf_food_group: "legumes",
          refuse_pct_excluded: 0,
          fat_drain_applied: false,
          usda_mapping: {
            fdc_reference_hint: "Lentils, mature seeds, cooked, boiled",
            candidate_fdc_ids: ids,
            dataset_preference: "SR Legacy",
            usda_entry_state: "cooked_only",
            state: "cooked",
            reference_grams_for_usda: 250,
            is_frying_oil_absorbed: false,
            lookup_source: "local_usda_exact",
            mapping_confidence: "exact",
            local_check_passed: true,
            gap_flag: null,
          },
        },
      ],
      decomposed_sub_recipes: [],
    },
    audit: {
      run_meta: { prompt_version: "2.2", model_id: "test", input_hash: "abc", retry_count: 0 },
      storage_plan: {
        target_runtime_db: "sqlite_normalized",
        distribution_format: "zstd_dict_bundle",
        deduplicate_translations: true,
        sparse_overrides_enabled: true,
        bitmask_flags_enabled: true,
        audit_table_isolated: true,
        database_migration_scope: "single_record",
        tables_affected: [
          "usda_foods", "components", "translations", "dishes",
          "dish_components", "ingestion_audit", "review_queue",
        ],
      },
      sources: [{ name: "Legacy", url: "https://example.org/koshari", locale: "en", fetch_method: "legacy_payload" }],
      resource_usage: { direct_search_queries: 0, chromium_install_invoked: false, chromium_pages_loaded: 0 },
      recipe_variance: "low",
      migration_meta: null,
      dedup_decisions: [],
      blocking_question: null,
      validation_checks: {
        sum_share_pct: 100,
        missing_required_locales: [],
        needs_human_review: false,
        review_reasons: [],
        computed_status: "ready_for_ingest",
        notes: [],
      },
    },
  };
}

test("sparse nutrient packing preserves Missing != Zero", () => {
  const packed = packSparseNutrients([
    { slot: 0, amount: 130 },
    { slot: 1, amount: null },
    { slot: 2, amount: undefined },
    { slot: 3, amount: 2.5 },
  ]);
  assert.equal(packed.presentCount, 2);
  const map = unpackSparseNutrients(packed.bitmask, packed.packed);
  assert.equal(getNutrientAmount(map, 0), 130);
  assert.equal(getNutrientAmount(map, 1), null);
  assert.equal(getNutrientAmount(map, 2), null);
  assert.equal(getNutrientAmount(map, 3), 2.5);
  assert.equal(map.has(1), false);
});

test("schema validator rejects bad share sums and accepts a valid envelope", () => {
  const envelope = makeEnvelope();
  assert.equal(validateEnvelope(envelope).ok, true);
  const bad = makeEnvelope();
  bad.payload.components[0].share_pct = 55;
  const result = validateEnvelope(bad);
  assert.equal(result.ok, false);
  assert.match(result.issues.map((i) => i.message).join(";"), /share_pct sum/);
});

test("SQLite storage: bitmask flags and isolated audit/review tables", () => {
  const db = openDatabase(":memory:");
  upsertUsdaFood(db, {
    fdc_id: 169756,
    dataset: "SR Legacy",
    description_en: "Rice, white, cooked",
    nutrients: [
      { slot: 0, amount: 130 },
      { slot: 1, amount: null },
    ],
  });
  const food = readUsdaFood(db, 169756);
  assert.equal(getNutrientAmount(food.nutrients, 0), 130);
  assert.equal(getNutrientAmount(food.nutrients, 1), null);
  assert.deepEqual(
    validateCandidateIds(db, [169756, 999999]).rejected,
    [{ id: 999999, reason: "not_found_local" }],
  );
  const envelope = makeEnvelope();
  insertEnvelope(db, envelope);
  const dish = db.prepare("SELECT * FROM dishes WHERE canonical_key = ?").get("dish.egypt.koshari");
  assert.ok(hasFlag(dish.flags, DISH_FLAGS.HAS_COMPONENTS));
  assert.ok(hasFlag(dish.flags, DISH_FLAGS.REQUIRED_LOCALES_COMPLETE));
  const component = db.prepare("SELECT * FROM dish_components WHERE dish_id = ? ORDER BY position LIMIT 1").get(dish.dish_id);
  assert.ok(hasFlag(component.flags, COMPONENT_FLAGS.LOCAL_CHECK_PASSED));
  assert.equal(db.prepare("SELECT COUNT(*) c FROM ingestion_audit").get().c, 1);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM review_queue").get().c, 0);
  db.close();
});

test("runner batches ready, awaiting_user_input, schema-invalid, and USDA-rejected items without halting", async () => {
  const db = openDatabase(":memory:");
  upsertUsdaFood(db, { fdc_id: 169756, dataset: "SR Legacy", description_en: "Rice, white, cooked", nutrients: [] });
  const items = [
    { item_id: "ready", envelope: makeEnvelope() },
    { item_id: "question", canonical_key: "dish.egypt.molokhia", question: "Is the recipe leaf-only?" },
    { item_id: "broken", envelope: { schema_version: "2.2", mode: "ingest_new" } },
    { item_id: "rejected", envelope: makeEnvelope({ key: "dish.egypt.bad_match", ids: [777777] }) },
    { item_id: "missing_locale", envelope: makeEnvelope({ key: "dish.egypt.fr", required: ["en", "ar", "fr"] }) },
  ];
  const report = await runBatch({ mode: "ingest_new", items, db, allowChromium: false });
  const byId = Object.fromEntries(report.results.map((result) => [result.item_id, result]));
  assert.equal(byId.ready.status, "ready_for_ingest");
  assert.equal(byId.ready.queued, false);
  assert.equal(byId.question.status, "awaiting_user_input");
  assert.equal(byId.question.queued, true);
  assert.equal(byId.broken.status, "quarantine_review");
  assert.ok(byId.broken.review_reasons.includes("schema_invalid"));
  assert.equal(byId.rejected.status, "quarantine_review");
  assert.ok(byId.rejected.review_reasons.some((r) => r.startsWith("usda_candidate_rejected")));
  assert.equal(byId.missing_locale.status, "quarantine_review");
  assert.ok(byId.missing_locale.review_reasons.includes("missing_required_locale:fr"));
  assert.equal(report.summary.total, 5);
  assert.equal(report.summary.ready_for_ingest, 1);
  const queued = db.prepare("SELECT queue_key, reason_code, question FROM review_queue ORDER BY review_id").all();
  assert.equal(queued.length, 4);
  assert.equal(queued[0].reason_code, "awaiting_user_input");
  assert.equal(queued[0].question, "Is the recipe leaf-only?");
  const rejectedRow = db.prepare("SELECT payload_json FROM review_queue WHERE queue_key = ?").get("dish.egypt.bad_match");
  assert.equal(JSON.parse(rejectedRow.payload_json).audit.validation_checks.computed_status, "quarantine_review");
  db.close();
});

test("runner discover_catalog processes catalog envelopes", async () => {
  const db = openDatabase(":memory:");
  const envelope = makeEnvelope({ key: "" });
  envelope.mode = "discover_catalog";
  envelope.payload.components = [];
  envelope.payload.batch.serving_units = [];
  envelope.payload.canonical_key = "";
  envelope.payload.translations = {
    en: { canonical_name: "Koshari", aliases: [], cooking_notes: "", translation_status: "verified" },
    ar: { canonical_name: "كشري", aliases: [], cooking_notes: "", translation_status: "verified" },
  };
  envelope.payload.catalog_entries = [
    {
      id: "koshari",
      canonical_key: "dish.egypt.koshari",
      dish_family_key: "family.koshari",
      variant_of: null,
      dish_type: "composite",
      regions: ["EG"],
      translations: envelope.payload.translations,
    },
  ];
  const report = await runBatch({
    mode: "discover_catalog",
    items: [{ item_id: "koshari", envelope }],
    db,
    allowChromium: false,
  });
  assert.equal(report.results[0].status, "ready_for_ingest");
  assert.equal(report.results[0].canonical_key, "dish.egypt.koshari");
  const dish = db.prepare("SELECT record_kind, flags FROM dishes WHERE canonical_key = ?").get("dish.egypt.koshari");
  assert.equal(dish.record_kind, "catalog");
  assert.ok(hasFlag(dish.flags, DISH_FLAGS.CATALOG_ONLY));
  db.close();
});

test("source fetcher falls back to Chromium after a blocked direct fetch", async () => {
  const fetcher = createSourceFetcher({
    allowChromium: true,
    chromiumPath: "/bin/true",
    fetchImpl: async () => {
      throw new Error("blocked");
    },
    dumpDomImpl: () => "<html><body><h1>Koshari</h1></body></html>",
  });
  const result = await fetcher.fetch("https://example.org/recipe");
  assert.equal(result.ok, true);
  assert.equal(result.method, "chromium_browser");
  assert.match(result.text, /Koshari/);
  assert.deepEqual(fetcher.usage, {
    direct_search_queries: 1,
    chromium_install_invoked: false,
    chromium_pages_loaded: 1,
  });
  const blocked = await fetcher.fetch("http://localhost/secret");
  assert.equal(blocked.ok, false);
});

test("migrate_database_compact deduplicates, audits and writes zstd bundle", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nufi-compact-"));
  const input = path.join(dir, "records.json");
  const first = makeEnvelope({ key: "dish.egypt.koshari" });
  const duplicate = makeEnvelope({ key: "dish.egypt.koshary" });
  duplicate.payload.translations.en.canonical_name = "Koshari";
  duplicate.payload.translations.ar.canonical_name = "كشري";
  fs.writeFileSync(
    input,
    JSON.stringify({
      records: [
        {
          record_type: "usda_food",
          fdc_id: 169756,
          dataset: "SR Legacy",
          description_en: "Rice, white, cooked",
          nutrients: [{ slot: 0, amount: 130 }, { slot: 1, amount: null }],
        },
        first,
        duplicate,
        (() => {
          const invalid = makeEnvelope({ key: "dish.egypt.invalid", ids: [0] });
          invalid.payload.translations.en.canonical_name = "Unknown dish";
          invalid.payload.translations.ar.canonical_name = "طبق مجهول";
          return invalid;
        })(),
      ],
    }),
  );
  const out = path.join(dir, "compact.sqlite");
  const bundle = path.join(dir, "compact.zst");
  const summary = migrateDatabaseCompact({ input, out, bundle });
  assert.equal(summary.usda_foods, 1);
  assert.equal(summary.dedup_decisions.length, 1);
  assert.equal(summary.dedup_decisions[0].action, "merge_alias");
  assert.equal(summary.ready_for_ingest, 1);
  assert.equal(summary.quarantine_review, 1);
  const parsedBundle = readCompactBundle(bundle);
  assert.equal(parsedBundle.schema_version, "2.2");
  assert.equal(parsedBundle.tables.ingestion_audit, undefined);
  assert.equal(parsedBundle.tables.review_queue, undefined);
  assert.equal(parsedBundle.tables.dishes.length, 2);
  assert.equal(parsedBundle.tables.translations.length > 0, true);
  assert.deepEqual(parsedBundle.tables.dish_badge_dictionary, []);
  assert.deepEqual(parsedBundle.tables.dish_badges, []);
  const db = openDatabase(out);
  assert.equal(db.prepare("SELECT attempts FROM review_queue").get().attempts >= 0, true);
  assert.equal(db.prepare("SELECT COUNT(*) c FROM ingestion_audit").get().c, 2);
  db.prepare(`
    INSERT INTO dish_badge_dictionary
      (badge_code, reason_code, label_i18n_key, reason_i18n_key, label_en, label_ar, reason_en, reason_ar)
    VALUES ('under_review', 'under_review', 'dishCatalog.badges.underReview.label',
      'dishCatalog.badges.underReview.reason', 'Under review', 'قيد المراجعة',
      'This dish is under review.', 'هذا الطبق قيد المراجعة.')
  `).run();
  const dishId = db.prepare("SELECT dish_id FROM dishes WHERE canonical_key=?").get("dish.egypt.koshari").dish_id;
  db.prepare("INSERT INTO dish_badges(dish_id, badge_code, reason_code) VALUES (?, 'under_review', 'under_review')").run(dishId);
  writeCompactBundle(db, bundle);
  const badgeBundle = readCompactBundle(bundle);
  assert.equal(badgeBundle.tables.dish_badge_dictionary.length, 1);
  assert.deepEqual(badgeBundle.tables.dish_badges, [
    { dish_id: dishId, badge_code: "under_review", reason_code: "under_review" },
  ]);
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});
