import Storage from "@/src/storage";
import { MealTime } from "@/src/screens/home/types";
import { defaultLayouts } from "@/src/store/customization/layoutItems";
import { useCustomizationStore } from "@/src/store/customizationStore";
import {
  createDefaultLayout,
  getBuiltInWidgets,
} from "@/src/screens/customization/builtInRegistry";
import {
  PREFERENCES_UNDO_KEY,
  getPreferenceOverrideSummary,
  resetPreferencesToDefault,
  undoPreferenceReset,
} from "../preferencesManager";
import { normalizePersistedLayouts } from "@/src/store/customization/layoutNormalization";
import {
  GLOBAL_LAYOUT_UNDO_KEY,
  getLayoutScreenOptions,
  getPersonalLayoutSnapshotInfo,
  getScreenLayoutUndoKey,
  getUndoSnapshotOptions,
  hasUndoSnapshot,
  resetAllLayoutsWithUndo,
  resetScreenLayoutToDefault,
  restorePersonalLayoutSnapshot,
  savePersonalLayoutSnapshot,
  undoLayoutAction,
} from "../layoutManager";
import {
  deleteFoodLogSelection,
  deleteHistorySelection,
  restoreVaultBatchById,
} from "../logsManager";
import { getDataLayoutStatus } from "../status";
import {
  VAULT_STORAGE_KEY,
  VAULT_TTL_MS,
  getVaultSummary,
  pruneExpiredVaultBatches,
  writeVaultBatch,
} from "../vault";
import type { StoredMeal } from "@/src/utils/services/mealsService";

const mockStorageData = new Map<string, string>();
const mockFailSetKeys = new Set<string>();
const mockFailGetKeys = new Set<string>();
const mockFailRemoveKeys = new Set<string>();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => {
      if (mockFailGetKeys.has(key)) {
        throw new Error(`read failed: ${key}`);
      }
      return mockStorageData.get(key);
    },
    setItem: (key: string, value: string) => {
      if (mockFailSetKeys.has(key)) {
        throw new Error(`write failed: ${key}`);
      }
      mockStorageData.set(key, value);
    },
    removeItem: (key: string) => {
      if (mockFailRemoveKeys.has(key)) {
        throw new Error(`remove failed: ${key}`);
      }
      mockStorageData.delete(key);
    },
    clear: () => mockStorageData.clear(),
  },
}));

jest.mock("@react-native-async-storage/async-storage", () => ({
  __esModule: true,
  default: {
    getItem: jest.fn().mockResolvedValue(null),
    setItem: jest.fn().mockResolvedValue(undefined),
    removeItem: jest.fn().mockResolvedValue(undefined),
    getAllKeys: jest.fn().mockResolvedValue([]),
  },
}));

const makeMeal = (id: string, day: string): StoredMeal => ({
  id,
  mealTime: MealTime.Breakfast,
  createdAt: `${day}T09:00:00.000Z`,
  day,
  mealOrder: 1,
  food: [
    {
      id: `food-${id}`,
      name: `Food ${id}`,
      name_en: `Food ${id}`,
      energy: 100,
      protein: 5,
      carbohydrate: 10,
      fat: 2,
      multiplier: 1,
    } as unknown as StoredMeal["food"][number],
  ],
});

const makeHistoryEntry = (foodId: string, day: string) => ({
  foodId,
  name: foodId,
  energy: 100,
  protein: 5,
  carbohydrate: 10,
  fat: 2,
  timestamp: `${day}T09:00:00.000Z`,
  day,
  mealOrder: 1,
});

const customizeLayouts = () => {
  const defaults = defaultLayouts("standard");
  const home = defaults.home!.map((item, index) =>
    index === 0 ? { ...item, order: 20, row: 7 } : item,
  );
  const foods = defaults.foods!.map((item, index) =>
    index === 0 ? { ...item, order: 15, col: 3 } : item,
  );
  useCustomizationStore.setState({ layouts: { ...defaults, home, foods } });
  return { defaults, home, foods };
};

const readJson = <T>(key: string): T => JSON.parse(Storage.getItem(key as never)!) as T;

