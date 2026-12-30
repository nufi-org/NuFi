const crops = new Map();
let requestQueue = Promise.resolve();

const nowMs = () =>
  typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : Date.now();

const yieldToWorkerEventLoop = () => {
  const scheduler = globalThis.scheduler;
  if (scheduler && typeof scheduler.yield === "function") {
    return scheduler.yield();
  }
  if (typeof MessageChannel === "function") {
    return new Promise((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = () => {
        channel.port1.close();
        resolve();
      };
      channel.port2.postMessage(null);
    });
  }
  return new Promise((resolve) => setTimeout(resolve, 0));
};

const createCooperativeYield = (budgetMs = 8) => {
  let sliceStartedAt = nowMs();
  return async () => {
    if (nowMs() - sliceStartedAt < budgetMs) return;
    await yieldToWorkerEventLoop();
    sliceStartedAt = nowMs();
  };
};

const resolveWorkerErrorCode = ({ error, message }) => {
  if (error instanceof RangeError) return "worker_oom";
  return /out of memory|allocation failed/i.test(message)
    ? "worker_oom"
    : "ocr_unavailable";
};

const handleWorkerRequest = async (data) => {
  if (data.type === "crop") {
    await cropImage(data);
    return;
  }
  if (data.type === "variants") {
    await createVariants(data);
    return;
  }
  if (data.type === "release") {
    crops.delete(data.imageId);
    self.postMessage({ requestId: data.requestId, ok: true });
    return;
  }
  throw new Error("Unknown nutrition image worker request.");
};

const processWorkerRequest = async (data) => {
  try {
    await handleWorkerRequest(data);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const workerCode = resolveWorkerErrorCode({ error, message });
    self.postMessage({
      requestId: data.requestId,
      error: { code: workerCode, message },
    });
  }
};

self.onmessage = ({ data }) => {
  requestQueue = requestQueue.then(() => processWorkerRequest(data));
  return requestQueue;
};

const clamp = (value, minimum, maximum) =>
  Math.min(maximum, Math.max(minimum, value));

const computeCropBounds = ({
  bitmap,
  region,
  originalWidth,
  originalHeight,
}) => {
  const scaleX = bitmap.width / originalWidth;
  const scaleY = bitmap.height / originalHeight;
  const left = clamp(Math.floor(region.x * scaleX), 0, bitmap.width);
  const top = clamp(Math.floor(region.y * scaleY), 0, bitmap.height);
  const right = clamp(
    Math.ceil((region.x + region.width) * scaleX),
    0,
    bitmap.width,
  );
  const bottom = clamp(
    Math.ceil((region.y + region.height) * scaleY),
    0,
    bitmap.height,
  );
  return { scaleX, scaleY, left, top, right, bottom };
};

const createCropSurface = ({
  bitmap,
  left,
  top,
  right,
  bottom,
}) => {
  if (right <= left || bottom <= top) {
    bitmap.close();
    throw new Error("The nutrition label ROI does not intersect the image.");
  }
  const canvas = new OffscreenCanvas(right - left, bottom - top);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) {
    bitmap.close();
    throw new Error("OffscreenCanvas 2D context is unavailable.");
  }
  return { canvas, context };
};

const extractCropPixels = ({ bitmap, bounds }) => {
  const { canvas, context } = createCropSurface({ bitmap, ...bounds });
  context.drawImage(
    bitmap,
    bounds.left,
    bounds.top,
    bounds.right - bounds.left,
    bounds.bottom - bounds.top,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  bitmap.close();
  return { canvas, pixels };
};

const resolveCropSourceBounds = ({ bounds }) => ({
  x: bounds.left / bounds.scaleX,
  y: bounds.top / bounds.scaleY,
  width: (bounds.right - bounds.left) / bounds.scaleX,
  height: (bounds.bottom - bounds.top) / bounds.scaleY,
});

const samplePercentileFromHistogram = ({ histogram, total, fraction }) => {
  if (total <= 0) return 0;
  const target = Math.max(1, Math.ceil(total * fraction));
  let cumulative = 0;
  for (let index = 0; index < histogram.length; index += 1) {
    cumulative += histogram[index];
    if (cumulative >= target) return index;
  }
  return histogram.length - 1;
};

const addPreflightSample = ({ data, offset, accumulator }) => {
  if ((data[offset + 3] ?? 255) < 16) return;
  const red = data[offset] ?? 0;
  const green = data[offset + 1] ?? 0;
  const blue = data[offset + 2] ?? 0;
  const luminance = grayAt(data, offset);
  accumulator.histogram[luminance] += 1;
  const brightness = Math.max(red, green, blue);
  const saturation = brightness - Math.min(red, green, blue);
  if (brightness >= 248 && saturation <= 18) accumulator.clipped += 1;
  if (luminance < 110) accumulator.darkInk += 1;
  accumulator.total += 1;
};

const collectPreflightSamples = ({ width, height, data }) => {
  const totalPixels = Math.max(1, width * height);
  const stride = Math.max(1, Math.ceil(Math.sqrt(totalPixels / 4096)));
  const accumulator = {
    histogram: new Uint32Array(256),
    total: 0,
    clipped: 0,
    darkInk: 0,
  };
  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const offset = (y * width + x) * 4;
      addPreflightSample({ data, offset, accumulator });
    }
  }
  return accumulator;
};

