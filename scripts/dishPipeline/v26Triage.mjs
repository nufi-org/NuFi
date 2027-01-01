// v2.6 Phase 0/2: deterministic reversible 4-track triage for no-public-source-found items.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { openDatabase } from "./db.mjs";

const OUT = path.resolve("dish-pipeline-data");
const mergeLogPath = path.join(OUT, "v26-reversible-merges.json");
const rollbackIndex = process.argv.indexOf("--rollback-merge");
if (rollbackIndex !== -1) {
  const mergeId = process.argv[rollbackIndex + 1];
  const log = JSON.parse(fs.readFileSync(mergeLogPath, "utf8"));
  const merge = log.merges.find((m) => m.reversible_merge_id === mergeId);
  if (!merge) {
    console.error(`rollback-merge: unknown reversible_merge_id ${mergeId ?? "(missing)"}`);
    process.exit(1);
  }
  if (merge.status === "rolled_back") {
    console.log(JSON.stringify({ rolled_back: true, reversible_merge_id: mergeId, already_rolled_back: true }, null, 2));
    process.exit(0);
  }
  const rollbackDb = openDatabase(path.join(OUT, "nufi-v2.2.sqlite"));
  if (merge.applied) {
    const original = merge.preserved_original;
    if (original?.slug) {
      rollbackDb.prepare("UPDATE dishes SET slug=?, regions_json=?, record_kind=COALESCE(?, record_kind), variant_of=? WHERE canonical_key=?").run(
        original.slug,
        JSON.stringify(original.regions ?? []),
        original.record_kind ?? "catalog",
        original.variant_of ?? null,
        merge.canonical_key,
      );
    }
  }
  rollbackDb.close();
  merge.status = "rolled_back";
  merge.rolled_back_at = new Date().toISOString();
  delete merge.applied;
  fs.writeFileSync(mergeLogPath, JSON.stringify(log, null, 2));
  console.log(JSON.stringify({ rolled_back: true, reversible_merge_id: mergeId, merged_into: merge.merged_into, translations_preserved: true }, null, 2));
  process.exit(0);
}
const db = openDatabase(path.join(OUT, "nufi-v2.2.sqlite"));
const cols = db.prepare("PRAGMA table_info(review_queue)").all().map((c) => c.name);
if (!cols.includes("decision_type")) db.exec("ALTER TABLE review_queue ADD COLUMN decision_type TEXT");
if (!cols.includes("category")) db.exec("ALTER TABLE review_queue ADD COLUMN category TEXT");

