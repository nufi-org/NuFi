# `src/components/shared/` — Shared Infrastructure & Governance

## Phase 1 Reuse Expectations

Both `src/components/` (`DailyTips`, `VoicePreviewModal`, `Overview`, `FoodListItem`, `AIRecommendation`) and `src/screens/nutritionSystem/` should reuse these utilities rather than duplicating logic:

- `formatters.ts` — locale/unit-aware number, percentage, and weight formatting (`formatNumber`, `formatPercentage`, `formatWeightForUnitSystem`, `toFiniteNumber`).
- `asyncGuards.ts` — `RequestLifecycleGuard` (monotonic tokens + `AbortController` + `correlationId`) and `IdempotencyLedger` (`buildIdempotencyKey` + TTL deduplication).
- `versionedStorage.ts` — versioned envelopes (`schemaVersion`), legacy v0-to-v1 migration hooks, dead-letter quarantine, quota-safe writes, and multi-tab version comparison.
- `featureFlags.ts` — release kill-switches (`aiRecommendationsEnabled`, `voicePreviewAdvancedEnabled`, `dailyTipsMigrationsEnabled`, `nutritionLabelLabEnabled`; all default to `true`) with runtime (`setFeatureFlagOverrides`), global (`globalThis.__NUFI_FEATURE_FLAGS__`), and `EXPO_PUBLIC_NUTRITION_LABEL_LAB_ENABLED` override support.
- `telemetry.ts` — low-noise counters with strict per-counter meta key allowlists, PII/transcript/session redaction, `schema.drift` detection, dev-mode violation guard, and non-blocking sink wiring.
- `UiStates.tsx` — shared empty/error/banner state primitives with consistent A11y semantics.

## Telemetry Redaction Contract & Bootstrap Sink Wiring

`recordTelemetry(counter, meta)` runs `sanitizeTelemetryMeta()` **before** appending to `recentEvents` and **before** calling any registered sink:

- **Allowlist:** Only explicitly approved keys per counter (`key`, `reason`, `state`, `field`, `scope`, `schemaVersion`, `expectedVersion`, `module`, `unexpectedCount`) are retained. Unapproved keys are dropped.
- **Blocked key patterns:** Keys matching `transcript`, `raw`, `text`, `body`, `payload`, `prompt`, `query`, `session`, `user`, `email`, `phone`, `token`, `auth`, `secret`, `password`, `cookie`, or `name` are always stripped.
- **Value redaction:** Strings matching email, phone, Bearer/JWT, or UUID/session-ID patterns become `"[redacted]"`; strings longer than `48` chars become `"[redacted:len]"`. Non-finite numbers are dropped.
- **Dev-mode guard:** `createTelemetrySinkAdapter` enables `strictDevGuard` automatically in dev (`__DEV__` or `NODE_ENV !== "production"`), invoking `onViolation` (or `console.warn` with **key names only**, never raw values) whenever an event passes unapproved keys or redactable values.
- **Bootstrap wiring (`src/app/_layout.tsx`):** No external analytics transport is wired in `src/` yet; attach your transport at bootstrap behind consent/privacy flags:

```ts
import {
  createTelemetrySinkAdapter,
  setTelemetrySink,
} from "@/src/components/shared/telemetry";

setTelemetrySink(
  createTelemetrySinkAdapter({
    enabled: () => Boolean(analyticsEnabled && !privacyOptOut),
    onEvent: (event) => transport.sendCounter(event.counter, event.meta, event.timestamp),
  }),
);
```

## CI Governance Checks

- `node scripts/check-architecture-ratchet.mjs` (pass `--strict-expiry` in release CI) — zero legacy exemptions on component modules, cycle & boundary enforcement across 115 files (72 component/shared + 43 `nutritionSystem`), LOC ceilings (250 lines for facades, 300 for modules), and ratcheting-down caps on 4 untouched `nutritionSystem` siblings.
  - **Current baseline:** the script passes with 0 violations (including `VoicePreviewModal`); keep it green and do not add new violations.
