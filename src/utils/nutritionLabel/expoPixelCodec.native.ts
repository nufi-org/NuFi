import {
  AlphaType,
  ColorType,
  ImageFormat,
  Skia,
} from "@shopify/react-native-skia";
import { File, Paths } from "expo-file-system";
import type { PixelCodec } from "./pixelCodec";

let outputSequence = 0;

export const createExpoPixelCodec = (): PixelCodec => ({
  read: async (imageUri) => {
    const encoded = await Skia.Data.fromURI(imageUri);
    const image = Skia.Image.MakeImageFromEncoded(encoded);
    if (!image) throw new Error("Skia could not decode the local image.");
    const width = image.width();
    const height = image.height();
    const pixels = image.readPixels(0, 0, {
      width,
      height,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Unpremul,
    });
    image.dispose();
    if (
      !(pixels instanceof Uint8Array) ||
      pixels.length !== width * height * 4
    ) {
      throw new Error("Skia could not read RGBA pixel data for this image.");
    }
    return { width, height, data: new Uint8ClampedArray(pixels) };
  },
  write: async (image) => {
    const bitmap = Skia.Image.MakeImage(
      {
        width: image.width,
        height: image.height,
        colorType: ColorType.RGBA_8888,
        alphaType: AlphaType.Unpremul,
      },
      Skia.Data.fromBytes(
        new Uint8Array(
          image.data.buffer,
          image.data.byteOffset,
          image.data.byteLength,
        ),
      ),
      image.width * 4,
    );
    if (!bitmap)
      throw new Error("Skia could not encode processed image pixels.");
    const bytes = bitmap.encodeToBytes(ImageFormat.PNG);
    bitmap.dispose();
    if (bytes.length === 0)
      throw new Error("Skia returned an empty PNG encoding.");
    const file = new File(
      Paths.cache,
      `nufi-nutrition-variant-${Date.now()}-${outputSequence++}.png`,
    );
    await file.write(bytes);
    return file.uri;
  },
});
