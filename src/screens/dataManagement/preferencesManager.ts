import Storage, { type StorageKey } from "@/src/storage";
import { reloadAddMealRoutingPreferencesFromStorage } from "@/src/screens/addMeal/mealRoutingStore";
import type { DataOperationOutcome } from "./types";
import { createOutcome } from "./types";
import { prepareForDataMutation } from "./raceGuard";

export const PREFERENCES_UNDO_KEY = "undoSnapshot:preferences" as const;

export const PREFERENCE_STORAGE_KEYS = [
  "COLOR_SCHEME",
  "ENTRY_TIME_FORMAT",
  "WATER_VESSEL_PREFERENCES",
  "ADD_MEAL_ROUTING_PREFS",
] as const satisfies readonly StorageKey[];

type PreferenceStorageKey = (typeof PREFERENCE_STORAGE_KEYS)[number];

const PREFERENCE_DEFAULTS: Partial<Record<PreferenceStorageKey, string>> = {
  ENTRY_TIME_FORMAT: "24h",
};

interface PreferenceUndoSnapshot {
  version: 1;
  scope: "preferences";
  createdAt: string;
  values: Partial<Record<PreferenceStorageKey, string>>;
  present: PreferenceStorageKey[];
}

const isObjectRecordEmpty = (value: unknown): boolean =>
  Object.keys((value as object | null | undefined) ?? {}).length === 0;

const isArrayEmptyOrAbsent = (value: unknown): boolean =>
  Array.isArray(value) ? value.length === 0 : true;

const parseJsonObject = ({ raw }: { raw: string }): Record<string, unknown> | null => {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
};

const isWaterVesselDefaultRecord = (parsed: Record<string, unknown>): boolean => {
  if (!Array.isArray(parsed.customVessels)) return false;
  if (parsed.customVessels.length !== 0) return false;
  return (
    isObjectRecordEmpty(parsed.capacityOverrides) &&
    isObjectRecordEmpty(parsed.shapeOverrides)
  );
};

const isWaterVesselDefault = ({ raw }: { raw: string }): boolean => {
  const parsed = parseJsonObject({ raw });
  if (!parsed) return false;
  return isWaterVesselDefaultRecord(parsed);
};

const isRoutingPreferencesDefaultRecord = (
  parsed: Record<string, unknown>,
): boolean => {
  if (!isObjectRecordEmpty(parsed.learnedPreferences)) return false;
  if (!isObjectRecordEmpty(parsed.slotTargetOverrides)) return false;
  if (!isArrayEmptyOrAbsent(parsed.lockedSlots)) return false;
  if (parsed.strictNoOverflow) return false;
  return isArrayEmptyOrAbsent(parsed.offDayDates);
};

const isRoutingPreferencesDefault = ({ raw }: { raw: string }): boolean => {
  const parsed = parseJsonObject({ raw });
  if (!parsed) return false;
  return isRoutingPreferencesDefaultRecord(parsed);
};

const isDefaultValue = ({
  key,
  raw,
}: {
  key: PreferenceStorageKey;
  raw: string;
}): boolean => {
  const defaultValue = PREFERENCE_DEFAULTS[key];
  if (defaultValue !== undefined) return raw === defaultValue;
  if (key === "COLOR_SCHEME") return raw !== "dark" && raw !== "light";
  if (key === "WATER_VESSEL_PREFERENCES") return isWaterVesselDefault({ raw });
  return isRoutingPreferencesDefault({ raw });
};

export const getPreferenceOverrideSummary = (): {
  overridden: number;
  total: number;
} => {
  let overridden = 0;
  for (const key of PREFERENCE_STORAGE_KEYS) {
    try {
      const raw = Storage.getItem(key);
      if (raw !== undefined && !isDefaultValue({ key, raw })) {
        overridden += 1;
      }
    } catch {
      // Ignore read errors when computing a summary.
    }
  }
  return { overridden, total: PREFERENCE_STORAGE_KEYS.length };
};

const capturePreferencesForReset = (): {
  values: Partial<Record<PreferenceStorageKey, string>>;
  present: PreferenceStorageKey[];
  failed: number;
  errors: string[];
} => {
  const values: Partial<Record<PreferenceStorageKey, string>> = {};
  const present: PreferenceStorageKey[] = [];
  let failed = 0;
  const errors: string[] = [];
  for (const key of PREFERENCE_STORAGE_KEYS) {
    try {
      const raw = Storage.getItem(key);
      if (raw === undefined) continue;
      values[key] = raw;
      present.push(key);
    } catch (error) {
      failed += 1;
      errors.push(error instanceof Error ? error.message : `${key}_read_failed`);
    }
  }
  return { values, present, failed, errors };
};

