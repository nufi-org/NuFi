// v2.5 Phase 2: regional source expansion on new authentic domains, waves of 20,
// semantic title gate, domain cooldown and per-wave circuit breaker.
import fs from "node:fs";
import path from "node:path";
import { openDatabase } from "./db.mjs";
import { createSourceFetcher } from "./sources.mjs";
import { findChromiumExecutable } from "./chromium.mjs";
import { stripTags } from "./textUtils.mjs";

const OUT = path.resolve("dish-pipeline-data/v25");
const PAGES = path.join(OUT, "pages");
fs.mkdirSync(PAGES, { recursive: true });
const args = Object.fromEntries(
  process.argv.slice(2).filter((a) => a.startsWith("--")).map((a) => {
    const [k, ...v] = a.slice(2).split("=");
    return [k, v.length ? v.join("=") : true];
  }),
);
const registryPath = path.resolve("dish-pipeline-data/v291-expansion-registry.json");
const registry = fs.existsSync(registryPath) ? JSON.parse(fs.readFileSync(registryPath, "utf8")) : null;
const tier2 = registry?.tiers?.find((t) => t.tier === 2)?.entries ?? [];
const FALLBACK_DOMAINS = [
  { host: "www.simplyleb.com", search: "https://www.simplyleb.com/wp-json/wp/v2/search" },
  { host: "www.alphafoodie.com", search: "https://www.alphafoodie.com/wp-json/wp/v2/search" },
  { host: "www.unicornsinthekitchen.com", search: "https://www.unicornsinthekitchen.com/wp-json/wp/v2/search" },
  { host: "www.atyabtabkha.com", search: "https://www.atyabtabkha.com/wp-json/wp/v2/search", arabic: true },
];
const DOMAINS = tier2.length
  ? tier2.filter((d) => d.active && d.endpoint).map((d) => ({ host: d.host, search: d.endpoint, arabic: d.locale === "ar" }))
  : FALLBACK_DOMAINS;
const BUDGET = {
  wave_size: Number(args["wave-size"] ?? registry?.budgets?.wave_size ?? 10),
  max_waves: Number(args["max-waves"] ?? registry?.budgets?.max_waves ?? 1),
  direct_per_wave: Number(args["direct-per-wave"] ?? registry?.budgets?.direct_http_per_wave ?? 10),
  chromium_per_wave: Number(args["chromium-per-wave"] ?? registry?.budgets?.chromium_pages_per_wave ?? 1),
  early_stop_zero_yield_families: Number(args["early-stop"] ?? registry?.budgets?.early_stop_zero_yield_families ?? 3),
};
const VALID_BYPASS = new Set(["new_verified_domain", "added_quantitative_constraint"]);
const bypassReason = typeof args["bypass-reason"] === "string" ? args["bypass-reason"] : null;
const bypassKeys = new Set(typeof args["bypass-keys"] === "string" ? args["bypass-keys"].split(",").filter(Boolean) : []);
if (bypassReason && !VALID_BYPASS.has(bypassReason)) {
  throw new Error(`invalid bypass_reason: ${bypassReason}`);
}
let bypassCount = 0;
const db = openDatabase(path.resolve("dish-pipeline-data/nufi-v2.2.sqlite"));
const pending = db
  .prepare(
    `SELECT r.canonical_key, d.dish_id, d.slug, d.dish_family_key,
            (SELECT value FROM translations t JOIN locales l ON l.locale_id=t.locale_id WHERE t.entity_type='dish' AND t.entity_key=d.canonical_key AND l.locale_code='en' AND t.field='canonical_name' LIMIT 1) en,
            (SELECT value FROM translations t JOIN locales l ON l.locale_id=t.locale_id WHERE t.entity_type='dish' AND t.entity_key=d.canonical_key AND l.locale_code='ar' AND t.field='canonical_name' LIMIT 1) ar
       FROM review_queue r JOIN dishes d ON d.dish_id=r.dish_id
      WHERE r.status='pending' AND r.review_reasons_json LIKE '%single-source-only%'
         OR r.status='pending' AND r.review_reasons_json LIKE '%no-public-source-found%'
      ORDER BY r.review_id`,
  )
  .all();
