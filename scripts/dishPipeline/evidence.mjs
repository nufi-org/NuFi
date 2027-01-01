// Shared v3.1.1 external ingredient evidence loader, schema gate and FDC proof helpers.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { readUsdaFood } from "./db.mjs";
import { getNutrientAmount } from "./nutrients.mjs";

export const EVIDENCE_FILE = "external-ingredient-evidence.json";
export const MACRO_FIELDS = ["kcal", "protein_g", "fat_g", "carbs_g"];
export const MICRO_FIELDS = [
  "fiber_g",
  "iron_mg",
  "sodium_mg",
  "calcium_mg",
  "potassium_mg",
  "vitamin_c_mg",
  "vitamin_a_iu",
  "cholesterol_mg",
];
export const NUTRIENT_FIELDS = [...MACRO_FIELDS, ...MICRO_FIELDS];
export const REQUIRED_ENTRY_FIELDS = [
  "ingredient_key",
  "canonical_key",
  "source_id",
  "release_date",
  "proxy_type",
  "cooking_state",
  "gap_resolution_note",
];
export const APPROVED_TIERS = { "SR Legacy": "2018-04" };
export const SLOT_BY_FIELD = {
  kcal: 1008,
  protein_g: 1003,
  fat_g: 1004,
  carbs_g: 1005,
  fiber_g: 1079,
  iron_mg: 1089,
  sodium_mg: 1093,
  calcium_mg: 1087,
  potassium_mg: 1092,
  vitamin_c_mg: 1162,
  vitamin_a_iu: 1106,
  cholesterol_mg: 1253,
};

const APPROVED_DATASETS = ["Foundation", "SR Legacy", "FNDDS"];
const REQUIRED_NULL_FIELDS = [
  ["sumac", ["kcal", "fat_g"]],
  ["pomegranate_molasses", ["fiber_g"]],
  ["rose_orange_blossom_water", MICRO_FIELDS],
];

export function evidencePath(outDir) {
  return path.join(outDir, EVIDENCE_FILE);
}

export function loadEvidence(outDir) {
  const p = evidencePath(outDir);
  if (!fs.existsSync(p)) return null;
  return JSON.parse(fs.readFileSync(p, "utf8"));
}

export function sha256File(p) {
  return createHash("sha256").update(fs.readFileSync(p)).digest("hex");
}

function isUnjustifiedZero(entry, field, value) {
  if (value !== 0) return false;
  if (entry.proxy_type === "water_distillate" && MACRO_FIELDS.includes(field)) return false;
  return true;
}

const isBlankFieldValue = (value) => {
  if (value === undefined) return true;
  if (value === null) return true;
  return value === "";
};

const validateEntryShape = (entry, issues) => {
  for (const field of REQUIRED_ENTRY_FIELDS) {
    if (isBlankFieldValue(entry[field])) {
      issues.push(`${entry.ingredient_key ?? "unknown"}: missing ${field}`);
    }
  }
  if (entry.release_date !== "2027-01-01") {
    issues.push(`${entry.ingredient_key}: release_date must be 2027-01-01`);
  }
};

const validateEntryKeys = ({ entry, ingredientKeys, canonicalKeys, issues }) => {
  if (ingredientKeys.has(entry.ingredient_key)) {
    issues.push(`duplicate ingredient_key ${entry.ingredient_key}`);
  }
  if (canonicalKeys.has(entry.canonical_key)) {
    issues.push(`duplicate canonical_key ${entry.canonical_key}`);
  }
  ingredientKeys.add(entry.ingredient_key);
  canonicalKeys.add(entry.canonical_key);
};

const validateNutrientField = ({ entry, nutrients, field, issues }) => {
  if (!(field in nutrients)) {
    issues.push(`${entry.ingredient_key}: nutrient field ${field} must be explicit (NULL when unmeasured)`);
    return;
  }
  const value = nutrients[field];
  if (value === null) return;
  if (typeof value !== "number") {
    issues.push(`${entry.ingredient_key}: invalid nutrient value for ${field}: ${value}`);
    return;
  }
  if (!Number.isFinite(value)) {
    issues.push(`${entry.ingredient_key}: invalid nutrient value for ${field}: ${value}`);
    return;
  }
  if (value < 0) {
    issues.push(`${entry.ingredient_key}: invalid nutrient value for ${field}: ${value}`);
    return;
  }
  if (isUnjustifiedZero(entry, field, value)) {
    issues.push(`${entry.ingredient_key}: unjustified 0 in unmeasured field ${field}`);
  }
};

