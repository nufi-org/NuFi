
# NuFi

NuFi is an Expo / React Native nutrition application with a Web preview.

## Offline nutrition-label trial

The deterministic nutrition-label engine and rollout instructions are in
[src/utils/nutritionLabel/README.md](./src/utils/nutritionLabel/README.md).
The single `nutritionLabelLabEnabled` kill switch is **off by default**. Keep it
off for production; enabling it adds only the isolated Shadow / Lab capture,
review, and local replay paths. Existing food capture and save flows remain
unchanged when disabled. Roll back immediately by setting the flag to `false`.
Development builds can override it with
`globalThis.__NUFI_FEATURE_FLAGS__ = { nutritionLabelLabEnabled: true }`.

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
