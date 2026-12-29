import type { FoodLogHistoryEntry } from "@/src/utils/foodSearchHistory";
import type { RecommendationEngineInput } from "@/src/utils/aiRecommendations/types";
import {
  buildInput,
  emptyMeals,
  FIXED_DATE,
  makeFood,
  type ScenarioEntry,
} from "./recommendationEngine.characterization.fixtures.node-test";
import { MealTime } from "@/src/screens/home/types";

const buildScenarioGroup1 = (): ScenarioEntry[] => [
  [
    "empty_verified_morning",
    () =>
      buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T08:00:00Z`),
        waterMl: 0,
      }),
  ],
  [
    "empty_unverified_now_null",
    () =>
      buildInput(undefined, {
        now: null,
        waterMl: 0,
        omitDailyLogs: true,
      }),
  ],
  [
    "empty_past_day",
    () =>
      buildInput(undefined, {
        date: "2026-12-10",
        now: new Date(`${FIXED_DATE}T12:00:00Z`),
        waterMl: 0,
      }),
  ],
  [
    "empty_invalid_timezone",
    () =>
      buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T10:00:00Z`),
        timezone: "Invalid/Zone_Name",
        waterMl: 0,
      }),
  ],
  [
    "water_only_normal",
    () =>
      buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T14:00:00Z`),
        waterMl: 1200,
      }),
  ],
  [
    "water_only_overhydration",
    () =>
      buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T14:00:00Z`),
        waterMl: 5100,
      }),
  ],
];

const buildScenarioGroup2 = (): ScenarioEntry[] => [
  [
    "supplements_only",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Supplements] = [
        makeFood({
          id: "supp-d3",
          name: "Vitamin D3 Supplement",
          energy: 0,
          protein: 0,
          carbohydrate: 0,
          total_fat: 0,
          vitamin_d: 25,
        }),
      ];
      return buildInput(undefined, { meals, waterMl: 0 });
    },
  ],
  [
    "recovery_only_poor_sleep_stress",
    () =>
      buildInput(
        (s) => {
          const log = s.weeklySchedule.friday.executionLog;
          log.sleepHours = 5.2;
          log.sleepQuality = 2;
          log.wakeFeeling = "fatigued";
          log.energyLevel = 2;
          log.stateTags = ["poor_sleep", "high_stress", "low_energy"];
        },
        { waterMl: 0 },
      ),
  ],
  [
    "non_meal_partial_water_and_sleep",
    () =>
      buildInput(
        (s) => {
          s.weeklySchedule.friday.executionLog.sleepHours = 7.5;
        },
        { waterMl: 600 },
      ),
  ],
];

const buildScenarioGroup3 = (): ScenarioEntry[] => [
  [
    "single_whole_breakfast_first_meal_leniency",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "bf-oats",
          name: "Oats with berries",
          energy: 360,
          protein: 14,
          carbohydrate: 58,
          total_fat: 7,
          fiber_total: 9,
          loggedAt: `${FIXED_DATE}T08:15:00Z`,
        }),
      ];
      return buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T09:00:00Z`),
        meals,
        waterMl: 700,
      });
    },
  ],
  [
    "single_heavy_late_night_meal_overrides_leniency",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Dinner] = [
        makeFood({
          id: "dn-heavy",
          name: "Late pasta cream",
          energy: 920,
          protein: 28,
          carbohydrate: 95,
          total_fat: 38,
          fatty_acids: 16,
          consumedAt: `${FIXED_DATE}T23:10:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.goal = "cut";
        },
        {
          now: new Date(`${FIXED_DATE}T23:20:00Z`),
          meals,
          waterMl: 1800,
        },
      );
    },
  ],
];

