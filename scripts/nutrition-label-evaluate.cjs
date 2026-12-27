#!/usr/bin/env node

const {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} = require("node:fs");
const Module = require("node:module");
const { basename, dirname, extname, join, resolve } = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

require.extensions[".ts"] = (module, filename) => {
  const source = readFileSync(filename, "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
    fileName: filename,
  }).outputText;
  const wrapper = vm.runInThisContext(Module.wrap(output), { filename });
  wrapper.call(
    module.exports,
    module.exports,
    Module.createRequire(filename),
    module,
    filename,
    dirname(filename),
  );
};

const {
  assertNoZeroCoercion,
  classifyNutritionErrorAttribution,
  DEFAULT_NUTRITION_ACCEPTANCE_BUDGETS,
  evaluateNutritionFields,
  getNutritionFieldOutcomes,
  getRuleset,
  NutritionZeroCoercionError,
  runNutritionLabelScan,
  serializeNutritionDiagnostics,
  verifyRegionalConsistency,
  validateNutritionAcceptance,
  validateEvaluationFixture,
} = require("../src/utils/nutritionLabel/index.ts");
const {
  NUTRITION_RULESET_V1,
} = require("../src/utils/nutritionLabel/rulesets/v1.ts");
const {
  FixtureOcrProvider,
} = require("../src/utils/nutritionLabel/FixtureOcrProvider.ts");
const {
  NodeSharpImageProcessor,
} = require("../src/utils/nutritionLabel/NodeSharpImageProcessor.node.ts");
const {
  TesseractNodeOcrProvider,
} = require("../src/utils/nutritionLabel/ocr/TesseractNodeOcrProvider.node.ts");

const parseArgs = (args) => {
  const options = {
    input: "src/utils/nutritionLabel/__fixtures__/real",
    output: "nutrition-label-evaluation",
    provider: "tesseract",
    profile: null,
    batch: null,
    budgets: { ...DEFAULT_NUTRITION_ACCEPTANCE_BUDGETS },
  };
  for (let index = 0; index < args.length; index += 1) {
    const key = args[index];
    const budgetKeys = {
      "--max-worker-p95-ms": "workerP95Ms",
      "--max-ui-p95-ms": "uiP95Ms",
      "--max-memory-mb": "peakMemoryMb",
      "--max-timeout-ms": "timeoutMs",
    };
    if (budgetKeys[key]) {
      const value = Number(args[index + 1]);
      if (!Number.isFinite(value) || value <= 0) {
        throw new Error(`Expected a positive numeric value for ${key}.`);
      }
      options.budgets[budgetKeys[key]] = value;
      index += 1;
      continue;
    }
    if (key === "--profile") {
      const value = args[index + 1];
      if (!["eg_gso", "us_fda", "eu"].includes(value)) {
        throw new Error("--profile must be eg_gso, us_fda, or eu.");
      }
      options.profile = value;
      index += 1;
      continue;
    }
    if (key === "--batch") {
      if (args[index + 1] !== "batch-01") {
        throw new Error("--batch currently supports only batch-01.");
      }
      options.batch = "batch-01";
      index += 1;
      continue;
    }
    if (!["--input", "--output", "--provider"].includes(key)) {
      throw new Error(`Unknown option: ${key}`);
    }
    const value = args[index + 1];
    if (!value || value.startsWith("--"))
      throw new Error(`Missing value for ${key}.`);
    options[key.slice(2)] = value;
    index += 1;
  }
  if (!["tesseract", "fixtures"].includes(options.provider)) {
    throw new Error('--provider must be "tesseract" or "fixtures".');
  }
  return {
    ...options,
    input: resolve(options.input),
    output: resolve(options.output),
  };
};

const readManifests = (directory) => {
  if (!existsSync(directory)) return [];
  return readdirSync(directory)
    .filter((name) => name.endsWith(".nutrition.json"))
    .sort()
    .map((name) => {
      const file = join(directory, name);
      const manifest = JSON.parse(readFileSync(file, "utf8"));
      return {
        ...manifest,
        image: resolve(directory, manifest.image),
        manifestPath: file,
      };
    });
};

const safeName = (value) => value.replace(/[^A-Za-z0-9_-]+/g, "_");
const isFailedEvaluation = (evaluation, result) =>
  result.unsupportedScripts.length > 0 ||
  result.flags.length > 0 ||
  evaluation.perNutrient.some(
    ({ falsePositives, falseNegatives, missing, glareOccluded }) =>
      falsePositives > 0 ||
      falseNegatives > 0 ||
      missing > 0 ||
      glareOccluded > 0,
  );

