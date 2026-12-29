import React from "react";
import { Text } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import DailyTips from "../index";
import type { PersonalizedDailyTip } from "@/src/utils/dailyTips";

const mockRouterPush = jest.fn();
const mockRouterSetParams = jest.fn();
let mockPathname = "/";
let mockDir: "ltr" | "rtl" = "ltr";
let mockSystemTier: "standard" | "recommended" | "advanced" = "recommended";
let mockTips: PersonalizedDailyTip[] = [];
const mockStorageMap = new Map<string, string>();
const mockRetiredSubscribers = new Set<() => void>();

const makeMockTip = (id: string, overrides?: Partial<PersonalizedDailyTip>): PersonalizedDailyTip => ({
  id,
  category: "behavior",
  sourceLabel: "Clinical Reference",
  sourceYear: "2025",
  priorityScore: 95,
  titleRef: { key: `dailyTips.tips.${id}.title` },
  bodyRef: { key: `dailyTips.tips.${id}.body` },
  whyRef: { key: "dailyTips.why.generalSatiety" },
  studySummaryRef: { key: `dailyTips.tips.${id}.studySummary` },
  actionTagRef: { key: `dailyTips.actions.${id}` },
  isTimeSensitive: false,
  ...overrides,
});

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockRouterPush(...args),
    setParams: (...args: unknown[]) => mockRouterSetParams(...args),
  },
  usePathname: () => mockPathname,
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-i18next", () => {
  const enMod = jest.requireActual("@/src/i18n/locales/en") as {
    default?: Record<string, unknown>;
    en?: Record<string, unknown>;
  };
  const arMod = jest.requireActual("@/src/i18n/locales/ar") as {
    default?: Record<string, unknown>;
    ar?: Record<string, unknown>;
  };
  const enDict = enMod.default ?? enMod.en ?? {};
  const arDict = arMod.default ?? arMod.ar ?? {};
  const lookup = (obj: Record<string, unknown>, path: string): unknown =>
    path.split(".").reduce<unknown>((acc, part) => {
      if (typeof acc !== "object" || acc === null) return undefined;
      if (!(part in acc)) return undefined;
      return (acc as Record<string, unknown>)[part];
    }, obj);

  return {
    useTranslation: () => ({
      t: (key: string) => {
        const dict = mockDir === "rtl" ? arDict : enDict;
        const resolved = lookup(dict, key);
        return typeof resolved === "string" ? resolved : key;
      },
      i18n: {
        dir: () => mockDir,
      },
    }),
  };
});

jest.mock("@expo/vector-icons", () => ({
  Ionicons: (props: Record<string, unknown>) => {
    const ReactActual = jest.requireActual("react");
    const { View } = jest.requireActual("react-native");
    return ReactActual.createElement(View, props);
  },
}));

jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({
    responsiveSize: (n: number) => n,
  }),
}));

jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: (
    selector: (s: { state: { systemTier: string } }) => unknown,
  ) => selector({ state: { systemTier: mockSystemTier } }),
}));

