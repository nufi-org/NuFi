import {
  resolveDataLayoutBadge,
  resolveFavoritesBadge,
} from "./profileItemBadges";

const mockReadFavorites = jest.fn();
const mockGetDataLayoutStatus = jest.fn();
const mockT = jest.fn(
  (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
);

jest.mock("@/src/utils/favorites", () => ({
  readFavorites: () => mockReadFavorites(),
}));

jest.mock("@/src/screens/dataManagement/status", () => ({
  getDataLayoutStatus: () => mockGetDataLayoutStatus(),
}));

const status = (overrides: Record<string, unknown> = {}) => ({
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
  ...overrides,
});

describe("profileItemBadges", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("resolves favorites badges only for the favorites component", () => {
    const t = mockT as unknown as Parameters<typeof resolveFavoritesBadge>[1];
    expect(resolveFavoritesBadge(undefined, t)).toBeUndefined();
    expect(resolveFavoritesBadge("profile.other", t)).toBeUndefined();
    expect(mockReadFavorites).not.toHaveBeenCalled();

    mockReadFavorites.mockReturnValue({ items: [] });
    expect(resolveFavoritesBadge("profile.favorites", t)).toBeUndefined();

    mockReadFavorites.mockReturnValue({ items: [{ id: "a" }, { id: "b" }] });
    expect(resolveFavoritesBadge("profile.favorites", t)).toContain(
      "favorites.profile.badge",
    );
    expect(mockT).toHaveBeenCalledWith("favorites.profile.badge", {
      count: 2,
    });

    mockReadFavorites.mockImplementation(() => {
      throw new Error("read failed");
    });
    expect(resolveFavoritesBadge("profile.favorites", t)).toBeUndefined();
  });

  it("resolves data layout badges combining layout and cache parts", () => {
    const t = mockT as unknown as Parameters<typeof resolveDataLayoutBadge>[1];
    expect(resolveDataLayoutBadge("profile.other", t)).toBeUndefined();
    expect(mockGetDataLayoutStatus).not.toHaveBeenCalled();

    mockGetDataLayoutStatus.mockReturnValue(status());
    expect(resolveDataLayoutBadge("profile.dataLayout", t)).toBeUndefined();

    mockGetDataLayoutStatus.mockReturnValue(
      status({
        customLayoutScreens: 2,
        vaultEntries: 5,
        hasLocalCache: true,
        hasAnyRecoverableOrCustom: true,
      }),
    );
    const both = resolveDataLayoutBadge("profile.dataLayout", t);
    expect(both).toContain("dataLayout.profile.badge");
    expect(both).toContain("dataLayout.profile.badgeLocalCache");
    expect(both).toContain(" · ");
    expect(mockT).toHaveBeenCalledWith("dataLayout.profile.badge", {
      layouts: 2,
      vault: 5,
    });

    mockGetDataLayoutStatus.mockReturnValue(
      status({
        customLayoutScreens: 0,
        vaultEntries: 3,
        hasLocalCache: false,
        hasAnyRecoverableOrCustom: true,
      }),
    );
    expect(resolveDataLayoutBadge("profile.dataLayout", t)).toContain(
      "dataLayout.profile.badge",
    );
    expect(mockT).toHaveBeenCalledWith("dataLayout.profile.badge", {
      layouts: 0,
      vault: 3,
    });

    mockGetDataLayoutStatus.mockReturnValue(
      status({ hasAnyRecoverableOrCustom: true }),
    );
    expect(resolveDataLayoutBadge("profile.dataLayout", t)).toBeUndefined();

    mockGetDataLayoutStatus.mockImplementation(() => {
      throw new Error("status failed");
    });
    expect(resolveDataLayoutBadge("profile.dataLayout", t)).toBeUndefined();
  });
});
