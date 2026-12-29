import type { RgbaImage } from "./capture";
import type { PreprocessingToggles } from "./types";

export interface GridLineCues {
  horizontal: number[];
  vertical: number[];
}

export interface PreprocessingOptions {
  includeAdvanced: boolean;
  includeSegmentedRowsAndCells?: boolean;
  toggles: PreprocessingToggles;
  confidence: number;
  minimumConfidence: number;
  remainingBudgetMs: number;
  skewDegrees?: number;
  curvature?: number;
  strokeAdjustment?: "thin" | "thicken";
}

export interface PreprocessingVariant {
  id: string;
  image: RgbaImage;
  gridLineCues?: GridLineCues;
  mapPointToInput?: (point: { x: number; y: number }) => {
    x: number;
    y: number;
  };
}

const cloneImage = (image: RgbaImage): RgbaImage => ({
  width: image.width,
  height: image.height,
  data: new Uint8ClampedArray(image.data),
});

const luminance = ({
  red,
  green,
  blue,
}: {
  red: number;
  green: number;
  blue: number;
}): number => Math.round(red * 0.299 + green * 0.587 + blue * 0.114);

const readLuminanceAt = ({
  image,
  offset,
}: {
  image: RgbaImage;
  offset: number;
}): number =>
  luminance({
    red: image.data[offset] ?? 0,
    green: image.data[offset + 1] ?? 0,
    blue: image.data[offset + 2] ?? 0,
  });

export const toGrayscale = (image: RgbaImage): RgbaImage => {
  const output = cloneImage(image);
  for (let offset = 0; offset < output.data.length; offset += 4) {
    const gray = readLuminanceAt({ image: output, offset });
    output.data[offset] = gray;
    output.data[offset + 1] = gray;
    output.data[offset + 2] = gray;
  }
  return output;
};

const buildTileHistogram = ({
  gray,
  tileX,
  tileY,
  tileSize,
}: {
  gray: RgbaImage;
  tileX: number;
  tileY: number;
  tileSize: number;
}): { histogram: Uint32Array; pixels: number } => {
  const histogram = new Uint32Array(256);
  const endY = Math.min(tileY + tileSize, gray.height);
  const endX = Math.min(tileX + tileSize, gray.width);
  let pixels = 0;
  for (let y = tileY; y < endY; y += 1) {
    for (let x = tileX; x < endX; x += 1) {
      histogram[gray.data[(y * gray.width + x) * 4] ?? 0] += 1;
      pixels += 1;
    }
  }
  return { histogram, pixels };
};

const clipTileHistogram = ({
  histogram,
  pixels,
  clipLimit,
}: {
  histogram: Uint32Array;
  pixels: number;
  clipLimit: number;
}): Uint32Array => {
  const limit = Math.max(1, Math.floor((pixels / 256) * clipLimit));
  let excess = 0;
  for (let index = 0; index < histogram.length; index += 1) {
    const count = histogram[index] ?? 0;
    if (count > limit) {
      excess += count - limit;
      histogram[index] = limit;
    }
  }
  const redistribution = Math.floor(excess / 256);
  for (let index = 0; index < histogram.length; index += 1) {
    histogram[index] = (histogram[index] ?? 0) + redistribution;
  }
  return histogram;
};

const buildLookupMap = ({
  histogram,
  pixels,
}: {
  histogram: Uint32Array;
  pixels: number;
}): Uint8Array => {
  const map = new Uint8Array(256);
  let cumulative = 0;
  for (let index = 0; index < histogram.length; index += 1) {
    cumulative += histogram[index] ?? 0;
    map[index] =
      pixels === 0 ? index : Math.round((cumulative * 255) / pixels);
  }
  return map;
};

const buildContrastMaps = ({
  gray,
  tileSize,
  clipLimit,
}: {
  gray: RgbaImage;
  tileSize: number;
  clipLimit: number;
}): Uint8Array[][] => {
  const maps: Uint8Array[][] = [];
  for (let tileY = 0; tileY < gray.height; tileY += tileSize) {
    const row: Uint8Array[] = [];
    for (let tileX = 0; tileX < gray.width; tileX += tileSize) {
      const { histogram, pixels } = buildTileHistogram({
        gray,
        tileX,
        tileY,
        tileSize,
      });
      const clipped = clipTileHistogram({ histogram, pixels, clipLimit });
      row.push(buildLookupMap({ histogram: clipped, pixels }));
    }
    maps.push(row);
  }
  return maps;
};

