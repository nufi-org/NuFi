import { createCropMapping, mapRectThrough } from "./coordinates";
import { getFeatureFlag } from "../../components/shared/featureFlags";
import type {
  AdvancedNutritionImageProcessor,
  ImageQualityMetrics,
  ImageRect,
  NutritionImageVariant,
  ProcessedNutritionImage,
} from "./types";

export type NutritionWorkerErrorCode = "ocr_unavailable" | "worker_oom";

export class NutritionWorkerError extends Error {
  constructor(
    readonly code: NutritionWorkerErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "NutritionWorkerError";
  }
}

interface WorkerResponse {
  requestId: number;
  error?: { code: NutritionWorkerErrorCode; message: string };
  [key: string]: unknown;
}

export class WebWorkerImageProcessor implements AdvancedNutritionImageProcessor {
  readonly type = "advanced" as const;

  private worker: Worker | undefined;
  private requestId = 0;
  private readonly pending = new Map<
    number,
    { resolve: (response: WorkerResponse) => void; reject: (error: Error) => void }
  >();
  private readonly objectUrls = new Set<string>();
  private readonly cropIds = new Map<string, string>();
  private queue: Promise<unknown> = Promise.resolve();
  private disposed = false;

  async crop(
    imageUri: string,
    region: ImageRect,
  ): Promise<ProcessedNutritionImage> {
    return this.enqueue(async () => {
      this.assertEnabled();
      const response = await this.loadImage(imageUri, region);
      const cropBlob = response.blob as Blob;
      const uri = URL.createObjectURL(cropBlob);
      this.objectUrls.add(uri);
      const width = response.width as number;
      const height = response.height as number;
      const sourceBounds = response.sourceBounds as ImageRect;
      const qualityMetrics = response.qualityMetrics as ImageQualityMetrics;
      const mapRectToSource = (bounds: ImageRect): ImageRect =>
        mapRectThrough(
          bounds,
          createCropMapping(sourceBounds, width, height),
        );
      const imageId = response.imageId as string;
      this.cropIds.set(uri, imageId);
      return {
        uri,
        width,
        height,
        sourceWidth: this.sourceWidth,
        sourceHeight: this.sourceHeight,
        sourceBounds,
        partialCrop: response.partialCrop as boolean,
        glareOccluded:
          typeof response.glareOccluded === "boolean"
            ? response.glareOccluded
            : qualityMetrics.glareRatio >= 0.02,
        glareMask: response.glareMask as ProcessedNutritionImage["glareMask"],
        qualityMetrics,
        occludedBounds: response.occludedBounds as ImageRect[],
        mapRectToSource,
      };
    });
  }

  async createVariants(
    image: ProcessedNutritionImage,
    options: Parameters<AdvancedNutritionImageProcessor["createVariants"]>[1],
  ): Promise<NutritionImageVariant[]> {
    return this.enqueue(async () => {
      this.assertEnabled();
      const imageId = this.cropIds.get(image.uri);
      if (!imageId) {
        throw new NutritionWorkerError(
          "ocr_unavailable",
          "The cropped image is no longer available in the local worker.",
        );
      }
      const response = await this.request({
        type: "variants",
        imageId,
        variantLimit: 4,
      });
      const variants = response.variants as {
        id: string;
        blob: Blob;
        width: number;
        height: number;
        pointScale: number;
      }[];
      return variants.map((variant) => {
        const uri = URL.createObjectURL(variant.blob);
        this.objectUrls.add(uri);
        return {
          ...image,
          id: variant.id,
          uri,
          width: variant.width,
          height: variant.height,
          mapRectToSource: (bounds) =>
            mapRectThrough(bounds, (point) => {
              const input = image.mapRectToSource({
                x: point.x * variant.pointScale,
                y: point.y * variant.pointScale,
                width: 0,
                height: 0,
              });
              return { x: input.x, y: input.y };
            }),
        };
      });
    });
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    this.worker?.terminate();
    this.worker = undefined;
    for (const [requestId, pending] of this.pending) {
      pending.reject(
        new NutritionWorkerError(
          "ocr_unavailable",
          `Local image worker disposed with request ${requestId} pending.`,
        ),
      );
    }
    this.pending.clear();
    this.cropIds.clear();
    for (const uri of this.objectUrls) URL.revokeObjectURL(uri);
    this.objectUrls.clear();
  }

  private sourceWidth = 0;
  private sourceHeight = 0;
  private async loadImage(
    imageUri: string,
    region: ImageRect,
  ): Promise<WorkerResponse> {
    this.assertLoadEnabled();
    const blob = await fetchLocalImageBlob(imageUri);
    let bitmap = await createBitmapFromBlob(blob);
    try {
      this.sourceWidth = bitmap.width;
      this.sourceHeight = bitmap.height;
      if (bitmap.width * bitmap.height > 48_000_000) {
        throw new NutritionWorkerError(
          "worker_oom",
          "Photo exceeds the offline worker's 48 megapixel limit.",
        );
      }
      const scale = Math.min(1, 3000 / Math.max(bitmap.width, bitmap.height));
      if (scale < 1) {
        const original = bitmap;
        bitmap = await resizeBitmap(original, scale);
        original.close();
      }
      return await this.request(
        {
          type: "crop",
          imageId: `crop-${Date.now()}-${this.requestId + 1}`,
          bitmap,
          originalWidth: this.sourceWidth,
          originalHeight: this.sourceHeight,
          region,
        },
        [bitmap],
      );
    } finally {
      bitmap.close();
    }
  }

