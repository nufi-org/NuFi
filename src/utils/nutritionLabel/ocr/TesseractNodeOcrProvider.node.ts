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

interface PixelBounds {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const hasValidBounds = ({
  bounds,
}: {
  bounds: PixelBounds;
}): boolean => {
  const finite = [bounds.x0, bounds.y0, bounds.x1, bounds.y1].every(
    Number.isFinite,
  );
  return finite && bounds.x1 > bounds.x0 && bounds.y1 > bounds.y0;
};

const toOcrBounds = ({
  bounds,
}: {
  bounds: PixelBounds;
}) => ({
  x: bounds.x0,
  y: bounds.y0,
  width: bounds.x1 - bounds.x0,
  height: bounds.y1 - bounds.y0,
});

const normalizeConfidence = ({ confidence }: { confidence: number }): number =>
  Math.min(1, Math.max(0, confidence / 100));

const readWords = ({
  words,
}: {
  words: Tesseract.Word[];
}): OcrLine["tokens"] =>
  words.flatMap((word) => {
    if (!word.text.trim()) return [];
    if (!hasValidBounds({ bounds: word.bbox })) return [];
    return [
      {
        text: word.text,
        bounds: toOcrBounds({ bounds: word.bbox }),
        confidence: normalizeConfidence({ confidence: word.confidence }),
      },
    ];
  });

const readLine = ({
  line,
}: {
  line: Tesseract.Line;
}): OcrLine | null => {
  if (!line.text.trim()) return null;
  if (!hasValidBounds({ bounds: line.bbox })) return null;
  return {
    text: line.text,
    bounds: toOcrBounds({ bounds: line.bbox }),
    confidence: normalizeConfidence({ confidence: line.confidence }),
    tokens: readWords({ words: line.words }),
  };
};

const readLines = ({ page }: { page: Tesseract.Page }): OcrLine[] =>
  (page.blocks ?? []).flatMap((block) =>
    block.paragraphs.flatMap((paragraph) =>
      paragraph.lines
        .map((line) => readLine({ line }))
        .filter((line): line is OcrLine => line !== null),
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
      lines: readLines({ page: data }),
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
