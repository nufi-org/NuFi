import { deleteAllEntriesKeepAccount, finalizeDataMutation } from "./accountActions";

const mockPrepare = jest.fn();
const mockInvalidate = jest.fn();
const mockDeleteAll = jest.fn();
const mockResetLayouts = jest.fn();
const mockResetPreferences = jest.fn();
const mockClearLiveCache = jest.fn();
const mockSyncSignals = jest.fn();

jest.mock("./raceGuard", () => ({
  prepareForDataMutation: () => mockPrepare(),
  invalidateQueriesAfterMutation: () => mockInvalidate(),
}));

jest.mock("./logsManager", () => ({
  deleteAllEntriesToVault: (...args: unknown[]) => mockDeleteAll(...args),
}));

jest.mock("./layoutManager", () => ({
  resetAllLayoutsWithUndo: () => mockResetLayouts(),
}));

jest.mock("./preferencesManager", () => ({
  resetPreferencesToDefault: () => mockResetPreferences(),
}));

jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: {
    getState: () => ({ syncUsageSignals: () => mockSyncSignals() }),
  },
}));

jest.mock("@/src/utils/nutritionSystem/liveMealSnapshot", () => ({
  clearLiveMealSnapshotCache: () => mockClearLiveCache(),
}));

describe("accountActions", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDeleteAll.mockReturnValue({
      deleted: 2,
      skipped: 0,
      failed: 0,
      errors: ["delete warning"],
    });
  });

  it("deletes entries while keeping the account without optional resets", () => {
    const outcome = deleteAllEntriesKeepAccount({ now: 123 });
    expect(mockPrepare).toHaveBeenCalledTimes(1);
    expect(mockDeleteAll).toHaveBeenCalledWith({
      permanent: false,
      now: 123,
    });
    expect(mockResetLayouts).not.toHaveBeenCalled();
    expect(mockResetPreferences).not.toHaveBeenCalled();
    expect(mockInvalidate).toHaveBeenCalledTimes(1);
    expect(mockClearLiveCache).toHaveBeenCalledTimes(1);
    expect(mockSyncSignals).toHaveBeenCalledTimes(1);
    expect(outcome).toMatchObject({
      deleted: 2,
      skipped: 0,
      failed: 0,
      errors: ["delete warning"],
    });
  });

  it("combines layout and preference resets with the deletion outcome", () => {
    mockResetLayouts.mockReturnValue({
      deleted: 3,
      skipped: 0,
      failed: 1,
      errors: ["layout_error"],
    });
    mockResetPreferences.mockReturnValue({
      deleted: 1,
      skipped: 2,
      failed: 0,
      restored: 0,
    });

    const outcome = deleteAllEntriesKeepAccount({
      resetLayouts: true,
      resetPreferences: true,
    });
    expect(mockDeleteAll).toHaveBeenCalledWith({
      permanent: false,
      now: undefined,
    });
    expect(mockResetLayouts).toHaveBeenCalledTimes(1);
    expect(mockResetPreferences).toHaveBeenCalledTimes(1);
    expect(outcome).toMatchObject({
      deleted: 6,
      skipped: 2,
      failed: 1,
      errors: ["delete warning", "layout_error"],
    });
  });

  it("swallows failures from in-memory state synchronization", () => {
    mockClearLiveCache.mockImplementationOnce(() => {
      throw new Error("cache failed");
    });
    const first = deleteAllEntriesKeepAccount();
    expect(first.deleted).toBe(2);

    mockSyncSignals.mockImplementationOnce(() => {
      throw new Error("sync failed");
    });
    const second = deleteAllEntriesKeepAccount();
    expect(second.deleted).toBe(2);
  });

  it("finalizes mutations and swallows sync failures", () => {
    finalizeDataMutation();
    expect(mockInvalidate).toHaveBeenCalledTimes(1);
    expect(mockClearLiveCache).toHaveBeenCalledTimes(1);
    expect(mockSyncSignals).toHaveBeenCalledTimes(1);

    mockSyncSignals.mockImplementationOnce(() => {
      throw new Error("sync failed");
    });
    expect(() => finalizeDataMutation()).not.toThrow();
  });
});
