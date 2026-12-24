import {
  buildRecommendationCardModel,
  RECOMMENDATION_ALERT_PRIORITY,
  RECOMMENDATION_INLINE_STATE_META,
  resolveRecommendationViewKind,
  type AiRecommendationHookState,
} from "../recommendationViewModel";
import type { AiDegradationKind } from "../aiRecommendationTypes";

const baseState = (
  degradationKind: AiDegradationKind,
  withModels = true,
): AiRecommendationHookState => ({
  statusModel: {
    kind: degradationKind === "loading" ? "loading" : "ready",
    degradationKind,
    loadingLabel: "Loading",
    errorLabel: "Error",
    retryLabel: "Retry",
    emptyTitle: "Empty",
    emptyBody: "No data",
    disabledTitle: "Disabled",
    disabledBody: "Off",
    partialNotice: "Partial",
    isPartial: degradationKind === "partial",
  },
  compactModel: withModels ? ({} as AiRecommendationHookState["compactModel"]) : null,
  headerModel: withModels ? ({} as AiRecommendationHookState["headerModel"]) : null,
  overviewModel: withModels ? ({} as AiRecommendationHookState["overviewModel"]) : null,
  pillarsModel: withModels ? ({} as AiRecommendationHookState["pillarsModel"]) : null,
  targetsModel: { title: "Targets", tiles: [] },
  recommendationsModel: withModels
    ? ({} as AiRecommendationHookState["recommendationsModel"])
    : null,
  foodQualityModel: withModels ? ({} as AiRecommendationHookState["foodQualityModel"]) : null,
  liveSyncModel: null,
  historyModel: withModels ? ({} as AiRecommendationHookState["historyModel"]) : null,
  actionsModel: {
    onRefetch: jest.fn(),
    onOpenCompact: jest.fn(),
    onOpenLogMeal: jest.fn(),
    onOpenContextBadge: jest.fn(),
  },
});

describe("recommendationViewModel contract", () => {
  it.each([
    ["loading", true, false, "loading"],
    ["disabled", true, false, "disabled"],
    ["timeout", true, false, "error"],
    ["network-error", true, false, "error"],
    ["empty", true, false, "empty"],
    ["ready", false, false, "empty"],
    ["ready", true, true, "compact"],
    ["ready", true, false, "report"],
    ["partial", true, false, "report"],
  ] as const)(
    "resolves %s (models=%s, compact=%s) to %s",
    (kind, withModels, compact, expected) => {
      const state = baseState(kind, withModels);
      expect(resolveRecommendationViewKind(state, compact)).toBe(expected);
      expect(buildRecommendationCardModel(state, compact).kind).toBe(expected);
    },
  );

  it("keeps declarative priority order and inline card metadata consistent", () => {
    expect(RECOMMENDATION_ALERT_PRIORITY.disabled).toBeLessThan(
      RECOMMENDATION_ALERT_PRIORITY.loading,
    );
    expect(RECOMMENDATION_ALERT_PRIORITY.timeout).toBeLessThan(
      RECOMMENDATION_ALERT_PRIORITY.empty,
    );
    expect(RECOMMENDATION_ALERT_PRIORITY.partial).toBeLessThan(
      RECOMMENDATION_ALERT_PRIORITY.ready,
    );
    expect(RECOMMENDATION_INLINE_STATE_META.disabled.testID).toBe(
      "ai-recommendation-disabled",
    );
    expect(RECOMMENDATION_INLINE_STATE_META.empty.actionTestID).toBe(
      "ai-recommendation-empty-refresh",
    );
  });
});