const items = pending.map((r) => ({ ...r, en: r.en ?? r.slug, ar: r.ar ?? "" }));
const cooldown = new Map();
const failures = [];
const cooldownLog = [];
const breakerLog = [];
const fetcher = createSourceFetcher({ allowChromium: BUDGET.chromium_per_wave > 0, chromiumPath: findChromiumExecutable(), timeoutMs: 9000 });
const directOnlyFetcher = createSourceFetcher({ allowChromium: false, timeoutMs: 9000 });
const negativeCachePath = path.join(path.resolve("dish-pipeline-data"), "v26-negative-cache.json");
const negativeCache = fs.existsSync(negativeCachePath) ? JSON.parse(fs.readFileSync(negativeCachePath, "utf8")) : { entries: [] };
let cacheHits = 0;
let cacheSkips = 0;
function isCacheBlocked(key, host) {
  const entry = negativeCache.entries.find((e) => e.canonical_key === key && new Date(e.expires_at).getTime() > Date.now());
  if (!entry) return false;
  const blocked = entry.domain_set.split(",").includes(host);
  if (!blocked) return false;
  if (!bypassReason) return true;
  if (!bypassKeys.has(key)) return true;
  bypassCount += 1;
  return false;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
const STOP = new Set(["dish", "the", "with", "and", "recipe", "easy", "best", "authentic", "homemade", "traditional", "arabic", "middle", "eastern"]);
function matchScore(title, url, item) {
  const hay = `${norm(title)} ${norm(url)}`;
  const tokens = norm(item.en).split(" ").filter((t) => t.length > 2 && !STOP.has(t));
  if (!tokens.length) return 0;
  let hits = 0;
  for (const t of tokens) if (hay.includes(t) || (t.endsWith("s") && hay.includes(t.slice(0, -1)))) hits += 1;
  return hits / tokens.length;
}
const attemptSearch = async (url) => {
  fetcher.usage.direct_search_queries += 1;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { "user-agent": "NufiDishPipeline/2.5 (local nutrition catalog research)", accept: "application/json" } });
    clearTimeout(timer);
    if (!res.ok) return { kind: "http", status: res.status };
    return { kind: "ok", data: await res.json() };
  } catch (error) {
    clearTimeout(timer);
    return { kind: "network", error: error?.name === "AbortError" ? "timeout" : "network_error" };
  }
};

const isRateLimitedStatus = (status) => status === 403 || status === 429;

const handleRateLimited = (host, status, item) => {
  const reason = `http_${status}`;
  cooldown.set(host, true);
  cooldownLog.push({ host, status, reason, item: item.canonical_key });
  failures.push({ item: item.canonical_key, host, reason });
  return { ok: false, error: reason };
};

const handleHttpOutcome = (outcome, item, host) => {
  if (isRateLimitedStatus(outcome.status)) {
    return { done: true, value: handleRateLimited(host, outcome.status, item) };
  }
  return { done: false, lastErr: `http_${outcome.status}`, retryDelay: 0 };
};

const runSearchAttempt = async (url, item, host) => {
  const outcome = await attemptSearch(url);
  if (outcome.kind === "ok") return { done: true, value: { ok: true, data: outcome.data } };
  if (outcome.kind === "http") return handleHttpOutcome(outcome, item, host);
  return { done: false, lastErr: outcome.error, retryDelay: 350 };
};

const requestWithRetry = async (url, item, host) => {
  let lastErr = "unknown";
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await runSearchAttempt(url, item, host);
    if (result.done) return result.value;
    lastErr = result.lastErr;
    if (result.retryDelay > 0) await sleep(result.retryDelay);
  }
  if (lastErr === "timeout") {
    cooldown.set(host, true);
    cooldownLog.push({ host, reason: lastErr, item: item.canonical_key });
  }
  failures.push({ item: item.canonical_key, host, reason: lastErr });
  return { ok: false, error: lastErr };
};

const collectMatches = (data, item) =>
  (Array.isArray(data) ? data : []).flatMap((row) => {
    const score = matchScore(row.title, row.url, item);
    return score >= 0.5 ? [{ title: String(row.title ?? ""), url: row.url, score }] : [];
  });

