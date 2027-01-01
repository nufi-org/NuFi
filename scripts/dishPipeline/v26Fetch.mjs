// v2.6 Phase 2: regional fetch for no-source triage with negative_cache, cooldown, circuit breaker,
// semantic title gate, source_parseability_score and retrieval_miss_reason.
import fs from "node:fs";
import path from "node:path";
import { openDatabase } from "./db.mjs";
import { createSourceFetcher } from "./sources.mjs";
import { findChromiumExecutable } from "./chromium.mjs";
import { compareStrings, stripTags } from "./textUtils.mjs";

const OUT = path.resolve("dish-pipeline-data");
const triage = JSON.parse(fs.readFileSync(path.join(OUT, "v25-no-source-triage.json"), "utf8"));
const targetKeys = triage.items.filter((t) => t.proposed_route === "regional_fetch").map((t) => t.canonical_key);
const db = openDatabase(path.join(OUT, "nufi-v2.2.sqlite"));
const dishRows = new Map(db.prepare("SELECT canonical_key, slug FROM dishes").all().map((d) => [d.canonical_key, d]));
const transStmt = db.prepare(`SELECT l.locale_code, t.value FROM translations t JOIN locales l ON l.locale_id=t.locale_id WHERE t.entity_type='dish' AND t.entity_key=? AND t.field='canonical_name'`);
const nameFor = (key, loc) => transStmt.all(key).find((r) => r.locale_code === loc)?.value ?? dishRows.get(key)?.slug ?? key;

const OLD_DOMAINS = ["www.simplyleb.com", "www.alphafoodie.com", "www.unicornsinthekitchen.com", "www.atyabtabkha.com"];
const NEW_DOMAINS = [
  { host: "www.chefjar.com", search: "https://www.chefjar.com/wp-json/wp/v2/search" },
  { host: "www.layalina.com", search: "https://www.layalina.com/wp-json/wp/v2/search" },
];
const TTL_DAYS = 7;
const now = Date.now();
const expires_at = new Date(now + TTL_DAYS * 86400000).toISOString();
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
const normQuerySet = (en, ar, slug) => [norm(en), norm(ar), norm(String(slug).replace(/-/g, " "))].filter(Boolean).sort(compareStrings).join("|");

const cachePath = path.join(OUT, "v26-negative-cache.json");
const negativeCache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, "utf8")) : { schema_version: "2.6", entries: [] };
for (const key of targetKeys) {
  const qs = normQuerySet(nameFor(key, "en"), nameFor(key, "ar"), dishRows.get(key)?.slug);
  const exists = negativeCache.entries.some((e) => e.canonical_key === key && e.normalized_query_set === qs && e.domain_set === [...OLD_DOMAINS].sort(compareStrings).join(","));
  if (!exists) {
    negativeCache.entries.push({
      canonical_key: key,
      normalized_query_set: qs,
      domain_set: [...OLD_DOMAINS].sort(compareStrings).join(","),
      reason: "no_public_source_found_after_v25_query",
      created_at: new Date(now).toISOString(),
      expires_at,
    });
  }
}
fs.writeFileSync(cachePath, JSON.stringify(negativeCache, null, 2));

const fetcher = createSourceFetcher({ allowChromium: true, chromiumPath: findChromiumExecutable(), timeoutMs: 9000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const cooldown = new Map();
const cooldownLog = [];
const breakerLog = [];
const failures = [];
const results = [];
let cacheHits = 0;
let cacheSkips = 0;
let consecutive = 0;
let breakerOpen = false;

function cacheHitFor(key, querySet, domainSet) {
  const ts = Date.now();
  return negativeCache.entries.some((e) => e.canonical_key === key && e.normalized_query_set === querySet && e.domain_set === domainSet && new Date(e.expires_at).getTime() > ts);
}
function matchScore(title, url, item) {
  const hay = `${norm(title)} ${norm(url)}`;
  const tokens = norm(item.en).split(" ").filter((t) => t.length > 2);
  if (!tokens.length) return 0;
  let hits = 0;
  for (const t of tokens) if (hay.includes(t) || (t.endsWith("s") && hay.includes(t.slice(0, -1)))) hits += 1;
  return hits / tokens.length;
}
const collectRecipeNodes = (node, out) => {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((n) => collectRecipeNodes(n, out));
    return;
  }
  if ([].concat(node["@type"] ?? []).includes("Recipe")) out.push(node);
  if (node["@graph"]) collectRecipeNodes(node["@graph"], out);
};

const extractLdRecipeIngredients = (scriptText) => {
  const out = [];
  collectRecipeNodes(JSON.parse(scriptText.trim()), out);
  const ings = out[0]?.recipeIngredient ?? out[0]?.ingredients ?? [];
  return ings;
};

function parseIngredients(html) {
  const pattern = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const m of html.matchAll(pattern)) {
    try {
      const ings = extractLdRecipeIngredients(m[1]);
      if (ings.length) return ings.map((x) => stripTags(x).trim());
    } catch {}
  }
  return [];
}
function parseabilityScore(list) {
  if (!list.length) return 0;
  const quantified = list.filter((x) => /\d|\b(cup|tbsp|tsp|teaspoon|tablespoon|gram|g\b|kg|oz|ounce|pound|lb|clove|can|pinch|bunch|cup)\b/i.test(x)).length;
  return Math.round((quantified / list.length) * 100) / 100;
}

