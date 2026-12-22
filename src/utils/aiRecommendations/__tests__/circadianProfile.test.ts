import i18n from "@/src/i18n";
import { MealTime, type Food } from "@/src/screens/home/types";
import {
  analyzeMicronutrients,
  computeIntegratedNutritionPlan,
  createDefaultNutritionSystemState,
  createEmptyMealsByTime,
} from "@/src/utils/nutritionSystem";
import {
  evaluateRelativeDayPosition,
  generateStructuredAIRecommendation,
  isHourInPersonalDinnerBuffer,
  isHourPastPersonalCaffeineCutoff,
  isLocalTimePastFirstMealThreshold,
  localizeAIRecommendation,
  resolveCircadianSchedule,
  resolveVerifiedTimeContext,
} from "@/src/utils/aiRecommendations";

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

const makeFood = (overrides: Partial<Food> = {}): Food => ({
  id: "food-1",
  name: "Grilled Chicken Bowl",
  name_en: "Grilled Chicken Bowl",
  name_ar: "طبق دجاج مشوي",
  foodName: "Grilled Chicken Bowl",
  food_code: "1",
  category_description: "",
  main_food_description: "Grilled Chicken Bowl",
  highResImage: "",
  imageName: "",
  lowResImage: "",
  category_id: 1,
  multiplier: 1,
  energy: 750,
  protein: 45,
  carbohydrate: 65,
  total_fat: 25,
  fatty_acids: 5,
  cholesterol: 90,
  sugars_total: 4,
  fiber_total: 6,
  sodium: 450,
  potassium: 500,
  calcium: 60,
  iron: 2,
  magnesium: 45,
  phosphorus: 220,
  selenium: 25,
  zinc: 2,
  vitamin_a: 0,
  vitamin_b_12: 0.4,
  vitamin_c: 0,
  vitamin_d: 0,
  vitamin_e: 1,
  vitamin_k: 0,
  water: 100,
  caffeine: 0,
  alcohol: 0,
  wweia_category_number: 11,
  ...overrides,
});

const buildRecInput = (params: {
  date: string;
  now: Date;
  timezone: string;
  meals: Record<MealTime, Food[]>;
  waterMl?: number;
  profileOverrides?: Partial<
    ReturnType<typeof createDefaultNutritionSystemState>["profile"]
  >;
  mealTimingNotes?: string;
}) => {
  const nutritionState = createDefaultNutritionSystemState();
  nutritionState.profile = {
    ...nutritionState.profile,
    sex: "male",
    age: 30,
    heightCm: 175,
    weightKg: 75,
    goal: "maintain",
    dailyWaterTargetMl: 2500,
    ...params.profileOverrides,
  };
  if (params.mealTimingNotes) {
    nutritionState.weeklySchedule.friday.executionLog.mealTimingNotes =
      params.mealTimingNotes;
  }
  const nutritionPlan = computeIntegratedNutritionPlan(nutritionState);
  const micronutrientAnalysis = analyzeMicronutrients({
    state: nutritionState,
    isoDate: params.date,
    appSignals: { todayWaterMl: params.waterMl ?? 1500, dailyLogs: [] },
  });

  return {
    date: params.date,
    now: params.now,
    timezone: params.timezone,
    meals: params.meals,
    waterMl: params.waterMl ?? 1500,
    foodHistory: [],
    nutritionState,
    nutritionPlan,
    micronutrientAnalysis,
  };
};

