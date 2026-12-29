import { MealTime } from "@/src/screens/home/types";
import {
  buildDeterministicAdvisorFallback,
  evaluateRelativeDayPosition,
  formatDecimalHourHHMM,
  generateStructuredAIRecommendation,
  isHourInPersonalDinnerBuffer,
  isHourPastPersonalCaffeineCutoff,
  isLocalTimePastFirstMealThreshold,
  localizeAIRecommendation,
  parseHHMMToDecimalHour,
  REF_FAO_WHO,
  resolveCircadianSchedule,
  resolveLocalizedText,
  scrubUnresolvedPlaceholders,
  type TranslateFn,
} from "@/src/utils/aiRecommendations";
import {
  buildTestRecommendationInput,
  makeFixedTranslator,
} from "../__fixtures__/testFixtures";

jest.mock("@react-native-async-storage/async-storage", () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("@/src/storage", () => {
  const store = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn((key: string) => store.get(key)),
      setItem: jest.fn((key: string, value: string) => {
        store.set(key, value);
      }),
      removeItem: jest.fn((key: string) => {
        store.delete(key);
      }),
    },
  };
});

describe("circadianProfile characterization", () => {
  it.each([
    ["00:00", 0],
    ["08:30", 8.5],
    ["23:59", 23 + 59 / 60],
    [" 7:15 ", 7.25],
  ])("parses valid HH:MM %s", (raw, expected) => {
    const parsed = parseHHMMToDecimalHour(raw);
    expect(parsed).not.toBeNull();
    expect(parsed as number).toBeCloseTo(expected, 5);
  });

  it.each(["24:00", "12:60", "-1:00", "abc", "", null, undefined, "8:5"])(
    "rejects invalid HH:MM %p",
    (raw) => {
      expect(parseHHMMToDecimalHour(raw)).toBeNull();
    },
  );

  it.each([
    [-1, "23:00"],
    [0, "00:00"],
    [24, "00:00"],
    [25.5, "01:30"],
    [47.75, "23:45"],
    [23.999, "00:00"],
  ])("formats decimal hour %d with 24h rollover to %s", (hour, expected) => {
    expect(formatDecimalHourHHMM(hour)).toBe(expected);
  });

  it.each([
    { timezone: undefined, source: "default_standard", tier: "standard", wakeLocalTime: "07:00", bedLocalTime: "23:00" },
    { timezone: "UTC", source: "default_standard", tier: "standard", wakeLocalTime: "07:00", bedLocalTime: "23:00" },
    { timezone: "Africa/Cairo", source: "timezone_norm", tier: "very_late", wakeLocalTime: "08:30", bedLocalTime: "01:00" },
    { timezone: "America/Argentina/Salta", source: "timezone_norm", tier: "very_late", wakeLocalTime: "08:30", bedLocalTime: "01:00" },
    { timezone: "Europe/Rome", source: "timezone_norm", tier: "late", wakeLocalTime: "08:00", bedLocalTime: "00:15" },
    { timezone: "Australia/Sydney", source: "timezone_norm", tier: "early", wakeLocalTime: "06:30", bedLocalTime: "22:30" },
    { timezone: "Africa/Johannesburg", source: "timezone_norm", tier: "very_early", wakeLocalTime: "05:45", bedLocalTime: "21:45" },
  ])(
    "resolves timezone $timezone to $source/$tier",
    ({ timezone, source, tier, wakeLocalTime, bedLocalTime }) => {
      const schedule = resolveCircadianSchedule({ timezone });
      expect(schedule.source).toBe(source);
      expect(schedule.tier).toBe(tier);
      expect(schedule.wakeLocalTime).toBe(wakeLocalTime);
      expect(schedule.bedLocalTime).toBe(bedLocalTime);
    },
  );

  it("handles night shift override and preserves explicit wake/bed hours", () => {
    const schedule = resolveCircadianSchedule({
      timezone: "Africa/Cairo",
      usualWakeTime: "16:00",
      usualBedtime: "08:00",
      nightShift: true,
    });
    expect(schedule.source).toBe("night_shift");
    expect(schedule.tier).toBe("standard");
    expect(schedule.wakeLocalTime).toBe("16:00");
    expect(schedule.bedLocalTime).toBe("08:00");
    expect(schedule.wakingSpanHours).toBe(16);
  });

  it("parses bilingual EN/AR schedule notes and respects negations", () => {
    const arSchedule = resolveCircadianSchedule({
      scheduleNotesText: "انام الساعة 2 ص واصحى 10 ص",
    });
    expect(arSchedule.source).toBe("user_schedule");
    expect(arSchedule.bedLocalTime).toBe("02:00");
    expect(arSchedule.wakeLocalTime).toBe("10:00");
    expect(arSchedule.tier).toBe("very_late");

    const bareNight = resolveCircadianSchedule({
      scheduleNotesText: "go to bed at 11",
    });
    expect(bareNight.bedLocalTime).toBe("23:00");
    expect(bareNight.wakeLocalTime).toBe("07:00");

    const negated = resolveCircadianSchedule({
      scheduleNotesText: "I am not a night owl and definitely not an early bird",
    });
    expect(negated.source).toBe("default_standard");
    expect(negated.tier).toBe("standard");

    const hintOnly = resolveCircadianSchedule({
      scheduleNotesText: "very early sleeper",
    });
    expect(hintOnly.source).toBe("user_schedule");
    expect(hintOnly.tier).toBe("very_early");
  });

  it("clamps nonsensical spans and evaluates midnight-crossing day positions", () => {
    const clamped = resolveCircadianSchedule({
      usualWakeTime: "08:00",
      usualBedtime: "08:00",
    });
    expect(clamped.wakingSpanHours).toBe(16);

    const cairo = resolveCircadianSchedule({ timezone: "Africa/Cairo" });
    expect(evaluateRelativeDayPosition(7.0, cairo)).toMatchObject({
      isPreWake: true,
      isSleepWindow: false,
      dayProgress: 0,
      remainingDayFraction: 1,
      timeOfDayPhase: "morning",
    });
    expect(evaluateRelativeDayPosition(3.0, cairo)).toMatchObject({
      isPreWake: false,
      isSleepWindow: true,
      dayProgress: 1,
      remainingDayFraction: 0,
      hoursUntilBedtime: 0,
      isDinnerBufferOrLater: true,
      isPastCaffeineCutoff: true,
    });
    expect(evaluateRelativeDayPosition(23.5, cairo)).toMatchObject({
      isSleepWindow: false,
      isDinnerBufferOrLater: true,
      isPastCaffeineCutoff: true,
      timeOfDayPhase: "evening",
    });
    expect(isHourInPersonalDinnerBuffer(19.0, cairo)).toBe(false);
    expect(isHourInPersonalDinnerBuffer(21.5, cairo)).toBe(true);
    expect(isHourPastPersonalCaffeineCutoff(17.5, cairo)).toBe(false);
    expect(isHourPastPersonalCaffeineCutoff(18.5, cairo)).toBe(true);
    expect(isLocalTimePastFirstMealThreshold("12:30", cairo)).toBe(false);
    expect(isLocalTimePastFirstMealThreshold("13:15", cairo)).toBe(true);
    expect(isLocalTimePastFirstMealThreshold("invalid", cairo)).toBe(false);
  });
});

