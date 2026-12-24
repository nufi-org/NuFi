import {
  computeMicronutrients,
  computeMicronutrientsForLoad,
  MICRONUTRIENT_SCIENTIFIC_SPECS,
  roundTo,
  type MicronutrientLoadOptions,
} from "../micronutrientsModel/loadScaling";
import {
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
} from "../index";
import type { CorePhysiologyProfile } from "@/src/types/nutritionSystem";

const makeProfile = (
  patch: Partial<CorePhysiologyProfile> = {},
): CorePhysiologyProfile => ({
  ...createDefaultNutritionSystemState().profile,
  ...patch,
});

describe("loadScaling golden characterization", () => {
  it("matches golden outputs across age bands, demographics, sports, work loads, sweat levels, and upper limits", () => {
    const scenarios: readonly [
      string,
      CorePhysiologyProfile,
      number,
      boolean | MicronutrientLoadOptions,
    ][] = [
      ["teen_male_14_baseline", makeProfile({ sex: "male", age: 14, weightKg: 54 }), 0, false],
      ["young_adult_male_25_endurance_heavy", makeProfile({ sex: "male", age: 25, weightKg: 74 }), 65, {
        sportProfile: "endurance",
        workoutIntensity: "heavy",
        workIntensity: "standing",
        hasTrainingDay: true,
        dailySweatMinutes: 75,
      }],
      ["adult_female_35_explosive_very_heavy_menstrual", makeProfile({ sex: "female", age: 35, weightKg: 62 }), 85, {
        sportProfile: "explosive",
        workoutIntensity: "very_heavy",
        workIntensity: "moderate_active",
        hasTrainingDay: true,
        menstrualPhaseActive: true,
        dailySweatMinutes: 85,
      }],
      ["adult_female_52_post_51_plant_protein_only", makeProfile({
        sex: "female",
        age: 52,
        weightKg: 63,
        foodSources: {
          dietaryPattern: "omnivore",
          proteinSources: ["legumes", "tofu"],
          fatSources: [],
          fiberSources: [],
          notes: "",
        },
      }), 30, {
        sportProfile: "resistance",
        workoutIntensity: "moderate",
        workIntensity: "light_movement",
        hasTrainingDay: true,
      }],
      ["older_male_75_vegan_heavy_work", makeProfile({
        sex: "male",
        age: 75,
        weightKg: 72,
        sunExposure: "minimal",
        foodSources: {
          dietaryPattern: "vegan",
          proteinSources: ["legumes"],
          fatSources: [],
          fiberSources: [],
          notes: "",
        },
      }), 50, {
        sportProfile: "mixed",
        workoutIntensity: "heavy",
        workIntensity: "heavy_physical",
        hasTrainingDay: true,
      }],
      ["pregnant_teen_vegan_ul_cap", makeProfile({
        sex: "female",
        age: 17,
        weightKg: 58,
        physiologicalStatus: "pregnant",
        foodSources: {
          dietaryPattern: "vegan",
          proteinSources: ["legumes", "tofu"],
          fatSources: [],
          fiberSources: [],
          notes: "",
        },
      }), 45, { veganOverride: true, hasTrainingDay: true, sportProfile: "endurance", workoutIntensity: "heavy" }],
      ["lactating_adult_31_rest_day", makeProfile({
        sex: "female",
        age: 31,
        weightKg: 65,
        physiologicalStatus: "lactating",
      }), 0, { isRestDay: true, hasTrainingDay: false }],
      ["invalid_age_weight_exertion_sanitization", makeProfile({
        sex: "male",
        age: -5,
        weightKg: Number.NaN,
      }), -20, { dailySweatMinutes: Number.NaN }],
    ];

    const snapshot = Object.fromEntries(
      scenarios.map(([name, profile, exertion, opts]) => [
        name,
        computeMicronutrientsForLoad(profile, exertion, opts),
      ]),
    );

    expect(snapshot).toMatchSnapshot();
    expect(MICRONUTRIENT_SCIENTIFIC_SPECS.sodium.ulScope).toBe("cdrr");
    expect(roundTo(1.234, 2)).toBe(1.23);
  });

  it("matches golden output for weekly schedule with adjusted, missed, and menstrual entries", () => {
    const state = createDefaultNutritionSystemState({ sex: "female", age: 29, weightKg: 61 });
    state.weeklySchedule.sunday = createDefaultDayScheduleEntry("sunday", {
      exertionTier: "high",
      hasTraining: true,
      trainingDurationMinutes: 80,
      mandatoryWalkingMinutes: 30,
      executionLog: {
        ...createDefaultDayScheduleEntry("sunday").executionLog,
        adherenceStatus: "adjusted",
        stateTags: ["menstrual_shift"],
      },
    });
    state.weeklySchedule.wednesday = createDefaultDayScheduleEntry("wednesday", {
      exertionTier: "high",
      hasTraining: true,
      trainingDurationMinutes: 60,
      executionLog: {
        ...createDefaultDayScheduleEntry("wednesday").executionLog,
        adherenceStatus: "missed",
      },
    });
    expect(
      computeMicronutrients(state.profile, state.weeklySchedule),
    ).toMatchSnapshot();
  });
});
