import {
  IdempotencyLedger,
  RequestLifecycleGuard,
  buildIdempotencyKey,
} from "../asyncGuards";
import {
  getFeatureFlag,
  resetFeatureFlagOverrides,
  setFeatureFlagOverrides,
} from "../featureFlags";
import {
  formatNumber,
  formatPercentage,
  formatWeightForUnitSystem,
} from "../formatters";
import {
  createTelemetrySinkAdapter,
  getRecentTelemetryEvents,
  getTelemetryCount,
  inspectTelemetryMetaViolations,
  recordTelemetry,
  resetTelemetry,
  sanitizeTelemetryMeta,
  setTelemetrySink,
  type TelemetryEvent,
  type TelemetryRedactionViolation,
} from "../telemetry";
import { createVersionedStorageAdapter } from "../versionedStorage";

const mockStore = new Map<string, string>();
let mockThrowOnSet: Error | null = null;

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockStore.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (mockThrowOnSet) throw mockThrowOnSet;
      mockStore.set(key, value);
    },
    removeItem: (key: string) => {
      mockStore.delete(key);
    },
  },
}));

describe("shared infrastructure utilities", () => {
  beforeEach(() => {
    mockStore.clear();
    mockThrowOnSet = null;
    resetTelemetry();
    setTelemetrySink(null);
    resetFeatureFlagOverrides();
  });

  describe("formatters", () => {
    it("formats finite, negative zero, non-finite, and locale numbers", () => {
      expect(formatNumber(12)).toBe("12");
      expect(formatNumber(12.34, { maxFractionDigits: 1 })).toBe("12.3");
      expect(formatNumber(-0)).toBe("0");
      expect(formatNumber(Number.NaN, { fallback: "--" })).toBe("--");
      expect(formatNumber(1234.5, { locale: "en-US", maxFractionDigits: 1 })).toBe("1,234.5");
      expect(formatPercentage(45.6)).toBe("46%");
    });

    it("formats weight according to unitSystem", () => {
      expect(formatWeightForUnitSystem(100, "metric")).toEqual({ value: "100", unit: "g" });
      expect(formatWeightForUnitSystem(28.35, "imperial")).toEqual({ value: "1", unit: "oz" });
    });
  });

  describe("featureFlags", () => {
    it("supports safe defaults, overrides, and reset", () => {
      expect(getFeatureFlag("aiRecommendationsEnabled")).toBe(true);
      expect(getFeatureFlag("nutritionLabelLabEnabled")).toBe(true);
      setFeatureFlagOverrides({ aiRecommendationsEnabled: false });
      expect(getFeatureFlag("aiRecommendationsEnabled")).toBe(false);
      setFeatureFlagOverrides({ nutritionLabelLabEnabled: false });
      expect(getFeatureFlag("nutritionLabelLabEnabled")).toBe(false);
      resetFeatureFlagOverrides();
      expect(getFeatureFlag("aiRecommendationsEnabled")).toBe(true);
      expect(getFeatureFlag("nutritionLabelLabEnabled")).toBe(true);
    });
  });

  describe("RequestLifecycleGuard & IdempotencyLedger", () => {
    it("aborts prior active request tokens and rejects stale tokens", () => {
      const guard = new RequestLifecycleGuard("test");
      const first = guard.begin();
      const second = guard.begin();

      expect(first.signal.aborted).toBe(true);
      expect(second.signal.aborted).toBe(false);
      expect(second.requestId).toBeGreaterThan(first.requestId);
      expect(second.correlationId).toContain(guard.getSessionId());
      expect(guard.isCurrent(first)).toBe(false);
      expect(guard.isCurrent(second)).toBe(true);
      expect(getTelemetryCount("async.aborted")).toBe(1);
      expect(getTelemetryCount("async.stale_ignored")).toBe(1);

      guard.abortActive();
      expect(second.signal.aborted).toBe(true);
    });

    it("deduplicates duplicate mutation claims within TTL", () => {
      const ledger = new IdempotencyLedger(5_000);
      const key = buildIdempotencyKey("save", "2026-12-24", 2);

      expect(ledger.claim(key)).toBe(true);
      expect(ledger.claim(key)).toBe(false);
      ledger.complete(key);
      expect(ledger.claim(key)).toBe(false);
      expect(getTelemetryCount("mutation.duplicate_ignored")).toBe(2);

      ledger.clear();
      expect(ledger.claim(key)).toBe(true);
      ledger.release(key);
      expect(ledger.claim(key)).toBe(true);
    });
  });

  const isStringArray = (value: unknown): value is string[] =>
    Array.isArray(value) && value.every((s) => typeof s === "string");

  const isTipMap = (value: unknown): value is Record<string, string[]> => {
    if (!value) return false;
    if (typeof value !== "object") return false;
    if (Array.isArray(value)) return false;
    return Object.values(value as Record<string, unknown>).every(isStringArray);
  };

  const migrateLegacyTips = (raw: unknown): Record<string, string[]> | null => {
    if (!raw) return null;
    if (typeof raw !== "object") return null;
    if (Array.isArray(raw)) return null;
    const out: Record<string, string[]> = {};
    for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
      if (Array.isArray(val)) {
        out[key] = val.filter((s): s is string => typeof s === "string");
      }
    }
    return out;
  };

  describe("createVersionedStorageAdapter", () => {
    const makeAdapter = (migrationsEnabled = () => true) =>
      createVersionedStorageAdapter<Record<string, string[]>>({
        key: "DAILY_TIPS_DONE",
        quarantineKey: "DAILY_TIPS_DONE_QUARANTINE",
        schemaVersion: 1,
        migrationsEnabled,
        validate: isTipMap,
        migrateLegacy: migrateLegacyTips,
        empty: () => ({}),
      });

    it("migrates legacy v0 object records while preserving user data", () => {
      const events: TelemetryEvent[] = [];
      setTelemetrySink((ev) => events.push(ev));
      mockStore.set("DAILY_TIPS_DONE", JSON.stringify({ "2026-12-20": ["tip-a", 123] }));

      const adapter = makeAdapter();
      const env = adapter.read();
      expect(env.schemaVersion).toBe(1);
      expect(env.data["2026-12-20"]).toEqual(["tip-a"]);
      expect(getTelemetryCount("storage.migration_v0_to_v1")).toBe(1);
      expect(events.some((e) => e.counter === "storage.migration_v0_to_v1")).toBe(true);
    });

    it("quarantines corrupt JSON instead of crashing or silently losing diagnostics", () => {
      mockStore.set("DAILY_TIPS_DONE", "{not-valid-json");
      const adapter = makeAdapter();
      const env = adapter.read();
      expect(env.data).toEqual({});
      expect(getTelemetryCount("storage.quarantine")).toBe(1);
      const q = adapter.readQuarantine();
      expect(q?.reason).toBe("invalid_json");
      expect(q?.raw).toContain("not-valid-json");
    });

    it("handles quota exceeded errors gracefully without throwing", () => {
      const adapter = makeAdapter();
      const quotaErr = new Error("Storage quota exceeded");
      quotaErr.name = "QuotaExceededError";
      mockThrowOnSet = quotaErr;

      const res = adapter.write({ "2026-12-24": ["tip-1"] });
      expect(res.ok).toBe(false);
      expect(res.error).toBe("quota_exceeded");
      expect(getTelemetryCount("storage.write_error")).toBe(1);
    });

    it("applies newer multi-tab payloads and ignores stale versions", () => {
      const adapter = makeAdapter();
      const newer = JSON.stringify({
        schemaVersion: 1,
        version: 5,
        updatedAt: Date.now(),
        data: { "2026-12-24": ["tip-remote"] },
      });
      const stale = JSON.stringify({
        schemaVersion: 1,
        version: 3,
        updatedAt: Date.now(),
        data: { "2026-12-24": ["tip-old"] },
      });

      expect(adapter.parseExternal(newer, 2)?.data["2026-12-24"]).toEqual(["tip-remote"]);
      expect(adapter.parseExternal(stale, 5)).toBeNull();
      expect(getTelemetryCount("storage.sync_applied")).toBe(1);
      expect(getTelemetryCount("storage.sync_stale_ignored")).toBe(1);
    });
  });

  describe("telemetry redaction, allowlist & sink adapter", () => {
    it("strips unapproved/sensitive keys and redacts PII/session/long values before sink dispatch", () => {
      const received: TelemetryEvent[] = [];
      setTelemetrySink((ev) => received.push(ev));

      recordTelemetry("voice.payload_adapted", {
        field: "unmatchedSegments",
        reason: "legacy_alias",
        rawTranscript: "I ate 2 eggs with John at john@example.com",
        sessionId: "sess_abc123456789",
        userId: "user-42",
        token: "Bearer supersecret",
        unapprovedExtra: "drop-me",
      });
      recordTelemetry("schema.drift", {
        module: "voice",
        reason: "user@example.com",
        unexpectedCount: 2,
        schemaVersion: 2,
        expectedVersion: 1,
      });
      recordTelemetry("ai.degraded_state", {
        state: "x".repeat(60),
        reason: "+1 (555) 123-4567",
      });

      expect(received).toHaveLength(3);
      expect(received[0].meta).toEqual({
        field: "unmatchedSegments",
        reason: "legacy_alias",
      });
      expect(received[1].meta).toEqual({
        module: "voice",
        reason: "[redacted]",
        unexpectedCount: 2,
        schemaVersion: 2,
        expectedVersion: 1,
      });
      expect(received[2].meta).toEqual({
        state: "[redacted:len]",
        reason: "[redacted]",
      });
      expect(getRecentTelemetryEvents()[0].meta).toEqual(received[0].meta);
      expect(getTelemetryCount("schema.drift")).toBe(1);
      expect(
        sanitizeTelemetryMeta("voice.transcript_rejected", {
          transcript: "secret",
          reason: "empty",
        }),
      ).toEqual({ reason: "empty" });
    });

    it("respects kill-switch and swallows sink exceptions in createTelemetrySinkAdapter", () => {
      let enabled = false;
      const onEvent = jest.fn(() => {
        throw new Error("sink down");
      });
      const onError = jest.fn();

      setTelemetrySink(
        createTelemetrySinkAdapter({
          enabled: () => enabled,
          onEvent,
          onError,
        }),
      );

      recordTelemetry("async.aborted", { scope: "voice" });
      expect(onEvent).not.toHaveBeenCalled();

      enabled = true;
      expect(() => recordTelemetry("async.aborted", { scope: "voice" })).not.toThrow();
      expect(onEvent).toHaveBeenCalledTimes(1);
      expect(onError).toHaveBeenCalledTimes(1);
    });

    it("reports allowlist and redaction violations in dev mode without leaking raw values", () => {
      const violations: TelemetryRedactionViolation[] = [];
      const dispatched: TelemetryEvent[] = [];
      const sink = createTelemetrySinkAdapter({
        enabled: true,
        strictDevGuard: true,
        onViolation: (v) => violations.push(v),
        onEvent: (ev) => dispatched.push(ev),
      });

      const directViolation = inspectTelemetryMetaViolations("voice.payload_adapted", {
        field: "unmatchedSegments",
        reason: "alice@example.com",
        rawTranscript: "private meal transcript",
      });
      expect(directViolation).toEqual({
        counter: "voice.payload_adapted",
        unapprovedKeys: ["rawTranscript"],
        redactedKeys: ["reason"],
      });

      sink({
        counter: "voice.payload_adapted",
        timestamp: 123,
        meta: {
          field: "unmatchedSegments",
          reason: "alice@example.com",
          rawTranscript: "private meal transcript",
        } as unknown as TelemetryEvent["meta"],
      });

      expect(violations).toHaveLength(1);
      expect(JSON.stringify(violations)).not.toContain("alice@example.com");
      expect(JSON.stringify(violations)).not.toContain("private meal transcript");
      expect(dispatched[0].meta).toEqual({
        field: "unmatchedSegments",
        reason: "[redacted]",
      });
    });
  });
});
