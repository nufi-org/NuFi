import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import AiRecommendationView from "../index";
import {
  adaptRecommendationPayload,
  resolveAiDegradationState,
} from "../recommendationAdapter";
import {
  resetFeatureFlagOverrides,
  setFeatureFlagOverrides,
} from "@/src/components/shared/featureFlags";
import {
  getTelemetryCount,
  resetTelemetry,
} from "@/src/components/shared/telemetry";

let mockQueryState: Record<string, unknown> = {
  recommendation: undefined,
  effectiveDate: "2026-12-24",
  isLoading: false,
  isFetching: false,
  isError: false,
  error: undefined,
  refetch: jest.fn(),
};

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
}));
let mockDir: "ltr" | "rtl" = "ltr";
let mockLang = "en";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { dir: () => mockDir, language: mockLang },
  }),
}));
jest.mock("@expo/vector-icons", () => ({
  Ionicons: (props: Record<string, unknown>) => {
    const ReactActual = jest.requireActual("react");
    const { View } = jest.requireActual("react-native");
    return ReactActual.createElement(View, props);
  },
}));
jest.mock("@/src/components/FocusHighlight", () => ({
  FocusHighlight: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: (sel: (s: { state: { systemTier: string } }) => unknown) =>
    sel({ state: { systemTier: "recommended" } }),
}));
jest.mock("@/src/utils/scaling", () => ({
  useProportionalScale: () => ({
    responsiveSize: (n: number) => n,
    gridDefaultSize: (n: number) => n,
  }),
}));
jest.mock("@/src/query/hooks/useAIRecommendation", () => ({
  __esModule: true,
  default: () => mockQueryState,
}));

