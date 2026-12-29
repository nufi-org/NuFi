import {
  FrameReadStabilizer,
  stabilizeNutritionRead,
  adjustStrokeWeight,
  applyLocalContrast,
  correctMildCurvature,
  createPreprocessingVariants,
  deskewImage,
  detectGlareMask,
  detectGridLines,
  getRuleset,
  invertImage,
  inspectRoiCrop,
  normalizeRoiSelection,
  resolveNormalizedRoi,
  matchNutrient,
  normalizeNumericToken,
  normalizeUnit,
  removeLightNoise,
  runDirectNutritionRead,
  runNutritionLabelScan,
  segmentNutritionTable,
  segmentImageIntoRowsAndCells,
  sortCellsForLocale,
  toGrayscale,
  upscaleImage,
  reconcileNutritionFrames,
  selectNutritionConflictOption,
} from "..";

import type {
  NutritionLabSessionRecord,
} from "..";

import {
  textLine,
  nutritionRead,
  standardLines,
  field,
  createOcr,
  createImageProcessor,
  imageWithWhiteBackground,
} from "../__fixtures__/nutritionLabelTestHelpers";

describe("nutrition label rules and normalization", () => {
  it("loads only an explicitly supported ruleset version", () => {
    expect(getRuleset("1.0.0").version).toBe("1.0.0");
    expect(() => getRuleset("99.0.0")).toThrow(
      "Unsupported nutrition ruleset version",
    );
  });

  it("keeps rulesets/v1 frozen while a baseline scan runs", async () => {
    const before = JSON.stringify(getRuleset("1.0.0"));
    await runNutritionLabelScan({
      imageUri: "local.jpg",
      ocr: createOcr(async () => nutritionRead(standardLines())),
      imageProcessor: createImageProcessor([{ id: "raw", uri: "crop" }]),
      scan: {
        region: { x: 0, y: 0, width: 400, height: 500 },
        budget: "capture",
        minimumConfidence: 0.6,
      },
      parse: { locale: "en" },
    });
    expect(Object.isFrozen(getRuleset("1.0.0"))).toBe(true);
    expect(JSON.stringify(getRuleset("1.0.0"))).toBe(before);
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
    expect(normalizeNumericToken("١٬٢٣٤٫٥", "ar").value).toBeCloseTo(1234.5);
    expect(normalizeNumericToken("1,234.56", "en").value).toBeCloseTo(1234.56);
    expect(normalizeNumericToken("1,234", "en").value).toBe(1234);
    expect(normalizeNumericToken("1.234", "en").value).toBeCloseTo(1.234);
    expect(normalizeNumericToken("1,5", "en")).toMatchObject({
      value: null,
      ambiguous: true,
    });
    expect(normalizeNumericToken("O.S", "en").value).toBeCloseTo(0.5);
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
  it("maps normalized ROI presets to exact source-image coordinates", () => {
    expect(
      resolveNormalizedRoi(
        { x: 0.14, y: 0.12, width: 0.72, height: 0.76 },
        1000,
        2000,
      ),
    ).toEqual({ x: 140, y: 240, width: 720, height: 1520 });
    expect(
      resolveNormalizedRoi(
        { x: 0.4, y: 0.4, width: 0.7, height: 0.7 },
        1000,
        1000,
      ),
    ).toEqual({ x: 140, y: 120, width: 720, height: 760 });
    expect(normalizeRoiSelection({ x: -1, y: 0, width: 1, height: 1 })).toEqual({
      x: 0.14,
      y: 0.12,
      width: 0.72,
      height: 0.76,
    });
  });
  it("stabilizes a frozen OCR read after two matching reads and caps retries", async () => {
    const first = nutritionRead([textLine("Protein 5 g", 10)]);
    const matching = jest.fn(async () => nutritionRead([textLine("Protein 5 g", 10)]));
    await expect(stabilizeNutritionRead(first, matching, 3)).resolves.toEqual({
      stable: true,
      reads: 2,
    });
    expect(matching).toHaveBeenCalledTimes(1);

    let offset = 10;
    const drifted = jest.fn(async () => {
      offset += 40;
      return nutritionRead([textLine("Protein 5 g", offset)]);
    });
    await expect(stabilizeNutritionRead(first, drifted, 3)).resolves.toEqual({
      stable: false,
      reads: 3,
    });
    expect(drifted).toHaveBeenCalledTimes(2);
  });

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

  describe("session frame reconciliation", () => {
    it("keeps conflicting reads abstained and requires a specific frame choice", async () => {
      const scan = await runDirectNutritionRead({
        imageUri: "local",
        ocr: createOcr(async () => nutritionRead([])),
        parse: { locale: "en" },
      });
      const firstField = field({
        nutrientId: "protein",
        observedAmount: 4,
        unit: "g",
        provenance: [
          { ...field().provenance[0]!, basisId: "per_serving" },
        ],
      });
      const secondField = field({
        ...firstField,
        observedAmount: 8,
        flags: ["glare_occluded"],
      });
      const records: NutritionLabSessionRecord[] = [
        { sessionId: "s", frameId: "a", createdAt: 1, originalDimensions: { width: 10, height: 10 }, region: { x: 0, y: 0, width: 10, height: 10 }, stable: true, stabilizationReads: 2, result: { ...scan, fields: [firstField] }, cropRef: null },
        { sessionId: "s", frameId: "b", createdAt: 2, originalDimensions: { width: 10, height: 10 }, region: { x: 0, y: 0, width: 10, height: 10 }, stable: true, stabilizationReads: 2, result: { ...scan, fields: [secondField] }, cropRef: null },
      ];
      const reconciliation = reconcileNutritionFrames(records);
      expect(reconciliation.conflicts).toHaveLength(1);
      expect(reconciliation.fields[0]).toMatchObject({
        amount: null,
        observedAmount: null,
        status: "missing",
        flags: expect.arrayContaining(["ambiguous"]),
      });
      const selected = selectNutritionConflictOption(
        reconciliation.conflicts[0]!,
        "b",
        reconciliation.fields,
      );
      expect(selected[0]).toMatchObject({
        amount: null,
        observedAmount: 8,
        status: "unconfirmed",
      });
      const agreeing = reconcileNutritionFrames([
        records[0]!,
        {
          ...records[0]!,
          frameId: "c",
          result: { ...scan, fields: [{ ...firstField }] },
        },
      ]);
      expect(agreeing.conflicts).toHaveLength(0);
      expect(agreeing.fields[0]?.provenance).toHaveLength(2);

      const unitMismatch = reconcileNutritionFrames([
        records[0]!,
        {
          ...records[0]!,
          frameId: "d",
          result: {
            ...scan,
            fields: [{ ...firstField, unit: "mg" }],
          },
        },
      ]);
      expect(unitMismatch.conflicts).toHaveLength(1);
    });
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

  it("treats a white label background with printed ink as paper, not glare", () => {
    const width = 32;
    const height = 32;
    const label = new Uint8Array(width * height * 4).fill(255);
    for (let y = 4; y < 12; y += 1) {
      for (let x = 4; x < 28; x += 1) {
        const offset = (y * width + x) * 4;
        label[offset] = 0;
        label[offset + 1] = 0;
        label[offset + 2] = 0;
      }
    }
    const glare = detectGlareMask({ width, height, data: label });
    expect(glare.occluded).toBe(false);
    expect(glare.ratio).toBe(0);
    expect(glare.mask.some(Boolean)).toBe(false);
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
