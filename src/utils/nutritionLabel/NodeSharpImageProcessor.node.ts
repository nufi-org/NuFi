import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { mapRectThrough } from "./coordinates";
import { detectGlareMask } from "./capture";
import { createPreprocessingVariants } from "./preprocessing";
import type {
  AdvancedNutritionImageProcessor,
  ImageRect,
  NutritionImageVariant,
  PreprocessingToggles,
  ProcessedNutritionImage,
} from "./types";

type TextArg = string | { readonly text: string };
type NumberArg = number | { readonly value: number };
const readText = (input: TextArg): string =>
  typeof input === "string" ? input : input.text;
const readNumber = (input: NumberArg): number =>
  typeof input === "number" ? input : input.value;

const DEFAULT_TOGGLES: PreprocessingToggles = {
  contrast: true,
  denoise: true,
  upscale: true,
  deskew: true,
  curvature: true,
  strokeWeight: true,
  gridLines: true,
  inverted: true,
};

export class NodeSharpImageProcessor implements AdvancedNutritionImageProcessor {
  readonly type = "advanced" as const;

  readonly diagnosticsDirectory: string;

  constructor(
    diagnosticsDirectory = mkdtempSync(join(tmpdir(), "nufi-label-")),
  ) {
    this.diagnosticsDirectory = diagnosticsDirectory;
    mkdirSync(diagnosticsDirectory, { recursive: true });
  }

  async crop(
    imageUriInput: TextArg,
    region: ImageRect,
    options: { glareDetection?: boolean } = {},
  ): Promise<ProcessedNutritionImage> {
    const decoded = await this.decodeSourceImage(readText(imageUriInput));
    const sourceBounds = resolveSourceBounds(
      region,
      decoded.info.width,
      decoded.info.height,
    );
    const croppedPixels = await extractCroppedPixels(decoded, sourceBounds);
    const cropPath = join(this.diagnosticsDirectory, "crop.png");
    await sharp(croppedPixels.data).png().toFile(cropPath);
    const mapRectToSource = buildSourceRectMapper(
      sourceBounds,
      croppedPixels.info.width,
      croppedPixels.info.height,
    );
    const glare = options.glareDetection
      ? resolveCropGlare(croppedPixels, mapRectToSource)
      : NO_GLARE_RESULT;
    return {
      uri: cropPath,
      width: croppedPixels.info.width,
      height: croppedPixels.info.height,
      sourceWidth: decoded.info.width,
      sourceHeight: decoded.info.height,
      sourceBounds,
      partialCrop: resolvePartialCrop(region, decoded.info.width, decoded.info.height),
      ...glare,
      mapRectToSource,
    };
  }

  private decodeSourceImage(imageUri: string) {
    return sharp(imageUri)
      .rotate()
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
  }

  async createVariants(
    image: ProcessedNutritionImage,
    options: Parameters<AdvancedNutritionImageProcessor["createVariants"]>[1],
  ): Promise<NutritionImageVariant[]> {
    const rgba = await decodeCroppedRgba(image);
    const variants = createPreprocessingVariants(rgba, {
      includeAdvanced: options.includeAdvanced,
      includeSegmentedRowsAndCells: options.includeSegmentedRowsAndCells,
      toggles: { ...DEFAULT_TOGGLES, ...options.toggles },
      confidence: options.confidence ?? 0,
      minimumConfidence: options.minimumConfidence ?? 0.65,
      remainingBudgetMs: options.remainingBudgetMs ?? 0,
      skewDegrees: options.skewDegrees,
      curvature: options.curvature,
      strokeAdjustment: options.strokeAdjustment,
    });
    return Promise.all(
      variants.map((variant) =>
        this.materializeVariant(image, variant),
      ),
    );
  }

  private async materializeVariant(
    image: ProcessedNutritionImage,
    variant: Parameters<typeof createPreprocessingVariants>[0] extends never
      ? never
      : ReturnType<typeof createPreprocessingVariants>[number],
  ): Promise<NutritionImageVariant> {
    const uri = await this.writeVariantImage(image.uri, variant);
    return {
      ...image,
      id: variant.id,
      uri,
      width: variant.image.width,
      height: variant.image.height,
      mapRectToSource: buildVariantRectMapper(variant, image),
    };
  }

  private async writeVariantImage(
    rawUriInput: TextArg,
    variant: ReturnType<typeof createPreprocessingVariants>[number],
  ): Promise<string> {
    const rawUri = readText(rawUriInput);
    if (variant.id === "raw") return rawUri;
    const uri = join(this.diagnosticsDirectory, `${safeFileName(variant.id)}.png`);
    await sharp(Buffer.from(variant.image.data), {
      raw: {
        width: variant.image.width,
        height: variant.image.height,
        channels: 4,
      },
    })
      .png()
      .toFile(uri);
    return uri;
  }
}

