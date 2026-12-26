import {
  FrameReadStabilizer,
  applyNutritionFieldReview,
  buildNutritionReplayBundle,
  FixtureOcrProvider,
  adjustStrokeWeight,
  applyLocalContrast,
  checkNutritionConsistency,
  confirmNutritionField,
  correctMildCurvature,
  createPreprocessingVariants,
  createCropMapping,
  deskewImage,
  detectGlareMask,
  detectGridLines,
  evaluateNutritionFields,
  getFieldsNeedingReview,
  getRuleset,
  invertImage,
  inspectRoiCrop,
  matchNutrient,
  mapRectThrough,
  normalizeNumericToken,
  normalizeUnit,
  parseNutritionLabel,
  removeLightNoise,
  runDirectNutritionRead,
  runNutritionLabelScan,
  segmentNutritionTable,
  segmentImageIntoRowsAndCells,
  serializeNutritionDiagnostics,
  sortCellsForLocale,
  toGrayscale,
  upscaleImage,
  validateEvaluationFixture,
  type LocalOcrEngine,
  type AdvancedNutritionImageProcessor,
  type NutritionImageProcessor,
  type NutritionImageVariant,
  type NutritionField,
  type OcrLine,
  type OcrRead,
  type RgbaImage,
  type NutritionLabSessionRecord,
} from "..";
import { unzipSync } from "fflate";

const textLine = (
  text: string,
  y: number,
  x = 10,
  confidence = 0.94,
): OcrLine => ({
  text,
  bounds: { x, y, width: Math.max(text.length * 5, 10), height: 8 },
  confidence,
});

const nutritionRead = (lines: OcrLine[]): OcrRead => ({
  text: lines.map(({ text }) => text).join("\n"),
  lines,
  imageWidth: 400,
  imageHeight: 500,
  engineVersion: "local-test-ocr/1",
});

const standardLines = (): OcrLine[] => [
  textLine("Nutrition Facts", 0),
  textLine("Serving size 30 g", 10),
  textLine("Per serving", 10, 180),
  textLine("Protein 5 g 20%", 20),
  textLine("Sugar 1.5 g", 30),
  textLine("Daily Value", 40),
];

const field = (params: Partial<NutritionField> = {}): NutritionField => ({
  nutrientId: "sodium",
  amount: null,
  observedAmount: 500,
  unit: "mg",
  percentDailyValue: null,
  observedPercentDailyValue: null,
  status: "unconfirmed",
  flags: [],
  provenance: [
    {
      rawText: "Sodium 500 mg",
      bounds: { x: 10, y: 10, width: 100, height: 8 },
      confidence: 0.9,
      ocrEngineVersion: "test/1",
      rulesetVersion: "1.0.0",
      preprocessingVariant: "raw",
      zone: "body",
      basisId: "per_serving",
    },
  ],
  ...params,
});

const createOcr = (recognize: LocalOcrEngine["recognize"]): LocalOcrEngine => ({
  version: "local-test-ocr/1",
  capabilities: {
    supportsArabic: true,
    supportsEnglish: true,
    hasBoundingBoxes: true,
    ocrEngineVersion: "local-test-ocr/1",
  },
  recognize,
});

const createImageProcessor = (
  variants: { id: string; uri: string }[] = [],
): AdvancedNutritionImageProcessor => ({
  type: "advanced",
  crop: jest.fn(async () => processedImage("cropped")),
  createVariants: jest.fn(async (image) =>
    variants.map(({ id, uri }): NutritionImageVariant => ({
      ...image,
      id,
      uri,
    })),
  ),
});

const processedImage = (uri: string) => ({
  uri,
  width: 400,
  height: 500,
  sourceWidth: 400,
  sourceHeight: 500,
  sourceBounds: { x: 0, y: 0, width: 400, height: 500 },
  partialCrop: false,
  glareOccluded: false,
  glareMask: null,
  occludedBounds: [],
  mapRectToSource: (bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => bounds,
});

const imageWithWhiteBackground = (width: number, height: number): RgbaImage => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let offset = 0; offset < data.length; offset += 4) {
    data[offset] = 255;
    data[offset + 1] = 255;
    data[offset + 2] = 255;
    data[offset + 3] = 255;
  }
  return { width, height, data };
};

