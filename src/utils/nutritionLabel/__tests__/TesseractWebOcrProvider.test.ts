import {
  resetFeatureFlagOverrides,
  setFeatureFlagOverrides,
} from "@/src/components/shared/featureFlags";
import { createTesseractWebOcrProvider } from "../ocr/TesseractWebOcrProvider.web";

const workerListeners = new Map<string, (event: unknown) => void>();
const mockWorker = {
  recognize: jest.fn(),
  terminate: jest.fn(async () => undefined),
  worker: {
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      workerListeners.set(type, listener);
    },
    removeEventListener: (type: string) => {
      workerListeners.delete(type);
    },
  },
};
const mockCreateWorker = jest.fn(async (..._args: unknown[]) => mockWorker);

jest.mock("tesseract.js", () => {
  const api = {
    createWorker: (...args: unknown[]) => mockCreateWorker(...(args as [])),
    OEM: { LSTM_ONLY: 1 },
  };
  return { __esModule: true, default: api, ...api };
});

const assets = {
  workerUri: "/vendor/tesseract/worker.min.js",
  coreUri: "/vendor/tesseract/tesseract-core.wasm.js",
  languageDataUri: "/vendor/tesseract/langs",
};

const createMappedRecognitionPayload = () => ({
  data: {
    text: "Nutrition Facts",
    blocks: [
      {
        paragraphs: [
          {
            lines: [
              {
                text: "   ",
                bbox: { x0: 0, y0: 0, x1: 10, y1: 10 },
                confidence: 100,
                words: [],
              },
              {
                text: "invalid-width",
                bbox: { x0: 10, y0: 0, x1: 10, y1: 10 },
                confidence: 100,
                words: [],
              },
              {
                text: "invalid-height",
                bbox: { x0: 0, y0: 10, x1: 10, y1: 5 },
                confidence: 100,
                words: [],
              },
              {
                text: "Nutrition Facts",
                bbox: { x0: 10, y0: 20, x1: 110, y1: 40 },
                confidence: 150,
                words: [
                  {
                    text: "Nutrition",
                    bbox: { x0: 10, y0: 20, x1: 60, y1: 40 },
                    confidence: -5,
                  },
                  {
                    text: "Facts",
                    bbox: { x0: 70, y0: 20, x1: 110, y1: 40 },
                    confidence: 50,
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
});

const originalWindow = globalThis.window;
const originalCaches = globalThis.caches;
const originalFetch = globalThis.fetch;
const originalCreateImageBitmap = globalThis.createImageBitmap;

const setGlobal = (key: string, value: unknown) => {
  Object.defineProperty(globalThis, key, { configurable: true, value });
};

const createCacheMock = (overrides?: Partial<Record<string, jest.Mock>>) => ({
  match: jest.fn(async () => ({ cached: true })),
  put: jest.fn(async () => undefined),
  ...overrides,
});

let cacheMock: ReturnType<typeof createCacheMock>;
let bitmapClose: jest.Mock;


const startPendingFaultRecognition = async (
  provider: Awaited<ReturnType<typeof createTesseractWebOcrProvider>>,
  photo: string,
  expectedRecognitions: number,
): Promise<{ pending: Promise<unknown> }> => {
  mockWorker.recognize.mockImplementationOnce(
    () => new Promise(() => undefined),
  );
  const pending = provider.recognize(photo);
  await waitForRecognitions(expectedRecognitions);
  return { pending };
};

const emitFirstWorkerMIdFault = (): void => {
  const options = mockCreateWorker.mock.calls[0]?.[2] as {
    errorHandler?: (data: unknown) => void;
  };
  expect(options.errorHandler).toBeInstanceOf(Function);
  expect(() =>
    options.errorHandler?.({ message: "Memory allocation failed." }),
  ).not.toThrow();
  options.errorHandler?.({
    name: "TypeError",
    message: "TypeError: Cannot read properties of undefined (reading 'M_ID')",
  });
};

const expectRecoveredAfterFirstFault = (
  provider: Awaited<ReturnType<typeof createTesseractWebOcrProvider>>,
): void => {
  expect(provider.getEngineState()).toMatchObject({
    circuitOpen: false,
    workerFaultCount: 1,
    reinitUsed: true,
  });
  mockWorker.recognize.mockResolvedValueOnce({
    data: { text: "ok", blocks: [] },
  });
};

const emitWorkerMessageErrorFault = (): void => {
  const listener = workerListeners.get("messageerror");
  expect(listener).toBeInstanceOf(Function);
  listener?.({});
};

const expectResetRecovery = async (
  provider: Awaited<ReturnType<typeof createTesseractWebOcrProvider>>,
): Promise<void> => {
  await provider.resetEngine();
  mockWorker.recognize.mockResolvedValueOnce({
    data: { text: "recovered", blocks: [] },
  });
  await expect(provider.recognize("blob:worker-four")).resolves.toMatchObject({
    text: "recovered",
  });
  expect(mockCreateWorker).toHaveBeenCalledTimes(3);
  expect(provider.getEngineState()).toMatchObject({
    circuitOpen: false,
    workerFaultCount: 0,
  });
};

const flushMicrotasks = async (): Promise<void> => {
  await new Promise<void>((resolve) => setImmediate(resolve));
};

const waitForRecognitions = async (count: number): Promise<void> => {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (mockWorker.recognize.mock.calls.length >= count) return;
    await flushMicrotasks();
  }
};

beforeEach(() => {
  jest.clearAllMocks();
  workerListeners.clear();
  setFeatureFlagOverrides({ nutritionLabelLabEnabled: true });
  setGlobal("window", {
    location: {
      href: "https://app.example/nutrition-label/index.html",
      origin: "https://app.example",
    },
  });
  cacheMock = createCacheMock();
  setGlobal("caches", {
    open: jest.fn(async () => cacheMock),
  });
  bitmapClose = jest.fn();
  setGlobal(
    "createImageBitmap",
    jest.fn(async () => ({ width: 640, height: 480, close: bitmapClose })),
  );
  setGlobal(
    "fetch",
    jest.fn(async () => ({
      ok: true,
      status: 200,
      clone: () => ({ cloned: true }),
      body: { cancel: jest.fn(async () => undefined) },
      blob: async () => new Blob(["image"]),
    })),
  );
});

afterEach(() => {
  resetFeatureFlagOverrides();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: originalWindow,
  });
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: originalCaches,
  });
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    value: originalFetch,
  });
  Object.defineProperty(globalThis, "createImageBitmap", {
    configurable: true,
    value: originalCreateImageBitmap,
  });
});

describe("TesseractWebOcrProvider", () => {
  it("refuses creation when the lab kill switch is off", async () => {
    setFeatureFlagOverrides({ nutritionLabelLabEnabled: false });
    await expect(createTesseractWebOcrProvider(assets)).rejects.toMatchObject({
      code: "ocr_unavailable",
    });
    expect(mockCreateWorker).not.toHaveBeenCalled();
  });

  it("rejects cross-origin assets before touching caches or fetching", async () => {
    await expect(
      createTesseractWebOcrProvider({
        ...assets,
        workerUri: "https://cdn.attacker.test/worker.min.js",
      }),
    ).rejects.toThrow(
      "Offline OCR assets must be served from this application origin.",
    );
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it("rejects creation when browser caching is unavailable", async () => {
    setGlobal("caches", undefined);
    await expect(createTesseractWebOcrProvider(assets)).rejects.toMatchObject({
      code: "ocr_unavailable",
      message: "Local offline OCR caching is unavailable in this browser.",
    });
  });

  it("serves all worker assets from cache and builds same-origin worker options", async () => {
    const provider = await createTesseractWebOcrProvider(assets);
    expect(provider.capabilities).toMatchObject({
      supportsArabic: true,
      supportsEnglish: true,
      hasBoundingBoxes: true,
    });
    expect(cacheMock.match).toHaveBeenCalledTimes(5);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(cacheMock.put).not.toHaveBeenCalled();

    mockWorker.recognize.mockResolvedValueOnce({ data: { text: "ok" } });
    await provider.recognize("blob:label-photo");
    expect(mockCreateWorker).toHaveBeenCalledWith(
      "ara+eng",
      1,
      expect.objectContaining({
        workerPath: "https://app.example/vendor/tesseract/worker.min.js",
        corePath:
          "https://app.example/vendor/tesseract/tesseract-core.wasm.js",
        langPath: "https://app.example/vendor/tesseract/langs/4.0.0_best_int",
        gzip: true,
        cacheMethod: "write",
        workerBlobURL: false,
      }),
    );
    await provider.dispose();
  });

  it("downloads, clones, caches, and cancels uncached assets and accepts a trailing slash", async () => {
    cacheMock = createCacheMock({
      match: jest.fn(async () => undefined),
    });
    const cancel = jest.fn(async () => undefined);
    const clone = jest.fn(() => ({ cloned: true }));
    setGlobal(
      "fetch",
      jest.fn(async () => ({
        ok: true,
        status: 200,
        clone,
        body: { cancel },
        blob: async () => new Blob(["image"]),
      })),
    );

    const provider = await createTesseractWebOcrProvider({
      ...assets,
      languageDataUri: "/vendor/tesseract/langs/",
    });
    expect(globalThis.fetch).toHaveBeenCalledTimes(5);
    expect(cacheMock.put).toHaveBeenCalledTimes(5);
    expect(clone).toHaveBeenCalledTimes(5);
    expect(cancel).toHaveBeenCalledTimes(5);
    const urls = (globalThis.fetch as jest.Mock).mock.calls.map(
      ([url]) => url as string,
    );
    expect(urls).toEqual(
      expect.arrayContaining([
        "https://app.example/vendor/tesseract/worker.min.js",
        "https://app.example/vendor/tesseract/tesseract-core.wasm",
        "https://app.example/vendor/tesseract/langs/4.0.0_best_int/eng.traineddata.gz",
        "https://app.example/vendor/tesseract/langs/4.0.0_best_int/ara.traineddata.gz",
      ]),
    );
    await provider.dispose();
  });

  it("fails clearly when a local asset download is not ok", async () => {
    cacheMock = createCacheMock({
      match: jest.fn(async (url: string) =>
        url.includes("ara.traineddata") ? undefined : { cached: true },
      ),
    });
    setGlobal(
      "fetch",
      jest.fn(async () => ({
        ok: false,
        status: 404,
        clone: () => ({ cloned: true }),
        body: { cancel: jest.fn() },
      })),
    );
    await expect(
      createTesseractWebOcrProvider({
        ...assets,
        languageDataUri: assets.languageDataUri,
      }),
    ).rejects.toMatchObject({
      code: "ocr_unavailable",
      message:
        "Local OCR asset is unavailable: /vendor/tesseract/langs/4.0.0_best_int/ara.traineddata.gz",
    });
  });

  it("maps OCR lines, bounds, token confidence, and bitmap lifecycle", async () => {
    cacheMock = createCacheMock();
    const provider = await createTesseractWebOcrProvider(assets);
    mockWorker.recognize.mockResolvedValueOnce(
      createMappedRecognitionPayload(),
    );
    try {
      const read = await provider.recognize("blob:label-photo");
      expect(read).toMatchObject({
        text: "Nutrition Facts",
        imageWidth: 640,
        imageHeight: 480,
        engineVersion: provider.version,
      });
      expect(read.lines).toEqual([
        {
          text: "Nutrition Facts",
          bounds: { x: 10, y: 20, width: 100, height: 20 },
          confidence: 1,
          tokens: [
            {
              text: "Nutrition",
              bounds: { x: 10, y: 20, width: 50, height: 20 },
              confidence: 0,
            },
            {
              text: "Facts",
              bounds: { x: 70, y: 20, width: 40, height: 20 },
              confidence: 0.5,
            },
          ],
        },
      ]);
      expect(bitmapClose).toHaveBeenCalledTimes(1);

      mockWorker.recognize.mockResolvedValueOnce({ data: { text: "plain" } });
      const withoutBlocks = await provider.recognize("blob:second");
      expect(withoutBlocks.lines).toEqual([]);
      expect(bitmapClose).toHaveBeenCalledTimes(2);
    } finally {
      await provider.dispose();
    }
  });

  it("enforces one sorted language worker and recovers the queue after failures", async () => {
    const provider = await createTesseractWebOcrProvider(assets);
    const data = { text: "ok", blocks: [] };
    mockWorker.recognize
      .mockRejectedValueOnce(new Error("Memory allocation failed."))
      .mockRejectedValueOnce("plain allocation failure")
      .mockResolvedValueOnce({ data });
    try {
      await expect(
        provider.recognize("blob:one", undefined, ["eng", "ara", "eng"]),
      ).rejects.toMatchObject({
        code: "worker_oom",
        message: "Memory allocation failed.",
      });
      await expect(
        provider.recognize("blob:two", undefined, ["eng", "ara", "eng"]),
      ).rejects.toMatchObject({
        code: "worker_oom",
        message: "plain allocation failure",
      });
      await expect(
        provider.recognize("blob:three", undefined, ["ara", "eng"]),
      ).resolves.toMatchObject({ text: "ok" });
      expect(mockCreateWorker).toHaveBeenCalledTimes(1);
      expect(mockCreateWorker.mock.calls[0]?.[0]).toBe("ara+eng");

      await expect(
        provider.recognize("blob:four", undefined, []),
      ).rejects.toMatchObject({
        code: "ocr_unavailable",
        message: "At least one local OCR script must be requested.",
      });
      await expect(
        provider.recognize("blob:five", undefined, ["eng"]),
      ).rejects.toMatchObject({
        code: "ocr_unavailable",
        message:
          "An OCR provider session can use only one sequential language worker.",
      });
      expect(mockCreateWorker).toHaveBeenCalledTimes(1);
    } finally {
      await provider.dispose();
    }
  });

  it("checks the kill switch per recognition and stops after disposal", async () => {
    const provider = await createTesseractWebOcrProvider(assets);
    mockWorker.recognize.mockResolvedValueOnce({ data: { text: "ok" } });
    await provider.recognize("blob:before");
    expect(mockCreateWorker).toHaveBeenCalledTimes(1);

    setFeatureFlagOverrides({ nutritionLabelLabEnabled: false });
    await expect(provider.recognize("blob:photo")).rejects.toMatchObject({
      code: "ocr_unavailable",
      message: "Nutrition-label lab mode is disabled.",
    });
    expect(mockWorker.recognize).toHaveBeenCalledTimes(1);

    setFeatureFlagOverrides({ nutritionLabelLabEnabled: true });
    await provider.dispose();
    await provider.dispose();
    expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
    await expect(provider.recognize("blob:after")).rejects.toMatchObject({
      code: "ocr_unavailable",
      message: "The local OCR worker has been disposed.",
    });
  });

  it("reinitializes once after an M_ID worker fault, trips the circuit on recurrence, and resets", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      const provider = await createTesseractWebOcrProvider(assets);
      const first = await startPendingFaultRecognition(
        provider,
        "blob:worker-one",
        1,
      );
      emitFirstWorkerMIdFault();
      await expect(first.pending).rejects.toMatchObject({
        code: "ocr_engine_failure",
        fatal: true,
        circuitOpen: false,
        originalErrorName: "TypeError",
      });
      expect(mockWorker.terminate).toHaveBeenCalledTimes(1);
      expectRecoveredAfterFirstFault(provider);

      await expect(provider.recognize("blob:worker-two")).resolves.toMatchObject({
        text: "ok",
      });
      expect(mockCreateWorker).toHaveBeenCalledTimes(2);

      const third = await startPendingFaultRecognition(
        provider,
        "blob:worker-three",
        3,
      );
      emitWorkerMessageErrorFault();
      await expect(third.pending).rejects.toMatchObject({
        code: "ocr_circuit_open",
        circuitOpen: true,
        fatal: true,
      });
      expect(provider.getEngineState()).toMatchObject({
        circuitOpen: true,
        workerFaultCount: 2,
      });
      await expect(provider.recognize("blob:blocked")).rejects.toMatchObject({
        code: "ocr_circuit_open",
      });
      expect(mockWorker.recognize).toHaveBeenCalledTimes(3);
      expect(mockCreateWorker).toHaveBeenCalledTimes(2);

      await expectResetRecovery(provider);
      await provider.dispose();
      await flushMicrotasks();
      expect(unhandled).toEqual([]);
    } finally {
      process.removeListener("unhandledRejection", onUnhandled);
    }
  });

  it("handles raw worker error events and keeps rejections caught during dispose", async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    try {
      const provider = await createTesseractWebOcrProvider(assets);
      mockWorker.recognize.mockImplementationOnce(
        () => new Promise(() => undefined),
      );
      const pending = provider.recognize("blob:raw-error");
      await waitForRecognitions(1);
      const errorListener = workerListeners.get("error");
      expect(errorListener).toBeInstanceOf(Function);
      errorListener?.({
        message:
          "Uncaught (in promise) TypeError: Cannot read properties of undefined (reading 'M_ID') at b (200.js:1:761)",
      });
      await expect(pending).rejects.toMatchObject({
        code: "ocr_engine_failure",
      });
      expect(provider.getEngineState().workerFaultCount).toBe(1);
      await provider.dispose();
      await flushMicrotasks();
      expect(unhandled).toEqual([]);
    } finally {
      process.removeListener("unhandledRejection", onUnhandled);
    }
  });
})
