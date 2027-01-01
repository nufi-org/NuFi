// v2.4.1 live recipe retrieval: WP REST search discovery on authentic cooking domains,
// direct fetch with Chromium fallback, domain cooldown, and per-wave circuit breaker.
import fs from "node:fs";
import path from "node:path";
import { openDatabase } from "./db.mjs";
import { createSourceFetcher } from "./sources.mjs";
import { findChromiumExecutable } from "./chromium.mjs";

const OUT = path.resolve("dish-pipeline-data/v241");
const PAGES = path.join(OUT, "pages");
fs.mkdirSync(PAGES, { recursive: true });

const DOMAINS = [
  { host: "www.196flavors.com", search: "https://www.196flavors.com/wp-json/wp/v2/search", weight: 1 },
  { host: "www.themediterraneandish.com", search: "https://www.themediterraneandish.com/wp-json/wp/v2/search", weight: 2 },
  { host: "tasteofmaroc.com", search: "https://tasteofmaroc.com/wp-json/wp/v2/search", weight: 3 },
  { host: "www.hungrypaprikas.com", search: "https://www.hungrypaprikas.com/wp-json/wp/v2/search", weight: 4 },
  { host: "internationalcuisine.com", search: "https://internationalcuisine.com/wp-json/wp/v2/search", weight: 5 },
  { host: "amiraspantry.com", search: "https://amiraspantry.com/wp-json/wp/v2/search", weight: 6 },
  { host: "www.feastingathome.com", search: "https://www.feastingathome.com/wp-json/wp/v2/search", weight: 7 },
  { host: "www.chefjar.com", search: "https://www.chefjar.com/wp-json/wp/v2/search", weight: 8 },
];

const db = openDatabase(path.resolve("dish-pipeline-data/nufi-v2.2.sqlite"));
const dishRows = db
  .prepare(
    `SELECT d.dish_id, d.canonical_key, d.slug, d.dish_family_key, d.dish_type, d.regions_json,
            d.raw_or_input_batch_grams, d.cooked_batch_grams, d.default_serving_grams
       FROM dishes d
      WHERE d.record_kind = 'catalog' AND d.canonical_key NOT LIKE 'review.pending.%'
      ORDER BY d.dish_id`,
  )
  .all();
const translationStmt = db.prepare(
  `SELECT l.locale_code, t.field, t.value, t.translation_status
     FROM translations t JOIN locales l ON l.locale_id = t.locale_id
    WHERE t.entity_type = 'dish' AND t.entity_key = ?`,
);
const queueStmt = db.prepare("SELECT queue_key, question, reason_code FROM review_queue WHERE canonical_key = ?");

const SPECIAL_RE = /(baharat|zaatar|za'atar|dukkah|sumac|ras-el-hanout|harissa|advieh|kabsa-spice|spice|blend|marsala|mastic|beverage|drink|tea|coffee|qishr|karkadeh|sahlab|juice|sherbet|sharbat|syrup|mint-lemonade|lemonade|jallab|tamarind|ayran|laban|kefir)/i;

const items = dishRows.map((row) => {
  const translations = translationStmt.all(row.canonical_key);
  const byLocale = (locale, field) => translations.filter((t) => t.locale_code === locale && t.field === field).map((t) => t.value);
  const en = byLocale("en", "canonical_name")[0] ?? row.slug;
  const ar = byLocale("ar", "canonical_name")[0] ?? "";
  const aliases = [...byLocale("en", "alias"), ...byLocale("ar", "alias")];
  const q = queueStmt.get(row.canonical_key);
  return {
    ...row,
    en,
    ar,
    aliases,
    question: q?.question ?? null,
    category: SPECIAL_RE.test(row.slug) ? "special_categories" : "standard_dishes",
  };
});
items.sort((a, b) => {
  const pri = ["dish.eg.ful-medames", "dish.ye.saltah", "dish.gulf.machboos", "dish.ma.couscous"];
  const ai = pri.indexOf(a.canonical_key);
  const bi = pri.indexOf(b.canonical_key);
  if (ai !== -1 || bi !== -1) return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
  if (a.category !== b.category) return a.category === "standard_dishes" ? -1 : 1;
  return a.dish_id - b.dish_id;
});

const cooldown = new Map();
const failures = [];
const cooldownLog = [];
const breakerLog = [];
const fetcher = createSourceFetcher({ allowChromium: true, chromiumPath: findChromiumExecutable(), timeoutMs: 10_000 });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
const STOP = new Set(["dish", "the", "with", "and", "recipe", "easy", "best", "authentic", "homemade", "traditional", "arabic", "middle", "eastern"]);

const tokenMatches = (hay, token) => {
  if (hay.includes(token)) return true;
  return token.endsWith("s") && hay.includes(token.slice(0, -1));
};

function matchScore(title, url, item) {
  const hay = `${norm(title)} ${norm(url)}`;
  const tokens = norm(item.en).split(" ").filter((t) => t.length > 2 && !STOP.has(t));
  if (!tokens.length) return 0;
  const hits = tokens.filter((token) => tokenMatches(hay, token)).length;
  return hits / tokens.length;
}

const isRateLimitedStatus = (status) => status === 403 || status === 429;

const attemptSearch = async (url) => {
  fetcher.usage.direct_search_queries += 1;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "user-agent": "NufiDishPipeline/2.4 (local nutrition catalog research)", accept: "application/json" },
    });
    clearTimeout(timer);
    if (!res.ok) return { kind: "http", status: res.status };
    return { kind: "ok", data: await res.json() };
  } catch (error) {
    clearTimeout(timer);
    return { kind: "network", error: error?.name === "AbortError" ? "timeout" : "network_error" };
  }
};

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
  return { done: false, lastErr: outcome.error, retryDelay: 400 };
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