const applyContrastMaps = ({
  gray,
  maps,
  tileSize,
}: {
  gray: RgbaImage;
  maps: Uint8Array[][];
  tileSize: number;
}): RgbaImage => {
  const output = cloneImage(gray);
  for (let y = 0; y < gray.height; y += 1) {
    for (let x = 0; x < gray.width; x += 1) {
      const map =
        maps[Math.floor(y / tileSize)]?.[Math.floor(x / tileSize)];
      const offset = (y * gray.width + x) * 4;
      const adjusted =
        map?.[gray.data[offset] ?? 0] ?? gray.data[offset] ?? 0;
      output.data[offset] = adjusted;
      output.data[offset + 1] = adjusted;
      output.data[offset + 2] = adjusted;
    }
  }
  return output;
};

export const applyLocalContrast = (
  image: RgbaImage,
  options: { tileSize?: number; clipLimit?: number } = {},
): RgbaImage => {
  const gray = toGrayscale(image);
  const tileSize = Math.max(8, options.tileSize ?? 32);
  const clipLimit = Math.max(1, options.clipLimit ?? 2);
  const maps = buildContrastMaps({ gray, tileSize, clipLimit });
  return applyContrastMaps({ gray, maps, tileSize });
};

const collectNeighborhoodValues = ({
  gray,
  centerX,
  centerY,
}: {
  gray: RgbaImage;
  centerX: number;
  centerY: number;
}): number[] => {
  const values: number[] = [];
  for (let deltaY = -1; deltaY <= 1; deltaY += 1) {
    for (let deltaX = -1; deltaX <= 1; deltaX += 1) {
      const offset = ((centerY + deltaY) * gray.width + centerX + deltaX) * 4;
      values.push(gray.data[offset] ?? 0);
    }
  }
  values.sort((left, right) => left - right);
  return values;
};

export const removeLightNoise = (image: RgbaImage): RgbaImage => {
  const gray = toGrayscale(image);
  const output = cloneImage(gray);
  for (let y = 1; y < image.height - 1; y += 1) {
    for (let x = 1; x < image.width - 1; x += 1) {
      const values = collectNeighborhoodValues({ gray, centerX: x, centerY: y });
      const offset = (y * image.width + x) * 4;
      const median = values[4] ?? 0;
      output.data[offset] = median;
      output.data[offset + 1] = median;
      output.data[offset + 2] = median;
    }
  }
  return output;
};

const isValidUpscaleFactor = (scale: number): boolean => {
  if (!Number.isFinite(scale)) return false;
  if (scale < 1) return false;
  return scale <= 4;
};

export const upscaleImage = (image: RgbaImage, scale = 2): RgbaImage => {
  if (!isValidUpscaleFactor(scale)) {
    throw new Error("Image upscale factor must be between 1 and 4.");
  }
  if (scale === 1) return cloneImage(image);
  const width = Math.round(image.width * scale);
  const height = Math.round(image.height * scale);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const source =
        (Math.floor(y / scale) * image.width + Math.floor(x / scale)) * 4;
      const target = (y * width + x) * 4;
      data.set(image.data.subarray(source, source + 4), target);
    }
  }
  return { width, height, data };
};

export const invertImage = (image: RgbaImage): RgbaImage => {
  const output = toGrayscale(image);
  for (let offset = 0; offset < output.data.length; offset += 4) {
    const inverted = 255 - (output.data[offset] ?? 0);
    output.data[offset] = inverted;
    output.data[offset + 1] = inverted;
    output.data[offset + 2] = inverted;
  }
  return output;
};

const findNeighborhoodExtreme = ({
  gray,
  centerX,
  centerY,
  adjustment,
}: {
  gray: RgbaImage;
  centerX: number;
  centerY: number;
  adjustment: "thin" | "thicken";
}): number => {
  let result = adjustment === "thin" ? 0 : 255;
  for (let deltaY = -1; deltaY <= 1; deltaY += 1) {
    for (let deltaX = -1; deltaX <= 1; deltaX += 1) {
      const value =
        gray.data[((centerY + deltaY) * gray.width + centerX + deltaX) * 4] ??
        0;
      result =
        adjustment === "thin"
          ? Math.max(result, value)
          : Math.min(result, value);
    }
  }
  return result;
};

