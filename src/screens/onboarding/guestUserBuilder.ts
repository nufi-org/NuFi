import type { NutritionalNeed, User } from "@/src/query/hooks/userStorage";
import type {
  BiologicalSex,
  GoalPace,
  IntegratedNutritionPlan,
  NutritionGoal,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import type { ActivityLevelKey } from "@/src/utils/measurementUnits";
import {
  computeIntegratedNutritionPlan,
  createDefaultNutritionSystemState,
  resolveActiveDailyTargets,
} from "@/src/utils/nutritionSystem";
import type { BodyMeasurements } from "./measurementValidation";

export const DEFAULT_ONBOARDING_GOAL: NutritionGoal = "maintain";
export const DEFAULT_ONBOARDING_GOAL_PACE: GoalPace = "moderate";

export type GuestUser = User & {
  goal: NutritionGoal;
  goalPace: GoalPace;
};

export type GuestUserBuildInput = {
  measurements: BodyMeasurements;
  gender: string;
  activityLevel: ActivityLevelKey;
  goal?: NutritionGoal | string | null;
  goalPace?: GoalPace | string | null;
  guestFirstName: string;
  nutritionalNeed?: NutritionalNeed;
};

const VALID_ONBOARDING_GOALS = new Set<NutritionGoal>([
  "cut",
  "bulk",
  "maintain",
]);
const VALID_ONBOARDING_GOAL_PACES = new Set<GoalPace>([
  "conservative",
  "moderate",
  "aggressive",
]);

export const normalizeOnboardingGoal = (rawGoal: unknown): NutritionGoal => {
  if (typeof rawGoal === "string" && VALID_ONBOARDING_GOALS.has(rawGoal as NutritionGoal)) {
    return rawGoal as NutritionGoal;
  }
  return DEFAULT_ONBOARDING_GOAL;
};

export const normalizeOnboardingGoalPace = (rawPace: unknown): GoalPace => {
  if (typeof rawPace === "string" && VALID_ONBOARDING_GOAL_PACES.has(rawPace as GoalPace)) {
    return rawPace as GoalPace;
  }
  return DEFAULT_ONBOARDING_GOAL_PACE;
};

const toBiologicalSex = (gender: string): BiologicalSex | undefined =>
  gender === "male" || gender === "female" ? gender : undefined;

export const computeOnboardingNutritionPlan = (params: {
  measurements: BodyMeasurements;
  gender: string;
  activityLevel: ActivityLevelKey;
  goal?: NutritionGoal | string | null;
  goalPace?: GoalPace | string | null;
}): {
  state: NutritionSystemState;
  plan: IntegratedNutritionPlan;
  nutritionalNeed: NutritionalNeed;
} => {
  const goal = normalizeOnboardingGoal(params.goal);
  const goalPace = normalizeOnboardingGoalPace(params.goalPace);
  const sex = toBiologicalSex(params.gender);

  const state = createDefaultNutritionSystemState({
    weightKg: params.measurements.weightKg,
    heightCm: params.measurements.heightCm,
    age: params.measurements.ageYears,
    ...(sex ? { sex } : {}),
    standardActivityLevel: params.activityLevel,
    goal,
    goalPace,
  });

  const plan = computeIntegratedNutritionPlan(state);
  const targets = resolveActiveDailyTargets(state, plan);

  return {
    state,
    plan,
    nutritionalNeed: {
      calories: targets.targetCalories,
      carbs: targets.carbsGrams,
      protein: targets.proteinGrams,
      fat: targets.fatGrams,
    },
  };
};

export const buildGuestUser = (input: GuestUserBuildInput): GuestUser => {
  const goal = normalizeOnboardingGoal(input.goal);
  const goalPace = normalizeOnboardingGoalPace(input.goalPace);

  const nutritionalNeed =
    input.nutritionalNeed ??
    computeOnboardingNutritionPlan({
      measurements: input.measurements,
      gender: input.gender,
      activityLevel: input.activityLevel,
      goal,
      goalPace,
    }).nutritionalNeed;

  return {
    email: "",
    firstName: input.guestFirstName,
    lastName: "",
    height: input.measurements.heightCm,
    weight: input.measurements.weightKg,
    age: input.measurements.ageYears,
    gender: input.gender,
    goal,
    goalPace,
    nutritionalNeed,
    weightHistory: [],
  };
};
