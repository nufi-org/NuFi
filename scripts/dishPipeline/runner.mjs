// Batch runner for v2.2 modes discover_catalog and ingest_new.
// Never halts a batch: awaiting_user_input and quarantine items go to review_queue.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { openDatabase, insertEnvelope, validateCandidateIds, enqueueReview } from "./db.mjs";
import {
  buildReviewEnvelope,
  normalizeDiscoverEnvelope,
  recomputeValidationChecks,
} from "./envelope.mjs";
import { missingRequiredLocales, validateEnvelope } from "./schema.mjs";
import { createSourceFetcher, mergeResourceUsage } from "./sources.mjs";

export const SUPPORTED_RUNNER_MODES = ["discover_catalog", "ingest_new"];

function reviewResult(item, envelope, extra = {}) {
  return {
    item_id: item.item_id ?? null,
    canonical_key: envelope.payload?.canonical_key ?? null,
    status: envelope.audit.validation_checks.computed_status,
    review_reasons: envelope.audit.validation_checks.review_reasons,
    queued: true,
    ...extra,
  };
}

function persistReview(ctx, envelope, item, { queueKey, reasonCode } = {}) {
  insertEnvelope(ctx.db, envelope);
  if (!envelope.audit.validation_checks.review_reasons?.length) {
    enqueueReview(ctx.db, envelope, { queueKey, reasonCode });
  }
  return envelope;
}

function handleStub(ctx, item) {
  const question = item.question ?? item.blocking_question ?? "More input is required.";
  const envelope = buildReviewEnvelope({
    mode: ctx.mode,
    canonicalKey: item.canonical_key ?? item.item_id ?? "dish.unknown.pending",
    question,
    status: "awaiting_user_input",
    reasons: [item.reason_code ?? "awaiting_user_input"],
    notes: item.notes ?? [],
    modelId: ctx.modelId,
  });
  persistReview(ctx, envelope, item);
  return reviewResult(item, envelope);
}

function handleSchemaFailure(ctx, item, issues) {
  const raw = item.envelope ?? item;
  const key = raw?.payload?.canonical_key || item.canonical_key || item.item_id || "dish.unknown.invalid";
  const envelope = buildReviewEnvelope({
    mode: ctx.mode,
    canonicalKey: key,
    status: "quarantine_review",
    reasons: ["schema_invalid"],
    notes: issues.slice(0, 3).map((issue) => `${issue.path}: ${issue.message}`),
    migrationMeta: { rejected_input: raw },
    modelId: ctx.modelId,
  });
  persistReview(ctx, envelope, item, { queueKey: `schema_invalid:${key}`, reasonCode: "quarantine_review" });
  return reviewResult(item, envelope, { schema_issues: issues });
}

const fetchSources = async (ctx, item, sources, notes) => {
  const before = { ...ctx.fetcher.usage };
  for (const url of item.source_urls ?? []) {
    const result = await ctx.fetcher.fetch(url);
    if (result.ok) {
      sources.push({
        name: item.source_name ?? new URL(url).hostname,
        url,
        locale: item.source_locale ?? "en",
        fetch_method: result.method,
      });
    } else {
      notes.push(`source fetch failed: ${url}`);
    }
  }
  return {
    direct_search_queries: ctx.fetcher.usage.direct_search_queries - before.direct_search_queries,
    chromium_pages_loaded: ctx.fetcher.usage.chromium_pages_loaded - before.chromium_pages_loaded,
    chromium_install_invoked:
      ctx.fetcher.usage.chromium_install_invoked && !before.chromium_install_invoked,
  };
};

async function attachSources({ ctx, envelope, item, reasons, notes }) {
  const sourceUrls = item.source_urls ?? [];
  const sources = [...(envelope.audit.sources ?? [])];
  if (sourceUrls.length > 0) {
    const delta = await fetchSources(ctx, item, sources, notes);
    mergeResourceUsage(envelope.audit.resource_usage, delta);
    mergeResourceUsage(ctx.usage, delta);
    if (sources.length === 0) {
      envelope.audit.sources = [];
      envelope.audit.blocking_question =
        `No source could be fetched for "${envelope.payload.canonical_key}". Provide a verified source URL or evidence.`;
      reasons.push("sources_unreachable");
      return false;
    }
  }
  envelope.audit.sources = sources;
  if (sources.length === 0 && item.require_sources !== false) {
    reasons.push("missing_sources");
  }
  return true;
}

const rejectMissingCandidates = (mapping, component, reasons) => {
  mapping.local_check_passed = false;
  mapping.gap_flag = mapping.gap_flag ?? {
    reason: "no_verified_local_usda_match",
    affected_nutrients: [],
  };
  reasons.push(`component_without_local_usda_match:${component.canonical_key}`);
};