async function search(item, domain) {
  if (cooldown.has(domain.host)) return { ok: false, skipped: "cooldown" };
  const query = domain.arabic && item.ar ? item.ar : item.en;
  const url = `${domain.search}?search=${encodeURIComponent(query)}&per_page=8`;
  const result = await requestWithRetry(url, item, domain.host);
  if (!result.ok) return result;
  return { ok: true, matches: collectMatches(result.data, item) };
}

const collectRecipeNodesLd = (node, out) => {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((n) => collectRecipeNodesLd(n, out));
    return;
  }
  if ([].concat(node["@type"] ?? []).includes("Recipe")) out.push(node);
  if (node["@graph"]) collectRecipeNodesLd(node["@graph"], out);
};

const extractJsonLdIngredients = (html) => {
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const out = [];
      collectRecipeNodesLd(JSON.parse(m[1].trim()), out);
      const ings = out[0]?.recipeIngredient ?? out[0]?.ingredients ?? [];
      if (ings.length) return ings.map((x) => stripTags(x).trim());
    } catch {}
  }
  return [];
};

function parseIngredients(html) {
  const jsonLd = extractJsonLdIngredients(html);
  if (jsonLd.length) return jsonLd;
  const wprm = [...html.matchAll(/<li[^>]*class="[^"]*wprm-recipe-ingredient[^"]*"[^>]*>([\s\S]*?)<\/li>/gi)]
    .map((m) => stripTags(m[1], " ").replace(/\s+/g, " ").trim()).filter(Boolean);
  return wprm;
}

