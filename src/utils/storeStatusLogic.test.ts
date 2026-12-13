import {
  addOfflineRequest,
  classifySignalQuality,
  countActiveDownloads,
  countPendingRequests,
  parseOfflineRequests,
  removeOfflineRequest,
  resolveStoreConnectionStatus,
} from "./storeStatusLogic";

describe("storeStatusLogic", () => {
  it("classifies weak, good, optimal, and offline Wi-Fi signal states", () => {
    expect(classifySignalQuality({ isOnline: false })).toEqual({
      quality: "offline",
      bars: 0,
      color: "#EF4444",
    });
    expect(classifySignalQuality({ isOnline: true, latencyMs: 1500 })).toEqual({
      quality: "weak",
      bars: 1,
      color: "#EF4444",
    });
    expect(classifySignalQuality({ isOnline: true, latencyMs: 500 })).toEqual({
      quality: "good",
      bars: 2,
      color: "#22C55E",
    });
    expect(
      classifySignalQuality({
        isOnline: true,
        latencyMs: 110,
        effectiveType: "4g",
        downlinkMbps: 10,
      }),
    ).toEqual({
      quality: "optimal",
      bars: 3,
      color: "#3B82F6",
    });
  });

  it("resolves connected, disconnected, error, and checking store states", () => {
    expect(
      resolveStoreConnectionStatus({
        isChecking: true,
        isOnline: true,
        catalogNetworkOk: false,
        hasHttpOrServerError: false,
      }),
    ).toBe("checking");
    expect(
      resolveStoreConnectionStatus({
        isChecking: false,
        isOnline: true,
        catalogNetworkOk: true,
        hasHttpOrServerError: false,
      }),
    ).toBe("connected");
    expect(
      resolveStoreConnectionStatus({
        isChecking: false,
        isOnline: false,
        catalogNetworkOk: false,
        hasHttpOrServerError: false,
      }),
    ).toBe("disconnected");
    expect(
      resolveStoreConnectionStatus({
        isChecking: false,
        isOnline: true,
        catalogNetworkOk: false,
        hasHttpOrServerError: true,
      }),
    ).toBe("error");
  });

  it("manages offline queue entries and active download counts", () => {
    const parsed = parseOfflineRequests(
      JSON.stringify([
        {
          id: "meal:1",
          type: "meal_lookup",
          createdAt: 100,
          payload: { query: "apple" },
        },
        { id: "bad", type: "invalid", createdAt: 100, payload: {} },
      ]),
    );
    expect(parsed).toHaveLength(1);

    const added = addOfflineRequest(parsed, {
      id: "addon:hydration",
      type: "addon_download",
      createdAt: 200,
      payload: { addonId: "hydration" },
    });
    expect(countPendingRequests(added)).toBe(2);
    expect(
      countPendingRequests(removeOfflineRequest(added, "addon:hydration")),
    ).toBe(1);
    expect(countActiveDownloads({ x: 40, y: 75 })).toBe(2);
  });
});