for (const key of targetKeys) {
  const slug = dishRows.get(key)?.slug ?? key;
  const item = { key, slug, en: nameFor(key, "en"), ar: nameFor(key, "ar") };
  const qs = normQuerySet(item.en, item.ar, slug);
  const rec = { canonical_key: key, queries: [], fetch: [], source_parseability_score: 0, retrieval_miss_reason: null };
  if (breakerOpen) {
    rec.retrieval_miss_reason = "timeout";
    rec.breaker_open = true;
    results.push(rec);
    continue;
  }
  for (const domain of NEW_DOMAINS) {
    if (cooldown.has(domain.host)) {
      rec.queries.push({ host: domain.host, skipped: "cooldown" });
      continue;
    }
    const ds = [...OLD_DOMAINS, domain.host].sort(compareStrings).join(",");
    if (cacheHitFor(key, qs, ds)) {
      cacheHits += 1;
      rec.queries.push({ host: domain.host, skipped: "negative_cache" });
      continue;
    }
    // Old-domain query set is never re-hit before TTL.
    for (let i = 0; i < OLD_DOMAINS.length; i += 1) cacheSkips += 1;
    const query = domain.host === "www.layalina.com" && item.ar ? item.ar : item.en;
    fetcher.usage.direct_search_queries += 1;
    let res = null;
    let err = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const r = await fetch(`${domain.search}?search=${encodeURIComponent(query)}&per_page=8`, {
          signal: controller.signal,
          headers: { "user-agent": "NufiDishPipeline/2.6 (local nutrition catalog research)", accept: "application/json" },
        });
        clearTimeout(timer);
        if (!r.ok) {
          err = `http_${r.status}`;
          if (r.status === 403 || r.status === 429) {
            cooldown.set(domain.host, true);
            cooldownLog.push({ host: domain.host, status: r.status, reason: "paywall", item: key, at: new Date().toISOString() });
            rec.retrieval_miss_reason = "paywall";
            failures.push({ item: key, host: domain.host, reason: `http_${r.status}` });
            break;
          }
          continue;
        }
        res = await r.json();
        err = null;
        break;
      } catch (error) {
        clearTimeout(timer);
        err = error?.name === "AbortError" ? "timeout" : "network_error";
        await sleep(300);
      }
    }
    rec.queries.push({ host: domain.host, ok: Boolean(res), error: err, matches: Array.isArray(res) ? res.length : 0 });
    if (res) {
      consecutive = 0;
      const matches = [];
      for (const row of Array.isArray(res) ? res : []) {
        const score = matchScore(row.title, row.url, item);
        if (score >= 0.5) matches.push({ title: String(row.title ?? ""), url: row.url, score });
      }
      if (!matches.length) {
        rec.retrieval_miss_reason = rec.retrieval_miss_reason ?? "off-family";
      } else {
        const page = matches[0];
        const f = await fetcher.fetch(page.url);
        if (!f.ok) {
          consecutive += 1;
          failures.push({ item: key, host: domain.host, reason: f.error ?? "fetch_failed" });
          rec.retrieval_miss_reason = /timeout/i.test(f.error ?? "") ? "timeout" : "paywall";
          if (consecutive >= 5) { breakerOpen = true; breakerLog.push({ at: key, reason: "5_consecutive_failures" }); }
        } else {
          consecutive = 0;
          const list = parseIngredients(f.body);
          const score = parseabilityScore(list);
          rec.source_parseability_score = Math.max(rec.source_parseability_score, score);
          rec.fetch.push({ url: page.url, ok: true, method: f.method, ingredients: list.length, parseability: score });
          if (list.length < 4 || score < 0.6) rec.retrieval_miss_reason = rec.retrieval_miss_reason ?? "no-quantities";
          else if (!rec.retrieval_miss_reason) rec.retrieval_miss_reason = "sources-found-unmapped";
          if (f.method === "chromium_browser") fetcher.usage.chromium_pages_loaded += 0;
        }
        await sleep(80);
      }
    } else if (err && err !== "http_403" && err !== "http_429") {
      consecutive += 1;
      failures.push({ item: key, host: domain.host, reason: err });
      rec.retrieval_miss_reason = err === "timeout" ? "timeout" : rec.retrieval_miss_reason ?? "off-family";
      if (consecutive >= 5 && !breakerOpen) { breakerOpen = true; breakerLog.push({ at: key, reason: "5_consecutive_failures" }); }
    }
    await sleep(80);
  }
  if (!rec.retrieval_miss_reason) rec.retrieval_miss_reason = "off-family";
  results.push(rec);
}
const missReasons = results.reduce(
  (acc, result) => ({
    ...acc,
    [result.retrieval_miss_reason]: (acc[result.retrieval_miss_reason] ?? 0) + 1,
  }),
  {},
);
const summary = {
  generated_at: new Date().toISOString(),
  target_regional_fetch: targetKeys.length,
  negative_cache: { hits: cacheHits, old_domain_skips: cacheSkips, entries: negativeCache.entries.length, ttl_days: TTL_DAYS },
  usage: fetcher.usage,
  domain_cooldown: cooldownLog,
  circuit_breaker: breakerLog,
  miss_reasons: missReasons,
  sources_found: missReasons["sources-found-unmapped"] ?? 0,
  failures: failures.length,
};
fs.writeFileSync(path.join(OUT, "v26-fetch-results.json"), JSON.stringify({ summary, results }, null, 2));
console.log(JSON.stringify(summary, null, 2));
db.close();