const validateEntryNutrients = (entry, issues) => {
  const nutrients = entry.nutrients_per_100g ?? {};
  for (const field of NUTRIENT_FIELDS) {
    validateNutrientField({ entry, nutrients, field, issues });
  }
};

const validateEntry = (entry, { ingredientKeys, canonicalKeys, issues }) => {
  validateEntryShape(entry, issues);
  validateEntryKeys({ entry, ingredientKeys, canonicalKeys, issues });
  validateEntryNutrients(entry, issues);
};

const validateNullFieldEntry = ({ entry, key, nullFields, issues }) => {
  if (!entry) {
    issues.push(`missing required entry ${key}`);
    return;
  }
  for (const field of nullFields) {
    if (entry.nutrients_per_100g?.[field] !== null) {
      issues.push(`${key}: ${field} must remain strictly NULL`);
    }
  }
};

const validateRequiredNullFields = (evidence, issues) => {
  for (const [key, nullFields] of REQUIRED_NULL_FIELDS) {
    const entry = evidence.entries.find((e) => e.ingredient_key === key);
    validateNullFieldEntry({ entry, key, nullFields, issues });
  }
};

const findIngredient = (evidence, key) =>
  evidence.entries.find((e) => e.ingredient_key === key);

const validateMahlab = (evidence, issues) => {
  const mahlab = findIngredient(evidence, "mahlab");
  if (!mahlab) return;
  if (mahlab.review_flag?.threshold_pct !== 1) {
    issues.push("mahlab: missing review threshold 1%");
  }
};

const validateFreekeh = (evidence, issues) => {
  const freekeh = findIngredient(evidence, "freekeh");
  if (!freekeh) return;
  if (!(freekeh.cooking_state_by_component ?? []).length) {
    issues.push("freekeh: cooking_state per component missing");
  }
};

const validateAleppo = (evidence, issues) => {
  const aleppo = findIngredient(evidence, "aleppo_pepper");
  if (!aleppo) return;
  if (!(aleppo.local_fdc_ids ?? []).includes(170932)) {
    issues.push("aleppo_pepper: must map to local FDC 170932");
  }
};

export function validateEvidenceSchema(evidence) {
  const issues = [];
  if (!evidence || !Array.isArray(evidence.entries)) {
    return { passed: false, issues: ["evidence file missing entries array"] };
  }
  if (evidence.entries.length !== 6) {
    issues.push(`expected 6 entries, got ${evidence.entries.length}`);
  }
  const ingredientKeys = new Set();
  const canonicalKeys = new Set();
  for (const entry of evidence.entries) {
    validateEntry(entry, { ingredientKeys, canonicalKeys, issues });
  }
  validateRequiredNullFields(evidence, issues);
  validateMahlab(evidence, issues);
  validateFreekeh(evidence, issues);
  validateAleppo(evidence, issues);
  return { passed: issues.length === 0, issues };
}

export function evidenceMeta(evidence) {
  const entries = evidence?.entries ?? [];
  const byKey = new Map(entries.map((e) => [e.canonical_key, e]));
  const byIngredient = new Map(entries.map((e) => [e.ingredient_key, e]));
  const externalKeys = new Set(
    entries
      .filter((e) => e.proxy_type === "external_reference" || e.proxy_type === "water_distillate")
      .map((e) => e.canonical_key),
  );
  const localProxyKeys = new Set(
    entries
      .filter((e) => e.proxy_type === "close_proxy" && (e.local_fdc_ids ?? []).length > 0)
      .map((e) => e.canonical_key),
  );
  return { entries, byKey, byIngredient, externalKeys, localProxyKeys };
}

const addEntryReferences = (entry, referenced) => {
  for (const id of entry.local_fdc_ids ?? []) referenced.add(id);
  for (const item of entry.cooking_state_by_component ?? []) {
    if (item.fdc_id) referenced.add(item.fdc_id);
  }
};

const collectReferencedFdcIds = (entries) => {
  const referenced = new Set();
  for (const entry of entries) addEntryReferences(entry, referenced);
  return referenced;
};

const hasFdcReference = (entry, fdcId) => {
  if ((entry.local_fdc_ids ?? []).includes(fdcId)) return true;
  return (entry.cooking_state_by_component ?? []).some((c) => c.fdc_id === fdcId);
};

const findEntryForFdc = (entries, fdcId) =>
  entries.find((entry) => hasFdcReference(entry, fdcId));

