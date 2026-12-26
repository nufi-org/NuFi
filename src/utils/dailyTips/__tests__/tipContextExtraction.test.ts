import { createDefaultNutritionSystemState } from "@/src/utils/nutritionSystem";
import {
  extractDailyTipContexts,
  resolveCleanDate,
} from "../tipContextExtraction";
import type { DailyTipsCoachSnapshot, DailyTipsEngineInput } from "../types";

const makeInput = (
  aiRecommendation: DailyTipsEngineInput["aiRecommendation"] = null,
): DailyTipsEngineInput => ({
  date: "2026-12-26",
  now: new Date("2026-12-26T12:00:00Z"),
  nutritionState: createDefaultNutritionSystemState(),
  meals: {},
  aiRecommendation,
});

describe("daily tip context extraction", () => {
  it("uses the unified late-caffeine signal when the advisor contract is valid", () => {
    const snapshot: DailyTipsCoachSnapshot = {
      evaluationScope: "partial_day",
      diagnostics: { groundingStatus: "verified" },
      dailyContext: {
        evaluationScope: "partial_day",
        timeBindingApplied: true,
        timeBasis: "local_clock",
        stateFlags: {
          lateCaffeineFlag: true,
          ramadanFasting: false,
          nightShift: false,
          giRefluxOrIbs: false,
          poorSleep: false,
          lateNightCaveatActive: false,
          isFastingPattern: false,
        },
      },
    };

    expect(
      extractDailyTipContexts(makeInput(snapshot)).evalCtx.lateCaffeine,
    ).toBe(true);
  });

  it("falls back to meal detection for missing or invalid advisor contracts", () => {
    const invalidSnapshot = {
      dailyContext: {
        stateFlags: { lateCaffeineFlag: true },
      },
    } as DailyTipsCoachSnapshot;

    expect(extractDailyTipContexts(makeInput()).evalCtx.lateCaffeine).toBe(
      false,
    );
    expect(
      extractDailyTipContexts(makeInput(invalidSnapshot)).evalCtx.lateCaffeine,
    ).toBe(false);
  });

  it("uses the current local date for malformed input dates and preserves valid date prefixes", () => {
    const now = new Date("2026-12-26T12:00:00Z");

    expect(resolveCleanDate("2026-12-24T09:30:00Z", now)).toBe("2026-12-24");
    expect(resolveCleanDate("not-a-date", now)).toBe("2026-12-26");
  });
});
