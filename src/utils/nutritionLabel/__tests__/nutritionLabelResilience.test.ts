import {
  NutritionLabAbortedError,
  NutritionLabCaptureQualityError,
  NutritionLabEngineFailure,
  NutritionWorkerError,
  classifyNutritionLabError,
  isFatalWorkerFaultMessage,
  sanitizeDiagnosticText,
} from "../errors";
import {
  evaluateNutritionPreflight,
  measureImagePreflight,
} from "../preflight";
import {
  stabilizeNutritionRead,
  stabilizeNutritionReadRecoverably,
} from "../capture";
import {
  createBudgetedOcrEngine,
} from "../ocrBudget";
import {
  NutritionLabRunController,
} from "../labRunController";
import {
  resolveFieldConfidenceState,
  summarizeFieldConfidence,
} from "../review";
import {
  createManualNutritionLabRecord,
} from "../labSessions";
import {
  buildNutritionFailureReplayBundle,
  buildNutritionReplayBundle,
} from "../replayBundle";
import {
  runNutritionLabelScan,
} from "../engine";
import {
  createImageProcessor,
  createOcr,
  field,
  nutritionRead,
  pngWithMetadata,
  standardLines,
  textLine,
} from "../__fixtures__/nutritionLabelTestHelpers";
import { unzipSync } from "fflate";

const context = {
  sessionId: "session-1",
  runId: "run-1",
  frameDimensions: { width: 640, height: 480 },
  cropBounds: { x: 89, y: 365, width: 461, height: 57 },
};


const createReplayRecord = async () => {
  const result = await runNutritionLabelScan({
    imageUri: "local.jpg",
    ocr: createOcr(async () => nutritionRead(standardLines())),
    imageProcessor: createImageProcessor([{ id: "raw", uri: "crop-uri" }]),
    scan: {
      region: { x: 0, y: 0, width: 400, height: 500 },
      budget: "capture",
      minimumConfidence: 0.6,
    },
    parse: { locale: "en" },
  });
  return {
    sessionId: "session-1",
    frameId: "frame-1",
    runId: "run-1",
    createdAt: 123,
    originalDimensions: { width: 640, height: 480 },
    region: context.cropBounds,
    stable: true,
    stabilizationReads: 2,
    cropRef: "crop-uri",
    result: {
      ...result,
      diagnostics: {
        ...result.diagnostics,
        cropUri: "crop-uri",
        candidateUris: [{ variant: "raw", uri: "crop-uri" }],
      },
      engineFailure: {
        category: "OCR_ENGINE_FAILURE" as const,
        code: "ocr_engine_failure",
        errorName: "TypeError",
        message:
          "Cannot read properties of undefined (reading 'M_ID') blob:ephemeral/photo?token=secret",
        stage: "ocr",
        sessionId: "session-1",
        runId: "run-1",
        frameDimensions: { width: 640, height: 480 },
        cropBounds: context.cropBounds,
        circuitOpen: true,
      },
    },
  };
};

const flush = () => new Promise<void>((resolve) => setImmediate(resolve));

