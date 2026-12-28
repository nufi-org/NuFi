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

const isDefaultValue = (key: PreferenceStorageKey, raw: string): boolean => {
  const defaultValue = PREFERENCE_DEFAULTS[key];
  if (defaultValue !== undefined) return raw === defaultValue;
  if (key === "COLOR_SCHEME") return raw !== "dark" && raw !== "light";
  if (key === "WATER_VESSEL_PREFERENCES") {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return (
        Array.isArray(parsed.customVessels) &&
        parsed.customVessels.length === 0 &&
        Object.keys((parsed.capacityOverrides as object) ?? {}).length === 0 &&
        Object.keys((parsed.shapeOverrides as object) ?? {}).length === 0
      );
    } catch {
      return false;
    }
  }
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const learned = parsed.learnedPreferences;
    const overrides = parsed.slotTargetOverrides;
    const locked = parsed.lockedSlots;
    return (
      (!learned || Object.keys(learned as object).length === 0) &&
      (!overrides || Object.keys(overrides as object).length === 0) &&
      (!locked || (Array.isArray(locked) && locked.length === 0)) &&
      !parsed.strictNoOverflow &&
      (!Array.isArray(parsed.offDayDates) || parsed.offDayDates.length === 0)
    );
  } catch {
    return false;
  }
};

export const getPreferenceOverrideSummary = (): {
  overridden: number;
  total: number;
} => {
  let overridden = 0;
  for (const key of PREFERENCE_STORAGE_KEYS) {
    try {
      const raw = Storage.getItem(key);
      if (raw !== undefined && !isDefaultValue(key, raw)) {
        overridden += 1;
      }
    } catch {
      // Ignore read errors when computing a summary.
    }
  }
  return { overridden, total: PREFERENCE_STORAGE_KEYS.length };
};

export const resetPreferencesToDefault = (): DataOperationOutcome => {
  prepareForDataMutation();
  const values: Partial<Record<PreferenceStorageKey, string>> = {};
  const present: PreferenceStorageKey[] = [];
  let failed = 0;
  const errors: string[] = [];

  for (const key of PREFERENCE_STORAGE_KEYS) {
    try {
      const raw = Storage.getItem(key);
      if (raw !== undefined) {
        values[key] = raw;
        present.push(key);
      }
    } catch (error) {
      failed += 1;
      errors.push(error instanceof Error ? error.message : `${key}_read_failed`);
    }
  }

  if (failed > 0) {
    return createOutcome({ failed, errors });
  }

  const snapshot: PreferenceUndoSnapshot = {
    version: 1,
    scope: "preferences",
    createdAt: new Date().toISOString(),
    values,
    present,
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

  let resetCount = 0;
  for (const key of PREFERENCE_STORAGE_KEYS) {
    try {
      const raw = Storage.getItem(key);
      if (raw === undefined || isDefaultValue(key, raw)) continue;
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

  try {
    reloadAddMealRoutingPreferencesFromStorage();
  } catch {
    // Best-effort in-memory resync for the routing prefs store.
  }

  return createOutcome({
    deleted: resetCount,
    failed,
    ...(errors.length ? { errors } : {}),
  });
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
  let snapshot: PreferenceUndoSnapshot;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      !parsed ||
      typeof parsed !== "object" ||
      (parsed as PreferenceUndoSnapshot).version !== 1 ||
      (parsed as PreferenceUndoSnapshot).scope !== "preferences"
    ) {
      return createOutcome({ skipped: 1 });
    }
    snapshot = parsed as PreferenceUndoSnapshot;
  } catch {
    return createOutcome({ failed: 1, errors: ["invalid_preferences_undo_snapshot"] });
  }

  let failed = 0;
  let restored = 0;
  const errors: string[] = [];
  const presentSet = new Set(snapshot.present ?? []);
  for (const key of PREFERENCE_STORAGE_KEYS) {
    try {
      if (presentSet.has(key) && snapshot.values?.[key] !== undefined) {
        Storage.setItem(key, snapshot.values[key] as string);
        restored += 1;
      } else {
        Storage.removeItem(key);
      }
    } catch (error) {
      failed += 1;
      errors.push(error instanceof Error ? error.message : `${key}_undo_failed`);
    }
  }

  try {
    reloadAddMealRoutingPreferencesFromStorage();
  } catch {
    // Best-effort resync.
  }

  if (failed === 0) {
    try {
      Storage.removeItem(PREFERENCES_UNDO_KEY);
    } catch {
      failed += 1;
      errors.push("preferences_undo_clear_failed");
    }
  }

  return createOutcome({
    restored,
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