- `node scripts/check-bundle-smoke.mjs` (run after `npm run build`) — verifies critical routes (`/`, `/addMeal`, `/aiRecommendation`, `/nutritionSystem`, `/customization`, `/language`), `en`/`ar` locale markers + Arabic RTL strings, and enforces `<= +10%` delta vs `scripts/bundle-baseline.json`.
- Update baseline intentionally only after reviewing bundle impact: `node scripts/check-bundle-smoke.mjs --update-baseline`.

## `nutritionSystem` Ratcheting-Down Plan (Deadline `2027-03-31`)

Untouched sibling files are locked at their current LOC and cannot grow. Checkpoint target date: **`2027-02-15`**.

| Ticket | File | Locked LOC | Checkpoint (`2027-02-15`) | Target (`2027-03-31`) | Planned Split |
| --- | --- | --- | --- | --- | --- |
| `NS-RATCHET-01` | `CalibrationSection.tsx` | 478 | 390 | 300 | Extract `CheckInRow` + history list + calibration form cards under `components/calibration/` |
| `NS-RATCHET-02` | `MealPreferencesSection.tsx` | 472 | 385 | 300 | Extract `PreferenceCheckboxRow` + meal-count picker + restriction chips under `components/mealPreferences/` |
| `NS-RATCHET-03` | `BodyFatSection.tsx` | 393 | 345 | 300 | Extract measurement input card + estimation result summary under `components/bodyFat/` |
| `NS-RATCHET-04` | `StandardTierSection.tsx` | 338 | 315 | 300 | Extract shared macro/goal helper into `shared/` and compact display card |

## Canary Rollout Operational Runbook

Roll out in three isolated PR slices (`dogfood` → `5% / 24h` → `25% / 24h` → `100%`). All thresholds are evaluated over **15-minute rolling windows**:

| Slice | Modules / Kill-Switch | Owner Role | Threshold | First-Response Action |
| --- | --- | --- | --- | --- |
| **Slice 1** | `shared/` + `Overview` + `FoodListItem` (no runtime flag) | Frontend Platform On-Call | Crash/render regression | Revert Slice 1 PR |
| **Slice 2** | `DailyTips` (`dailyTipsMigrationsEnabled`) | Retention / Mobile On-Call | `storage.quarantine` > **0.5%** | **Disable flag** + inspect `*_QUARANTINE` payload sample |
| **Slice 2** | `DailyTips` (`dailyTipsMigrationsEnabled`) | Retention / Mobile On-Call | `storage.write_error` > **1.0%** | **Disable flag** + audit storage quota / keep quarantine intact |
| **Slice 3** | `VoicePreviewModal` (`voicePreviewAdvancedEnabled`) | Voice / Input On-Call | `async.stale_ignored` / req > **10%** | **Disable flag** + pause ramp, inspect abort/effect loop |
| **Slice 3** | `AIRecommendation` (`aiRecommendationsEnabled`) | AI Advisory On-Call | `ai.degraded_state` error+timeout > **5%** | **Disable flag** immediately (serves clean disabled card) |
| **Slice 3** | Voice + AI adapters (non-blocking) | API Contract Owner | `schema.drift` / payloads > **2%** | Audit upstream contract diff; keep feature live if payloads adapt safely |
| **Slice 4** | Nutrition Label Lab (`nutritionLabelLabEnabled`) | Computer Vision / Mobile On-Call | `worker_oom` / `ocr_unavailable` or crash regression | **Disable flag** (`EXPO_PUBLIC_NUTRITION_LABEL_LAB_ENABLED=false` or runtime override); normal food save stays available |

## 2-Line PR Impact Template

```text
Contract/Ratchet Delta: <public exports/subpaths unchanged | ratchet passed (N files, 0 exemptions) | bundle delta vs baseline>
Resilience/Privacy: <quarantine/migration/idempotency changes | telemetry allowlist keys verified (no PII)>
```