describe("nutrition label preflight and field confidence", () => {
  it("separates dimension, contrast, and clipped-glare preflight issues", () => {
    expect(
      evaluateNutritionPreflight({
        frame: { width: 32, height: 32 },
        crop: { x: 0, y: 0, width: 16, height: 16 },
      }),
    ).toMatchObject({ ok: false, issues: ["dimensions"] });
    expect(
      evaluateNutritionPreflight({
        frame: { width: 640, height: 480 },
        crop: { x: 89, y: 365, width: 461, height: 57 },
        contrast: 8,
        clippedGlareRatio: 0.6,
      }),
    ).toMatchObject({
      ok: false,
      issues: ["contrast", "clipped_glare"],
    });
    expect(
      evaluateNutritionPreflight({
        frame: { width: 640, height: 480 },
        crop: { x: 89, y: 365, width: 461, height: 57 },
        contrast: 64,
        clippedGlareRatio: 0.05,
      }),
    ).toMatchObject({ ok: true, issues: [] });
  });

  it("measures contrast and ignores paper-white background glare only with dark ink", () => {
    const width = 20;
    const height = 20;
    const data = new Uint8ClampedArray(width * height * 4).fill(255);
    for (let index = 0; index < 20; index += 1) {
      const offset = index * 4;
      data[offset] = 10;
      data[offset + 1] = 10;
      data[offset + 2] = 10;
    }
    const paper = measureImagePreflight({ width, height, data });
    expect(paper.clippedGlareRatio).toBe(0);
    expect(paper.contrast).toBeGreaterThan(18);

    const glare = measureImagePreflight({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4).fill(255),
    });
    expect(glare.clippedGlareRatio).toBeGreaterThan(0.35);
  });

  it("classifies per-field confidence as verified, needs review, or empty", () => {
    const verified = field({ status: "confirmed", amount: 500 });
    const needsReview = field({ flags: ["glare_occluded"] });
    const lowConfidence = field({
      provenance: [{ ...field().provenance[0]!, confidence: 0.2 }],
      flags: [],
    });
    const empty = field({
      observedAmount: null,
      amount: null,
      status: "missing",
      flags: ["missing"],
    });
    expect(resolveFieldConfidenceState(verified)).toBe("verified");
    expect(resolveFieldConfidenceState(needsReview)).toBe("needs_review");
    expect(resolveFieldConfidenceState(lowConfidence)).toBe("needs_review");
    expect(resolveFieldConfidenceState(empty)).toBe("empty");
    expect(
      summarizeFieldConfidence([verified, needsReview, lowConfidence, empty]),
    ).toEqual({ verified: 1, needsReview: 2, empty: 1 });
  });

  it("creates an editable manual record with all ruleset nutrients missing", () => {
    const record = createManualNutritionLabRecord({
      sessionId: "session-1",
      frameId: "manual-1",
      originalDimensions: { width: 640, height: 480 },
      region: { x: 89, y: 365, width: 461, height: 57 },
      runId: "run-1",
    });
    expect(record.result.engineVersion).toBe("manual-entry");
    expect(record.result.selectedVariant).toBe("manual_entry");
    expect(record.result.fields.length).toBeGreaterThan(5);
    expect(
      record.result.fields.every(
        (entry) => entry.status === "missing" && entry.observedAmount === null,
      ),
    ).toBe(true);
  });
});