describe("nutrition label rules and normalization", () => {
  it("loads only an explicitly supported ruleset version", () => {
    expect(getRuleset("1.0.0").version).toBe("1.0.0");
    expect(() => getRuleset("99.0.0")).toThrow(
      "Unsupported nutrition ruleset version",
    );
  });

  it("keeps colliding nutrient names distinct and favors the specific alias", () => {
    const rules = getRuleset("1.0.0");
    expect(matchNutrient("Added sugars 4 g", rules).nutrient?.id).toBe(
      "added_sugar",
    );
    expect(matchNutrient("Sugar 4 g", rules).nutrient?.id).toBe("sugar");
    expect(matchNutrient("Saturated fat 3 g", rules).nutrient?.id).toBe(
      "saturated_fat",
    );
    expect(matchNutrient("Salt 1 g", rules).nutrient?.id).toBe("salt");
    expect(matchNutrient("addd sugar 4 g", rules)).toMatchObject({
      nutrient: null,
      ambiguous: true,
      candidates: ["sugar", "added_sugar"],
    });
  });

  it("normalizes Arabic digits and separators without guessing malformed groups", () => {
    expect(normalizeNumericToken("١٬٢٣٤٫٥", "ar").value).toBe(1234.5);
    expect(normalizeNumericToken("1,234.56", "en").value).toBe(1234.56);
    expect(normalizeNumericToken("1,234", "en").value).toBe(1234);
    expect(normalizeNumericToken("1.234", "en").value).toBe(1.234);
    expect(normalizeNumericToken("1,5", "en")).toMatchObject({
      value: null,
      ambiguous: true,
    });
    expect(normalizeNumericToken("O.S", "en").value).toBe(0.5);
    expect(matchNutrient("Sodium", getRuleset("1.0.0")).nutrient?.id).toBe(
      "sodium",
    );
  });

  it("normalizes only known English and Arabic units", () => {
    const rules = getRuleset("1.0.0");
    expect(normalizeUnit("غرام", rules)).toBe("g");
    expect(normalizeUnit("ملغ", rules)).toBe("mg");
    expect(normalizeUnit("سعرة", rules)).toBe("kcal");
    expect(normalizeUnit("kJ", rules)).toBe("kJ");
    expect(normalizeUnit("µg", rules)).toBe("µg");
    expect(normalizeUnit("ounce", rules)).toBeNull();
  });
});

describe("capture geometry and stabilization", () => {
  it("marks lines that touch or cross the ROI boundary as partial crops", () => {
    expect(
      inspectRoiCrop(
        { x: 10, y: 10, width: 80, height: 80 },
        [textLine("Protein", 15, 10)],
        100,
        100,
      ).partialCrop,
    ).toBe(true);
    expect(
      inspectRoiCrop(
        { x: 10, y: 10, width: 80, height: 80 },
        [textLine("Protein", 30, 20)],
        100,
        100,
      ).partialCrop,
    ).toBe(false);
    expect(
      inspectRoiCrop({ x: 10, y: 10, width: 95, height: 80 }, [], 100, 100)
        .partialCrop,
    ).toBe(true);
  });

  it("detects low-saturation glare and ignores dark pixels", () => {
    const white = new Uint8Array(8 * 8 * 4).fill(255);
    const black = new Uint8Array(8 * 8 * 4);
    for (let index = 3; index < black.length; index += 4) black[index] = 255;
    expect(detectGlareMask({ width: 8, height: 8, data: white }).occluded).toBe(
      true,
    );
    expect(detectGlareMask({ width: 8, height: 8, data: black }).occluded).toBe(
      false,
    );
  });

  it("resets frame stability after geometry drift and requires matching reads", () => {
    const stabilizer = new FrameReadStabilizer(2, 4, 0.08);
    const first = {
      text: "Protein 5 g",
      bounds: { x: 10, y: 10, width: 80, height: 20 },
      confidence: 0.9,
    };
    expect(stabilizer.push(first).stable).toBe(false);
    expect(
      stabilizer.push({ ...first, bounds: { ...first.bounds, x: 30 } }),
    ).toMatchObject({
      reset: true,
      stable: false,
    });
    expect(
      stabilizer.push({ ...first, bounds: { ...first.bounds, x: 30 } }).stable,
    ).toBe(true);
    stabilizer.reset();
    expect(stabilizer.push({ ...first, confidence: 0.2 }).stable).toBe(false);
  });

  it("orders cells by reading direction and partitions table zones", () => {
    const left = {
      bounds: { x: 10, y: 20, width: 10, height: 5 },
      text: "Protein",
    };
    const right = {
      bounds: { x: 100, y: 20, width: 10, height: 5 },
      text: "5 g",
    };
    expect(
      sortCellsForLocale([left, right], "en").map(({ text }) => text),
    ).toEqual(["Protein", "5 g"]);
    expect(
      sortCellsForLocale([left, right], "ar").map(({ text }) => text),
    ).toEqual(["5 g", "Protein"]);
    const zones = segmentNutritionTable(standardLines());
    expect(zones.header.length).toBeGreaterThan(0);
    expect(zones.body.length).toBeGreaterThan(0);
    expect(zones.footer).toHaveLength(1);
    expect(zones.layoutUncertain).toBe(false);
  });
});

