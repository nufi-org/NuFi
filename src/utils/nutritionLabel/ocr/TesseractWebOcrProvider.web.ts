import Tesseract from "tesseract.js";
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
        if (!line.text.trim() || box.x1 <= box.x0 || box.y1 <= box.y0)
          return [];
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

  private readonly workers = new Map<
    string,
    ReturnType<typeof Tesseract.createWorker>
  >();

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
    const workerUri = asSameOriginPath(assets.workerUri);
    const coreUri = asSameOriginPath(assets.coreUri);
    const languageDataUri = asSameOriginPath(assets.languageDataUri);
    await Promise.all([
      assertLocalAsset(workerUri),
      assertLocalAsset(coreUri),
      assertLocalAsset(new URL(coreUri.href.replace(/\.wasm\.js$/, ".wasm"))),
      assertLocalAsset(
        new URL(
          `${TESSDATA_VERSION}/eng.traineddata.gz`,
          languageDataUri.href.endsWith("/")
            ? languageDataUri
            : `${languageDataUri}/`,
        ),
      ),
      assertLocalAsset(
        new URL(
          `${TESSDATA_VERSION}/ara.traineddata.gz`,
          languageDataUri.href.endsWith("/")
            ? languageDataUri
            : `${languageDataUri}/`,
        ),
      ),
    ]);
    return new TesseractWebOcrProvider({
      workerPath: workerUri.href,
      corePath: coreUri.href,
      langPath: new URL(
        TESSDATA_VERSION,
        `${languageDataUri.href.replace(/\/?$/, "/")}`,
      ).href,
    });
  }

  async recognize(
    imageUri: string,
    _region?: { x: number; y: number; width: number; height: number },
    scripts: OcrScript[] = ["eng", "ara"],
  ): Promise<OcrRead> {
    const worker = await this.getWorker(scripts);
    const { data } = await worker.recognize(imageUri, {}, { blocks: true });
    const bitmap = await createImageBitmap(
      await (await fetch(imageUri)).blob(),
    );
    const imageWidth = bitmap.width;
    const imageHeight = bitmap.height;
    bitmap.close();
    return {
      text: data.text,
      lines: getLines(data),
      imageWidth,
      imageHeight,
      engineVersion: this.version,
    };
  }

  async dispose(): Promise<void> {
    const workers = [...this.workers.values()];
    this.workers.clear();
    await Promise.all(
      workers.map(async (worker) => (await worker).terminate()),
    );
  }

  private getWorker(
    scripts: OcrScript[],
  ): ReturnType<typeof Tesseract.createWorker> {
    const languages = [...new Set(scripts)].sort().join("+");
    if (!languages) {
      throw new Error("At least one local OCR script must be requested.");
    }
    let worker = this.workers.get(languages);
    if (!worker) {
      worker = Tesseract.createWorker(languages, Tesseract.OEM.LSTM_ONLY, {
        ...this.workerOptions,
        gzip: true,
        cacheMethod: "write",
        workerBlobURL: false,
      });
      this.workers.set(languages, worker);
    }
    return worker;
  }
}

export const createTesseractWebOcrProvider = (
  assets: LocalTesseractWebAssets,
): Promise<TesseractWebOcrProvider> => TesseractWebOcrProvider.create(assets);
