import {
  FixtureOcrProvider,
  confirmNutritionField,
  createCropMapping,
  getFieldsNeedingReview,
  mapRectThrough,
  parseNutritionLabel,
  runDirectNutritionRead,
  runNutritionLabelScan,
} from "..";

import type {
  LocalOcrEngine,
  NutritionImageProcessor,
} from "..";

import {
  textLine,
  nutritionRead,
  standardLines,
  field,
  createOcr,
  createImageProcessor,
} from "../__fixtures__/nutritionLabelTestHelpers";

describe("structured label parsing and confirmation", () => {
  it("separates amounts from %DV and keeps extracted values unconfirmed", () => {
    const result = parseNutritionLabel(nutritionRead(standardLines()), {
      locale: "en",
    });

    const protein = result.fields.find(
      ({ nutrientId }) => nutrientId === "protein",
    );
    expect(protein).toMatchObject({
      amount: null,
      observedAmount: 5,
      percentDailyValue: null,
      observedPercentDailyValue: 20,
      status: "unconfirmed",
      unit: "g",
    });
    expect(confirmNutritionField(protein!)).toMatchObject({
      amount: 5,
      percentDailyValue: 20,
      status: "confirmed",
    });
  });

  it("parses Arabic text without mutating its nutrient name or digits", () => {
    const lines = [
      textLine("حقائق التغذية", 0),
      textLine("لكل حصة", 10),
      textLine("بروتين ١٢٫٥ غرام ٢٥٪", 20),
    ];
    const result = parseNutritionLabel(nutritionRead(lines), { locale: "ar" });
    expect(result.fields[0]).toMatchObject({
      nutrientId: "protein",
      observedAmount: 12.5,
      observedPercentDailyValue: 25,
      unit: "g",
    });
    expect(result.fields[0]?.provenance[0]?.rawText).toContain("بروتين");
  });

  it("preserves recognized non-default units without silently converting them", () => {
    const parsed = parseNutritionLabel(
      nutritionRead([
        textLine("Nutrition Facts", 0),
        textLine("Energy 50kJ", 20),
        textLine("Sodium 400mg", 30),
      ]),
      { locale: "en" },
    );
    expect(parsed.fields[0]).toMatchObject({
      nutrientId: "calories",
      observedAmount: 50,
      unit: "kJ",
    });
    expect(parsed.fields[1]).toMatchObject({
      nutrientId: "sodium",
      observedAmount: 400,
      unit: "mg",
    });
  });

  it("preserves independent basis columns and abstains on a missing column", () => {
    const lines = [
      textLine("Nutrition Facts", 0),
      textLine("Per serving", 10, 100),
      textLine("Per 100 g", 10, 300),
      textLine("Protein 5 g 10 g", 20),
    ];
    const parsed = parseNutritionLabel(nutritionRead(lines), { locale: "en" });
    expect(
      parsed.fields.map(({ observedAmount, provenance }) => [
        observedAmount,
        provenance[0]?.basisId,
      ]),
    ).toEqual([
      [5, "per_serving"],
      [10, "per_100g_100ml"],
    ]);

    const missingColumn = parseNutritionLabel(
      nutritionRead([...lines.slice(0, 3), textLine("Protein 5 g", 20)]),
      { locale: "en" },
    );
    expect(missingColumn.fields[0]).toMatchObject({
      amount: null,
      observedAmount: null,
      status: "missing",
    });
    expect(missingColumn.fields[0]?.flags).toContain("ambiguous");
  });

  it("keeps missing and glare-covered nutrients null, never as zero", () => {
    const parsed = parseNutritionLabel(nutritionRead(standardLines()), {
      locale: "en",
      expectedNutrientIds: ["sodium"],
      glareOccluded: true,
    });
    const missing = parsed.fields.find(
      ({ nutrientId }) => nutrientId === "sodium",
    );
    expect(missing).toMatchObject({
      amount: null,
      observedAmount: null,
      status: "missing",
    });
    expect(missing?.flags).toContain("missing");
    expect(missing?.flags).toContain("glare_occluded");
    expect(
      parsed.fields.find(({ nutrientId }) => nutrientId === "protein")?.flags,
    ).toContain("glare_occluded");
  });

  it("marks ambiguous nutrient aliases and surfaces fields that need review", () => {
    const ambiguous = parseNutritionLabel(
      nutritionRead([textLine("Added sugars", 20)]),
      { locale: "en" },
    );
    expect(ambiguous.fields[0]?.flags).toContain("missing");
    const lowConfidence = parseNutritionLabel(
      nutritionRead([
        textLine("Nutrition Facts", 0),
        textLine("Serving size 30 g", 10),
        textLine("Protein 5 g", 20, 10, 0.3),
      ]),
      { locale: "en" },
    );
    expect(lowConfidence.fields[0]?.flags).toContain("ambiguous");
    expect(getFieldsNeedingReview(lowConfidence.fields)).toHaveLength(1);
    const highConfidence = parseNutritionLabel(nutritionRead(standardLines()), {
      locale: "en",
    });
    const verifiedCandidate = highConfidence.fields.find(
      ({ nutrientId }) => nutrientId === "protein",
    );
    expect(getFieldsNeedingReview([verifiedCandidate!])).toHaveLength(0);
  });

  it("rejects non-finite user corrections", () => {
    expect(() =>
      confirmNutritionField(field(), { amount: Number.NaN }),
    ).toThrow("finite number");
    expect(confirmNutritionField(field(), { amount: null })).toMatchObject({
      amount: null,
      status: "missing",
      flags: ["missing"],
    });
  });
});

