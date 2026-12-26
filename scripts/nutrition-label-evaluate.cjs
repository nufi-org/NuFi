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
  evaluateNutritionFields,
  getRuleset,
  runNutritionLabelScan,
  serializeNutritionDiagnostics,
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
  };
  for (let index = 0; index < args.length; index += 1) {
    const key = args[index];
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
  const record = {
    id: fixture.id,
    winningVariant: scan.selectedVariant,
    ocrEngineVersion: scan.engineVersion,
    rulesetVersion: scan.rulesetVersion,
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

const main = async () => {
  const options = parseArgs(process.argv.slice(2));
  const fixtures = readManifests(options.input);
  mkdirSync(options.output, { recursive: true });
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
          await evaluateFixture(fixture, options, options.output, tesseract),
        );
      } catch (error) {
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
  };
  writeFileSync(
    join(options.output, "report.json"),
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log(JSON.stringify(report, null, 2));
};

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
        glareOccluded: 0,
      };
      for (const key of [
        "truePositives",
        "falsePositives",
        "falseNegatives",
        "missing",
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