const results = [];
const waveLog = [];
const WAVE = BUDGET.wave_size;
let waveIndex = 0;
const earlyStop = { triggered: false, at_wave: null, zero_yield_families: [], reason: null };
const zeroYieldFamilies = [];
const totalUsage = () => ({
  direct_search_queries: fetcher.usage.direct_search_queries + directOnlyFetcher.usage.direct_search_queries,
  chromium_install_invoked: fetcher.usage.chromium_install_invoked || directOnlyFetcher.usage.chromium_install_invoked,
  chromium_pages_loaded: fetcher.usage.chromium_pages_loaded + directOnlyFetcher.usage.chromium_pages_loaded,
});
for (let offset = 0; offset < items.length && waveIndex < BUDGET.max_waves; offset += WAVE) {
  const wave = items.slice(offset, offset + WAVE);
  waveIndex += 1;
  let consecutive = 0;
  let breakerOpen = false;
  let waveZeroFamilies = 0;
  const startU = totalUsage();
  for (const item of wave) {
    const rec = { canonical_key: item.canonical_key, en: item.en, dish_family_key: item.dish_family_key ?? null, queries: [], pages: [], semantic_gate: [], reason: null, budget_exhausted: false };
    if (breakerOpen) { rec.reason = "circuit_breaker_open"; results.push(rec); continue; }
    if (earlyStop.triggered) { rec.reason = "early_stop_zero_yield_family"; results.push(rec); continue; }
    let tried = 0;
    for (const domain of DOMAINS) {
      if (tried >= 3) break;
      if (cooldown.has(domain.host)) continue;
      const used = totalUsage();
      if (used.direct_search_queries - startU.direct_search_queries >= BUDGET.direct_per_wave) {
        rec.budget_exhausted = true;
        break;
      }
      tried += 1;
      if (isCacheBlocked(item.canonical_key, domain.host)) {
        cacheHits += 1;
        cacheSkips += 1;
        rec.queries.push({ host: domain.host, skipped: "negative_cache" });
        continue;
      }
      const res = await search(item, domain);
      rec.queries.push({ host: domain.host, ok: res.ok, error: res.error ?? null, matches: res.matches?.length ?? 0 });
      if (res.ok) {
        consecutive = 0;
        for (const m of res.matches.slice(0, 1)) {
          if (!rec.pages.some((p) => p.url === m.url)) rec.pages.push({ url: m.url, title: m.title, pending: true });
        }
      } else if (!res.skipped) {
        consecutive += 1;
        if (consecutive >= 5) { breakerOpen = true; breakerLog.push({ wave: waveIndex, at: item.canonical_key }); break; }
      }
      await sleep(100);
    }
    for (const page of rec.pages.filter((p) => p.pending).slice(0, 2)) {
      if (breakerOpen || earlyStop.triggered) break;
      const used = totalUsage();
      const chromiumUsed = used.chromium_pages_loaded - startU.chromium_pages_loaded;
      const activeFetcher = chromiumUsed < BUDGET.chromium_per_wave ? fetcher : directOnlyFetcher;
      const f = await activeFetcher.fetch(page.url);
      page.pending = false;
      page.ok = f.ok;
      page.method = f.method;
      page.error = f.error ?? null;
      page.ingredients = 0;
      if (f.ok) {
        consecutive = 0;
        const slug = `${item.slug}-${page.url.replace(/^https?:\/\//, "").replace(/[^a-z0-9]+/gi, "-").slice(0, 80)}`;
        fs.writeFileSync(path.join(PAGES, `${slug}.html`), f.body);
        const list = parseIngredients(f.body);
        page.ingredients = list.length;
        page.file = `${slug}.html`;
        page.ingredient_list = list;
        page.semantic_gate = list.length >= 4 && matchScore(page.title, page.url, item) >= 0.5 ? "passed" : "rejected";
      } else {
        consecutive += 1;
        failures.push({ item: item.canonical_key, host: new URL(page.url).hostname, reason: f.error ?? "fetch_failed" });
      }
      await sleep(120);
    }
    const usable = rec.pages.filter((p) => p.ok && p.ingredients >= 4 && p.semantic_gate === "passed");
    rec.reason = usable.length >= 2 ? "sources_retrieved" : usable.length === 1 ? "single_source_only" : rec.budget_exhausted ? "budget_exhausted" : "no_public_source_found";
    results.push(rec);
    if (usable.length === 0 && !rec.budget_exhausted) {
      waveZeroFamilies += 1;
      zeroYieldFamilies.push({ family: item.dish_family_key ?? null, canonical_key: item.canonical_key, wave: waveIndex });
      if (waveZeroFamilies >= BUDGET.early_stop_zero_yield_families) {
        earlyStop.triggered = true;
        earlyStop.at_wave = waveIndex;
        earlyStop.zero_yield_families = [...zeroYieldFamilies];
        earlyStop.reason = `${waveZeroFamilies}_zero_yield_items_in_wave`;
        break;
      }
    } else if (usable.length > 0) {
      waveZeroFamilies = 0;
    }
  }
  const endU = totalUsage();
  waveLog.push({ wave: waveIndex, items: wave.length, processed: results.filter((r) => wave.some((w) => w.canonical_key === r.canonical_key)).length, direct: endU.direct_search_queries - startU.direct_search_queries, chromium: endU.chromium_pages_loaded - startU.chromium_pages_loaded, breaker: breakerOpen, cooldown: [...cooldown.keys()], early_stop: earlyStop.triggered });
  console.log(`wave ${waveIndex}: ${wave.length} items direct=${endU.direct_search_queries - startU.direct_search_queries} chromium=${endU.chromium_pages_loaded - startU.chromium_pages_loaded} breaker=${breakerOpen} early_stop=${earlyStop.triggered}`);
  fs.writeFileSync(path.join(OUT, "retrieval-progress.json"), JSON.stringify({ results, waveLog, failures, cooldownLog, breakerLog, usage: totalUsage(), budgets: BUDGET, earlyStop }, null, 2));
}
const summary = {
  generated_at: new Date().toISOString(),
  total_items: items.length,
  processed_items: results.length,
  usage: totalUsage(),
  budgets: BUDGET,
  registry_domains: DOMAINS.map((d) => d.host),
  negative_cache: { hits: cacheHits, skips: cacheSkips, entries: negativeCache.entries.length, bypass_count: bypassCount, bypass_reason: bypassReason, bypass_keys: [...bypassKeys] },
  waves: waveLog,
  early_stop: earlyStop,
  zero_yield_families: zeroYieldFamilies,
  cooldown_log: cooldownLog,
  breaker_log: breakerLog,
  failure_reasons: failures.reduce((a, f) => ({ ...a, [f.reason]: (a[f.reason] ?? 0) + 1 }), {}),
  reason_counts: results.reduce((a, r) => ({ ...a, [r.reason]: (a[r.reason] ?? 0) + 1 }), {}),
};
fs.writeFileSync(path.join(OUT, "retrieval-summary.json"), JSON.stringify(summary, null, 2));
fs.writeFileSync(path.join(OUT, "retrieval-results.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify(summary, null, 2));
db.close();
