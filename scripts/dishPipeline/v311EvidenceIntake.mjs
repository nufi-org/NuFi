// v3.1.1 Phase 1: external ingredient evidence schema gate, FDC proof and audit logging.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { openDatabase } from "./db.mjs";
import {
  EVIDENCE_FILE,
  buildFdcResolution,
  evidencePath,
  loadEvidence,
  sha256File,
  validateEvidenceSchema,
} from "./evidence.mjs";

const OUT = path.resolve("dish-pipeline-data");
const db = openDatabase(path.join(OUT, "nufi-v2.2.sqlite"));
const evidence = loadEvidence(OUT);
if (!evidence) {
  console.error("Missing external-ingredient-evidence.json");
  process.exit(1);
}
const schemaGate = validateEvidenceSchema(evidence);
if (!schemaGate.passed) {
  console.error("Schema & Missing != Zero Gate failed", JSON.stringify(schemaGate, null, 2));
  process.exit(1);
}
const evidenceSha = sha256File(evidencePath(OUT));
const shaFile = path.join(OUT, "v311-evidence-intake.sha256");
fs.writeFileSync(shaFile, `${evidenceSha}  ${path.relative(process.cwd(), evidencePath(OUT))}\n`);

const resolution = buildFdcResolution(db, evidence);
resolution.evidence_sha256 = evidenceSha;
resolution.evidence_sha256_file = path.relative(process.cwd(), shaFile);
fs.writeFileSync(path.join(OUT, "v31-fdc-resolution.json"), `${JSON.stringify(resolution, null, 2)}\n`);

const insertAudit = db.prepare(`
  INSERT INTO ingestion_audit
    (dish_id, canonical_key, schema_version, mode, envelope_hash, status, blocking_question,
     run_meta_json, sources_json, resource_usage_json, validation_json, migration_meta_json, payload_json)
  VALUES (NULL, ?, '3.1.1', 'evidence_intake', ?, 'ready_for_ingest', NULL, ?, ?, ?, ?, ?, ?)
  ON CONFLICT(envelope_hash, status) DO UPDATE SET
    validation_json = excluded.validation_json,
    migration_meta_json = excluded.migration_meta_json,
    payload_json = excluded.payload_json
`);
const logged = [];
db.exec("BEGIN");
try {
  for (const entry of evidence.entries) {
    const envelopeHash = createHash("sha256").update(JSON.stringify(entry)).digest("hex");
    const proof = resolution.fdc_proofs.find((p) => p.ingredient_key === entry.ingredient_key);
    const externalProof = resolution.external_references.find((r) => r.ingredient_key === entry.ingredient_key);
    const localFdcMissing = externalProof ? true : Boolean(proof?.local_fdc_missing);
    const migrationMeta = {
      evidence_version: evidence.evidence_version,
      release_date: entry.release_date,
      proxy_type: entry.proxy_type,
      cooking_state: entry.cooking_state,
      local_fdc_ids: entry.local_fdc_ids ?? [],
      local_fdc_missing: localFdcMissing,
      auto_dual_source_promotion_prohibited: localFdcMissing,
      review_flag: entry.review_flag ?? null,
    };
    insertAudit.run(
      `evidence.${entry.ingredient_key}`,
      envelopeHash,
      JSON.stringify({ pipeline: "v3.1.1-gap-closure", model_id: "v311-evidence-intake", entry: entry.ingredient_key }),
      JSON.stringify([{ source_id: entry.source_id, release_date: entry.release_date, proxy_type: entry.proxy_type }]),
      JSON.stringify({ direct_search_queries: 0, chromium_install_invoked: false, chromium_pages_loaded: 0 }),
      JSON.stringify({ schema_gate: schemaGate, fdc_proof: proof ?? null, external_reference: externalProof ?? null }),
      JSON.stringify(migrationMeta),
      JSON.stringify(entry),
    );
    logged.push({ ingredient_key: entry.ingredient_key, canonical_key: entry.canonical_key, source_id: entry.source_id, local_fdc_missing: localFdcMissing });
  }
  db.exec("COMMIT");
} catch (error) {
  db.exec("ROLLBACK");
  throw error;
}
db.close();
const summary = {
  generated_at: new Date().toISOString(),
  evidence_file: EVIDENCE_FILE,
  evidence_sha256: evidenceSha,
  entries_count: evidence.entries.length,
  schema_missing_ne_zero_gate: schemaGate,
  fdc_resolution: {
    passed: resolution.passed,
    referenced_fdc_ids: resolution.referenced_fdc_ids,
    all_local_fdc_proofs_valid: resolution.all_local_fdc_proofs_valid,
    local_fdc_missing_entries: resolution.local_fdc_missing_entries,
    external_reference_entries_count: resolution.external_reference_entries_count,
  },
  ingestion_audit_logged: logged.length,
  logged,
  rollback_guard: "Bundle publication aborts if any Phase 1 or pre-bundle gate fails; pre-v311 backup retained.",
  passed: resolution.passed && logged.length === 6,
};
console.log(JSON.stringify(summary, null, 2));
if (!summary.passed) process.exit(1);
