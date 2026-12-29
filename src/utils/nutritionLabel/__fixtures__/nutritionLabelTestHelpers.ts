import type {
  AdvancedNutritionImageProcessor,
  LocalOcrEngine,
  NutritionField,
  NutritionImageVariant,
  OcrLine,
  OcrRead,
  RgbaImage,
} from "..";

export const textLine = (
  text: string,
  y: number,
  x = 10,
  confidence = 0.94,
): OcrLine => ({
  text,
  bounds: { x, y, width: Math.max(text.length * 5, 10), height: 8 },
  confidence,
});

export const nutritionRead = (lines: OcrLine[]): OcrRead => ({
  text: lines.map(({ text }) => text).join("\n"),
  lines,
  imageWidth: 400,
  imageHeight: 500,
  engineVersion: "local-test-ocr/1",
});

export const standardLines = (): OcrLine[] => [
  textLine("Nutrition Facts", 0),
  textLine("Serving size 30 g", 10),
  textLine("Per serving", 10, 180),
  textLine("Protein 5 g 20%", 20),
  textLine("Sugar 1.5 g", 30),
  textLine("Daily Value", 40),
];

export const field = (params: Partial<NutritionField> = {}): NutritionField => ({
  nutrientId: "sodium",
  amount: null,
  observedAmount: 500,
  unit: "mg",
  percentDailyValue: null,
  observedPercentDailyValue: null,
  status: "unconfirmed",
  flags: [],
  provenance: [
    {
      rawText: "Sodium 500 mg",
      bounds: { x: 10, y: 10, width: 100, height: 8 },
      confidence: 0.9,
      ocrEngineVersion: "test/1",
      rulesetVersion: "1.0.0",
      preprocessingVariant: "raw",
      zone: "body",
      basisId: "per_serving",
    },
  ],
  ...params,
});

export const createOcr = (recognize: LocalOcrEngine["recognize"]): LocalOcrEngine => ({
  version: "local-test-ocr/1",
  capabilities: {
    supportsArabic: true,
    supportsEnglish: true,
    hasBoundingBoxes: true,
    ocrEngineVersion: "local-test-ocr/1",
  },
  recognize,
});

export const createImageProcessor = (
  variants: { id: string; uri: string }[] = [],
): AdvancedNutritionImageProcessor => ({
  type: "advanced",
  crop: jest.fn(async () => processedImage("cropped")),
  createVariants: jest.fn(async (image) =>
    variants.map(({ id, uri }): NutritionImageVariant => ({
      ...image,
      id,
      uri,
    })),
  ),
});

export const processedImage = (uri: string) => ({
  uri,
  width: 400,
  height: 500,
  sourceWidth: 400,
  sourceHeight: 500,
  sourceBounds: { x: 0, y: 0, width: 400, height: 500 },
  partialCrop: false,
  glareOccluded: false,
  glareMask: null,
  occludedBounds: [],
  mapRectToSource: (bounds: {
    x: number;
    y: number;
    width: number;
    height: number;
  }) => bounds,
});

export const imageWithWhiteBackground = (width: number, height: number): RgbaImage => {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let offset = 0; offset < data.length; offset += 4) {
    data[offset] = 255;
    data[offset + 1] = 255;
    data[offset + 2] = 255;
    data[offset + 3] = 255;
  }
  return { width, height, data };
};

export const pngChunk = (type: string, content: Uint8Array): Uint8Array => {
  const chunk = new Uint8Array(content.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, content.length);
  chunk.set(new TextEncoder().encode(type), 4);
  chunk.set(content, 8);
  return chunk;
};

export const pngWithMetadata = (): Uint8Array => {
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const header = pngChunk("IHDR", new Uint8Array(13));
  const exif = pngChunk("eXIf", new TextEncoder().encode("GPS coordinates"));
  const text = pngChunk("tEXt", new TextEncoder().encode("Location\0GPS"));
  const data = pngChunk("IDAT", new Uint8Array([1, 2, 3]));
  const end = pngChunk("IEND", new Uint8Array());
  const chunks = [signature, header, exif, text, data, end];
  const result = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
};
