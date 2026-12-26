import type {
  LocalOcrEngine,
  OcrCapabilities,
  OcrRead,
  OcrScript,
} from "./types";

export interface OcrFixture {
  imageUri: string;
  read: OcrRead;
  scripts: OcrScript[];
}

export class FixtureOcrProvider implements LocalOcrEngine {
  readonly version: string;
  readonly capabilities: OcrCapabilities;

  private readonly reads: Map<string, OcrFixture>;

  constructor(fixtures: OcrFixture[], engineVersion = "fixture-ocr/1") {
    if (!engineVersion.trim()) {
      throw new Error("Fixture OCR provider requires a non-empty engine version.");
    }
    this.version = engineVersion;
    this.reads = new Map(fixtures.map((fixture) => [fixture.imageUri, fixture]));
    if (this.reads.size !== fixtures.length) {
      throw new Error("Fixture OCR image URIs must be unique.");
    }
    this.capabilities = {
      supportsArabic: fixtures.some(({ scripts }) => scripts.includes("ara")),
      supportsEnglish: fixtures.some(({ scripts }) => scripts.includes("eng")),
      hasBoundingBoxes: fixtures.every(({ read }) =>
        read.lines.every(
          ({ bounds }) =>
            Number.isFinite(bounds.x) &&
            Number.isFinite(bounds.y) &&
            bounds.width > 0 &&
            bounds.height > 0,
        ),
      ),
      ocrEngineVersion: engineVersion,
    };
  }

  async recognize(
    imageUri: string,
    _region?: { x: number; y: number; width: number; height: number },
    scripts: OcrScript[] = ["eng"],
  ): Promise<OcrRead> {
    const fixture = this.reads.get(imageUri);
    if (!fixture) {
      throw new Error(`No recorded OCR fixture exists for "${imageUri}".`);
    }
    const unsupported = scripts.filter(
      (script) => !fixture.scripts.includes(script),
    );
    if (unsupported.length > 0) {
      throw new Error(
        `Fixture OCR does not support requested scripts: ${unsupported.join(", ")}.`,
      );
    }
    return {
      ...fixture.read,
      lines: fixture.read.lines.map((line) => ({
        ...line,
        bounds: { ...line.bounds },
        tokens: line.tokens?.map((token) => ({
          ...token,
          bounds: { ...token.bounds },
        })),
      })),
      engineVersion: this.version,
    };
  }
}