const saveDiagnosticBundle = (outDir, fixture, result) => {
  const directory = join(outDir, "failed", safeName(fixture.id));
  mkdirSync(directory, { recursive: true });
  const diagnostic = {
    cropUri: result.diagnostics.cropUri,
    candidateUris: result.diagnostics.candidateUris,
    glareMask: result.diagnostics.glareMask,
    rawOcr: result.diagnostics.rawOcr,
    ocrEngineVersion: result.engineVersion,
    rulesetVersion: result.rulesetVersion,
    selectedVariant: result.selectedVariant,
    failureMode:
      fixture.failureModes?.[0] ?? result.flags[0] ?? "evaluation_failure",
    groundTruthSlot: fixture.id,
    cropBounds: fixture.region,
  };
  writeFileSync(
    join(directory, "diagnostics.json"),
    serializeNutritionDiagnostics(diagnostic),
  );
  const imagePaths = new Set([
    fixture.image,
    result.diagnostics.cropUri,
    ...result.diagnostics.candidateUris.map(({ uri }) => uri),
  ]);
  for (const imagePath of imagePaths) {
    if (!existsSync(imagePath)) continue;
    const extension = extname(imagePath) || ".png";
    copyFileSync(
      imagePath,
      join(
        directory,
        `${safeName(basename(imagePath, extension))}${extension}`,
      ),
    );
  }
};

const evaluateFixture = async (
  fixture,
  options,
  outputDirectory,
  tesseract,
) => {
  const scanStartedAt = Date.now();
  if (
    !fixture.id ||
    !fixture.image ||
    !fixture.region ||
    !Array.isArray(fixture.groundTruth)
  ) {
    throw new Error(
      `Fixture manifest "${fixture.manifestPath}" is missing id, image, region, or groundTruth.`,
    );
  }
  if (!existsSync(fixture.image))
    throw new Error(`Fixture image does not exist: ${fixture.image}`);
  const imageOutput = join(outputDirectory, "work", safeName(fixture.id));
  mkdirSync(imageOutput, { recursive: true });
  const imageProcessor = new NodeSharpImageProcessor(imageOutput);
  let ocr;
  let scanOptions;
  let parseOptions;
  if (options.provider === "fixtures") {
    if (!fixture.ocrDump?.rawOcr || !Array.isArray(fixture.ocrDump.scripts)) {
      throw new Error(
        `Fixture "${fixture.id}" requires ocrDump.rawOcr and ocrDump.scripts.`,
      );
    }
    const cropUri = join(imageOutput, "crop.png");
    ocr = new FixtureOcrProvider(
      [
        {
          imageUri: cropUri,
          read: fixture.ocrDump.rawOcr,
          scripts: fixture.ocrDump.scripts,
        },
      ],
      fixture.ocrDump.rawOcr.engineVersion,
    );
    scanOptions = { budget: "live" };
  } else {
    ocr = tesseract;
    scanOptions = { budget: fixture.budget ?? "capture" };
  }
  parseOptions = {
    locale: fixture.locale ?? "en",
    ruleset: getRuleset(fixture.rulesetVersion ?? NUTRITION_RULESET_V1.version),
    expectedNutrientIds: fixture.groundTruth.map(
      ({ nutrientId }) => nutrientId,
    ),
  };
  const scan = await runNutritionLabelScan({
    imageUri: fixture.image,
    ocr,
    imageProcessor,
    scan: {
      region: fixture.region,
      budget: scanOptions.budget,
      minimumConfidence: fixture.minimumConfidence ?? 0.6,
      scripts: fixture.scripts ?? [
        (fixture.locale ?? "en").toLowerCase().startsWith("ar") ? "ara" : "eng",
      ],
      variantLimit: fixture.variantLimit ?? 4,
    },
    parse: parseOptions,
  });
  const evaluation = evaluateNutritionFields({
    fields: scan.fields,
    groundTruth: fixture.groundTruth,
    rawText: scan.rawText,
    expectedText: fixture.expectedText,
    manuallyEditedFieldCount: fixture.manuallyEditedFieldCount,
    latencySamplesMs: [
      Object.values(scan.stageLatenciesMs).reduce(
        (total, value) => total + value,
        0,
      ),
    ],
    stageLatencySamplesMs: {
      baseline_ocr: [scan.stageLatenciesMs.ocr],
      segmented_preprocessed_ocr: [scan.stageLatenciesMs.preprocessing],
      rule_normalized: [scan.stageLatenciesMs.parse],
    },
  });
  assertNoZeroCoercion(scan.fields);
  const hasOcrGroundTruth =
    fixture.expectedText !== undefined && fixture.expectedText.length > 0;
  const parserFlagsPresent =
    scan.fields.some((field) =>
      field.flags.some((flag) =>
        ["ambiguous", "layout_uncertain", "column_order_suspect"].includes(flag),
      ),
    );
  const nutrientMismatchPresent = evaluation.perNutrient.some(
      ({ falsePositives, falseNegatives }) =>
        falsePositives > 0 || falseNegatives > 0,
    );
  const expectedTextMatches =
    hasOcrGroundTruth &&
    evaluation.characterErrorRate === 0 &&
    evaluation.wordErrorRate === 0;
  const parserFailureModePresent = (fixture.failureModes ?? []).some((mode) =>
    ["column_swap", "alias_collision", "sub_line_leakage"].includes(mode),
  );
  const hasParserSignal =
    parserFlagsPresent ||
    parserFailureModePresent ||
    (expectedTextMatches && nutrientMismatchPresent);
  const errorAttribution = classifyNutritionErrorAttribution({
    characterErrorRate: evaluation.characterErrorRate,
    wordErrorRate: evaluation.wordErrorRate,
    hasExpectedText: hasOcrGroundTruth,
    hasParserSignal,
  });
  const regionalVerification = options.profile
    ? verifyRegionalConsistency(scan.fields, options.profile)
    : null;
  const record = {
    id: fixture.id,
    winningVariant: scan.selectedVariant,
    ocrEngineVersion: scan.engineVersion,
    rulesetVersion: scan.rulesetVersion,
    scanElapsedMs: Date.now() - scanStartedAt,
    regionalVerification,
    errorAttribution,
    failureModes: fixture.failureModes ?? [],
    fieldOutcomes: getNutritionFieldOutcomes(scan.fields, fixture.groundTruth),
    fields: scan.fields,
    stageLatenciesMs: scan.stageLatenciesMs,
    capabilities: scan.ocrCapabilities,
    unsupportedScripts: scan.unsupportedScripts,
    flags: scan.flags,
    failed: isFailedEvaluation(evaluation, scan),
    evaluation,
  };
  if (isFailedEvaluation(evaluation, scan)) {
    saveDiagnosticBundle(outputDirectory, fixture, scan);
  }
  return { record, scan, fixture };
};

