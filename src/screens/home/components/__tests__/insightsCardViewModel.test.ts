import type {
  AIRecommendation,
  UnifiedAdvisorSelection,
} from "@/src/utils/aiRecommendations";
import type { TFunction } from "i18next";
import {
  buildUnderloggedBannerModel,
  resolveAdvisorStatusBadge,
} from "../insightsCardViewModel";

const asTranslate = (
  translate: (key: string, params?: Record<string, unknown>) => string,
): TFunction => translate as unknown as TFunction;

const translate = asTranslate((key, params) =>
  params ? `${key}:${JSON.stringify(params)}` : key,
);

const makeUnified = (
  overrides: Partial<UnifiedAdvisorSelection> = {},
): UnifiedAdvisorSelection =>
  ({
    isUnifiedContractValid: true,
    downgradedToUnverified: false,
    downgradeReason: null,
    consumerScope: "home_insights_card",
    timeBindingApplied: true,
    evaluationScope: "full_day",
    groundingStatus: "verified",
    timeBasis: "explicit_timezone",
    budgetState: "within_budget",
    targetsConfigured: true,
    signalCounts: {
      critical: 0,
      caution: 0,
      info: 0,
      dataGaps: 0,
      unverified: 0,
    },
    dataGapsSummary: null,
    sourceBasisCaveats: [],
    suppressedCaveats: [],
    appliedPrecedenceOrder: [],
    stateFlags: null,
    rulesetVersion: null,
    ...overrides,
  });

const makeRec = (
  overrides: Partial<AIRecommendation> = {},
): AIRecommendation =>
  ({
    scoreBreakdown: { overall: undefined },
    activeScenarios: [],
    suggestions: "Balanced day",
    inputsActiveCount: 3,
    ...overrides,
  }) as unknown as AIRecommendation;

describe("insightsCardViewModel", () => {
  it("prioritizes numeric score badge over scenario/scope badges", () => {
    const badge = resolveAdvisorStatusBadge({
      recommendation: makeRec({ scoreBreakdown: { overall: 86 } as AIRecommendation["scoreBreakdown"] }),
      unifiedAdvisorState: makeUnified(),
      t: translate,
      language: "en",
    });
    expect(badge).toEqual({
      tone: "emerald",
      label: 'aiRecommendation.homeCard.scoreLabel:{"score":86}',
      tabular: true,
    });
  });

  it("returns unverified and time-unverified badges in priority order", () => {
    const unverified = resolveAdvisorStatusBadge({
      recommendation: makeRec(),
      unifiedAdvisorState: makeUnified({ downgradedToUnverified: true }),
      t: asTranslate(() => "Pending review"),
      language: "en",
    });
    expect(unverified?.testID).toBe("home-ai-unverified-badge");
    expect(unverified?.tone).toBe("slate");

    const timeUnverified = resolveAdvisorStatusBadge({
      recommendation: makeRec(),
      unifiedAdvisorState: makeUnified({ timeBindingApplied: false }),
      t: asTranslate(() => "Time unverified"),
      language: "en",
    });
    expect(timeUnverified?.testID).toBe("home-ai-time-unverified-badge");
    expect(timeUnverified?.tone).toBe("slate");
  });

  it("maps non-meal scenarios cleanly via declarative table", () => {
    for (const id of [
      "water_only_day",
      "supplements_only_day",
      "recovery_only_day",
      "non_meal_partial_day",
    ]) {
      const badge = resolveAdvisorStatusBadge({
        recommendation: makeRec({
          activeScenarios: [{ id }] as AIRecommendation["activeScenarios"],
        }),
        unifiedAdvisorState: makeUnified(),
        t: asTranslate(() => `label-${id}`),
        language: "en",
      });
      expect(badge).toEqual({
        testID: "home-ai-non-meal-badge",
        tone: "sky",
        label: `label-${id}`,
      });
    }
  });

  it("falls back to partial_day / day_plan badge or null when no recommendation", () => {
    expect(
      resolveAdvisorStatusBadge({
        recommendation: null,
        unifiedAdvisorState: makeUnified(),
        t: translate,
      }),
    ).toBeNull();

    expect(
      resolveAdvisorStatusBadge({
        recommendation: makeRec(),
        unifiedAdvisorState: makeUnified({ evaluationScope: "partial_day" }),
        t: asTranslate(() => "Partial day"),
        language: "en",
      }),
    ).toEqual({ tone: "emerald_soft", label: "Partial day" });
  });

  it("suppresses underlogged banner when cap banner suppressed or not flagged", () => {
    expect(
      buildUnderloggedBannerModel({
        dayLog: { date: "2026-12-20", calories: 500 } as never,
        targetCalories: 2000,
        flagged: true,
        suppressCapBanner: true,
      }),
    ).toBeNull();

    expect(
      buildUnderloggedBannerModel({
        dayLog: { date: "2026-12-20", calories: 499.6 } as never,
        targetCalories: 2000.4,
        flagged: true,
        suppressCapBanner: false,
      }),
    ).toEqual({ calories: 500, target: 2000 });
  });
});
