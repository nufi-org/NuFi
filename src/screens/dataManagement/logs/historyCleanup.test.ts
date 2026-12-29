import { formatLocalDayKey } from "@/src/utils/consumedAt";
import type { StoredMeal } from "@/src/utils/services/mealsService";
import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import type { VaultReport } from "../types";
import { previewHistoryCleanup, deleteHistorySelection } from "./historyCleanup";

const HISTORY_KEY = "FOOD_LOG_HISTORY";
const mockStorageData = new Map<string, string>();
const mockFailGetKeys = new Set<string>();
const mockFailSetKeys = new Set<string>();
const mockPrepareForDataMutation = jest.fn();
const mockWriteHistory = jest.fn();
const mockWriteVaultBatch = jest.fn();

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => {
      if (mockFailGetKeys.has(key)) throw new Error(`read ${key}`);
      return mockStorageData.get(key) ?? null;
    },
    setItem: (key: string, value: string) => {
      if (mockFailSetKeys.has(key)) throw new Error(`write ${key}`);
      mockStorageData.set(key, value);
    },
    removeItem: (key: string) => {
      mockStorageData.delete(key);
    },
    clear: () => mockStorageData.clear(),
  },
}));

jest.mock("@/src/utils/foodSearchHistory", () => ({
  FOOD_LOG_HISTORY_STORAGE_KEY: "FOOD_LOG_HISTORY",
  writeFoodLogHistory: (...args: unknown[]) => mockWriteHistory(...args),
}));

jest.mock("../raceGuard", () => ({
  prepareForDataMutation: () => mockPrepareForDataMutation(),
}));

jest.mock("../vault", () => {
  const payloadModule = jest.requireActual(
    "@/src/screens/dataManagement/vault/payload",
  ) as typeof import("../vault/payload");
  return {
    capVaultPayload: payloadModule.capVaultPayload,
    writeVaultBatch: (...args: unknown[]) => mockWriteVaultBatch(...args),
  };
});

const baseDate = new Date();
const day = (offset: number): string =>
  formatLocalDayKey(
    new Date(
      baseDate.getFullYear(),
      baseDate.getMonth(),
      baseDate.getDate() + offset,
      12,
    ),
  );
const dayNoonIso = (offset: number): string =>
  new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + offset,
    12,
  ).toISOString();

const meal = (id: string, consumedOffset: number): StoredMeal =>
  ({
    id,
    consumedAt: dayNoonIso(consumedOffset),
  }) as unknown as StoredMeal;

const historyEntry = (
  foodId: string,
  overrides: Partial<FoodLogHistoryEntry> = {},
): FoodLogHistoryEntry => ({
  foodId,
  name: foodId,
  energy: 100,
  protein: 5,
  carbohydrate: 10,
  fat: 2,
  timestamp: dayNoonIso(-2),
  day: day(-2),
  mealOrder: 0,
  ...overrides,
});

const writtenReport = (): VaultReport => ({
  status: "written",
  batchId: "batch-1",
  writtenEntries: 1,
  skippedEntries: 0,
});

