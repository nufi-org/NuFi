import type { VaultReport } from "../types";
import { deleteFoodLogSelection, previewFoodLogCleanup } from "./foodLogCleanup";

const mockStorageData = new Map<string, string>();
const mockFailGetKeys = new Set<string>();
const mockFailSetKeys = new Set<string>();
const mockPrepare = jest.fn();
const mockWriteVaultBatch = jest.fn();
const mockCapVaultPayload = jest.fn();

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
  },
}));

jest.mock("../raceGuard", () => ({
  prepareForDataMutation: () => mockPrepare(),
}));

jest.mock("../vault", () => ({
  capVaultPayload: (...args: unknown[]) => mockCapVaultPayload(...args),
  writeVaultBatch: (...args: unknown[]) => mockWriteVaultBatch(...args),
}));

const meal = (id: string, dayKey: string) =>
  ({
    id,
    consumedAt: `${dayKey}T12:00:00.000Z`,
    day: dayKey,
  }) as never;

const written: VaultReport = {
  status: "written",
  batchId: "batch-1",
  writtenEntries: 1,
  skippedEntries: 0,
};

describe("foodLogCleanup", () => {
  beforeEach(() => {
    mockStorageData.clear();
    mockFailGetKeys.clear();
    mockFailSetKeys.clear();
    jest.clearAllMocks();
    mockCapVaultPayload.mockImplementation((payload: { meals?: unknown[] }) => ({
      payload,
      skipped: 0,
    }));
    mockWriteVaultBatch.mockReturnValue({ report: written });
  });

  it("previews selections and days", () => {
    expect(previewFoodLogCleanup({ mode: "day", day: "bad" })).toEqual({
      entryCount: 0,
      mealCount: 0,
      dayCount: 0,
      days: [],
      failed: 1,
    });

    mockStorageData.set(
      "MEALS",
      JSON.stringify([
        meal("m1", "2026-03-02"),
        meal("m2", "2026-03-01"),
        meal("m3", "2026-03-01"),
        meal("m4", "2026-03-05"),
      ]),
    );
    expect(previewFoodLogCleanup({ mode: "all" })).toEqual({
      entryCount: 4,
      mealCount: 4,
      dayCount: 3,
      days: ["2026-03-01", "2026-03-02", "2026-03-05"],
      failed: 0,
    });
    expect(
      previewFoodLogCleanup({
        mode: "range",
        startDay: "2026-03-04",
        endDay: "2026-03-01",
      }),
    ).toEqual({
      entryCount: 3,
      mealCount: 3,
      dayCount: 2,
      days: ["2026-03-01", "2026-03-02"],
      failed: 0,
    });

    mockFailGetKeys.add("MEALS");
    expect(previewFoodLogCleanup({ mode: "all" })).toEqual({
      entryCount: 0,
      mealCount: 0,
      dayCount: 0,
      days: [],
      failed: 1,
    });
  });

  it("rejects invalid selections and read failures", () => {
    expect(deleteFoodLogSelection({ mode: "range", startDay: "x", endDay: "y" })).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      errors: ["invalid_range"],
    });
    expect(mockPrepare).toHaveBeenCalledTimes(1);

    mockFailGetKeys.add("MEALS");
    expect(deleteFoodLogSelection({ mode: "all" })).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      errors: ["read MEALS"],
    });
  });

  it("returns empty outcomes when nothing matches", () => {
    mockStorageData.set("MEALS", JSON.stringify([meal("m1", "2026-03-10")]));
    expect(
      deleteFoodLogSelection({ mode: "day", day: "2026-03-01" }),
    ).toEqual({ deleted: 0, skipped: 0, failed: 0 });
    expect(mockWriteVaultBatch).not.toHaveBeenCalled();
  });

  it("blocks deletion when the vault write fails", () => {
    mockStorageData.set(
      "MEALS",
      JSON.stringify([meal("m1", "2026-03-01"), meal("m2", "2026-03-02")]),
    );
    const failed: VaultReport = { status: "failed", error: "vault_full" };
    mockWriteVaultBatch.mockReturnValueOnce({ report: failed });

    expect(
      deleteFoodLogSelection(
        { mode: "day", day: "2026-03-01" },
        { now: 123 },
      ),
    ).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      vault: failed,
      errors: ["vault_full"],
    });
    expect(JSON.parse(mockStorageData.get("MEALS") ?? "[]")).toHaveLength(2);
  });

  it("deletes permanently without staging in the vault", () => {
    mockStorageData.set(
      "MEALS",
      JSON.stringify([meal("m1", "2026-03-01"), meal("m2", "2026-03-02")]),
    );
    expect(
      deleteFoodLogSelection(
        { mode: "day", day: "2026-03-01" },
        { permanent: true },
      ),
    ).toEqual({ deleted: 1, skipped: 0, failed: 0 });
    expect(mockWriteVaultBatch).not.toHaveBeenCalled();
    const remaining = JSON.parse(mockStorageData.get("MEALS") ?? "[]") as {
      id: string;
    }[];
    expect(remaining.map((entry) => entry.id)).toEqual(["m2"]);
  });

  it("stages in the vault and deletes staged entries", () => {
    mockStorageData.set(
      "MEALS",
      JSON.stringify([meal("m1", "2026-03-01"), meal("m2", "2026-03-02")]),
    );
    mockCapVaultPayload.mockReturnValueOnce({
      payload: { meals: [meal("m1", "2026-03-01")] },
      skipped: 1,
    });

    expect(
      deleteFoodLogSelection(
        { mode: "day", day: "2026-03-01" },
        { now: 456 },
      ),
    ).toEqual({
      deleted: 1,
      skipped: 1,
      failed: 0,
      vault: written,
    });
    expect(mockWriteVaultBatch).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: "foodLog",
        metadata: expect.objectContaining({
          startDay: "2026-03-01",
          endDay: "2026-03-01",
          contextTags: ["meals"],
          itemTypes: ["meal"],
        }),
        now: 456,
      }),
    );
  });

  it("reports write failures after staging while preserving the vault report", () => {
    mockStorageData.set("MEALS", JSON.stringify([meal("m1", "2026-03-01")]));
    mockFailSetKeys.add("MEALS");
    expect(deleteFoodLogSelection({ mode: "all" })).toEqual({
      deleted: 0,
      skipped: 0,
      failed: 1,
      vault: written,
      errors: ["write MEALS"],
    });
  });
});
