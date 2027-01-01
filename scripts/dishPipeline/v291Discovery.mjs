// v3.0 Phase 1: discovery log separating recipe/nutrient evidence, readiness, gates and hashes.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { compareStrings } from "./textUtils.mjs";

const OUT = path.resolve("dish-pipeline-data");
const PAGES = path.join(OUT, "v25/pages");
const db = new DatabaseSync(path.join(OUT, "nufi-v2.2.sqlite"), { readOnly: true });
const rr = JSON.parse(fs.readFileSync(path.join(OUT, "v25/retrieval-results.json"), "utf8"));
const fr = JSON.parse(fs.readFileSync(path.join(OUT, "v26-fetch-results.json"), "utf8"));
const sha = (o) => createHash("sha256").update(JSON.stringify(o)).digest("hex");
const shaFile = (p) => createHash("sha256").update(fs.readFileSync(p)).digest("hex");
const parseability = (list) => {
  if (!Array.isArray(list) || !list.length) return 0;
  const q = list.filter((x) => /\d|\b(cup|tbsp|tsp|teaspoon|tablespoon|gram|g\b|kg|oz|ounce|pound|lb|clove|can|pinch|bunch)\b/i.test(x)).length;
  return Math.round((q / list.length) * 100) / 100;
};
const ALLOWED_MISS = new Set(["paywall", "no-quantities", "off-family", "timeout"]);

const rrByKey = new Map(rr.map((r) => [r.canonical_key, r]));
const frByKey = new Map((fr.results ?? []).map((r) => [r.canonical_key, r]));
const keys = [...new Set([...rrByKey.keys(), ...frByKey.keys()])].sort(compareStrings);

const entries = [];
for (const key of keys) {
  const r = rrByKey.get(key);
  const f = frByKey.get(key);
  const recipePages = [];
  for (const p of r?.pages ?? []) {
    if (!p.ok || !p.file || !fs.existsSync(path.join(PAGES, p.file))) continue;
    const score = parseability(p.ingredient_list ?? []);
    const gate = p.ingredients >= 4 && p.semantic_gate === "passed" ? "passed" : "rejected";
    recipePages.push({
      source_id: p.url,
      title: p.title ?? null,
      file: `v25/pages/${p.file}`,
      sha256: shaFile(path.join(PAGES, p.file)),
      release_date: null,
      ingredients_count: p.ingredients ?? 0,
      source_parseability_score: score,
      semantic_title_gate: gate,
    });
  }
  for (const x of f?.fetch ?? []) {
    if (!x.ok) continue;
    recipePages.push({
      source_id: x.url,
      title: null,
      file: null,
      sha256: null,
      release_date: null,
      ingredients_count: x.ingredients ?? 0,
      source_parseability_score: x.parseability ?? 0,
      semantic_title_gate: (x.ingredients ?? 0) >= 4 && (x.parseability ?? 0) >= 0.6 ? "passed" : "rejected",
    });
  }
  const usable = recipePages.filter((p) => p.semantic_title_gate === "passed");
  const frMiss = f?.retrieval_miss_reason;
  const missReason = ALLOWED_MISS.has(frMiss) ? frMiss : usable.length === 0 ? "off-family" : null;
  const readiness = usable.length >= 2 ? "recipe_evidence_ready_dual" : usable.length === 1 ? "recipe_evidence_single_source_only" : "blocked_external_evidence";
  const base = {
    canonical_key: key,
    recipe_evidence: { pages: recipePages, usable_pages: usable.length },
    nutrient_evidence: { verified_entries: [], note: "no external verified nutrient entry ingested for this item" },
    readiness_state: readiness,
    semantic_title_gate: recipePages.length ? (usable.length ? "passed" : "rejected") : "not_run",
    source_parseability_score: recipePages.length ? Math.max(...recipePages.map((p) => p.source_parseability_score)) : 0,
    retrieval_miss_reason: missReason,
  };
  entries.push({ ...base, evidence_hash: sha(base) });
}

