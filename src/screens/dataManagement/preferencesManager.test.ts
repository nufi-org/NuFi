import {
  PREFERENCES_UNDO_KEY,
  getPreferenceOverrideSummary,
  hasPreferenceUndoSnapshot,
  resetPreferencesToDefault,
  undoPreferenceReset,
} from "./preferencesManager";

const mockData = new Map<string, string>();
const mockFailReadKeys = new Set<string>();
const mockFailWriteKeys = new Set<string>();
const mockFailRemoveKeys = new Set<string>();
const mockReadThrows = new Map<string, unknown>();
const mockWriteThrows = new Map<string, unknown>();
const mockRemoveThrows = new Map<string, unknown>();
const mockPrepare = jest.fn();
const mockReloadRouting = jest.fn();

const mockReadStorageValue = (key: string) => {
  if (mockReadThrows.has(key)) throw mockReadThrows.get(key);
  if (mockFailReadKeys.has(key)) throw new Error(`read ${key}`);
  return mockData.get(key);
};

const mockWriteStorageValue = (key: string, value: string) => {
  if (mockWriteThrows.has(key)) throw mockWriteThrows.get(key);
  if (mockFailWriteKeys.has(key)) throw new Error(`write ${key}`);
  mockData.set(key, value);
};

const mockRemoveStorageValue = (key: string) => {
  if (mockRemoveThrows.has(key)) throw mockRemoveThrows.get(key);
  if (mockFailRemoveKeys.has(key)) throw new Error(`remove ${key}`);
  mockData.delete(key);
};

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockReadStorageValue(key),
    setItem: (key: string, value: string) =>
      mockWriteStorageValue(key, value),
    removeItem: (key: string) => mockRemoveStorageValue(key),
  },
}));

jest.mock("@/src/screens/addMeal/mealRoutingStore", () => ({
  reloadAddMealRoutingPreferencesFromStorage: () => mockReloadRouting(),
}));

jest.mock("./raceGuard", () => ({
  prepareForDataMutation: () => mockPrepare(),
}));

const waterDefault = JSON.stringify({
  customVessels: [],
  capacityOverrides: {},
  shapeOverrides: {},
});
const waterOverride = JSON.stringify({
  customVessels: [{ id: "v1" }],
  capacityOverrides: {},
  shapeOverrides: {},
});
const routingDefault = JSON.stringify({
  learnedPreferences: {},
  slotTargetOverrides: {},
  lockedSlots: [],
  strictNoOverflow: false,
  offDayDates: [],
});
const routingOverride = JSON.stringify({
  learnedPreferences: { breakfast: "home" },
  slotTargetOverrides: {},
  lockedSlots: [],
  strictNoOverflow: true,
  offDayDates: [],
});

const snapshot = (
  overrides: Partial<{
    version: number;
    scope: string;
    values: Record<string, string>;
    present: string[];
  }> = {},
) =>
  JSON.stringify({
    version: 1,
    scope: "preferences",
    createdAt: "2026-03-01T00:00:00.000Z",
    values: {
      COLOR_SCHEME: "dark",
      ENTRY_TIME_FORMAT: "12h",
      WATER_VESSEL_PREFERENCES: waterOverride,
    },
    present: ["COLOR_SCHEME", "ENTRY_TIME_FORMAT", "WATER_VESSEL_PREFERENCES"],
    ...overrides,
  });