const validateBatch01 = (fixtures) => {
  if (fixtures.length < 15 || fixtures.length > 25) {
    throw new Error(
      `batch-01 requires 15–25 verified package fixtures; found ${fixtures.length}.`,
    );
  }
  const ids = new Set(fixtures.map(({ id }) => id));
  if (ids.size !== fixtures.length) {
    throw new Error("batch-01 fixture IDs must be unique.");
  }
  const requiredTags = [
    "bold_blur",
    "cylinder_curve",
    "specular_glare",
    "column_swap",
    "rtl_ltr_mix",
    "edge_clip",
  ];
  const observedTags = new Set(
    fixtures.flatMap(({ failureModes }) => failureModes ?? []),
  );
  const missingTags = requiredTags.filter((tag) => !observedTags.has(tag));
  if (missingTags.length > 0) {
    throw new Error(
      `batch-01 is missing required failure-mode tags: ${missingTags.join(", ")}.`,
    );
  }
  for (const fixture of fixtures) {
    if (
      (fixture.rulesetVersion ?? NUTRITION_RULESET_V1.version) !==
      NUTRITION_RULESET_V1.version
    ) {
      throw new Error(
        `batch-01 baseline fixture "${fixture.id}" must use rulesets/v1.`,
      );
    }
  }
};

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  const fixtures = readManifests(options.input);
  mkdirSync(options.output, { recursive: true });
  if (options.batch === "batch-01") {
    validateBatch01(fixtures);
  }
  if (fixtures.length === 0) {
    const empty = {
      imagesEvaluated: 0,
      message: `No *.nutrition.json manifests found in ${options.input}.`,
      rulesetVersion: NUTRITION_RULESET_V1.version,
    };
    console.log(JSON.stringify(empty, null, 2));
    writeFileSync(
      join(options.output, "report.json"),
      `${JSON.stringify(empty, null, 2)}\n`,
    );
    return;
  }
  for (const fixture of fixtures) {
    if (options.provider === "fixtures") {
      validateEvaluationFixture({
        id: fixture.id,
        failureModes: fixture.failureModes ?? [],
        cropUri: fixture.ocrDump?.cropUri ?? fixture.image,
        rawOcr: fixture.ocrDump?.rawOcr,
        ocrEngineVersion: fixture.ocrDump?.rawOcr?.engineVersion,
        rulesetVersion: fixture.rulesetVersion ?? NUTRITION_RULESET_V1.version,
        rawText: fixture.ocrDump?.rawOcr?.text,
        expectedText: fixture.expectedText,
        groundTruth: fixture.groundTruth ?? [],
      });
    } else if (
      !fixture.id?.trim() ||
      !Array.isArray(fixture.groundTruth) ||
      fixture.groundTruth.length === 0
    ) {
      throw new Error(
        `Fixture "${fixture.id ?? fixture.manifestPath}" needs an id and verified groundTruth.`,
      );
    }
  }

  const tesseract =
    options.provider === "tesseract" ? new TesseractNodeOcrProvider() : null;
  const results = [];
  try {
    for (const fixture of fixtures) {
      try {
        results.push(
          await withTimeout(
            evaluateFixture(fixture, options, options.output, tesseract),
            options.budgets.timeoutMs,
            fixture.id,
          ),
        );
      } catch (error) {
        if (error instanceof NutritionZeroCoercionError) throw error;
        if (error instanceof NutritionScanTimeoutError) throw error;
        const message = error instanceof Error ? error.message : String(error);
        const directory = join(
          options.output,
          "failed",
          safeName(fixture.id ?? "unknown"),
        );
        mkdirSync(directory, { recursive: true });
        writeFileSync(
          join(directory, "failure.json"),
          `${JSON.stringify({ id: fixture.id, image: fixture.image, error: message }, null, 2)}\n`,
        );
        const failedImages = [
          [fixture.image, `source${extname(fixture.image ?? "") || ".img"}`],
          [
            join(
              options.output,
              "work",
              safeName(fixture.id ?? "unknown"),
              "crop.png",
            ),
            "crop.png",
          ],
        ];
        for (const [source, target] of failedImages) {
          if (source && existsSync(source)) {
            copyFileSync(source, join(directory, target));
          }
        }
        results.push({
          record: {
            id: fixture.id,
            winningVariant: null,
            ocrEngineVersion:
              tesseract?.version ??
              fixture.ocrDump?.rawOcr?.engineVersion ??
              "unavailable",
            rulesetVersion:
              fixture.rulesetVersion ?? NUTRITION_RULESET_V1.version,
            stageLatenciesMs: null,
            timeout: error instanceof NutritionScanTimeoutError,
            error: message,
          },
          scan: null,
          fixture,
        });
      }
    }
  } finally {
    await tesseract?.dispose();
  }
  const report = {
    imagesEvaluated: results.length,
    provider: options.provider,
    rulesetVersion: NUTRITION_RULESET_V1.version,
    images: results.map(({ record }) => record),
    totalsByNutrient: aggregateNutrients(
      results.flatMap(({ record }) =>
        record.evaluation ? [record.evaluation] : [],
      ),
    ),
    failedScans: results.filter(({ record }) => record.error || record.failed)
      .length,
    fieldOutcomeCounts: aggregateFieldOutcomes(results),
    regionalProfile: options.profile,
    failureModeAttribution: calculateFailureModeAttribution(results),
    acceptance: calculateAcceptance(results, options.budgets),
  };
  writeFileSync(
    join(options.output, "report.json"),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(JSON.stringify(report, null, 2));
  if (!report.acceptance.passed) {
    throw new Error(`Nutrition acceptance gate failed: ${report.acceptance.failures.join(" ")}`);
  }
};

