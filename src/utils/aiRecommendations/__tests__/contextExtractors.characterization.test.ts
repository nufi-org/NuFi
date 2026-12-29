import {
  buildMealTimeline,
  computeRemainingDayFraction,
  deriveBudgetState,
  deriveMealTimingSignals,
  detectLateCaffeineFromInputs,
  detectTimezoneShifts,
  extractClinicalFlags,
  extractIsoTimezoneOffset,
  formatLocalTimeHHMM,
  getClockPartsInTimezone,
  isValidIanaTimezone,
  resolveAdvisorTimeOfDay,
  resolveEvaluationScope,
  resolveSportContext,
  resolveTimeOfDayPhase,
  resolveVerifiedTimeContext,
  type RawTimelineSlotInput,
} from "../contextExtractors";
import { resolveCircadianSchedule } from "../circadianProfile";
import {
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
} from "@/src/utils/nutritionSystem";
import { MealTime, type Food } from "@/src/screens/home/types";
import type { StandardActivityLevel, Tier2ExerciseIntensity } from "@/src/types/nutritionSystem";

const emptyMeals = (): Record<MealTime, Food[]> => ({
  breakfast: [],
  lunch: [],
  dinner: [],
  snack: [],
  drink: [],
  supplements: [],
  quick_meal: [],
  pre_workout: [],
  post_workout: [],
  meal_4: [],
  meal_5: [],
  meal_6: [],
});

const makeFood = (overrides: Partial<Food> = {}): Food => ({
  id: "f1",
  name: "Test Food",
  foodName: "Test Food",
  food_code: 1,
  category_description: "",
  main_food_description: "Test Food",
  highResImage: "",
  lowResImage: "",
  imageName: "",
  wweia_category_number: 0,
  multiplier: 1,
  alcohol: 0,
  caffeine: 0,
  calcium: 0,
  carbohydrate: 30,
  cholesterol: 0,
  energy: 300,
  fatty_acids: 0,
  fiber_total: 0,
  iron: 0,
  magnesium: 0,
  phosphorus: 0,
  potassium: 0,
  protein: 20,
  selenium: 0,
  sodium: 0,
  sugars_total: 0,
  total_fat: 10,
  vitamin_a: 0,
  vitamin_b_12: 0,
  vitamin_c: 0,
  vitamin_d: 0,
  vitamin_e: 0,
  vitamin_k: 0,
  water: 0,
  zinc: 0,
  ...overrides,
});

const makeSlot = (overrides: Partial<RawTimelineSlotInput> = {}): RawTimelineSlotInput => ({
  mealTime: MealTime.Breakfast,
  mealId: "m1",
  loggedAt: "2026-06-15T08:00:00Z",
  calories: 450,
  protein: 30,
  carbs: 50,
  fat: 14,
  timestampIso: "2026-06-15T08:00:00Z",
  timestampMs: Date.parse("2026-06-15T08:00:00Z"),
  ...overrides,
});

type TimelineInput = Parameters<typeof buildMealTimeline>[0];

const makeTimelineInput = (
  overrides: Partial<TimelineInput> & { slots?: RawTimelineSlotInput[] },
): TimelineInput => ({
  slots: [],
  timeBindingApplied: true,
  timeOfDayPhase: "morning",
  localTime: "09:00",
  timezone: "America/New_York",
  caloriesTarget: 2000,
  targetsConfigured: true,
  budgetState: "within_budget",
  remainingBudgetRatio: 1,
  lateNightCaveatActive: false,
  ...overrides,
});

const buildTimelineBasicScenarios = (
  schedule: ReturnType<typeof resolveCircadianSchedule>,
) => ({
  emptyVerified: buildMealTimeline(
    makeTimelineInput({ circadianSchedule: schedule }),
  ),
  emptyUnverified: buildMealTimeline(
    makeTimelineInput({
      timeBindingApplied: false,
      timeOfDayPhase: "unverified",
      localTime: null,
      timezone: null,
      caloriesTarget: 0,
      targetsConfigured: false,
      budgetState: "unconfigured",
      remainingBudgetRatio: null,
    }),
  ),
  singleVerified: buildMealTimeline(
    makeTimelineInput({
      slots: [makeSlot({ calories: 300 })],
      remainingBudgetRatio: 0.85,
      circadianSchedule: schedule,
    }),
  ),
  singleQualitative: buildMealTimeline(
    makeTimelineInput({
      slots: [makeSlot({ calories: 300 })],
      caloriesTarget: 0,
      targetsConfigured: false,
      budgetState: "unconfigured",
      remainingBudgetRatio: null,
      circadianSchedule: schedule,
    }),
  ),
});

