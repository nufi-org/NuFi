const { execFileSync } = require("node:child_process");
const {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const sharp = require("sharp");

describe("nutrition-label evaluation CLI", () => {
  const temporaryDirectory = mkdtempSync(
    join(tmpdir(), "nufi-label-evaluation-test-"),
  );

  afterAll(() => {
    rmSync(temporaryDirectory, { recursive: true, force: true });
  });

  it("evaluates recorded OCR and exports regression bundles for mismatches", async () => {
    const inputDirectory = join(temporaryDirectory, "input");
    const outputDirectory = join(temporaryDirectory, "output");
    const imagePath = join(inputDirectory, "label.png");
    require("node:fs").mkdirSync(inputDirectory, { recursive: true });
    await sharp({
      create: {
        width: 200,
        height: 100,
        channels: 4,
        background: { r: 255, g: 255, b: 255, alpha: 1 },
      },
    })
      .png()
      .toFile(imagePath);
    const rawOcr = {
      text: "Nutrition Facts\nPer serving\nProtein 5 g",
      lines: [
        {
          text: "Nutrition Facts",
          bounds: { x: 10, y: 10, width: 100, height: 8 },
          confidence: 0.95,
        },
        {
          text: "Per serving",
          bounds: { x: 10, y: 30, width: 75, height: 8 },
          confidence: 0.95,
        },
        {
          text: "Protein 5 g",
          bounds: { x: 10, y: 50, width: 70, height: 8 },
          confidence: 0.95,
        },
      ],
      imageWidth: 200,
      imageHeight: 100,
      engineVersion: "recorded-ocr/test",
    };
    const manifest = {
      id: "matching-label",
      image: "label.png",
      region: { x: 0, y: 0, width: 200, height: 100 },
      locale: "en",
      failureModes: [],
      expectedText: rawOcr.text,
      groundTruth: [
        {
          nutrientId: "protein",
          basisId: "per_serving",
          value: 5,
          unit: "g",
        },
      ],
      ocrDump: {
        cropUri: "label-crop.png",
        scripts: ["eng"],
        rawOcr,
      },
    };
    writeFileSync(
      join(inputDirectory, "matching.nutrition.json"),
      JSON.stringify(manifest),
    );
    writeFileSync(
      join(inputDirectory, "mismatch.nutrition.json"),
      JSON.stringify({
        ...manifest,
        id: "mismatched-label",
        groundTruth: [{ ...manifest.groundTruth[0], value: 7 }],
      }),
    );

    const output = execFileSync(
      process.execPath,
      [
        join(__dirname, "..", "nutrition-label-evaluate.cjs"),
        "--provider",
        "fixtures",
        "--input",
        inputDirectory,
        "--output",
        outputDirectory,
      ],
      { encoding: "utf8" },
    );
    const report = JSON.parse(output);

    expect(report.imagesEvaluated).toBe(2);
    expect(report.failedScans).toBe(1);
    expect(report.acceptance.passed).toBe(true);
    expect(report.fieldOutcomeCounts).toEqual({
      truePositives: 1,
      falsePositives: 1,
      falseNegatives: 1,
      combinedFalsePositiveFalseNegative: 1,
      abstentions: 0,
      glareOccluded: 0,
    });
    expect(report.images[0].evaluation.perNutrient[0]).toMatchObject({
      truePositives: 1,
      exactMatchRate: 1,
      missing: 0,
      glareOccluded: 0,
    });
    expect(report.images[0].errorAttribution).toBe("none");
    expect(report.images[1].evaluation.perNutrient[0]).toMatchObject({
      falsePositives: 1,
      falseNegatives: 1,
    });
    expect(report.images[1].errorAttribution).toBe("parser_layout");
    expect(report.totalsByNutrient[0]).toHaveProperty("abstentions");
    const failureDirectory = join(
      outputDirectory,
      "failed",
      "mismatched-label",
    );
    expect(
      JSON.parse(
        readFileSync(join(failureDirectory, "diagnostics.json"), "utf8"),
      ),
    ).toMatchObject({
      ocrEngineVersion: "recorded-ocr/test",
      rulesetVersion: "1.0.0",
      selectedVariant: "roi_direct",
    });
    expect(existsSync(join(failureDirectory, "crop.png"))).toBe(true);
    expect(existsSync(join(failureDirectory, "label.png"))).toBe(true);
  });

  it("rejects incomplete batch-01 calibration sets before evaluation", () => {
    const inputDirectory = join(temporaryDirectory, "batch-incomplete");
    require("node:fs").mkdirSync(inputDirectory, { recursive: true });
    for (let index = 0; index < 15; index += 1) {
      writeFileSync(
        join(inputDirectory, `batch-${index}.nutrition.json`),
        JSON.stringify({
          id: `batch-${index}`,
          image: "missing.png",
          region: { x: 0, y: 0, width: 100, height: 100 },
          rulesetVersion: "1.0.0",
          failureModes: ["bold_blur"],
          groundTruth: [],
        }),
      );
    }

    expect(() =>
      execFileSync(
        process.execPath,
        [
          join(__dirname, "..", "nutrition-label-evaluate.cjs"),
          "--provider",
          "fixtures",
          "--input",
          inputDirectory,
          "--output",
          join(temporaryDirectory, "batch-incomplete-output"),
          "--batch",
          "batch-01",
        ],
        { encoding: "utf8" },
      ),
    ).toThrow(/missing required failure-mode tags/);
  });
});
