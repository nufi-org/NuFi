import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import AiRecommendationView from "../index";
import type { AIRecommendation } from "@/src/utils/aiRecommendations";

let mockDir: "ltr" | "rtl" = "ltr";
const mockPush = jest.fn();

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    i18n: {
      dir: () => mockDir,
      language: mockDir === "rtl" ? "ar" : "en",
    },
  }),
}));

jest.mock("expo-router", () => ({
  router: {
    push: (...args: unknown[]) => mockPush(...args),
  },
}));

jest.mock("@expo/vector-icons", () => ({
  Ionicons: "Ionicons",
}));

jest.mock("@/src/components/FocusHighlight", () => ({
  FocusHighlight: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

let mockHookResult: {
  recommendation: AIRecommendation | null;
  effectiveDate: string;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  refetch: jest.Mock;
};

jest.mock("@/src/query/hooks/useAIRecommendation", () => ({
  __esModule: true,
  default: () => mockHookResult,
}));

jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: (
    selector: (s: { state: { systemTier: string } }) => unknown,
  ) => selector({ state: { systemTier: "advanced" } }),
}));

const makeRecommendation = (
  overrides?: Partial<AIRecommendation>,
): AIRecommendation =>
  ({
    id: "rec_vm_1",
    date: "2026-12-23",
    timestampIso: "2026-12-23T12:00:00.000Z",
    evaluationScope: "full_day",
    inputsActiveCount: 4,
    scoreBreakdown: {
      overall: 7.5,
      macroAlignment: 8,
      foodQuality: 7,
      hydration: 7.5,
      micronutrients: 7,
      recoveryAndTiming: 8,
    },
    activeScenarios: [
      { id: "caffeine_window", title: "Caffeine Cutoff", tone: "warning" },
    ],
    targetsSnapshot: {
      caloriesConsumed: 1800,
      caloriesTarget: 2000,
      proteinConsumed: 120,
      proteinTarget: 150,
      carbsConsumed: 200,
      carbsTarget: 220,
      fatConsumed: 55,
      fatTarget: 65,
      fiberConsumed: 24,
      fiberTarget: 30,
      waterConsumedMl: 2000,
      waterTargetMl: 2500,
      caffeineMg: 260,
      caffeineLimitMg: 400,
    },
    foodQualitySummary: {
      totalFoodItems: 2,
      wholeCaloriesPct: 60,
      moderateCaloriesPct: 20,
      processedCaloriesPct: 10,
      unverifiedCaloriesPct: 10,
      fiberPer1000Kcal: 13.3,
      freeSugarPctOfEnergy: 5,
      satFatPctOfEnergy: 8,
    },
    foodImpacts: [],
    recommendations: [],
    comments: "Solid intake.",
    suggestions: "Increase protein.",
    historySummary: "Steady week.",
    historyInsights: { repeatedFoods: ["Eggs"], intakeTrends: [] },
    liveMealContext: null,
    dailyContext: {
      evaluationScope: "full_day",
      targetsConfigured: false,
      loggedMealsCount: 2,
      suppressDayVerdict: false,
      timeBindingApplied: false,
      localTime: null,
      circadianSchedule: null,
    },
    diagnostics: {
      timeBindingApplied: false,
      dataGapsSummary: { lookupFailureCount: 2 },
    },
    ...overrides,
  }) as AIRecommendation;

describe("AiRecommendationView view-model & a11y characterization", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockDir = "ltr";
  });

  it("renders degraded lookup notice, time-unverified badge callback, refresh button, and a11y labels", () => {
    const refetch = jest.fn();
    mockHookResult = {
      recommendation: makeRecommendation(),
      effectiveDate: "2026-12-23",
      isLoading: false,
      isFetching: true,
      isError: false,
      refetch,
    };

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AiRecommendationView date="2026-12-23" />);
    });

    expect(
      tree.root.findByProps({ testID: "ai-degraded-lookup-notice" }),
    ).toBeDefined();

    const refreshBtn = tree.root.findByProps({
      testID: "ai-recommendation-refresh",
    });
    expect(refreshBtn.props.accessibilityRole).toBe("button");
    act(() => {
      refreshBtn.props.onPress();
    });
    expect(refetch).toHaveBeenCalledTimes(1);

    const timeBadge = tree.root.findByProps({
      testID: "ai-time-unverified-badge",
    });
    expect(timeBadge.props.accessibilityRole).toBe("button");
    act(() => {
      timeBadge.props.onPress();
    });
    expect(mockPush).toHaveBeenCalledTimes(1);

    const scenarioPill = tree.root.findByProps({
      testID: "ai-scenario-pill-caffeine_window",
    });
    act(() => {
      scenarioPill.props.onPress();
    });
    expect(mockPush).toHaveBeenCalledTimes(2);
  });

  it("mirrors RTL alignment and renders circadian schedule badge when time binding is applied", () => {
    mockDir = "rtl";
    mockHookResult = {
      recommendation: makeRecommendation({
        dailyContext: {
          evaluationScope: "full_day",
          targetsConfigured: true,
          loggedMealsCount: 3,
          suppressDayVerdict: false,
          timeBindingApplied: true,
          localTime: "19:30",
          circadianSchedule: {
            bedLocalTime: "23:00",
            eveningStartLocalTime: "18:00",
            tier: "standard",
            source: "user_schedule",
          } as AIRecommendation["dailyContext"]["circadianSchedule"],
        } as AIRecommendation["dailyContext"],
        diagnostics: {
          timeBindingApplied: true,
          dataGapsSummary: {
            lookupFailureCount: 0,
            unverifiedItemsCount: 0,
            lowConfidenceCount: 0,
            missingTimestampCount: 0,
            missingIngredientCount: 0,
            loqGapCount: 0,
            timezoneShiftDetected: false,
            targetsConfigured: true,
            hasAnyGap: false,
          },
        } as AIRecommendation["diagnostics"],
      }),
      effectiveDate: "2026-12-23",
      isLoading: false,
      isFetching: false,
      isError: false,
      refetch: jest.fn(),
    };

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AiRecommendationView date="2026-12-23" />);
    });

    const heroTitle = tree.root.findByProps({
      testID: "ai-recommendation-hero-title",
    });
    expect(heroTitle.props.style.textAlign).toBe("right");

    const circadianBadge = tree.root.findByProps({
      testID: "ai-circadian-schedule-badge",
    });
    expect(circadianBadge.props.accessibilityRole).toBe("button");
    act(() => {
      circadianBadge.props.onPress();
    });
    expect(mockPush).toHaveBeenCalledTimes(1);
  });
});