const SPECIAL_RE = /(baharat|zaatar|za'atar|dukkah|sumac|ras-el-hanout|harissa|advieh|kabsa-spice|spice|blend|marsala|mastic|beverage|drink|tea|coffee|qishr|karkadeh|sahlab|juice|sherbet|sharbat|syrup|mint-lemonade|lemonade|jallab|tamarind|ayran|laban|kefir)/i;
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
const sha = (o) => createHash("sha256").update(JSON.stringify(o)).digest("hex");

const allDishes = db.prepare("SELECT dish_id, canonical_key, slug, dish_family_key, variant_of, regions_json, record_kind FROM dishes WHERE canonical_key NOT LIKE 'review.pending.%'").all();
const byKey = new Map(allDishes.map((d) => [d.canonical_key, d]));
const transStmt = db.prepare(`SELECT l.locale_code, t.field, t.value FROM translations t JOIN locales l ON l.locale_id=t.locale_id WHERE t.entity_type='dish' AND t.entity_key=?`);
function translations(key) {
  const rows = transStmt.all(key);
  const out = {};
  for (const loc of ["en", "ar"]) {
    const lr = rows.filter((r) => r.locale_code === loc);
    out[loc] = { name: lr.find((r) => r.field === "canonical_name")?.value ?? "", aliases: lr.filter((r) => r.field === "alias").map((r) => r.value) };
  }
  return out;
}

const items = db
  .prepare(
    `SELECT r.review_id, r.canonical_key, r.question, r.review_reasons_json, d.dish_family_key, d.regions_json, d.slug
       FROM review_queue r JOIN dishes d ON d.dish_id=r.dish_id
      WHERE r.status='pending' AND r.review_reasons_json LIKE '%no-public-source-found%'
      ORDER BY r.canonical_key`,
  )
  .all();
const v25 = JSON.parse(fs.readFileSync(path.join(OUT, "v25/retrieval-results.json"), "utf8"));
const retByKey = new Map(v25.map((r) => [r.canonical_key, r]));
const DOMAINS_V25 = ["www.simplyleb.com", "www.alphafoodie.com", "www.unicornsinthekitchen.com", "www.atyabtabkha.com"];

const triage = [];
const mergeLog = [];
let specialHold = 0;
for (const item of items) {
  const tr = translations(item.canonical_key);
  const family = item.dish_family_key ?? null;
  const regions = JSON.parse(item.regions_json || "[]");
  const candidates = allDishes
    .filter((d) => d.canonical_key !== item.canonical_key && family && d.dish_family_key === family)
    .sort((a, b) => (b.record_kind === "full" ? 1 : 0) - (a.record_kind === "full" ? 1 : 0) || a.dish_id - b.dish_id);
  const nearest = candidates[0] ?? null;
  const nearestTr = nearest ? translations(nearest.canonical_key) : null;
  const nameMatch = Boolean(
    nearest &&
      (norm(nearestTr?.en?.name) === norm(tr.en.name) ||
        tr.en.aliases.some((a) => norm(a) === norm(nearestTr?.en?.name)) ||
        nearestTr?.en?.aliases?.some((a) => norm(a) === norm(tr.en.name))),
  );
  let route;
  if (SPECIAL_RE.test(item.slug)) route = "special_hold";
  else if (nearest && nameMatch) route = "alias_merge";
  else if (nearest) route = "variant_link";
  else route = "regional_fetch";
  const evidence = {
    canonical_key: item.canonical_key,
    candidate: nearest?.canonical_key ?? null,
    route,
    family,
    names: { en: tr.en.name, ar: tr.ar.name },
    aliases: { en: tr.en.aliases, ar: tr.ar.aliases },
    regions,
    prior_domain_set: DOMAINS_V25,
    prior_reason: retByKey.get(item.canonical_key)?.reason ?? "no_public_source_found",
  };
  const evidence_hash = sha(evidence);
  let decision_type;
  let blocking_question = item.question;
  if (route === "alias_merge") {
    const mergeId = `merge_${sha({ key: item.canonical_key, target: nearest.canonical_key, evidence_hash }).slice(0, 16)}`;
    const reversible = {
      reversible_merge_id: mergeId,
      canonical_key: item.canonical_key,
      merged_into: nearest.canonical_key,
      dish_family_key: family,
      preserved_original: { slug: item.slug, translations: tr, regions, record_kind: byKey.get(item.canonical_key)?.record_kind ?? "catalog" },
      conflict_resolution: "merged_alias",
      rollback_contract: `node scripts/dishPipeline/v26Triage.mjs --rollback-merge ${mergeId}`,
      created_at: new Date().toISOString(),
    };
    mergeLog.push(reversible);
    decision_type = "confirm_alias_target";
    blocking_question = `Merged as reversible dialect alias into ${nearest.canonical_key}; rollback available via ${mergeId}.`;
  } else if (route === "variant_link") {
    decision_type = "confirm_variant_parent";
    blocking_question = `Regional family variant of ${nearest.canonical_key}; confirm variant_of link and regional ratios (needs_regional_ratio_check).`;
  } else if (route === "special_hold") {
    decision_type = "confirm_special_hold";
    blocking_question = `Special category item (spice blend/beverage/rare); held in special_categories_hold outside standard_dishes coverage math. Confirm scope or supply source.`;
    specialHold += 1;
  } else {
    decision_type = "supply_regional_recipe";
    blocking_question = `No verified public source yet; supply an authentic Arabic/regional recipe URL or confirm special hold.`;
  }
  triage.push({
    canonical_key: item.canonical_key,
    dish_family_key: family,
    region: regions[0] ?? null,
    regions,
    existing_aliases: { en: tr.en.aliases, ar: tr.ar.aliases },
    canonical_name: { en: tr.en.name, ar: tr.ar.name },
    nearest_candidate: nearest?.canonical_key ?? null,
    nearest_candidate_kind: nearest?.record_kind ?? null,
    proposed_route: route,
    decision_type,
    evidence_hash,
    prior_miss_reason: retByKey.get(item.canonical_key)?.reason ?? "no_public_source_found",
  });
  db.prepare("UPDATE review_queue SET review_reasons_json=?, question=?, decision_type=?, category=?, updated_at=datetime('now') WHERE review_id=?").run(
    JSON.stringify([...new Set(["awaiting_user_input", route === "special_hold" ? "special_categories_hold" : route === "variant_link" ? "variant_link_needs_regional_ratio_check" : "no-public-source-found"])]),
    blocking_question,
    decision_type,
    route === "special_hold" ? "special_categories" : "standard_dishes",
    item.review_id,
  );
  if (route === "variant_link" && !byKey.get(item.canonical_key)?.variant_of) {
    db.prepare("UPDATE dishes SET variant_of=? WHERE canonical_key=?").run(nearest.canonical_key, item.canonical_key);
  }
}

// Attach decision_type to all remaining pending rows.
const others = db.prepare("SELECT review_id, review_reasons_json FROM review_queue WHERE status='pending'").all();
for (const row of others) {
  if (triage.some((t) => t.canonical_key === row.review_id)) continue;
  const current = db.prepare("SELECT decision_type FROM review_queue WHERE review_id=?").get(row.review_id);
  if (current?.decision_type) continue;
  const reasons = JSON.parse(row.review_reasons_json || "[]");
  let dt = "supply_regional_recipe";
  if (reasons.includes("special_categories_hold")) dt = "confirm_special_hold";
  else if (reasons.includes("variant_link_needs_regional_ratio_check")) dt = "confirm_variant_parent";
  db.prepare("UPDATE review_queue SET decision_type=?, category=COALESCE(category,'standard_dishes') WHERE review_id=?").run(dt, row.review_id);
}

fs.writeFileSync(path.join(OUT, "v25-no-source-triage.json"), JSON.stringify({ generated_at: new Date().toISOString(), total: triage.length, route_counts: triage.reduce((a, t) => ({ ...a, [t.proposed_route]: (a[t.proposed_route] ?? 0) + 1 }), {}), items: triage }, null, 2));
fs.writeFileSync(path.join(OUT, "v26-reversible-merges.json"), JSON.stringify({ generated_at: new Date().toISOString(), merges: mergeLog }, null, 2));
const routeCounts = triage.reduce((a, t) => ({ ...a, [t.proposed_route]: (a[t.proposed_route] ?? 0) + 1 }), {});
console.log(JSON.stringify({ total: triage.length, routeCounts, merges: mergeLog.length, specialHold }, null, 2));
db.close();
