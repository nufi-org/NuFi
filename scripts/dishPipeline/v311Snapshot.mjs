// v3.1.1 Phase 0: pre-write snapshot, SHA-256 record and rollback guard.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

const OUT = path.resolve("dish-pipeline-data");
const DB = path.join(OUT, "nufi-v2.2.sqlite");
const BAK = path.join(OUT, "nufi-v2.2.sqlite.pre-v311.bak");
const SHA_FILE = path.join(OUT, "v311-snapshot.sha256");
const META = path.join(OUT, "v311-snapshot.json");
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
const pendingMappingGap = db.prepare("SELECT COUNT(*) c FROM review_queue WHERE status='pending' AND review_reasons_json LIKE '%mapping-gap%'").get().c;
db.close();

const meta = {
  generated_at: new Date().toISOString(),
  pipeline_version: "v3.1.1-gap-closure",
  snapshot_path: path.relative(process.cwd(), BAK),
  snapshot_sha256: backupSha,
  sha256_file: path.relative(process.cwd(), SHA_FILE),
  existing_full_promotions: { full: fullCount, dual_source_verified: dual, single_source_verified: single },
  pending_mapping_gap_dishes: pendingMappingGap,
  usda_dataset_counts: datasets,
  branded_usda_rows: branded,
  verified_translations: verifiedTranslations,
  rollback_guard: "Bundle publication aborts on any Phase 1/Phase 3 gate failure; pre-v311 backup retained for rollback.",
  rollback_command: "cp dish-pipeline-data/nufi-v2.2.sqlite.pre-v311.bak dish-pipeline-data/nufi-v2.2.sqlite",
  passed: branded === 0 && fullCount === 22 && dual === 18 && single === 4 && verifiedTranslations >= 2572,
};
fs.writeFileSync(META, JSON.stringify(meta, null, 2));
console.log(JSON.stringify(meta, null, 2));
if (!meta.passed) process.exit(1);
