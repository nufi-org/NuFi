import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import MicronutrientsScreen from "@/src/screens/micronutrients";
import {
  parseStrictIsoDate,
  shiftIsoDate,
} from "@/src/screens/micronutrients/micronutrientsModel";

let mockParams: {
  date?: string;
  focusSection?: string;
  focusTs?: string;
} = { date: "2026-12-20" };

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));

jest.mock("nativewind", () => ({
  useColorScheme: () => ({ colorScheme: "light" }),
}));

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en", dir: () => "ltr" },
  }),
}));

jest.mock("@/src/components/FocusHighlight", () => {
  const ReactActual = jest.requireActual("react");
  const { View: MockView } = jest.requireActual("react-native");
  return {
    FocusHighlightProvider: ({ children }: { children: React.ReactNode }) =>
      ReactActual.createElement(MockView, null, children),
    FocusHighlight: ({ children }: { children: React.ReactNode }) =>
      ReactActual.createElement(MockView, null, children),
  };
});

jest.mock("@/src/store/nutritionSystemStore", () => ({
  readAppUsageSignalsFromStorage: () => ({
    dailyLogs: {},
    todayWaterMl: 1200,
    loggedDays: 2,
  }),
  useNutritionSystemStore: (
    selector: (s: {
      state: { updatedAt: string };
      plan: Record<string, unknown>;
      usageSignalsRevision: number;
    }) => unknown,
  ) =>
    selector({
      state: { updatedAt: "2026-12-20T00:00:00.000Z" },
      plan: {},
      usageSignalsRevision: 1,
    }),
}));

const mockAnalysis = {
  tier: "advanced",
  dayOfWeek: "sunday",
  todayWaterMl: 1200,
  recommendedHydrationMl: 2500,
  todayHasMicroData: true,
  isSelectedDayUnderlogged: true,
  selectedDayCalories: 400,
  dailyCalorieTarget: 2200,
  requiresMedicalReview: true,
  underloggedWindowDates: ["2026-12-19"],
  completenessScore: 65,
  microLoggedDaysCount: 4,
  unloggedDaysCount: 3,
  windowDays: 7,
  supplementOnlyDaysCount: 1,
  macroOnlyDaysCount: 1,
  waterOnlyDaysCount: 0,
  missingInputKeys: ["sunExposure"],
  targetDriverKeys: ["endurance"],
  activityFallbackNotices: { hasMissingActivityInputs: true },
  dayContext: {
    sportLabel: "endurance",
    hasTrainingDay: true,
    adherenceStatus: "on_track",
    dailySweatMinutes: 45,
  },
  countsByStatus: {
    critical_low: 1,
    critical_high: 0,
    attention_low: 1,
    attention_high: 0,
    optimal: 1,
    no_data: 0,
  },
  interactions: [{ id: "int-1", severity: "warning", titleKey: "t1", bodyKey: "b1" }],
  clinicalNoticeKey: "notice.key",
  items: [
    {
      id: "iron",
      kind: "mineral",
      category: "primary_exertion",
      cadence: "daily",
      status: "critical_low",
    },
    {
      id: "vit-d",
      kind: "vitamin",
      category: "secondary",
      cadence: "weekly_averaged",
      status: "attention_low",
    },
    {
      id: "vit-c",
      kind: "vitamin",
      category: "secondary",
      cadence: "daily",
      status: "optimal",
    },
  ],
};

let mockCurrentAnalysis = { ...mockAnalysis };

jest.mock("@/src/utils/nutritionSystem", () => ({
  analyzeMicronutrients: () => mockCurrentAnalysis,
  formatLocalDateKey: (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
}));

jest.mock("../components/MicronutrientAnalysisCard", () => {
  const ReactActual = jest.requireActual("react");
  const { View: MockView } = jest.requireActual("react-native");
  return function MockCard({ item }: { item: { id: string } }) {
    return ReactActual.createElement(MockView, { testID: `micro-card-${item.id}` });
  };
});

describe("MicronutrientsScreen characterization", () => {
  beforeEach(() => {
    mockParams = { date: "2026-12-20" };
    mockCurrentAnalysis = { ...mockAnalysis };
  });

  it("renders banners, handles date stepping across invalid/valid dates, and filters items cleanly", async () => {
    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<MicronutrientsScreen />);
    });

    expect(
      renderer.root.findAllByProps({ testID: "micro-underlogged-day-banner" }).length,
    ).toBeGreaterThan(0);
    expect(
      renderer.root.findAllByProps({ testID: "micro-medical-review-banner" }).length,
    ).toBeGreaterThan(0);
    expect(
      renderer.root.findAllByProps({ testID: "micro-interactions-card" }).length,
    ).toBeGreaterThan(0);
    expect(
      renderer.root.findAllByProps({ testID: "micro-card-iron" }).length,
    ).toBeGreaterThan(0);

    // Filter to vitamins only
    act(() => {
      renderer.root
        .findByProps({ testID: "micro-kind-filter-vitamins" })
        .props.onPress();
    });
    expect(
      renderer.root.findAllByProps({ testID: "micro-card-iron" }),
    ).toHaveLength(0);
    expect(
      renderer.root.findAllByProps({ testID: "micro-card-vit-d" }).length,
    ).toBeGreaterThan(0);

    // Combine exertion + vitamins -> empty state
    act(() => {
      renderer.root
        .findByProps({ testID: "micro-filter-exertion" })
        .props.onPress();
    });
    expect(
      renderer.root.findAllByProps({ testID: "micro-card-vit-d" }),
    ).toHaveLength(0);

    // Prev date button executes without error
    act(() => {
      renderer.root.findByProps({ testID: "micro-date-prev" }).props.onPress();
    });

    await act(async () => {
      renderer.unmount();
    });
  });

  it("shows unlogged day banner when todayHasMicroData is false and handles invalid date param", async () => {
    mockParams = { date: "invalid-date" };
    mockCurrentAnalysis = {
      ...mockAnalysis,
      todayHasMicroData: false,
      interactions: [],
    };

    let renderer!: TestRenderer.ReactTestRenderer;
    await act(async () => {
      renderer = TestRenderer.create(<MicronutrientsScreen />);
    });

    expect(
      renderer.root.findAllByProps({ testID: "micro-unlogged-day-banner" }).length,
    ).toBeGreaterThan(0);
    expect(
      renderer.root.findAllByProps({ testID: "micro-interactions-card" }),
    ).toHaveLength(0);

    await act(async () => {
      renderer.unmount();
    });
  });

  it("handles midnight rollover, DST transitions, and rejects invalid ISO dates in shiftIsoDate", () => {
    expect(shiftIsoDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftIsoDate("2026-01-01", -1)).toBe("2025-12-31");
    expect(shiftIsoDate("2026-03-08", 1)).toBe("2026-03-09");
    expect(shiftIsoDate("2026-11-01", 1)).toBe("2026-11-02");
    expect(parseStrictIsoDate("2026-02-31")).toBeNull();
    expect(parseStrictIsoDate("not-a-date")).toBeNull();
    const todayFallback = shiftIsoDate("2026-02-31", 2);
    expect(todayFallback).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