describe("nutrition label error taxonomy and capture recovery", () => {
  it("keeps fatal M_ID worker faults distinct from capture quality warnings", () => {
    expect(
      isFatalWorkerFaultMessage(
        "TypeError: Cannot read properties of undefined (reading 'M_ID')",
      ),
    ).toBe(true);
    expect(isFatalWorkerFaultMessage("Memory allocation failed.")).toBe(false);
    const quality = classifyNutritionLabError(
      new NutritionLabCaptureQualityError("glare", {
        issues: ["clipped_glare"],
        context,
      }),
    );
    expect(quality).toMatchObject({
      category: "CAPTURE_QUALITY_WARNING",
      code: "capture_quality_gate",
      qualityIssues: ["clipped_glare"],
      stage: "preflight",
    });
    const fatal = classifyNutritionLabError(
      new NutritionWorkerError(
        "ocr_engine_failure",
        "Cannot read properties of undefined (reading 'M_ID') at blob:local/photo",
        { errorName: "TypeError", stage: "ocr", fatal: true },
      ),
      { ...context, stage: "ocr" },
    );
    expect(fatal).toMatchObject({
      category: "OCR_ENGINE_FAILURE",
      code: "ocr_engine_failure",
      errorName: "TypeError",
      stage: "ocr",
      sessionId: "session-1",
      runId: "run-1",
    });
    expect(fatal.message).toContain("blob:[redacted]");
    expect(sanitizeDiagnosticText("data:image/png;base64,abc?token=secret")).not.toContain(
      "secret",
    );
  });

  it("redacts credentials, paths, tokens, and emails from diagnostics", () => {
    const raw = [
      "Authorization: Bearer top-secret-token",
      "jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature",
      "GET https://example.test/upload?access_token=abc123&password=hunter2",
      "file:///private/var/mobile/photo.png",
      "C:\\Users\\person\\secret.png",
      "/home/person/project/label.jpg",
      "owner person@example.com",
    ].join(" | ");
    const sanitized = sanitizeDiagnosticText(raw);
    expect(sanitized).toContain("Bearer [redacted]");
    expect(sanitized).toContain("[token]");
    expect(sanitized).toContain("access_token=[redacted]");
    expect(sanitized).toContain("password=[redacted]");
    expect(sanitized).toContain("[file]:[redacted]");
    expect(sanitized).toContain("[path]");
    expect(sanitized).toContain("[email]");
    expect(sanitized).not.toContain("top-secret-token");
    expect(sanitized).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(sanitized).not.toContain("abc123");
    expect(sanitized).not.toContain("hunter2");
    expect(sanitized).not.toContain("person@example.com");
    expect(sanitized).not.toMatch(/C:\\Users|\/home\/person/);
  });

  it("preserves the initial read when a later stabilization read crashes", async () => {
    const initial = nutritionRead([textLine("Protein 5 g", 10)]);
    const recoverable = await stabilizeNutritionReadRecoverably(
      initial,
      async () => {
        throw new Error("M_ID");
      },
    );
    expect(recoverable.stable).toBe(false);
    expect(recoverable.reads).toBe(1);
    expect(recoverable.failure).toBeInstanceOf(Error);
    await expect(
      stabilizeNutritionRead(initial, async () => {
        throw new Error("M_ID");
      }),
    ).rejects.toThrow("M_ID");
  });

  it("stops candidate passes on fatal worker faults and keeps a partial result", async () => {
    const calls: string[] = [];
    const fatal = new NutritionWorkerError(
      "ocr_engine_failure",
      "Cannot read properties of undefined (reading 'M_ID')",
      { errorName: "TypeError", stage: "ocr", fatal: true },
    );
    const ocr = createOcr(async (uri) => {
      calls.push(uri);
      if (uri === "variant-2") throw fatal;
      return nutritionRead(standardLines());
    });
    const result = await runNutritionLabelScan({
      imageUri: "local.jpg",
      ocr,
      imageProcessor: createImageProcessor([
        { id: "raw", uri: "variant-1" },
        { id: "contrast", uri: "variant-2" },
        { id: "threshold", uri: "variant-3" },
        { id: "invert", uri: "variant-4" },
      ]),
      scan: {
        region: { x: 0, y: 0, width: 400, height: 500 },
        budget: "capture",
        minimumConfidence: 0.6,
      },
      parse: { locale: "en" },
    });
    expect(calls).toEqual(["variant-1", "variant-2"]);
    expect(result.selectedVariant).toBe("raw");
    expect(result.engineFailure).toMatchObject({
      category: "OCR_ENGINE_FAILURE",
      code: "ocr_engine_failure",
      errorName: "TypeError",
    });
  });
});