interface RawImageBuffer {
  data: Buffer;
  info: { width: number; height: number };
}

const NO_GLARE_RESULT = {
  glareOccluded: false,
  glareMask: null,
  occludedBounds: [] as ImageRect[],
};

const resolveSourceBounds = (
  region: ImageRect,
  sourceWidthInput: NumberArg,
  sourceHeightInput: NumberArg,
) => {
  const sourceWidth = readNumber(sourceWidthInput);
  const sourceHeight = readNumber(sourceHeightInput);
  const left = clamp(Math.floor(region.x), 0, sourceWidth);
  const top = clamp(Math.floor(region.y), 0, sourceHeight);
  const right = clamp(Math.ceil(region.x + region.width), 0, sourceWidth);
  const bottom = clamp(Math.ceil(region.y + region.height), 0, sourceHeight);
  if (right <= left || bottom <= top) {
    throw new Error("The nutrition label crop does not intersect the source image.");
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
};

const extractCroppedPixels = (
  decoded: RawImageBuffer,
  bounds: ImageRect,
) =>
  sharp(decoded.data, {
    raw: {
      width: decoded.info.width,
      height: decoded.info.height,
      channels: 4,
    },
  })
    .extract({
      left: bounds.x,
      top: bounds.y,
      width: bounds.width,
      height: bounds.height,
    })
    .png()
    .toBuffer({ resolveWithObject: true });

const buildSourceRectMapper = (
  sourceBounds: ImageRect,
  cropWidthInput: NumberArg,
  cropHeightInput: NumberArg,
) => {
  const cropWidth = readNumber(cropWidthInput);
  const cropHeight = readNumber(cropHeightInput);
  return (bounds: ImageRect): ImageRect =>
    mapRectThrough(bounds, (point) => ({
      x: sourceBounds.x + (point.x / cropWidth) * sourceBounds.width,
      y: sourceBounds.y + (point.y / cropHeight) * sourceBounds.height,
    }));
};

const buildVariantRectMapper = (
  variant: ReturnType<typeof createPreprocessingVariants>[number],
  image: ProcessedNutritionImage,
) => (bounds: ImageRect): ImageRect =>
  mapRectThrough(bounds, (point) => {
    const inputPoint = variant.mapPointToInput?.(point) ?? point;
    return {
      x: image.sourceBounds.x + (inputPoint.x / image.width) * image.sourceBounds.width,
      y: image.sourceBounds.y + (inputPoint.y / image.height) * image.sourceBounds.height,
    };
  });

const resolveCropGlare = (
  croppedPixels: Awaited<ReturnType<typeof extractCroppedPixels>>,
  mapRectToSource: (bounds: ImageRect) => ImageRect,
) => {
  const image = {
    width: croppedPixels.info.width,
    height: croppedPixels.info.height,
    data: new Uint8ClampedArray(croppedPixels.data),
  };
  const glare = detectGlareMask(image);
  const occludedBounds = glare.mask.flatMap((isGlare, index) => {
    if (!isGlare) return [];
    const column = index % glare.columns;
    const row = Math.floor(index / glare.columns);
    return [
      mapRectToSource({
        x: (column / glare.columns) * image.width,
        y: (row / glare.rows) * image.height,
        width: image.width / glare.columns,
        height: image.height / glare.rows,
      }),
    ];
  });
  return {
    glareOccluded: glare.occluded,
    glareMask: { width: glare.columns, height: glare.rows, values: glare.mask },
    occludedBounds,
  };
};

const resolvePartialCrop = (
  region: ImageRect,
  sourceWidthInput: NumberArg,
  sourceHeightInput: NumberArg,
): boolean => {
  const sourceWidth = readNumber(sourceWidthInput);
  const sourceHeight = readNumber(sourceHeightInput);
  return (
    region.x < 0 ||
    region.y < 0 ||
    region.x + region.width > sourceWidth ||
    region.y + region.height > sourceHeight
  );
};

const decodeCroppedRgba = async (image: ProcessedNutritionImage) => {
  const decoded = await sharp(image.uri)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (decoded.info.width !== image.width || decoded.info.height !== image.height) {
    throw new Error("Pixel decoder dimensions do not match the cropped image.");
  }
  return {
    width: decoded.info.width,
    height: decoded.info.height,
    data: new Uint8ClampedArray(decoded.data),
  };
};

const safeFileName = (valueInput: TextArg): string =>
  readText(valueInput).replace(/[^A-Za-z0-9_-]+/g, "_");

const clamp = (
  valueInput: NumberArg,
  minimumInput: NumberArg,
  maximumInput: NumberArg,
): number =>
  Math.min(
    readNumber(maximumInput),
    Math.max(readNumber(minimumInput), readNumber(valueInput)),
  );
