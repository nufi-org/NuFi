import {
  analyzeMicronutrients,
  createDefaultDayScheduleEntry,
  createDefaultNutritionSystemState,
} from "../index";
import type { DailyTrackedNutritionTotals } from "../capabilities";
import type {
  NutritionSystemState,
  Tier2DailyWorkLevel,
  Tier2ExerciseIntensity,
  Tier2ExerciseType,
} from "@/src/types/nutritionSystem";

const DEFAULT_MICRONUTRIENT_TOTALS: NonNullable<
  DailyTrackedNutritionTotals["micronutrientTotals"]
> = {
  sodium: 1800,
  potassium: 3400,
  magnesium: 410,
  iron: 12,
  zinc: 12,
  vitamin_b1: 1.3,
  vitamin_b2: 1.4,
  vitamin_b3: 18,
  vitamin_b5: 6,
  vitamin_b6: 1.5,
  vitamin_b12: 3.0,
  vitamin_a: 950,
  vitamin_d: 16,
  vitamin_e: 16,
  vitamin_k: 130,
  vitamin_c: 100,
  folate: 420,
  calcium: 1050,
  phosphorus: 900,
  iodine: 160,
  selenium: 65,
  copper: 1100,
};

export const buildLog = (
  date: string,
  overrides: Partial<DailyTrackedNutritionTotals> = {},
): DailyTrackedNutritionTotals => ({
  date,
  mealsCount: 2,
  calories: 2100,
  proteinGrams: 130,
  carbsGrams: 220,
  fatGrams: 70,
  waterMl: 2400,
  hasMicronutrientData: true,
  micronutrientTotals: {
    ...DEFAULT_MICRONUTRIENT_TOTALS,
    ...(overrides.micronutrientTotals ?? {}),
  },
  foodsWithMicroDataCount: 4,
  totalFoodsCount: 4,
  ...overrides,
  ...(overrides.micronutrientTotals
    ? { micronutrientTotals: overrides.micronutrientTotals }
    : {}),
});

export const buildFoodMicroLog = (
  date: string,
  microPatch: Partial<Record<string, number>>,
  extra: Partial<DailyTrackedNutritionTotals> = {},
): DailyTrackedNutritionTotals => {
  const merged = { ...DEFAULT_MICRONUTRIENT_TOTALS, ...microPatch };
  return buildLog(date, {
    micronutrientTotals: merged,
    ...extra,
  });
};

export const buildWaterOnlyLog = ({
  date,
  waterMl = 1500,
}: {
  date: string;
  waterMl?: number;
}): DailyTrackedNutritionTotals =>
  buildLog(date, {
    mealsCount: 0,
    foodMealsCount: 0,
    calories: 0,
    proteinGrams: 0,
    carbsGrams: 0,
    fatGrams: 0,
    waterMl,
    hasMicronutrientData: false,
    hasFoodMicronutrientData: false,
    micronutrientTotals: {},
  });

export const buildSupplementOnlyLog = (
  date: string,
  supplementTotals: Partial<Record<string, number>>,
): DailyTrackedNutritionTotals =>
  buildLog(date, {
    mealsCount: 0,
    foodMealsCount: 0,
    supplementEntriesCount: Object.keys(supplementTotals).length,
    hasSupplementData: true,
    hasMicronutrientData: true,
    hasFoodMicronutrientData: false,
    calories: 0,
    proteinGrams: 0,
    carbsGrams: 0,
    fatGrams: 0,
    micronutrientTotals: supplementTotals,
    foodMicronutrientTotals: {},
    supplementMicronutrientTotals: supplementTotals,
    supplementedNutrientIds: Object.keys(supplementTotals),
  });

export const buildRetinolAssayLog = ({
  date,
  vitaminA,
  preformedRetinolMcg,
}: {
  date: string;
  vitaminA: number;
  preformedRetinolMcg: number;
}): DailyTrackedNutritionTotals =>
  buildFoodMicroLog(
    date,
    { vitamin_a: vitaminA },
    { hasRetinolAssayData: true, preformedRetinolMcg },
  );

export const createEnduranceMissedTier3State = (): NutritionSystemState => {
  const state = createDefaultNutritionSystemState(
    { sex: "female", age: 26, weightKg: 62 },
    "2026-12-10",
    "advanced",
  );
  state.weeklySchedule.thursday = createDefaultDayScheduleEntry("thursday", {
    exertionTier: "high",
    hasTraining: true,
    sportType: "Long Marathon Running",
    trainingDurationMinutes: 85,
    mandatoryWalkingMinutes: 35,
    walkingPace: "brisk",
    executionLog: {
      ...createDefaultDayScheduleEntry("thursday").executionLog,
      adherenceStatus: "as_planned",
      menstrualCyclePhase: "menstrual",
    },
  });
  state.weeklySchedule.friday = createDefaultDayScheduleEntry("friday", {
    exertionTier: "high",
    hasTraining: true,
    sportType: "Running",
    trainingDurationMinutes: 85,
    mandatoryWalkingMinutes: 15,
    executionLog: {
      ...createDefaultDayScheduleEntry("friday").executionLog,
      adherenceStatus: "missed",
    },
  });
  return state;
};

export const createUnsetActivityFallbackState = (): NutritionSystemState => {
  const emptyState = createDefaultNutritionSystemState(
    {
      sex: "male",
      age: 30,
      weightKg: 75,
      doesExercise: false,
      dailyWorkLevel: "desk",
    },
    "2026-12-10",
    "standard",
  );
  emptyState.profile.exerciseType = "" as unknown as Tier2ExerciseType;
  emptyState.profile.exerciseIntensity = "" as unknown as Tier2ExerciseIntensity;
  emptyState.profile.dailyWorkLevel = "" as unknown as Tier2DailyWorkLevel;
  return emptyState;
};

export const findMicro = (
  analysis: ReturnType<typeof analyzeMicronutrients>,
  id: string,
) => {
  const item = analysis.items.find((entry) => entry.id === id);
  if (!item) throw new Error(`Expected micronutrient item ${id}`);
  return item;
};
