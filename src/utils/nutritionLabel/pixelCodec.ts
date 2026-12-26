import type { RgbaImage } from "./capture";

export interface PixelCodec {
  read: (imageUri: string) => Promise<RgbaImage>;
  write: (image: RgbaImage) => Promise<string>;
}