const buildTimelineDstScenarios = (
  schedule: ReturnType<typeof resolveCircadianSchedule>,
  dstSlots: RawTimelineSlotInput[],
) => ({
  dstFrontLoaded: buildMealTimeline(
    makeTimelineInput({
      slots: dstSlots.map((s) => ({ ...s, calories: 850 })),
      localTime: "10:00",
      budgetState: "near_limit",
      remainingBudgetRatio: 0.15,
      circadianSchedule: schedule,
    }),
  ),
  longGapEveningLateLowBudget: buildMealTimeline(
    makeTimelineInput({
      slots: [
        makeSlot({
          mealId: "m1",
          timestampIso: "2026-06-15T12:00:00Z",
          timestampMs: Date.parse("2026-06-15T12:00:00Z"),
          calories: 700,
        }),
        makeSlot({
          mealId: "m2",
          mealTime: MealTime.Dinner,
          timestampIso: "2026-06-15T22:00:00Z",
          timestampMs: Date.parse("2026-06-15T22:00:00Z"),
          calories: 1100,
          fat: 40,
        }),
      ],
      timeOfDayPhase: "evening",
      localTime: "20:00",
      budgetState: "near_limit",
      remainingBudgetRatio: 0.1,
      circadianSchedule: schedule,
    }),
  ),
});

const buildTimelineQualitativeScenarios = (
  tieSlots: RawTimelineSlotInput[],
) => ({
  multiQualitativeNightShift: buildMealTimeline(
    makeTimelineInput({
      slots: [
        makeSlot({
          mealId: "m1",
          timestampIso: "2026-06-15T12:00:00Z",
          timestampMs: Date.parse("2026-06-15T12:00:00Z"),
          calories: 700,
        }),
        makeSlot({
          mealId: "m2",
          mealTime: MealTime.Dinner,
          timestampIso: "2026-06-15T16:00:00Z",
          timestampMs: Date.parse("2026-06-15T16:00:00Z"),
          calories: 600,
        }),
      ],
      localTime: "10:00",
      timezone: "UTC",
      caloriesTarget: 0,
      targetsConfigured: false,
      budgetState: "unconfigured",
      remainingBudgetRatio: null,
      nightShift: true,
    }),
  ),
  unverifiedTieBreakOverBudget: buildMealTimeline(
    makeTimelineInput({
      slots: tieSlots,
      timeBindingApplied: false,
      timeOfDayPhase: "unverified",
      localTime: null,
      timezone: null,
      caloriesTarget: 1000,
      budgetState: "over_budget",
      remainingBudgetRatio: -0.15,
    }),
  ),
});