describe("offline OCR capability and coordinate boundaries", () => {
  it("maps crop-local OCR rectangles back to original-photo coordinates", () => {
    const mapPoint = createCropMapping(
      { x: 120, y: 80, width: 240, height: 160 },
      480,
      320,
    );
    expect(
      mapRectThrough({ x: 40, y: 32, width: 80, height: 16 }, mapPoint),
    ).toEqual({ x: 140, y: 96, width: 40, height: 8 });
  });

  it("abstains instead of treating fixture English OCR as Arabic-capable", async () => {
    const read = nutritionRead([textLine("Protein 5 g", 10)]);
    const ocr = new FixtureOcrProvider(
      [{ imageUri: "fixture://english", read, scripts: ["eng"] }],
      "fixture-ocr/arabic-gate",
    );
    const recognize = jest.spyOn(ocr, "recognize");
    const result = await runDirectNutritionRead({
      imageUri: "fixture://english",
      ocr,
      parse: { locale: "ar" },
    });

    expect(ocr.capabilities).toMatchObject({
      supportsArabic: false,
      supportsEnglish: true,
      hasBoundingBoxes: true,
      ocrEngineVersion: "fixture-ocr/arabic-gate",
    });
    expect(result.unsupportedScripts).toEqual(["ara"]);
    expect(
      result.fields.every(
        ({ observedAmount, status }) =>
          observedAmount === null && status === "missing",
      ),
    ).toBe(true);
    expect(result.rawText).toBe("");
    expect(recognize).not.toHaveBeenCalled();
  });

  it("continues to accept the original string-based image and OCR contracts", async () => {
    const read = {
      ...nutritionRead(standardLines()),
      engineVersion: "legacy-ocr/1",
    };
    const legacyOcr: LocalOcrEngine = {
      version: "legacy-ocr/1",
      recognize: async () => read,
    };
    const legacyImageProcessor: NutritionImageProcessor = {
      crop: jest.fn(async () => "legacy-crop.png"),
      createVariants: jest.fn(async () => [
        { id: "legacy-contrast", uri: "legacy-processed.png" },
      ]),
    };
    const result = await runNutritionLabelScan({
      imageUri: "file:///local/photo.jpg",
      ocr: legacyOcr,
      imageProcessor: legacyImageProcessor,
      scan: {
        region: { x: 10, y: 10, width: 300, height: 400 },
        budget: "capture",
        minimumConfidence: 0,
      },
      parse: { locale: "en" },
    });

    expect(result.rawText).toContain("Protein 5 g");
    expect(result.selectedVariant).toBe("legacy-contrast");
    expect(result.ocrCapabilities).toMatchObject({
      supportsArabic: false,
      supportsEnglish: true,
      hasBoundingBoxes: true,
    });
    expect(result.capabilityWarnings).toContain(
      "OCR provider capabilities were not declared; Arabic support is disabled.",
    );
    expect(legacyImageProcessor.createVariants).toHaveBeenCalledTimes(1);
  });
});

