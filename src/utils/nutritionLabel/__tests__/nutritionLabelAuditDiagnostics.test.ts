import {
  NutritionZeroCoercionError,
  assertNoZeroCoercion,
  classifyNutritionErrorAttribution,
  applyNutritionFieldReview,
  buildNutritionReplayBundle,
  checkNutritionConsistency,
  evaluateNutritionFields,
  getNutritionFieldOutcomes,
  getRuleset,
  runDirectNutritionRead,
  serializeNutritionDiagnostics,
  diffNutritionRuns,
  validateNutritionAcceptance,
  verifyRegionalConsistency,
  validateEvaluationFixture,
} from "..";

import type {
  NutritionField,
  NutritionLabSessionRecord,
} from "..";

import {
  nutritionRead,
  standardLines,
  field,
  createOcr,
  pngWithMetadata,
} from "../__fixtures__/nutritionLabelTestHelpers";

import { unzipSync } from "fflate";

describe("audit, evaluation, and local diagnostics", () => {
  it("rejects zero values on abstained fields but allows confirmed zero", () => {
    for (const flag of [
      "missing",
      "glare_occluded",
      "partial_crop",
      "layout_uncertain",
      "column_order_suspect",
      "ambiguous",
    ] as const) {
      let error: unknown;
      try {
        assertNoZeroCoercion([
          field({
            amount: 0,
            percentDailyValue: 0,
            flags: [flag],
            status: "missing",
          }),
        ]);
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(NutritionZeroCoercionError);
      expect(error).toMatchObject({ code: "NUTRITION_ZERO_COERCION" });
    }
    expect(() =>
      assertNoZeroCoercion([
        field({ amount: 0, flags: [], status: "confirmed" }),
      ]),
    ).not.toThrow();
  });

  it("enforces configurable p95, memory, and timeout budgets", () => {
    expect(
      validateNutritionAcceptance(
        {
          workerP95Ms: 120,
          uiP95Ms: 80,
          peakMemoryMb: 256,
          timeoutMs: 1000,
        },
        { workerP95Ms: 100, uiP95Ms: 100, peakMemoryMb: 512, timeoutMs: 2000 },
      ),
    ).toEqual(["workerP95Ms exceeded budget (120 > 100)."]);
  });

  it("diffs field outcomes, attribution, and winning preprocessing variant", () => {
    expect(
      diffNutritionRuns(
        [
          {
            id: "sample",
            winningVariant: "raw",
            errorAttribution: "raw_ocr",
            fieldOutcomes: [
              { nutrientId: "protein", basisId: "per_serving", outcome: "fn" },
            ],
          },
        ],
        [
          {
            id: "sample",
            winningVariant: "contrast",
            errorAttribution: "parser_layout",
            fieldOutcomes: [
              { nutrientId: "protein", basisId: "per_serving", outcome: "tp" },
            ],
          },
        ],
      ),
    ).toEqual({
      flippedFields: [
        {
          id: "sample",
          nutrientId: "protein",
          basisId: "per_serving",
          from: "fn",
          to: "tp",
        },
      ],
      attributionShifts: [
        {
          id: "sample",
          from: "raw_ocr",
          to: "parser_layout",
          fromOcrEngineVersion: null,
          toOcrEngineVersion: null,
          fromRulesetVersion: null,
          toRulesetVersion: null,
        },
      ],
      winningVariantChanges: [
        { id: "sample", from: "raw", to: "contrast" },
      ],
    });
  });

  it("labels raw OCR and parser outcomes separately and supports regional profiles", () => {
    const outcomes = getNutritionFieldOutcomes(
      [field({ nutrientId: "protein", observedAmount: 4, unit: "g" })],
      [{ nutrientId: "protein", basisId: "per_serving", value: 5, unit: "g" }],
    );
    expect(outcomes[0]?.outcome).toBe("fp_fn");
    expect(
      classifyNutritionErrorAttribution({
        characterErrorRate: 0.2,
        wordErrorRate: 0.1,
        hasExpectedText: true,
        hasParserSignal: false,
      }),
    ).toBe("raw_ocr");
    expect(
      classifyNutritionErrorAttribution({
        characterErrorRate: 0,
        wordErrorRate: 0,
        hasExpectedText: true,
        hasParserSignal: true,
      }),
    ).toBe("parser_layout");
    expect(
      classifyNutritionErrorAttribution({
        characterErrorRate: 0.2,
        wordErrorRate: 0.1,
        hasExpectedText: true,
        hasParserSignal: true,
      }),
    ).toBe("ocr_and_parser_layout");
    const originalRules = JSON.stringify(getRuleset("1.0.0"));
    expect(Object.isFrozen(getRuleset("1.0.0"))).toBe(true);
    const profile = verifyRegionalConsistency(
      [field({ nutrientId: "sodium", unit: "g" })],
      "eg_gso",
    );
    expect(profile).toMatchObject({
      profile: "eg_gso",
      rulesetVersion: "1.0.0+eg_gso",
      findings: [
        { nutrientId: "sodium", expectedUnit: "mg", observedUnit: "g" },
      ],
    });
    expect(JSON.stringify(getRuleset("1.0.0"))).toBe(originalRules);
  });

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
    const png = pngWithMetadata();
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
    const cleanCrop = new TextDecoder().decode(files["crop.png"]);
    expect(cleanCrop).not.toContain("GPS");
    expect(cleanCrop).not.toContain("eXIf");
    expect(cleanCrop).toContain("IDAT");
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
    ).rejects.toThrow("PNG");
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
    expect(
      evaluateNutritionFields({
        fields: [field({ nutrientId: "protein", observedAmount: 5, unit: "g" })],
        groundTruth: [
          {
            nutrientId: "protein",
            basisId: "per_serving",
            value: 5,
            unit: "g",
          },
        ],
      }).manualEditRate,
    ).toBeNull();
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
