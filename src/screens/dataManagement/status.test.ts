import { getDataLayoutStatus } from "./status";

const mockGetItem = jest.fn();
const mockGetLayoutScreenOptions = jest.fn();
const mockGetPersonalLayoutSnapshotInfo = jest.fn();
const mockGetPreferenceOverrideSummary = jest.fn();
const mockGetLocalLogCounts = jest.fn();
const mockReadFavorites = jest.fn();
const mockReadCustomRecipes = jest.fn();
const mockGetVaultSummary = jest.fn();

jest.mock("@/src/screens/customization/builtInRegistry", () => ({
  CUSTOMIZATION_SCREENS: [{ id: "home" }, { id: "foods" }, { id: "profile" }],
}));

jest.mock("@/src/storage", () => ({
  __esModule: true,
  default: {
    getItem: (key: string) => mockGetItem(key),
  },
}));

jest.mock("./layoutManager", () => ({
  getLayoutScreenOptions: () => mockGetLayoutScreenOptions(),
  getPersonalLayoutSnapshotInfo: (id: string) =>
    mockGetPersonalLayoutSnapshotInfo(id),
}));

jest.mock("./preferencesManager", () => ({
  getPreferenceOverrideSummary: () => mockGetPreferenceOverrideSummary(),
}));

jest.mock("./logsManager", () => ({
  getLocalLogCounts: () => mockGetLocalLogCounts(),
}));

jest.mock("@/src/utils/favorites", () => ({
  readFavorites: () => mockReadFavorites(),
}));

jest.mock("@/src/utils/customRecipes", () => ({
  readCustomRecipes: () => mockReadCustomRecipes(),
}));

jest.mock("./vault", () => ({
  getVaultSummary: (...args: unknown[]) => mockGetVaultSummary(...args),
}));

describe("dataLayout status", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetItem.mockReturnValue(undefined);
    mockGetLayoutScreenOptions.mockReturnValue([
      { overridden: true },
      { overridden: false },
      { overridden: true },
    ]);
    mockGetPersonalLayoutSnapshotInfo.mockImplementation(
      (id: string) => (id === "home" ? { id } : null),
    );
    mockGetPreferenceOverrideSummary.mockReturnValue({
      overridden: 2,
      total: 4,
    });
    mockGetVaultSummary.mockReturnValue({
      batchCount: 3,
      entryCount: 7,
      nextExpiryAt: 999,
    });
    mockGetLocalLogCounts.mockReturnValue({
      meals: 4,
      history: 5,
      weights: 6,
    });
    mockReadFavorites.mockReturnValue({ items: [{ id: "f1" }] });
    mockReadCustomRecipes.mockReturnValue({ recipes: [{ id: "r1" }] });
  });

  it("aggregates layout, preference, vault, log, and content counts", () => {
    mockGetItem.mockReturnValue("calibration");

    const status = getDataLayoutStatus(500);
    expect(mockGetVaultSummary).toHaveBeenCalledWith(500);
    expect(mockGetLayoutScreenOptions).toHaveBeenCalledTimes(1);
    expect(mockGetPersonalLayoutSnapshotInfo).toHaveBeenCalledTimes(3);
    expect(status).toEqual({
      customLayoutScreens: 2,
      personalSnapshots: 1,
      preferenceOverrides: 2,
      vaultBatches: 3,
      vaultEntries: 7,
      nextVaultExpiryAt: 999,
      hasLocalCache: true,
      logCounts: { meals: 4, history: 5, weights: 6 },
      favoriteCount: 1,
      customRecipeCount: 1,
      hasAnyRecoverableOrCustom: true,
    });
  });

  it("reports empty status when no recoverable signals exist", () => {
    mockGetLayoutScreenOptions.mockReturnValue([{ overridden: false }]);
    mockGetPersonalLayoutSnapshotInfo.mockReturnValue(null);
    mockGetPreferenceOverrideSummary.mockReturnValue({
      overridden: 0,
      total: 4,
    });
    mockGetVaultSummary.mockReturnValue({
      batchCount: 0,
      entryCount: 0,
      nextExpiryAt: null,
    });
    mockGetLocalLogCounts.mockReturnValue({
      meals: 0,
      history: 0,
      weights: 0,
    });
    mockReadFavorites.mockReturnValue({ items: [] });
    mockReadCustomRecipes.mockReturnValue({ recipes: [] });

    expect(getDataLayoutStatus()).toEqual({
      customLayoutScreens: 0,
      personalSnapshots: 0,
      preferenceOverrides: 0,
      vaultBatches: 0,
      vaultEntries: 0,
      nextVaultExpiryAt: null,
      hasLocalCache: false,
      logCounts: { meals: 0, history: 0, weights: 0 },
      favoriteCount: 0,
      customRecipeCount: 0,
      hasAnyRecoverableOrCustom: false,
    });
  });

  it("treats failing calibration and content reads as empty", () => {
    mockGetItem.mockImplementation(() => {
      throw new Error("storage failed");
    });
    mockGetLayoutScreenOptions.mockReturnValue([{ overridden: false }]);
    mockGetPersonalLayoutSnapshotInfo.mockReturnValue(null);
    mockGetPreferenceOverrideSummary.mockReturnValue({
      overridden: 0,
      total: 4,
    });
    mockGetVaultSummary.mockReturnValue({
      batchCount: 0,
      entryCount: 0,
      nextExpiryAt: null,
    });
    mockGetLocalLogCounts.mockReturnValue({
      meals: 0,
      history: 0,
      weights: 0,
    });
    mockReadFavorites.mockImplementation(() => {
      throw new Error("favorites failed");
    });
    mockReadCustomRecipes.mockImplementation(() => {
      throw new Error("recipes failed");
    });

    expect(getDataLayoutStatus()).toMatchObject({
      hasLocalCache: false,
      favoriteCount: 0,
      customRecipeCount: 0,
      hasAnyRecoverableOrCustom: false,
    });
  });
});