describe("aiRecommendations facade characterization", () => {
  it("builds deterministic fallback consistently for opening day and partial day", () => {
    const opening = buildDeterministicAdvisorFallback({
      date: "2026-12-18",
      loggedMealsCount: 0,
      language: "en",
    });
    expect(opening.evaluationScope).toBe("day_plan");
    expect(opening.dailyContext.verdictMode).toBe("opening_plan");
    expect(opening.dailyContext.timeBindingApplied).toBe(false);
    expect(opening.dailyContext.timeBasis).toBe("time_unverified");
    expect(opening.dailyContext.budgetState).toBe("unconfigured");
    expect(opening.dailyContext.remainingBudgetRatio).toBeNull();
    expect(opening.dailyContext.dataGapsSummary).toEqual(
      opening.diagnostics.dataGapsSummary,
    );
    expect(opening.dailyContext.sourceBasisCaveats).toEqual(
      opening.diagnostics.sourceBasisCaveats,
    );
    expect(opening.dailyContext.signalCounts).toEqual(
      opening.diagnostics.signalCounts,
    );
    expect(opening.comments).not.toMatch(/\{\{.*?\}\}/);

    const partialAr = buildDeterministicAdvisorFallback({
      date: "2026-12-18",
      loggedMealsCount: 2,
      timeBindingApplied: true,
      timeBasis: "local_clock",
      targetsConfigured: true,
      budgetState: "over_budget",
      remainingBudgetRatio: -0.1,
      failureReason: "lookup_unavailable",
      language: "ar",
    });
    expect(partialAr.evaluationScope).toBe("partial_day");
    expect(partialAr.dailyContext.verdictMode).toBe("provisional");
    expect(partialAr.dailyContext.appliedPrecedenceOrder).toContain(
      "over_budget_goal_guardrails",
    );
    expect(partialAr.diagnostics.lookupFailureCount).toBe(2);
    expect(partialAr.dailyContext.dataGapsSummary.missingTimestampCount).toBe(0);
    expect(partialAr.dailyContext.sourceBasisCaveats[0].noteKey).toBe(
      "aiRecommendation.ui.degradedLookupNotice",
    );
    expect(partialAr.comments).not.toMatch(/\{\{.*?\}\}/);
    expect(partialAr.sequenceFact).toContain("2");
  });

  it("scrubs unresolved {{placeholder}} tokens at the source in EN and AR", () => {
    const partialTemplate: TranslateFn = () => "Target {{kcal}} kcal today, {{unit}}.";
    expect(resolveLocalizedText({ key: "custom.partial" }, partialTemplate, "en")).toBe(
      "Target kcal today,.",
    );
    expect(scrubUnresolvedPlaceholders("{{onlyMissing}}", "en")).toBe("Pending review");
    expect(scrubUnresolvedPlaceholders("{{onlyMissing}}", "ar")).toBe("قيد المراجعة");
    expect(scrubUnresolvedPlaceholders("Clean text 25g", "en")).toBe("Clean text 25g");

    const tEn = makeFixedTranslator("en");
    const resolved = resolveLocalizedText(
      {
        key: "aiRecommendation.recommendations.microGap.title",
        params: { nutrientKey: "nutrition.micro.iron", pct: 40 },
      },
      tEn,
      "en",
    );
    expect(resolved).not.toMatch(/\{\{.*?\}\}|aiRecommendation\./);
    expect(resolved.length).toBeGreaterThan(0);
    expect(resolveLocalizedText({ key: "aiRecommendation.doesNotExist.xyz" }, tEn, "en")).toBe(
      "Pending review",
    );
  });

  it("localizes EN/AR output and isolates unverified_lookup citations", () => {
    const structured = generateStructuredAIRecommendation(
      buildTestRecommendationInput({
        now: new Date("2026-12-18T10:00:00"),
        waterMl: 800,
        timezone: "Africa/Cairo",
        timeVerified: true,
      }),
      "en",
    );
    structured.foodImpacts.push({
      id: "unv-1",
      name: "Mystery Bar",
      name_en: "Mystery Bar",
      name_ar: "لوح غير معروف",
      mealTime: MealTime.Snack,
      qualityTier: "unverified",
      impactTone: "neutral",
      lookupStatus: "unverified_lookup",
      groundingStatus: "unverified",
      novaGroup: null,
      lookupSource: "none",
      sourceType: "unverified",
      matchConfidence: "low",
      nutrientSourceType: "unknown",
      nutrientMatchConfidence: "low",
      lookupNoteRef: { key: "aiRecommendation.lookup.unverifiedLimitNote" },
      cookingAndNutrientNoteRefs: [],
      positiveHighlightRefs: [],
      nutrients: {
        calories: 200.4,
        protein: 5.2,
        carbs: 25.1,
        fat: 8.9,
        fiber: 1.24,
        sugars: 12.66,
        sodiumMg: 180.7,
        saturatedFat: 3.44,
        transFat: 0,
        potassiumMg: 0,
        ironMg: 0,
        calciumMg: 0,
        vitaminCMg: 0,
        vitaminDMcg: 0,
        caffeineMg: 0,
        alcoholG: 0,
        omega3G: 0,
      },
      qualityReasons: [],
      personalImpact: { key: "aiRecommendation.lookup.unverifiedLimitNote" },
      referenceCitation: REF_FAO_WHO,
    });

    const localizedEn = localizeAIRecommendation(structured, makeFixedTranslator("en"), "en");
    const localizedAr = localizeAIRecommendation(structured, makeFixedTranslator("ar"), "ar");

    expect(localizedEn.comments).not.toMatch(/\{\{.*?\}\}/);
    expect(localizedAr.comments).not.toMatch(/\{\{.*?\}\}/);
    expect(localizedEn.foodImpacts[0].name).toBe("Mystery Bar");
    expect(localizedAr.foodImpacts[0].name).toBe("لوح غير معروف");
    expect(localizedEn.foodImpacts[0].referenceCitation).toBeNull();
    expect(localizedAr.foodImpacts[0].referenceCitation).toBeNull();
    expect(localizedEn.foodImpacts[0].calories).toBe(200);
    expect(localizedEn.foodImpacts[0].fiber).toBe(1.2);
    expect(localizedEn.foodImpacts[0].sugars).toBe(12.7);
  });

  it("appends sport badge details", () => {
    const structured = generateStructuredAIRecommendation(
      buildTestRecommendationInput({
        now: new Date("2026-12-18T10:00:00"),
        waterMl: 800,
        timezone: "Africa/Cairo",
        timeVerified: true,
      }),
      "en",
    );
    structured.sportContext = {
      ...structured.sportContext,
      discipline: "resistance",
      sportLabel: "Powerlifting",
      targetMuscles: "Back & Legs",
    };
    structured.activeScenarios.push({
      id: "sport_resistance",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.sportStrength" },
    });

    const localizedEn = localizeAIRecommendation(structured, makeFixedTranslator("en"), "en");
    expect(
      localizedEn.activeScenarios.find((s) => s.id === "sport_resistance")?.title,
    ).toContain("Powerlifting · Back & Legs");
  });
});
