import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import Storage from "@/src/storage";
import {
  absorbDeltaFromSlot,
  clearDismissedNoticesForSession,
  clearSlotTargetOverride,
  dismissNoticeForSession,
  getPostSaveMovesCount,
  incrementPostSaveMovesCount,
  loadAddMealRoutingPreferences,
  markNudgeEmitted,
  recordCommittedMealRouting,
  reloadAddMealRoutingPreferencesFromStorage,
  resetAddMealRoutingStoreForTests,
  resetAllLearnedPreferences,
  resetCalorieDistribution,
  resetItemLearnedPreference,
  sanitizeAddMealRoutingPreferences,
  saveHistoricalTargetSnapshot,
  setFlexibilityMarginKcal,
  setSlotTargetOverride,
  setStrictNoOverflow,
  setWeeklySmoothingEnabled,
  toggleLockSlot,
  toggleOffDayMode,
  useAddMealRoutingStore,
} from "../mealRoutingStore";
import { MAX_FLEXIBILITY_MARGIN_KCAL } from "@/src/utils/nutritionSystem/liveMealSnapshot";

const nestedPersistedPreferences = {
  schemaVersion: 1,
  strictNoOverflow: true,
  flexibilityMarginKcal: 9999,
  weeklySmoothingEnabled: "no",
  slotTargetOverrides: { breakfast: 500.6, bad: -5, " ": 10 },
  lockedSlots: ["lunch", "lunch", "", 42],
  offDayDates: ["2026-01-02", "bad-date", "2026-01-02", 12],
  lastNudgeSnapshotBySurface: { home: "v1", empty: "  ", bad: 5 },
  learnedPreferences: {
    "": { slotId: "breakfast" },
    bad: "nope",
    "id:oats": {
      slotId: "breakfast",
      itemKey: "id:oats",
      slotLabelSnapshot: "Breakfast",
      totalCount: 3.9,
      weekdayCount: -2,
      weekendCount: 1,
      lastTimestampMs: 100,
      typicalHour: 8,
      typicalWeekendHour: "bad",
      servingBucketCounts: {
        light: { "id:oats": 2, bad: -1 },
        large: {},
      },
      slotCounts: { breakfast: 3 },
      pendingSwitch: {
        candidateSlotId: "lunch",
        consecutiveCount: 0,
        lastAtMs: -10,
      },
      recentEvents: [
        null,
        { slotId: "", tsMs: 1 },
        { slotId: "breakfast", tsMs: 0 },
        {
          slotId: "breakfast",
          tsMs: 100,
          servingBucket: "large",
          hour: 90,
          isWeekend: true,
        },
      ],
      pinned: true,
    },
  },
  targetSnapshotsByDate: {
    "bad-key": { dailyGoalKcal: 2000, slotTargets: { breakfast: 100 } },
    "2026-01-01": { dailyGoalKcal: -1, slotTargets: { breakfast: 100 } },
    "2026-01-02": { dailyGoalKcal: 2000, slotTargets: {} },
    "2026-01-03": {
      dailyGoalKcal: 2100.4,
      slotTargets: { breakfast: 600 },
      snapshotVersion: "v2",
      capturedAt: "2026-01-03T00:00:00.000Z",
      isLocked: true,
    },
  },
} as const;