describe("AIRecommendation degradation states & fixture replay", () => {
  beforeEach(() => {
    mockDir = "ltr";
    mockLang = "en";
    resetFeatureFlagOverrides();
    resetTelemetry();
    mockQueryState = {
      recommendation: undefined,
      effectiveDate: "2026-12-24",
      isLoading: false,
      isFetching: false,
      isError: false,
      error: undefined,
      refetch: jest.fn(),
    };
  });

  it("classifies all 7 degradation states accurately", () => {
    const emptyAdapted = adaptRecommendationPayload(null);
    const fullAdapted = adaptRecommendationPayload({
      scoreBreakdown: {
        overall: 8,
        macroAlignment: 8,
        foodQuality: 8,
        hydration: 8,
        micronutrients: 8,
        recoveryAndTiming: 8,
      },
      foodQualitySummary: {
        totalFoodItems: 2,
        wholeCaloriesPct: 80,
        moderateCaloriesPct: 20,
        processedCaloriesPct: 0,
        unverifiedCaloriesPct: 0,
        fiberPer1000Kcal: 14,
        freeSugarPctOfEnergy: 4,
        satFatPctOfEnergy: 7,
      },
      targetsSnapshot: {
        caloriesConsumed: 1800,
        caloriesTarget: 2200,
        proteinConsumed: 130,
        proteinTarget: 150,
        carbsConsumed: 200,
        carbsTarget: 250,
        fatConsumed: 60,
        fatTarget: 70,
        fiberConsumed: 26,
        fiberTarget: 30,
        waterConsumedMl: 2000,
        waterTargetMl: 2500,
        caffeineMg: 100,
        caffeineLimitMg: 400,
      },
      recommendations: [],
      activeScenarios: [],
      foodImpacts: [],
      historyInsights: { repeatedFoods: [] },
      comments: "Solid day",
      suggestions: "Keep protein steady",
      historySummary: "Good streak",
      inputsActiveCount: 5,
      diagnostics: { timeBindingApplied: true, dataGapsSummary: { lookupFailureCount: 0 } },
      dailyContext: { loggedMealsCount: 2, targetsConfigured: true },
    });
    const partialAdapted = adaptRecommendationPayload({
      comments: "Partial summary",
      suggestions: "Add veggies",
      recommendations: [],
    });

    expect(resolveAiDegradationState({ enabled: false, isLoading: false, isError: false, adapted: fullAdapted })).toBe("disabled");
    expect(resolveAiDegradationState({ enabled: true, isLoading: true, isError: false, adapted: emptyAdapted })).toBe("loading");
    expect(resolveAiDegradationState({ enabled: true, isLoading: false, isError: false, adapted: fullAdapted })).toBe("ready");
    expect(resolveAiDegradationState({ enabled: true, isLoading: false, isError: false, adapted: partialAdapted })).toBe("partial");
    expect(resolveAiDegradationState({ enabled: true, isLoading: false, isError: false, adapted: emptyAdapted })).toBe("empty");
    expect(resolveAiDegradationState({ enabled: true, isLoading: false, isError: true, error: new Error("Request timed out"), adapted: emptyAdapted })).toBe("timeout");
    expect(resolveAiDegradationState({ enabled: true, isLoading: false, isError: true, error: new Error("Network disconnected"), adapted: emptyAdapted })).toBe("network-error");
  });

  it("renders disabled state when kill-switch is turned off", () => {
    setFeatureFlagOverrides({ aiRecommendationsEnabled: false });
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AiRecommendationView date="2026-12-24" />);
    });
    expect(
      tree.root.findAllByProps({ testID: "ai-recommendation-disabled" }).length,
    ).toBeGreaterThan(0);
  });

  it("renders empty state when query succeeds with null payload", () => {
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AiRecommendationView date="2026-12-24" />);
    });
    expect(
      tree.root.findAllByProps({ testID: "ai-recommendation-empty" }).length,
    ).toBeGreaterThan(0);
  });

  it("renders partial notice banner when legacy payload omits optional sections", () => {
    mockQueryState = {
      ...mockQueryState,
      recommendation: {
        comments: "Legacy payload comment",
        suggestions: "Hydrate",
        recommendations: [],
      },
    };
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AiRecommendationView date="2026-12-24" />);
    });
    expect(
      tree.root.findAllByProps({ testID: "ai-recommendation-partial-notice" }).length,
    ).toBeGreaterThan(0);
  });

  it("renders timeout and network-error inside ai-recommendation-error contract", () => {
    mockQueryState = {
      ...mockQueryState,
      isError: true,
      error: new Error("Request timed out"),
    };
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AiRecommendationView date="2026-12-24" />);
    });
    expect(
      tree.root.findAllByProps({ testID: "ai-recommendation-error" }).length,
    ).toBeGreaterThan(0);
  });

  it("emits schema.drift on version mismatch and unexpected fields without dropping valid fields", () => {
    const adapted = adaptRecommendationPayload({
      schemaVersion: 3,
      comments: "Keep hydrating",
      suggestions: "Add fiber",
      recommendations: [],
      futureExperimentalBlock: { beta: true },
    });

    expect(adapted.data?.comments).toBe("Keep hydrating");
    expect(adapted.isPartial).toBe(true);
    expect(getTelemetryCount("schema.drift")).toBe(2);
  });

  it("announces loading and error updates via accessibilityLiveRegion in Arabic RTL", () => {
    mockDir = "rtl";
    mockLang = "ar";
    mockQueryState = {
      ...mockQueryState,
      isLoading: true,
    };
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AiRecommendationView date="2026-12-24" />);
    });
    expect(
      tree.root.findAllByProps({ accessibilityLiveRegion: "polite" }).length,
    ).toBeGreaterThan(0);

    mockQueryState = {
      ...mockQueryState,
      isLoading: false,
      isError: true,
      error: new Error("Network disconnected"),
    };
    act(() => {
      tree.update(<AiRecommendationView key="error-state" date="2026-12-24" />);
    });
    expect(
      tree.root.findAllByProps({ accessibilityLiveRegion: "assertive" }).length,
    ).toBeGreaterThan(0);
    act(() => {
      tree.unmount();
    });
  });
});
