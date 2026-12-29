export type TelemetryCounterName =
  | "storage.quarantine"
  | "storage.write_error"
  | "storage.migration_v0_to_v1"
  | "storage.sync_applied"
  | "storage.sync_stale_ignored"
  | "async.aborted"
  | "async.stale_ignored"
  | "mutation.duplicate_ignored"
  | "ai.degraded_state"
  | "voice.payload_adapted"
  | "voice.transcript_rejected"
  | "schema.drift";

export type TelemetryMetaPrimitive = string | number | boolean;
export type TelemetryMeta = Record<string, TelemetryMetaPrimitive>;

export interface TelemetryEvent {
  counter: TelemetryCounterName;
  timestamp: number;
  meta?: TelemetryMeta;
}

export interface TelemetryRedactionViolation {
  counter: TelemetryCounterName;
  unapprovedKeys: string[];
  redactedKeys: string[];
}

export type TelemetrySink = (event: TelemetryEvent) => void;

export interface TelemetrySinkAdapterOptions {
  enabled: boolean | (() => boolean);
  onEvent: TelemetrySink;
  onError?: (err: unknown) => void;
  strictDevGuard?: boolean;
  onViolation?: (violation: TelemetryRedactionViolation) => void;
}

const MAX_RECENT_EVENTS = 50;
const MAX_STRING_META_LENGTH = 48;

const GLOBAL_ALLOWED_META_KEYS = new Set<string>([
  "key",
  "reason",
  "state",
  "field",
  "scope",
  "schemaVersion",
  "expectedVersion",
  "module",
  "unexpectedCount",
]);

const COUNTER_ALLOWED_META_KEYS: Partial<
  Record<TelemetryCounterName, ReadonlySet<string>>
> = {
  "storage.quarantine": new Set(["key", "reason"]),
  "storage.write_error": new Set(["key", "reason"]),
  "storage.migration_v0_to_v1": new Set(["key", "schemaVersion"]),
  "storage.sync_applied": new Set(["key"]),
  "storage.sync_stale_ignored": new Set(["key", "reason"]),
  "async.aborted": new Set(["scope"]),
  "async.stale_ignored": new Set(["scope"]),
  "mutation.duplicate_ignored": new Set(["scope", "reason"]),
  "ai.degraded_state": new Set(["state", "reason"]),
  "voice.payload_adapted": new Set(["field", "reason"]),
  "voice.transcript_rejected": new Set(["reason"]),
  "schema.drift": new Set(["module", "reason", "schemaVersion", "expectedVersion", "unexpectedCount"]),
};

const BLOCKED_META_KEY_PATTERN =
  /(transcript|raw|text|body|payload|prompt|query|session|user|email|phone|token|auth|secret|password|cookie|name)/i;

const BEARER_OR_JWT_PATTERN = /(?:bearer\s+\S+|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})/i;
const SESSION_ID_VALUE_PATTERN = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-|sess_[A-Za-z0-9_-]{6,})/i;

const hasEmailLikeText = (value: string): boolean => {
  const at = value.indexOf("@");
  const dot = value.lastIndexOf(".");
  return at > 0 && dot > at + 1 && dot < value.length - 1;
};

const hasPhoneLikeText = (value: string): boolean => {
  let digits = 0;
  for (const character of value) {
    if (/[0-9]/.test(character)) digits += 1;
  }
  return digits >= 8;
};

const isDevRuntime = (): boolean => {
  const devFlag = (globalThis as { __DEV__?: boolean }).__DEV__;
  if (typeof devFlag === "boolean") return devFlag;
  return typeof process !== "undefined" && process.env?.NODE_ENV !== "production";
};

const isSensitiveMetaString = (value: string): boolean => {
  const checks = [
    hasEmailLikeText,
    hasPhoneLikeText,
    (text: string) => BEARER_OR_JWT_PATTERN.test(text),
    (text: string) => SESSION_ID_VALUE_PATTERN.test(text),
  ];
  return checks.some((check) => check(value));
};

const redactMetaString = (value: string): string => {
  if (isSensitiveMetaString(value)) return "[redacted]";
  return value.length > MAX_STRING_META_LENGTH ? "[redacted:len]" : value;
};

const isDisallowedMetaKey = (key: string, counterAllow: ReadonlySet<string>): boolean =>
  !GLOBAL_ALLOWED_META_KEYS.has(key) ||
  !counterAllow.has(key) ||
  BLOCKED_META_KEY_PATTERN.test(key);

const collectMetaViolations = (
  meta: Record<string, unknown>,
  counterAllow: ReadonlySet<string>,
) => {
  const unapprovedKeys: string[] = [];
  const redactedKeys: string[] = [];
  for (const [key, value] of Object.entries(meta)) {
    if (isDisallowedMetaKey(key, counterAllow)) {
      unapprovedKeys.push(key);
      continue;
    }
    if (typeof value === "string" && redactMetaString(value) !== value) {
      redactedKeys.push(key);
    }
  }
  return { unapprovedKeys, redactedKeys };
};

