# Local nutrition-label scan foundation

This folder contains the deterministic, offline scan pipeline and pure domain
logic for nutrition-facts labels. It makes no network requests. OCR and
image-file encoding are injected through `LocalOcrEngine` and
`NutritionImageProcessor`, so native OCR providers can be swapped without
changing parsing, safety, or evaluation rules.

## Current implementation boundary

The repository does not currently include a local OCR provider, image decoder
/ encoder, camera alignment/review screen, or real package-photo fixtures. The
engine therefore cannot scan a photo end to end until an on-device OCR adapter
and image processor are registered by the native app. The APIs and tests here
use injected fakes; they do not claim to validate accuracy on real package
photos. In particular, Arabic and English recognition depends on the chosen
native engine and must be measured against real fixtures before enabling save
or automatic confirmation.

No OCR model, cloud API, barcode reader, or ingredient/allergen analyzer is
included. Unsupported, ambiguous, low-confidence, or absent values remain
unconfirmed/null rather than being repaired from expected nutrition math.

## Pipeline stages

- **Direct read (Level 1):** `runDirectNutritionRead` calls the injected local
  OCR adapter and retains the engine version, raw text, line boxes, and
  confidence.
- **ROI isolation (Level 2):** `runNutritionLabelScan` validates and crops the
  supplied region before recognition. Crop-edge contact is tagged
  `partial_crop`.
- **Candidate processing (Level 3):** `createPreprocessingVariants` provides
  pixel-buffer operations for grayscale, clip-limited local contrast, denoise,
  upscale, invert, stroke weight, deskew, curvature correction, and grid-line
  detection. Operations are toggleable and advanced variants are gated by
  confidence and remaining compute budget. Adapters encode these local pixel
  buffers and supply their candidate URIs to the scan pipeline.
- **Capture escalation (Level 4):** live scans start with one direct ROI read.
  Low-confidence reads and capture-mode scans can request advanced and
  row/cell-segmented candidates. The best non-empty OCR confidence score wins;
  candidate failures are retained in the result. `FrameReadStabilizer` checks
  text consistency and geometry drift.
- **Parsing and review:** 3-zone segmentation, locale-aware numeric parsing,
  nutrient collision rules, independent basis IDs, amount/%DV separation,
  explicit missing/ambiguous states, provenance, confirmation helpers, and
  audit-only derived values are implemented as pure functions.
- **Evaluation:** `evaluateNutritionFields` reports per-nutrient TP/FP/FN,
  coverage, exact matches, CER/WER, manual-edit rate, and p50/p95 latency.
  `validateEvaluationFixture` checks fixture provenance and failure tags.

## Versions and rules

`NUTRITION_RULESET_V1.version` is `1.0.0`. Dictionaries, aliases, units, and
separator behavior live in `rulesets/v1.ts`; callers select a supported
version using `getRuleset`. Unknown versions throw rather than silently
falling back. OCR providers must supply their own stable
`ocrEngineVersion`.

## Tests

Run the focused deterministic suite:

```sh
npx jest src/utils/nutritionLabel/__tests__/nutritionLabel.test.ts --runInBand
```

The tests cover injected OCR failures, candidate fallback, crop boundaries,
preprocessing gates, bilingual normalization, collision/abstention behavior,
basis separation, review confirmation, evaluation metrics, and audit-only
derivations. These synthetic tests are not an accuracy benchmark.

## Adding local photo fixtures

Keep real product images out of source control unless their owner has granted
permission to distribute them. Store approved crops in a local fixture folder
ignored by Git, then add a `NutritionRegressionFixture`-shaped record in the
local harness with:

- crop URI, raw OCR output/coordinates, and OCR engine version;
- ruleset version, candidate metadata, and a concrete failure-mode tag
  (`bold_blur`, `cylinder_curve`, `specular_glare`, `column_swap`,
  `rtl_ltr_mix`, or `edge_clip`);
- human-verified nutrient amounts, units, basis IDs, and expected raw text.

Validate fixture provenance before evaluating results. Compare baseline OCR,
segmented/preprocessed OCR, and rule-normalized output using stage-specific
latency samples. Review false positives and column swaps separately from
missing and glare-occluded values. Never update expected ground truth from the
engine output itself.

## Remaining integration work

Before this can be exposed as a user-facing feature, add and verify a genuinely
on-device OCR provider with Arabic/English script support, native image decode
and encode/crop implementations, a matching mobile/web capture guide, and a
review UI wired to explicit field confirmation. Then benchmark those adapters
on real device photos, including iOS, Android, and the web preview fallback.