describe("contextExtractors characterization tests", () => {
  it("extracts ISO offsets, detects timezone shifts, and validates IANA timezones", () => {
    const offsets = [
      null,
      undefined,
      "",
      "   ",
      "2026-06-15T08:00:00Z",
      "2026-06-15T08:00:00z",
      "2026-06-15T08:00:00+00:00",
      "2026-06-15T08:00:00-00:00",
      "2026-06-15T08:00:00+02:00",
      "2026-06-15T08:00:00-0530",
      "2026-06-15T08:00:00",
    ].map((ts) => ({ ts: ts ?? null, offset: extractIsoTimezoneOffset(ts) }));

    const shifts = {
      single: detectTimezoneShifts(["2026-06-15T08:00:00+02:00", "2026-06-15T12:00:00+02:00"]),
      mixed: detectTimezoneShifts(["2026-06-15T08:00:00-05:00", "2026-06-15T12:00:00Z", "2026-06-15T14:00:00+02:00"]),
      naiveOnly: detectTimezoneShifts(["2026-06-15T08:00:00", null, undefined]),
      empty: detectTimezoneShifts([]),
    };

    const tzChecks = [
      null,
      undefined,
      "",
      "  ",
      "UTC",
      " America/New_York ",
      "Africa/Cairo",
      "Mars/Olympus_Mons",
    ].map((tz) => ({ tz: tz ?? null, valid: isValidIanaTimezone(tz) }));

    expect({ offsets, shifts, tzChecks }).toMatchSnapshot();
  });

  it("preserves clock parts, DST transitions, HH:MM formatting, and remaining day fraction", () => {
    const winterUtc = new Date("2026-01-15T15:30:00Z");
    const summerUtc = new Date("2026-07-15T15:30:00Z");
    const invalidDate = new Date(Number.NaN);

    const schedule = resolveCircadianSchedule({
      timezone: "America/New_York",
      usualWakeTime: "07:00",
      usualBedtime: "23:00",
    });

    expect({
      nyWinter: getClockPartsInTimezone(winterUtc, "America/New_York"),
      nySummer: getClockPartsInTimezone(summerUtc, "America/New_York"),
      cairoSummer: getClockPartsInTimezone(summerUtc, "Africa/Cairo"),
      utcMidnight: getClockPartsInTimezone(new Date("2026-06-15T00:05:00Z"), "UTC"),
      formattedValid: formatLocalTimeHHMM(summerUtc, "America/New_York"),
      formattedInvalid: formatLocalTimeHHMM(invalidDate, "UTC"),
      advisorValid: resolveAdvisorTimeOfDay(summerUtc, "America/New_York", schedule),
      advisorInvalid: resolveAdvisorTimeOfDay(invalidDate, "America/New_York"),
      phaseInvalid: resolveTimeOfDayPhase("2026-06-15", invalidDate),
      remainingPast: computeRemainingDayFraction({
        timeBindingApplied: true,
        timeOfDayPhase: "past_day",
        localTime: "14:00",
        circadianSchedule: schedule,
      }),
      remainingUnverified: computeRemainingDayFraction({
        timeBindingApplied: false,
        timeOfDayPhase: "unverified",
        localTime: "14:00",
        circadianSchedule: schedule,
      }),
      remainingBadTime: computeRemainingDayFraction({
        timeBindingApplied: true,
        timeOfDayPhase: "midday",
        localTime: "not-time",
        circadianSchedule: schedule,
      }),
      remainingValid: computeRemainingDayFraction({
        timeBindingApplied: true,
        timeOfDayPhase: "midday",
        localTime: "15:00",
        circadianSchedule: schedule,
      }),
    }).toMatchSnapshot();
  });

  it("matches resolveVerifiedTimeContext across valid, past, unverified, invalid tz, and night shift", () => {
    const now = new Date("2026-06-15T18:30:00Z"); // 14:30 NY, 21:30 Cairo
    expect({
      nyToday: resolveVerifiedTimeContext({
        targetDateIso: "2026-06-15",
        now,
        timezone: "America/New_York",
      }),
      cairoNight: resolveVerifiedTimeContext({
        targetDateIso: "2026-06-15",
        now,
        timezone: "Africa/Cairo",
      }),
      pastDay: resolveVerifiedTimeContext({
        targetDateIso: "2026-06-14",
        now,
        timezone: "America/New_York",
      }),
      unverifiedFlag: resolveVerifiedTimeContext({
        targetDateIso: "2026-06-15",
        now,
        timezone: "America/New_York",
        timeVerified: false,
      }),
      invalidDate: resolveVerifiedTimeContext({
        targetDateIso: "2026-06-15",
        now: new Date(Number.NaN),
        timezone: "America/New_York",
      }),
      explicitInvalidTz: resolveVerifiedTimeContext({
        targetDateIso: "2026-06-15",
        now,
        timezone: "Invalid/Zone",
      }),
      explicitNullTz: resolveVerifiedTimeContext({
        targetDateIso: "2026-06-15",
        now,
        timezone: null,
      }),
      nightShift: resolveVerifiedTimeContext({
        targetDateIso: "2026-06-15",
        now,
        timezone: "UTC",
        nightShift: true,
        usualWakeTime: "16:00",
        usualBedtime: "08:00",
      }),
    }).toMatchSnapshot();
  });

  it("matches deriveMealTimingSignals, deriveBudgetState, and resolveEvaluationScope", () => {
    const now = new Date("2026-06-15T18:00:00Z");
    const meals = emptyMeals();
    meals.breakfast = [makeFood({ consumedAt: "2026-06-15T12:00:00Z" })];
    meals.lunch = [makeFood({ loggedAt: "2026-06-15T15:30:00Z" })];
    meals.supplements = [makeFood({ consumedAt: "2026-06-15T06:00:00Z" })];

    const staleMeals = emptyMeals();
    staleMeals.breakfast = [makeFood({ consumedAt: "2026-06-12T06:00:00Z" })];

    const timingSignals = {
      unverified: deriveMealTimingSignals({ meals, now, timezone: "UTC", timeBindingApplied: false }),
      invalidNow: deriveMealTimingSignals({ meals, now: null, timezone: "UTC", timeBindingApplied: true }),
      empty: deriveMealTimingSignals({ meals: emptyMeals(), now, timezone: "UTC", timeBindingApplied: true }),
      validWithSlotTs: deriveMealTimingSignals({
        meals,
        mealTimestamps: { breakfast: "2026-06-15T11:45:00Z" },
        now,
        timezone: "America/New_York",
        timeBindingApplied: true,
      }),
      staleOutOfRange: deriveMealTimingSignals({
        meals: staleMeals,
        now,
        timezone: "UTC",
        timeBindingApplied: true,
      }),
    };

    const budgets = {
      unconfiguredFlag: deriveBudgetState(2000, 1000, "cut", false),
      zeroTarget: deriveBudgetState(0, 1000, "cut", true),
      nanConsumed: deriveBudgetState(2000, Number.NaN, "cut", true),
      cutSlightOver: deriveBudgetState(2000, 2010, "cut", true),
      bulkSlightOver: deriveBudgetState(2000, 2010, "bulk", true),
      bulkBufferOver: deriveBudgetState(2000, 2150, "bulk", true),
      nearLimit: deriveBudgetState(2000, 1850, "maintain", true),
      withinBudget: deriveBudgetState(2000, 900, "maintain", true),
    };

    const scopes = [
      resolveEvaluationScope({ loggedMealsCount: 0, timeOfDayPhase: "morning", timeBindingApplied: true }),
      resolveEvaluationScope({ loggedMealsCount: 1, timeOfDayPhase: "night", timeBindingApplied: true }),
      resolveEvaluationScope({ loggedMealsCount: 2, timeOfDayPhase: "past_day", timeBindingApplied: false }),
      resolveEvaluationScope({ loggedMealsCount: 4, timeOfDayPhase: "morning", timeBindingApplied: true, configuredMealsPerDay: 4 }),
      resolveEvaluationScope({ loggedMealsCount: 2, timeOfDayPhase: "evening", timeBindingApplied: true }),
      resolveEvaluationScope({ loggedMealsCount: 2, timeOfDayPhase: "evening", timeBindingApplied: false }),
      resolveEvaluationScope({ loggedMealsCount: 2, timeOfDayPhase: "midday", timeBindingApplied: true }),
    ];

    expect({ timingSignals, budgets, scopes }).toMatchSnapshot();
  });

  it("matches buildMealTimeline across empty, unverified, DST spring-forward, sorting tie-breakers, and pacing statuses", () => {
    const schedule = resolveCircadianSchedule({ timezone: "America/New_York" });

    // DST spring-forward in America/New_York: 2026-03-08 01:30 EST (06:30Z) -> 03:30 EDT (07:30Z) = 1.0 hour elapsed!
    const dstSlots: RawTimelineSlotInput[] = [
      makeSlot({
        mealTime: MealTime.Dinner,
        mealId: "late",
        timestampIso: "2026-03-08T03:30:00-04:00",
        timestampMs: Date.parse("2026-03-08T07:30:00Z"),
        calories: 500,
      }),
      makeSlot({
        mealTime: MealTime.Breakfast,
        mealId: "early",
        timestampIso: "2026-03-08T01:30:00-05:00",
        timestampMs: Date.parse("2026-03-08T06:30:00Z"),
        calories: 400,
      }),
    ];

    const tieSlots: RawTimelineSlotInput[] = [
      makeSlot({ mealTime: MealTime.Snack, mealId: "b", timestampIso: null, timestampMs: null, loggedAt: null, calories: 200 }),
      makeSlot({ mealTime: MealTime.Breakfast, mealId: "b", timestampIso: null, timestampMs: null, loggedAt: null, calories: 350 }),
      makeSlot({ mealTime: MealTime.Lunch, mealId: "a", timestampIso: null, timestampMs: null, loggedAt: null, calories: 600 }),
    ];

    expect({
      ...buildTimelineBasicScenarios(schedule),
      ...buildTimelineDstScenarios(schedule, dstSlots),
      ...buildTimelineQualitativeScenarios(tieSlots),
    }).toMatchSnapshot();
  });

  it("matches extractClinicalFlags with semantic parsing ON, OFF fallback, and allergies", () => {
    const empty = extractClinicalFlags({
      healthConditions: "",
      medications: "",
      labResults: "",
      physiologicalStatus: "standard",
    });

    const medicalEmpty = extractClinicalFlags({
      healthConditions: "",
      medications: "",
      labResults: "",
      physiologicalStatus: "medical_condition",
    });

    const richProfile = {
      healthConditions:
        "diabetes, hypertension, high cholesterol, anemia, CKD, kidney stone, gout, hypothyroidism, GERD, celiac, lactose intolerance, fatty liver, osteoporosis, migraine, heart failure, gallstones, PCOS, low vitamin D",
      medications:
        "ozempic, warfarin, prednisone, omeprazole, atorvastatin, amoxicillin",
      labResults: "HbA1c 7.2 ferritin 10",
      physiologicalStatus: "medical_condition" as const,
      allergies: ["gluten", "dairy"],
    };

    const arabicFallback = {
      healthConditions: "سكري، ضغط، أنيميا، نقرس، غدة درقية، قولون، دهون الكبد، مرارة، تكيس",
      medications: "أوزمبيك، وارفارين، كورتيزون، أوميبرازول، أملوديبين، مضاد حيوي",
      labResults: "فيتامين د منخفض",
      physiologicalStatus: "standard" as const,
    };

    expect({
      empty,
      medicalEmpty,
      semanticOn: extractClinicalFlags(richProfile, true),
      fallbackOffEn: extractClinicalFlags(richProfile, false),
      fallbackOffAr: extractClinicalFlags(arabicFallback, false),
    }).toMatchSnapshot();
  });

  it("matches resolveSportContext across standard, recommended, fallback, and advanced tiers", () => {
    const standardLevels: StandardActivityLevel[] = ["sedentary", "light", "moderate", "very", "extra"];
    const standardResults = standardLevels.map((standardActivityLevel) => {
      const state = createDefaultNutritionSystemState({ standardActivityLevel }, "2026-06-15", "standard");
      return resolveSportContext(state, undefined, 25);
    });

    const recIntensities: Tier2ExerciseIntensity[] = ["light", "moderate", "heavy", "very_heavy"];
    const recResults = recIntensities.map((exerciseIntensity) => {
      const state = createDefaultNutritionSystemState(
        {
          doesExercise: true,
          exerciseType: "endurance",
          exerciseIntensity,
          dailyWorkLevel: "heavy_physical",
        },
        "2026-06-15",
        "recommended",
      );
      return resolveSportContext(state, undefined, 45);
    });
    const recNoEx = resolveSportContext(
      createDefaultNutritionSystemState({ doesExercise: false, dailyWorkLevel: "desk" }, "2026-06-15", "recommended"),
      undefined,
      10,
    );

    const advState = createDefaultNutritionSystemState(
      { doesExercise: true, exerciseType: "resistance", exerciseIntensity: "moderate" },
      "2026-06-15",
      "advanced",
    );
    const advTrain = createDefaultDayScheduleEntry("monday", {
      exertionTier: "high",
      hasTraining: true,
      sportType: "Marathon running",
      targetMuscles: "Legs",
      trainingDurationMinutes: 80,
      setsCount: 0,
      nonExerciseSteps: 12000,
      mandatoryWalkingMinutes: 30,
      workoutTiming: "morning",
    });
    const advMissed = createDefaultDayScheduleEntry("tuesday", {
      exertionTier: "high",
      hasTraining: true,
      sportType: "Boxing",
      executionLog: {
        ...createDefaultDayScheduleEntry("tuesday").executionLog,
        adherenceStatus: "missed",
      },
    });
    const advRest = createDefaultDayScheduleEntry("wednesday", {
      exertionTier: "rest",
      hasTraining: false,
    });

    expect({
      standardResults,
      recResults,
      recNoEx,
      advFallback: resolveSportContext(advState, undefined, 30),
      advTrain: resolveSportContext(advState, advTrain, 85),
      advMissed: resolveSportContext(advState, advMissed, 10),
      advRest: resolveSportContext(advState, advRest, 5),
    }).toMatchSnapshot();
  });

  it("matches detectLateCaffeineFromInputs across tags, free-text timing, clock times, dinner items, and sleep tags", () => {
    const schedule = resolveCircadianSchedule({ timezone: "UTC" });
    const entryWith = (
      caffeineTiming: string,
      stateTags: ("late_caffeine" | "poor_sleep")[] = [],
    ) =>
      createDefaultDayScheduleEntry("monday", {
        executionLog: {
          ...createDefaultDayScheduleEntry("monday").executionLog,
          caffeineTiming,
          stateTags,
        },
      });

    const dinnerCaffMeals = emptyMeals();
    dinnerCaffMeals.dinner = [makeFood({ name: "Espresso", caffeine: 30 })];

    const latePoorSleepMeals = emptyMeals();
    latePoorSleepMeals.lunch = [makeFood({ name: "Double Coffee", caffeine: 50 })];

    const smallCaffMeals = emptyMeals();
    smallCaffMeals.dinner = [makeFood({ name: "Decaf", caffeine: 10 })];

    const lateNow = new Date("2026-06-15T22:00:00Z");

    expect({
      tagLate: detectLateCaffeineFromInputs({ dayEntry: entryWith("", ["late_caffeine"]), meals: emptyMeals(), now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: true, timezone: "UTC", circadianSchedule: schedule }),
      semanticLate: detectLateCaffeineFromInputs({ dayEntry: entryWith("coffee at night"), meals: emptyMeals(), now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: true, timezone: "UTC", circadianSchedule: schedule, semanticParsingEnabled: true }),
      fallbackLateEn: detectLateCaffeineFromInputs({ dayEntry: entryWith("after dinner espresso"), meals: emptyMeals(), now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: true, timezone: "UTC", circadianSchedule: schedule, semanticParsingEnabled: false }),
      fallbackNegatedEn: detectLateCaffeineFromInputs({ dayEntry: entryWith("no coffee after dinner"), meals: emptyMeals(), now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: true, timezone: "UTC", circadianSchedule: schedule, semanticParsingEnabled: false }),
      fallbackLateAr: detectLateCaffeineFromInputs({ dayEntry: entryWith("قهوة بالليل"), meals: emptyMeals(), now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: true, timezone: "UTC", circadianSchedule: schedule, semanticParsingEnabled: false }),
      explicitPmPastCutoff: detectLateCaffeineFromInputs({ dayEntry: entryWith("6:30 pm"), meals: emptyMeals(), now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: true, timezone: "UTC", circadianSchedule: schedule }),
      explicitAmEarly: detectLateCaffeineFromInputs({ dayEntry: entryWith("8:00 am"), meals: emptyMeals(), now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: true, timezone: "UTC", circadianSchedule: schedule }),
      explicitAfterBareHour: detectLateCaffeineFromInputs({ dayEntry: entryWith("after 5"), meals: emptyMeals(), now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: true, timezone: "UTC", circadianSchedule: schedule }),
      explicit12Am: detectLateCaffeineFromInputs({ dayEntry: entryWith("12:00 am"), meals: emptyMeals(), now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: true, timezone: "UTC", circadianSchedule: schedule }),
      dinnerCaffHigh: detectLateCaffeineFromInputs({ dayEntry: undefined, meals: dinnerCaffMeals, now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: true, timezone: "UTC", circadianSchedule: schedule }),
      dinnerCaffLow: detectLateCaffeineFromInputs({ dayEntry: undefined, meals: smallCaffMeals, now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: true, timezone: "UTC", circadianSchedule: schedule }),
      pastCutoffPoorSleep: detectLateCaffeineFromInputs({ dayEntry: entryWith("", ["poor_sleep"]), meals: latePoorSleepMeals, now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: true, timezone: "UTC", circadianSchedule: schedule }),
      pastCutoffGoodSleep: detectLateCaffeineFromInputs({ dayEntry: undefined, meals: latePoorSleepMeals, now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: true, timezone: "UTC", circadianSchedule: schedule }),
      unverifiedNoTrigger: detectLateCaffeineFromInputs({ dayEntry: entryWith("", ["poor_sleep"]), meals: latePoorSleepMeals, now: lateNow, targetDateIso: "2026-06-15", timeBindingApplied: false, timezone: "UTC", circadianSchedule: schedule }),
    }).toMatchSnapshot();
  });
});