const applyStrokeAdjustment = ({
  gray,
  adjustment,
}: {
  gray: RgbaImage;
  adjustment: "thin" | "thicken";
}): RgbaImage => {
  const output = cloneImage(gray);
  for (let y = 1; y < gray.height - 1; y += 1) {
    for (let x = 1; x < gray.width - 1; x += 1) {
      const result = findNeighborhoodExtreme({
        gray,
        centerX: x,
        centerY: y,
        adjustment,
      });
      const offset = (y * gray.width + x) * 4;
      output.data[offset] = result;
      output.data[offset + 1] = result;
      output.data[offset + 2] = result;
    }
  }
  return output;
};

export const adjustStrokeWeight = (
  image: RgbaImage,
  adjustment: "thin" | "thicken",
): RgbaImage => applyStrokeAdjustment({ gray: toGrayscale(image), adjustment });

const isInsideImage = ({
  image,
  x,
  y,
}: {
  image: RgbaImage;
  x: number;
  y: number;
}): boolean => {
  if (x < 0) return false;
  if (x >= image.width) return false;
  if (y < 0) return false;
  return y < image.height;
};

export const deskewImage = (
  image: RgbaImage,
  angleDegrees: number,
): RgbaImage => {
  if (!Number.isFinite(angleDegrees) || Math.abs(angleDegrees) > 12) {
    throw new Error("Deskew angle must be between -12 and 12 degrees.");
  }
  const angle = (angleDegrees * Math.PI) / 180;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const centerX = image.width / 2;
  const centerY = image.height / 2;
  const output = new Uint8ClampedArray(image.width * image.height * 4);
  output.fill(255);
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const relativeX = x - centerX;
      const relativeY = y - centerY;
      const sourceX = Math.round(
        relativeX * cosine + relativeY * sine + centerX,
      );
      const sourceY = Math.round(
        -relativeX * sine + relativeY * cosine + centerY,
      );
      copyPixel({
        image,
        target: output,
        targetX: x,
        targetY: y,
        sourceX,
        sourceY,
      });
    }
  }
  return { width: image.width, height: image.height, data: output };
};

export const correctMildCurvature = (
  image: RgbaImage,
  curvature: number,
): RgbaImage => {
  if (!Number.isFinite(curvature) || Math.abs(curvature) > 0.12) {
    throw new Error("Curvature correction must be between -0.12 and 0.12.");
  }
  const output = new Uint8ClampedArray(image.width * image.height * 4);
  output.fill(255);
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const normalizedX = (x / Math.max(image.width - 1, 1)) * 2 - 1;
      const verticalShift =
        curvature * image.height * (1 - normalizedX * normalizedX);
      copyPixel({
        image,
        target: output,
        targetX: x,
        targetY: y,
        sourceX: x,
        sourceY: Math.round(y - verticalShift),
      });
    }
  }
  return { width: image.width, height: image.height, data: output };
};

const copyPixel = ({
  image,
  target,
  targetX,
  targetY,
  sourceX,
  sourceY,
}: {
  image: RgbaImage;
  target: Uint8ClampedArray;
  targetX: number;
  targetY: number;
  sourceX: number;
  sourceY: number;
}): void => {
  if (!isInsideImage({ image, x: sourceX, y: sourceY })) return;
  const source = (sourceY * image.width + sourceX) * 4;
  const destination = (targetY * image.width + targetX) * 4;
  target.set(image.data.subarray(source, source + 4), destination);
};

interface GridLineAxisParams {
  gray: RgbaImage;
  threshold: number;
  coverage: number;
  vertical: boolean;
}

const countDarkInGridLine = ({
  gray,
  threshold,
  vertical,
  primary,
}: {
  gray: RgbaImage;
  threshold: number;
  vertical: boolean;
  primary: number;
}): number => {
  const innerSize = vertical ? gray.height : gray.width;
  let dark = 0;
  for (let secondary = 0; secondary < innerSize; secondary += 1) {
    const x = vertical ? primary : secondary;
    const y = vertical ? secondary : primary;
    if ((gray.data[(y * gray.width + x) * 4] ?? 255) <= threshold) {
      dark += 1;
    }
  }
  return dark;
};

