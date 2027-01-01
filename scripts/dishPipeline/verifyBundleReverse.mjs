// Dual reverse integrity verification for the v2.2/v2.4 zstd OTA bundle.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { readCompactBundle, DICT_META } from "./migrateCompact.mjs";

const DATA_DIR = path.resolve(fileURLToPath(new URL("../../dish-pipeline-data", import.meta.url)));
const dbPath = path.join(DATA_DIR, "nufi-v2.2.sqlite");
const bundlePath = path.join(DATA_DIR, "nufi-v2.2-bundle.zst");
const reportPath = path.join(DATA_DIR, "bundle-reverse-check.json");
const manifestPath = path.join(DATA_DIR, "nufi-v2.2-bundle.manifest.json");

const db = new DatabaseSync(dbPath, { readOnly: true });
const bundle = readCompactBundle(bundlePath);
const tables = bundle.tables ?? {};
const recomputed = createHash("sha256").update(JSON.stringify(tables)).digest("hex");
const dbCount = (table) => db.prepare(`SELECT COUNT(*) c FROM ${table}`).get().c;

const expectedTables = [
  "locales",
  "usda_foods",
  "components",
  "dishes",
  "dish_badge_dictionary",
  "dish_badges",
  "dish_components",
  "translations",
];
const tableChecks = expectedTables.map((table) => ({
  table,
  bundle_rows: (tables[table] ?? []).length,
  sqlite_rows: dbCount(table),
  match: (tables[table] ?? []).length === dbCount(table),
}));

const fullDishesDb = db.prepare("SELECT canonical_key FROM dishes WHERE record_kind = 'full' ORDER BY canonical_key").all().map((r) => r.canonical_key);
const fullDishesBundle = (tables.dishes ?? []).filter((d) => d.record_kind === "full").map((d) => d.canonical_key).sort();
const badgeDictionaryCodes = new Set((tables.dish_badge_dictionary ?? []).map((row) => row.badge_code));
const badgeRowsValid = (tables.dish_badges ?? []).every(
  (row) => row.badge_code && row.reason_code && badgeDictionaryCodes.has(row.badge_code),
);
const badgeReferentialViolations = db.prepare(`
  SELECT COUNT(*) c
    FROM dish_badges b
    LEFT JOIN dishes d ON d.dish_id = b.dish_id
    LEFT JOIN dish_badge_dictionary x
      ON x.badge_code = b.badge_code AND x.reason_code = b.reason_code
   WHERE d.dish_id IS NULL OR x.badge_code IS NULL
`).get().c;
const badgeContractOk =
  badgeRowsValid &&
  badgeReferentialViolations === 0 &&
  (tables.dish_badges ?? []).length === dbCount("dish_badges") &&
  (tables.dish_badge_dictionary ?? []).length === dbCount("dish_badge_dictionary");

