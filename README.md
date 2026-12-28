
# NuFi

NuFi is an Expo / React Native nutrition application with a Web preview.

## Offline nutrition-label trial

The deterministic nutrition-label engine and rollout instructions are in
[src/utils/nutritionLabel/README.md](./src/utils/nutritionLabel/README.md).
The single `nutritionLabelLabEnabled` flag is **enabled (`true`) by default**
so Shadow / Lab capture, review, and local replay paths are directly active.
Existing food capture and save flows remain independent. To revert immediately,
set `EXPO_PUBLIC_NUTRITION_LABEL_LAB_ENABLED=false` or override at runtime with
`globalThis.__NUFI_FEATURE_FLAGS__ = { nutritionLabelLabEnabled: false }`.

On Web, same-origin offline OCR and worker assets in `public/nutrition-ocr/`
(ignored by Git) are staged automatically before `npm start`, `npm run dev`,
`npm run web`, and `npm run build`. The preparation script only copies missing
or outdated files, so repeat starts are fast. To force a refresh manually:

```sh
npm run nutrition:ocr:assets -- --force
```

## VisionCamera patch status

- The legacy `patches/react-native-vision-camera+4.0.3.patch` file was removed
  as obsolete. It adjusted `minSdkVersion` `21 -> 23`,
  `VisionCamera_kotlinVersion` `1.7.20 -> 1.9.22`, and added
  `@OptIn(FrameworkAPI::class)` to `VisionCameraProxy.kt` for v4.0.3.
- `package.json` targets `react-native-vision-camera` `^5.2.4` (installed
  `5.2.5`), where `VisionCamera_minSdkVersion=23` and
  `VisionCamera_kotlinVersion=2.2.21` are already built into
  `android/gradle.properties` and `VisionCameraProxy.kt` no longer exists.
  No v4.0.3 patch or raw `node_modules` edits are required.
- No `patch-package` dependency is installed in `package.json`; `postinstall`
  only runs `node ./scripts/patch-expo-router.js`.

The trial makes no cloud API calls, does not use generative AI/LLM/VLM models,
and does not scan barcodes. Do not enable Arabic OCR claims on native: the
current native provider supports English/Latin only. Keep `rulesets/v1` frozen
for baseline collection; changes to parsing rules require a separately
versioned ruleset after the baseline review.

Before a trial, collect and manually verify 15–25 consented/approved package
photos, tag failure modes, and establish a local `run_a` baseline. Compare
follow-up reports using `npm run nutrition:ocr:diff -- <run_a/report.json>
<run_b/report.json>`. Reports, source images, crops, and OCR text may contain
personal or product data; store and review them locally only.
Use `--batch batch-01` for the baseline gate; it requires 15–25 unique,
verified fixtures and the six required baseline failure-mode tags.
Local records are capped at 50 and retained for 7 days. The harness enforces
configurable scan budgets; reported process RSS and end-to-end latency are
proxies, not measurements of isolated browser-worker memory or rendered UI
latency.