const calculateFailureModeAttribution = (results) => {
  const totals = {
    columnSwapFP: 0,
    columnSwapFN: 0,
    aliasCollisionFP: 0,
    aliasCollisionFN: 0,
    subLineLeakageFP: 0,
    subLineLeakageFN: 0,
    byVersion: {},
  };
  for (const { record } of results) {
    if (!record.fieldOutcomes) continue;
    const versionKey = `${record.ocrEngineVersion}|${record.rulesetVersion}`;
    const version = (totals.byVersion[versionKey] ??= {
      rawOcr: 0,
      parserLayout: 0,
      combined: 0,
    });
    if (record.errorAttribution === "raw_ocr") version.rawOcr += 1;
    if (record.errorAttribution === "parser_layout") version.parserLayout += 1;
    if (record.errorAttribution === "ocr_and_parser_layout") version.combined += 1;
    for (const outcome of record.fieldOutcomes) {
      const isFp = outcome.outcome === "fp" || outcome.outcome === "fp_fn";
      const isFn = outcome.outcome === "fn" || outcome.outcome === "fp_fn";
      if (record.failureModes.includes("column_swap")) {
        if (isFp) totals.columnSwapFP += 1;
        if (isFn) totals.columnSwapFN += 1;
      }
      if (record.failureModes.includes("alias_collision")) {
        if (isFp) totals.aliasCollisionFP += 1;
        if (isFn) totals.aliasCollisionFN += 1;
      }
      if (record.failureModes.includes("sub_line_leakage")) {
        if (isFp) totals.subLineLeakageFP += 1;
        if (isFn) totals.subLineLeakageFN += 1;
      }
    }
  }
  return totals;
};

