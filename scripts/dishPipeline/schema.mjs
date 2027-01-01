// Strict Zod schema and validator for the dish pipeline v2.2 output envelope.
import { z } from "zod";

export const SCHEMA_VERSION = "2.2";
export const REQUIRED_LOCALES = ["en", "ar"];
const SHARE_TOLERANCE = 0.05;

const nonEmpty = z.string().min(1);
const translationStatus = z.enum(["verified", "machine_draft", "needs_review"]);
const localeText = z.strictObject({
  canonical_name: nonEmpty,
  aliases: z.array(nonEmpty),
  cooking_notes: z.string(),
  translation_status: translationStatus,
});

const servingUnit = z.strictObject({
  unit_key: nonEmpty,
  grams: z.number().positive(),
  is_default: z.boolean(),
  translations: z.strictObject({
    en: z.strictObject({ label: nonEmpty }),
    ar: z.strictObject({ label: nonEmpty }),
  }),
});

const gapFlag = z
  .strictObject({
    reason: nonEmpty,
    affected_nutrients: z.array(nonEmpty),
  })
  .nullable();

const component = z.strictObject({
  component_id: nonEmpty,
  canonical_key: nonEmpty,
  translations: z.strictObject({
    en: z.strictObject({ name: nonEmpty, translation_status: translationStatus }),
    ar: z.strictObject({ name: nonEmpty, translation_status: translationStatus }),
  }),
  role: z.enum(["main", "seasoning_or_fat"]),
  lock_by_default: z.boolean(),
  share_pct: z.number().min(0).max(100),
  batch_grams: z.number().min(0),
  ui_bounds: z.strictObject({
    min_share_pct: z.number().min(0).max(100),
    max_share_pct: z.number().min(0).max(100),
    step_grams: z.number().positive(),
  }),
  rebalance_policy: z.strictObject({
    rebalance_priority: z.number().int().min(1),
    allow_auto_unlock_fallback: z.boolean(),
  }),
  cooking_method_tag: z.enum([
    "raw_no_heat",
    "boiling",
    "simmering",
    "steaming",
    "frying",
    "deep_frying",
    "baking",
    "roasting",
    "grilling",
    "stewing",
  ]),
  rf_food_group: z.enum([
    "meat_poultry",
    "fish_seafood",
    "legumes",
    "cereals_grains",
    "vegetables",
    "fruits",
    "dairy_eggs",
    "oils_fats",
    "spices_herbs",
    "other",
  ]),
  refuse_pct_excluded: z.number().min(0).max(99),
  fat_drain_applied: z.boolean(),
  usda_mapping: z.strictObject({
    fdc_reference_hint: z.string(),
    candidate_fdc_ids: z.array(z.number().int().positive()),
    dataset_preference: z.enum(["Foundation", "SR Legacy", "FNDDS", "External Reference"]),
    usda_entry_state: z.enum(["raw_only", "cooked_only", "both"]),
    state: z.enum(["raw", "cooked"]),
    reference_grams_for_usda: z.number().min(0),
    is_frying_oil_absorbed: z.boolean(),
    lookup_source: z.enum(["local_usda_exact", "local_usda_alias", "web_fallback_rare", "external_reference"]),
    mapping_confidence: z.enum(["exact", "close_proxy", "loose_proxy"]),
    local_check_passed: z.boolean(),
    gap_flag: gapFlag,
  }),
});

const catalogEntry = z.strictObject({
  id: nonEmpty,
  canonical_key: nonEmpty,
  dish_family_key: nonEmpty,
  variant_of: nonEmpty.nullable(),
  dish_type: z.enum(["composite", "single"]),
  regions: z.array(nonEmpty).min(1),
  translations: z.strictObject({ en: localeText, ar: localeText }),
});

