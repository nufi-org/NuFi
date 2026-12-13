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

describe("classifySignalQuality", () => {
  it("returns red and 1 bar for weak connections", () => {
    assert.deepEqual(
      classifySignalQuality({ isOnline: true, latencyMs: 1450 }),
      { quality: "weak", bars: 1, color: "#EF4444" },
    );
    assert.deepEqual(
      classifySignalQuality({ isOnline: true, effectiveType: "2g" }),
      { quality: "weak", bars: 1, color: "#EF4444" },
    );
    assert.deepEqual(
      classifySignalQuality({ isOnline: true, downlinkMbps: 0.4 }),
      { quality: "weak", bars: 1, color: "#EF4444" },
    );
  });

  it("returns green and 2 bars for good connections", () => {
    assert.deepEqual(
      classifySignalQuality({ isOnline: true, latencyMs: 600 }),
      { quality: "good", bars: 2, color: "#22C55E" },
    );
    assert.deepEqual(
      classifySignalQuality({ isOnline: true, effectiveType: "3g" }),
      { quality: "good", bars: 2, color: "#22C55E" },
    );
    assert.deepEqual(
      classifySignalQuality({ isOnline: true, downlinkMbps: 2.5 }),
      { quality: "good", bars: 2, color: "#22C55E" },
    );
  });

  it("returns blue and full 3 bars for optimal connections", () => {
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

  it("returns offline state with 0 bars when disconnected", () => {
    assert.deepEqual(
      classifySignalQuality({ isOnline: false, latencyMs: 100 }),
      { quality: "offline", bars: 0, color: "#EF4444" },
    );
  });
});

describe("resolveStoreConnectionStatus", () => {
  it("resolves checking, connected, disconnected, and error states", () => {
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

describe("offline request queue & active downloads", () => {
  it("parses valid requests and ignores invalid entries", () => {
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

  it("deduplicates and removes offline requests and counts active downloads", () => {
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