describe("tiered local image processing", () => {
  it("applies deterministic grayscale, contrast, denoise, scale, invert and stroke operations", () => {
    const image = imageWithWhiteBackground(12, 12);
    image.data[0] = 0;
    image.data[1] = 80;
    image.data[2] = 160;
    expect(toGrayscale(image).data[0]).toBe(65);
    expect(applyLocalContrast(image).data).toHaveLength(image.data.length);
    expect(removeLightNoise(image).data).toHaveLength(image.data.length);
    expect(upscaleImage(image).width).toBe(24);
    expect(invertImage(image).data[0]).toBe(190);
    expect(adjustStrokeWeight(image, "thin").data).toHaveLength(
      image.data.length,
    );
    expect(deskewImage(image, 0).data).toEqual(image.data);
    expect(correctMildCurvature(image, 0).data).toEqual(image.data);
  });

  it("detects grid cues and segments text bands without requiring table borders", () => {
    const image = imageWithWhiteBackground(20, 20);
    for (let x = 0; x < 20; x += 1) {
      const offset = (8 * 20 + x) * 4;
      image.data[offset] = 0;
      image.data[offset + 1] = 0;
      image.data[offset + 2] = 0;
    }
    for (let y = 0; y < 20; y += 1) {
      const offset = (y * 20 + 10) * 4;
      image.data[offset] = 0;
      image.data[offset + 1] = 0;
      image.data[offset + 2] = 0;
    }
    expect(detectGridLines(image)).toMatchObject({
      horizontal: [8],
      vertical: [10],
    });

    const borderless = imageWithWhiteBackground(20, 20);
    for (const y of [5, 6, 7, 12, 13, 14]) {
      for (let x = 2; x < 8; x += 1) {
        const offset = (y * 20 + x) * 4;
        borderless.data[offset] = 0;
        borderless.data[offset + 1] = 0;
        borderless.data[offset + 2] = 0;
      }
    }
    for (let y = 0; y < 20; y += 1) {
      const offset = (y * 20 + 10) * 4;
      borderless.data[offset] = 0;
      borderless.data[offset + 1] = 0;
      borderless.data[offset + 2] = 0;
    }
    expect(segmentImageIntoRowsAndCells(borderless)).toHaveLength(4);
  });

  it("gates expensive preprocessing by capture confidence and compute budget", () => {
    const image = imageWithWhiteBackground(100, 100);
    const toggles = {
      contrast: true,
      denoise: true,
      upscale: true,
      deskew: true,
      curvature: true,
      strokeWeight: true,
      gridLines: true,
      inverted: true,
    };
    const variants = createPreprocessingVariants(image, {
      includeAdvanced: true,
      toggles,
      confidence: 0.3,
      minimumConfidence: 0.7,
      remainingBudgetMs: 100,
      skewDegrees: 3,
      curvature: 0.02,
      strokeAdjustment: "thin",
    });
    expect(variants.map(({ id }) => id)).toEqual(
      expect.arrayContaining([
        "raw",
        "grayscale_clahe",
        "denoised",
        "upscaled",
        "deskewed",
        "curvature_corrected",
        "stroke_thin",
      ]),
    );
    expect(
      createPreprocessingVariants(image, {
        includeAdvanced: true,
        toggles,
        confidence: 0.3,
        minimumConfidence: 0.7,
        remainingBudgetMs: 0,
        skewDegrees: 3,
      }).map(({ id }) => id),
    ).toEqual(["raw", "grayscale_clahe"]);
  });
});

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