describe("preferencesManager", () => {
  beforeEach(() => {
    mockData.clear();
    mockFailReadKeys.clear();
    mockFailWriteKeys.clear();
    mockFailRemoveKeys.clear();
    mockReadThrows.clear();
    mockWriteThrows.clear();
    mockRemoveThrows.clear();
    jest.clearAllMocks();
  });

  it("summarizes overridden preferences and ignores defaults and read errors", () => {
    expect(getPreferenceOverrideSummary()).toEqual({ overridden: 0, total: 4 });

    mockData.set("ENTRY_TIME_FORMAT", "24h");
    mockData.set("COLOR_SCHEME", "system");
    mockData.set("WATER_VESSEL_PREFERENCES", waterDefault);
    mockData.set("ADD_MEAL_ROUTING_PREFS", routingDefault);
    expect(getPreferenceOverrideSummary()).toEqual({ overridden: 0, total: 4 });

    mockData.set("ENTRY_TIME_FORMAT", "12h");
    mockData.set("COLOR_SCHEME", "dark");
    mockData.set("WATER_VESSEL_PREFERENCES", waterOverride);
    mockData.set("ADD_MEAL_ROUTING_PREFS", routingOverride);
    expect(getPreferenceOverrideSummary()).toEqual({ overridden: 4, total: 4 });

    mockData.set("WATER_VESSEL_PREFERENCES", "not-json");
    mockData.set("ADD_MEAL_ROUTING_PREFS", "[]");
    mockData.set("COLOR_SCHEME", "light");
    expect(getPreferenceOverrideSummary()).toEqual({ overridden: 3, total: 4 });

    mockFailReadKeys.add("COLOR_SCHEME");
    expect(getPreferenceOverrideSummary()).toEqual({ overridden: 2, total: 4 });
  });

  it("treats malformed and partially default preference payloads correctly", () => {
    mockData.set(
      "WATER_VESSEL_PREFERENCES",
      JSON.stringify({
        customVessels: [],
        capacityOverrides: null,
        shapeOverrides: {},
      }),
    );
    mockData.set(
      "ADD_MEAL_ROUTING_PREFS",
      JSON.stringify({
        learnedPreferences: {},
        slotTargetOverrides: {},
        lockedSlots: ["breakfast"],
        strictNoOverflow: false,
        offDayDates: [],
      }),
    );
    expect(getPreferenceOverrideSummary()).toEqual({ overridden: 1, total: 4 });

    mockData.set(
      "WATER_VESSEL_PREFERENCES",
      JSON.stringify({ customVessels: "not-array" }),
    );
    mockData.set(
      "ADD_MEAL_ROUTING_PREFS",
      JSON.stringify({
        learnedPreferences: {},
        slotTargetOverrides: {},
        lockedSlots: [],
        strictNoOverflow: false,
        offDayDates: ["2026-03-01"],
      }),
    );
    expect(getPreferenceOverrideSummary()).toEqual({ overridden: 2, total: 4 });

    mockData.set(
      "WATER_VESSEL_PREFERENCES",
      JSON.stringify({
        customVessels: [],
        capacityOverrides: { "1": 500 },
        shapeOverrides: {},
      }),
    );
    mockData.set(
      "ADD_MEAL_ROUTING_PREFS",
      JSON.stringify({
        learnedPreferences: {},
        slotTargetOverrides: { breakfast: "home" },
        lockedSlots: [],
        strictNoOverflow: false,
        offDayDates: [],
      }),
    );
    expect(getPreferenceOverrideSummary()).toEqual({ overridden: 2, total: 4 });
  });

  it("resets overridden preferences, stores an undo snapshot, and resyncs routing", () => {
    mockData.set("ENTRY_TIME_FORMAT", "12h");
    mockData.set("COLOR_SCHEME", "dark");
    mockData.set("WATER_VESSEL_PREFERENCES", waterOverride);
    mockData.set("ADD_MEAL_ROUTING_PREFS", routingOverride);

    const outcome = resetPreferencesToDefault();
    expect(mockPrepare).toHaveBeenCalledTimes(1);
    expect(outcome).toEqual({
      deleted: 4,
      skipped: 0,
      failed: 0,
    });
    expect(mockData.get("ENTRY_TIME_FORMAT")).toBe("24h");
    expect(mockData.has("COLOR_SCHEME")).toBe(false);
    expect(mockData.has("WATER_VESSEL_PREFERENCES")).toBe(false);
    expect(mockData.has("ADD_MEAL_ROUTING_PREFS")).toBe(false);
    expect(mockReloadRouting).toHaveBeenCalledTimes(1);

    const stored = JSON.parse(mockData.get(PREFERENCES_UNDO_KEY) ?? "{}") as {
      version: number;
      scope: string;
      values: Record<string, string>;
      present: string[];
    };
    expect(stored.version).toBe(1);
    expect(stored.scope).toBe("preferences");
    expect(stored.present).toEqual([
      "COLOR_SCHEME",
      "ENTRY_TIME_FORMAT",
      "WATER_VESSEL_PREFERENCES",
      "ADD_MEAL_ROUTING_PREFS",
    ]);
    expect(stored.values.COLOR_SCHEME).toBe("dark");
    expect(stored.values.ENTRY_TIME_FORMAT).toBe("12h");
  });

  it("skips already-default values during reset", () => {
    mockData.set("ENTRY_TIME_FORMAT", "24h");
    mockData.set("COLOR_SCHEME", "system");
    mockData.set("WATER_VESSEL_PREFERENCES", waterDefault);
    mockData.set("ADD_MEAL_ROUTING_PREFS", routingDefault);
    mockReloadRouting.mockImplementationOnce(() => {
      throw new Error("resync failed");
    });

    expect(resetPreferencesToDefault()).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 0,
    });
    expect(mockData.has(PREFERENCES_UNDO_KEY)).toBe(true);
  });

  it("reports capture and snapshot write failures during reset", () => {
    mockData.set("ENTRY_TIME_FORMAT", "12h");
    mockFailReadKeys.add("COLOR_SCHEME");
    expect(resetPreferencesToDefault()).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      errors: ["read COLOR_SCHEME"],
    });
    expect(mockData.has(PREFERENCES_UNDO_KEY)).toBe(false);

    mockFailReadKeys.clear();
    mockFailWriteKeys.add(PREFERENCES_UNDO_KEY);
    expect(resetPreferencesToDefault()).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      errors: [`write ${PREFERENCES_UNDO_KEY}`],
    });
  });

  it("uses fallback messages for non-Error failures during reset", () => {
    mockData.set("ENTRY_TIME_FORMAT", "12h");
    mockReadThrows.set("COLOR_SCHEME", "non-error");
    expect(resetPreferencesToDefault().errors).toEqual([
      "COLOR_SCHEME_read_failed",
    ]);
    mockReadThrows.clear();

    mockWriteThrows.set(PREFERENCES_UNDO_KEY, "fail");
    expect(resetPreferencesToDefault()).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      errors: ["preferences_undo_snapshot_write_failed"],
    });
    mockWriteThrows.clear();

    mockData.set("COLOR_SCHEME", "dark");
    mockWriteThrows.set("ENTRY_TIME_FORMAT", "fail");
    mockRemoveThrows.set("COLOR_SCHEME", "fail");
    expect(resetPreferencesToDefault()).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 2,
      errors: ["COLOR_SCHEME_reset_failed", "ENTRY_TIME_FORMAT_reset_failed"],
    });
    mockWriteThrows.clear();
    mockRemoveThrows.clear();
  });

  it("reports clear failures with fallback messages during reset", () => {
    mockData.set("COLOR_SCHEME", "dark");
    mockData.set("ENTRY_TIME_FORMAT", "12h");
    mockFailRemoveKeys.add("COLOR_SCHEME");
    mockFailWriteKeys.add("ENTRY_TIME_FORMAT");

    const outcome = resetPreferencesToDefault();
    expect(outcome).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 2,
      errors: ["remove COLOR_SCHEME", "write ENTRY_TIME_FORMAT"],
    });
  });

  it("restores preferences from a valid undo snapshot", () => {
    mockData.set(PREFERENCES_UNDO_KEY, snapshot());
    mockData.set("ADD_MEAL_ROUTING_PREFS", routingOverride);

    const outcome = undoPreferenceReset();
    expect(outcome).toEqual({
      deleted: 0,
      skipped: 0,
      restored: 3,
      failed: 0,
      undone: true,
    });
    expect(mockData.get("COLOR_SCHEME")).toBe("dark");
    expect(mockData.get("ENTRY_TIME_FORMAT")).toBe("12h");
    expect(mockData.get("WATER_VESSEL_PREFERENCES")).toBe(waterOverride);
    expect(mockData.has("ADD_MEAL_ROUTING_PREFS")).toBe(false);
    expect(mockData.has(PREFERENCES_UNDO_KEY)).toBe(false);
    expect(mockReloadRouting).toHaveBeenCalledTimes(1);
  });

  it("removes keys missing from the snapshot and handles non-Error undo write failures", () => {
    const snapshotRaw = JSON.stringify({
      version: 1,
      scope: "preferences",
      createdAt: "2026-03-01T00:00:00.000Z",
      values: { COLOR_SCHEME: "dark", ENTRY_TIME_FORMAT: undefined },
      present: ["COLOR_SCHEME", "ENTRY_TIME_FORMAT"],
    });
    mockData.set(PREFERENCES_UNDO_KEY, snapshotRaw);
    mockData.set("ENTRY_TIME_FORMAT", "12h");

    expect(undoPreferenceReset()).toMatchObject({
      restored: 1,
      failed: 0,
      undone: true,
    });
    expect(mockData.has("ENTRY_TIME_FORMAT")).toBe(false);

    mockData.set(PREFERENCES_UNDO_KEY, snapshot());
    mockData.set("COLOR_SCHEME", "light");
    mockFailWriteKeys.add("COLOR_SCHEME");
    expect(undoPreferenceReset()).toEqual({
      deleted: 0,
      skipped: 0,
      restored: 2,
      failed: 1,
      undone: true,
      errors: ["write COLOR_SCHEME"],
    });
    expect(mockData.has(PREFERENCES_UNDO_KEY)).toBe(true);
  });

  it("handles missing, invalid, and unavailable undo snapshots", () => {
    expect(undoPreferenceReset()).toEqual({ deleted: 0, skipped: 1, failed: 0 });

    mockData.set(PREFERENCES_UNDO_KEY, "{broken");
    expect(undoPreferenceReset()).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      errors: ["invalid_preferences_undo_snapshot"],
    });

    mockData.set(PREFERENCES_UNDO_KEY, snapshot({ version: 2 }));
    expect(undoPreferenceReset()).toEqual({ deleted: 0, skipped: 1, failed: 0 });

    mockData.set(PREFERENCES_UNDO_KEY, snapshot({ scope: "other" }));
    expect(undoPreferenceReset()).toEqual({ deleted: 0, skipped: 1, failed: 0 });

    mockFailReadKeys.add(PREFERENCES_UNDO_KEY);
    expect(undoPreferenceReset()).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      errors: [`read ${PREFERENCES_UNDO_KEY}`],
    });
  });

  it("reports undo read, write, and clear failures with fallback messages", () => {
    mockReadThrows.set(PREFERENCES_UNDO_KEY, "raw failure");
    expect(undoPreferenceReset()).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      errors: ["preferences_undo_read_failed"],
    });
    mockReadThrows.clear();

    mockData.set(PREFERENCES_UNDO_KEY, snapshot());
    mockWriteThrows.set("COLOR_SCHEME", "fail");
    expect(undoPreferenceReset()).toEqual({
      deleted: 0,
      skipped: 0,
      restored: 2,
      failed: 1,
      undone: true,
      errors: ["COLOR_SCHEME_undo_failed"],
    });
    mockWriteThrows.clear();

    mockData.set(PREFERENCES_UNDO_KEY, snapshot());
    mockRemoveThrows.set(PREFERENCES_UNDO_KEY, new Error("clear failed"));
    expect(undoPreferenceReset()).toEqual({
      deleted: 0,
      skipped: 0,
      restored: 3,
      failed: 1,
      undone: true,
      errors: ["preferences_undo_clear_failed"],
    });
    mockRemoveThrows.clear();
  });

  it("detects existing preference undo snapshots safely", () => {
    expect(hasPreferenceUndoSnapshot()).toBe(false);

    mockData.set(PREFERENCES_UNDO_KEY, snapshot());
    expect(hasPreferenceUndoSnapshot()).toBe(true);

    mockData.set(PREFERENCES_UNDO_KEY, snapshot({ version: 2 }));
    expect(hasPreferenceUndoSnapshot()).toBe(false);

    mockData.set(PREFERENCES_UNDO_KEY, snapshot({ scope: "other" }));
    expect(hasPreferenceUndoSnapshot()).toBe(false);

    mockData.set(PREFERENCES_UNDO_KEY, "{broken");
    expect(hasPreferenceUndoSnapshot()).toBe(false);

    mockData.set(PREFERENCES_UNDO_KEY, "null");
    expect(hasPreferenceUndoSnapshot()).toBe(false);

    mockFailReadKeys.add(PREFERENCES_UNDO_KEY);
    expect(hasPreferenceUndoSnapshot()).toBe(false);
  });
});
