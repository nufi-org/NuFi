import TextRecognition from "@react-native-ml-kit/text-recognition";
import { Image, NativeModules } from "react-native";
import type {
  LocalOcrEngine,
  OcrCapabilities,
  OcrLine,
  OcrRead,
  OcrScript,
} from "../types";

const ENGINE_VERSION = "react-native-ml-kit-text-recognition/2.0.0+latin";

const getImageDimensions = (imageUri: string): Promise<{ width: number; height: number }> =>
  new Promise((resolve, reject) => {
    Image.getSize(
      imageUri,
      (width, height) => resolve({ width, height }),
      (error) => reject(new Error(`Unable to read local image dimensions: ${error}`)),
    );
  });

const collectLines = (
  result: Awaited<ReturnType<typeof TextRecognition.recognize>>,
): OcrLine[] =>
  result.blocks.flatMap((block) =>
    block.lines.flatMap((line) => {
      const frame = line.frame ?? block.frame;
      if (!line.text.trim()) return [];
      if (!frame) return [];
      if (frame.width <= 0) return [];
      if (frame.height <= 0) return [];
      return [
        {
          text: line.text,
          bounds: {
            x: frame.left,
            y: frame.top,
            width: frame.width,
            height: frame.height,
          },
          confidence: 0.5,
          tokens: line.elements.flatMap((element) =>
            element.frame && element.frame.width > 0 && element.frame.height > 0
              ? [
                  {
                    text: element.text,
                    bounds: {
                      x: element.frame.left,
                      y: element.frame.top,
                      width: element.frame.width,
                      height: element.frame.height,
                    },
                    confidence: 0.5,
                  },
                ]
              : [],
          ),
        },
      ];
    }),
  );

export class NativeLatinOcrProvider implements LocalOcrEngine {
  readonly version = ENGINE_VERSION;
  readonly capabilities: OcrCapabilities = {
    supportsArabic: false,
    supportsEnglish: Boolean(NativeModules.TextRecognition),
    hasBoundingBoxes: Boolean(NativeModules.TextRecognition),
    ocrEngineVersion: ENGINE_VERSION,
  };

  async recognize(
    imageUri: string,
    _region?: { x: number; y: number; width: number; height: number },
    scripts: OcrScript[] = ["eng"],
  ): Promise<OcrRead> {
    if (scripts.includes("ara")) {
      throw new Error(
        "Arabic OCR is unavailable in the native ML Kit Latin provider.",
      );
    }
    const [result, { width, height }] = await Promise.all([
      TextRecognition.recognize(imageUri),
      getImageDimensions(imageUri),
    ]);
    return {
      text: result.text,
      lines: collectLines(result),
      imageWidth: width,
      imageHeight: height,
      engineVersion: this.version,
    };
  }
}

export const createNativeNutritionOcrProvider = (): NativeLatinOcrProvider =>
  new NativeLatinOcrProvider();
