import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addOfflineRequest,
  classifySignalQuality,
  countActiveDownloads,
  countPendingRequests,
  parseOfflineRequests,
  removeOfflineRequest,
  resolveStoreConnectionStatus,
} from "../src/utils/storeStatusLogic.ts";

const WEAK_SIGNAL = { quality: "weak", bars: 1, color: "#EF4444" };
const GOOD_SIGNAL = { quality: "good", bars: 2, color: "#22C55E" };

function assertSignalCases(cases, expected) {
  for (const input of cases) {
    assert.deepEqual(classifySignalQuality(input), expected);
  }
}

const signalQualityCases = [
  {
    title: "returns red and 1 bar for weak connections",
    cases: [
      { isOnline: true, latencyMs: 1450 },
      { isOnline: true, effectiveType: "2g" },
      { isOnline: true, downlinkMbps: 0.4 },
    ],
    expected: WEAK_SIGNAL,
  },
  {
    title: "returns green and 2 bars for good connections",
    cases: [
      { isOnline: true, latencyMs: 600 },
      { isOnline: true, effectiveType: "3g" },
      { isOnline: true, downlinkMbps: 2.5 },
    ],
    expected: GOOD_SIGNAL,
  },
];

void describe("classifySignalQuality", () => {
  for (const { title, cases, expected } of signalQualityCases) {
    void it(title, () => {
      assertSignalCases(cases, expected);
    });
  }

  void it("returns blue and full 3 bars for optimal connections", () => {
    assert.deepEqual(
      classifySignalQuality({
        isOnline: true,
        latencyMs: 120,
        effectiveType: "4g",
        downlinkMbps: 12,
      }),
      { quality: "optimal", bars: 3, color: "#3B82F6" },
    );
  });

  void it("returns offline state with 0 bars when disconnected", () => {
    assert.deepEqual(
      classifySignalQuality({ isOnline: false, latencyMs: 100 }),
      { quality: "offline", bars: 0, color: "#EF4444" },
    );
  });
});

void describe("resolveStoreConnectionStatus", () => {
  void it("resolves checking, connected, disconnected, and error states", () => {
    assert.equal(
      resolveStoreConnectionStatus({
        isChecking: true,
        isOnline: true,
        catalogNetworkOk: false,
        hasHttpOrServerError: false,
      }),
      "checking",
    );
    assert.equal(
      resolveStoreConnectionStatus({
        isChecking: false,
        isOnline: true,
        catalogNetworkOk: true,
        hasHttpOrServerError: false,
      }),
      "connected",
    );
    assert.equal(
      resolveStoreConnectionStatus({
        isChecking: false,
        isOnline: false,
        catalogNetworkOk: false,
        hasHttpOrServerError: false,
      }),
      "disconnected",
    );
    assert.equal(
      resolveStoreConnectionStatus({
        isChecking: false,
        isOnline: true,
        catalogNetworkOk: false,
        hasHttpOrServerError: true,
      }),
      "error",
    );
  });
});

void describe("offline request queue & active downloads", () => {
  void it("parses valid requests and ignores invalid entries", () => {
    const raw = JSON.stringify([
      {
        id: "meal:1",
        type: "meal_lookup",
        createdAt: 1000,
        payload: { query: "chicken rice" },
      },
      { id: "", type: "meal_lookup", createdAt: 1000, payload: {} },
      { id: "bad", type: "unknown", createdAt: 1000, payload: {} },
    ]);
    const parsed = parseOfflineRequests(raw);
    assert.equal(parsed.length, 1);
    assert.equal(parsed[0].id, "meal:1");
  });

  void it("deduplicates and removes offline requests and counts active downloads", () => {
    let queue = addOfflineRequest([], {
      id: "addon:hydration",
      type: "addon_download",
      createdAt: 10,
      payload: { addonId: "hydration" },
    });
    queue = addOfflineRequest(queue, {
      id: "addon:hydration",
      type: "addon_download",
      createdAt: 20,
      payload: { addonId: "hydration" },
    });
    queue = addOfflineRequest(queue, {
      id: "meal:1",
      type: "meal_lookup",
      createdAt: 30,
      payload: { query: "oatmeal" },
    });
    assert.equal(countPendingRequests(queue), 2);
    queue = removeOfflineRequest(queue, "addon:hydration");
    assert.equal(countPendingRequests(queue), 1);

    assert.equal(countActiveDownloads({ a: 25, b: 80 }), 2);
    assert.equal(countActiveDownloads({}), 0);
  });
});
