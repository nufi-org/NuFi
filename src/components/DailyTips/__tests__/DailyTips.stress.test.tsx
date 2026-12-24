import React from "react";
import { AppState, Platform } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import DailyTips from "../index";
import {
  resetColdEntryCacheForTests,
  tipActionLedger,
} from "../tipsStorage";
import {
  getTelemetryCount,
  resetTelemetry,
} from "@/src/components/shared/telemetry";
import type { PersonalizedDailyTip } from "@/src/utils/dailyTips";

const mockStorageMap = new Map<string, string>();
let mockTips: PersonalizedDailyTip[] = [];
let mockAppStateHandler: ((state: string) => void) | null = null;
const mockDocListeners = new Map<string, Set<() => void>>();
const mockWinListeners = new Map<string, Set<(ev: unknown) => void>>();

const makeTip = (id: string): PersonalizedDailyTip => ({
  id,
  category: "behavior",
  sourceLabel: "Clinical Ref",
  sourceYear: "2025",
  priorityScore: 90,
  titleRef: { key: `dailyTips.tips.${id}.title` },
  bodyRef: { key: `dailyTips.tips.${id}.body` },
  whyRef: { key: "dailyTips.why.generalSatiety" },
  studySummaryRef: { key: `dailyTips.tips.${id}.studySummary` },
  actionTagRef: { key: `dailyTips.actions.${id}` },
  isTimeSensitive: false,
});

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), setParams: jest.fn() },
  usePathname: () => "/",
}));
jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { dir: () => "rtl", language: "ar" },
  }),
}));
jest.mock("@expo/vector-icons", () => ({
  Ionicons: (props: Record<string, unknown>) => {
    const ReactActual = jest.requireActual("react");
    const { View } = jest.requireActual("react-native");
    return ReactActual.createElement(View, props);
  },
}));
jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({ responsiveSize: (n: number) => n }),
}));
jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: (sel: (s: { state: { systemTier: string } }) => unknown) =>
    sel({ state: { systemTier: "recommended" } }),
}));
jest.mock("@/src/storage", () => ({
  __esModule: true,
  STORAGE_KEYS: {
    DAILY_TIPS_DONE: "DAILY_TIPS_DONE",
    DAILY_TIPS_DONE_QUARANTINE: "DAILY_TIPS_DONE_QUARANTINE",
    DAILY_TIPS_ROTATION: "DAILY_TIPS_ROTATION",
    DAILY_TIPS_ROTATION_QUARANTINE: "DAILY_TIPS_ROTATION_QUARANTINE",
    DAILY_TIPS_RETIRED: "DAILY_TIPS_RETIRED",
  },
  default: {
    getItem: (key: string) => mockStorageMap.get(key) ?? null,
    setItem: (key: string, value: string) => {
      mockStorageMap.set(key, value);
    },
    removeItem: (key: string) => {
      mockStorageMap.delete(key);
    },
  },
}));
jest.mock("@/src/utils/dailyTips/retiredTipsStorage", () => ({
  readRetiredDailyTipIds: () => [],
  retireDailyTipId: () => [],
  subscribeRetiredDailyTips: () => () => undefined,
}));
jest.mock("@/src/query/hooks/useDailyTips", () => ({
  __esModule: true,
  default: (date?: string) => ({
    tips: mockTips,
    effectiveDate: date ?? "2026-12-24",
    isLoading: false,
  }),
}));

