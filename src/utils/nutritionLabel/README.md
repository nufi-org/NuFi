# Offline nutrition-label scanning

The deterministic engine in this folder parses OCR reads, preserves field
provenance, and abstains on unsupported or uncertain values. It makes no cloud
requests and does not use an LLM/VLM or barcode scanning. Image processing and
OCR are injected; no camera flow is changed or enabled by this module.

## Adapters and capability reporting

- `ExpoNutritionImageProcessor` uses `expo-image-manipulator` to decode,
  orient, crop, and encode images. The web pixel codec uses Canvas; the native
  codec uses React Native Skia. Both run the same deterministic grayscale,
  CLAHE-like local contrast, denoise, conditional dark-table inversion,
  upscale, deskew, curvature, stroke-weight, segmentation, and glare-mask
  operations. Candidate OCR boxes map back through their scale/deskew/cell
  transforms and crop bounds to the oriented source-image coordinate frame.
- `TesseractWebOcrProvider` requires worker, core, and both compressed language
  models to be available from the same application origin. It advertises
  Arabic, English, and bounding-box support only after all local assets have
  been checked. Its worker cache is disabled; it does not retrieve remote
  OCR assets.
- `TesseractNodeOcrProvider` loads bundled Arabic and English traineddata from
  npm packages into a local temporary directory and runs the OCR worker locally.
  It is intended for the evaluation CLI and local tooling.
- `NativeLatinOcrProvider` wraps the bundled ML Kit Latin provider for native
  builds. It explicitly reports `supportsArabic: false`; Arabic requests
  abstain and produce missing fields instead of invoking Latin OCR or claiming
  success. ML Kit confidence is not exposed by this adapter, so its conservative
  `0.5` value is uncalibrated and must not be treated as verified confidence.
- Every provider exposes `supportsArabic`, `supportsEnglish`,
  `hasBoundingBoxes`, and `ocrEngineVersion`. Engine results include capability
  warnings, unsupported scripts, winning variant, stage timings, glare mask,
  and raw OCR diagnostics. Missing and glare-occluded values remain explicit.
- The original string-returning `NutritionImageProcessor` contract and OCR
  providers without capability metadata remain accepted. Such legacy OCR
  providers retain English behavior but default to Arabic unsupported; new
  providers should declare all capability flags explicitly.

## Expo native setup (development client)

The project dependencies include `expo-image-manipulator`,
`@shopify/react-native-skia`, and `@react-native-ml-kit/text-recognition`.
After installing dependencies, regenerate native projects if they do not exist
and build a development client (ML Kit is a native module; Expo Go does not
include it):

```sh
npx expo prebuild
npx expo run:android
# or
npx expo run:ios
```

Import the platform-resolved image processor and the native OCR adapter from
the feature code (not the camera screen):

```ts
import { createExpoNutritionImageProcessor } from "@/utils/nutritionLabel/expoImageProcessor";
import { createNativeNutritionOcrProvider } from "@/utils/nutritionLabel/ocr/NativeLatinOcrProvider";

const imageProcessor = createExpoNutritionImageProcessor();
const ocr = createNativeNutritionOcrProvider();
```

`expoImageProcessor.native.ts` selects the Skia codec. The ML Kit adapter is
offline after the native model is installed with the app. It currently supports
Latin/English only on both iOS and Android; Arabic must remain disabled unless
an Arabic-capable offline native bridge is integrated and measured. Rebuild the
development client after changing native dependencies. No camera or save
behavior is wired by this setup.

## Expo web setup

Stage the Tesseract worker, WebAssembly core, and bundled English/Arabic model
files as same-origin static assets:

```sh
npm run nutrition:ocr:assets
npm run web
```

The generated `public/nutrition-ocr/` directory is ignored by Git. It must be
available from the same origin as the app; `TesseractWebOcrProvider.create`
checks each required file before reporting capability support. Construct it
with:

```ts
import { createTesseractWebOcrProvider } from "@/utils/nutritionLabel/ocr/TesseractWebOcrProvider";

const ocr = await createTesseractWebOcrProvider({
  workerUri: "/nutrition-ocr/worker.min.js",
  coreUri: "/nutrition-ocr/tesseract-core-lstm.wasm.js",
  languageDataUri: "/nutrition-ocr",
});
```

The web provider uses local Canvas pixel processing and local worker/model
assets only. Arabic OCR remains less reliable for mixed right-to-left Arabic
and left-to-right numerals/units, narrow columns, glare, and curved packaging.
In a generated smoke image, Arabic text with western digits produced the
expected nutrient value, while the Arabic-Indic digit `٥` was read as `0`;
this is a concrete model limitation, not a reason to normalize OCR output.
Review confidence and field provenance; do not automatically confirm fields
based on OCR alone. If browser Canvas, WebAssembly, or local assets are
unavailable, surface the error/capability state; do not claim OCR success.

## Real-photo and recorded-dump evaluation

Keep product photos and OCR dumps out of source control unless distribution
rights are explicit. Place each image and a `<name>.nutrition.json` manifest in
a local input folder. The manifest format is:

```json
{
  "id": "sample-label-01",
  "image": "sample-label-01.jpg",
  "region": { "x": 12, "y": 18, "width": 900, "height": 1200 },
  "locale": "en",
  "failureModes": ["specular_glare"],
  "expectedText": "Nutrition Facts ...",
  "groundTruth": [
    {
      "nutrientId": "protein",
      "basisId": "per_serving",
      "value": 5,
      "unit": "g"
    }
  ]
}
```

The region uses the orientation-corrected source-image pixel coordinate frame.
Ground truth must be manually verified. Run real local Tesseract OCR and
preprocessing with:

```sh
npm run nutrition:ocr:evaluate -- --input /path/to/photos --output /tmp/label-eval
```

For CI/Codespaces, use recorded local OCR dumps instead of attempting OCR on
the host. Add `ocrDump` with `cropUri`, `scripts` (`["eng"]`, `["ara"]`, or
both), and `rawOcr` matching the `OcrRead` shape and image dimensions. Then run:

```sh
npm run nutrition:ocr:evaluate -- --provider fixtures \
  --input /path/to/recorded-fixtures --output /tmp/label-eval
```

Each manifest must have a non-empty verified `groundTruth` and a recognized
failure mode (`bold_blur`, `cylinder_curve`, `specular_glare`, `column_swap`,
`rtl_ltr_mix`, or `edge_clip`). The JSON report records the winning variant,
engine/ruleset versions, stage latency, per-nutrient TP/FP/FN, exact-match
rate, CER/WER when expected text is present, and missing/glare counts. Failed
scans export diagnostics, raw OCR, glare masks, and available crop/candidate
images to `output/failed/<id>/`. Temporary intermediate images are stored under
`output/work/`.

With no approved photos/manifests, the CLI reports `imagesEvaluated: 0` and does
not manufacture OCR metrics. A fixture dump evaluates the recorded OCR output;
it is not a new recognition run and its results should be labeled accordingly.
No handset accuracy evaluation is claimed until real photos are supplied and
the native adapter is exercised on the target device.

## Rules, parser, and focused tests

`NUTRITION_RULESET_V1.version` is `1.0.0`. Dictionaries, aliases, units, and
separator behavior live in `rulesets/v1.ts`; unknown ruleset versions throw.
Ambiguous, unsupported, glare-obscured, low-confidence, or absent values remain
unconfirmed/null rather than being inferred from expected nutrition math.

Run the deterministic unit tests with:

```sh
npx jest src/utils/nutritionLabel/__tests__/nutritionLabel.test.ts --runInBand
```

These tests validate parsing and abstention rules, fixture capabilities,
coordinate mapping, image variants, diagnostics, and metric calculations. They
do not substitute for real-package-photo accuracy measurements.