jest.mock("@/src/storage", () => ({
  __esModule: true,
  STORAGE_KEYS: {
    DAILY_TIPS_DONE: "DAILY_TIPS_DONE",
    DAILY_TIPS_ROTATION: "DAILY_TIPS_ROTATION",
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
  readRetiredDailyTipIds: () => {
    const raw = mockStorageMap.get("DAILY_TIPS_RETIRED");
    return raw ? (JSON.parse(raw) as string[]) : [];
  },
  retireDailyTipId: (tipId: string) => {
    const raw = mockStorageMap.get("DAILY_TIPS_RETIRED");
    const current = raw ? (JSON.parse(raw) as string[]) : [];
    const next = current.includes(tipId) ? current : [...current, tipId];
    mockStorageMap.set("DAILY_TIPS_RETIRED", JSON.stringify(next));
    mockTips = mockTips.filter((tip) => !next.includes(tip.id));
    mockRetiredSubscribers.forEach((cb) => cb());
    return next;
  },
  subscribeRetiredDailyTips: (listener: () => void) => {
    mockRetiredSubscribers.add(listener);
    return () => {
      mockRetiredSubscribers.delete(listener);
    };
  },
}));

jest.mock("@/src/query/hooks/useDailyTips", () => {
  const useMockDailyTips = (date?: string) => {
    const ReactActual = jest.requireActual("react");
    const [, setTick] = ReactActual.useState(0);
    ReactActual.useEffect(() => {
      const listener = () => setTick((t: number) => t + 1);
      mockRetiredSubscribers.add(listener);
      return () => {
        mockRetiredSubscribers.delete(listener);
      };
    }, []);
    return {
      tips: mockTips,
      effectiveDate: date ?? "2026-12-23",
      isLoading: false,
    };
  };
  return {
    __esModule: true,
    default: useMockDailyTips,
  };
});

const collectText = (root: TestRenderer.ReactTestInstance): string =>
  root
    .findAllByType(Text)
    .map((node) => {
      const child = node.props.children;
      return Array.isArray(child) ? child.join("") : String(child ?? "");
    })
    .join(" | ");

describe("DailyTips component actions & navigation", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStorageMap.clear();
    mockRetiredSubscribers.clear();
    mockPathname = "/";
    mockDir = "ltr";
    mockSystemTier = "recommended";
  });

  it("renders 'Confirm now' / 'تأكيد الآن' for setup tips, navigates with focus params, and permanently retires one-time setup tips", () => {
    mockDir = "rtl";
    mockTips = [
      makeMockTip("setPersonalBedtimeOverride"),
      makeMockTip("iron_vitamin_c_tea_gap"),
    ];

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<DailyTips date="2026-12-23" />);
    });

    const confirmBtn = renderer.root.findByProps({
      testID: "daily-tips-confirm-action",
    });
    expect(collectText(confirmBtn)).toContain("تأكيد الآن");
    expect(
      renderer.root.findAllByProps({ testID: "daily-tips-mark-done" }),
    ).toHaveLength(0);

    act(() => {
      confirmBtn.props.onPress();
    });

    expect(mockRouterPush).toHaveBeenCalledTimes(1);
    const pushArg = mockRouterPush.mock.calls[0][0] as {
      pathname: string;
      params: Record<string, string>;
    };
    expect(pushArg.pathname).toBe("/(auth)/(tabs)/(profile)/nutritionSystem");
    expect(pushArg.params.focusSection).toBe("recommended-bedtime");
    expect(pushArg.params.focusExpand).toBe("sleep_bedtime");
    expect(pushArg.params.returnTo).toBe("/(auth)/(tabs)/(home)");
    expect(pushArg.params.focusTs).toBeTruthy();

    // One-time setup tip is retired permanently and does not reappear
    const retired = JSON.parse(
      mockStorageMap.get("DAILY_TIPS_RETIRED") ?? "[]",
    );
    expect(retired).toContain("setPersonalBedtimeOverride");
    expect(collectText(renderer.root)).not.toContain("تأكيد الآن");
    expect(
      renderer.root.findByProps({ testID: "daily-tips-mark-done" }),
    ).toBeDefined();
  });

  it("shows contextual label and companion 'Show me' button for discovery tips and retires permanently on navigation", () => {
    mockTips = [
      makeMockTip("discoverDrinkShortcutHome"),
      makeMockTip("iron_vitamin_c_tea_gap"),
    ];

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<DailyTips date="2026-12-23" />);
    });

    const gotItBtn = renderer.root.findByProps({
      testID: "daily-tips-mark-done",
    });
    const locationBtn = renderer.root.findByProps({
      testID: "daily-tips-go-location",
    });
    expect(collectText(gotItBtn)).toContain("Got it");
    expect(collectText(locationBtn)).toContain("Show me");

    // Already on Home -> uses router.setParams with fresh focusTs so double-flash triggers inline
    act(() => {
      locationBtn.props.onPress();
    });

    expect(mockRouterSetParams).toHaveBeenCalledTimes(1);
    expect(mockRouterSetParams.mock.calls[0][0]).toMatchObject({
      focusSection: "home-drink-shortcut",
    });
    expect(mockRouterPush).not.toHaveBeenCalled();

    const retired = JSON.parse(
      mockStorageMap.get("DAILY_TIPS_RETIRED") ?? "[]",
    );
    expect(retired).toContain("discoverDrinkShortcutHome");
  });

  it("shows contextual hydration button + 'Open water' without retiring recurring tips permanently", () => {
    mockTips = [makeMockTip("neglectedZeroWaterReminder")];

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<DailyTips date="2026-12-24" />);
    });

    const doneBtn = renderer.root.findByProps({
      testID: "daily-tips-mark-done",
    });
    const waterBtn = renderer.root.findByProps({
      testID: "daily-tips-go-location",
    });
    expect(collectText(doneBtn)).toContain("Hydrated");
    expect(collectText(waterBtn)).toContain("Open water");

    act(() => {
      waterBtn.props.onPress();
    });

    expect(mockRouterPush).toHaveBeenCalledTimes(1);
    expect(mockRouterPush.mock.calls[0][0]).toMatchObject({
      pathname: "/(auth)/(tabs)/(home)/addWater",
      params: expect.objectContaining({
        date: "2026-12-24",
        focusSection: "water_intake",
      }),
    });
    expect(mockStorageMap.get("DAILY_TIPS_RETIRED")).toBeUndefined();
  });

  it("keeps standard habits unchanged with 'Mark done' / 'تم التطبيق'", () => {
    mockDir = "rtl";
    mockTips = [makeMockTip("iron_vitamin_c_tea_gap")];

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(<DailyTips date="2026-12-25" />);
    });

    const markBtn = renderer.root.findByProps({
      testID: "daily-tips-mark-done",
    });
    expect(collectText(markBtn)).toContain("تم التطبيق");
    expect(
      renderer.root.findAllByProps({ testID: "daily-tips-go-location" }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: "daily-tips-confirm-action" }),
    ).toHaveLength(0);
  });
});
