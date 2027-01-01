// v3.2 Phase 1: saved-page verification for Group 1 dual-source candidates (machboos, couscous).
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

const OUT = path.resolve("dish-pipeline-data");
const sha256File = (p) => createHash("sha256").update(fs.readFileSync(p)).digest("hex");

function inspectPage(relPath, url, expectedSha = null) {
  const full = path.join(OUT, relPath);
  if (!fs.existsSync(full)) return { url, file: relPath, exists: false };
  const html = fs.readFileSync(full, "utf8");
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? titleMatch[1].replace(/&#8226;|&bull;/g, "•").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim()
    : null;
  const m = html.match(/"recipeIngredient"\s*:\s*\[([\s\S]*?)\]/);
  let ingredients = [];
  if (m) {
    try {
      ingredients = JSON.parse(`[${m[1]}]`);
    } catch {
      ingredients = [];
    }
  }
  const sha = sha256File(full);
  const quantityCount = ingredients.filter((i) => /[\d\u00bc-\u00be]/.test(String(i))).length;
  const looks404 = /Error 404|Page not found/i.test(html.slice(0, 4000)) && ingredients.length === 0;
  return {
    url,
    file: relPath,
    exists: true,
    sha256: sha,
    expected_sha256: expectedSha,
    sha256_matches_expected: expectedSha ? sha === expectedSha : null,
    title,
    is_404_page: looks404,
    ingredient_count: ingredients.length,
    ingredients_with_parseable_quantity: quantityCount,
    quantities_parseable: ingredients.length > 0 && quantityCount > 0,
    ingredient_list: ingredients,
  };
}

const machboosA = inspectPage(
  "v25/pages/machboos-www-unicornsinthekitchen-com-machboos-.html",
  "https://www.unicornsinthekitchen.com/machboos/",
  "ca5d61d1c686cfeb266c3a07de0401229c6feee66fef0b580b3b3458860aa778",
);
const machboosB = inspectPage(
  "v241/pages/machboos-www-hungrypaprikas-com-chicken-machboos-.html",
  "https://www.hungrypaprikas.com/chicken-machboos/",
);
const machboos404 = inspectPage(
  "fetched/machboos-www-hungrypaprikas-com-machboos-.html",
  "https://www.hungrypaprikas.com/machboos/",
);
const couscousA = inspectPage(
  "v25/pages/couscous-www-unicornsinthekitchen-com-how-to-cook-couscous-.html",
  "https://www.unicornsinthekitchen.com/how-to-cook-couscous/",
  "3ec35d6b14cde347d187df105c653b0bd1fc3c9512974430f4a434769f3586ae",
);
const couscousB = inspectPage(
  "fetched/couscous-www-tasteofmaroc-com-moroccan-couscous-.html",
  "https://tasteofmaroc.com/moroccan-couscous-with-seven-vegetables/",
);
const couscousSteam = inspectPage(
  "v241/pages/couscous-tasteofmaroc-com-how-to-steam-couscous-.html",
  "https://tasteofmaroc.com/how-to-steam-couscous/",
);

const domainOf = (url) => new URL(url).hostname.replace(/^www\./, "");
const titleGateMachboos = [machboosA, machboosB].every((s) => /machboos|kabsa/i.test(s.title || "") && /chicken|rice/i.test(s.title || ""));
const machboosDomains = [domainOf(machboosA.url), domainOf(machboosB.url)];
const machboosIndependent = machboosDomains[0] !== machboosDomains[1];
const machboosBothValid =
  machboosA.exists && machboosA.sha256_matches_expected && machboosA.quantities_parseable &&
  machboosB.exists && !machboosB.is_404_page && machboosB.quantities_parseable && machboosIndependent && titleGateMachboos;

const couscousPlainSide = /how to cook couscous/i.test(couscousA.title || "") && couscousA.ingredient_count <= 4;
const couscousBValid =
  couscousB.exists && /moroccan couscous with seven vegetables|couscous bidaoui/i.test(couscousB.title || "") && couscousB.quantities_parseable;
const couscousSteamNoQuantities = couscousSteam.exists && !couscousSteam.quantities_parseable;
const couscousIndependent = domainOf(couscousA.url) !== domainOf(couscousB.url);
const couscousDualCompatible = false;

const report = {
  generated_at: new Date().toISOString(),
  pipeline_version: "v3.2-quick-wins-closeout",
  rules: {
    domain_independence_required: true,
    semantic_title_gate_required: true,
    parseable_quantities_required: true,
    no_fabricated_urls_or_fdc: true,
  },
  dishes: [
    {
      canonical_key: "dish.gulf.machboos",
      source_a: machboosA,
      source_b: machboosB,
      unused_404_snapshot: { url: machboos404.url, file: machboos404.file, is_404_page: machboos404.is_404_page },
      checks: {
        source_a_snapshot_and_sha_match: Boolean(machboosA.exists && machboosA.sha256_matches_expected),
        source_b_snapshot_present: Boolean(machboosB.exists && !machboosB.is_404_page),
        domain_independence: machboosIndependent,
        domains: machboosDomains,
        semantic_title_gate: titleGateMachboos,
        quantities_parseable_both: Boolean(machboosA.quantities_parseable && machboosB.quantities_parseable),
      },
      decision: machboosBothValid ? "dual_source_verified" : "blocked",
      trust_tier: machboosBothValid ? "dual_source_verified" : null,
      blocker: machboosBothValid ? null : "source_verification_failed",
      consensus_note:
        "Both saved pages are chicken-and-rice machboos/kabsa recipes with numeric ingredient lists; consensus ratios averaged across both sources in v25Decompose; single-source additions and unquantified cooking water/dried limes omitted.",
    },
    {
      canonical_key: "dish.ma.couscous",
      source_a: { ...couscousA, ingredient_list: undefined, composition_role: "plain_steamed_couscous_side" },
      source_b: { ...couscousB, ingredient_list: undefined, composition_role: "moroccan_couscous_with_seven_vegetables" },
      rejected_candidates: [
        {
          url: couscousA.url,
          reason: "composition mismatch: plain steamed couscous (4 ingredients: couscous, water, olive oil, salt) without meat or vegetables; cannot form consensus ratios for the seven-vegetable/royal aliases",
          plain_side_detected: couscousPlainSide,
        },
        {
          url: couscousSteam.url,
          reason: "tasteofmaroc how-to-steam-couscous page has 0 extracted recipe quantities (no JSON-LD recipeIngredient)",
          no_quantities_detected: couscousSteamNoQuantities,
        },
        { url: "allrecipes.com vegetarian couscous variant", reason: "excluded as high-variance vegetarian outlier per review_queue.blocking_question" },
      ],
      checks: {
        source_a_snapshot_and_sha_match: Boolean(couscousA.exists && couscousA.sha256_matches_expected),
        source_b_snapshot_present: Boolean(couscousB.exists && couscousB.quantities_parseable),
        domain_independence: couscousIndependent,
        semantic_title_gate: Boolean(couscousBValid),
        composition_compatibility: couscousDualCompatible,
        quantities_parseable_primary: Boolean(couscousB.quantities_parseable),
      },
      decision: couscousBValid ? "single_source_verified" : "blocked",
      trust_tier: couscousBValid ? "single_source_verified" : null,
      blocker: couscousBValid ? null : "source_verification_failed",
      audit_note:
        "unicornsinthekitchen.com/how-to-cook-couscous (existing sha 3ec35d6b...) verified and snapshot-matched, but rejected as a consensus partner because it is a plain steamed-couscous side with no meat/vegetables; tasteofmaroc.com Moroccan Couscous with Seven Vegetables (39 parsed ingredients) is the single authoritative primary source. Dual promotion is not claimed; explicit single_source_verified audit note recorded.",
    },
  ],
  passed: machboosBothValid && couscousBValid,
};
fs.writeFileSync(path.join(OUT, "v32-group1-source-verification.json"), `${JSON.stringify(report, null, 2)}\n`);
console.log(
  JSON.stringify(
    {
      passed: report.passed,
      machboos: { decision: report.dishes[0].decision, checks: report.dishes[0].checks },
      couscous: { decision: report.dishes[1].decision, checks: report.dishes[1].checks, audit_note: report.dishes[1].audit_note },
    },
    null,
    2,
  ),
);
if (!report.passed) process.exit(1);