// Cover all remaining pending review items even when no current retrieval record exists.
const seen = new Set(keys);
const pendingRows = db.prepare(`SELECT r.canonical_key, d.slug, d.dish_family_key FROM review_queue r JOIN dishes d ON d.dish_id=r.dish_id WHERE r.status='pending' ORDER BY r.canonical_key`).all();
const pageFiles = fs.existsSync(PAGES) ? fs.readdirSync(PAGES).filter((f) => f.endsWith(".html")) : [];
for (const row of pendingRows) {
  if (seen.has(row.canonical_key)) continue;
  const files = pageFiles.filter((f) => f.startsWith(`${row.slug}-`));
  const recipePages = files.map((file) => ({
    source_id: `saved_page:${file}`,
    title: null,
    file: `v25/pages/${file}`,
    sha256: shaFile(path.join(PAGES, file)),
    release_date: null,
    ingredients_count: null,
    source_parseability_score: 0,
    semantic_title_gate: "not_run",
  }));
  const base = {
    canonical_key: row.canonical_key,
    recipe_evidence: { pages: recipePages, usable_pages: 0 },
    nutrient_evidence: { verified_entries: [], note: "no external verified nutrient entry ingested for this item" },
    readiness_state: "blocked_external_evidence",
    semantic_title_gate: "not_run",
    source_parseability_score: 0,
    retrieval_miss_reason: recipePages.length ? null : "off-family",
  };
  entries.push({ ...base, evidence_hash: sha(base) });
  seen.add(row.canonical_key);
}

// Dataset gaps: verify local absence and record blocked_external_evidence (never invent entries).
const gapDefs = [
  { ingredient: "freekeh", search: ["freekeh", "green wheat", "roasted green wheat"] },
  { ingredient: "sumac", search: ["sumac", "sumac powder"] },
  { ingredient: "pomegranate molasses", search: ["pomegranate molasses", "pomegranate syrup"] },
  { ingredient: "Aleppo pepper", search: ["aleppo pepper", "halaby pepper"] },
  { ingredient: "rose/orange blossom water and mahlab", search: ["rose water", "orange blossom", "mahlab", "mahleb"] },
];
const datasetGapDisposition = [];
for (const gap of gapDefs) {
  const matches = [];
  for (const term of gap.search) {
    const rows = db.prepare("SELECT fdc_id, dataset, description_en FROM usda_foods WHERE lower(description_en) LIKE ?").all(`%${term.toLowerCase()}%`);
    matches.push(...rows.map((x) => ({ ...x, matched_term: term })));
  }
  const base = {
    canonical_key: `dataset_gap.${gap.ingredient.replace(/[^a-z0-9]+/gi, "_").toLowerCase()}`,
    recipe_evidence: { ingredient: gap.ingredient, local_usda_matches: matches, verified_entries: [] },
    nutrient_evidence: { verified_entries: [], status: "none_carrying_source_id_sha256_release_date" },
    readiness_state: "blocked_external_evidence",
    semantic_title_gate: "not_applicable",
    source_parseability_score: 0,
    retrieval_miss_reason: null,
  };
  entries.push({ ...base, evidence_hash: sha(base) });
  datasetGapDisposition.push({
    ingredient: gap.ingredient,
    disposition: "blocked_external_evidence",
    verified_entry: null,
    local_usda_matches: matches.length,
    source_id: null,
    sha256: null,
    release_date: null,
  });
}

const summary = {
  generated_at: new Date().toISOString(),
  total_entries: entries.length,
  retrieval_items: seen.size,
  dataset_gap_items: datasetGapDisposition.length,
  readiness_counts: entries.reduce((a, e) => ({ ...a, [e.readiness_state]: (a[e.readiness_state] ?? 0) + 1 }), {}),
  semantic_title_gate_counts: entries.reduce((a, e) => ({ ...a, [e.semantic_title_gate]: (a[e.semantic_title_gate] ?? 0) + 1 }), {}),
  retrieval_miss_reason_counts: entries.filter((e) => !e.canonical_key.startsWith("dataset_gap.")).reduce((a, e) => {
    const m = e.retrieval_miss_reason ?? "none";
    return { ...a, [m]: (a[m] ?? 0) + 1 };
  }, {}),
  dataset_gap_disposition: datasetGapDisposition,
  no_fabricated_evidence: true,
};
fs.writeFileSync(path.join(OUT, "v291-discovery-log.json"), JSON.stringify({ summary, entries }, null, 2));
console.log(JSON.stringify(summary, null, 2));
db.close();