const aggregateFieldOutcomes = (results) => {
  const counts = {
    truePositives: 0,
    falsePositives: 0,
    falseNegatives: 0,
    combinedFalsePositiveFalseNegative: 0,
    abstentions: 0,
    glareOccluded: 0,
  };
  for (const { record } of results) {
    for (const outcome of record.fieldOutcomes ?? []) {
      if (outcome.outcome === "tp") counts.truePositives += 1;
      if (outcome.outcome === "fp" || outcome.outcome === "fp_fn") {
        counts.falsePositives += 1;
      }
      if (outcome.outcome === "fn" || outcome.outcome === "fp_fn") {
        counts.falseNegatives += 1;
      }
      if (outcome.outcome === "fp_fn") {
        counts.combinedFalsePositiveFalseNegative += 1;
      }
      if (outcome.outcome === "abstain") counts.abstentions += 1;
      if (outcome.outcome === "glare") counts.glareOccluded += 1;
    }
  }
  return counts;
};

const calculateAcceptance = (results, budgets) => {
  const percentile95 = (values) => {
    const ordered = values.filter(Number.isFinite).sort((a, b) => a - b);
    return ordered.length
      ? ordered[Math.min(Math.ceil(ordered.length * 0.95) - 1, ordered.length - 1)]
      : 0;
  };
  const workerSamples = results.flatMap(({ record }) =>
    record.stageLatenciesMs
      ? [record.stageLatenciesMs.crop + record.stageLatenciesMs.preprocessing + record.stageLatenciesMs.ocr]
      : [],
  );
  const uiSamples = results.flatMap(({ record }) =>
    record.stageLatenciesMs
      ? [Object.values(record.stageLatenciesMs).reduce((sum, value) => sum + value, 0)]
      : [],
  );
  const measurements = {
    workerP95Ms: percentile95(workerSamples),
    uiP95Ms: percentile95(uiSamples),
    peakMemoryMb:
      process.resourceUsage().maxRSS /
      (process.platform === "darwin" ? 1024 * 1024 : 1024),
    timeoutMs: Math.max(
      ...results.map(({ record }) => record.scanElapsedMs ?? 0),
      0,
    ),
  };
  const failures = validateNutritionAcceptance(measurements, budgets);
  const timedOutScans = results.filter(({ record }) => record.timeout).length;
  if (timedOutScans > 0) {
    failures.push(`${timedOutScans} scan(s) exceeded the per-scan timeout.`);
  }
  return { passed: failures.length === 0, budgets, measurements, failures };
};

class NutritionScanTimeoutError extends Error {
  constructor(fixtureId, timeoutMs) {
    super(`Fixture "${fixtureId}" exceeded its ${timeoutMs} ms scan timeout.`);
    this.name = "NutritionScanTimeoutError";
  }
}

const withTimeout = (promise, timeoutMs, fixtureId) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new NutritionScanTimeoutError(fixtureId, timeoutMs)),
      timeoutMs,
    );
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });

const aggregateNutrients = (evaluations) => {
  const totals = new Map();
  for (const { perNutrient } of evaluations) {
    for (const entry of perNutrient) {
      const current = totals.get(entry.nutrientId) ?? {
        nutrientId: entry.nutrientId,
        truePositives: 0,
        falsePositives: 0,
        falseNegatives: 0,
        missing: 0,
        abstentions: 0,
        glareOccluded: 0,
      };
      for (const key of [
        "truePositives",
        "falsePositives",
        "falseNegatives",
        "missing",
        "abstentions",
        "glareOccluded",
      ]) {
        current[key] += entry[key];
      }
      totals.set(entry.nutrientId, current);
    }
  }
  return [...totals.values()];
};

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