describe("audit, evaluation, and local diagnostics", () => {
  it("keeps an empty field review abstained instead of confirming zero", () => {
    const reviewed = applyNutritionFieldReview(field(), null, "per_serving");
    expect(reviewed.amount).toBeNull();
    expect(reviewed.observedAmount).toBeNull();
    expect(reviewed.status).toBe("missing");
    expect(reviewed.flags).toContain("missing");
  });

  it("exports deterministic replay bundles with PNG-only diagnostic artifacts", async () => {
    const result = await runDirectNutritionRead({
      imageUri: "local",
      ocr: createOcr(async () => nutritionRead(standardLines())),
      parse: { locale: "en" },
    });
    const record: NutritionLabSessionRecord = {
      sessionId: "session-1",
      frameId: "frame-1",
      createdAt: 123,
      originalDimensions: { width: 100, height: 200 },
      region: { x: 0, y: 0, width: 100, height: 200 },
      stable: false,
      stabilizationReads: 0,
      result: {
        ...result,
        diagnostics: {
          ...result.diagnostics,
          cropUri: "crop",
          candidateUris: [{ variant: "raw", uri: "variant" }],
        },
      },
      cropRef: "crop",
    };
    const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);
    const read = jest.fn(async () => png);
    const first = await buildNutritionReplayBundle(record, read);
    const second = await buildNutritionReplayBundle(record, read);
    const files = unzipSync(first);
    expect(first).toEqual(second);
    expect(Object.keys(files).sort()).toEqual([
      "crop.png",
      "glare-mask.json",
      "ground_truth.json",
      "raw-ocr.json",
      "scan.json",
      "variants/raw.png",
    ]);
    expect(new TextDecoder().decode(files["ground_truth.json"])).toBe("{}");
  });

  it("rejects replay artifacts that may retain source-photo metadata", async () => {
    const result = await runDirectNutritionRead({
      imageUri: "local",
      ocr: createOcr(async () => nutritionRead(standardLines())),
      parse: { locale: "en" },
    });
    const record: NutritionLabSessionRecord = {
      sessionId: "session-1",
      frameId: "frame-1",
      createdAt: 123,
      originalDimensions: { width: 100, height: 200 },
      region: { x: 0, y: 0, width: 100, height: 200 },
      stable: false,
      stabilizationReads: 0,
      result,
      cropRef: "photo.jpg",
    };
    await expect(
      buildNutritionReplayBundle(record, async () => new Uint8Array([0, 1, 2])),
    ).rejects.toThrow("EXIF-free PNG");
  });

  it("keeps derived sodium-to-salt conversion separate from extracted fields", () => {
    const sodium = field({ amount: 500, status: "confirmed" });
    const audit = checkNutritionConsistency([sodium]);
    expect(audit.derived).toEqual([
      {
        nutrientId: "salt",
        basisId: "per_serving",
        value: 1.25,
        unit: "g",
        formula: "sodium_mg * 2.5 / 1000",
        sourceNutrientId: "sodium",
      },
    ]);
    expect(sodium.nutrientId).toBe("sodium");
  });

  it("flags consistency discrepancies without rewriting confirmed label values", () => {
    const confirmed = (
      nutrientId: string,
      amount: number,
      basisId = "per_serving",
    ): NutritionField =>
      field({
        nutrientId,
        amount,
        observedAmount: amount,
        status: "confirmed",
        unit: nutrientId === "sodium" ? "mg" : "g",
        provenance: [
          {
            ...field().provenance[0]!,
            basisId,
          },
        ],
      });
    const calories = confirmed("calories", 100);
    const audit = checkNutritionConsistency([
      calories,
      confirmed("protein", 200),
      confirmed("carbohydrate", 30),
      confirmed("fat", 20),
      confirmed("protein", 80, "per_100g_100ml"),
    ]);
    expect(audit.flags).toContain("consistency_mismatch");
    expect(audit.flags).toContain("column_order_suspect");
    expect(calories.amount).toBe(100);
  });

  it("reports per-nutrient TP/FP/FN and OCR/latency metrics", () => {
    const report = evaluateNutritionFields({
      fields: [
        field({ nutrientId: "protein", observedAmount: 5, unit: "g" }),
        field({ nutrientId: "sugar", observedAmount: 8, unit: "g" }),
      ],
      groundTruth: [
        { nutrientId: "protein", basisId: "per_serving", value: 5, unit: "g" },
        { nutrientId: "sugar", basisId: "per_serving", value: 4, unit: "g" },
        { nutrientId: "fat", basisId: "per_serving", value: 3, unit: "g" },
      ],
      rawText: "Protein 5 g sugar 8 g",
      expectedText: "Protein 5 g sugar 4 g",
      manuallyEditedFieldCount: 1,
      latencySamplesMs: [10, 30, 50, 90],
      stageLatencySamplesMs: { baseline_ocr: [40, 90] },
    });
    expect(report.perNutrient).toEqual([
      expect.objectContaining({ nutrientId: "protein", truePositives: 1 }),
      expect.objectContaining({
        nutrientId: "sugar",
        falsePositives: 1,
        falseNegatives: 1,
      }),
      expect.objectContaining({
        nutrientId: "fat",
        missing: 1,
        falseNegatives: 1,
      }),
    ]);
    expect(report.characterErrorRate).toBeGreaterThan(0);
    expect(report.p50LatencyMs).toBe(30);
    expect(report.p95LatencyMs).toBe(90);
    expect(report.stageLatency.baseline_ocr).toEqual({ p50Ms: 40, p95Ms: 90 });
  });

  it("requires provenance before serializing local diagnostic bundles", () => {
    const diagnostic = {
      cropUri: "file:///local/crop.jpg",
      candidateUris: [{ variant: "raw", uri: "file:///local/raw.jpg" }],
      glareMask: null,
      rawOcr: nutritionRead(standardLines()),
      ocrEngineVersion: "engine/1",
      rulesetVersion: "1.0.0",
      selectedVariant: "raw",
      failureMode: "specular_glare",
      groundTruthSlot: null,
      cropBounds: { x: 10, y: 10, width: 100, height: 100 },
    };
    expect(serializeNutritionDiagnostics(diagnostic)).toContain(
      '"failureMode":"specular_glare"',
    );
    expect(() =>
      serializeNutritionDiagnostics({ ...diagnostic, cropUri: "" }),
    ).toThrow("required scan provenance");
  });

  it("validates local fixture provenance and failure-mode tags", () => {
    const fixture = {
      id: "sample-1",
      failureModes: ["edge_clip"],
      cropUri: "file:///local/crop.jpg",
      rawOcr: nutritionRead(standardLines()),
      ocrEngineVersion: "local-test-ocr/1",
      rulesetVersion: "1.0.0",
      rawText: standardLines()
        .map(({ text }) => text)
        .join("\n"),
      groundTruth: [
        { nutrientId: "protein", basisId: "per_serving", value: 5, unit: "g" },
      ],
    };
    expect(() => validateEvaluationFixture(fixture)).not.toThrow();
    expect(() =>
      validateEvaluationFixture({
        ...fixture,
        failureModes: ["imaginary_case"],
      }),
    ).toThrow("unknown failure modes");
  });
});
