import { copyFileSync, mkdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import Tesseract from "tesseract.js";
import type {
  LocalOcrEngine,
  OcrCapabilities,
  OcrLine,
  OcrRead,
  OcrScript,
} from "../types";

const nodeRequire = createRequire(__filename);
const LANGUAGES = ["eng", "ara"] as const;
const TESSDATA_VERSION = "4.0.0_best_int";
const ENGINE_VERSION = `tesseract.js/${nodeRequire("tesseract.js/package.json").version}+eng,ara/${TESSDATA_VERSION}`;

const localTessdataDirectory = (): string => {
  const destination = join(
    tmpdir(),
    "nufi-nutrition-tessdata",
    TESSDATA_VERSION,
  );
  mkdirSync(destination, { recursive: true });
  for (const language of LANGUAGES) {
    const source = nodeRequire.resolve(
      `@tesseract.js-data/${language}/${TESSDATA_VERSION}/${language}.traineddata.gz`,
    );
    const target = join(destination, `${language}.traineddata.gz`);
    if (!fileExistsWithSameSize(source, target)) copyFileSync(source, target);
  }
  return destination;
};

const fileExistsWithSameSize = (source: string, target: string): boolean => {
  try {
    return statSync(source).size === statSync(target).size;
  } catch {
    return false;
  }
};

const readLines = (page: Tesseract.Page): OcrLine[] =>
  (page.blocks ?? []).flatMap((block) =>
    block.paragraphs.flatMap((paragraph) =>
      paragraph.lines.flatMap((line) => {
        const bounds = line.bbox;
        if (
          !line.text.trim() ||
          !Number.isFinite(bounds.x0) ||
          !Number.isFinite(bounds.y0) ||
          bounds.x1 <= bounds.x0 ||
          bounds.y1 <= bounds.y0
        ) {
          return [];
        }
        return [
          {
            text: line.text,
            bounds: {
              x: bounds.x0,
              y: bounds.y0,
              width: bounds.x1 - bounds.x0,
              height: bounds.y1 - bounds.y0,
            },
            confidence: Math.min(1, Math.max(0, line.confidence / 100)),
            tokens: line.words.flatMap((word) => {
              const wordBounds = word.bbox;
              if (
                !word.text.trim() ||
                wordBounds.x1 <= wordBounds.x0 ||
                wordBounds.y1 <= wordBounds.y0
              ) {
                return [];
              }
              return [
                {
                  text: word.text,
                  bounds: {
                    x: wordBounds.x0,
                    y: wordBounds.y0,
                    width: wordBounds.x1 - wordBounds.x0,
                    height: wordBounds.y1 - wordBounds.y0,
                  },
                  confidence: Math.min(1, Math.max(0, word.confidence / 100)),
                },
              ];
            }),
          },
        ];
      }),
    ),
  );

export class TesseractNodeOcrProvider implements LocalOcrEngine {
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

  async recognize(
    imageUri: string,
    _region?: { x: number; y: number; width: number; height: number },
    scripts: OcrScript[] = ["eng", "ara"],
  ): Promise<OcrRead> {
    if (!imageUri.trim()) throw new Error("A local image URI is required.");
    const worker = await this.getWorker(scripts);
    const { data } = await worker.recognize(imageUri, {}, { blocks: true });
    const dimensions = await import("sharp").then(({ default: sharp }) =>
      sharp(imageUri).metadata(),
    );
    if (!dimensions.width || !dimensions.height) {
      throw new Error("Tesseract input image has no readable dimensions.");
    }
    return {
      text: data.text,
      lines: readLines(data),
      imageWidth: dimensions.width,
      imageHeight: dimensions.height,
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
    const languages = [...new Set(scripts)].sort((left, right) => left.localeCompare(right)).join("+");
    if (!languages) {
      throw new Error("At least one local OCR script must be requested.");
    }
    let worker = this.workers.get(languages);
    if (!worker) {
      const langPath = localTessdataDirectory();
      const workerPath = nodeRequire.resolve(
        "tesseract.js/src/worker-script/node/index.js",
      );
      const corePath = join(
        dirname(nodeRequire.resolve("tesseract.js-core/package.json")),
        "tesseract-core-lstm.wasm.js",
      );
      worker = Tesseract.createWorker(languages, Tesseract.OEM.LSTM_ONLY, {
        langPath,
        workerPath,
        corePath,
        gzip: true,
        cacheMethod: "none",
        workerBlobURL: false,
      });
      this.workers.set(languages, worker);
    }
    return worker;
  }
}

export const getTesseractNodeCapabilities = (): OcrCapabilities => ({
  supportsArabic: true,
  supportsEnglish: true,
  hasBoundingBoxes: true,
  ocrEngineVersion: ENGINE_VERSION,
});
