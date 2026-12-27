import {
  resetFeatureFlagOverrides,
  setFeatureFlagOverrides,
} from "../../../components/shared/featureFlags";
import {
  WebWorkerImageProcessor,
} from "../WebWorkerImageProcessor.web";
import { createTesseractWebOcrProvider } from "../ocr/TesseractWebOcrProvider.web";

const workerInstances: MockWorker[] = [];

class MockWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminated = false;
  failNextVariant = false;

  constructor() {
    workerInstances.push(this);
  }

  postMessage(message: Record<string, unknown>): void {
    queueMicrotask(() => {
      if (message.type === "variants" && this.failNextVariant) {
        this.failNextVariant = false;
        this.onmessage?.({
          data: {
            requestId: message.requestId,
            error: { code: "worker_oom", message: "Memory allocation failed." },
          },
        } as MessageEvent);
        return;
      }
      const response =
        message.type === "crop"
          ? {
              requestId: message.requestId,
              ok: true,
              imageId: message.imageId,
              width: 100,
              height: 100,
              blob: new Blob(["crop"]),
              sourceBounds: { x: 0, y: 0, width: 100, height: 100 },
              qualityMetrics: { blurScore: 25, glareRatio: 0, roiCoverage: 1 },
              partialCrop: false,
              glareMask: { width: 1, height: 1, values: [false] },
              occludedBounds: [],
            }
          : {
              requestId: message.requestId,
              ok: true,
              variants: [
                {
                  id: "raw",
                  blob: new Blob(["variant"]),
                  width: 100,
                  height: 100,
                  pointScale: 1,
                },
              ],
            };
      this.onmessage?.({ data: response } as MessageEvent);
    });
  }

  terminate(): void {
    this.terminated = true;
  }
}

const originalWorker = globalThis.Worker;
const originalCreateImageBitmap = globalThis.createImageBitmap;
const originalFetch = globalThis.fetch;
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;
let bitmapClose: jest.Mock;

beforeEach(() => {
  workerInstances.length = 0;
  bitmapClose = jest.fn();
  setFeatureFlagOverrides({ nutritionLabelLabEnabled: true });
  Object.defineProperty(globalThis, "Worker", {
    configurable: true,
    value: MockWorker as unknown as typeof Worker,
  });
  Object.defineProperty(globalThis, "OffscreenCanvas", {
    configurable: true,
    value: class {},
  });
  Object.defineProperty(globalThis, "createImageBitmap", {
    configurable: true,
    value: jest.fn(async () => ({
      width: 100,
      height: 100,
      close: bitmapClose,
    })),
  });
  globalThis.fetch = jest.fn(async () => ({
    ok: true,
    status: 200,
    blob: async () => new Blob(["photo"]),
  })) as unknown as typeof fetch;
  URL.createObjectURL = jest.fn(() => `blob:test-${Math.random()}`);
  URL.revokeObjectURL = jest.fn();
});

afterEach(() => {
  resetFeatureFlagOverrides();
  Object.defineProperty(globalThis, "Worker", {
    configurable: true,
    value: originalWorker,
  });
  Object.defineProperty(globalThis, "createImageBitmap", {
    configurable: true,
    value: originalCreateImageBitmap,
  });
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    value: originalFetch,
  });
  Object.defineProperty(globalThis, "OffscreenCanvas", {
    configurable: true,
    value: undefined,
  });
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
});

describe("Web worker image processing lifecycle", () => {
  it("reuses one sequential worker and releases it in teardown", async () => {
    const processor = new WebWorkerImageProcessor();
    const image = await processor.crop("blob:photo", {
      x: 0,
      y: 0,
      width: 100,
      height: 100,
    });
    const variants = await processor.createVariants(image, {
      includeAdvanced: true,
      includeSegmentedRowsAndCells: true,
      toggles: {
        contrast: true,
        denoise: true,
        upscale: true,
        deskew: true,
        curvature: true,
        strokeWeight: true,
        gridLines: true,
        inverted: true,
      },
    });
    expect(variants.map(({ id }) => id)).toEqual(["raw"]);
    expect(workerInstances).toHaveLength(1);
    expect(bitmapClose).toHaveBeenCalledTimes(1);

    await processor.dispose();

    expect(workerInstances[0]?.terminated).toBe(true);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith(image.uri);
  });

  it("surfaces worker memory failures instead of returning a success-shaped fallback", async () => {
    const processor = new WebWorkerImageProcessor();
    const image = await processor.crop("blob:photo", {
      x: 0,
      y: 0,
      width: 100,
      height: 100,
    });
    workerInstances[0]!.failNextVariant = true;

    await expect(
      processor.createVariants(image, {
        includeAdvanced: true,
        includeSegmentedRowsAndCells: true,
        toggles: {
          contrast: true,
          denoise: true,
          upscale: true,
          deskew: true,
          curvature: true,
          strokeWeight: true,
          gridLines: true,
          inverted: true,
        },
      }),
    ).rejects.toMatchObject({ code: "worker_oom" });
    await processor.dispose();
  });

  it("closes oversized image bitmaps in the failure path", async () => {
    Object.defineProperty(globalThis, "createImageBitmap", {
      configurable: true,
      value: jest.fn(async () => ({
        width: 7000,
        height: 7000,
        close: bitmapClose,
      })),
    });
    const processor = new WebWorkerImageProcessor();
    await expect(
      processor.crop("blob:photo", {
        x: 0,
        y: 0,
        width: 100,
        height: 100,
      }),
    ).rejects.toMatchObject({ code: "worker_oom" });
    expect(bitmapClose).toHaveBeenCalledTimes(1);
    expect(workerInstances).toHaveLength(0);
    await processor.dispose();
  });

  it("returns an explicit unavailable state when a local image cannot be read", async () => {
    globalThis.fetch = jest.fn(async () => {
      throw new Error("offline image source");
    }) as unknown as typeof fetch;
    const processor = new WebWorkerImageProcessor();
    await expect(
      processor.crop("blob:photo", {
        x: 0,
        y: 0,
        width: 100,
        height: 100,
      }),
    ).rejects.toMatchObject({ code: "ocr_unavailable" });
    expect(workerInstances).toHaveLength(0);
    await processor.dispose();
  });

  it("refuses to start while the single kill switch is off", async () => {
    setFeatureFlagOverrides({ nutritionLabelLabEnabled: false });
    const processor = new WebWorkerImageProcessor();
    await expect(
      processor.crop("blob:photo", {
        x: 0,
        y: 0,
        width: 100,
        height: 100,
      }),
    ).rejects.toMatchObject({ code: "ocr_unavailable" });
    expect(workerInstances).toHaveLength(0);
    await processor.dispose();
    await expect(
      createTesseractWebOcrProvider({
        workerUri: "/worker.js",
        coreUri: "/core.js",
        languageDataUri: "/languages",
      }),
    ).rejects.toMatchObject({ code: "ocr_unavailable" });
  });
});
