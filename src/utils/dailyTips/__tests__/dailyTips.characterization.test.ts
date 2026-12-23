import { generatePersonalizedDailyTips } from "../dailyTipsEngine";
import {
  buildCatalogDailyTips,
  DAILY_TIPS_CATALOG_COUNT,
  type DailyTipEvalContext,
} from "../tipCatalogRules";
import {
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
} from "@/src/utils/nutritionSystem";
import { MealTime, type Food } from "@/src/screens/home/types";
import type { PersonalizedDailyTip } from "../types";
import type { AIRecommendation } from "@/src/utils/aiRecommendations/types";

const emptyMeals = (): Record<MealTime, Food[]> => ({
  [MealTime.Breakfast]: [],
  [MealTime.Lunch]: [],
  [MealTime.Dinner]: [],
  [MealTime.Snack]: [],
  [MealTime.Drink]: [],
  [MealTime.Supplements]: [],
  [MealTime.QuickMeal]: [],
  [MealTime.PreWorkout]: [],
  [MealTime.PostWorkout]: [],
  [MealTime.Meal4]: [],
  [MealTime.Meal5]: [],
  [MealTime.Meal6]: [],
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
  carbohydrate: 20,
  cholesterol: 0,
  energy: 250,
  fatty_acids: 2,
  fiber_total: 4,
  iron: 2,
  magnesium: 30,
  phosphorus: 100,
  potassium: 250,
  protein: 15,
  selenium: 10,
  sodium: 180,
  sugars_total: 3,
  total_fat: 8,
  vitamin_a: 0,
  vitamin_b_12: 0,
  vitamin_c: 5,
  vitamin_d: 0,
  vitamin_e: 0,
  vitamin_k: 0,
  water: 50,
  zinc: 1,
  ...overrides,
});

const summarizeTips = (tips: readonly PersonalizedDailyTip[]) =>
  tips.map((t) => ({
    id: t.id,
    category: t.category,
    score: t.priorityScore,
    why: t.whyRef,
    titleParams: t.titleRef.params ?? null,
    bodyParams: t.bodyRef.params ?? null,
    action: t.actionTagRef.key,
    timeSensitive: t.isTimeSensitive,
  }));

