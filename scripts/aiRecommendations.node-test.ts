import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import ar from "../src/i18n/locales/ar";
import en from "../src/i18n/locales/en";

type NestedObj = Record<string, unknown>;

const flattenLeaves = (
  node: unknown,
  prefix = "",
): Record<string, string> => {
  const out: Record<string, string> = {};
  if (typeof node === "string") {
    out[prefix] = node;
    return out;
  }
  if (!node) return out;
  if (typeof node !== "object") return out;
  if (Array.isArray(node)) return out;
  for (const [k, v] of Object.entries(node as NestedObj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    Object.assign(out, flattenLeaves(v, next));
  }
  return out;
};

const extractPlaceholders = (text: string): string[] => {
  const matches = [...text.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)];
  return [...new Set(matches.map((m) => m[1]))].sort((left, right) => left.localeCompare(right));
};

void test("en and ar aiRecommendation translations have 100% key and placeholder parity", () => {
  const enLeaves = flattenLeaves(en.aiRecommendation, "aiRecommendation");
  const arLeaves = flattenLeaves(ar.aiRecommendation, "aiRecommendation");

  const enKeys = Object.keys(enLeaves).sort((left, right) => left.localeCompare(right));
  const arKeys = Object.keys(arLeaves).sort((left, right) => left.localeCompare(right));

  const missingInAr = enKeys.filter((k) => !(k in arLeaves));
  const missingInEn = arKeys.filter((k) => !(k in enLeaves));

  assert.deepEqual(
    missingInAr,
    [],
    `Keys missing in ar.ts: ${missingInAr.join(", ")}`,
  );
  assert.deepEqual(
    missingInEn,
    [],
    `Keys missing in en.ts: ${missingInEn.join(", ")}`,
  );
  assert.ok(enKeys.length >= 120, "Expected rich aiRecommendation dictionary");

  for (const key of enKeys) {
    assert.ok(enLeaves[key].trim().length > 0, `Empty en string for ${key}`);
    assert.ok(arLeaves[key].trim().length > 0, `Empty ar string for ${key}`);
    assert.deepEqual(
      extractPlaceholders(arLeaves[key]),
      extractPlaceholders(enLeaves[key]),
      `Interpolation placeholder mismatch for ${key}`,
    );
  }
});

const AI_RECOMMENDATION_SCAN_FILES = [
  "src/utils/aiRecommendations/foodQualityAnalyzer.ts",
  "src/utils/aiRecommendations/foodQuality/classification.ts",
  "src/utils/aiRecommendations/foodQuality/historyAnalysis.ts",
  "src/utils/aiRecommendations/foodQuality/impactEvaluator.ts",
  "src/utils/aiRecommendations/recommendationEngine.ts",
  "src/utils/aiRecommendations/stages/mealAnalysisStage.ts",
  "src/utils/aiRecommendations/stages/timingAndNonMealStage.ts",
  "src/utils/aiRecommendations/stages/sportAndQualityStage.ts",
  "src/utils/aiRecommendations/stages/hydrationAndRecoveryStage.ts",
  "src/utils/aiRecommendations/stages/clinicalAndLifeStage.ts",
  "src/utils/aiRecommendations/stages/insightsAndSummaryStage.ts",
  "src/components/AIRecommendation/index.tsx",
  "src/screens/aiRecommendation/index.tsx",
  "src/screens/home/components/HomeNutritionInsightsCard.tsx",
];

const collectReferencedRecommendationKeys = (): Set<string> => {
  const referencedKeys = new Set<string>();
  for (const rel of AI_RECOMMENDATION_SCAN_FILES) {
    const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
    const matches = content.matchAll(
      /["'`](aiRecommendation\.[a-zA-Z0-9_.]+)["'`]/g,
    );
    for (const m of matches) referencedKeys.add(m[1]);
  }
  return referencedKeys;
};

const assertReferencedRecommendationKeys = (
  referencedKeys: Set<string>,
  enLeaves: Record<string, string>,
  arLeaves: Record<string, string>,
) => {
  for (const key of referencedKeys) {
    if (key.endsWith(".")) continue;
    assert.ok(key in enLeaves, `Missing key in en.ts: ${key}`);
    assert.ok(key in arLeaves, `Missing key in ar.ts: ${key}`);
  }
};

void test("every static aiRecommendation.* key used in engine and UI exists in en and ar", () => {
  const enLeaves = flattenLeaves(en, "");
  const arLeaves = flattenLeaves(ar, "");
  assertReferencedRecommendationKeys(
    collectReferencedRecommendationKeys(),
    enLeaves,
    arLeaves,
  );
});

void test("aiRecommendation locales contain no stale not-evaluated-yet copy", () => {
  const enLeaves = flattenLeaves(en.aiRecommendation, "aiRecommendation");
  const arLeaves = flattenLeaves(ar.aiRecommendation, "aiRecommendation");
  const forbiddenEn = /not[_\s]?(evaluated|rated)[_\s]?yet/i;
  const forbiddenAr = /لم\s*يُ?قي[َّ]?م\s*بعد/;

  for (const [key, value] of Object.entries(enLeaves)) {
    assert.equal(
      forbiddenEn.test(value),
      false,
      `Forbidden stale EN copy in ${key}: "${value}"`,
    );
  }
  for (const [key, value] of Object.entries(arLeaves)) {
    assert.equal(
      forbiddenAr.test(value),
      false,
      `Forbidden stale AR copy in ${key}: "${value}"`,
    );
  }
});
