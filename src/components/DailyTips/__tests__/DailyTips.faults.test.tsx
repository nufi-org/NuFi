import React from "react";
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
let mockFailWrites = false;
let mockTips: PersonalizedDailyTip[] = [];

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
    i18n: { dir: () => "ltr" },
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
      if (mockFailWrites) {
        const err = new Error("quota exceeded");
        err.name = "QuotaExceededError";
        throw err;
      }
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

describe("DailyTips fault injection, undo, and idempotency", () => {
  beforeEach(() => {
    mockStorageMap.clear();
    mockFailWrites = false;
    resetColdEntryCacheForTests();
    tipActionLedger.clear();
    resetTelemetry();
    mockTips = [makeTip("tip_alpha"), makeTip("tip_beta")];
  });

  it("quarantines corrupt JSON storage without crashing and renders normally", () => {
    mockStorageMap.set("DAILY_TIPS_DONE", "{corrupt-done-json");
    mockStorageMap.set("DAILY_TIPS_ROTATION", "{corrupt-rotation-json");

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<DailyTips date="2026-12-24" />);
    });

    expect(tree.root.findAllByProps({ testID: "daily-tips-card" }).length).toBeGreaterThan(0);
    expect(getTelemetryCount("storage.quarantine")).toBeGreaterThanOrEqual(2);
    expect(mockStorageMap.get("DAILY_TIPS_DONE_QUARANTINE")).toContain("corrupt-done-json");
  });

  it("supports marking done, ignores duplicate rapid press, and restores state on undo", () => {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<DailyTips date="2026-12-24" />);
    });

    const markBtn = tree.root.findByProps({ testID: "daily-tips-mark-done" });
    const firstPress = markBtn.props.onPress as () => void;
    // Rapid double-tap on the same tip before re-render is deduplicated by idempotency ledger
    act(() => {
      firstPress();
      firstPress();
    });
    expect(getTelemetryCount("mutation.duplicate_ignored")).toBe(1);

    const undoBtn = tree.root.findByProps({ testID: "daily-tips-undo-done" });
    act(() => {
      undoBtn.props.onPress();
    });
    expect(
      tree.root.findAllByProps({ testID: "daily-tips-undo-done" }),
    ).toHaveLength(0);
  });

  it("shows non-blocking storage warning on write quota failure", async () => {
    mockFailWrites = true;
    let tree!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = TestRenderer.create(<DailyTips date="2026-12-24" />);
      await Promise.resolve();
    });

    expect(
      tree.root.findAllByProps({ testID: "daily-tips-storage-warning" }).length,
    ).toBeGreaterThan(0);
  });
});