const buildScenarioGroup4 = (): ScenarioEntry[] => [
  [
    "single_meal_over_budget_suppresses_whole_halo",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "ln-huge-whole",
          name: "Salmon quinoa bowl",
          energy: 2700,
          protein: 110,
          carbohydrate: 220,
          total_fat: 120,
          fiber_total: 25,
          potassium: 2800,
          loggedAt: `${FIXED_DATE}T12:30:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.goal = "cut";
        },
        {
          now: new Date(`${FIXED_DATE}T13:00:00Z`),
          meals,
          waterMl: 1000,
          referenceLookup: () => ({
            lookupStatus: "verified",
            novaGroup: 1,
            sourceName: "USDA Foundation",
            sourceNoteKey: "aiRecommendation.lookup.verifiedNote",
            isContextDependent: false,
            dataType: "foundation",
            ingredientsInspected: true,
            ingredientCompleteness: "complete",
            preparationOrigin: "whole_or_minimal",
            recordGroundingStatus: "verified_item",
            groundingStatus: "verified",
          }),
        },
      );
    },
  ],
];

const buildScenarioGroup5 = (): ScenarioEntry[] => [
  [
    "full_day_balanced_three_meals",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "bf-1",
          name: "Eggs and oats",
          energy: 520,
          protein: 32,
          carbohydrate: 54,
          total_fat: 16,
          fiber_total: 8,
          loggedAt: `${FIXED_DATE}T08:00:00Z`,
        }),
      ];
      meals[MealTime.Lunch] = [
        makeFood({
          id: "ln-1",
          name: "Chicken rice salad",
          energy: 680,
          protein: 52,
          carbohydrate: 72,
          total_fat: 16,
          fiber_total: 10,
          potassium: 1200,
          loggedAt: `${FIXED_DATE}T13:00:00Z`,
        }),
      ];
      meals[MealTime.Dinner] = [
        makeFood({
          id: "dn-1",
          name: "Grilled salmon veggies",
          energy: 620,
          protein: 45,
          carbohydrate: 46,
          total_fat: 24,
          fiber_total: 9,
          potassium: 1400,
          loggedAt: `${FIXED_DATE}T19:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.weeklySchedule.friday.executionLog.sleepHours = 8;
        },
        {
          now: new Date(`${FIXED_DATE}T20:00:00Z`),
          meals,
          waterMl: 2500,
        },
      );
    },
  ],
];

const buildScenarioGroup6 = (): ScenarioEntry[] => [
  [
    "clustered_meals_and_front_loaded",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "bf-c",
          name: "Big breakfast",
          energy: 950,
          protein: 45,
          carbohydrate: 110,
          total_fat: 35,
          loggedAt: `${FIXED_DATE}T10:00:00Z`,
        }),
      ];
      meals[MealTime.Lunch] = [
        makeFood({
          id: "ln-c",
          name: "Second big meal",
          energy: 900,
          protein: 42,
          carbohydrate: 95,
          total_fat: 34,
          loggedAt: `${FIXED_DATE}T10:45:00Z`,
        }),
      ];
      return buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T11:30:00Z`),
        meals,
        waterMl: 600,
      });
    },
  ],
  [
    "long_gap_meals_and_late_low_budget",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "bf-g",
          name: "Early meal",
          energy: 900,
          protein: 45,
          carbohydrate: 100,
          total_fat: 32,
          loggedAt: `${FIXED_DATE}T07:00:00Z`,
        }),
      ];
      meals[MealTime.Dinner] = [
        makeFood({
          id: "dn-g",
          name: "Late meal",
          energy: 1100,
          protein: 50,
          carbohydrate: 115,
          total_fat: 40,
          loggedAt: `${FIXED_DATE}T18:30:00Z`,
        }),
      ];
      return buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T19:00:00Z`),
        meals,
        waterMl: 1200,
      });
    },
  ],
];