describe("DailyTips concurrency & lifecycle stress tests", () => {
  const originalOS = Platform.OS;
  const originalDoc = (globalThis as Record<string, unknown>).document;
  const originalWin = (globalThis as Record<string, unknown>).window;
  let appStateSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-24T10:00:00.000Z"));
    mockStorageMap.clear();
    mockDocListeners.clear();
    mockWinListeners.clear();
    mockAppStateHandler = null;
    resetColdEntryCacheForTests();
    tipActionLedger.clear();
    resetTelemetry();
    mockTips = [makeTip("tip_1"), makeTip("tip_2"), makeTip("tip_3")];

    Object.defineProperty(Platform, "OS", { configurable: true, value: "web" });
    appStateSpy = jest.spyOn(AppState, "addEventListener").mockImplementation((_evt, cb) => {
      mockAppStateHandler = cb as (state: string) => void;
      return { remove: jest.fn() };
    });

    (globalThis as Record<string, unknown>).document = {
      hidden: false,
      addEventListener: (evt: string, cb: () => void) => {
        if (!mockDocListeners.has(evt)) mockDocListeners.set(evt, new Set());
        mockDocListeners.get(evt)?.add(cb);
      },
      removeEventListener: (evt: string, cb: () => void) => {
        mockDocListeners.get(evt)?.delete(cb);
      },
    };
    (globalThis as Record<string, unknown>).window = {
      addEventListener: (evt: string, cb: (ev: unknown) => void) => {
        if (!mockWinListeners.has(evt)) mockWinListeners.set(evt, new Set());
        mockWinListeners.get(evt)?.add(cb);
      },
      removeEventListener: (evt: string, cb: (ev: unknown) => void) => {
        mockWinListeners.get(evt)?.delete(cb);
      },
    };
  });

  afterEach(() => {
    appStateSpy.mockRestore();
    Object.defineProperty(Platform, "OS", { configurable: true, value: originalOS });
    (globalThis as Record<string, unknown>).document = originalDoc;
    (globalThis as Record<string, unknown>).window = originalWin;
    jest.useRealTimers();
  });

  const emitVisibility = (hidden: boolean) => {
    ((globalThis as Record<string, unknown>).document as { hidden: boolean }).hidden = hidden;
    mockDocListeners.get("visibilitychange")?.forEach((cb) => cb());
  };

  const emitStorageEvent = (key: string, newValue: string) => {
    mockWinListeners.get("storage")?.forEach((cb) => cb({ key, newValue }));
  };

  it("coalesces simultaneous AppState foreground + visibilitychange + external storage sync without double-flash", () => {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<DailyTips date="2026-12-24" />);
    });

    const beforeText = JSON.stringify(tree.toJSON());

    act(() => {
      mockAppStateHandler?.("background");
      emitVisibility(true);
      jest.advanceTimersByTime(6 * 60 * 1000);
      mockAppStateHandler?.("active");
      emitVisibility(false);
      emitStorageEvent(
        "DAILY_TIPS_ROTATION",
        JSON.stringify({
          schemaVersion: 1,
          version: 99,
          updatedAt: Date.now(),
          data: { "2026-12-24": { index: 2, userMoved: false } },
        }),
      );
    });

    const afterText = JSON.stringify(tree.toJSON());
    expect(afterText).not.toBe(beforeText);
    expect(afterText).toContain("dailyTips.tips.tip_2.title");
    expect(afterText).not.toContain("dailyTips.tips.tip_3.title");
    expect(getTelemetryCount("storage.sync_applied")).toBeGreaterThanOrEqual(1);
  });

  it("handles rapid date switches and concurrent double-tap idempotency safely", () => {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<DailyTips date="2026-12-24" />);
    });

    act(() => {
      tree.update(<DailyTips date="2026-12-25" />);
      tree.update(<DailyTips date="2026-12-26" />);
    });

    const markBtn = tree.root.findByProps({ testID: "daily-tips-mark-done" });
    const pressFn = markBtn.props.onPress as () => void;
    act(() => {
      pressFn();
      pressFn();
      pressFn();
    });

    expect(getTelemetryCount("mutation.duplicate_ignored")).toBe(2);
    act(() => {
      tree.unmount();
    });
  });

  it("applies cross-tab done sync and ignores stale external rotation versions", () => {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<DailyTips date="2026-12-24" />);
    });

    act(() => {
      emitStorageEvent(
        "DAILY_TIPS_DONE",
        JSON.stringify({
          schemaVersion: 1,
          version: 10,
          updatedAt: Date.now(),
          data: { "2026-12-24": ["tip_1"] },
        }),
      );
      emitStorageEvent(
        "DAILY_TIPS_ROTATION",
        JSON.stringify({
          schemaVersion: 1,
          version: 1,
          updatedAt: Date.now(),
          data: { "2026-12-24": { index: 2, userMoved: true } },
        }),
      );
    });

    const rendered = JSON.stringify(tree.toJSON());
    expect(rendered).toContain("dailyTips.tips.tip_1.title");
  });
});