const dishPayload = {
  catalog_entries: z.array(catalogEntry),
  locale_priority: z.array(nonEmpty),
  required_locales: z.array(nonEmpty),
  optional_locales: z.array(nonEmpty),
  id: z.string(),
  canonical_key: z.string(),
  dish_family_key: z.string(),
  variant_of: z.string().nullable(),
  dish_type: z.enum(["composite", "single"]),
  regions: z.array(nonEmpty),
  translations: z.strictObject({ en: localeText, ar: localeText }),
  boiling_water_excluded: z.boolean(),
  batch: z.strictObject({
    raw_or_input_batch_grams: z.number().min(0),
    cooked_batch_grams: z.number().min(0),
    default_serving_grams: z.number().min(0),
    dominant_yield_type: z.enum([
      "water_loss",
      "water_gain",
      "fat_gain_oil",
      "fat_loss_drain",
      "mixed",
    ]),
    serving_units: z.array(servingUnit),
  }),
  components: z.array(component),
  decomposed_sub_recipes: z.array(z.record(z.string(), z.unknown())),
};

const source = z.strictObject({
  name: nonEmpty,
  url: nonEmpty,
  locale: nonEmpty,
  fetch_method: z.enum(["direct_search", "chromium_browser", "legacy_payload"]),
});

export const envelopeSchema = z.strictObject({
  schema_version: z.literal(SCHEMA_VERSION),
  mode: z.enum([
    "discover_catalog",
    "ingest_new",
    "migrate_existing",
    "migrate_database_compact",
  ]),
  usda_release_version: z.strictObject({
    foundation: nonEmpty,
    sr_legacy: nonEmpty,
    fndds: nonEmpty,
  }),
  missing_micronutrient_policy: z.literal("propagate_null_partial"),
  payload: z.strictObject(dishPayload),
  audit: z.strictObject({
    run_meta: z.strictObject({
      prompt_version: nonEmpty,
      model_id: nonEmpty,
      input_hash: nonEmpty,
      retry_count: z.number().int().min(0),
    }),
    storage_plan: z.strictObject({
      target_runtime_db: z.literal("sqlite_normalized"),
      distribution_format: z.literal("zstd_dict_bundle"),
      deduplicate_translations: z.boolean(),
      sparse_overrides_enabled: z.boolean(),
      bitmask_flags_enabled: z.boolean(),
      audit_table_isolated: z.boolean(),
      database_migration_scope: z.enum(["none", "single_record", "entire_database"]),
      tables_affected: z.array(
        z.enum([
          "usda_foods",
          "components",
          "translations",
          "dishes",
          "dish_components",
          "ingestion_audit",
          "review_queue",
        ]),
      ),
    }),
    sources: z.array(source),
    resource_usage: z.strictObject({
      direct_search_queries: z.number().int().min(0),
      chromium_install_invoked: z.boolean(),
      chromium_pages_loaded: z.number().int().min(0),
    }),
    recipe_variance: z.enum(["low", "medium", "high"]).nullable(),
    migration_meta: z.record(z.string(), z.unknown()).nullable(),
    dedup_decisions: z.array(z.record(z.string(), z.unknown())),
    blocking_question: z.string().min(1).nullable(),
    validation_checks: z.strictObject({
      sum_share_pct: z.number(),
      missing_required_locales: z.array(nonEmpty),
      needs_human_review: z.boolean(),
      review_reasons: z.array(nonEmpty),
      computed_status: z.enum(["ready_for_ingest", "quarantine_review", "awaiting_user_input"]),
      notes: z.array(z.string()),
    }),
  }),
});

export const roundPct = (value) => Math.round(value * 100) / 100;

export function sumSharePct(payload) {
  const components = payload?.components ?? [];
  return roundPct(components.reduce((sum, item) => sum + Number(item.share_pct || 0), 0));
}

const hasLocaleText = (text) =>
  Boolean(text && String(text.canonical_name ?? "").trim().length > 0);

const collectEntryMissingLocales = (translations, required, missing) => {
  for (const locale of required) {
    if (hasLocaleText(translations?.[locale])) continue;
    if (missing.includes(locale)) continue;
    missing.push(locale);
  }
};

const getRequiredLocales = (payload) => {
  if (payload?.required_locales?.length) return payload.required_locales;
  return REQUIRED_LOCALES;
};

export function missingRequiredLocales(payload) {
  const required = getRequiredLocales(payload);
  const translations = payload?.translations ?? {};
  const missing = required.filter((locale) => !hasLocaleText(translations[locale]));
  if (payload?.mode !== "discover_catalog") return missing;
  if (!Array.isArray(payload?.catalog_entries)) return missing;
  for (const entry of payload.catalog_entries) {
    collectEntryMissingLocales(entry.translations, required, missing);
  }
  return missing;
}