  private assertLoadEnabled(): void {
    if (!getFeatureFlag("nutritionLabelLabEnabled")) {
      throw new NutritionWorkerError(
        "ocr_unavailable",
        "Nutrition-label lab mode is disabled.",
      );
    }
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.queue.then(operation, operation);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private request(
    message: Record<string, unknown>,
    transfer: Transferable[] = [],
  ): Promise<WorkerResponse> {
    if (this.disposed) {
      return Promise.reject(
        new NutritionWorkerError("ocr_unavailable", "Local image worker is closed."),
      );
    }
    try {
      this.worker ??= this.createWorker();
      const requestId = ++this.requestId;
      return new Promise((resolve, reject) => {
        this.pending.set(requestId, { resolve, reject });
        this.worker!.postMessage({ ...message, requestId }, transfer);
      });
    } catch (error) {
      return Promise.reject(
        new NutritionWorkerError(
          isMemoryError(error) ? "worker_oom" : "ocr_unavailable",
          errorMessage(error),
        ),
      );
    }
  }

  private createWorker(): Worker {
    if (
      typeof Worker === "undefined" ||
      typeof OffscreenCanvas === "undefined"
    ) {
      throw new NutritionWorkerError(
        "ocr_unavailable",
        "This browser does not support offline image workers.",
      );
    }
    const worker = new Worker("/nutrition-ocr/image-processing-worker.js");
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      const pending = this.pending.get(data.requestId);
      if (!pending) return;
      this.pending.delete(data.requestId);
      if (data.error) {
        pending.reject(new NutritionWorkerError(data.error.code, data.error.message));
      } else {
        pending.resolve(data);
      }
    };
    worker.onerror = (event) => {
      const error = new NutritionWorkerError(
        /memory|allocation/i.test(event.message) ? "worker_oom" : "ocr_unavailable",
        event.message || "The local image worker stopped unexpectedly.",
      );
      for (const pending of this.pending.values()) pending.reject(error);
      this.pending.clear();
      worker.terminate();
      this.worker = undefined;
    };
    worker.onmessageerror = () => {
      const error = new NutritionWorkerError(
        "worker_oom",
        "The local image worker could not transfer image data.",
      );
      for (const pending of this.pending.values()) pending.reject(error);
      this.pending.clear();
      worker.terminate();
      this.worker = undefined;
    };
    return worker;
  }

  private assertEnabled(): void {
    if (this.disposed) {
      throw new NutritionWorkerError("ocr_unavailable", "Local image worker is closed.");
    }
    if (!getFeatureFlag("nutritionLabelLabEnabled")) {
      throw new NutritionWorkerError(
        "ocr_unavailable",
        "Nutrition-label lab mode is disabled.",
      );
    }
  }
}

const isMemoryError = (error: unknown): boolean =>
  error instanceof RangeError ||
  /memory|allocation/i.test(errorMessage(error));

const toWorkerError = (error: unknown): NutritionWorkerError =>
  new NutritionWorkerError(
    isMemoryError(error) ? "worker_oom" : "ocr_unavailable",
    errorMessage(error),
  );

const fetchImageResponse = async (imageUri: string): Promise<Response> => {
  try {
    return await fetch(imageUri);
  } catch (error) {
    throw new NutritionWorkerError("ocr_unavailable", errorMessage(error));
  }
};

const readResponseBlob = async (response: Response): Promise<Blob> => {
  try {
    const blob = await response.blob();
    if (blob.size > 25 * 1024 * 1024) {
      throw new NutritionWorkerError(
        "worker_oom",
        "Photo exceeds the offline worker's 25 MB input limit.",
      );
    }
    return blob;
  } catch (error) {
    if (error instanceof NutritionWorkerError) throw error;
    throw toWorkerError(error);
  }
};

const fetchLocalImageBlob = async (imageUri: string): Promise<Blob> => {
  const response = await fetchImageResponse(imageUri);
  if (!response.ok) {
    throw new NutritionWorkerError(
      "ocr_unavailable",
      `Unable to read local photo (${response.status}).`,
    );
  }
  return readResponseBlob(response);
};

const createBitmapFromBlob = async (blob: Blob): Promise<ImageBitmap> => {
  try {
    return await createImageBitmap(blob);
  } catch (error) {
    throw toWorkerError(error);
  }
};

const resizeBitmap = async (
  original: ImageBitmap,
  scale: number,
): Promise<ImageBitmap> => {
  try {
    return await createImageBitmap(original, {
      resizeWidth: Math.max(1, Math.round(original.width * scale)),
      resizeHeight: Math.max(1, Math.round(original.height * scale)),
      resizeQuality: "high",
    });
  } catch (error) {
    throw toWorkerError(error);
  }
};

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