describe("Data & Layout management", () => {
  beforeEach(() => {
    mockStorageData.clear();
    mockFailSetKeys.clear();
    mockFailGetKeys.clear();
    mockFailRemoveKeys.clear();
    useCustomizationStore.setState({
      layouts: defaultLayouts("standard"),
      gridResolution: "standard",
      draftLayouts: null,
      draftHistory: {},
      measuredSpans: {},
      isEditing: false,
    });
  });

  it("resets only one screen layout and leaves sibling screens, meal logs, weight logs, and the vault untouched", () => {
    const { defaults, foods } = customizeLayouts();
    const mealsBefore = JSON.stringify([
      makeMeal("meal-home", "2026-12-18"),
      makeMeal("meal-other", "2026-12-19"),
    ]);
    const weightUser = JSON.stringify({
      email: "u@example.com",
      weightHistory: [
        {
          id: "w1",
          createdAt: "2026-12-18T09:00:00.000Z",
          oldWeight: 80,
          newWeight: 79,
        },
      ],
    });
    Storage.setItem("MEALS" as never, mealsBefore);
    Storage.setItem("USER" as never, weightUser);
    writeVaultBatch({
      scope: "foodLog",
      payload: { meals: [makeMeal("vault-meal", "2026-12-17")] },
      now: 1_000,
    });
    const vaultBefore = Storage.getItem(VAULT_STORAGE_KEY);

    const outcome = resetScreenLayoutToDefault("home");

    expect(outcome).toMatchObject({ failed: 0, deleted: 0, skipped: 0 });
    const state = useCustomizationStore.getState();
    expect(JSON.stringify(state.layouts.home)).toBe(
      JSON.stringify(defaults.home),
    );
    expect(state.layouts.foods).toEqual(foods);
    expect(getScreenLayoutUndoKey("home")).toBe("undoSnapshot:screen:home");
    expect(hasUndoSnapshot("home")).toBe(true);
    expect(Storage.getItem("MEALS" as never)).toBe(mealsBefore);
    expect(Storage.getItem("USER" as never)).toBe(weightUser);
    expect(Storage.getItem(VAULT_STORAGE_KEY)).toBe(vaultBefore);
    expect(getVaultSummary(1_000).batches).toHaveLength(1);
  });

  it("undoes only the matching screen or global snapshot, clears it, and preserves personal snapshots", () => {
    const { home, foods } = customizeLayouts();
    savePersonalLayoutSnapshot("foods");
    const personalBefore = Storage.getItem("PERSONAL_LAYOUT_SNAPSHOTS" as never);

    resetScreenLayoutToDefault("home");
    expect(hasUndoSnapshot("home")).toBe(true);
    expect(hasUndoSnapshot("foods")).toBe(false);

    const wrongScope = undoLayoutAction("foods");
    expect(wrongScope.skipped).toBe(1);
    expect(hasUndoSnapshot("home")).toBe(true);
    expect(useCustomizationStore.getState().layouts.foods).toEqual(foods);

    const restoredScreen = undoLayoutAction("home");
    expect(restoredScreen).toMatchObject({ undone: true, failed: 0 });
    expect(useCustomizationStore.getState().layouts.home).toEqual(home);
    expect(useCustomizationStore.getState().layouts.foods).toEqual(foods);
    expect(Storage.getItem(getScreenLayoutUndoKey("home"))).toBeUndefined();
    expect(Storage.getItem("PERSONAL_LAYOUT_SNAPSHOTS" as never)).toBe(
      personalBefore,
    );
    expect(getPersonalLayoutSnapshotInfo("foods")?.savedAt).toBeTruthy();

    resetAllLayoutsWithUndo();
    expect(Storage.getItem(GLOBAL_LAYOUT_UNDO_KEY)).toBeTruthy();
    expect(useCustomizationStore.getState().layouts.home).toEqual(
      createDefaultLayout("home"),
    );

    const ignoredScreenUndo = undoLayoutAction("home");
    expect(ignoredScreenUndo.skipped).toBe(1);
    expect(Storage.getItem(GLOBAL_LAYOUT_UNDO_KEY)).toBeTruthy();

    const restoredGlobal = undoLayoutAction();
    expect(restoredGlobal).toMatchObject({ undone: true, failed: 0 });
    expect(useCustomizationStore.getState().layouts.home).toEqual(home);
    expect(useCustomizationStore.getState().layouts.foods).toEqual(foods);
    expect(Storage.getItem(GLOBAL_LAYOUT_UNDO_KEY)).toBeUndefined();
    expect(Storage.getItem("PERSONAL_LAYOUT_SNAPSHOTS" as never)).toBe(
      personalBefore,
    );

    savePersonalLayoutSnapshot("foods");
    expect(restorePersonalLayoutSnapshot("foods").failed).toBe(0);
  });


  it("restores preference defaults with a dedicated undo snapshot", () => {
    Storage.setItem("COLOR_SCHEME" as never, "dark");
    Storage.setItem("ENTRY_TIME_FORMAT" as never, "12h");
    Storage.setItem("WATER_VESSEL_PREFERENCES" as never, JSON.stringify({
      customVessels: [{ id: "v1" }],
      capacityOverrides: {},
      shapeOverrides: {},
    }));
    expect(getPreferenceOverrideSummary().overridden).toBe(3);

    const reset = resetPreferencesToDefault();
    expect(reset.failed).toBe(0);
    expect(reset.deleted).toBe(3);
    expect(Storage.getItem("COLOR_SCHEME" as never)).toBeUndefined();
    expect(Storage.getItem("ENTRY_TIME_FORMAT" as never)).toBe("24h");
    expect(Storage.getItem(PREFERENCES_UNDO_KEY)).toBeTruthy();
    expect(getPreferenceOverrideSummary().overridden).toBe(0);

    const undone = undoPreferenceReset();
    expect(undone).toMatchObject({ failed: 0, undone: true });
    expect(Storage.getItem("COLOR_SCHEME" as never)).toBe("dark");
    expect(Storage.getItem("ENTRY_TIME_FORMAT" as never)).toBe("12h");
    expect(Storage.getItem(PREFERENCES_UNDO_KEY)).toBeUndefined();
    expect(getPreferenceOverrideSummary().overridden).toBe(3);
  });

  it("registers the locked profile entry widget and restores it for persisted layouts", () => {
    const profileWidgets = getBuiltInWidgets("profile");
    const entry = profileWidgets.find(
      (widget) => widget.id === "settings.data_layout",
    );
    expect(entry).toMatchObject({
      locked: true,
      screenId: "profile",
      integration: expect.objectContaining({
        component: "profile.dataLayout",
      }),
    });
    const persisted = {
      profile: createDefaultLayout("profile").filter(
        (item) => item.widgetId !== "settings.data_layout",
      ),
    };
    const normalized = normalizePersistedLayouts(persisted, "standard");
    expect(
      normalized.profile?.some(
        (item) => item.widgetId === "settings.data_layout",
      ),
    ).toBe(true);
  });

  it("creates a compressed 7-day vault entry for a food-log range, surfaces status, restores with dedupe, and prunes after 7 days", () => {
    const now = new Date(2026, 11, 20, 12, 0, 0).getTime();
    const meals = [
      makeMeal("meal-a", "2026-12-18"),
      makeMeal("meal-b", "2026-12-19"),
      makeMeal("meal-keep", "2026-12-10"),
    ];
    Storage.setItem("MEALS" as never, JSON.stringify(meals));

    const outcome = deleteFoodLogSelection(
      { mode: "range", startDay: "2026-12-18", endDay: "2026-12-19" },
      { now },
    );

    expect(outcome.deleted).toBe(2);
    expect(outcome.failed).toBe(0);
    expect(outcome.vault?.status).toBe("written");
    expect(outcome.vault?.writtenEntries).toBe(2);

    const summary = getVaultSummary(now);
    expect(summary.batchCount).toBe(1);
    expect(summary.entryCount).toBe(2);
    expect(summary.nextExpiryAt).toBe(now + VAULT_TTL_MS);
    expect(getDataLayoutStatus(now).vaultEntries).toBe(2);
    expect(getDataLayoutStatus(now).hasAnyRecoverableOrCustom).toBe(true);

    const rawVault = Storage.getItem(VAULT_STORAGE_KEY)!;
    expect(rawVault).toContain("zlib-base64");
    expect(rawVault).not.toContain("meal-a");
    expect(readJson<StoredMeal[]>("MEALS").map((meal) => meal.id)).toEqual(
      ["meal-keep"],
    );

    const batchId = outcome.vault!.batchId!;
    const restored = restoreVaultBatchById(batchId, now);
    expect(restored).toMatchObject({ restored: 2, skipped: 0, failed: 0 });
    expect(
      readJson<StoredMeal[]>("MEALS").map((meal) => meal.id).sort(),
    ).toEqual(["meal-a", "meal-b", "meal-keep"]);
    expect(getVaultSummary(now).batchCount).toBe(0);

    const secondDelete = deleteFoodLogSelection(
      { mode: "range", startDay: "2026-12-18", endDay: "2026-12-19" },
      { now: now + 1_000 },
    );
    const duplicate = readJson<StoredMeal[]>("MEALS");
    duplicate.push(makeMeal("meal-a", "2026-12-18"));
    Storage.setItem("MEALS" as never, JSON.stringify(duplicate));

    const deduped = restoreVaultBatchById(
      secondDelete.vault!.batchId!,
      now + 1_000,
    );
    expect(deduped).toMatchObject({ restored: 1, skipped: 1, failed: 0 });
    const finalMeals = readJson<StoredMeal[]>("MEALS").map(
      (meal) => meal.id,
    );
    expect(finalMeals.filter((id) => id === "meal-a")).toHaveLength(1);

    const expiredDelete = deleteFoodLogSelection(
      { mode: "range", startDay: "2026-12-18", endDay: "2026-12-19" },
      { now: now + 2_000 },
    );
    const prune = pruneExpiredVaultBatches(now + 2_000 + VAULT_TTL_MS + 1);
    expect(prune.removed).toBe(1);
    expect(prune.failed).toBe(0);
    expect(getVaultSummary(now + 2_000 + VAULT_TTL_MS + 1).batchCount).toBe(0);
    expect(
      restoreVaultBatchById(
        expiredDelete.vault!.batchId!,
        now + 2_000 + VAULT_TTL_MS + 1,
      ),
    ).toMatchObject({ failed: 0, skipped: 1 });
  });

  it("reports non-zero failed counts on partial storage errors without silently succeeding", () => {
    mockFailSetKeys.add("undoSnapshot:screen:home");
    customizeLayouts();
    const layoutFailure = resetScreenLayoutToDefault("home");
    expect(layoutFailure.failed).toBeGreaterThan(0);
    expect(useCustomizationStore.getState().layouts.home).not.toEqual(
      createDefaultLayout("home"),
    );
    mockFailSetKeys.delete("undoSnapshot:screen:home");

    mockFailSetKeys.add(VAULT_STORAGE_KEY);
    Storage.setItem("MEALS" as never, JSON.stringify([makeMeal("m1", "2026-12-18")]));
    const vaultFailure = deleteFoodLogSelection(
      { mode: "day", day: "2026-12-18" },
      { now: 1 },
    );
    expect(vaultFailure.failed).toBeGreaterThan(0);
    expect(vaultFailure.vault?.status).toBe("failed");
    expect(readJson<StoredMeal[]>("MEALS")).toHaveLength(1);
    mockFailSetKeys.delete(VAULT_STORAGE_KEY);

    Storage.setItem(
      "MEALS" as never,
      JSON.stringify([makeMeal("old-meal", "2026-12-01")]),
    );
    Storage.setItem(
      "FOOD_LOG_HISTORY" as never,
      JSON.stringify([makeHistoryEntry("old-food", "2026-12-01")]),
    );
    mockFailSetKeys.add("FOOD_LOG_HISTORY");
    const partial = deleteHistorySelection({
      cutoffDay: "2026-12-31",
      keepToday: false,
      permanent: true,
      now: new Date(2026, 11, 31, 12, 0, 0).getTime(),
    });
    expect(partial.deleted).toBe(1);
    expect(partial.failed).toBeGreaterThan(0);
    expect(partial.errors?.length).toBeGreaterThan(0);
  });

  it("skips unknown screens and missing personal snapshots, and reports malformed snapshot stores", () => {
    expect(resetScreenLayoutToDefault("unknown-screen")).toMatchObject({
      skipped: 1,
      failed: 0,
    });
    expect(savePersonalLayoutSnapshot("unknown-screen")).toMatchObject({
      skipped: 1,
      failed: 0,
    });
    expect(restorePersonalLayoutSnapshot("home")).toMatchObject({
      skipped: 1,
      failed: 0,
    });

    Storage.setItem("PERSONAL_LAYOUT_SNAPSHOTS" as never, "{bad-json");
    expect(getPersonalLayoutSnapshotInfo("home")).toBeNull();
    expect(savePersonalLayoutSnapshot("home")).toMatchObject({ failed: 1 });
    expect(restorePersonalLayoutSnapshot("home")).toMatchObject({ failed: 1 });

    Storage.setItem(
      "PERSONAL_LAYOUT_SNAPSHOTS" as never,
      JSON.stringify({
        version: 1,
        screens: {
          home: { savedAt: 42, items: [] },
          foods: { savedAt: "now", items: [{ instanceId: 1, widgetId: "w" }] },
          profile: {
            savedAt: "2026-01-01T00:00:00.000Z",
            items: [{ instanceId: "i1", widgetId: "w1" }],
          },
        },
      }),
    );
    expect(getPersonalLayoutSnapshotInfo("home")).toBeNull();
    expect(getPersonalLayoutSnapshotInfo("foods")).toBeNull();
    expect(getPersonalLayoutSnapshotInfo("profile")).toEqual({
      savedAt: "2026-01-01T00:00:00.000Z",
      items: [{ instanceId: "i1", widgetId: "w1" }],
    });
    const options = getLayoutScreenOptions();
    expect(
      options.find((option) => option.id === "profile")?.hasPersonalSnapshot,
    ).toBe(true);
    expect(
      options.find((option) => option.id === "home")?.hasPersonalSnapshot,
    ).toBe(false);

    Storage.setItem(
      "PERSONAL_LAYOUT_SNAPSHOTS" as never,
      JSON.stringify({ version: 2, screens: {} }),
    );
    expect(getPersonalLayoutSnapshotInfo("profile")).toBeNull();
    Storage.setItem("PERSONAL_LAYOUT_SNAPSHOTS" as never, "[]");
    expect(getPersonalLayoutSnapshotInfo("profile")).toBeNull();

    Storage.setItem(
      "PERSONAL_LAYOUT_SNAPSHOTS" as never,
      JSON.stringify({ version: 1, screens: {} }),
    );
    mockFailSetKeys.add("PERSONAL_LAYOUT_SNAPSHOTS");
    const writeFailure = savePersonalLayoutSnapshot("home");
    expect(writeFailure).toMatchObject({
      failed: 1,
      errors: ["write failed: PERSONAL_LAYOUT_SNAPSHOTS"],
    });
  });

  it("treats missing and malformed screen undo snapshots as unavailable", () => {
    expect(hasUndoSnapshot("home")).toBe(false);
    expect(hasUndoSnapshot()).toBe(false);
    expect(getUndoSnapshotOptions()).toEqual({ screen: false, global: false });

    Storage.setItem(getScreenLayoutUndoKey("home") as never, "{bad-json");
    expect(hasUndoSnapshot("home")).toBe(false);
    expect(undoLayoutAction("home")).toMatchObject({ failed: 1 });
    expect(undoLayoutAction("home").errors?.[0]).toContain("JSON");

    Storage.setItem(getScreenLayoutUndoKey("home") as never, "[]");
    expect(hasUndoSnapshot("home")).toBe(false);
    expect(undoLayoutAction("home")).toMatchObject({
      failed: 1,
      errors: ["invalid_undo_snapshot"],
    });

    Storage.setItem(
      getScreenLayoutUndoKey("home") as never,
      JSON.stringify({ version: 1, layouts: [] }),
    );
    expect(undoLayoutAction("home")).toMatchObject({
      failed: 1,
      errors: ["invalid_undo_snapshot"],
    });
  });

  it("validates screen undo layouts and ignores snapshots for other scopes", () => {
    Storage.setItem(
      getScreenLayoutUndoKey("home") as never,
      JSON.stringify({
        version: 1,
        scope: "screen",
        screenId: "home",
        layouts: { home: [{ instanceId: 7, widgetId: "w" }] },
      }),
    );
    expect(hasUndoSnapshot("home")).toBe(true);
    expect(undoLayoutAction("home")).toMatchObject({
      failed: 1,
      errors: ["invalid_undo_layouts"],
    });

    Storage.setItem(
      getScreenLayoutUndoKey("home") as never,
      JSON.stringify({
        version: 1,
        scope: "globalLayout",
        layouts: {},
      }),
    );
    expect(hasUndoSnapshot("home")).toBe(false);
    expect(undoLayoutAction("home")).toMatchObject({ skipped: 1, failed: 0 });

    Storage.setItem(
      getScreenLayoutUndoKey("home") as never,
      JSON.stringify({
        version: 1,
        scope: "screen",
        screenId: "foods",
        layouts: {},
      }),
    );
    expect(hasUndoSnapshot("home")).toBe(false);
    expect(undoLayoutAction("home")).toMatchObject({ skipped: 1, failed: 0 });
  });

  it("handles global undo snapshots and reports undo read failures", () => {
    Storage.setItem(
      getScreenLayoutUndoKey("home") as never,
      JSON.stringify({
        scope: "screen",
        screenId: "home",
        layouts: {},
      }),
    );
    expect(hasUndoSnapshot("home")).toBe(true);
    expect(undoLayoutAction("home")).toMatchObject({ skipped: 1, failed: 0 });

    Storage.setItem(
      GLOBAL_LAYOUT_UNDO_KEY as never,
      JSON.stringify({ layouts: {}, scope: "screen", createdAt: 5 }),
    );
    expect(hasUndoSnapshot()).toBe(false);
    expect(undoLayoutAction()).toMatchObject({ skipped: 1, failed: 0 });

    Storage.removeItem(GLOBAL_LAYOUT_UNDO_KEY as never);
    expect(undoLayoutAction()).toMatchObject({ skipped: 1, failed: 0 });

    mockFailGetKeys.add("undoSnapshot:screen:home");
    expect(hasUndoSnapshot("home")).toBe(false);
    expect(undoLayoutAction("home")).toMatchObject({
      failed: 1,
      errors: ["read failed: undoSnapshot:screen:home"],
    });
    mockFailGetKeys.delete("undoSnapshot:screen:home");

    mockFailGetKeys.add(GLOBAL_LAYOUT_UNDO_KEY);
    expect(hasUndoSnapshot()).toBe(false);
    expect(undoLayoutAction()).toMatchObject({
      failed: 1,
      errors: [`read failed: ${GLOBAL_LAYOUT_UNDO_KEY}`],
    });
    mockFailGetKeys.delete(GLOBAL_LAYOUT_UNDO_KEY);
  });

  it("reports write failures for global reset, personal restore, and undo snapshot removal", () => {
    customizeLayouts();
    mockFailSetKeys.add(GLOBAL_LAYOUT_UNDO_KEY);
    expect(resetAllLayoutsWithUndo()).toMatchObject({
      failed: 1,
      errors: [`write failed: ${GLOBAL_LAYOUT_UNDO_KEY}`],
    });
    expect(Storage.getItem(GLOBAL_LAYOUT_UNDO_KEY)).toBeUndefined();
    mockFailSetKeys.delete(GLOBAL_LAYOUT_UNDO_KEY);

    savePersonalLayoutSnapshot("foods");
    mockFailSetKeys.add("CUSTOMIZATION_LAYOUTS");
    const restoreFailure = restorePersonalLayoutSnapshot("foods");
    expect(restoreFailure).toMatchObject({ failed: 1 });
    expect(restoreFailure.errors?.length).toBeGreaterThan(0);
    mockFailSetKeys.delete("CUSTOMIZATION_LAYOUTS");

    resetScreenLayoutToDefault("home");
    mockFailRemoveKeys.add(getScreenLayoutUndoKey("home"));
    const undoFailure = undoLayoutAction("home");
    expect(undoFailure).toMatchObject({
      undone: true,
      failed: 1,
      errors: ["undo_snapshot_clear_failed"],
    });
    expect(hasUndoSnapshot("home")).toBe(true);
    mockFailRemoveKeys.delete(getScreenLayoutUndoKey("home"));
  });

  it("keeps undo snapshots intact when applying or persisting layout changes fails", () => {
    const { home } = customizeLayouts();
    resetScreenLayoutToDefault("home");
    mockFailSetKeys.add("CUSTOMIZATION_LAYOUTS");
    const failedUndo = undoLayoutAction("home");
    expect(failedUndo.failed).toBe(1);
    expect(failedUndo.undone).toBeUndefined();
    expect(hasUndoSnapshot("home")).toBe(true);
    expect(useCustomizationStore.getState().layouts.home).toEqual(home);
    mockFailSetKeys.delete("CUSTOMIZATION_LAYOUTS");

    resetAllLayoutsWithUndo();
    mockFailSetKeys.add("CUSTOMIZATION_LAYOUTS");
    expect(undoLayoutAction()).toMatchObject({ failed: 1 });
    expect(hasUndoSnapshot()).toBe(true);
    mockFailSetKeys.delete("CUSTOMIZATION_LAYOUTS");
  });
});