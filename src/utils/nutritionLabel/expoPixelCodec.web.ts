import type { PixelCodec } from "./pixelCodec";

export const createExpoPixelCodec = (): PixelCodec => ({
  read: async (imageUri) => {
    if (typeof document === "undefined") {
      throw new Error("Canvas pixel processing is unavailable in this web runtime.");
    }
    const response = await fetch(imageUri);
    if (!response.ok) {
      throw new Error(`Unable to read local image bytes (${response.status}).`);
    }
    const blob = await response.blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas 2D context is unavailable.");
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
    return {
      width: pixels.width,
      height: pixels.height,
      data: pixels.data,
    };
  },
  write: async (image) => {
    if (typeof document === "undefined") {
      throw new Error("Canvas pixel processing is unavailable in this web runtime.");
    }
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas 2D context is unavailable.");
    const pixels = new ImageData(
      new Uint8ClampedArray(image.data),
      image.width,
      image.height,
    );
    context.putImageData(pixels, 0, 0);
    return canvas.toDataURL("image/png");
  },
});
