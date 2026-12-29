import Tesseract from "tesseract.js";
import { getFeatureFlag } from "../../../components/shared/featureFlags";
import {
  NutritionWorkerError,
} from "../WebWorkerImageProcessor.web";
import type {
  LocalOcrEngine,
  OcrCapabilities,
  OcrLine,
  OcrRead,
  OcrScript,
} from "../types";

export interface LocalTesseractWebAssets {
  workerUri: string;
  coreUri: string;
  languageDataUri: string;
}

const TESSDATA_VERSION = "4.0.0_best_int";
const ENGINE_VERSION = `tesseract.js/7.0.0+eng,ara/${TESSDATA_VERSION}`;

const asSameOriginPath = (path: string): URL => {
  const url = new URL(path, window.location.href);
  if (url.origin !== window.location.origin) {
    throw new Error(
      "Offline OCR assets must be served from this application origin.",
    );
  }
  return url;
};

const assertLocalAsset = async (url: URL): Promise<void> => {
  if (typeof caches === "undefined") {
    throw new Error("Local offline OCR caching is unavailable in this browser.");
  }
  const cache = await caches.open("nufi-nutrition-ocr-assets-v1");
  const cached = await cache.match(url.href);
  if (cached) return;
  const response = await fetch(url.href);
  if (!response.ok) {
    throw new Error(`Local OCR asset is unavailable: ${url.pathname}`);
  }
  await cache.put(url.href, response.clone());
  await response.body?.cancel();
};

const getLines = (page: Tesseract.Page): OcrLine[] =>
  (page.blocks ?? []).flatMap((block) =>
    block.paragraphs.flatMap((paragraph) =>
      paragraph.lines.flatMap((line) => {
        const box = line.bbox;
        if (!line.text.trim()) return [];
        if (box.x1 <= box.x0) return [];
        if (box.y1 <= box.y0) return [];
        return [
          {
            text: line.text,
            bounds: {
              x: box.x0,
              y: box.y0,
              width: box.x1 - box.x0,
              height: box.y1 - box.y0,
            },
            confidence: Math.min(1, Math.max(0, line.confidence / 100)),
            tokens: line.words.map((word) => ({
              text: word.text,
              bounds: {
                x: word.bbox.x0,
                y: word.bbox.y0,
                width: word.bbox.x1 - word.bbox.x0,
                height: word.bbox.y1 - word.bbox.y0,
              },
              confidence: Math.min(1, Math.max(0, word.confidence / 100)),
            })),
          },
        ];
      }),
    ),
  );

export class TesseractWebOcrProvider implements LocalOcrEngine {
  readonly version = ENGINE_VERSION;
  readonly capabilities: OcrCapabilities = {
    supportsArabic: true,
    supportsEnglish: true,
    hasBoundingBoxes: true,
    ocrEngineVersion: ENGINE_VERSION,
  };

  private worker: ReturnType<typeof Tesseract.createWorker> | undefined;
  private workerLanguages: string | undefined;
  private recognitionQueue: Promise<unknown> = Promise.resolve();
  private disposed = false;

  private constructor(
    private readonly workerOptions: {
      workerPath: string;
      corePath: string;
      langPath: string;
    },
  ) {}

  static async create(
    assets: LocalTesseractWebAssets,
  ): Promise<TesseractWebOcrProvider> {
    assertLabEnabled();
    const workerUri = asSameOriginPath(assets.workerUri);
    const coreUri = asSameOriginPath(assets.coreUri);
    const languageDataUri = asSameOriginPath(assets.languageDataUri);
    const languageBase = languageDataUri.href.endsWith("/")
      ? languageDataUri
      : new URL(`${languageDataUri.href}/`);
    try {
      for (const asset of [
        workerUri,
        coreUri,
        new URL(coreUri.href.replace(/\.wasm\.js$/, ".wasm")),
        new URL(`${TESSDATA_VERSION}/eng.traineddata.gz`, languageBase),
        new URL(`${TESSDATA_VERSION}/ara.traineddata.gz`, languageBase),
      ]) {
        await assertLocalAsset(asset);
      }
    } catch (error) {
      throw asOcrError(error);
    }
    return new TesseractWebOcrProvider({
      workerPath: workerUri.href,
      corePath: coreUri.href,
      langPath: new URL(
        TESSDATA_VERSION,
        `${languageDataUri.href.replace(/\/?$/, "/")}`,
      ).href,
    });
  }

  recognize(
    imageUri: string,
    _region?: { x: number; y: number; width: number; height: number },
    scripts: OcrScript[] = ["eng", "ara"],
  ): Promise<OcrRead> {
    const next = this.recognitionQueue.then(() =>
      this.recognizeSequentially(imageUri, scripts),
    );
    this.recognitionQueue = next.catch(() => undefined);
    return next;
  }

  private async recognizeSequentially(
    imageUri: string,
    scripts: OcrScript[],
  ): Promise<OcrRead> {
    try {
      assertLabEnabled();
      if (this.disposed) {
        throw new NutritionWorkerError(
          "ocr_unavailable",
          "The local OCR worker has been disposed.",
        );
      }
      const worker = await this.getWorker(scripts);
      const { data } = await worker.recognize(imageUri, {}, { blocks: true });
      const bitmap = await createImageBitmap(
        await (await fetch(imageUri)).blob(),
      );
      try {
        return {
          text: data.text,
          lines: getLines(data),
          imageWidth: bitmap.width,
          imageHeight: bitmap.height,
          engineVersion: this.version,
        };
      } finally {
        bitmap.close();
      }
    } catch (error) {
      throw asOcrError(error);
    }
  }

  async dispose(): Promise<void> {
    this.disposed = true;
    await this.recognitionQueue;
    const worker = this.worker;
    this.worker = undefined;
    this.workerLanguages = undefined;
    if (worker) await (await worker).terminate();
  }

  private getWorker(
    scripts: OcrScript[],
  ): ReturnType<typeof Tesseract.createWorker> {
    const languages = [...new Set(scripts)].sort((left, right) => left.localeCompare(right)).join("+");
    if (!languages) {
      throw new Error("At least one local OCR script must be requested.");
    }
    if (this.worker && this.workerLanguages !== languages) {
      throw new Error(
        "An OCR provider session can use only one sequential language worker.",
      );
    }
    if (!this.worker) {
      this.workerLanguages = languages;
      this.worker = Tesseract.createWorker(languages, Tesseract.OEM.LSTM_ONLY, {
        ...this.workerOptions,
        gzip: true,
        cacheMethod: "write",
        workerBlobURL: false,
      });
    }
    return this.worker;
  }
}

export const createTesseractWebOcrProvider = (
  assets: LocalTesseractWebAssets,
): Promise<TesseractWebOcrProvider> => TesseractWebOcrProvider.create(assets);

const asOcrError = (error: unknown): NutritionWorkerError => {
  if (error instanceof NutritionWorkerError) return error;
  const message = error instanceof Error ? error.message : String(error);
  return new NutritionWorkerError(
    /memory|allocation/i.test(message) ? "worker_oom" : "ocr_unavailable",
    message,
  );
};

const assertLabEnabled = (): void => {
  if (!getFeatureFlag("nutritionLabelLabEnabled")) {
    throw new NutritionWorkerError(
      "ocr_unavailable",
      "Nutrition-label lab mode is disabled.",
    );
  }
};