const manifest = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, "utf8")) : null;
let manifestCheck = null;
if (manifest) {
  const fullBalance = db.prepare("SELECT dish_id, canonical_key, trust_tier FROM dishes WHERE record_kind='full' ORDER BY canonical_key").all().map((d) => {
    const sum = Math.round(db.prepare("SELECT COALESCE(SUM(share_pct),0) s FROM dish_components WHERE dish_id=?").get(d.dish_id).s * 100) / 100;
    return { key: d.canonical_key, sum, trust_tier: d.trust_tier };
  });
  const fullChecksum = createHash("sha256").update(JSON.stringify(fullBalance)).digest("hex");
  const bundleSha = createHash("sha256").update(fs.readFileSync(bundlePath)).digest("hex");
  const sqliteBytes = fs.statSync(dbPath).size;
  const bundleBytes = fs.statSync(bundlePath).size;
  const dual = db.prepare("SELECT COUNT(*) c FROM dishes WHERE record_kind='full' AND trust_tier='dual_source_verified'").get().c;
  const single = db.prepare("SELECT COUNT(*) c FROM dishes WHERE record_kind='full' AND trust_tier='single_source_verified'").get().c;
  const dataDir = DATA_DIR;
  const ledgerPath = path.join(dataDir, "v28-closeout-ledger.json");
  const closeoutLedger = fs.existsSync(ledgerPath) ? JSON.parse(fs.readFileSync(ledgerPath, "utf8")) : null;
  const mergePath = path.join(dataDir, "v26-reversible-merges.json");
  const mergeLog = fs.existsSync(mergePath) ? JSON.parse(fs.readFileSync(mergePath, "utf8")) : { merges: [] };
  const merged = mergeLog.merges.filter((m) => m.status !== "rolled_back").length;
  const specialHold = db.prepare("SELECT COUNT(*) c FROM review_queue WHERE status='pending' AND (category='special_categories' OR review_reasons_json LIKE '%special_categories_hold%')").get().c;
  const activeDishes = db.prepare("SELECT COUNT(*) c FROM dishes WHERE canonical_key NOT LIKE 'review.pending.%'").get().c - merged;
  const standardDishes = activeDishes - specialHold;
  const blockedExternal = closeoutLedger ? closeoutLedger.rows.filter((r) => r.closeout_disposition === "blocked_external_evidence" && r.queue_status === "deferred_blocked").length : null;
  const unmappedPath = path.join(dataDir, "unmapped_components.json");
  const unmapped = fs.existsSync(unmappedPath) ? JSON.parse(fs.readFileSync(unmappedPath, "utf8")) : null;
  const datasetGapCount = unmapped ? unmapped.dataset_gap : null;
  const proxyBackedCount = unmapped ? unmapped.proxy_backed_dishes_count : null;
  const externalRefCount = unmapped ? unmapped.external_reference_dishes_count : null;
  const checks = {
    bundle_sha256: manifest.bundle_sha256 === bundleSha,
    bundle_bytes: manifest.bundle_bytes === bundleBytes,
    sqlite_bytes: manifest.sqlite_bytes === sqliteBytes,
    compression_ratio: Math.abs(manifest.compression_ratio - Number((bundleBytes / sqliteBytes).toFixed(4))) < 0.0001,
    full_dishes_count: manifest.full_dishes_count === fullDishesDb.length,
    full_dishes_checksum: manifest.full_dishes_checksum === fullChecksum,
    dual_source_verified_count: manifest.dual_source_verified_count === dual,
    single_source_verified_count: manifest.single_source_verified_count === single,
    dict_meta: manifest.dict_id === bundle.dict_id && manifest.dict_version === bundle.dict_version,
    min_reader_dict_version: manifest.min_reader_dict_version === bundle.dict_version,
    source_release_versions: manifest.source_release_versions?.sr_legacy === "2018-04" && manifest.source_release_versions?.eurofir_rf === "rf_source=eurofir",
    standard_dishes_count: manifest.standard_dishes_count === standardDishes,
    single_source_policy_version: manifest.single_source_policy_version === "single-source-conditional-v1",
    merged_aliases_count: manifest.merged_aliases_count === merged,
    special_hold_count: manifest.special_hold_count === specialHold,
    blocked_external_evidence_count: manifest.blocked_external_evidence_count === blockedExternal,
    proxy_backed_dishes_count: manifest.proxy_backed_dishes_count === proxyBackedCount,
    external_reference_dishes_count: manifest.external_reference_dishes_count === externalRefCount,
    dataset_gap_count: manifest.dataset_gap_count === datasetGapCount,
    dish_badges_count: manifest.dish_badges_count === dbCount("dish_badges"),
    dish_badge_dictionary_count:
      manifest.dish_badge_dictionary_count === dbCount("dish_badge_dictionary"),
  };
  manifestCheck = { checks, passed: Object.values(checks).every(Boolean) };
}

const report = {
  verified_at: new Date().toISOString(),
  dict_id: bundle.dict_id,
  dict_version: bundle.dict_version,
  dict_meta_ok: bundle.dict_id === DICT_META.dict_id && bundle.dict_version === DICT_META.dict_version,
  checksum_stored: bundle.checksum_sha256,
  checksum_recomputed: recomputed,
  checksum_ok: bundle.checksum_sha256 === recomputed,
  tables_readable: expectedTables.every((t) => Array.isArray(tables[t])),
  table_checks: tableChecks,
  badge_contract_ok: badgeContractOk,
  badge_referential_violations: badgeReferentialViolations,
  excluded_tables_absent: !("ingestion_audit" in tables) && !("review_queue" in tables),
  full_dish_count_match: fullDishesDb.length === fullDishesBundle.length,
  full_dish_keys_match: JSON.stringify(fullDishesDb) === JSON.stringify(fullDishesBundle),
  usda_foods_count_match: (tables.usda_foods ?? []).length === dbCount("usda_foods"),
  manifest_check: manifestCheck,
};
report.passed =
  report.dict_meta_ok &&
  report.checksum_ok &&
  report.tables_readable &&
  report.badge_contract_ok &&
  report.excluded_tables_absent &&
  report.full_dish_count_match &&
  report.full_dish_keys_match &&
  report.usda_foods_count_match &&
  (manifestCheck ? manifestCheck.passed : true) &&
  tableChecks.every((c) => c.match);

fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
console.log(JSON.stringify(report, null, 2));
if (!report.passed) process.exit(1);
