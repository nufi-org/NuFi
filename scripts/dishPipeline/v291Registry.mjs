// v2.9.1 / v3.0 Phase 1: 3-tier expansion allowlist ordered by historical decomposition yield.
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const OUT = path.resolve("dish-pipeline-data");
const db = new DatabaseSync(path.join(OUT, "nufi-v2.2.sqlite"), { readOnly: true });
const rr = JSON.parse(fs.readFileSync(path.join(OUT, "v25/retrieval-results.json"), "utf8"));
const fr = JSON.parse(fs.readFileSync(path.join(OUT, "v26-fetch-results.json"), "utf8"));
const cache = fs.existsSync(path.join(OUT, "v26-negative-cache.json"))
  ? JSON.parse(fs.readFileSync(path.join(OUT, "v26-negative-cache.json"), "utf8"))
  : { entries: [] };

// Historical yield: usable saved pages per domain across v2.5 and v2.6 retrieval runs.
const domainYield = new Map();
const bump = (host, field, n = 1) => {
  if (!domainYield.has(host)) domainYield.set(host, { usable_pages: 0, passed_pages: 0, items: new Set(), recipes: new Set() });
  const d = domainYield.get(host);
  if (field === "usable") d.usable_pages += n;
  if (field === "passed") d.passed_pages += n;
  return d;
};
for (const rec of rr) {
  for (const page of rec.pages ?? []) {
    if (!page.ok) continue;
    const host = new URL(page.url).hostname;
    const d = bump(host, null);
    d.items.add(rec.canonical_key);
    if (page.ingredients >= 4 && page.semantic_gate === "passed") {
      d.usable_pages += 1;
      d.passed_pages += 1;
      d.recipes.add(page.url);
    }
  }
}
for (const rec of fr.results ?? []) {
  for (const f of rec.fetch ?? []) {
    if (!f.ok) continue;
    const host = new URL(f.url).hostname;
    const d = bump(host, null);
    d.items.add(rec.canonical_key);
    if (f.ingredients >= 4 && f.parseability >= 0.6) {
      d.usable_pages += 1;
      d.passed_pages += 1;
      d.recipes.add(f.url);
    }
  }
}
const cooldownHosts = new Set((fr.summary.domain_cooldown ?? []).map((c) => c.host));
const DOMAIN_META = {
  "www.simplyleb.com": { locale: "en", regional_focus: "Levantine", endpoint: "https://www.simplyleb.com/wp-json/wp/v2/search" },
  "www.alphafoodie.com": { locale: "en", regional_focus: "Levantine/Egyptian/Gulf", endpoint: "https://www.alphafoodie.com/wp-json/wp/v2/search" },
  "www.unicornsinthekitchen.com": { locale: "en", regional_focus: "Levantine/Iranian/Gulf", endpoint: "https://www.unicornsinthekitchen.com/wp-json/wp/v2/search" },
  "www.atyabtabkha.com": { locale: "ar", regional_focus: "Gulf/Egyptian MSA", endpoint: "https://www.atyabtabkha.com/wp-json/wp/v2/search" },
  "www.chefjar.com": { locale: "en", regional_focus: "Gulf/Maghrebi", endpoint: "https://www.chefjar.com/wp-json/wp/v2/search" },
  "www.layalina.com": { locale: "ar", regional_focus: "Levantine/Gulf MSA", endpoint: "https://www.layalina.com/wp-json/wp/v2/search" },
};
const allHosts = [...new Set([...Object.keys(DOMAIN_META), ...domainYield.keys()])];
const zero = () => ({ usable_pages: 0, passed_pages: 0, items: new Set(), recipes: new Set() });
const offFamilyHosts = new Set(["www.chefjar.com"]);
const tier2Domains = allHosts
  .map((host) => {
    const d = domainYield.get(host) ?? zero();
    const suspended = cooldownHosts.has(host) ? "domain_cooldown_http_403_paywall" : offFamilyHosts.has(host) ? "suspended_recurring_off_family_zero_yield" : null;
    return {
      host,
      ...DOMAIN_META[host],
      historical_decomposition_yield: d.usable_pages,
      passed_semantic_gate_pages: d.passed_pages,
      distinct_items_touched: d.items.size,
      recipes_yielded: d.recipes.size,
      active: !suspended,
      suspended_reason: suspended,
    };
  })
  .sort((a, b) => b.historical_decomposition_yield - a.historical_decomposition_yield || a.host.localeCompare(b.host));

const fullDishes = db.prepare("SELECT COUNT(*) c FROM dishes WHERE record_kind='full'").get().c;
const mappedComponents = db.prepare("SELECT COUNT(*) c FROM dish_components dc JOIN dishes d ON d.dish_id=dc.dish_id WHERE d.record_kind='full'").get().c;
const usdaRows = db.prepare("SELECT COUNT(*) c FROM usda_foods").get().c;
const pending = db.prepare("SELECT decision_type, COUNT(*) c FROM review_queue WHERE status='pending' GROUP BY 1").all();
const pendingByDecision = Object.fromEntries(pending.map((r) => [r.decision_type, r.c]));
const pendingTotal = pending.reduce((s, r) => s + r.c, 0);

