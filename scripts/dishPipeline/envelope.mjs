// Envelope builders and normalizers for the dish pipeline v2.2.
import { createHash } from "node:crypto";
import { SCHEMA_VERSION, sumSharePct } from "./schema.mjs";

export const STORAGE_PLAN = {
  target_runtime_db: "sqlite_normalized",
  distribution_format: "zstd_dict_bundle",
  deduplicate_translations: true,
  sparse_overrides_enabled: true,
  bitmask_flags_enabled: true,
  audit_table_isolated: true,
  database_migration_scope: "none",
  tables_affected: [
    "usda_foods",
    "components",
    "translations",
    "dishes",
    "dish_components",
    "ingestion_audit",
    "review_queue",
  ],
};

export const USDA_RELEASE = {
  foundation: "local_snapshot_hash",
  sr_legacy: "2018-04",
  fndds: "local_snapshot_hash",
};

export function defaultTranslations(canonicalName, status = "needs_review") {
  return {
    canonical_name: canonicalName,
    aliases: [],
    cooking_notes: "",
    translation_status: status,
  };
}

export function emptyValidation() {
  return {
    sum_share_pct: 0,
    missing_required_locales: [],
    needs_human_review: false,
    review_reasons: [],
    computed_status: "ready_for_ingest",
    notes: [],
  };
}

/**
 * Build a schema-valid envelope used for review-queue stubs: awaiting_user_input
 * items, schema-invalid records, and failed fetch items.
 */
export function buildReviewEnvelope({
  mode = "ingest_new",
  canonicalKey = "dish.unknown.pending",
  question = null,
  reasons = [],
  status = "quarantine_review",
  sources = [],
  resourceUsage = {},
  migrationMeta = null,
  notes = [],
  modelId = "pipeline-runner",
} = {}) {
  const notesText = Array.isArray(notes) ? notes : [];
  const reasonList = reasons.length ? reasons : status === "awaiting_user_input" ? ["awaiting_user_input"] : ["quarantine_review"];
  return {
    schema_version: SCHEMA_VERSION,
    mode,
    usda_release_version: { ...USDA_RELEASE },
    missing_micronutrient_policy: "propagate_null_partial",
    payload: {
      catalog_entries: [],
      locale_priority: ["en", "ar"],
      required_locales: ["en", "ar"],
      optional_locales: [],
      id: canonicalKey.replace(/[^a-z0-9]+/gi, "_").toLowerCase(),
      canonical_key: canonicalKey,
      dish_family_key: "family.pending",
      variant_of: null,
      dish_type: "composite",
      regions: [],
      translations: {
        en: defaultTranslations(canonicalKey),
        ar: defaultTranslations(canonicalKey),
      },
      boiling_water_excluded: true,
      batch: {
        raw_or_input_batch_grams: 0,
        cooked_batch_grams: 0,
        default_serving_grams: 0,
        dominant_yield_type: "mixed",
        serving_units: [],
      },
      components: [],
      decomposed_sub_recipes: [],
    },
    audit: {
      run_meta: {
        prompt_version: SCHEMA_VERSION,
        model_id: modelId,
        input_hash: createHash("sha256").update(JSON.stringify({ canonicalKey, question, reasons })).digest("hex"),
        retry_count: 0,
      },
      storage_plan: { ...STORAGE_PLAN, tables_affected: [...STORAGE_PLAN.tables_affected] },
      sources,
      resource_usage: {
        direct_search_queries: resourceUsage.direct_search_queries ?? 0,
        chromium_install_invoked: Boolean(resourceUsage.chromium_install_invoked),
        chromium_pages_loaded: resourceUsage.chromium_pages_loaded ?? 0,
      },
      recipe_variance: null,
      migration_meta: migrationMeta,
      dedup_decisions: [],
      blocking_question: question,
      validation_checks: {
        sum_share_pct: 0,
        missing_required_locales: [],
        needs_human_review: true,
        review_reasons: reasonList,
        computed_status: status,
        notes: notesText,
      },
    },
  };
}

const CLONE = (value) => JSON.parse(JSON.stringify(value));

const applyFirstCatalogEntry = (payload) => {
  const first = payload.catalog_entries[0];
  Object.assign(payload, {
    id: first.id,
    canonical_key: first.canonical_key,
    dish_family_key: first.dish_family_key,
    variant_of: first.variant_of,
    dish_type: first.dish_type,
    regions: first.regions,
    translations: CLONE(first.translations),
  });
};

const getPayloadRegions = (payload) => {
  if (payload.regions?.length) return payload.regions;
  return ["ME"];
};

const makeCatalogEntryFromPayload = (payload) => ({
  id: payload.id || payload.canonical_key.split(".").pop(),
  canonical_key: payload.canonical_key,
  dish_family_key: payload.dish_family_key || "family.unknown",
  variant_of: payload.variant_of ?? null,
  dish_type: payload.dish_type || "composite",
  regions: getPayloadRegions(payload),
  translations: CLONE(payload.translations),
});

const isDiscoverCatalogEnvelope = (input) => {
  if (!input) return false;
  if (input.mode !== "discover_catalog") return false;
  return Boolean(input.payload);
};

const shouldSynthesizeCatalogEntry = (payload) => {
  if (payload.catalog_entries.length > 0) return false;
  if (!payload.canonical_key) return false;
  return Boolean(payload.translations?.en?.canonical_name);
};

/**
 * discover_catalog envelopes may carry the dish only inside catalog_entries.
 * Normalize top-level payload fields and synthesize an entry when missing.
 */
export function normalizeDiscoverEnvelope(input) {
  if (!isDiscoverCatalogEnvelope(input)) return input;
  const envelope = CLONE(input);
  const payload = envelope.payload;
  payload.catalog_entries = payload.catalog_entries ?? [];
  if (payload.catalog_entries.length > 0) {
    if (!payload.canonical_key) applyFirstCatalogEntry(payload);
  } else if (shouldSynthesizeCatalogEntry(payload)) {
    payload.catalog_entries.push(makeCatalogEntryFromPayload(payload));
  }
  return envelope;
}

export function recomputeValidationChecks(envelope, extra = {}) {
  const checks = envelope.audit.validation_checks;
  const payload = envelope.payload;
  if (envelope.mode !== "discover_catalog" && payload.components.length) {
    checks.sum_share_pct = sumSharePct(payload);
  }
  const reasons = [...new Set([...(extra.reasons ?? []), ...(checks.review_reasons ?? [])])];
  if ((extra.missingLocales ?? checks.missing_required_locales ?? []).length) {
    for (const locale of extra.missingLocales ?? []) {
      const reason = `missing_required_locale:${locale}`;
      if (!reasons.includes(reason)) reasons.push(reason);
    }
  }
  const awaiting = Boolean(envelope.audit.blocking_question);
  const status = awaiting ? "awaiting_user_input" : reasons.length ? "quarantine_review" : "ready_for_ingest";
  checks.review_reasons = reasons;
  checks.needs_human_review = status !== "ready_for_ingest";
  checks.computed_status = status;
  checks.notes = extra.notes ?? checks.notes ?? [];
  return checks;
}
