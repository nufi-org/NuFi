# Caliper Gate Validation Protocol (`±1.0 mm`)

Purpose: Verify physical screen calibration and hand measurement accuracy across real hardware for `ServingMappingInput` and active hand portion promotion.

No food catalog, food densities, or PII are collected during this protocol.

## 1. Test Hardware Matrix (Minimum 3 Devices)

| Slot | Device Class | Orientation | Expected Screen Method |
| --- | --- | --- | --- |
| Device 1 | Compact phone (`< 420 px` width, iOS or Android) | `0°` and `90°` (`pivotLock`) | `card_template` & `card_touch` |
| Device 2 | Standard/large phone (`>= 420 px` width, opposite OS) | `0°` and `90°` (`pivotLock`) | `card_template` & `card_touch` |
| Device 3 | Desktop/tablet Web Live Preview (`browserZoom` `1.0×` & `1.25×`) | `0°` | `card_template` (zoom isolated) |

## 2. Reference Tools

- Calibrated digital vernier caliper (`±0.02 mm` resolution, zeroed before session).
- ISO/IEC 7810 ID-1 reference card (`85.60 × 53.98 mm`, corner radius `2.88–3.48 mm`).

## 3. Procedure (Per Device)

1. Confirm `browserZoom = 1.00×` on Web and disable display scaling overrides where possible.
2. Calibrate the screen using `card_template` (with `Aspect Lock` enabled and `±0.5 mm` fine tuning), then repeat using `card_touch` (`dwellMs = 450`, `cooldown = 600`).
3. Measure the **rendered** card guide width & height with the vernier caliper across 3 trials; compute mean absolute error (MAE) vs `85.60 mm` and `53.98 mm`.
4. Toggle `90°` rotation with `pivotLock = true` and verify `calibrationFingerprint` stays invariant and rendered width/height stay within tolerance.
5. On Web, set `browserZoom = 1.25×` and confirm `cardScale`, `pxPerMmX`, `pxPerMmY`, and `calibrationFingerprint` do not mutate.
6. Measure physical reference spans (`palm` width, `thumb` length) and compare against app `mm` readouts.
7. Run **Self Diagnostics** and confirm `block_checksums = 3/3`, `drift_ratio < 0.08`, and `cupped_hand_cap` passes.

## 4. Pass / Fail Gate Criteria

- **Pass:** Every device achieves `|measured_mm - caliper_mm| <= 1.0 mm` across both axes (`X` and `Y`), `driftRatio < 0.08`, `browserZoom` isolation intact, and Shadow Mode `Bucket Shift Gate <= 10%`.
- **Fail:** Any device exceeds `±1.0 mm` error, exhibits `edgeBowFlag` persistently without recovery, or shifts `> 10%` of abstract size buckets.

## 5. Failure Root-Cause Log Template (Non-PII)

Record one entry per failure using **no device serial numbers, IMEIs, emails, or screenshots of skin/hands**:

| Field | Value |
| --- | --- |
| Date (ISO) | `YYYY-MM-DD` |
| Device Class Slot | `Device 1 / Device 2 / Device 3` |
| Method & Orientation | `card_template / card_touch` · `0° / 90°` · `pivotLock: true/false` |
| Caliper Reference (mm) | `W: __.__ / H: __.__` |
| App Readout (mm) | `W: __.__ / H: __.__` |
| Delta (mm) | `ΔW: ±__.__ / ΔH: ±__.__` |
| `browserZoom` / `cardScale` | `___× / ___×` |
| `driftRatio` / `edgeBowFlag` | `___ / true/false` |
| `lockReason` / `errorRing` Codes | `[numeric codes only]` |
| Probable Root Cause | `DPR mismatch / bezel curve / zoom leak / pointer slop / rotation swap` |
| Follow-up Action | `[action + owner]` |

## 6. Recorded Manual Acceptance (Minimal Non-PII Log)

| Field | Value |
| --- | --- |
| Date (ISO) | `2026-12-22` |
| Status | `PASS (user-verified manual device test)` |
| Tolerance & Stability | Accepted within `±1.0 mm` with display and touch stability confirmed |
| Mode Scope | **Active / Unlocked**: `SHADOW_MODE_PROMOTION_CONFIG.caliperGateVerified = true`, `autoPromotionBlocked = false` (`verifiedDateIso = "2026-12-22"`). `HandPortionWidget` passes `explicitlyPromoted = true` while unlocked; `CATALOG_HAND_MAPPING_VERSION` remains `"4.0.0-shadow"` for schema compatibility. |
| Rollback Trigger | Set `SHADOW_MODE_PROMOTION_CONFIG.autoPromotionBlocked = true` (or `caliperGateVerified = false`) immediately on drift (`>= 0.08`), `needs_recheck`, or rising `errorRing` — rollback guards remain active in `evaluateCatalogShadowMode` and `evaluateHandPortionEstimate`. |