describe("history cleanup", () => {
  beforeEach(() => {
    mockStorageData.clear();
    mockFailGetKeys.clear();
    mockFailSetKeys.clear();
    jest.clearAllMocks();
    mockWriteVaultBatch.mockReturnValue({
      report: writtenReport(),
      outcome: {
        deleted: 0,
        skipped: 0,
        failed: 0,
        vault: writtenReport(),
      },
    });
  });

  it("previews invalid cutoffs without reading storage", () => {
    expect(previewHistoryCleanup({ cutoffDay: "bad" })).toEqual({
      entryCount: 0,
      mealCount: 0,
      historyCount: 0,
      dayCount: 0,
      days: [],
      failed: 1,
    });
  });

  it("previews matches while keeping today by default", () => {
    mockStorageData.set(
      "MEALS",
      JSON.stringify([
        meal("m-old", -2),
        meal("m-yesterday", -1),
        meal("m-today", 0),
      ]),
    );
    mockStorageData.set(
      HISTORY_KEY,
      JSON.stringify([
        historyEntry("h-old", { day: day(-2), timestamp: dayNoonIso(-2) }),
        historyEntry("h-bad-day", { day: "", timestamp: dayNoonIso(-2) }),
        historyEntry("h-bad-ts", { day: "", timestamp: "2000-00-00 bad" }),
        historyEntry("h-today", { day: day(0), timestamp: dayNoonIso(0) }),
      ]),
    );

    const preview = previewHistoryCleanup({ cutoffDay: day(-1) });
    expect(preview).toMatchObject({
      mealCount: 2,
      historyCount: 3,
      entryCount: 5,
      failed: 0,
    });
    expect(preview.days).toContain(day(-2));
    expect(preview.days).toContain(day(-1));
    expect(preview.days).not.toContain(day(0));
    expect(preview.days).toContain("2000-00-00");
  });

  it("previews keepToday=false matches and surfaces read failures", () => {
    mockStorageData.set(
      "MEALS",
      JSON.stringify([meal("m-today", 0), meal("m-tomorrow", 1)]),
    );
    mockStorageData.set(
      HISTORY_KEY,
      JSON.stringify([historyEntry("h-today", { day: day(0) })]),
    );

    const included = previewHistoryCleanup({
      cutoffDay: day(0),
      keepToday: false,
    });
    expect(included.mealCount).toBe(1);
    expect(included.historyCount).toBe(1);
    expect(included.days).toEqual([day(0)]);

    mockStorageData.set("MEALS", "{}");
    mockStorageData.set(HISTORY_KEY, "[invalid json");
    const failed = previewHistoryCleanup({ cutoffDay: day(0) });
    expect(failed.failed).toBe(2);
    expect(failed.entryCount).toBe(0);

    mockStorageData.set(HISTORY_KEY, JSON.stringify([]));
    mockFailGetKeys.add("MEALS");
    expect(previewHistoryCleanup({ cutoffDay: day(0) }).failed).toBe(1);
  });

  it("rejects invalid cutoffs and read failures during deletion", () => {
    expect(
      deleteHistorySelection({ cutoffDay: "invalid", now: Date.now() }),
    ).toMatchObject({ failed: 1, errors: ["invalid_cutoff_day"] });
    expect(mockPrepareForDataMutation).toHaveBeenCalledTimes(1);

    mockStorageData.set("MEALS", "{}");
    mockFailGetKeys.add(HISTORY_KEY);
    expect(
      deleteHistorySelection({ cutoffDay: day(0), now: Date.now() }),
    ).toMatchObject({
      failed: 2,
      errors: ["invalid_array_payload", "read FOOD_LOG_HISTORY"],
    });
  });

  it("returns an empty outcome when nothing matches", () => {
    mockStorageData.set("MEALS", JSON.stringify([meal("m-future", 1)]));
    mockStorageData.set(HISTORY_KEY, JSON.stringify([]));
    const outcome = deleteHistorySelection({
      cutoffDay: day(0),
      now: new Date(dayNoonIso(0)).getTime(),
    });
    expect(outcome).toMatchObject({ deleted: 0, skipped: 0, failed: 0 });
    expect(mockWriteVaultBatch).not.toHaveBeenCalled();
    expect(mockWriteHistory).not.toHaveBeenCalled();
  });

  it("stages matches in the vault and deletes meals and history", () => {
    mockStorageData.set(
      "MEALS",
      JSON.stringify([meal("m-old", -2), meal("m-keep", 1)]),
    );
    mockStorageData.set(
      HISTORY_KEY,
      JSON.stringify([
        historyEntry("h-old", { day: day(-2), timestamp: dayNoonIso(-2) }),
        historyEntry("h-keep", { day: day(1), timestamp: dayNoonIso(1) }),
      ]),
    );
    const now = new Date(dayNoonIso(0)).getTime();
    const outcome = deleteHistorySelection({
      cutoffDay: day(-1),
      now,
    });

    expect(outcome).toMatchObject({ deleted: 2, failed: 0 });
    expect(outcome.vault?.status).toBe("written");
    expect(mockWriteVaultBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: "history",
        metadata: expect.objectContaining({
          endDay: day(-1),
          keepToday: true,
          contextTags: ["meals", "foodLogHistory"],
          itemTypes: ["meal", "history"],
        }),
        now,
      }),
    );
    const remainingMeals = JSON.parse(
      mockStorageData.get("MEALS") ?? "[]",
    ) as StoredMeal[];
    expect(remainingMeals.map((entry) => entry.id)).toEqual(["m-keep"]);
    expect(mockWriteHistory).toHaveBeenCalledWith([
      expect.objectContaining({ foodId: "h-keep" }),
    ]);
  });

  it("records a vault failure without deleting either store", () => {
    mockStorageData.set("MEALS", JSON.stringify([meal("m-old", -2)]));
    mockStorageData.set(
      HISTORY_KEY,
      JSON.stringify([historyEntry("h-old", { day: day(-2) })]),
    );
    const failedReport: VaultReport = { status: "failed", error: "vault_full" };
    mockWriteVaultBatch.mockReturnValue({
      report: failedReport,
      outcome: { deleted: 0, skipped: 0, failed: 1, vault: failedReport },
    });

    const outcome = deleteHistorySelection({
      cutoffDay: day(-1),
      now: new Date(dayNoonIso(0)).getTime(),
    });
    expect(outcome).toMatchObject({
      failed: 1,
      errors: ["vault_full"],
      vault: failedReport,
    });
    expect(mockWriteHistory).not.toHaveBeenCalled();
    expect(JSON.parse(mockStorageData.get("MEALS") ?? "[]")).toHaveLength(1);
  });

  it("tags history-only vault batches and honors keepToday=false", () => {
    mockStorageData.set("MEALS", JSON.stringify([]));
    mockStorageData.set(
      HISTORY_KEY,
      JSON.stringify([historyEntry("h-today", { day: day(0) })]),
    );
    const now = new Date(dayNoonIso(0)).getTime();
    const outcome = deleteHistorySelection({
      cutoffDay: day(0),
      keepToday: false,
      now,
    });

    expect(outcome.deleted).toBe(1);
    expect(mockWriteVaultBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: expect.objectContaining({
          keepToday: false,
          contextTags: ["foodLogHistory"],
        }),
      }),
    );
  });

  it("deletes permanently without touching the vault", () => {
    mockStorageData.set(
      "MEALS",
      JSON.stringify([meal("m-old", -2), meal("m-keep", 1)]),
    );
    mockStorageData.set(
      HISTORY_KEY,
      JSON.stringify([
        historyEntry("h-old", { day: day(-2) }),
        historyEntry("h-keep", { day: day(1) }),
      ]),
    );
    const outcome = deleteHistorySelection({
      cutoffDay: day(-1),
      permanent: true,
      now: new Date(dayNoonIso(0)).getTime(),
    });

    expect(outcome).toMatchObject({ deleted: 2, skipped: 0, failed: 0 });
    expect(mockWriteVaultBatch).not.toHaveBeenCalled();
    expect(mockWriteHistory).toHaveBeenCalledWith([
      expect.objectContaining({ foodId: "h-keep" }),
    ]);
  });

  it("reports meal and history write failures during deletion", () => {
    mockStorageData.set("MEALS", JSON.stringify([meal("m-old", -2)]));
    mockStorageData.set(
      HISTORY_KEY,
      JSON.stringify([historyEntry("h-old", { day: day(-2) })]),
    );
    mockFailSetKeys.add("MEALS");
    mockWriteHistory.mockImplementationOnce(() => {
      throw new Error("history write failed");
    });
    const outcome = deleteHistorySelection({
      cutoffDay: day(-1),
      permanent: true,
      now: new Date(dayNoonIso(0)).getTime(),
    });
    expect(outcome).toMatchObject({
      deleted: 0,
      failed: 2,
      errors: ["write MEALS", "history write failed"],
    });

    mockFailSetKeys.clear();
    mockWriteHistory.mockImplementationOnce(() => {
      throw new Error("history write failed");
    });
    const partial = deleteHistorySelection({
      cutoffDay: day(-1),
      permanent: true,
      now: new Date(dayNoonIso(0)).getTime(),
    });
    expect(partial).toMatchObject({
      deleted: 1,
      failed: 1,
      errors: ["history write failed"],
    });
  });

  it("skips writes for empty meals or history selections", () => {
    mockStorageData.set("MEALS", JSON.stringify([]));
    mockStorageData.set(
      HISTORY_KEY,
      JSON.stringify([historyEntry("h-old", { day: day(-2) })]),
    );
    const historyOnly = deleteHistorySelection({
      cutoffDay: day(-1),
      permanent: true,
      now: new Date(dayNoonIso(0)).getTime(),
    });
    expect(historyOnly.deleted).toBe(1);
    expect(mockWriteHistory).toHaveBeenCalled();

    jest.clearAllMocks();
    mockStorageData.set("MEALS", JSON.stringify([meal("m-old", -2)]));
    mockStorageData.set(HISTORY_KEY, JSON.stringify([]));
    const mealOnly = deleteHistorySelection({
      cutoffDay: day(-1),
      permanent: true,
      now: new Date(dayNoonIso(0)).getTime(),
    });
    expect(mealOnly.deleted).toBe(1);
    expect(mockWriteHistory).not.toHaveBeenCalled();
  });
});
