# Offline nutrition-label scanning

The deterministic engine in this folder parses OCR reads, preserves field
provenance, and abstains on unsupported or uncertain values. It makes no cloud
requests and does not use an LLM/VLM or barcode scanning. Capture and review
entry points are controlled by the single `nutritionLabelLabEnabled` flag,
which **defaults to `true` (enabled)**.

## Module map

- **Public barrel**: `index.ts` re-exports audit, capture, coordinates, diagnostics, fixture provider, engine, evaluation, lab sessions, normalization, parser, preprocessing, review, replay, release gates, rulesets/v1, segmentation, and types.
- **Deterministic pipeline**: `engine.ts`, `parser.ts`, `rulesets/v1.ts`, `normalization.ts`, `capture.ts`, `coordinates.ts`, `preprocessing.ts`, `segmentation.ts`, `types.ts`, `imageProcessingWorker.js` + `WebWorkerImageProcessor.web.ts`.
- **Platform adapters**: `expoImageProcessor.ts` with platform files (`.native.ts`/`.web.ts`), `expoPixelCodec.native.ts`/`.web.ts`, `pixelCodec.ts`, `NodeSharpImageProcessor.node.ts` (evaluation CLI), and `ocr/NativeLatinOcrProvider.native.ts`, `ocr/TesseractWebOcrProvider.web.ts`, `ocr/TesseractNodeOcrProvider.node.ts`, `FixtureOcrProvider.ts`.
- **Lab runtime, review, and artifacts**: `labRuntime.ts`/`.native.ts`/`.web.ts`, `labSessionStore.ts`/`.native.ts`/`.web.ts`, `labSessions.ts`, `review.ts`, `replayBundle.ts`, `audit.ts`, `diagnostics.ts`, `releaseGates.ts`, `evaluation.ts`.
- **Tests**: `__tests__/nutritionLabel.test.ts` and `__tests__/WebWorkerImageProcessor.test.ts`.

## Adapters and capability reporting

- `ExpoNutritionImageProcessor` uses `expo-image-manipulator` to decode,
  orient, crop, and encode images. The web pixel codec uses Canvas; the native
  codec uses React Native Skia. Both run the same deterministic grayscale,
  CLAHE-like local contrast, denoise, conditional dark-table inversion,
  upscale, deskew, curvature, stroke-weight, segmentation, and glare-mask
  operations. Candidate OCR boxes map back through their scale/deskew/cell
  transforms and crop bounds to the oriented source-image coordinate frame.
- `TesseractWebOcrProvider` requires worker, core, and both compressed language
  models to be available from the same application origin. It lazily verifies
  and caches those assets in Cache Storage before starting OCR and advertises
  Arabic, English, and bounding-box support only after verification. It does
  not retrieve OCR assets from a third-party origin.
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

The staging script runs automatically before `npm start`, `npm run dev`,
`npm run web`, and `npm run build`. It skips up-to-date files and only copies
missing or changed assets; run `npm run nutrition:ocr:assets -- --force` to
force a full refresh.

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

The Web image processor runs in a dedicated worker and serializes image
operations. Inputs are limited to 25 MiB and 48 megapixels, then resized to a
maximum 3000-pixel edge. Crop, preprocessing, OCR, and parse time are recorded;
`worker_oom` and `ocr_unavailable` are explicit failures. Every lab run disposes
both image and OCR workers and revokes temporary object URLs. Browser support
for `Worker`, `OffscreenCanvas`, transferable `ImageBitmap`, Cache Storage, and
WebAssembly is required; older or memory-constrained browsers should remain
on the normal flow.

## Resilience pipeline, budgets, and recovery

Capture runs through a bounded, cancellable local pipeline rather than
uncoordinated retries:

- **Pre-OCR quality gate**: `preflight.ts` checks frame/crop dimensions
  (minimum edges, 48 MP cap), luminance contrast, and clipped-glare ratio
  before a Web OCR worker is created. `preflightImage.web.ts` samples the
  active crop at a bounded 128px edge; native preflight validates dimensions
  only. Failures raise `CAPTURE_QUALITY_WARNING`
  (`NutritionLabCaptureQualityError`) with specific issues so the UI prompts
  reframing without spending WASM memory.
- **Serialized controller**: `labRunController.ts` executes one scan at a time,
  caps pending runs, enforces a 45s per-run timeout, and supports
  `runId`/abort cancellation. The scan hook cancels active runs on unmount,
  blur/tab switch, backgrounding, photo change, or session change, and ignores
  stale results.