async function searchDomain(item, domain) {
  const host = domain.host;
  if (cooldown.has(host)) return { ok: false, skipped: "cooldown" };
  const url = `${domain.search}?search=${encodeURIComponent(item.en)}&per_page=8`;
  const result = await requestWithRetry(url, item, host);
  if (!result.ok) return result;
  return { ok: true, matches: collectMatches(result.data, item) };
}

const collectRecipeNodesLd = (node, out) => {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach((n) => collectRecipeNodesLd(n, out));
    return;
  }
  const types = [].concat(node["@type"] ?? []);
  if (types.includes("Recipe")) out.push(node);
  if (node["@graph"]) collectRecipeNodesLd(node["@graph"], out);
};

const cleanJsonLdIngredient = (value) =>
  String(value).replace(/<[^>]+>/g, "").replace(/&#8211;/g, "-").replace(/&nbsp;/g, " ").trim();

const extractJsonLdRecipe = (html) => {
  const scripts = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  for (const m of scripts) {
    try {
      const out = [];
      collectRecipeNodesLd(JSON.parse(m[1].trim()), out);
      const r = out[0];
      if (!r) continue;
      const ings = r.recipeIngredient ?? r.ingredients ?? [];
      if (ings.length) {
        return {
          name: r.name ?? null,
          yield: r.recipeYield ?? null,
          method: "jsonld",
          ingredients: ings.map(cleanJsonLdIngredient),
        };
      }
    } catch {}
  }
  return null;
};

const extractWprmIngredients = (html) => {
  const blocks = [...html.matchAll(/<li[^>]*class="[^"]*wprm-recipe-ingredient[^"]*"[^>]*>([\s\S]*?)<\/li>/gi)];
  return blocks
    .map((m) => m[1].replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&#8211;/g, "-").replace(/\s+/g, " ").trim())
    .filter(Boolean);
};

const extractEmbeddedIngredients = (html) => {
  const emb = html.match(/"recipeIngredient":\s*\[([\s\S]*?)\]/);
  if (!emb) return [];
  try {
    return JSON.parse(`[${emb[1]}]`).map((x) => String(x).replace(/<[^>]+>/g, "").trim());
  } catch {
    return [];
  }
};

function parseRecipeIngredients(html) {
  const jsonLd = extractJsonLdRecipe(html);
  if (jsonLd) return jsonLd;
  const wprm = extractWprmIngredients(html);
  if (wprm.length) return { name: null, yield: null, method: "wprm", ingredients: wprm };
  const embedded = extractEmbeddedIngredients(html);
  if (embedded.length) return { name: null, yield: null, method: "embedded", ingredients: embedded };
  return { name: null, yield: null, method: null, ingredients: [] };
}

const results = [];
const waveLog = [];
const WAVE_SIZE = 18;
const PRIORITY = new Set(["dish.eg.ful-medames", "dish.ye.saltah", "dish.gulf.machboos", "dish.ma.couscous"]);
let waveIndex = 0;
for (let offset = 0; offset < items.length; offset += WAVE_SIZE) {
  const wave = items.slice(offset, offset + WAVE_SIZE);
  waveIndex += 1;
  let consecutiveFailures = 0;
  let breakerOpen = false;
  const waveStart = { direct: fetcher.usage.direct_search_queries, chromium: fetcher.usage.chromium_pages_loaded };
  for (const item of wave) {
    const record = { canonical_key: item.canonical_key, en: item.en, ar: item.ar, category: item.category, queries: [], candidates: [], pages: [], reason: null };
    if (PRIORITY.has(item.canonical_key)) record.priority = true;
    if (breakerOpen) {
      record.reason = "circuit_breaker_open";
      results.push(record);
      continue;
    }
    const maxDomains = PRIORITY.has(item.canonical_key) ? 4 : 2;
    let domainTries = 0;
    for (const domain of DOMAINS) {
      if (domainTries >= maxDomains) break;
      if (cooldown.has(domain.host)) continue;
      domainTries += 1;
      const res = await searchDomain(item, domain);
      record.queries.push({ host: domain.host, ok: res.ok, error: res.error ?? null, matches: res.matches?.length ?? 0 });
      if (res.ok) {
        consecutiveFailures = 0;
        for (const m of res.matches.slice(0, 1)) {
          if (!record.candidates.some((c) => c.url === m.url)) record.candidates.push(m);
        }
      } else if (!res.skipped) {
        consecutiveFailures += 1;
        if (consecutiveFailures >= 5) {
          breakerOpen = true;
          breakerLog.push({ wave: waveIndex, at_item: item.canonical_key, reason: "5_consecutive_network_failures" });
          break;
        }
      }
      await sleep(120);
    }
    for (const cand of record.candidates.slice(0, PRIORITY.has(item.canonical_key) ? 4 : 2)) {
      if (breakerOpen) break;
      const fetched = await fetcher.fetch(cand.url);
      const entry = { url: cand.url, title: cand.title, ok: fetched.ok, method: fetched.method, error: fetched.error ?? null, ingredients: 0, recipe_name: null };
      if (fetched.ok) {
        consecutiveFailures = 0;
        const slug = `${item.slug}-${cand.url.replace(/^https?:\/\//, "").replace(/[^a-z0-9]+/gi, "-").slice(0, 80)}`;
        fs.writeFileSync(path.join(PAGES, `${slug}.html`), fetched.body);
        const parsed = parseRecipeIngredients(fetched.body);
        entry.ingredients = parsed.ingredients.length;
        entry.recipe_name = parsed.name;
        entry.extract_method = parsed.method;
        entry.file = `${slug}.html`;
        entry.ingredient_list = parsed.ingredients;
      } else {
        consecutiveFailures += 1;
        failures.push({ item: item.canonical_key, host: new URL(cand.url).hostname, reason: fetched.error ?? "fetch_failed" });
      }
      record.pages.push(entry);
      await sleep(150);
    }
    const usable = record.pages.filter((p) => p.ok && p.ingredients >= 4);
    if (usable.length >= 2) record.reason = "sources_retrieved";
    else if (usable.length === 1) record.reason = "single_source_only";
    else if (breakerOpen) record.reason = "circuit_breaker_open";
    else record.reason = "no_public_source_found";
    results.push(record);
  }
  waveLog.push({
    wave: waveIndex,
    items: wave.length,
    priority: wave.filter((i) => PRIORITY.has(i.canonical_key)).length,
    direct_queries: fetcher.usage.direct_search_queries - waveStart.direct,
    chromium_pages: fetcher.usage.chromium_pages_loaded - waveStart.chromium,
    circuit_breaker_open: breakerOpen,
    cooldown_domains: [...cooldown.keys()],
  });
  console.log(`wave ${waveIndex}: ${wave.length} items, direct=${fetcher.usage.direct_search_queries - waveStart.direct}, chromium=${fetcher.usage.chromium_pages_loaded - waveStart.chromium}, breaker=${breakerOpen}`);
  fs.writeFileSync(path.join(OUT, "retrieval-progress.json"), JSON.stringify({ results, waveLog, failures, cooldownLog, breakerLog, usage: fetcher.usage }, null, 2));
}

const summary = {
  generated_at: new Date().toISOString(),
  total_items: items.length,
  priority_items: items.filter((i) => PRIORITY.has(i.canonical_key)).map((i) => i.en),
  category_counts: items.reduce((acc, i) => ({ ...acc, [i.category]: (acc[i.category] ?? 0) + 1 }), {}),
  usage: fetcher.usage,
  waves: waveLog,
  cooldown_log: cooldownLog,
  breaker_log: breakerLog,
  failure_reason_counts: failures.reduce((acc, f) => ({ ...acc, [f.reason]: (acc[f.reason] ?? 0) + 1 }), {}),
  reason_counts: results.reduce((acc, r) => ({ ...acc, [r.reason]: (acc[r.reason] ?? 0) + 1 }), {}),
};
fs.writeFileSync(path.join(OUT, "retrieval-summary.json"), JSON.stringify(summary, null, 2));
fs.writeFileSync(path.join(OUT, "retrieval-results.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify(summary, null, 2));
db.close();