const isApprovedRow = (row) => {
  if (!row) return false;
  return APPROVED_DATASETS.includes(row.dataset);
};

const isBrandedRow = (row) => {
  if (!row) return false;
  return !isApprovedRow(row);
};

const hasNutrientPayload = (row) => {
  if (!row) return false;
  const bitmask = Buffer.from(row.nutrient_present_bitmask ?? []);
  if (bitmask.length === 0) return false;
  return Buffer.from(row.nutrients_sparse ?? []).length > 0;
};

const buildLocalValues = (food) =>
  Object.fromEntries(
    NUTRIENT_FIELDS.map((field) => [
      field,
      food ? getNutrientAmount(food.nutrients, SLOT_BY_FIELD[field]) : null,
    ]),
  );

const getApprovedTierRelease = (row) => {
  if (!row) return null;
  if (row.dataset === "SR Legacy") return "2018-04";
  return row.dataset ?? null;
};

const buildProofForFdc = ({ db, entries, fdcId }) => {
  const row = db
    .prepare(
      "SELECT fdc_id, dataset, description_en, nutrient_present_bitmask, nutrients_sparse FROM usda_foods WHERE fdc_id=?",
    )
    .get(fdcId);
  const entry = findEntryForFdc(entries, fdcId);
  const exists = Boolean(row);
  const food = exists ? readUsdaFood(db, fdcId) : null;
  const localValues = buildLocalValues(food);
  const referenceKcal = entry?.nutrients_per_100g?.kcal ?? null;
  return {
    fdc_id: fdcId,
    ingredient_key: entry?.ingredient_key ?? null,
    exists,
    dataset: row?.dataset ?? null,
    description_en: row?.description_en ?? null,
    approved_tier: isApprovedRow(row),
    approved_tier_release: getApprovedTierRelease(row),
    is_branded: isBrandedRow(row),
    unit_match: hasNutrientPayload(row),
    nutrient_basis: "per_100g",
    local_fdc_missing: !exists,
    local_values: localValues,
    reference_kcal: referenceKcal,
    kcal_matches_reference: referenceKcal === null ? null : localValues.kcal === referenceKcal,
  };
};

const isExternalOnlyEntry = (entry) => (entry.local_fdc_ids ?? []).length === 0;

const buildExternalReference = (entry) => ({
  ingredient_key: entry.ingredient_key,
  canonical_key: entry.canonical_key,
  source_id: entry.source_id,
  proxy_type: entry.proxy_type,
  local_fdc_ids: [],
  local_fdc_missing: true,
  auto_dual_source_promotion_prohibited: true,
  reason: "no local usda_foods FDC ID; external reference only",
});

const isValidProof = (proof) => {
  if (!proof.exists) return false;
  if (!proof.approved_tier) return false;
  if (proof.is_branded) return false;
  if (!proof.unit_match) return false;
  return !proof.local_fdc_missing;
};

const collectLocalMissingEntries = (proofs, externalReferences) => [
  ...proofs.filter((p) => p.local_fdc_missing).map((p) => p.ingredient_key),
  ...externalReferences.map((r) => r.ingredient_key),
].filter(Boolean);

export function buildFdcResolution(db, evidence) {
  const meta = evidenceMeta(evidence);
  const referenced = collectReferencedFdcIds(meta.entries);
  const sortedIds = [...referenced].sort((a, b) => a - b);
  const proofs = sortedIds.map((fdcId) =>
    buildProofForFdc({ db, entries: meta.entries, fdcId }),
  );
  const externalReferences = meta.entries.filter(isExternalOnlyEntry).map(buildExternalReference);
  const allProofsValid = proofs.every(isValidProof);
  const schemaGate = validateEvidenceSchema(evidence);
  return {
    generated_at: new Date().toISOString(),
    evidence_file: EVIDENCE_FILE,
    evidence_sha256: sha256File(evidencePath(path.resolve("dish-pipeline-data"))),
    approved_tiers: ["Foundation", "SR Legacy [2018-04]", "FNDDS"],
    branded_rows_allowed: 0,
    referenced_fdc_ids: sortedIds,
    fdc_proofs: proofs,
    external_references: externalReferences,
    external_reference_entries_count: externalReferences.length,
    local_fdc_missing_entries: collectLocalMissingEntries(proofs, externalReferences),
    all_local_fdc_proofs_valid: allProofsValid,
    schema_gate: schemaGate,
    passed: allProofsValid && schemaGate.passed,
  };
}