const clearPreferenceKeys = (): {
  resetCount: number;
  failed: number;
  errors: string[];
} => {
  let resetCount = 0;
  let failed = 0;
  const errors: string[] = [];
  for (const key of PREFERENCE_STORAGE_KEYS) {
    try {
      const raw = Storage.getItem(key);
      if (raw === undefined || isDefaultValue({ key, raw })) continue;
      const defaultValue = PREFERENCE_DEFAULTS[key];
      if (defaultValue !== undefined) {
        Storage.setItem(key, defaultValue);
      } else {
        Storage.removeItem(key);
      }
      resetCount += 1;
    } catch (error) {
      failed += 1;
      errors.push(error instanceof Error ? error.message : `${key}_reset_failed`);
    }
  }
  return { resetCount, failed, errors };
};

const resyncRoutingPreferences = (): void => {
  try {
    reloadAddMealRoutingPreferencesFromStorage();
  } catch {
    // Best-effort in-memory resync for the routing prefs store.
  }
};

export const resetPreferencesToDefault = (): DataOperationOutcome => {
  prepareForDataMutation();
  const captured = capturePreferencesForReset();
  if (captured.failed > 0) {
    return createOutcome({ failed: captured.failed, errors: captured.errors });
  }

  const snapshot: PreferenceUndoSnapshot = {
    version: 1,
    scope: "preferences",
    createdAt: new Date().toISOString(),
    values: captured.values,
    present: captured.present,
  };
  try {
    Storage.setItem(PREFERENCES_UNDO_KEY, JSON.stringify(snapshot));
  } catch (error) {
    return createOutcome({
      failed: 1,
      errors: [
        error instanceof Error
          ? error.message
          : "preferences_undo_snapshot_write_failed",
      ],
    });
  }

  const cleared = clearPreferenceKeys();
  resyncRoutingPreferences();
  return createOutcome({
    deleted: cleared.resetCount,
    failed: cleared.failed,
    ...(cleared.errors.length ? { errors: cleared.errors } : {}),
  });
};

const isPreferenceUndoSnapshot = (
  parsed: unknown,
): parsed is PreferenceUndoSnapshot => {
  if (!parsed || typeof parsed !== "object") return false;
  const candidate = parsed as Partial<PreferenceUndoSnapshot>;
  if (candidate.version !== 1) return false;
  return candidate.scope === "preferences";
};

const parseUndoSnapshot = ({
  raw,
}: { raw: string }): PreferenceUndoSnapshot | null | "invalid" => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return isPreferenceUndoSnapshot(parsed) ? parsed : null;
  } catch {
    return "invalid";
  }
};

const restorePreferenceSnapshot = (snapshot: PreferenceUndoSnapshot): {
  restored: number;
  failed: number;
  errors: string[];
} => {
  let restored = 0;
  let failed = 0;
  const errors: string[] = [];
  const presentSet = new Set(snapshot.present ?? []);
  for (const key of PREFERENCE_STORAGE_KEYS) {
    try {
      const value = snapshot.values?.[key];
      if (presentSet.has(key) && value !== undefined) {
        Storage.setItem(key, value);
        restored += 1;
      } else {
        Storage.removeItem(key);
      }
    } catch (error) {
      failed += 1;
      errors.push(error instanceof Error ? error.message : `${key}_undo_failed`);
    }
  }
  return { restored, failed, errors };
};

export const undoPreferenceReset = (): DataOperationOutcome => {
  prepareForDataMutation();
  let raw: string | undefined;
  try {
    raw = Storage.getItem(PREFERENCES_UNDO_KEY);
  } catch (error) {
    return createOutcome({
      failed: 1,
      errors: [error instanceof Error ? error.message : "preferences_undo_read_failed"],
    });
  }
  if (!raw) return createOutcome({ skipped: 1 });
  const snapshot = parseUndoSnapshot({ raw });
  if (snapshot === "invalid") {
    return createOutcome({ failed: 1, errors: ["invalid_preferences_undo_snapshot"] });
  }
  if (!snapshot) return createOutcome({ skipped: 1 });

  const restoredResult = restorePreferenceSnapshot(snapshot);
  resyncRoutingPreferences();

  let failed = restoredResult.failed;
  const errors = [...restoredResult.errors];
  if (failed === 0) {
    try {
      Storage.removeItem(PREFERENCES_UNDO_KEY);
    } catch {
      failed += 1;
      errors.push("preferences_undo_clear_failed");
    }
  }
  return createOutcome({
    restored: restoredResult.restored,
    undone: true,
    failed,
    ...(errors.length ? { errors } : {}),
  });
};

export const hasPreferenceUndoSnapshot = (): boolean => {
  try {
    const raw = Storage.getItem(PREFERENCES_UNDO_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<PreferenceUndoSnapshot>;
    return parsed.version === 1 && parsed.scope === "preferences";
  } catch {
    return false;
  }
};