describe("circadianProfile & timezone-aware pacing", () => {
  it("treats 18:00 local time differently across very early, early, standard, late, and very late sleeper nations", () => {
    const za = resolveCircadianSchedule({ timezone: "Africa/Johannesburg" });
    const nz = resolveCircadianSchedule({ timezone: "Pacific/Auckland" });
    const us = resolveCircadianSchedule({ timezone: "America/New_York" });
    const ae = resolveCircadianSchedule({ timezone: "Asia/Dubai" });
    const eg = resolveCircadianSchedule({ timezone: "Africa/Cairo" });
    const sa = resolveCircadianSchedule({ timezone: "Asia/Riyadh" });
    const es = resolveCircadianSchedule({ timezone: "Europe/Madrid" });

    expect(za.tier).toBe("very_early");
    expect(nz.tier).toBe("early");
    expect(us.tier).toBe("standard");
    expect(ae.tier).toBe("late");
    expect(eg.tier).toBe("very_late");
    expect(sa.tier).toBe("very_late");
    expect(es.tier).toBe("very_late");

    const za18 = evaluateRelativeDayPosition(18, za);
    const nz18 = evaluateRelativeDayPosition(18, nz);
    const us18 = evaluateRelativeDayPosition(18, us);
    const ae18 = evaluateRelativeDayPosition(18, ae);
    const eg18 = evaluateRelativeDayPosition(18, eg);

    // At 18:00 local time, South Africa is already in evening, while Egypt still has ~7h left!
    expect(za18.timeOfDayPhase).toBe("evening");
    expect(za18.remainingDayFraction).toBeLessThan(0.25);

    expect(nz18.hoursUntilBedtime).toBeGreaterThan(za18.hoursUntilBedtime);
    expect(us18.hoursUntilBedtime).toBeGreaterThan(nz18.hoursUntilBedtime);
    expect(ae18.hoursUntilBedtime).toBeGreaterThan(us18.hoursUntilBedtime);
    expect(eg18.hoursUntilBedtime).toBeGreaterThan(ae18.hoursUntilBedtime);

    expect(eg18.timeOfDayPhase).toBe("afternoon");
    expect(eg18.hoursUntilBedtime).toBe(7);
    expect(eg18.remainingDayFraction).toBeGreaterThan(0.4);
  });

  it("distinguishes 20:00 local time in Cairo (still afternoon, 5h before bed) vs New York (evening, 3h before bed)", () => {
    // 2026-12-18 (winter: Cairo UTC+2, New York UTC-5)
    const cairoCtx = resolveVerifiedTimeContext({
      targetDateIso: "2026-12-18",
      now: new Date("2026-12-18T18:00:00Z"), // 20:00 local in Cairo
      timezone: "Africa/Cairo",
    });
    const nyCtx = resolveVerifiedTimeContext({
      targetDateIso: "2026-12-18",
      now: new Date("2026-12-19T01:00:00Z"), // 20:00 local in New York
      timezone: "America/New_York",
    });

    expect(cairoCtx.localTime).toBe("20:00");
    expect(nyCtx.localTime).toBe("20:00");
    expect(cairoCtx.timeOfDayPhase).toBe("afternoon");
    expect(cairoCtx.hoursUntilBedtime).toBe(5);
    expect(nyCtx.timeOfDayPhase).toBe("evening");
    expect(nyCtx.hoursUntilBedtime).toBe(3);
  });

  it("scales caffeine cutoff, dinner buffer, and late-first-meal thresholds relative to personal bedtime/wake time", () => {
    const eg = resolveCircadianSchedule({ timezone: "Africa/Cairo" }); // 08:30–01:00
    const us = resolveCircadianSchedule({ timezone: "America/New_York" }); // 07:00–23:00
    const za = resolveCircadianSchedule({ timezone: "Africa/Johannesburg" }); // 05:45–21:45

    // 17:00 is past caffeine cutoff in US (cutoff 16:00) and ZA (14:45), NOT in Egypt (18:00)
    expect(isHourPastPersonalCaffeineCutoff(17, us)).toBe(true);
    expect(isHourPastPersonalCaffeineCutoff(17, za)).toBe(true);
    expect(isHourPastPersonalCaffeineCutoff(17, eg)).toBe(false);

    // 20:00 is inside dinner buffer in US (19:00+) and ZA (17:45+), NOT in Egypt (21:00+)
    expect(isHourInPersonalDinnerBuffer(20, us)).toBe(true);
    expect(isHourInPersonalDinnerBuffer(20, za)).toBe(true);
    expect(isHourInPersonalDinnerBuffer(20, eg)).toBe(false);

    // 12:00 first meal is late for US (11:30+) and ZA (10:15+), NOT for Egypt (13:00+)
    expect(isLocalTimePastFirstMealThreshold("12:00", us)).toBe(true);
    expect(isLocalTimePastFirstMealThreshold("12:00", za)).toBe(true);
    expect(isLocalTimePastFirstMealThreshold("12:00", eg)).toBe(false);
  });

  it("supports explicit profile wake/bedtime overrides and Arabic/English notes", () => {
    // Early bird living in Cairo overrides Cairo's late norm
    const earlyBirdInCairo = resolveCircadianSchedule({
      timezone: "Africa/Cairo",
      usualWakeTime: "05:00",
      usualBedtime: "21:00",
    });
    expect(earlyBirdInCairo.source).toBe("user_schedule");
    expect(earlyBirdInCairo.tier).toBe("very_early");
    expect(evaluateRelativeDayPosition(18, earlyBirdInCairo).timeOfDayPhase).toBe(
      "evening",
    );

    // Arabic free-text note override
    const arNote = resolveCircadianSchedule({
      timezone: "America/New_York",
      scheduleNotesText: "انام الساعة 2 صباحا واصحى 10",
    });
    expect(arNote.source).toBe("user_schedule");
    expect(arNote.bedLocalTime).toBe("02:00");
    expect(arNote.wakeLocalTime).toBe("10:00");
    expect(evaluateRelativeDayPosition(18, arNote).timeOfDayPhase).toBe("midday");
  });

  it("produces culturally accurate front-loaded vs evening pacing and localized Arabic/English bedtime details", () => {
    const buildFrontMeals = (t1: string, t2: string) => {
      const m = createEmptyMealsByTime<Food>();
      m[MealTime.Breakfast] = [
        makeFood({ id: "m1", energy: 950, protein: 55, loggedAt: t1 }),
      ];
      m[MealTime.Lunch] = [
        makeFood({ id: "m2", energy: 950, protein: 55, loggedAt: t2 }),
      ];
      return m;
    };

    // At 18:00 local time:
    // - Egypt (08:30–01:00) still has 7h until bed -> front_loaded with ~7h before ~01:00
    // - South Africa (05:45–21:45) is already in evening (3.8h left) -> NOT front_loaded
    const egRec = generateStructuredAIRecommendation(
      buildRecInput({
        date: "2026-12-18",
        now: new Date("2026-12-18T16:00:00Z"), // 18:00 Cairo (UTC+2)
        timezone: "Africa/Cairo",
        meals: buildFrontMeals("2026-12-18T10:00:00Z", "2026-12-18T15:30:00Z"),
      }),
      "ar",
    );
    const zaRec = generateStructuredAIRecommendation(
      buildRecInput({
        date: "2026-12-18",
        now: new Date("2026-12-18T16:00:00Z"), // 18:00 Johannesburg (UTC+2)
        timezone: "Africa/Johannesburg",
        meals: buildFrontMeals("2026-12-18T08:00:00Z", "2026-12-18T15:30:00Z"),
      }),
      "en",
    );

    expect(egRec.dailyContext.mealTimeline.pacingStatus).toBe("front_loaded");
    expect(egRec.dailyContext.circadianSchedule?.tier).toBe("very_late");
    expect(egRec.dailyContext.hoursUntilBedtime).toBe(7);

    expect(zaRec.dailyContext.circadianSchedule?.tier).toBe("very_early");
    expect(zaRec.dailyContext.mealTimeline.pacingStatus).not.toBe("front_loaded");

    const tAr = i18n.getFixedT("ar");
    const locAr = localizeAIRecommendation(
      egRec,
      (k, p) => (p ? String(tAr(k, p)) : String(tAr(k))),
      "ar",
    );
    expect(locAr.sequenceFact).not.toMatch(/\{\{.*?\}\}|aiRecommendation\./);
    expect(locAr.sequenceFact).toContain("01:00");
    expect(locAr.sequenceFact).toContain("7");

    // Also verify English front-loaded recommendation interpolation
    const tEn = i18n.getFixedT("en");
    const locEn = localizeAIRecommendation(
      egRec,
      (k, p) => (p ? String(tEn(k, p)) : String(tEn(k))),
      "en",
    );
    const frontRecEn = locEn.recommendations.find(
      (r) => r.id === "budget_front_loaded",
    );
    expect(frontRecEn?.title).toContain("7h");
    expect(frontRecEn?.body).toContain("01:00");
    expect(frontRecEn?.body).not.toMatch(/\{\{.*?\}\}/);

    // Night shift suppresses front-loaded solar warning
    const nightShiftRec = generateStructuredAIRecommendation(
      buildRecInput({
        date: "2026-12-18",
        now: new Date("2026-12-18T16:00:00Z"),
        timezone: "Africa/Cairo",
        meals: buildFrontMeals("2026-12-18T10:00:00Z", "2026-12-18T15:30:00Z"),
        mealTimingNotes: "night shift schedule this week",
      }),
      "en",
    );
    expect(nightShiftRec.dailyContext.circadianSchedule?.source).toBe("night_shift");
    expect(nightShiftRec.dailyContext.mealTimeline.pacingStatus).not.toBe("front_loaded");
  });
});
