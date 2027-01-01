import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { findChromiumExecutable } from "../scripts/dishPipeline/chromium.mjs";
const db = new DatabaseSync("dish-pipeline-data/nufi-v2.2.sqlite", { readOnly: true });
const count = (t) => db.prepare(`SELECT COUNT(*) c FROM ${t}`).get().c;
const tables = Object.fromEntries(["locales","usda_foods","components","translations","dishes","dish_components","ingestion_audit","review_queue"].map(t=>[t,count(t)]));
const datasets = db.prepare("SELECT dataset, COUNT(*) c FROM usda_foods GROUP BY dataset ORDER BY dataset").all().map(r=>({dataset:r.dataset,rows:r.c}));
const dishKinds = db.prepare("SELECT record_kind, COUNT(*) c FROM dishes GROUP BY record_kind").all().map(r=>({kind:r.record_kind,rows:r.c}));
const statuses = db.prepare("SELECT status, COUNT(*) c FROM ingestion_audit GROUP BY status").all().map(r=>({status:r.status,rows:r.c}));
const review = db.prepare("SELECT queue_key, reason_code, question, review_reasons_json FROM review_queue WHERE status='pending' ORDER BY review_id").all().map(r=>({queue_key:r.queue_key,reason_code:r.reason_code,question:r.question,reasons:JSON.parse(r.review_reasons_json)}));
const ready = db.prepare("SELECT d.canonical_key, d.dish_family_key, d.raw_or_input_batch_grams g, d.flags, COUNT(dc.dish_component_id) comps, ROUND(SUM(dc.share_pct),2) share_sum FROM dishes d JOIN dish_components dc ON dc.dish_id=d.dish_id JOIN ingestion_audit a ON a.dish_id=d.dish_id AND a.status='ready_for_ingest' GROUP BY d.dish_id ORDER BY d.canonical_key").all().map(r=>({key:r.canonical_key,family:r.dish_family_key,grams:r.g,components:r.comps,share_sum:r.share_sum,flags:r.flags}));
const audit = db.prepare("SELECT canonical_key, status, sources_json, resource_usage_json FROM ingestion_audit WHERE status='ready_for_ingest' ORDER BY canonical_key").all().map(r=>({key:r.canonical_key,status:r.status,sources:JSON.parse(r.sources_json).map(s=>({url:s.url,method:s.fetch_method})),usage:JSON.parse(r.resource_usage_json)}));
const flagHist = db.prepare("SELECT flags, COUNT(*) c FROM dishes GROUP BY flags").all();
const locBad = db.prepare("SELECT COUNT(*) c FROM usda_foods WHERE lower(dataset) LIKE '%branded%' OR dataset NOT IN ('Foundation','SR Legacy','FNDDS')").get().c;
const sqliteBytes = fs.statSync("dish-pipeline-data/nufi-v2.2.sqlite").size;
const bundleBytes = fs.statSync("dish-pipeline-data/nufi-v2.2-bundle.zst").size;
const out = {
  chromium_executable: findChromiumExecutable(),
  tables, datasets, branded_or_invalid_usda_rows: locBad, dishKinds, audit_statuses: statuses,
  ready_items: ready, pending_review: review,
  audit_sources: audit,
  dish_flag_histogram: flagHist.map(r=>({flags:r.flags,rows:r.c})),
  files: { sqlite_bytes: sqliteBytes, zstd_bundle_bytes: bundleBytes, ratio_zstd_to_sqlite: Math.round((bundleBytes/sqliteBytes)*1000)/10+"%" },
};
fs.writeFileSync("dish-pipeline-data/final-report.json", JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