const collectDarkGridLines = ({
  gray,
  threshold,
  coverage,
  vertical,
}: GridLineAxisParams): number[] => {
  const lines: number[] = [];
  const outerSize = vertical ? gray.width : gray.height;
  const innerSize = vertical ? gray.height : gray.width;
  for (let primary = 0; primary < outerSize; primary += 1) {
    const dark = countDarkInGridLine({ gray, threshold, vertical, primary });
    if (dark / Math.max(innerSize, 1) >= coverage) lines.push(primary);
  }
  return lines;
};

export const detectGridLines = (
  image: RgbaImage,
  darkThreshold = 96,
  minimumCoverage = 0.78,
): GridLineCues => {
  const gray = toGrayscale(image);
  return {
    horizontal: collectDarkGridLines({
      gray,
      threshold: darkThreshold,
      coverage: minimumCoverage,
      vertical: false,
    }),
    vertical: collectDarkGridLines({
      gray,
      threshold: darkThreshold,
      coverage: minimumCoverage,
      vertical: true,
    }),
  };
};

export interface ImageBand {
  id: string;
  bounds: { x: number; y: number; width: number; height: number };
  image: RgbaImage;
}

const isInsideSeparator = ({
  x,
  separators,
}: {
  x: number;
  separators: number[];
}): boolean =>
  separators.some((separator) => Math.abs(x - separator) <= 1);

const isActiveImageRow = ({
  gray,
  y,
  threshold,
  separators,
}: {
  gray: RgbaImage;
  y: number;
  threshold: number;
  separators: number[];
}): boolean => {
  let darkPixels = 0;
  for (let x = 0; x < gray.width; x += 1) {
    if (isInsideSeparator({ x, separators })) continue;
    if ((gray.data[(y * gray.width + x) * 4] ?? 255) < threshold) {
      darkPixels += 1;
    }
  }
  const contentWidth = Math.max(gray.width - separators.length * 3, 1);
  const ratio = darkPixels / contentWidth;
  return ratio >= 0.01 && ratio <= 0.65;
};

const collectActiveRows = ({
  gray,
  threshold,
  separators,
}: {
  gray: RgbaImage;
  threshold: number;
  separators: number[];
}): number[] => {
  const activeRows: number[] = [];
  for (let y = 0; y < gray.height; y += 1) {
    if (isActiveImageRow({ gray, y, threshold, separators })) {
      activeRows.push(y);
    }
  }
  return activeRows;
};

const mergeRowBands = ({
  activeRows,
  mergeGap,
}: {
  activeRows: number[];
  mergeGap: number;
}): { start: number; end: number }[] => {
  const bands: { start: number; end: number }[] = [];
  for (const y of activeRows) {
    const previous = bands.at(-1);
    if (previous && y - previous.end <= mergeGap + 1) {
      previous.end = y;
    } else {
      bands.push({ start: y, end: y });
    }
  }
  return bands;
};

const resolveColumnEdges = ({
  image,
  separators,
}: {
  image: RgbaImage;
  separators: number[];
}): number[] => {
  const columnCuts = separators.filter(
    (x) => x > image.width * 0.15 && x < image.width * 0.85,
  );
  return [0, ...columnCuts, image.width];
};

const buildBandCells = ({
  image,
  bands,
  separators,
}: {
  image: RgbaImage;
  bands: { start: number; end: number }[];
  separators: number[];
}): ImageBand[] => {
  const output: ImageBand[] = [];
  for (const [rowIndex, band] of bands.entries()) {
    if (band.end - band.start < 2) continue;
    const y = Math.max(0, band.start - 1);
    const height = Math.min(image.height - y, band.end - band.start + 3);
    const edges = resolveColumnEdges({ image, separators });
    for (let column = 0; column < edges.length - 1; column += 1) {
      const x = edges[column] ?? 0;
      const right = edges[column + 1] ?? image.width;
      const bounds = { x, y, width: right - x, height };
      output.push({
        id: `row_${rowIndex}_cell_${column}`,
        bounds,
        image: cropRgbaImage(image, bounds),
      });
    }
  }
  return output;
};

