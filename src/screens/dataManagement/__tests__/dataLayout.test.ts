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
  getPersonalLayoutSnapshotInfo,
  getScreenLayoutUndoKey,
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

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockStorageData.get(key),
    setItem: (key: string, value: string) => {
      if (mockFailSetKeys.has(key)) {
        throw new Error(`write failed: ${key}`);
      }
      mockStorageData.set(key, value);
    },
    removeItem: (key: string) => {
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
});
