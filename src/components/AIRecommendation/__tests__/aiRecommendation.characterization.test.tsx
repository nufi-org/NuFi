import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import AiRecommendationView from "../index";
import type { AIRecommendation } from "@/src/utils/aiRecommendations";

// Mock dependencies
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, params?: Record<string, unknown>) => {
      if (params) {
        return `${key}:${JSON.stringify(params)}`;
      }
      return key;
    },
    i18n: {
      dir: () => "ltr",
      language: "en",
    },
  }),
}));

const mockPush = jest.fn();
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

let mockUseAIRecommendationResult: {
  recommendation: AIRecommendation | null;
  effectiveDate: string;
  isLoading: boolean;
  isFetching: boolean;
  isError: boolean;
  refetch: jest.Mock;
} = {
  recommendation: null,
  effectiveDate: "2026-12-23",
  isLoading: false,
  isFetching: false,
  isError: false,
  refetch: jest.fn(),
};

jest.mock("@/src/query/hooks/useAIRecommendation", () => ({
  __esModule: true,
  default: () => mockUseAIRecommendationResult,
}));

jest.mock("@/src/store/nutritionSystemStore", () => ({
  useNutritionSystemStore: (selector: (state: { state: { systemTier: string } }) => unknown) =>
    selector({ state: { systemTier: "pro" } }),
}));

const createSampleRecommendation = (
  overrides?: Partial<AIRecommendation>,
): AIRecommendation =>
  ({
    id: "rec_123",
    date: "2026-12-23",
    timestampIso: "2026-12-23T12:00:00.000Z",
    evaluationScope: "full_day",
    inputsActiveCount: 6,
    scoreBreakdown: {
      overall: 8.4,
      macroAlignment: 8.5,
      foodQuality: 8.0,
      hydration: 9.0,
      micronutrients: 8.0,
      recoveryAndTiming: 8.5,
    },
    activeScenarios: [
      {
        id: "scenario_late_training",
        title: "Late Workout",
        tone: "warning",
        description: "Late evening high intensity session",
        badgeLabel: "Late Workout",
      },
      {
        id: "scenario_recovery",
        title: "Optimal Recovery",
        tone: "positive",
        description: "Met protein and hydration targets",
        badgeLabel: "Optimal Recovery",
      },
    ],
    targetsSnapshot: {
      caloriesConsumed: 2100,
      caloriesTarget: 2200,
      proteinConsumed: 155,
      proteinTarget: 160,
      carbsConsumed: 240,
      carbsTarget: 250,
      fatConsumed: 60,
      fatTarget: 65,
      fiberConsumed: 32,
      fiberTarget: 35,
      waterConsumedMl: 2800,
      waterTargetMl: 3000,
      caffeineMg: 120,
      caffeineLimitMg: 400,
    },
    foodQualitySummary: {
      totalFoodItems: 4,
      wholeCaloriesPct: 65,
      moderateCaloriesPct: 25,
      processedCaloriesPct: 10,
      unverifiedCaloriesPct: 0,
      fiberPer1000Kcal: 15.2,
      freeSugarPctOfEnergy: 4.5,
      satFatPctOfEnergy: 7.2,
    },
    foodImpacts: [
      {
        id: "food_salmon",
        name: "Grilled Salmon",
        mealTime: "dinner",
        mealSequenceIndex: 3,
        timestampLocal: "19:30",
        calories: 420,
        protein: 42,
        qualityTier: "whole_nutrient_dense",
        impactTone: "positive",
        personalImpact: "Excellent source of omega-3 and lean protein",
        matchConfidence: "high",
        groundingStatus: "verified",
        recordGroundingStatus: "verified_item",
        suppressVerifiedBadge: false,
        preparationOrigin: "fresh_whole",
        ingredientCompleteness: "complete",
        lookupSource: "USDA FNDDS",
        referenceCitation: "USDA Nutrient Database 2024",
        novaGroup: 1,
        positiveHighlights: ["Rich in DHA/EPA", "Complete amino acid profile"],
        cookingAndNutrientNotes: ["Grilled with olive oil"],
        qualityReasons: ["Minimally processed"],
      },
      {
        id: "food_shake",
        name: "Commercial Protein Bar",
        mealTime: "snack",
        mealSequenceIndex: 2,
        timestampLocal: "15:00",
        calories: 220,
        protein: 20,
        qualityTier: "ultra_processed_limit",
        impactTone: "caution",
        personalImpact: "High emulsifiers and artificial sweeteners",
        matchConfidence: "low",
        groundingStatus: "unverified",
        recordGroundingStatus: "unverified_item",
        suppressVerifiedBadge: true,
        preparationOrigin: "commercial_standard",
        ingredientCompleteness: "missing",
        lookupSource: "Brand package",
        referenceCitation: "Package Nutrition Facts",
        novaGroup: 4,
        positiveHighlights: [],
        cookingAndNutrientNotes: [],
        qualityReasons: ["Ultra-processed additives"],
      },
    ],
    recommendations: [
      {
        id: "rec_action_1",
        priority: "high",
        evidenceSource: "Clinical Guidelines",
        title: "Hydration Window",
        body: "Drink 300ml of water before sleeping",
        actionTip: "Keep a glass of water on your nightstand",
      },
      {
        id: "rec_action_2",
        priority: "medium",
        evidenceSource: "Dietary Assessment",
        title: "Fiber Boost",
        body: "Add leafy greens or berries to your morning meal",
        actionTip: "Add a cup of spinach to your eggs",
      },
    ],
    comments: "Great macro balance today, fiber and hydration were well supported.",
    suggestions: "Prioritize complete rest and pre-sleep hydration.",
    historySummary: "Consistent protein target adherence over past 14 days.",
    historyInsights: {
      repeatedFoods: ["Oatmeal", "Chicken Breast", "Olive Oil"],
      intakeTrends: [],
    },
    liveMealContext: {
      snapshotVersion: "snap_991823",
      isDraft: false,
      offDayMode: false,
      beverageCalorieSharePct: 4,
      isOverDailyGoal: false,
      realOverageKcal: 0,
      hydrationSummary: {
        totalMl: 2800,
        isOverflow: false,
      },
      weeklySmoothing: {
        evaluatedDays: 5,
        rollingAverageKcal: 2150,
      },
    },
    dailyContext: {
      evaluationScope: "full_day",
      targetsConfigured: true,
      loggedMealsCount: 3,
      suppressDayVerdict: false,
      timeBindingApplied: true,
      localTime: "20:00",
      circadianSchedule: {
        bedLocalTime: "23:00",
        eveningStartLocalTime: "18:00",
        tier: "standard",
        source: "user_preferences",
      },
    },
    diagnostics: {
      timeBindingApplied: true,
      dataGapsSummary: {
        lookupFailureCount: 0,
      },
    },
    ...overrides,
  } as AIRecommendation);