const isMissingDiscoverTarget = (payload) => {
  if (payload.catalog_entries.length > 0) return false;
  return !payload.canonical_key;
};

const validateDiscoverPayload = (payload, issues, warnings) => {
  if (isMissingDiscoverTarget(payload)) {
    issues.push({ path: "payload.catalog_entries", message: "discover_catalog needs entries" });
  }
  if (payload.components.length > 0) {
    warnings.push("discover_catalog must not decompose USDA components; ignored");
  }
};

const validateComponentBounds = (item, issues) => {
  const bounds = item.ui_bounds;
  const base = `payload.components.${item.component_id}`;
  if (bounds.min_share_pct > bounds.max_share_pct) {
    issues.push({
      path: `${base}.ui_bounds`,
      message: "min_share_pct exceeds max_share_pct",
    });
  }
  const outsideBounds =
    item.share_pct < bounds.min_share_pct ||
    item.share_pct > bounds.max_share_pct;
  if (outsideBounds) {
    issues.push({
      path: `${base}.share_pct`,
      message: "share_pct is outside ui_bounds",
    });
  }
};

const validateComponentShares = (payload, issues) => {
  const shareSum = sumSharePct(payload);
  if (Math.abs(shareSum - 100) > SHARE_TOLERANCE) {
    issues.push({
      path: "payload.components",
      message: `share_pct sum is ${shareSum}, expected 100.0`,
    });
  }
  for (const item of payload.components) {
    validateComponentBounds(item, issues);
  }
};

const validatePayloadComponents = (mode, payload, issues) => {
  if (payload.components.length > 0) {
    validateComponentShares(payload, issues);
    return;
  }
  if (mode === "ingest_new" || mode === "migrate_existing") {
    issues.push({ path: "payload.components", message: "components are required for this mode" });
  }
};

const validateDefaultServingGrams = (payload, defaultUnit, issues) => {
  const defaultGrams = payload.batch.default_serving_grams;
  if (defaultGrams <= 0) return;
  if (Math.abs(defaultUnit.grams - defaultGrams) <= 0.01) return;
  issues.push({
    path: "payload.batch.default_serving_grams",
    message: "default_serving_grams must match the default serving unit grams",
  });
};

const validateServingUnits = (payload, issues) => {
  const units = payload.batch.serving_units;
  if (units.length === 0) return;
  const defaults = units.filter((unit) => unit.is_default);
  if (defaults.length !== 1) {
    issues.push({
      path: "payload.batch.serving_units",
      message: "exactly one serving unit must be is_default",
    });
    return;
  }
  validateDefaultServingGrams(payload, defaults[0], issues);
};

function validateModeSpecific(envelope, issues, warnings) {
  const { mode, payload } = envelope;
  if (mode === "discover_catalog") {
    validateDiscoverPayload(payload, issues, warnings);
    return;
  }
  validatePayloadComponents(mode, payload, issues);
  validateServingUnits(payload, issues);
  if (payload.boiling_water_excluded !== true) {
    issues.push({
      path: "payload.boiling_water_excluded",
      message: "drained boiling water must be excluded",
    });
  }
}

/**
 * Validate an envelope against the strict schema plus semantic rules.
 * Returns { ok, issues, warnings, computed }.
 */
export function validateEnvelope(input) {
  const issues = [];
  const warnings = [];
  const parsed = envelopeSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      issues.push({ path: issue.path.join("."), message: issue.message });
    }
    return { ok: false, issues, warnings, computed: null };
  }
  const envelope = parsed.data;
  validateModeSpecific(envelope, issues, warnings);
  const sumSharePctValue = sumSharePct(envelope.payload);
  const missing = missingRequiredLocales(
    envelope.mode === "discover_catalog" && envelope.payload.catalog_entries.length
      ? { ...envelope.payload, mode: "discover_catalog" }
      : envelope.payload,
  );
  const computed = {
    sum_share_pct: sumSharePctValue,
    missing_required_locales: missing,
  };
  return { ok: issues.length === 0, issues, warnings, computed, envelope };
}