const buildScenarioGroup8 = (): ScenarioEntry[] => [
  [
    "off_day_mode_pauses_calorie_surplus_alert",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "ln-off",
          name: "Feast lunch",
          energy: 2900,
          protein: 90,
          carbohydrate: 300,
          total_fat: 120,
          loggedAt: `${FIXED_DATE}T13:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.goal = "cut";
        },
        {
          meals,
          waterMl: 1500,
          liveMealContext: {
            offDayMode: true,
            mealsLoggedCount: 1,
            remainingCalories: 0,
            activeMealSlot: MealTime.Dinner,
          } as unknown as RecommendationEngineInput["liveMealContext"],
        },
      );
    },
  ],
];

const buildScenarioGroup9 = (): ScenarioEntry[] => [
  [
    "severe_undereating_evening_diabetes",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "ln-tiny",
          name: "Light soup",
          energy: 320,
          protein: 15,
          carbohydrate: 35,
          total_fat: 10,
          sugars_total: 12,
          loggedAt: `${FIXED_DATE}T13:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.healthConditions = "type 2 diabetes";
        },
        {
          now: new Date(`${FIXED_DATE}T20:30:00Z`),
          meals,
          waterMl: 1400,
        },
      );
    },
  ],
  [
    "over_protein_kidney_caution",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "ln-pro",
          name: "Double chicken steak",
          energy: 1400,
          protein: 260,
          carbohydrate: 20,
          total_fat: 30,
          sodium: 2600,
          loggedAt: `${FIXED_DATE}T13:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.healthConditions = "chronic kidney disease, hypertension";
        },
        { meals, waterMl: 1800 },
      );
    },
  ],
];

const buildScenarioGroup10 = (): ScenarioEntry[] => [
  [
    "ultra_processed_high_sugar_sat_alcohol",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "upf-1",
          name: "Fast food soda combo",
          energy: 900,
          protein: 20,
          carbohydrate: 110,
          total_fat: 42,
          fatty_acids: 18,
          sugars_total: 52,
          fiber_total: 1,
          sodium: 2900,
          caffeine: 480,
          alcohol: 18,
          loggedAt: `${FIXED_DATE}T13:00:00Z`,
        }),
        makeFood({
          id: "upf-2",
          name: "Packaged chips",
          energy: 420,
          protein: 5,
          carbohydrate: 45,
          total_fat: 25,
          fatty_acids: 10,
          fiber_total: 1,
          sodium: 700,
          loggedAt: `${FIXED_DATE}T15:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.healthConditions = "dyslipidemia";
        },
        {
          now: new Date(`${FIXED_DATE}T17:30:00Z`),
          meals,
          waterMl: 500,
          referenceLookup: () => ({
            lookupStatus: "verified",
            novaGroup: 4,
            sourceName: "Open Food Facts",
            sourceNoteKey: "aiRecommendation.lookup.verifiedNote",
            isContextDependent: false,
            dataType: "branded",
            ingredientsInspected: true,
            ingredientCompleteness: "complete",
            preparationOrigin: "commercial_ultra_processed",
            recordGroundingStatus: "verified_item",
            groundingStatus: "verified",
          }),
        },
      );
    },
  ],
];

