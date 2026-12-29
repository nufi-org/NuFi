import Storage, { type StorageKey } from "@/src/storage";
import { recordTelemetry } from "./telemetry";

export interface VersionedEnvelope<T> {
  schemaVersion: number;
  version: number;
  updatedAt: number;
  data: T;
}

export interface StorageWriteResult<T> {
  ok: boolean;
  envelope: VersionedEnvelope<T>;
  error?: "quota_exceeded" | "write_failed";
}

export interface QuarantineRecord {
  key: string;
  raw: string;
  reason: "invalid_json" | "invalid_shape";
  quarantinedAt: number;
}

export interface VersionedStorageAdapterOptions<T> {
  key: StorageKey;
  quarantineKey: StorageKey;
  schemaVersion: number;
  migrationsEnabled?: () => boolean;
  validate: (value: unknown) => value is T;
  migrateLegacy?: (raw: unknown) => T | null;
  empty: () => T;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isEnvelopeRecord = (
  value: unknown,
): value is VersionedEnvelope<unknown> & Record<string, unknown> =>
  isRecord(value) &&
  typeof value.schemaVersion === "number" &&
  typeof value.version === "number" &&
  "data" in value;

const isQuarantineRecord = (value: unknown): value is QuarantineRecord =>
  isRecord(value) &&
  typeof value.raw === "string" &&
  typeof value.reason === "string";

const isQuotaError = (err: unknown): boolean => {
  if (!err || typeof err !== "object") return false;
  const name = "name" in err ? String(err.name) : "";
  const message = "message" in err ? String(err.message) : "";
  return /quota|storage.*full|exceeded/i.test(`${name} ${message}`);
};

const safeSetItem = (key: StorageKey, value: string): "ok" | "quota_exceeded" | "write_failed" => {
  try {
    Storage.setItem(key, value);
    return "ok";
  } catch (err) {
    return isQuotaError(err) ? "quota_exceeded" : "write_failed";
  }
};

export interface VersionedStorageAdapter<T> {
  read: () => VersionedEnvelope<T>;
  write: (data: T, expectedMinVersion?: number) => StorageWriteResult<T>;
  update: (updater: (current: T) => T) => StorageWriteResult<T>;
  parseExternal: (raw: string | null, currentVersion: number) => VersionedEnvelope<T> | null;
  readQuarantine: () => QuarantineRecord | null;
  clearQuarantine: () => void;
  subscribeStorageEvents: (onRemote: (envelope: VersionedEnvelope<T>) => void) => () => void;
}

export function createVersionedStorageAdapter<T>(
  options: VersionedStorageAdapterOptions<T>,
): VersionedStorageAdapter<T> {
  const {
    key,
    quarantineKey,
    schemaVersion,
    migrationsEnabled = () => true,
    validate,
    migrateLegacy,
    empty,
  } = options;

  let cachedVersion = 0;

  const makeEmpty = (): VersionedEnvelope<T> => ({
    schemaVersion,
    version: 0,
    updatedAt: 0,
    data: empty(),
  });

  const quarantine = (raw: string, reason: "invalid_json" | "invalid_shape"): void => {
    const record: QuarantineRecord = {
      key,
      raw: raw.slice(0, 4096),
      reason,
      quarantinedAt: Date.now(),
    };
    safeSetItem(quarantineKey, JSON.stringify(record));
    recordTelemetry("storage.quarantine", { key, reason });
  };

  const migrateValue = (
    value: unknown,
    version: number,
  ): VersionedEnvelope<T> | null => {
    if (!migrateLegacy) return null;
    const migrated = migrateLegacy(value);
    if (migrated === null || !validate(migrated)) return null;
    recordTelemetry("storage.migration_v0_to_v1", { key });
    return { schemaVersion, version, updatedAt: Date.now(), data: migrated };
  };

  const decodeEnvelopeRecord = (
    parsed: VersionedEnvelope<unknown> & Record<string, unknown>,
    raw: string,
    allowMigrate: boolean,
  ): VersionedEnvelope<T> | null => {
    if (parsed.schemaVersion === schemaVersion && validate(parsed.data)) {
      return {
        schemaVersion,
        version: parsed.version,
        updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
        data: parsed.data,
      };
    }
    if (allowMigrate) {
      const migrated = migrateValue(parsed.data, Math.max(1, parsed.version));
      if (migrated) return migrated;
    }
    quarantine(raw, "invalid_shape");
    return null;
  };

  const decodeRaw = (
    raw: string | null | undefined,
    allowMigrate: boolean,
  ): VersionedEnvelope<T> | null => {
    if (!raw) return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      quarantine(raw, "invalid_json");
      return null;
    }
    if (isEnvelopeRecord(parsed)) {
      return decodeEnvelopeRecord(parsed, raw, allowMigrate);
    }
    if (allowMigrate) {
      const migrated = migrateValue(parsed, 1);
      if (migrated) return migrated;
    }
    if (validate(parsed)) {
      return { schemaVersion, version: 1, updatedAt: Date.now(), data: parsed };
    }
    quarantine(raw, "invalid_shape");
    return null;
  };