describe("nutrition label budgets and serialized controller", () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it("times out an OCR call, caps total calls, and aborts without unhandled rejections", async () => {
    jest.useFakeTimers();
    const terminal = createOcr(() => new Promise(() => undefined));
    const timed = createBudgetedOcrEngine(terminal, { perCallTimeoutMs: 50 });
    const timeoutAssertion = expect(
      timed.recognize("blob:timeout"),
    ).rejects.toMatchObject({ code: "ocr_timeout" });
    await jest.advanceTimersByTimeAsync(50);
    await timeoutAssertion;

    const counter = jest.fn(async () => nutritionRead(standardLines()));
    const capped = createBudgetedOcrEngine(createOcr(counter), { maxCalls: 2 });
    await capped.recognize("blob:one");
    await capped.recognize("blob:two");
    await expect(capped.recognize("blob:three")).rejects.toMatchObject({
      code: "ocr_budget_exceeded",
    });
    expect(counter).toHaveBeenCalledTimes(2);

    const abortController = new AbortController();
    const abortedEngine = createBudgetedOcrEngine(terminal, {
      signal: abortController.signal,
    });
    const aborted = abortedEngine.recognize("blob:abort");
    const abortedAssertion = expect(aborted).rejects.toBeInstanceOf(
      NutritionLabAbortedError,
    );
    abortController.abort();
    await abortedAssertion;
  });

  it("serializes runs, bounds the queue, and aborts stale run ids", async () => {
    const controller = new NutritionLabRunController({
      perRunTimeoutMs: 5000,
      maxPendingRuns: 2,
    });
    const events: string[] = [];
    let releaseFirst: (() => void) | undefined;
    const first = controller.run("run-a", async (runContext) => {
      events.push("start-a");
      await new Promise<void>((resolve, reject) => {
        releaseFirst = resolve;
        runContext.signal.addEventListener("abort", () =>
          reject(new NutritionLabAbortedError()),
        );
      });
      events.push("end-a");
      return "a";
    });
    const second = controller.run("run-b", async () => {
      events.push("start-b");
      return "b";
    });
    await expect(
      controller.run("run-c", async () => "c"),
    ).rejects.toMatchObject({ code: "ocr_budget_exceeded" });
    await flush();
    expect(events).toEqual(["start-a"]);
    releaseFirst?.();
    await expect(first).resolves.toBe("a");
    await expect(second).resolves.toBe("b");
    expect(events).toEqual(["start-a", "end-a", "start-b"]);

    const staleEvents: string[] = [];
    const stale = controller.run("run-stale", async (runContext) => {
      staleEvents.push("stale-start");
      await new Promise<void>((resolve, reject) => {
        runContext.signal.addEventListener("abort", () =>
          reject(new NutritionLabAbortedError()),
        );
      });
      return "stale";
    });
    const next = controller.run("run-next", async () => {
      staleEvents.push("next-start");
      return "next";
    });
    await flush();
    controller.cancel("run-stale");
    await expect(stale).rejects.toBeInstanceOf(NutritionLabAbortedError);
    await expect(next).resolves.toBe("next");
    expect(staleEvents).toEqual(["stale-start", "next-start"]);
  });

  it("times out a run at the controller boundary", async () => {
    const controller = new NutritionLabRunController({
      perRunTimeoutMs: 20,
      maxPendingRuns: 1,
    });
    await expect(
      controller.run("run-slow", async (runContext) => {
        await new Promise<void>((resolve, reject) => {
          const timer = setTimeout(resolve, 200);
          runContext.signal.addEventListener("abort", () => {
            clearTimeout(timer);
            reject(new NutritionLabAbortedError());
          });
        });
        return "late";
      }),
    ).rejects.toMatchObject({ code: "ocr_timeout" });
  });
});

describe("sanitized replay diagnostics", () => {
  it("enriches scan diagnostics without ephemeral URLs", async () => {
    const record = await createReplayRecord();
    const archive = await buildNutritionReplayBundle(
      record,
      async () => pngWithMetadata(),
      { diagnostics: record.result.engineFailure },
    );
    const files = unzipSync(archive);
    expect(Object.keys(files).sort()).toEqual([
      "crop.png",
      "glare-mask.json",
      "ground_truth.json",
      "raw-ocr.json",
      "scan.json",
      "variants/raw.png",
    ]);
    const scanText = new TextDecoder().decode(files["scan.json"]);
    expect(scanText).toContain('"errorName": "TypeError"');
    expect(scanText).toContain('"runId": "run-1"');
    expect(scanText).not.toContain("blob:ephemeral");
    expect(scanText).not.toContain("secret");
  });

  it("exports failure-only replay bundles with sanitized diagnostics", async () => {
    const record = await createReplayRecord();
    const failureBundle = buildNutritionFailureReplayBundle(
      record.result.engineFailure,
    );
    const failureFiles = unzipSync(failureBundle);
    expect(Object.keys(failureFiles).sort()).toEqual([
      "diagnostics.json",
      "ground_truth.json",
    ]);
    const diagnosticsText = new TextDecoder().decode(
      failureFiles["diagnostics.json"],
    );
    expect(diagnosticsText).toContain('"category": "OCR_ENGINE_FAILURE"');
    expect(diagnosticsText).not.toContain("blob:ephemeral");
    expect(
      new NutritionLabEngineFailure(record.result.engineFailure).category,
    ).toBe("OCR_ENGINE_FAILURE");
  });
});