describe("mealRoutingStore", () => {
  beforeEach(() => {
    resetAddMealRoutingStoreForTests();
  });

  it("sanitizes corrupt and mismatched persisted preference payloads", () => {
    expect(sanitizeAddMealRoutingPreferences(undefined).recoveredFromCorrupt).toBe(false);
    expect(sanitizeAddMealRoutingPreferences(null).recoveredFromCorrupt).toBe(false);
    expect(sanitizeAddMealRoutingPreferences(42).recoveredFromCorrupt).toBe(true);
    const wrongVersion = sanitizeAddMealRoutingPreferences({ schemaVersion: 99 });
    expect(wrongVersion.recoveredFromCorrupt).toBe(true);
    expect(wrongVersion.prefs.learnedPreferences).toEqual({});
  });

  it("sanitizes partial nested persisted preferences", () => {
    const sanitized = sanitizeAddMealRoutingPreferences(
      nestedPersistedPreferences,
    );
    expect(sanitized.recoveredFromCorrupt).toBe(false);
    expect(sanitized.prefs.strictNoOverflow).toBe(true);
    expect(sanitized.prefs.flexibilityMarginKcal).toBe(
      MAX_FLEXIBILITY_MARGIN_KCAL,
    );
    expect(sanitized.prefs.weeklySmoothingEnabled).toBe(true);
    expect(sanitized.prefs.slotTargetOverrides).toEqual({ breakfast: 501 });
    expect(sanitized.prefs.lockedSlots).toEqual(["lunch"]);
    expect(sanitized.prefs.offDayDates).toEqual(["2026-01-02"]);
    expect(sanitized.prefs.lastNudgeSnapshotBySurface).toEqual({ home: "v1" });
    const learned = sanitized.prefs.learnedPreferences["id:oats"];
    expect(learned).toMatchObject({
      itemKey: "id:oats",
      slotId: "breakfast",
      totalCount: 3,
      weekdayCount: 0,
      weekendCount: 1,
      typicalHour: 8,
      typicalWeekendHour: null,
      pinned: true,
    });
    expect(learned.pendingSwitch).toMatchObject({
      candidateSlotId: "lunch",
      consecutiveCount: 1,
    });
    expect(learned.recentEvents).toEqual([
      {
        slotId: "breakfast",
        tsMs: 100,
        isWeekend: true,
        servingBucket: "large",
        hour: 24,
      },
    ]);
    expect(learned.servingBucketCounts).toEqual({ light: { "id:oats": 2 } });
    expect(Object.keys(sanitized.prefs.targetSnapshotsByDate)).toEqual([
      "2026-01-03",
    ]);
    expect(sanitized.prefs.targetSnapshotsByDate["2026-01-03"]).toMatchObject({
      dailyGoalKcal: 2100,
      isLocked: true,
      snapshotVersion: "v2",
    });
  });

  it("recovers corrupt stored JSON and keeps valid persisted updates", () => {
    Storage.setItem("ADD_MEAL_ROUTING_PREFS", "{not-json");
    const recovered = reloadAddMealRoutingPreferencesFromStorage();
    expect(recovered).toEqual(loadAddMealRoutingPreferences());
    expect(recovered.schemaVersion).toBe(1);

    setStrictNoOverflow(true);
    Storage.setItem("ADD_MEAL_ROUTING_PREFS", JSON.stringify({ schemaVersion: 9 }));
    const reset = reloadAddMealRoutingPreferencesFromStorage();
    expect(reset.strictNoOverflow).toBe(false);
  });

  it("updates global routing toggles with safe bounds", () => {
    expect(setStrictNoOverflow(true)).toBeUndefined();
    expect(loadAddMealRoutingPreferences().strictNoOverflow).toBe(true);

    setFlexibilityMarginKcal(250.4);
    expect(loadAddMealRoutingPreferences().flexibilityMarginKcal).toBe(250);
    setFlexibilityMarginKcal(-10);
    expect(loadAddMealRoutingPreferences().flexibilityMarginKcal).toBe(0);
    setFlexibilityMarginKcal(Number.NaN);
    expect(loadAddMealRoutingPreferences().flexibilityMarginKcal).toBe(0);

    setWeeklySmoothingEnabled(false);
    expect(loadAddMealRoutingPreferences().weeklySmoothingEnabled).toBe(false);
  });

  it("toggles off-day dates and rejects malformed dates", () => {
    expect(toggleOffDayMode("invalid")).toBe(false);
    expect(toggleOffDayMode("2026-03-10T12:00:00Z")).toBe(true);
    expect(loadAddMealRoutingPreferences().offDayDates).toEqual(["2026-03-10"]);
    expect(toggleOffDayMode("2026-03-10")).toBe(false);
    expect(loadAddMealRoutingPreferences().offDayDates).toEqual([]);
  });

  it("updates slot target overrides and locks with validation", () => {
    setSlotTargetOverride("bad", -1);
    setSlotTargetOverride(" ", 100);
    expect(loadAddMealRoutingPreferences().slotTargetOverrides).toEqual({});

    setSlotTargetOverride("breakfast", 500.6);
    expect(loadAddMealRoutingPreferences().slotTargetOverrides).toEqual({
      breakfast: 501,
    });
    clearSlotTargetOverride("missing");
    clearSlotTargetOverride("breakfast");
    expect(loadAddMealRoutingPreferences().slotTargetOverrides).toEqual({});

    expect(toggleLockSlot(" ")).toBe(false);
    expect(toggleLockSlot("lunch")).toBe(true);
    expect(loadAddMealRoutingPreferences().lockedSlots).toEqual(["lunch"]);
    expect(toggleLockSlot("lunch")).toBe(false);
    expect(loadAddMealRoutingPreferences().lockedSlots).toEqual([]);
  });

  it("absorbs slot deltas across unlocked slots and locks the source", () => {
    absorbDeltaFromSlot({
      sourceSlotId: "breakfast",
      deltaKcal: 100,
      dailyGoalKcal: 2000,
      slots: [
        { id: "breakfast", role: "main" },
        { id: "lunch", role: "main" },
        { id: "snack", role: "snack" },
      ],
      currentTargets: { breakfast: 500, lunch: 800, snack: 200 },
    });
    const prefs = loadAddMealRoutingPreferences();
    expect(prefs.lockedSlots).toContain("breakfast");
    expect(prefs.slotTargetOverrides.breakfast).toBe(600);
  });

  it("saves historical snapshots and protects locked past days", () => {
    const base = {
      dailyGoalKcal: 2000,
      slotTargets: { breakfast: 500 },
      snapshotVersion: "v1",
      capturedAt: "2026-03-01T00:00:00.000Z",
    };
    expect(
      saveHistoricalTargetSnapshot(
        { ...base, date: "2026-03-01", isLocked: false },
        "2026-03-05",
      ),
    ).toBe(true);
    expect(loadAddMealRoutingPreferences().targetSnapshotsByDate["2026-03-01"].isLocked).toBe(true);

    expect(
      saveHistoricalTargetSnapshot(
        { ...base, date: "2026-03-01", isLocked: true },
        "2026-03-05",
      ),
    ).toBe(false);

    expect(
      saveHistoricalTargetSnapshot(
        { ...base, date: "2026-03-05", isLocked: false },
        "2026-03-05",
      ),
    ).toBe(true);
    expect(loadAddMealRoutingPreferences().targetSnapshotsByDate["2026-03-05"].isLocked).toBe(false);
  });

  it("records routing events and supports granular resets", () => {
    recordCommittedMealRouting({ itemKey: " ", slotId: "breakfast" });
    expect(loadAddMealRoutingPreferences().learnedPreferences).toEqual({});

    recordCommittedMealRouting({
      itemKey: "id:oats",
      slotId: "breakfast",
      timestampMs: 1000,
    });
    recordCommittedMealRouting({ itemKey: "Banana", slotId: "snack" });
    recordCommittedMealRouting({ itemKey: "Apple", slotId: "snack" });
    expect(Object.keys(loadAddMealRoutingPreferences().learnedPreferences).length).toBeGreaterThanOrEqual(2);

    setSlotTargetOverride("breakfast", 450);
    toggleLockSlot("breakfast");
    saveHistoricalTargetSnapshot(
      {
        date: "2026-03-01",
        dailyGoalKcal: 2000,
        slotTargets: { breakfast: 500 },
        snapshotVersion: "v1",
        capturedAt: "2026-03-01T00:00:00.000Z",
        isLocked: true,
      },
      "2026-03-02",
    );

    resetCalorieDistribution();
    let prefs = loadAddMealRoutingPreferences();
    expect(prefs.slotTargetOverrides).toEqual({});
    expect(prefs.lockedSlots).toEqual([]);
    expect(Object.keys(prefs.learnedPreferences).length).toBeGreaterThan(0);
    expect(prefs.targetSnapshotsByDate["2026-03-01"]).toBeDefined();

    resetItemLearnedPreference("id:missing");
    resetItemLearnedPreference("id:oats");
    expect(loadAddMealRoutingPreferences().learnedPreferences["id:oats"]).toBeUndefined();
    resetItemLearnedPreference("Banana");
    expect(loadAddMealRoutingPreferences().learnedPreferences.banana).toBeUndefined();
    expect(Object.keys(loadAddMealRoutingPreferences().learnedPreferences).length).toBeLessThan(2);

    recordCommittedMealRouting({ itemKey: "id:rice", slotId: "lunch" });
    resetAllLearnedPreferences();
    prefs = loadAddMealRoutingPreferences();
    expect(prefs.learnedPreferences).toEqual({});
    expect(prefs.targetSnapshotsByDate["2026-03-01"]).toBeDefined();
  });

  it("deduplicates nudges and tracks session notices and post-save moves", () => {
    markNudgeEmitted(" ", "v1");
    markNudgeEmitted("home", "v1");
    markNudgeEmitted("home", "v1");
    expect(loadAddMealRoutingPreferences().lastNudgeSnapshotBySurface).toEqual({
      home: "v1",
    });
    markNudgeEmitted("home", "v2");
    expect(loadAddMealRoutingPreferences().lastNudgeSnapshotBySurface).toEqual({
      home: "v2",
    });

    dismissNoticeForSession("");
    dismissNoticeForSession("n1");
    dismissNoticeForSession("n1");
    clearDismissedNoticesForSession();
    clearDismissedNoticesForSession();

    expect(getPostSaveMovesCount()).toBe(0);
    incrementPostSaveMovesCount();
    incrementPostSaveMovesCount();
    expect(getPostSaveMovesCount()).toBe(2);
  });

  it("exposes reactive snapshot updates to subscribers", () => {
    let latest: ReturnType<typeof useAddMealRoutingStore> | undefined;
    const Harness = () => {
      latest = useAddMealRoutingStore();
      return null;
    };
    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(React.createElement(Harness));
    });
    expect(latest?.prefs.schemaVersion).toBe(1);

    act(() => {
      dismissNoticeForSession("n1");
      setStrictNoOverflow(true);
    });
    expect(latest?.dismissedNoticeIds).toEqual(["n1"]);
    expect(latest?.prefs.strictNoOverflow).toBe(true);

    act(() => {
      clearDismissedNoticesForSession();
    });
    expect(latest?.dismissedNoticeIds).toEqual([]);

    act(() => {
      renderer.unmount();
    });
  });
});