- **Budgeted OCR calls**: `ocrBudget.ts` wraps every OCR call with a 15s
  timeout, a 10-call cap per capture, and abort handling. `engine.ts` stops
  remaining candidate variants after fatal worker failures and keeps the best
  partial result with `engineFailure` diagnostics when possible; recoverable
  stabilization preserves the initial read if a repeat read crashes.
- **Worker fault containment**: `TesseractWebOcrProvider` passes a
  non-throwing `errorHandler`, listens for raw worker `error`/`messageerror`
  events, races recognition against active faults, catches queue tails, and
  terminates the worker on fatal faults such as `M_ID`/`200.js`. The first
  fault allows one controlled lazy re-initialization; the second opens a
  circuit breaker (`ocr_circuit_open`). `resetEngine` is the explicit recovery
  path. Every recognition path catches internal rejections so worker faults do
  not escape as unhandled promise rejections.
- **Error taxonomy and recovery UI**: `errors.ts` separates
  `CAPTURE_QUALITY_WARNING` from `OCR_ENGINE_FAILURE` (including timeout,
  budget, unavailable, OOM, engine failure, and circuit-open diagnostics).
  The screen shows category-specific primary messaging, retry with bounded
  backoff (initial attempt plus up to two retries), manual entry/continue
  editing, sanitized replay export, and back actions. Retrying an open circuit
  resets the engine first. An error boundary wraps the lab surface with
  deterministic reset/back actions.
- **Field-level confidence**: `review.ts` classifies each field as `verified`,
  `needs_review`, or `empty`; the review UI shows per-field and summary
  confidence states. Persistence failures keep edits locally and report an
  explicit local-only error. Manual fallback creates an editable,
  unconfirmed record with manual provenance.
- **Sanitized diagnostics and replay**: replay bundles include the diagnostic
  category/code, error name/message, stage, session/run IDs, frame dimensions,
  and active crop bounds with `blob:`/`data:` and token-like text redacted.
  Failure-only replay exports are deterministic ZIPs with `diagnostics.json`
  and `ground_truth.json`. The staging script also copies the bundled
  `worker.min.js.map` when available so OCR stack traces remain readable.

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
  "manuallyEditedFieldCount": 1,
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

Optional report profiles and acceptance budgets:

```sh
npm run nutrition:ocr:evaluate -- --provider fixtures \
  --input /path/to/recorded-fixtures --output /tmp/run_a \
  --batch batch-01 \
  --profile eg_gso --max-worker-p95-ms 10000 --max-ui-p95-ms 15000 \
  --max-memory-mb 1024 --max-timeout-ms 60000
npm run nutrition:ocr:diff -- /tmp/run_a/report.json /tmp/run_b/report.json
```

Profiles (`eg_gso`, `us_fda`, `eu`) annotate the report with a composite
`ruleset_version` and perform non-mutating canonical-unit consistency checks;
they currently share the same generic unit checks and do not encode
region-specific statutory thresholds. They do not claim full regulatory
compliance or rewrite extracted values. The
diff report identifies TP/FP/FN/abstention transitions, error-attribution
changes keyed by OCR/ruleset versions, and changes to the winning preprocessing
variant. OCR CER/WER is tracked separately from parser/layout indicators.
The evaluator separates column-swap and alias-collision FP/FN counts when the
fixture is tagged accordingly. Use recorded OCR fixtures to verify each gate
before running hardware OCR.

Each manifest must have a non-empty verified `groundTruth` and a recognized
failure mode (`bold_blur`, `cylinder_curve`, `specular_glare`, `column_swap`,
`rtl_ltr_mix`, `edge_clip`, `alias_collision`, or `sub_line_leakage`). The JSON report records the winning variant,
engine/ruleset versions, stage latency, per-nutrient TP/FP/FN, exact-match
rate, CER/WER when expected text is present, and missing/glare counts. Failed
scans export diagnostics, raw OCR, glare masks, and available crop/candidate
images to `output/failed/<id>/`. Temporary intermediate images are stored under
`output/work/`.
Supply `manuallyEditedFieldCount` only when verified review data exists;
otherwise manual-edit rate is reported as `null`, not as a misleading zero.