const handleUnavailableUsdaDb = (mapping, component, reasons, claimedLocal) => {
  mapping.local_check_passed = false;
  if (claimedLocal) reasons.push("usda_local_db_unavailable");
  else reasons.push(`component_without_local_usda_match:${component.canonical_key}`);
  mapping.candidate_fdc_ids = [];
};

const handleCandidateValidation = (ctx, mapping, component, reasons) => {
  const { accepted, rejected } = validateCandidateIds(ctx.db, mapping.candidate_fdc_ids);
  mapping.candidate_fdc_ids = accepted.map((entry) => entry.id);
  mapping.local_check_passed = accepted.length > 0 && rejected.length === 0;
  if (rejected.length > 0) {
    mapping.gap_flag = mapping.gap_flag ?? {
      reason: `rejected_fdc_ids:${rejected.map((entry) => `${entry.id}:${entry.reason}`).join(",")}`,
      affected_nutrients: [],
    };
    reasons.push(`usda_candidate_rejected:${component.canonical_key}`);
  }
  if (accepted.length === 0) {
    reasons.push(`component_without_local_usda_match:${component.canonical_key}`);
  }
};

const checkComponentMapping = (ctx, component, reasons, usdaCount) => {
  const mapping = component.usda_mapping;
  const claimedLocal =
    mapping.lookup_source === "local_usda_exact" ||
    mapping.lookup_source === "local_usda_alias";
  if (mapping.candidate_fdc_ids.length === 0) {
    rejectMissingCandidates(mapping, component, reasons);
    return;
  }
  if (!usdaCount) {
    handleUnavailableUsdaDb(mapping, component, reasons, claimedLocal);
    return;
  }
  handleCandidateValidation(ctx, mapping, component, reasons);
};

function applyLocalUsdaChecks(ctx, envelope, reasons) {
  const payload = envelope.payload;
  if (ctx.mode === "discover_catalog" && payload.components.length === 0) return;
  const usdaCount = ctx.db.prepare("SELECT COUNT(*) AS c FROM usda_foods").get().c;
  for (const component of payload.components) {
    checkComponentMapping(ctx, component, reasons, usdaCount);
  }
}

const prepareEnvelopeReasons = (envelope, item, ctx) => {
  const reasons = [];
  const notes = [...(envelope.audit.validation_checks.notes ?? [])];
  if (item.blocking_question) {
    envelope.audit.blocking_question = item.blocking_question;
    reasons.push("awaiting_user_input");
  }
  if (envelope.mode !== ctx.mode) {
    reasons.push(`mode_mismatch:${envelope.mode}`);
  }
  return { reasons, notes };
};

const missingLocalesForEnvelope = (envelope) => {
  if (envelope.mode === "discover_catalog") {
    return missingRequiredLocales({ ...envelope.payload, mode: "discover_catalog" });
  }
  return missingRequiredLocales(envelope.payload);
};

const applyMissingLocales = (envelope, missing, reasons) => {
  envelope.audit.validation_checks.missing_required_locales = missing;
  for (const locale of missing) reasons.push(`missing_required_locale:${locale}`);
};

const finishEnvelopeProcessing = (ctx, item, envelope, checks) => {
  if (checks.computed_status === "ready_for_ingest") {
    insertEnvelope(ctx.db, envelope, { recordKind: ctx.mode === "discover_catalog" ? "catalog" : "full" });
    return {
      item_id: item.item_id ?? null,
      canonical_key: envelope.payload.canonical_key,
      status: checks.computed_status,
      review_reasons: [],
      queued: false,
    };
  }
  persistReview(ctx, envelope, item);
  return reviewResult(item, envelope);
};

async function processEnvelopeItem(ctx, item) {
  const normalized = normalizeDiscoverEnvelope(item.envelope);
  if (!normalized) {
    return handleSchemaFailure(ctx, item, [{ path: "envelope", message: "not an object" }]);
  }
  if (typeof normalized !== "object") {
    return handleSchemaFailure(ctx, item, [{ path: "envelope", message: "not an object" }]);
  }
  // Drafts may omit computed validation fields; the runner owns audit status.
  const validation = validateEnvelope(normalized);
  if (!validation.ok) return handleSchemaFailure(ctx, item, validation.issues);

  const envelope = validation.envelope;
  const { reasons, notes } = prepareEnvelopeReasons(envelope, item, ctx);
  const missing = missingLocalesForEnvelope(envelope);
  applyMissingLocales(envelope, missing, reasons);

  if (!envelope.audit.blocking_question) {
    const sourcesOk = await attachSources({ ctx, envelope, item, reasons, notes });
    if (sourcesOk) applyLocalUsdaChecks(ctx, envelope, reasons);
  }

  const checks = recomputeValidationChecks(envelope, { reasons, missingLocales: missing, notes });
  return finishEnvelopeProcessing(ctx, item, envelope, checks);
}