const finalizePreflightMetrics = ({
  histogram,
  total,
  clipped,
  darkInk,
}) => {
  if (total === 0) return { contrast: 0, clippedGlareRatio: 1 };
  const low = samplePercentileFromHistogram({
    histogram,
    total,
    fraction: 0.05,
  });
  const high = samplePercentileFromHistogram({
    histogram,
    total,
    fraction: 0.95,
  });
  const rawClippedRatio = clipped / total;
  const paperWhiteBackground =
    rawClippedRatio >= 0.45 && darkInk / total >= 0.005;
  return {
    contrast: high - low,
    clippedGlareRatio: paperWhiteBackground ? 0 : rawClippedRatio,
  };
};

const calculatePreflightMetrics = (image) => {
  if (!isFinitePositiveDimension({ width: image.width, height: image.height })) {
    return { contrast: 0, clippedGlareRatio: 1 };
  }
  return finalizePreflightMetrics(collectPreflightSamples(image));
};

const isFinitePositiveDimension = ({ width, height }) => {
  if (width <= 0) return false;
  return height > 0;
};

const computeCropQuality = ({
  pixels,
  sourceBounds,
  originalWidth,
  originalHeight,
}) => {
  const glare = detectGlare(pixels);
  const preflight = calculatePreflightMetrics(pixels);
  const qualityMetrics = {
    blurScore: calculateBlurScore(pixels),
    glareRatio: glare.ratio,
    roiCoverage:
      (sourceBounds.width * sourceBounds.height) /
      Math.max(originalWidth * originalHeight, 1),
    contrast: preflight.contrast,
    clippedGlareRatio: preflight.clippedGlareRatio,
  };
  return { glare, qualityMetrics };
};

const isPartialCrop = ({ region, originalWidth, originalHeight }) => {
  if (region.x < 0) return true;
  if (region.y < 0) return true;
  if (region.x + region.width > originalWidth) return true;
  return region.y + region.height > originalHeight;
};

const buildOccludedBounds = ({ glare, sourceBounds }) =>
  glare.mask.flatMap((isGlare, index) => {
    if (!isGlare) return [];
    const x = index % glare.columns;
    const y = Math.floor(index / glare.columns);
    return [
      {
        x: sourceBounds.x + (x / glare.columns) * sourceBounds.width,
        y: sourceBounds.y + (y / glare.rows) * sourceBounds.height,
        width: sourceBounds.width / glare.columns,
        height: sourceBounds.height / glare.rows,
      },
    ];
  });

const cropImage = async ({
  requestId,
  imageId,
  bitmap,
  originalWidth,
  originalHeight,
  region,
}) => {
  if (crops.size >= 3) crops.delete(crops.keys().next().value);
  const bounds = computeCropBounds({
    bitmap,
    region,
    originalWidth,
    originalHeight,
  });
  const { canvas, pixels } = extractCropPixels({ bitmap, bounds });
  const sourceBounds = resolveCropSourceBounds({ bounds });
  await yieldToWorkerEventLoop();
  const { glare, qualityMetrics } = computeCropQuality({
    pixels,
    sourceBounds,
    originalWidth,
    originalHeight,
  });
  await yieldToWorkerEventLoop();
  const blob = await canvas.convertToBlob({ type: "image/png" });
  crops.set(imageId, { pixels, qualityMetrics, glare, sourceBounds });
  self.postMessage({
    requestId,
    ok: true,
    imageId,
    width: canvas.width,
    height: canvas.height,
    blob,
    sourceBounds,
    qualityMetrics,
    glareOccluded: glare.occluded,
    partialCrop: isPartialCrop({ region, originalWidth, originalHeight }),
    glareMask: {
      width: glare.columns,
      height: glare.rows,
      values: glare.mask,
    },
    occludedBounds: buildOccludedBounds({ glare, sourceBounds }),
  });
};