describe("offline scan routing and candidate fallback", () => {
  it("keeps direct read on the supplied local OCR adapter", async () => {
    const ocr = createOcr(async () => nutritionRead(standardLines()));
    const result = await runDirectNutritionRead({
      imageUri: "file:///local/photo.jpg",
      ocr,
      parse: { locale: "en" },
    });
    expect(result.engineVersion).toBe("local-test-ocr/1");
    expect(result.selectedVariant).toBe("raw");
    await expect(
      runDirectNutritionRead({ imageUri: " ", ocr, parse: { locale: "en" } }),
    ).rejects.toThrow("local image URI");
  });

  it("uses a single ROI OCR pass for clear live reads", async () => {
    const recognize = jest.fn(async () => nutritionRead(standardLines()));
    const ocr = createOcr(recognize);
    const imageProcessor = createImageProcessor([
      { id: "clahe", uri: "processed" },
    ]);
    const result = await runNutritionLabelScan({
      imageUri: "file:///local/photo.jpg",
      ocr,
      imageProcessor,
      scan: {
        region: { x: 10, y: 10, width: 300, height: 400 },
        budget: "live",
        minimumConfidence: 0.6,
      },
      parse: { locale: "en" },
    });
    expect(recognize).toHaveBeenCalledTimes(1);
    expect(imageProcessor.createVariants).not.toHaveBeenCalled();
    expect(result.selectedVariant).toBe("roi_direct");
  });

  it("escalates low-confidence live reads and keeps the highest-confidence candidate", async () => {
    const recognize = jest.fn(async (uri: string) => {
      if (uri === "cropped") {
        return nutritionRead([textLine("Protein 5 g", 20, 10, 0.35)]);
      }
      if (uri === "broken") throw new Error("bad variant");
      return nutritionRead(standardLines());
    });
    const imageProcessor = createImageProcessor([
      { id: "roi_direct", uri: "roi_direct" },
      { id: "broken", uri: "broken" },
      { id: "clahe", uri: "clahe" },
    ]);
    const result = await runNutritionLabelScan({
      imageUri: "local.jpg",
      ocr: createOcr(recognize),
      imageProcessor,
      scan: {
        region: { x: 10, y: 10, width: 300, height: 400 },
        budget: "live",
        minimumConfidence: 0.6,
      },
      parse: { locale: "en" },
    });
    expect(result.selectedVariant).toBe("clahe");
    expect(result.candidateFailures).toEqual([
      { variant: "broken", message: "bad variant" },
    ]);
    expect(imageProcessor.createVariants).toHaveBeenCalledWith(
      expect.objectContaining({ uri: "cropped" }),
      expect.objectContaining({
        includeAdvanced: true,
        includeSegmentedRowsAndCells: true,
        toggles: expect.objectContaining({ curvature: true, inverted: true }),
      }),
    );
  });

  it("surfaces complete candidate failures rather than returning an empty success", async () => {
    await expect(
      runNutritionLabelScan({
        imageUri: "local.jpg",
        ocr: createOcr(async () => {
          throw new Error("recognizer unavailable");
        }),
        imageProcessor: createImageProcessor(),
        scan: {
          region: { x: 0, y: 0, width: 10, height: 10 },
          budget: "live",
          minimumConfidence: 0.6,
        },
        parse: { locale: "en" },
      }),
    ).rejects.toThrow("Local OCR failed for every candidate");
  });
});
