import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";

const databasePath = "dish-pipeline-data/nufi-v2.2.sqlite";
const outputPath = "src/utils/dishCatalog/recipeData.json";
const db = new DatabaseSync(databasePath, { readOnly: true });

const verifiedNames = new Map();
for (const row of db.prepare(`
  SELECT entity_key, locale_code, value
  FROM translations
  JOIN locales USING (locale_id)
  WHERE entity_type = 'component'
    AND field = 'name'
    AND translation_status = 'verified'
  ORDER BY is_primary DESC, translation_id
`).all()) {
  const names = verifiedNames.get(row.entity_key) ?? {};
  names[row.locale_code] ??= row.value;
  verifiedNames.set(row.entity_key, names);
}

const usdaById = new Map(
  db.prepare("SELECT fdc_id, dataset FROM usda_foods").all()
    .map(({ fdc_id, dataset }) => [fdc_id, dataset]),
);
const dishRows = db.prepare(`
  SELECT dish_id, canonical_key, trust_tier, raw_or_input_batch_grams,
    cooked_batch_grams, default_serving_grams
  FROM dishes
  WHERE record_kind = 'full'
  ORDER BY dish_id
`).all();
const componentsByDish = db.prepare(`
  SELECT dc.dish_id, dc.canonical_key, dc.position, dc.role, dc.lock_by_default,
    dc.share_pct, dc.batch_grams, dc.overrides_json
  FROM dish_components dc
  JOIN dishes d USING (dish_id)
  WHERE d.record_kind = 'full'
  ORDER BY dc.dish_id, dc.position
`).all().reduce((grouped, row) => {
  const components = grouped.get(row.dish_id) ?? [];
  components.push(row);
  grouped.set(row.dish_id, components);
  return grouped;
}, new Map());

const readSourceUrls = (canonicalKey) => {
  const rows = db.prepare(`
    SELECT sources_json
    FROM ingestion_audit
    WHERE canonical_key = ? AND sources_json != '[]'
    ORDER BY audit_id DESC
  `).all(canonicalKey);
  for (const row of rows) {
    const sources = JSON.parse(row.sources_json);
    const urls = sources
      .filter((source) => typeof source.url === "string")
      .map(({ name, url }) => ({ name: name ?? "", url }));
    if (urls.length > 0) return urls;
  }
  return [];
};

const recipes = dishRows.map((dish) => {
  const components = (componentsByDish.get(dish.dish_id) ?? []).map((row) => {
    const metadata = JSON.parse(row.overrides_json);
    const mapping = metadata.usda_mapping ?? {};
    const refusePctExcluded = metadata.refuse_pct_excluded;
    const sourceEntryState = mapping.usda_entry_state ?? null;
    const fdcIds = mapping.candidate_fdc_ids;
    const candidateFdcId =
      Array.isArray(fdcIds) && fdcIds.length === 1 ? fdcIds[0] : null;
    const candidateDataset =
      candidateFdcId === null ? null : usdaById.get(candidateFdcId) ?? null;
    if (candidateDataset === "Branded") {
      throw new Error(`Branded USDA mapping is not permitted: ${row.canonical_key}`);
    }
    const isLocallyVerified =
      mapping.local_check_passed === true && candidateDataset !== null;
    const fdcId = isLocallyVerified ? candidateFdcId : null;
    const names = verifiedNames.get(row.canonical_key) ?? {};
    if (!names.en || !names.ar) {
      throw new Error(`Missing verified component names: ${row.canonical_key}`);
    }
    return {
      canonicalKey: row.canonical_key,
      nameEn: names.en,
      nameAr: names.ar,
      role: row.role,
      lockByDefault: Boolean(row.lock_by_default),
      sharePct: row.share_pct,
      batchGrams: row.batch_grams,
      uiBounds: metadata.ui_bounds,
      rebalancePolicy: metadata.rebalance_policy,
      fdcId,
      dataset: fdcId === null ? null : candidateDataset,
      mappingConfidence: mapping.mapping_confidence ?? null,
      referenceHint: mapping.fdc_reference_hint ?? null,
      cookingState: mapping.state ?? null,
      sourceEntryState,
      baselinePreparationState:
        sourceEntryState === "raw_only"
          ? "raw"
          : sourceEntryState === "cooked_only"
            ? "other"
            : null,
      ediblePortionFraction:
        Number.isFinite(refusePctExcluded) &&
        refusePctExcluded >= 0 &&
        refusePctExcluded <= 100
          ? (100 - refusePctExcluded) / 100
          : null,
      ediblePortionApplied: true,
      preparationState:
        sourceEntryState === "raw_only"
          ? "raw"
          : sourceEntryState === "cooked_only"
            ? "other"
            : "other",
      referenceGrams: mapping.reference_grams_for_usda ?? null,
      localCheckPassed: mapping.local_check_passed === true,
      isFryingOilAbsorbed: mapping.is_frying_oil_absorbed === true,
      lookupSource: mapping.lookup_source ?? null,
      retentionFactors: metadata.retention_factors ?? null,
    };
  });
  if (
    new Set(components.map((component) => component.canonicalKey)).size !==
    components.length
  ) {
    throw new Error(`${dish.canonical_key} contains duplicate component keys`);
  }
  const shareTotal = components.reduce((sum, component) => sum + component.sharePct, 0);
  if (Math.abs(shareTotal - 100) > 0.05) {
    throw new Error(`${dish.canonical_key} component shares total ${shareTotal}`);
  }
  const componentBatchGrams = components.reduce(
    (sum, component) => sum + component.batchGrams,
    0,
  );
  if (!Number.isFinite(componentBatchGrams) || componentBatchGrams <= 0) {
    throw new Error(`${dish.canonical_key} has invalid component batch weights`);
  }
  return {
    dishId: dish.dish_id,
    canonicalKey: dish.canonical_key,
    trustTier: dish.trust_tier,
    inputBatchGrams: Number(componentBatchGrams.toPrecision(12)),
    recordedInputBatchGrams: dish.raw_or_input_batch_grams,
    recordedBatchGrams: dish.cooked_batch_grams,
    defaultServingGrams: dish.default_serving_grams,
    yieldFactorEdible: null,
    yieldFactorWithWaste: null,
    sourceUrls: readSourceUrls(dish.canonical_key),
    components,
  };
});

db.close();
fs.writeFileSync(
  outputPath,
  `${JSON.stringify({
    schemaVersion: 1,
    sourceDatabase: databasePath,
    openedReadOnly: true,
    recipeCount: recipes.length,
    recipes,
  })}\n`,
);
console.log(`Exported ${recipes.length} full dish recipes to ${outputPath}`);
