import Storage, { STORAGE_KEYS, type StorageKey } from "@/src/storage";
import { createDefaultModesState } from "./presets";
import type { PersistedModesState } from "./types";
import {
  isRecord,
  migrateLegacyModesState,
  sanitizePersistedModesState,
} from "./validation";

export interface ModesStorageAdapter {
  read: () => string | undefined;
  write: (value: string) => void;
  remove: () => void;
  quarantine: (value: string) => void;
}

type FreshModeStorage = {
  getFreshItem?: (key: StorageKey) => string | undefined;
};

const readFreshModesState = (): string | undefined =>
  (Storage as typeof Storage & FreshModeStorage).getFreshItem?.(
    STORAGE_KEYS.MODES_STATE,
  ) ?? Storage.getItem(STORAGE_KEYS.MODES_STATE);

export const defaultModesStorageAdapter: ModesStorageAdapter = {
  read: readFreshModesState,
  write: (value) => Storage.setItem(STORAGE_KEYS.MODES_STATE, value),
  remove: () => Storage.removeItem(STORAGE_KEYS.MODES_STATE),
  quarantine: (value) =>
    Storage.setItem(STORAGE_KEYS.MODES_STATE_QUARANTINE, value),
};

export type ModesParseStatus = "empty" | "valid" | "migrated" | "invalid";

export interface ModesParseResult {
  state: PersistedModesState;
  status: ModesParseStatus;
  shouldQuarantine: boolean;
}

function parseRawRecord(
  raw: string,
): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function parsePersistedModesState(
  raw: string | null | undefined,
  now: string = new Date().toISOString(),
): ModesParseResult {
  if (!raw || raw.trim().length === 0) {
    return {
      state: createDefaultModesState(now),
      status: "empty",
      shouldQuarantine: false,
    };
  }
  const parsed = parseRawRecord(raw);
  if (!parsed) {
    return {
      state: createDefaultModesState(now),
      status: "invalid",
      shouldQuarantine: true,
    };
  }
  if (parsed.schemaVersion === undefined || parsed.schemaVersion === 0) {
    return {
      state: migrateLegacyModesState(parsed, now),
      status: "migrated",
      shouldQuarantine: false,
    };
  }
  if (parsed.schemaVersion !== 1) {
    return {
      state: createDefaultModesState(now),
      status: "invalid",
      shouldQuarantine: true,
    };
  }
  const sanitized = sanitizePersistedModesState(parsed, now);
  if (!sanitized) {
    return {
      state: createDefaultModesState(now),
      status: "invalid",
      shouldQuarantine: true,
    };
  }
  return { state: sanitized, status: "valid", shouldQuarantine: false };
}

export function savePersistedModesState(
  state: PersistedModesState,
  adapter: ModesStorageAdapter = defaultModesStorageAdapter,
): boolean {
  try {
    adapter.write(JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadPersistedModesState(
  adapter: ModesStorageAdapter = defaultModesStorageAdapter,
  now: string = new Date().toISOString(),
): PersistedModesState {
  const raw = adapter.read();
  const result = parsePersistedModesState(raw, now);
  if (result.shouldQuarantine && raw) {
    try {
      adapter.quarantine(raw);
    } catch {
      // Quarantine is best-effort; malformed state must never block startup.
    }
    adapter.remove();
  }
  if (result.status === "migrated") {
    savePersistedModesState(result.state, adapter);
  }
  return result.state;
}

export function resolveResumeSync(
  current: PersistedModesState,
  loaded: PersistedModesState,
): PersistedModesState {
  return loaded.updatedAt > current.updatedAt ? loaded : current;
}