  const read = (): VersionedEnvelope<T> => {
    let raw: string | null | undefined = null;
    try {
      raw = Storage.getItem(key);
    } catch {
      return makeEmpty();
    }
    const decoded = decodeRaw(raw, migrationsEnabled());
    if (!decoded) return makeEmpty();
    cachedVersion = Math.max(cachedVersion, decoded.version);
    return decoded;
  };

  const write = (data: T, expectedMinVersion = 0): StorageWriteResult<T> => {
    const current = read();
    const nextVersion = Math.max(cachedVersion, current.version, expectedMinVersion) + 1;
    const envelope: VersionedEnvelope<T> = {
      schemaVersion,
      version: nextVersion,
      updatedAt: Date.now(),
      data,
    };
    const status = safeSetItem(key, JSON.stringify(envelope));
    if (status !== "ok") {
      recordTelemetry("storage.write_error", { key, reason: status });
      return { ok: false, envelope, error: status };
    }
    cachedVersion = nextVersion;
    return { ok: true, envelope };
  };

  const update = (updater: (current: T) => T): StorageWriteResult<T> => {
    const current = read();
    return write(updater(current.data), current.version);
  };

  const parseExternal = (
    raw: string | null,
    currentVersion: number,
  ): VersionedEnvelope<T> | null => {
    const decoded = decodeRaw(raw, migrationsEnabled());
    if (!decoded) return null;
    if (decoded.version <= currentVersion) {
      recordTelemetry("storage.sync_stale_ignored", { key });
      return null;
    }
    cachedVersion = Math.max(cachedVersion, decoded.version);
    recordTelemetry("storage.sync_applied", { key });
    return decoded;
  };

  const readQuarantine = (): QuarantineRecord | null => {
    try {
      const raw = Storage.getItem(quarantineKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as unknown;
      return isQuarantineRecord(parsed) ? parsed : null;
    } catch {
      return null;
    }
  };

  const clearQuarantine = (): void => {
    try {
      Storage.removeItem(quarantineKey);
    } catch {
      // Ignore storage cleanup errors
    }
  };

  const subscribeStorageEvents = (onRemote: (envelope: VersionedEnvelope<T>) => void): (() => void) => {
    if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
      return () => undefined;
    }
    const handler = (event: StorageEvent) => {
      if (event.key !== key) return;
      const next = parseExternal(event.newValue, cachedVersion);
      if (next) onRemote(next);
    };
    window.addEventListener("storage", handler);
    return () => window.removeEventListener("storage", handler);
  };

  return {
    read,
    write,
    update,
    parseExternal,
    readQuarantine,
    clearQuarantine,
    subscribeStorageEvents,
  };
}