describe("dailyTipsEngine & tipCatalogRules characterization tests", () => {
  it("preserves DAILY_TIPS_CATALOG_COUNT and deterministic seeded rotation across dates", () => {
    const state = createDefaultNutritionSystemState(
      { sex: "male", age: 30, weightKg: 75, goal: "maintain" },
      "2026-12-10",
      "recommended",
    );
    const now = new Date("2026-12-10T10:00:00");
    const meals = emptyMeals();

    const day1RunA = generatePersonalizedDailyTips({
      date: "2026-12-10",
      now,
      nutritionState: state,
      meals,
      waterMl: 1200,
    });
    const day1RunB = generatePersonalizedDailyTips({
      date: "2026-12-10",
      now,
      nutritionState: state,
      meals,
      waterMl: 1200,
    });
    const day2 = generatePersonalizedDailyTips({
      date: "2026-12-11",
      now: new Date("2026-12-11T10:00:00"),
      nutritionState: state,
      meals,
      waterMl: 1200,
    });
    const retiredDeck = generatePersonalizedDailyTips({
      date: "2026-12-10",
      now,
      nutritionState: state,
      meals,
      waterMl: 1200,
      retiredTipIds: new Set(day1RunA.slice(0, 2).map((t) => t.id)),
    });

    expect(day1RunA).toEqual(day1RunB);
    expect({
      catalogCount: DAILY_TIPS_CATALOG_COUNT,
      day1: summarizeTips(day1RunA),
      day2: summarizeTips(day2),
      retiredDeck: summarizeTips(retiredDeck),
    }).toMatchSnapshot();
  });

  it("matches full-catalog output for clinical, supplement, Arabic food, and conflict scenarios", () => {
    const state = createDefaultNutritionSystemState(
      {
        sex: "female",
        age: 62,
        weightKg: 65,
        goal: "cut",
        goalPace: "aggressive",
        takesSupplements: true,
        mealsPerDay: 4,
        mainMealOrder: [MealTime.Lunch, MealTime.Dinner, MealTime.Breakfast, MealTime.Meal4],
        healthConditions:
          "diabetes, hypertension, dyslipidemia, anemia, kidney stones, thyroid, GERD, osteoporosis, migraine, gallbladder, PCOS",
        medications: "warfarin, omeprazole, ozempic, amoxicillin, prednisone",
        healthStatusConfirmed: false,
        foodSources: {
          dietaryPattern: "vegan",
          fatSources: ["olive oil"],
          proteinSources: [],
          fiberSources: [],
          notes: "ramadan suhoor night shift",
        },
      },
      "2026-12-10",
      "advanced",
    );
    state.weeklySchedule.thursday = createDefaultDayScheduleEntry("thursday", {
      hasTraining: true,
      exertionTier: "high",
      sportType: "Running",
      trainingDurationMinutes: 95,
      setsCount: 18,
      workoutTiming: "evening",
      workMovement: "heavy_physical",
      executionLog: {
        ...createDefaultDayScheduleEntry("thursday").executionLog,
        sleepHours: 5,
        energyLevel: 2,
        wakeFeeling: "fatigued",
        menstrualCyclePhase: "menstrual",
        stateTags: ["poor_sleep", "high_stress", "low_energy", "headache_gi"],
        caffeineTiming: "6 pm",
      },
    });
    state.calibration.weeksInDeficit = 7;
    state.checkIns = [
      {
        id: "c1",
        date: "2026-12-01",
        morningWeightKg: 66,
        waistCm: null,
        caloriesLogged: 1600,
        adherencePct: 60,
        fastedMorningWeighIn: true,
        hydrationConsistent: true,
        sleepHours: 6,
        hasSymptomsOrDisruption: false,
      },
      {
        id: "c2",
        date: "2026-12-08",
        morningWeightKg: 65,
        waistCm: null,
        caloriesLogged: 1550,
        adherencePct: 65,
        fastedMorningWeighIn: true,
        hydrationConsistent: true,
        sleepHours: 6,
        hasSymptomsOrDisruption: false,
      },
    ];

    const meals = emptyMeals();
    meals[MealTime.Breakfast] = [
      makeFood({ name: "Coffee", name_ar: "قهوة", caffeine: 120, protein: 2, energy: 20 }),
      makeFood({ name: "Spinach Lentil Soup", name_ar: "عدس سبانخ", fiber_total: 6, protein: 12, energy: 220 }),
    ];
    meals[MealTime.Lunch] = [
      makeFood({
        name: "Broccoli Rice Tomato Garlic",
        name_ar: "بروكلي أرز طماطم ثوم",
        carbohydrate: 55,
        total_fat: 12,
        energy: 480,
        sodium: 950,
        sugars_total: 18,
        fatty_acids: 10,
      }),
      makeFood({
        name: "Soda Juice Chips Canned",
        name_ar: "عصير شيبس معلب",
        energy: 350,
        sugars_total: 40,
        sodium: 1200,
        alcohol: 8,
        caffeine: 220,
        ...({ trans_fat: 1.5, omega_3: 0.4 } as Partial<Food>),
      }),
    ];
    meals[MealTime.Dinner] = [
      makeFood({ name: "Yogurt Labneh Oats Eggs Berries Almond", energy: 320, protein: 18, total_fat: 14 }),
    ];
    meals[MealTime.Supplements] = [
      makeFood({ name: "Vitamin D3 Iron", energy: 0, protein: 0 }),
    ];

    const fullTips = generatePersonalizedDailyTips({
      date: "2026-12-10",
      now: new Date("2026-12-10T18:30:00"),
      nutritionState: state,
      meals,
      waterMl: 4600,
      maxTips: 500,
    });
    expect(summarizeTips(fullTips)).toMatchSnapshot();
  });

  it("matches full-catalog output for AI Coach high/low score, sparse/water-only, and past-day modes", () => {
    const baseState = createDefaultNutritionSystemState(
      { sex: "male", age: 28, weightKg: 80, goal: "bulk", dailyWorkLevel: "desk" },
      "2026-12-10",
      "recommended",
    );

    const lowCoach = {
      dailyContext: {
        timeOfDay: "evening",
        timezoneShiftDetected: true,
        localTime: "20:00",
        hoursUntilBedtime: 2.5,
      },
      targetsSnapshot: {
        caloriesTarget: 2800,
        caloriesConsumed: 3400,
        proteinTarget: 160,
        proteinConsumed: 220,
        waterTargetMl: 2800,
        waterConsumedMl: 700,
        fiberConsumed: 8,
      },
      foodQualitySummary: {
        ultraProcessedCount: 3,
        sodiumMg: 2600,
        freeSugarPctOfEnergy: 15,
        satFatPctOfEnergy: 14,
        transFatGrams: 0.5,
        caffeineMg: 360,
        alcoholG: 0,
        omega3G: 0,
      },
      scoreBreakdown: {
        overall: 5.4,
        macroAlignment: 6.2,
        foodQuality: 4.5,
        hydration: 5.0,
        micronutrients: 5.8,
        recoveryAndTiming: 6.0,
      },
      historyInsights: {
        recentDaysCount: 4,
        lowProduceDaysCount: 3,
        uniqueFoodsCount: 6,
        hasFishInHistory: false,
      },
      activeScenarios: [{ id: "plateau_risk" }, { id: "diet_break_suggested" }],
      inputsActiveCount: 12,
    } as unknown as AIRecommendation;

    const highCoach = {
      scoreBreakdown: {
        overall: 9.1,
        macroAlignment: 9.0,
        foodQuality: 9.2,
        hydration: 9.0,
        micronutrients: 8.8,
        recoveryAndTiming: 9.3,
      },
      historyInsights: { recentDaysCount: 2, lowProduceDaysCount: 0, uniqueFoodsCount: 15, hasFishInHistory: true },
    } as unknown as AIRecommendation;

    const meals = emptyMeals();
    meals[MealTime.Lunch] = [
      makeFood({ name: "Chicken Pasta", energy: 650, protein: 45, carbohydrate: 60, multiplier: Number.NaN }),
    ];

    expect({
      lowCoachFull: summarizeTips(
        generatePersonalizedDailyTips({
          date: "2026-12-10",
          now: new Date("2026-12-10T20:00:00"),
          nutritionState: baseState,
          meals,
          waterMl: 0,
          aiRecommendation: lowCoach,
          maxTips: 500,
        }),
      ),
      highCoachDeck: summarizeTips(
        generatePersonalizedDailyTips({
          date: "2026-12-10",
          now: new Date("2026-12-10T10:00:00"),
          nutritionState: baseState,
          meals,
          waterMl: 2800,
          aiRecommendation: highCoach,
          maxTips: 5,
        }),
      ),
      waterOnlyMidday: summarizeTips(
        generatePersonalizedDailyTips({
          date: "2026-12-10",
          now: new Date("2026-12-10T14:00:00"),
          nutritionState: createDefaultNutritionSystemState(
            { sex: "male", age: 16, weightKg: 0, heightCm: 0, healthStatusConfirmed: false },
            "2026-12-10",
            "standard",
          ),
          meals: emptyMeals(),
          waterMl: 500,
          maxTips: 5,
        }),
      ),
      pastDay: summarizeTips(
        generatePersonalizedDailyTips({
          date: "2026-12-08",
          now: new Date("2026-12-10T18:00:00"),
          nutritionState: baseState,
          meals,
          waterMl: 1000,
          maxTips: 500,
        }),
      ),
    }).toMatchSnapshot();
  });

  it("matches direct buildCatalogDailyTips output for baseline context with kidney caution & lactation", () => {
    const state = createDefaultNutritionSystemState({ sex: "female", age: 29, weightKg: 62 }, "2026-12-10", "recommended");
    const sampleBase = generatePersonalizedDailyTips({
      date: "2026-12-10",
      now: new Date("2026-12-10T11:00:00"),
      nutritionState: state,
      meals: emptyMeals(),
      waterMl: 100,
      maxTips: 1,
    });
    expect(sampleBase.length).toBe(1);

    const ctx: DailyTipEvalContext = {
      cleanDate: "2026-12-10",
      phase: "morning",
      isPastDay: false,
      dayOfWeek: "thursday",
      isWeekend: false,
      seed: 12345,
      age: 29,
      isOlderAdult: false,
      mealsPerDay: 3,
      takesSupplements: false,
      dietaryPattern: "omnivore",
      isPlantBased: false,
      isCutting: false,
      isBulking: false,
      fastCutPace: false,
      physiologicalStatus: "lactating",
      hasOliveOilPref: false,
      clinical: {
        diabetesOrInsulinResistance: false,
        hypertension: true,
        dyslipidemia: false,
        anemiaOrLowIron: false,
        kidneyCaution: true,
        kidneyStones: false,
        gout: true,
        thyroid: false,
        giRefluxOrIbs: false,
        celiac: false,
        lactoseIntolerance: true,
        fattyLiver: false,
        osteoporosis: false,
        migraine: false,
        heartFailure: true,
        gallbladderCare: false,
        pcos: false,
        vitaminDLow: false,
        glp1Medication: false,
        warfarinOrAnticoagulant: false,
        corticosteroids: false,
        ppiOrMetforminB12: false,
        grapefruitSensitiveMed: false,
        antibiotics: false,
        hasAnyClinicalNote: true,
      },
      sport: {
        hasTrainingToday: true,
        discipline: "endurance",
        sportLabel: "Running",
        targetMuscles: null,
        exertionTier: "high",
        workoutTiming: "morning",
        durationMinutes: 75,
        setsCount: 0,
        steps: 9000,
        walkingMinutes: 25,
        adherenceStatus: "as_planned",
        dailySweatMinutes: 70,
      },
      isDeskWork: false,
      isPhysicalWork: false,
      hasPoorSleep: false,
      sleepHours: 7.5,
      hasHighStress: false,
      poorWakeFeeling: false,
      lowEnergy: false,
      giSymptoms: false,
      headache: false,
      menstrualPhase: false,
      lutealPhase: true,
      isRamadan: false,
      isNightShift: false,
      lateCaffeine: false,
      hasEveningWorkout: false,
      circadian: {
        chronotypeTier: "early",
        hasCustomBedtime: true,
        bedtimeLabel: "22:00",
        lastMealCutoffLabel: "19:00",
        caffeineCutoffLabel: "14:00",
        hoursUntilBed: 11,
        isNearBedtimeCutoff: false,
        isPastCaffeineCutoff: false,
        isSleepWindow: false,
        timezoneShiftDetected: false,
      },
      limits: {
        calorieTarget: 2200,
        caloriesConsumed: 400,
        isCalorieSurplusOverLimit: false,
        proteinPerKg: 0.8,
        isExtremeProteinIntake: false,
        isOverhydration: false,
      },
      logging: {
        noMealsLoggedToday: false,
        noMealsByMiddayOrLater: false,
        waterOnlyDay: false,
        supplementsOnlyDay: false,
        eveningUnderlogged: false,
        recentLoggedDaysCount: 5,
        hasSparseRecentHistory: false,
        isPastDayUnderlogged: false,
      },
      sparseInputs: {
        targetsUnconfigured: false,
        isStandardTier: false,
        healthNotConfirmed: false,
        missingBedtime: false,
        missingBodyComposition: false,
        waterConsistencyDays: 4,
        lowWaterConsistency: false,
        noCheckInsYet: false,
        emptyDailyStateTags: false,
        hasDietaryPatternConfigured: true,
        hasCustomMealPrefs: false,
      },
      drift: {
        weeksInDeficit: 0,
        longDeficitNeedsBreak: false,
        missedWorkoutToday: false,
        missedOrAdjustedDaysThisWeek: 0,
        lowAdherenceStreak: false,
        plateauOrDriftRisk: false,
      },
      neglected: {
        isTeen: false,
        isLactating: true,
        noProduceToday: true,
        noWaterLoggedToday: true,
      },
      foods: {
        totalItems: 1,
        hasTeaOrCoffee: true,
        hasRiceOrPotato: false,
        hasCruciferous: false,
        hasTomato: false,
        hasLegumesOrWholeGrains: false,
        hasDairyOrHighCalcium: false,
        hasFermentedFood: false,
        hasIronFoodOrSupplement: false,
        hasVitaminDSupplement: false,
        hasFatInCurrentMeals: false,
        hasHeavyCarbMeal: false,
        hasLoggedDinner: false,
        hasFishOrSeafood: false,
        hasLeafyGreens: false,
        hasGarlicOrOnion: false,
        hasBerriesOrFruit: false,
        hasOatsOrBarley: false,
        hasJuiceOrSugaryDrink: false,
        hasNutsOrSeeds: false,
        hasEggs: false,
        hasCannedOrSaltyFood: false,
        dinnerCalories: 0,
        breakfastProtein: 10,
        totalProtein: 50,
        totalCalories: 400,
        caffeineItems: 1,
        fiberG: 5,
        sodiumMg: 2000,
        sugarPct: 8,
        satFatPct: 7,
        transFatG: 0,
        caffeineMg: 100,
        alcoholG: 0,
        omega3G: 0,
        proteinGapG: 50,
        waterMl: 0,
        waterTargetMl: 2500,
        waterGapMl: 2500,
        waterPct: 0,
      },
      ai: {
        overall: 6.8,
        macroAlignment: 7.0,
        foodQuality: 6.5,
        hydration: 4.0,
        micronutrients: 6.2,
        recoveryAndTiming: 7.5,
        upfCount: 0,
        lowProduceHistory: true,
        lowDiversityHistory: false,
        noFishHistory: false,
        inputsActiveCount: 8,
      },
    };

    expect(summarizeTips(buildCatalogDailyTips(ctx))).toMatchSnapshot();
  });
});