const tier1 = [
  {
    id: "usda.local.foundation_sr_fndds",
    name: "USDA Foundation / SR Legacy (2018-04) / FNDDS local snapshot",
    kind: "approved_usda_dataset",
    verified: true,
    source_id: "local:usda_foods",
    release_date: "SR Legacy 2018-04",
    historical_decomposition_yield: mappedComponents,
    full_dishes_supported: fullDishes,
    usda_rows: usdaRows,
  },
  {
    id: "eurofir.retention_factors",
    name: "EuroFIR component retention factors",
    kind: "approved_nutrient_reference",
    verified: true,
    source_id: "eurofir:rf_source",
    release_date: null,
    historical_decomposition_yield: fullDishes,
    usage: "component-level Retention Factors (RF) only; never recipe-level yield",
  },
  {
    id: "sfda.composition",
    name: "SFDA regional composition tables",
    kind: "official_regional_dataset",
    verified: false,
    source_id: null,
    release_date: null,
    historical_decomposition_yield: 0,
    status: "registered_allowlist_no_verified_endpoint_or_release_ingested",
  },
  {
    id: "aub.composition",
    name: "AUB regional composition tables",
    kind: "academic_regional_dataset",
    verified: false,
    source_id: null,
    release_date: null,
    historical_decomposition_yield: 0,
    status: "registered_allowlist_no_verified_endpoint_or_release_ingested",
  },
];

const tier3 = [
  { id: "manual.variant_link", count: pendingByDecision.confirm_variant_parent ?? 0, note: "confirm variant parent + regional ratios" },
  { id: "manual.special_hold", count: pendingByDecision.confirm_special_hold ?? 0, note: "special categories outside standard coverage" },
  { id: "manual.recipe_evidence", count: pendingByDecision.supply_regional_recipe ?? 0, note: "supply regional recipe or verified external composition entry" },
  { id: "manual.dataset_gap", count: 5, note: "freekeh, sumac, pomegranate molasses, Aleppo pepper, orange/rose water & mahlab" },
];

const registry = {
  schema_version: "2.9.1",
  generated_at: new Date().toISOString(),
  ordered_by: "historical_decomposition_yield_desc",
  tiers: [
    { tier: 1, label: "Official/academic composition tables & approved USDA/EuroFIR/regional datasets", total_yield: tier1.reduce((s, e) => s + e.historical_decomposition_yield, 0), entries: tier1 },
    { tier: 2, label: "Controlled regional recipe archives & culinary references", total_yield: tier2Domains.reduce((s, e) => s + e.historical_decomposition_yield, 0), entries: tier2Domains },
    { tier: 3, label: "Manual/file-import review queue for unstandardized or disputed items", total_yield: 0, total_items: pendingTotal, entries: tier3 },
  ],
  budgets: {
    wave_size: 10,
    max_waves: 1,
    direct_http_per_wave: 10,
    chromium_pages_per_wave: 1,
    early_stop_zero_yield_families: 3,
  },
  negative_cache: {
    file: "v26-negative-cache.json",
    ttl_days: 7,
    entries: cache.entries.length,
    bypass_allowed_only_with: ["new_verified_domain", "added_quantitative_constraint"],
  },
  domain_cooldown: {
    suspended_hosts: [...cooldownHosts].map((host) => ({ host, status: 403, reason: "paywall" })),
    policy: "immediately suspend 403/blocked domains and recurring off-family sources",
  },
  circuit_breaker: { consecutive_failures_threshold: 5 },
  dataset_gap_keys: ["freekeh", "sumac", "pomegranate molasses", "Aleppo pepper", "rose/orange blossom water and mahlab"],
  rules: {
    no_fabricated_recipes_urls_densities_macros_or_fdc_ids: true,
    preserve_verified_translations: true,
    missing_ne_zero: true,
    cmp_frying_fndds_2710180_is_frying_oil_absorbed_true: true,
    liquid_phase_grams_null_unless_measured: true,
    drained_boiling_water_and_deep_frying_bath_oil_excluded: true,
  },
};
fs.writeFileSync(path.join(OUT, "v291-expansion-registry.json"), JSON.stringify(registry, null, 2));
console.log(JSON.stringify({
  tier1_yield: registry.tiers[0].total_yield,
  tier2_yield: registry.tiers[1].total_yield,
  tier2_order: tier2Domains.map((d) => ({ host: d.host, yield: d.historical_decomposition_yield, active: d.active })),
  tier3_items: pendingTotal,
  cooldown: registry.domain_cooldown.suspended_hosts,
}, null, 2));
db.close();
