import {
  FixtureOcrProvider,
  type OcrFixture,
} from "./FixtureOcrProvider";
import type { OcrRead } from "./types";

const makeRead = (overrides: Partial<OcrRead> = {}): OcrRead => ({
  text: "Nutrition Facts",
  imageWidth: 100,
  imageHeight: 50,
  engineVersion: "recorded/1",
  lines: [
    {
      text: "Nutrition Facts",
      bounds: { x: 1, y: 2, width: 30, height: 10 },
      confidence: 0.9,
      tokens: [
        {
          text: "Nutrition",
          bounds: { x: 1, y: 2, width: 15, height: 10 },
          confidence: 0.95,
        },
      ],
    },
  ],
  ...overrides,
});

const fixture = (
  imageUri: string,
  overrides: Partial<OcrFixture> = {},
): OcrFixture => ({
  imageUri,
  read: makeRead(),
  scripts: ["eng"],
  ...overrides,
});

describe("FixtureOcrProvider", () => {
  it("validates constructor options and derives capabilities", () => {
    expect(
      () => new FixtureOcrProvider([], "   "),
    ).toThrow("non-empty engine version");
    expect(
      () => new FixtureOcrProvider([fixture("a"), fixture("a")]),
    ).toThrow("must be unique");

    const provider = new FixtureOcrProvider(
      [
        fixture("en", { scripts: ["eng"] }),
        fixture("ar", { scripts: ["ara", "eng"] }),
      ],
      "custom/2",
    );
    expect(provider.version).toBe("custom/2");
    expect(provider.capabilities).toEqual({
      supportsArabic: true,
      supportsEnglish: true,
      hasBoundingBoxes: true,
      ocrEngineVersion: "custom/2",
    });

    const englishOnly = new FixtureOcrProvider([fixture("en")]);
    expect(englishOnly.capabilities.supportsArabic).toBe(false);
    expect(englishOnly.capabilities.supportsEnglish).toBe(true);

    const invalidBounds = new FixtureOcrProvider([
      fixture("bad", {
        read: makeRead({
          lines: [
            {
              text: "bad",
              bounds: { x: 0, y: 0, width: 0, height: 10 },
              confidence: 0.1,
            },
          ],
        }),
      }),
    ]);
    expect(invalidBounds.capabilities.hasBoundingBoxes).toBe(false);
  });

  it("recognizes fixtures, validates scripts, and returns defensive copies", async () => {
    const provider = new FixtureOcrProvider([
      fixture("a", {
        scripts: ["ara", "eng"],
        read: makeRead({
          lines: [
            {
              text: "Line",
              bounds: { x: 1, y: 2, width: 30, height: 10 },
              confidence: 0.8,
            },
          ],
        }),
      }),
    ]);

    await expect(provider.recognize("missing")).rejects.toThrow(
      'No recorded OCR fixture exists for "missing".',
    );
    await expect(provider.recognize("a", undefined, ["eng"])).resolves.toMatchObject(
      {
        text: "Nutrition Facts",
        engineVersion: "fixture-ocr/1",
      },
    );
    await expect(provider.recognize("a", undefined, ["ara", "eng"])).resolves.toBeDefined();
    await expect(provider.recognize("a", undefined, ["ara", "jpn" as never])).rejects.toThrow(
      "does not support requested scripts",
    );

    const first = await provider.recognize("a");
    first.lines[0].bounds.x = 99;
    first.lines[0].tokens = [];
    const second = await provider.recognize("a");
    expect(second.lines[0].bounds.x).toBe(1);
  });
});