const createVariants = async ({ requestId, imageId, variantLimit }) => {
  const cached = crops.get(imageId);
  if (!cached) throw new Error("The worker crop has expired.");
  const variants = [{ id: "raw", pixels: cached.pixels, pointScale: 1 }];
  variants.push({
    id: "grayscale_clahe",
    pixels: await localContrast(cached.pixels),
    pointScale: 1,
  });
  await yieldToWorkerEventLoop();
  if (hasDarkBackground(cached.pixels)) {
    variants.push({
      id: "inverted",
      pixels: await invert(cached.pixels),
      pointScale: 1,
    });
    await yieldToWorkerEventLoop();
  }
  if (Math.min(cached.pixels.width, cached.pixels.height) < 900) {
    variants.push({
      id: "upscaled",
      pixels: await upscale(cached.pixels),
      pointScale: 0.5,
    });
  }
  const selected = variants.slice(0, Math.max(1, variantLimit));
  const outputs = [];
  for (const { id, pixels, pointScale } of selected) {
    await yieldToWorkerEventLoop();
    outputs.push({
      id,
      width: pixels.width,
      height: pixels.height,
      pointScale,
      blob: await pixelsToBlob(pixels),
    });
  }
  crops.delete(imageId);
  self.postMessage({ requestId, ok: true, variants: outputs });
};

const computeLuminancePlane = ({ width, height, data }) => {
  const pixelCount = width * height;
  const luminance = new Uint8Array(pixelCount);
  for (let index = 0, offset = 0; index < pixelCount; index += 1, offset += 4) {
    luminance[index] = grayAt(data, offset);
  }
  return luminance;
};

const collectTileHistogram = ({
  luminance,
  width,
  left,
  top,
  right,
  bottom,
}) => {
  const histogram = new Uint32Array(256);
  let count = 0;
  for (let y = top; y < bottom; y += 1) {
    let rowOffset = y * width + left;
    for (let x = left; x < right; x += 1, rowOffset += 1) {
      histogram[luminance[rowOffset]] += 1;
      count += 1;
    }
  }
  return { histogram, count };
};

const buildContrastLut = ({ histogram, count }) => {
  const clipLimit = Math.max(1, Math.floor((count / 256) * 2));
  let excess = 0;
  for (let index = 0; index < histogram.length; index += 1) {
    if (histogram[index] > clipLimit) {
      excess += histogram[index] - clipLimit;
      histogram[index] = clipLimit;
    }
  }
  const floorExcess = Math.floor(excess / 256);
  const map = new Uint8Array(256);
  let cumulative = 0;
  const denominator = Math.max(count, 1);
  for (let index = 0; index < map.length; index += 1) {
    histogram[index] += floorExcess;
    cumulative += histogram[index];
    map[index] = Math.round((cumulative * 255) / denominator);
  }
  return map;
};

const writeTileContrast = ({
  output,
  luminance,
  map,
  width,
  left,
  top,
  right,
  bottom,
}) => {
  for (let y = top; y < bottom; y += 1) {
    let pixelIndex = y * width + left;
    for (let x = left; x < right; x += 1, pixelIndex += 1) {
      const offset = pixelIndex * 4;
      const value = map[luminance[pixelIndex]];
      output[offset] = value;
      output[offset + 1] = value;
      output[offset + 2] = value;
    }
  }
};

const localContrast = async ({ width, height, data }) => {
  const output = new Uint8ClampedArray(data);
  const luminance = computeLuminancePlane({ width, height, data });
  const tileSize = 32;
  const maybeYield = createCooperativeYield();
  for (let top = 0; top < height; top += tileSize) {
    for (let left = 0; left < width; left += tileSize) {
      const right = Math.min(left + tileSize, width);
      const bottom = Math.min(top + tileSize, height);
      const { histogram, count } = collectTileHistogram({
        luminance,
        width,
        left,
        top,
        right,
        bottom,
      });
      const map = buildContrastLut({ histogram, count });
      writeTileContrast({
        output,
        luminance,
        map,
        width,
        left,
        top,
        right,
        bottom,
      });
      await maybeYield();
    }
  }
  return new ImageData(output, width, height);
};

const invert = async ({ width, height, data }) => {
  const output = new Uint8ClampedArray(data.length);
  const maybeYield = createCooperativeYield();
  for (let offset = 0, row = 0; offset < data.length; offset += 4) {
    const value =
      255 -
      Math.round(
        (data[offset] * 299 + data[offset + 1] * 587 + data[offset + 2] * 114) /
          1000,
      );
    output[offset] = value;
    output[offset + 1] = value;
    output[offset + 2] = value;
    output[offset + 3] = data[offset + 3];
    if ((offset & 4095) === 0) {
      row += 1;
      if (row % 16 === 0) await maybeYield();
    }
  }
  return new ImageData(output, width, height);
};