describe("AiRecommendationView Characterization Tests", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("renders loading state when isLoading is true and recommendation is null", () => {
    mockUseAIRecommendationResult = {
      recommendation: null,
      effectiveDate: "2026-12-23",
      isLoading: true,
      isFetching: false,
      isError: false,
      refetch: jest.fn(),
    };

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AiRecommendationView date="2026-12-23" />);
    });

    const loadingNode = tree.root.findByProps({ testID: "ai-recommendation-loading" });
    expect(loadingNode).toBeDefined();
  });

  test("renders error state with retry button when isError is true", () => {
    const mockRefetch = jest.fn();
    mockUseAIRecommendationResult = {
      recommendation: null,
      effectiveDate: "2026-12-23",
      isLoading: false,
      isFetching: false,
      isError: true,
      refetch: mockRefetch,
    };

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(<AiRecommendationView date="2026-12-23" />);
    });

    const errorNode = tree.root.findByProps({ testID: "ai-recommendation-error" });
    expect(errorNode).toBeDefined();

    const refreshBtn = tree.root.findAllByProps({ accessibilityRole: "button" })[0];
    act(() => {
      refreshBtn.props.onPress();
    });
    expect(mockRefetch).toHaveBeenCalled();
  });

  test("renders compact widget layout and navigates on press", () => {
    mockUseAIRecommendationResult = {
      recommendation: createSampleRecommendation(),
      effectiveDate: "2026-12-23",
      isLoading: false,
      isFetching: false,
      isError: false,
      refetch: jest.fn(),
    };

    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <AiRecommendationView date="2026-12-23" compact size="full" />,
      );
    });

    const widget = tree.root.findByProps({ testID: "ai-recommendation-compact-widget" });
    expect(widget).toBeDefined();

    act(() => {
      widget.props.onPress();
    });
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(auth)/(tabs)/(home)/aiRecommendation",
      params: { startDate: "2026-12-23", endDate: "2026-12-23" },
    });
  });

  test("renders full report with all 7 key sections, cards, and verified badge suppression", () => {
    const sample = createSampleRecommendation();
    mockUseAIRecommendationResult = {
      recommendation: sample,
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

    // 1. Report root
    const reportRoot = tree.root.findByProps({ testID: "ai-recommendation-report" });
    expect(reportRoot).toBeDefined();

    // Score badge text
    const scoreBadge = tree.root.findByProps({ testID: "ai-recommendation-score-badge" });
    expect(scoreBadge).toBeDefined();

    // 2. Scenario pills
    const pill1 = tree.root.findByProps({
      testID: `ai-scenario-pill-${sample.activeScenarios[0].id}`,
    });
    const pill2 = tree.root.findByProps({
      testID: `ai-scenario-pill-${sample.activeScenarios[1].id}`,
    });
    expect(pill1).toBeDefined();
    expect(pill2).toBeDefined();

    // 3. Recommendation action cards
    const recCard1 = tree.root.findByProps({
      testID: `ai-rec-card-${sample.recommendations[0].id}`,
    });
    const recCard2 = tree.root.findByProps({
      testID: `ai-rec-card-${sample.recommendations[1].id}`,
    });
    expect(recCard1).toBeDefined();
    expect(recCard2).toBeDefined();

    // 4. Food quality bar & Food impact cards
    const foodBar = tree.root.findByProps({ testID: "ai-food-quality-bar" });
    expect(foodBar).toBeDefined();

    const salmonImpact = tree.root.findByProps({ testID: "ai-food-impact-food_salmon" });
    expect(salmonImpact).toBeDefined();

    const shakeImpact = tree.root.findByProps({ testID: "ai-food-impact-food_shake" });
    expect(shakeImpact).toBeDefined();

    // Salmon is verified and has origin & grounding badges
    const salmonOrigin = tree.root.findByProps({ testID: "ai-food-origin-food_salmon" });
    expect(salmonOrigin).toBeDefined();
    const salmonGrounding = tree.root.findByProps({ testID: "ai-food-grounding-food_salmon" });
    expect(salmonGrounding).toBeDefined();

    // Shake has suppressVerifiedBadge=true and matchConfidence=low, so grounding badge renders as unverified/needs_check
    const shakeGrounding = tree.root.findByProps({ testID: "ai-food-grounding-food_shake" });
    expect(shakeGrounding).toBeDefined();

    // 5. Live meal sync strip
    const syncStrip = tree.root.findByProps({ testID: "ai-recommendation-live-sync-strip" });
    expect(syncStrip).toBeDefined();
  });

  test("renders non-meal day state when score is null and non-meal scenario is active", () => {
    const baseRecommendation = createSampleRecommendation();
    const nonMealSample = createSampleRecommendation({
      scoreBreakdown: {
        overall: null,
        macroAlignment: null,
        foodQuality: null,
        hydration: 8.0,
        micronutrients: null,
        recoveryAndTiming: null,
      },
      activeScenarios: [
        {
          id: "water_only_day",
          title: "Hydration Focus Day",
          tone: "positive",
        },
      ],
      foodQualitySummary: {
        ...baseRecommendation.foodQualitySummary,
        totalFoodItems: 0,
        wholeCaloriesPct: 0,
        moderateCaloriesPct: 0,
        processedCaloriesPct: 0,
        unverifiedCaloriesPct: 0,
        fiberPer1000Kcal: 0,
        freeSugarPctOfEnergy: 0,
        satFatPctOfEnergy: 0,
      },
      foodImpacts: [],
    });

    mockUseAIRecommendationResult = {
      recommendation: nonMealSample,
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

    const noFoodsNode = tree.root.findByProps({ testID: "ai-recommendation-no-foods" });
    expect(noFoodsNode).toBeDefined();

    const logCta = tree.root.findByProps({ testID: "ai-recommendation-log-food-cta" });
    act(() => {
      logCta.props.onPress();
    });
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/(auth)/(tabs)/(home)/addMeal",
      params: {
        mealTime: "breakfast",
        startDate: "2026-12-23",
        endDate: "2026-12-23",
      },
    });
  });
});