The harness immediately exits non-zero on a typed zero-coercion error, including
the `missing`, glare, crop, layout, column-order, and ambiguity abstention
flags. It records TP/FP/FN, combined FP+FN, abstention, and glare outcome
counts, and
enforces configurable p95 worker/UI-proxy latency, memory, and per-scan timeout
budgets. Since fixture mode does not execute the UI, its `uiP95Ms` value is the
end-to-end scan pipeline latency, not a measured rendered-frame latency. Keep
`workerP95Ms` is also a Node-harness crop/preprocessing/OCR stage proxy; it is
not browser Worker instrumentation. `peakMemoryMb` is the Node process high
water mark, not isolated browser-worker memory. `timeoutMs` is measured per
fixture and enforced by the harness. Keep before/after reports with the same
fixture IDs and do not modify `rulesets/v1` during the initial trial. Open a
new ruleset version only after recurring defects have been confirmed against
ground truth.

The `Offline nutrition-label gates` GitHub Actions workflow runs the focused
engine, worker, CLI, lint, and type-check suites for relevant pull requests and
pushes. Real-photo performance/accuracy acceptance still requires approved
local batch data; the CI tests do not invent image-accuracy results.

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

## Rollout, privacy, and retention

1. `nutritionLabelLabEnabled` **defaults to `true`** in
   `src/components/shared/featureFlags.ts`. The Lab / Shadow toggle on the
   photo upload and lab screens also defaults to enabled so capture, review,
   and local replay work directly. Normal food lookup and save remain
   independent.
2. Confirm same-origin Web assets (staged automatically into
   `public/nutrition-ocr/` before web scripts run) and browser capability before
   running web OCR.
   Native Latin OCR (`@react-native-ml-kit/text-recognition`) remains
   English/Latin-only; unsupported Arabic requests abstain explicitly.
3. Build the `run_a` fixture baseline with 15–25 manually verified,
   rights-cleared packages, ideally covering `bold_blur`, `cylinder_curve`,
   `specular_glare`, `column_swap`, `rtl_ltr_mix`, and `edge_clip`. Do not add
   private photos to source control.
4. Use stable fixture IDs for each `run_b`; inspect outcome flips, CER/WER,
   parser/layout attribution, and winning-variant changes before changes to
   parsing rules.
5. Roll back immediately by setting `EXPO_PUBLIC_NUTRITION_LABEL_LAB_ENABLED=false`,
   setting `globalThis.__NUFI_FEATURE_FLAGS__ = { nutritionLabelLabEnabled: false }`,
   or changing `DEFAULT_FLAGS.nutritionLabelLabEnabled` back to `false`. It
   gates lab capture, framing additions, Web image processing/OCR, local review,
   and replay export.

Lab artifacts are local only. Native and Web records are retained for at most
7 days and capped at 50 records; replay PNGs are stripped of ancillary metadata
including EXIF/text chunks, and the exported `ground_truth.json` is blank.
Web artifact blobs live in Cache Storage and OCR assets are cached in the
browser; clearing site storage removes them. Native temporary image files live
in the application cache and are cleaned with expired records. Exported ZIPs
are user-owned files and are not automatically deleted. The replay archive
contains crops, variants, glare mask, raw OCR, coordinates, and session/version
metadata, so treat it as sensitive even after EXIF stripping.

`rulesets/v1` remains deeply frozen. Trial fixes go into tests/evaluation
diagnostics first. Version a `v2` ruleset only after the baseline is reviewed;
regional profiles are labels for consistency checks, not regulatory approvals.
Camera and Web upload expose three normalized ROI presets (full image, label,
and tight label). The selected preset is converted to exact orientation-corrected
source pixels before the processor runs, so crop bounds and replay provenance
share the same source-coordinate frame. Partial-crop detection combines image
edge geometry and OCR-line boundary evidence.
Current capture is a manual still-image freeze. The Lab runtime repeats OCR on
that frozen crop for two matching reads (up to three attempts), applies
geometry-drift reset, and records the count. This checks repeat-read stability
for a still; it is not independent video-frame sampling. Intra-session
reconciliation only uses records marked stable and sends mismatches to explicit
per-frame choices; it never averages conflicting values. The adapters do not
claim continuous native/Web video-frame OCR.
No real-device accuracy, browser performance, or regulatory compliance is
claimed until measured on the target hardware and approved data.

Run the deterministic unit tests with:

```sh
npx jest src/utils/nutritionLabel src/screens/nutritionLabelLab --runInBand
```

These tests validate parsing and abstention rules, fixture capabilities,
coordinate mapping, image variants, diagnostics, preflight/error taxonomy,
serialized budgets, worker fault containment, recoverable stabilization,
sanitized replay, recovery UI behavior, and metric calculations. They do not
substitute for real-package-photo accuracy measurements.