const buildScenarioGroup11 = (): ScenarioEntry[] => [
  [
    "sport_endurance_long_session",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "sp-1",
          name: "Toast jam",
          energy: 300,
          protein: 8,
          carbohydrate: 58,
          total_fat: 4,
          loggedAt: `${FIXED_DATE}T07:30:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.weeklySchedule.friday.hasTraining = true;
          s.weeklySchedule.friday.sportType = "running";
          s.weeklySchedule.friday.trainingDurationMinutes = 75;
          s.weeklySchedule.friday.workoutTiming = "afternoon";
          s.weeklySchedule.friday.exertionTier = "high";
        },
        {
          now: new Date(`${FIXED_DATE}T11:00:00Z`),
          meals,
          waterMl: 700,
        },
      );
    },
  ],
  [
    "sport_missed_workout",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({ id: "m-1", name: "Wrap", energy: 450, protein: 25 }),
      ];
      return buildInput(
        (s) => {
          s.weeklySchedule.friday.hasTraining = true;
          s.weeklySchedule.friday.sportType = "gym";
          s.weeklySchedule.friday.executionLog.adherenceStatus = "missed";
        },
        { meals, waterMl: 1000 },
      );
    },
  ],
];

const buildScenarioGroup12 = (): ScenarioEntry[] => [
  [
    "sport_resistance_pre_workout",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({ id: "res-1", name: "Banana yogurt", energy: 280, protein: 16 }),
      ];
      return buildInput(
        (s) => {
          s.weeklySchedule.friday.hasTraining = true;
          s.weeklySchedule.friday.sportType = "weightlifting";
          s.weeklySchedule.friday.workoutTiming = "evening";
          s.weeklySchedule.friday.trainingDurationMinutes = 60;
        },
        { now: new Date(`${FIXED_DATE}T12:00:00Z`), meals, waterMl: 1200 },
      );
    },
  ],
  [
    "pregnant_cut_caffeine_alcohol_clinical",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "preg-1",
          name: "Espresso pastry wine",
          energy: 420,
          protein: 10,
          carbohydrate: 50,
          total_fat: 18,
          caffeine: 260,
          alcohol: 10,
          loggedAt: `${FIXED_DATE}T08:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.sex = "female";
          s.profile.physiologicalStatus = "pregnant";
          s.profile.goal = "cut";
        },
        { now: new Date(`${FIXED_DATE}T10:00:00Z`), meals, waterMl: 900 },
      );
    },
  ],
];

const buildScenarioGroup13 = (): ScenarioEntry[] => [
  [
    "teen_cut_plant_based_minimal_sun",
    () =>
      buildInput(
        (s) => {
          s.profile.age = 16;
          s.profile.goal = "cut";
          s.profile.sunExposure = "minimal";
          s.profile.foodSources = {
            ...s.profile.foodSources,
            dietaryPattern: "vegan",
          };
        },
        { waterMl: 800 },
      ),
  ],
];

const buildScenarioGroup14 = (): ScenarioEntry[] => [
  [
    "comprehensive_clinical_medications_pack",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "clin-gf",
          name: "Grapefruit and wheat bread",
          energy: 350,
          protein: 12,
          carbohydrate: 65,
          total_fat: 4,
          loggedAt: `${FIXED_DATE}T13:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.age = 68;
          s.profile.goal = "cut";
          s.profile.goalPace = "aggressive";
          s.profile.healthConditions =
            "heart failure, kidney stones, anemia, gout, gerd, pcos, fatty liver, celiac, lactose intolerance, osteoporosis, migraine, gallbladder, hypothyroidism, vitamin d deficiency";
          s.profile.medications =
            "warfarin, semaglutide, statin, prednisone, omeprazole, amoxicillin";
          s.auditLog = [
            {
              id: "audit-p1-1",
              code: "P1_SAFETY_CHECK",
              precedence: "P1",
              status: "needs_confirmation",
              messageKey: "aiRecommendation.recs.conflictNeedsConfirmationBody",
              detail: "Safety check requires user confirmation",
              parserVersion: "1.0.0",
              timestamp: `${FIXED_DATE}T12:00:00Z`,
            },
          ];
        },
        { meals, waterMl: 1100 },
      );
    },
  ],
];

const buildScenarioGroup15 = (): ScenarioEntry[] => [
  [
    "ramadan_legacy_regex_semantic_disabled",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Dinner] = [
        makeFood({
          id: "ram-1",
          name: "Iftar meal",
          energy: 850,
          protein: 45,
          carbohydrate: 90,
          total_fat: 30,
          loggedAt: `${FIXED_DATE}T19:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.semanticParsingEnabled = false;
          s.weeklySchedule.friday.executionLog.mealTimingNotes =
            "ramadan iftar and night shift, heavy late dinner";
          s.weeklySchedule.friday.executionLog.headachesOrSymptoms =
            "mild dizziness and dry mouth dehydration";
        },
        { now: new Date(`${FIXED_DATE}T21:00:00Z`), meals, waterMl: 1000 },
      );
    },
  ],
];