export const segmentImageIntoRowsAndCells = (
  image: RgbaImage,
  options: { darknessThreshold?: number; mergeGap?: number } = {},
): ImageBand[] => {
  const gray = toGrayscale(image);
  const threshold = options.darknessThreshold ?? 215;
  const mergeGap = options.mergeGap ?? 2;
  const separators = groupLineCoordinates(detectGridLines(image).vertical);
  const activeRows = collectActiveRows({ gray, threshold, separators });
  const bands = mergeRowBands({ activeRows, mergeGap });
  return buildBandCells({ image, bands, separators });
};

const groupLineCoordinates = (coordinates: number[]): number[] => {
  const groups: number[][] = [];
  for (const coordinate of coordinates) {
    const last = groups.at(-1);
    if (last && coordinate - (last.at(-1) ?? coordinate) <= 2) {
      last.push(coordinate);
    } else {
      groups.push([coordinate]);
    }
  }
  return groups.map((group) => group[Math.floor(group.length / 2)] ?? 0);
};

const cropRgbaImage = (
  image: RgbaImage,
  bounds: { x: number; y: number; width: number; height: number },
): RgbaImage => {
  const width = Math.max(1, Math.round(bounds.width));
  const height = Math.max(1, Math.round(bounds.height));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const source =
      ((Math.round(bounds.y) + y) * image.width + Math.round(bounds.x)) * 4;
    data.set(image.data.subarray(source, source + width * 4), y * width * 4);
  }
  return { width, height, data };
};

export const hasDarkBackground = (image: RgbaImage): boolean => {
  const border = new Set<number>();
  for (let x = 0; x < image.width; x += 1) {
    border.add(x);
    border.add((image.height - 1) * image.width + x);
  }
  for (let y = 0; y < image.height; y += 1) {
    border.add(y * image.width);
    border.add(y * image.width + image.width - 1);
  }
  let dark = 0;
  for (const pixel of border) {
    const offset = pixel * 4;
    if (readLuminanceAt({ image, offset }) < 100) {
      dark += 1;
    }
  }
  return border.size > 0 && dark / border.size >= 0.6;
};

const identityPoint = (point: { x: number; y: number }) => point;

const createDeskewMapper = (
  image: RgbaImage,
  angleDegrees: number,
): ((point: { x: number; y: number }) => { x: number; y: number }) => {
  const angle = (angleDegrees * Math.PI) / 180;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const centerX = image.width / 2;
  const centerY = image.height / 2;
  return (point) => ({
    x:
      (point.x - centerX) * cosine -
      (point.y - centerY) * sine +
      centerX,
    y:
      (point.x - centerX) * sine +
      (point.y - centerY) * cosine +
      centerY,
  });
};

const createCurvatureMapper = (
  image: RgbaImage,
  curvature: number,
): ((point: { x: number; y: number }) => { x: number; y: number }) => {
  return (point) => {
    const normalizedX =
      (point.x / Math.max(image.width - 1, 1)) * 2 - 1;
    const verticalShift =
      curvature * image.height * (1 - normalizedX * normalizedX);
    return { x: point.x, y: point.y - verticalShift };
  };
};

const buildBaseVariants = ({
  image,
  options,
}: {
  image: RgbaImage;
  options: PreprocessingOptions;
}): { variants: PreprocessingVariant[]; grayscale: RgbaImage } => {
  const variants: PreprocessingVariant[] = [
    { id: "raw", image: cloneImage(image), mapPointToInput: identityPoint },
  ];
  const grayscale = toGrayscale(image);
  if (options.toggles.contrast) {
    variants.push({
      id: "grayscale_clahe",
      image: applyLocalContrast(grayscale),
      mapPointToInput: identityPoint,
    });
  }
  if (options.toggles.inverted && hasDarkBackground(image)) {
    variants.push({
      id: "inverted",
      image: invertImage(image),
      mapPointToInput: identityPoint,
    });
  }
  return { variants, grayscale };
};

