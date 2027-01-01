// v3.2 Phase 0: pre-write snapshot, SHA-256 record and rollback guard.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const OUT = path.resolve("dish-pipeline-data");
const DB = path.join(OUT, "nufi-v2.2.sqlite");
const BAK = path.join(OUT, "nufi-v2.2.sqlite.pre-v32.bak");
const SHA_FILE = path.join(OUT, "v32-snapshot.sha256");
const META = path.join(OUT, "v32-snapshot.json");
const sha256File = (p) => createHash("sha256").update(fs.readFileSync(p)).digest("hex");

if (!fs.existsSync(BAK)) fs.copyFileSync(DB, BAK);
let recorded = null;
if (fs.existsSync(SHA_FILE)) recorded = fs.readFileSync(SHA_FILE, "utf8").trim().split(/\s+/)[0];
const backupSha = sha256File(BAK);
if (recorded && recorded !== backupSha) {
  console.error("Snapshot SHA mismatch; refusing to continue.", { recorded, backupSha });
  process.exit(1);
}
if (!recorded) fs.writeFileSync(SHA_FILE, `${backupSha}  ${path.relative(process.cwd(), BAK)}\n`);

const db = new DatabaseSync(BAK, { readOnly: true });
const branded = db.prepare("SELECT COUNT(*) c FROM usda_foods WHERE dataset NOT IN ('Foundation','SR Legacy','FNDDS')").get().c;
const datasets = db.prepare("SELECT dataset, COUNT(*) c FROM usda_foods GROUP BY dataset").all();
const tiers = db.prepare("SELECT record_kind, trust_tier, COUNT(*) c FROM dishes GROUP BY 1,2").all();
const verifiedTranslations = db.prepare("SELECT COUNT(*) c FROM translations WHERE translation_status='verified'").get().c;
const fullCount = tiers.filter((r) => r.record_kind === "full").reduce((s, r) => s + r.c, 0);
const dual = tiers.find((r) => r.trust_tier === "dual_source_verified")?.c ?? 0;
const single = tiers.find((r) => r.trust_tier === "single_source_verified")?.c ?? 0;
const pendingReview = db.prepare("SELECT COUNT(*) c FROM review_queue WHERE status='pending'").get().c;
const pendingMissingSecondSource = db.prepare("SELECT COUNT(*) c FROM review_queue WHERE status='pending' AND review_reasons_json LIKE '%missing-second-source%'").get().c;
const pendingSingleSourceOnly = db.prepare("SELECT COUNT(*) c FROM review_queue WHERE status='pending' AND review_reasons_json LIKE '%single-source-only%'").get().c;
const orphanVariantOf = db.prepare("SELECT canonical_key, variant_of FROM dishes WHERE variant_of IS NOT NULL").all()
  .filter((r) => !db.prepare("SELECT 1 FROM dishes WHERE canonical_key=?").get(r.variant_of)).map((r) => r.canonical_key);
db.close();

const meta = {
  generated_at: new Date().toISOString(),
  pipeline_version: "v3.2-quick-wins-closeout",
  snapshot_path: path.relative(process.cwd(), BAK),
  snapshot_sha256: backupSha,
  sha256_file: path.relative(process.cwd(), SHA_FILE),
  existing_full_promotions: { full: fullCount, dual_source_verified: dual, single_source_verified: single },
  verified_translations: verifiedTranslations,
  pending_review_rows: pendingReview,
  pending_missing_second_source: pendingMissingSecondSource,
  pending_single_source_only: pendingSingleSourceOnly,
  orphan_variant_of: orphanVariantOf,
  usda_dataset_counts: datasets,
  branded_usda_rows: branded,
  rollback_guard: "Bundle publication aborts on any Schema, FDC, Drift or Referential Gate failure; pre-v32 backup retained for rollback.",
  rollback_command: "cp dish-pipeline-data/nufi-v2.2.sqlite.pre-v32.bak dish-pipeline-data/nufi-v2.2.sqlite",
  passed: branded === 0 && fullCount === 31 && dual === 18 && single === 13 && verifiedTranslations >= 2638 && orphanVariantOf.length === 0,
};
fs.writeFileSync(META, JSON.stringify(meta, null, 2));
console.log(JSON.stringify(meta, null, 2));
if (!meta.passed) process.exit(1);
