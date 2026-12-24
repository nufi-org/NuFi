import React from "react";
import { Text } from "react-native";
import TestRenderer, { act } from "react-test-renderer";
import type { InsightsCardViewModel } from "../insightsCardViewModel";
import HomeNutritionInsightsCard from "../HomeNutritionInsightsCard";

const mockUseHomeNutritionInsightsModel = jest.fn();

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("@expo/vector-icons", () => ({ Ionicons: "Ionicons" }));

jest.mock("../useHomeNutritionInsightsModel", () => ({
  useHomeNutritionInsightsModel: (...args: unknown[]) =>
    mockUseHomeNutritionInsightsModel(...args),
}));

const makeModel = (): InsightsCardViewModel => ({
  chevronName: "chevron-forward",
  underloggedBanner: { calories: 500, target: 2000 },
  advisorBadge: {
    testID: "home-ai-unverified-badge",
    tone: "slate",
    label: "aiRecommendation.ui.fallbackNeutralLabel",
  },
  advisorSubtitle: "aiRecommendation.homeCard.emptyHint",
  aiSignalsCount: 2,
  adherenceText: "nutritionSystem.dashboard.adherenceSummary",
  unlockedText: "nutritionSystem.capabilities.progressCount",
  onPressAiRecommendation: jest.fn(),
  onPressMicronutrients: jest.fn(),
  onPressNutritionSystem: jest.fn(),
});

describe("HomeNutritionInsightsCard characterization", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseHomeNutritionInsightsModel.mockReturnValue(makeModel());
  });

  it("renders localized copy and routes each insight entry through its model action", () => {
    const model = makeModel();
    mockUseHomeNutritionInsightsModel.mockReturnValue(model);
    let tree!: TestRenderer.ReactTestRenderer;
    act(() => {
      tree = TestRenderer.create(
        <HomeNutritionInsightsCard startDate="2026-12-23" />,
      );
    });

    expect(mockUseHomeNutritionInsightsModel).toHaveBeenCalledWith(
      "2026-12-23",
    );
    const renderedCopy = tree.root
      .findAllByType(Text)
      .map((node) => node.props.children)
      .flat()
      .filter((value): value is string => typeof value === "string");
    expect(renderedCopy).toEqual(
      expect.arrayContaining([
        "nutritionSystem.micros.hub.underloggedDayTitle",
        "nutritionSystem.micros.hub.homeUnderloggedBody",
        "aiRecommendation.title",
        "aiRecommendation.homeCard.emptyHint",
        "aiRecommendation.homeCard.inputsActive",
        "aiRecommendation.homeCard.openCta",
        "nutritionSystem.micros.hub.homeEntryTitle",
        "nutritionSystem.micros.hub.homeEntrySubtitle",
        "nutritionSystem.micros.hub.homeEntryCta",
        "nutritionSystem.dashboard.adherenceSummary",
        "nutritionSystem.capabilities.progressCount",
      ]),
    );

    act(() => {
      tree.root.findByProps({ testID: "home-ai-recommendation-entry" }).props
        .onPress();
      tree.root.findByProps({ testID: "home-micronutrients-entry" }).props
        .onPress();
      tree.root.findByProps({ testID: "home-insights-plan-row" }).props
        .onPress();
    });
    expect(model.onPressAiRecommendation).toHaveBeenCalledTimes(1);
    expect(model.onPressMicronutrients).toHaveBeenCalledTimes(1);
    expect(model.onPressNutritionSystem).toHaveBeenCalledTimes(1);
  });
});