const buildScenarioGroup16 = (): ScenarioEntry[] => [
  [
    "history_patterns_processed_share",
    () =>
      buildInput(undefined, {
        foodHistory: [
          {
            id: "h1",
            name: "Instant noodles",
            day: "2026-12-17",
            timestamp: "2026-12-17T12:00:00Z",
            calories: 450,
            protein: 10,
            carbs: 60,
            fat: 18,
            categoryId: 1,
          } as unknown as FoodLogHistoryEntry,
          {
            id: "h2",
            name: "Chips",
            day: "2026-12-16",
            timestamp: "2026-12-16T15:00:00Z",
            calories: 320,
            protein: 4,
            carbs: 35,
            fat: 19,
            categoryId: 2,
          } as unknown as FoodLogHistoryEntry,
          {
            id: "h3",
            name: "Soda",
            day: "2026-12-16",
            timestamp: "2026-12-16T16:00:00Z",
            calories: 200,
            protein: 0,
            carbs: 50,
            fat: 0,
            categoryId: 3,
          } as unknown as FoodLogHistoryEntry,
        ],
        waterMl: 1200,
      }),
  ],
];

const buildScenarioGroup17 = (): ScenarioEntry[] => [
  [
    "unconfigured_targets_qualitative",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "unc-1",
          name: "Eggs",
          energy: 280,
          protein: 20,
          carbohydrate: 4,
          total_fat: 18,
          loggedAt: `${FIXED_DATE}T08:00:00Z`,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.weightKg = 0;
          s.profile.heightCm = 0;
        },
        { meals, waterMl: 500 },
      );
    },
  ],
  [
    "arabic_locale_output_parity",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Breakfast] = [
        makeFood({
          id: "ar-1",
          name: "Foul medames",
          name_ar: "فول مدمس",
          energy: 420,
          protein: 20,
          carbohydrate: 58,
          total_fat: 10,
          fiber_total: 12,
          loggedAt: `${FIXED_DATE}T08:30:00Z`,
        }),
      ];
      return buildInput(undefined, {
        now: new Date(`${FIXED_DATE}T12:30:00Z`),
        meals,
        waterMl: 900,
      });
    },
    "ar",
  ],
];

const buildScenarioGroup18 = (): ScenarioEntry[] => [
  [
    "slot_timestamp_tie_breaking_and_bulk_under",
    () => {
      const meals = emptyMeals();
      meals[MealTime.Lunch] = [
        makeFood({
          id: "z-item",
          name: "Rice",
          energy: 400,
          protein: 10,
          carbohydrate: 80,
          total_fat: 2,
        }),
        makeFood({
          id: "a-item",
          name: "Chicken",
          energy: 450,
          protein: 50,
          carbohydrate: 5,
          total_fat: 12,
        }),
      ];
      return buildInput(
        (s) => {
          s.profile.goal = "bulk";
        },
        {
          now: new Date(`${FIXED_DATE}T20:00:00Z`),
          meals,
          mealTimestamps: {
            [MealTime.Lunch]: `${FIXED_DATE}T13:00:00Z`,
          },
          waterMl: 2000,
        },
      );
    },
  ],
];

export const buildScenarios = (): ScenarioEntry[] => [
  ...buildScenarioGroup1(),
  ...buildScenarioGroup2(),
  ...buildScenarioGroup3(),
  ...buildScenarioGroup4(),
  ...buildScenarioGroup5(),
  ...buildScenarioGroup6(),
  ...buildScenarioGroup8(),
  ...buildScenarioGroup9(),
  ...buildScenarioGroup10(),
  ...buildScenarioGroup11(),
  ...buildScenarioGroup12(),
  ...buildScenarioGroup13(),
  ...buildScenarioGroup14(),
  ...buildScenarioGroup15(),
  ...buildScenarioGroup16(),
  ...buildScenarioGroup17(),
  ...buildScenarioGroup18(),
];