export const inspectTelemetryMetaViolations = (
  counter: TelemetryCounterName,
  meta?: Record<string, unknown>,
): TelemetryRedactionViolation | null => {
  if (!meta || typeof meta !== "object") return null;
  const counterAllow = COUNTER_ALLOWED_META_KEYS[counter] ?? GLOBAL_ALLOWED_META_KEYS;
  const { unapprovedKeys, redactedKeys } = collectMetaViolations(meta, counterAllow);
  if (unapprovedKeys.length === 0 && redactedKeys.length === 0) return null;
  return { counter, unapprovedKeys, redactedKeys };
};

const sanitizeMetaPrimitive = (value: unknown): TelemetryMetaPrimitive | undefined => {
  if (typeof value === "string") return redactMetaString(value);
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (typeof value === "boolean") return value;
  return undefined;
};

export const sanitizeTelemetryMeta = (
  counter: TelemetryCounterName,
  meta?: Record<string, unknown>,
): TelemetryMeta | undefined => {
  if (!meta || typeof meta !== "object") return undefined;
  const counterAllow = COUNTER_ALLOWED_META_KEYS[counter] ?? GLOBAL_ALLOWED_META_KEYS;
  const sanitized: TelemetryMeta = {};
  let count = 0;

  for (const [key, value] of Object.entries(meta)) {
    if (isDisallowedMetaKey(key, counterAllow)) continue;
    const primitive = sanitizeMetaPrimitive(value);
    if (primitive === undefined) continue;
    sanitized[key] = primitive;
    count++;
  }

  return count > 0 ? sanitized : undefined;
};

const notifyDevViolation = (
  violation: TelemetryRedactionViolation | null,
  onViolation?: (violation: TelemetryRedactionViolation) => void,
): void => {
  if (!violation) return;
  if (onViolation) {
    try {
      onViolation(violation);
    } catch {
      // Dev violation hooks must never break execution
    }
    return;
  }
  console.warn(
    `[telemetry] Guard sanitized "${violation.counter}" ` +
      `(dropped keys: [${violation.unapprovedKeys.join(", ")}], ` +
      `redacted keys: [${violation.redactedKeys.join(", ")}]).`,
  );
};

export const createTelemetrySinkAdapter = ({
  enabled,
  onEvent,
  onError,
  strictDevGuard = isDevRuntime(),
  onViolation,
}: TelemetrySinkAdapterOptions): TelemetrySink => {
  const isEnabled = () => (typeof enabled === "function" ? enabled() : enabled);
  return (event: TelemetryEvent) => {
    if (!isEnabled()) return;
    if (strictDevGuard) {
      notifyDevViolation(
        inspectTelemetryMetaViolations(event.counter, event.meta),
        onViolation,
      );
    }
    const safeEvent: TelemetryEvent = {
      counter: event.counter,
      timestamp: event.timestamp,
      ...(event.meta ? { meta: sanitizeTelemetryMeta(event.counter, event.meta) } : {}),
    };
    if (!safeEvent.meta) delete safeEvent.meta;
    try {
      onEvent(safeEvent);
    } catch (err) {
      if (onError) {
        try {
          onError(err);
        } catch {
          // Telemetry error hook must never break execution
        }
      }
    }
  };
};

const counters = new Map<TelemetryCounterName, number>();
const recentEvents: TelemetryEvent[] = [];
let activeSink: TelemetrySink | null = null;

export const recordTelemetry = (
  counter: TelemetryCounterName,
  meta?: Record<string, unknown>,
): void => {
  counters.set(counter, (counters.get(counter) ?? 0) + 1);
  const safeMeta = sanitizeTelemetryMeta(counter, meta);
  const event: TelemetryEvent = {
    counter,
    timestamp: Date.now(),
    ...(safeMeta ? { meta: safeMeta } : {}),
  };
  recentEvents.push(event);
  if (recentEvents.length > MAX_RECENT_EVENTS) {
    recentEvents.shift();
  }
  if (!activeSink) return;
  try {
    activeSink(event);
  } catch {
    // Telemetry must never break UI execution
  }
};

export const getTelemetryCount = (counter: TelemetryCounterName): number =>
  counters.get(counter) ?? 0;

export const getTelemetrySnapshot = (): Record<string, number> => {
  const result: Record<string, number> = {};
  counters.forEach((value, key) => {
    result[key] = value;
  });
  return result;
};

export const getRecentTelemetryEvents = (): readonly TelemetryEvent[] =>
  recentEvents.slice();

export const setTelemetrySink = (sink: TelemetrySink | null): void => {
  activeSink = sink;
};

export const resetTelemetry = (): void => {
  counters.clear();
  recentEvents.length = 0;
};