const buildDenoisedVariant = ({
  options,
  grayscale,
}: {
  options: PreprocessingOptions;
  grayscale: RgbaImage;
}): PreprocessingVariant | null => {
  if (!options.toggles.denoise) return null;
  return {
    id: "denoised",
    image: removeLightNoise(grayscale),
    mapPointToInput: identityPoint,
  };
};

const buildUpscaledVariant = ({
  image,
  options,
  grayscale,
}: {
  image: RgbaImage;
  options: PreprocessingOptions;
  grayscale: RgbaImage;
}): PreprocessingVariant | null => {
  if (!options.toggles.upscale) return null;
  if (Math.min(image.width, image.height) >= 900) return null;
  return {
    id: "upscaled",
    image: upscaleImage(grayscale),
    mapPointToInput: (point) => ({ x: point.x / 2, y: point.y / 2 }),
  };
};

const buildDeskewedVariant = ({
  image,
  options,
  grayscale,
}: {
  image: RgbaImage;
  options: PreprocessingOptions;
  grayscale: RgbaImage;
}): PreprocessingVariant | null => {
  if (!options.toggles.deskew || !options.skewDegrees) return null;
  return {
    id: "deskewed",
    image: deskewImage(grayscale, options.skewDegrees),
    mapPointToInput: createDeskewMapper(image, options.skewDegrees),
  };
};

const buildCurvatureVariant = ({
  image,
  options,
  grayscale,
}: {
  image: RgbaImage;
  options: PreprocessingOptions;
  grayscale: RgbaImage;
}): PreprocessingVariant | null => {
  if (!options.toggles.curvature || !options.curvature) return null;
  return {
    id: "curvature_corrected",
    image: correctMildCurvature(grayscale, options.curvature),
    mapPointToInput: createCurvatureMapper(image, options.curvature),
  };
};

const buildStrokeVariant = ({
  options,
  grayscale,
}: {
  options: PreprocessingOptions;
  grayscale: RgbaImage;
}): PreprocessingVariant | null => {
  if (!options.toggles.strokeWeight || !options.strokeAdjustment) return null;
  return {
    id: `stroke_${options.strokeAdjustment}`,
    image: adjustStrokeWeight(grayscale, options.strokeAdjustment),
    mapPointToInput: identityPoint,
  };
};

const buildSegmentedVariants = ({
  image,
  options,
}: {
  image: RgbaImage;
  options: PreprocessingOptions;
}): PreprocessingVariant[] => {
  if (!options.includeSegmentedRowsAndCells) return [];
  return segmentImageIntoRowsAndCells(image).map((band) => ({
    id: `segmented_${band.id}`,
    image: band.image,
    mapPointToInput: (point) => ({
      x: point.x + band.bounds.x,
      y: point.y + band.bounds.y,
    }),
  }));
};

const buildAdvancedVariants = ({
  image,
  options,
  grayscale,
}: {
  image: RgbaImage;
  options: PreprocessingOptions;
  grayscale: RgbaImage;
}): PreprocessingVariant[] => {
  const candidates = [
    buildDenoisedVariant({ options, grayscale }),
    buildUpscaledVariant({ image, options, grayscale }),
    buildDeskewedVariant({ image, options, grayscale }),
    buildCurvatureVariant({ image, options, grayscale }),
    buildStrokeVariant({ options, grayscale }),
  ];
  const variants = candidates.filter(
    (candidate): candidate is PreprocessingVariant => candidate !== null,
  );
  variants.push(...buildSegmentedVariants({ image, options }));
  return variants;
};

const shouldAddAdvancedVariants = (options: PreprocessingOptions): boolean => {
  if (!options.includeAdvanced) return false;
  if (options.remainingBudgetMs <= 0) return false;
  return options.confidence < options.minimumConfidence;
};

export const createPreprocessingVariants = (
  image: RgbaImage,
  options: PreprocessingOptions,
): PreprocessingVariant[] => {
  const { variants, grayscale } = buildBaseVariants({ image, options });
  if (shouldAddAdvancedVariants(options)) {
    variants.push(...buildAdvancedVariants({ image, options, grayscale }));
  }
  const gridLineCues = options.toggles.gridLines
    ? detectGridLines(image)
    : undefined;
  return variants.map((variant) => ({ ...variant, gridLineCues }));
};