const processBatchItem = async (ctx, item, index) => {
  try {
    return item.envelope
      ? await processEnvelopeItem(ctx, item)
      : handleStub(ctx, item);
  } catch (error) {
    return buildRunnerErrorResult(ctx, item, index, error);
  }
};

const buildRunnerErrorResult = (ctx, item, index, error) => {
  const message = error instanceof Error ? error.message : String(error);
  const envelope = buildReviewEnvelope({
    mode: ctx.mode,
    canonicalKey:
      item.envelope?.payload?.canonical_key ??
      item.canonical_key ??
      item.item_id ??
      `item.${index}`,
    status: "quarantine_review",
    reasons: ["internal_runner_error"],
    notes: [message],
    modelId: ctx.modelId,
  });
  insertEnvelope(ctx.db, envelope);
  return reviewResult(item, envelope, { error: message });
};

/**
 * Run a batch. Items are { item_id, envelope } or awaiting stubs { item_id, question }.
 * Every item yields a result; failures never stop the remaining items.
 */
export async function runBatch({
  mode,
  items = [],
  db,
  dbPath = ":memory:",
  fetcher,
  allowChromium = true,
  chromiumPath = null,
  installChromiumIfMissing = false,
  modelId = "pipeline-runner",
  onResult = null,
} = {}) {
  if (!SUPPORTED_RUNNER_MODES.includes(mode)) {
    throw new Error(`runner supports modes ${SUPPORTED_RUNNER_MODES.join(", ")}; got ${mode}`);
  }
  const ownsDb = !db;
  const database = db ?? openDatabase(dbPath);
  const usage = { direct_search_queries: 0, chromium_install_invoked: false, chromium_pages_loaded: 0 };
  const sourceFetcher =
    fetcher ?? createSourceFetcher({ allowChromium, chromiumPath, installIfMissing: installChromiumIfMissing });
  const ctx = { mode, db: database, fetcher: sourceFetcher, usage, modelId };
  const results = [];
  try {
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index] ?? {};
      const result = await processBatchItem(ctx, item, index);
      results.push(result);
      onResult?.(result, index);
    }
  } finally {
    if (ownsDb) database.close();
  }
  const summary = {
    mode,
    total: results.length,
    ready_for_ingest: results.filter((r) => r.status === "ready_for_ingest").length,
    quarantine_review: results.filter((r) => r.status === "quarantine_review").length,
    awaiting_user_input: results.filter((r) => r.status === "awaiting_user_input").length,
    resource_usage: { ...sourceFetcher.usage },
  };
  return { summary, results };
}

function parseArgs(argv) {
  const args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[index + 1];
    if (next === undefined || next.startsWith("--")) args[key] = true;
    else {
      args[key] = next;
      index += 1;
    }
  }
  return args;
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (!args.mode || !args.input) {
    console.error(
      "Usage: node scripts/dishPipeline/runner.mjs --mode <discover_catalog|ingest_new> --input <batch.json> [--db <path>] [--out <report.json>] [--chromium-path <path>] [--no-chromium] [--install-chromium]",
    );
    return 2;
  }
  const batch = JSON.parse(fs.readFileSync(path.resolve(args.input), "utf8"));
  const items = Array.isArray(batch) ? batch : batch.items ?? [];
  const mode = args.mode === true ? batch.mode : args.mode;
  const db = openDatabase(args.db ? path.resolve(args.db) : ":memory:");
  const report = await runBatch({
    mode,
    items,
    db,
    allowChromium: !args["no-chromium"],
    chromiumPath: typeof args["chromium-path"] === "string" ? args["chromium-path"] : null,
    installChromiumIfMissing: Boolean(args["install-chromium"]),
    modelId: typeof args["model-id"] === "string" ? args["model-id"] : "pipeline-runner",
    onResult: (result) => console.error(`[${result.status}] ${result.canonical_key ?? result.item_id}`),
  });
  db.close();
  const json = JSON.stringify(report, null, 2);
  if (args.out) fs.writeFileSync(path.resolve(args.out), `${json}\n`);
  else process.stdout.write(`${json}\n`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main()
    .then((code) => process.exit(code))
    .catch((error) => {
      console.error(error);
      process.exit(1);
    });
}