const upscale = async ({ width, height, data }) => {
  const nextWidth = width * 2;
  const nextHeight = height * 2;
  const output = new Uint8ClampedArray(nextWidth * nextHeight * 4);
  const maybeYield = createCooperativeYield();
  for (let y = 0; y < height; y += 1) {
    const sourceRow = y * width * 4;
    const topRow = y * 2 * nextWidth * 4;
    const bottomRow = topRow + nextWidth * 4;
    for (let x = 0; x < width; x += 1) {
      const source = sourceRow + x * 4;
      const red = data[source];
      const green = data[source + 1];
      const blue = data[source + 2];
      const alpha = data[source + 3];
      const topLeft = topRow + x * 8;
      output[topLeft] = red;
      output[topLeft + 1] = green;
      output[topLeft + 2] = blue;
      output[topLeft + 3] = alpha;
      output[topLeft + 4] = red;
      output[topLeft + 5] = green;
      output[topLeft + 6] = blue;
      output[topLeft + 7] = alpha;
      const bottomLeft = bottomRow + x * 8;
      output[bottomLeft] = red;
      output[bottomLeft + 1] = green;
      output[bottomLeft + 2] = blue;
      output[bottomLeft + 3] = alpha;
      output[bottomLeft + 4] = red;
      output[bottomLeft + 5] = green;
      output[bottomLeft + 6] = blue;
      output[bottomLeft + 7] = alpha;
    }
    await maybeYield();
  }
  return new ImageData(output, nextWidth, nextHeight);
};

const collectBorderSampleOffsets = ({ width, height }) => {
  const offsets = [];
  const stepX = Math.max(1, Math.floor(width / 64));
  const stepY = Math.max(1, Math.floor(height / 64));
  for (let x = 0; x < width; x += stepX) {
    offsets.push(x * 4);
    offsets.push(((height - 1) * width + x) * 4);
  }
  for (let y = 0; y < height; y += stepY) {
    offsets.push(y * width * 4);
    offsets.push((y * width + width - 1) * 4);
  }
  return offsets;
};

const hasDarkBackground = ({ width, height, data }) => {
  const offsets = collectBorderSampleOffsets({ width, height });
  const dark = offsets.filter((offset) => grayAt(data, offset) < 100).length;
  return offsets.length > 0 && dark / offsets.length >= 0.6;
};

const estimateDarkInkRatio = ({ width, height, data }) => {
  const stride = Math.max(1, Math.floor(Math.min(width, height) / 200));
  let dark = 0;
  let total = 0;
  for (let y = 0; y < height; y += stride) {
    for (let x = 0; x < width; x += stride) {
      const offset = (y * width + x) * 4;
      if ((data[offset + 3] ?? 255) < 16) continue;
      if (grayAt(data, offset) < 110) dark += 1;
      total += 1;
    }
  }
  return total === 0 ? 0 : dark / total;
};

const detectGlare = ({ width, height, data }) => {
  const columns = 16;
  const rows = 16;
  const mask = [];
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const x = Math.min(width - 1, Math.floor(((column + 0.5) / columns) * width));
      const y = Math.min(height - 1, Math.floor(((row + 0.5) / rows) * height));
      const offset = (y * width + x) * 4;
      const red = data[offset];
      const green = data[offset + 1];
      const blue = data[offset + 2];
      const brightness = Math.max(red, green, blue);
      const saturation = brightness - Math.min(red, green, blue);
      mask.push(brightness >= 238 && saturation <= 28);
    }
  }
  const count = mask.filter(Boolean).length;
  const ratio = count / Math.max(mask.length, 1);
  if (ratio >= 0.45 && estimateDarkInkRatio({ width, height, data }) >= 0.005) {
    return {
      mask: mask.map(() => false),
      columns,
      rows,
      ratio: 0,
      occluded: false,
    };
  }
  return { mask, columns, rows, ratio, occluded: ratio >= 0.02 };
};

const calculateBlurScore = ({ width, height, data }) => {
  const values = [];
  const stride = Math.max(1, Math.floor(Math.min(width, height) / 500));
  for (let y = stride; y < height - stride; y += stride * 2) {
    for (let x = stride; x < width - stride; x += stride * 2) {
      const center = grayAt(data, (y * width + x) * 4);
      const laplacian =
        grayAt(data, (y * width + x - stride) * 4) +
        grayAt(data, (y * width + x + stride) * 4) +
        grayAt(data, ((y - stride) * width + x) * 4) +
        grayAt(data, ((y + stride) * width + x) * 4) -
        4 * center;
      values.push(laplacian);
    }
  }
  if (values.length === 0) return 0;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
};

const pixelsToBlob = async (pixels) => {
  const canvas = new OffscreenCanvas(pixels.width, pixels.height);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("OffscreenCanvas 2D context is unavailable.");
  context.putImageData(pixels, 0, 0);
  return canvas.convertToBlob({ type: "image/png" });
};

const grayAt = (data, offset) =>
  Math.round(
    (data[offset] * 299 + data[offset + 1] * 587 + data[offset + 2] * 114) /
      1000,
  );
