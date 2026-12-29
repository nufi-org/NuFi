import Storage from "@/src/storage";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type { GoalPace, NutritionGoal } from "@/src/types/nutritionSystem";
import {
  type ActivityLevelKey,
  getActivityLevelByKey,
} from "@/src/utils/measurementUnits";
import { resolveActiveDailyTargets } from "@/src/utils/nutritionSystem";
import {
  buildGuestUser,
  normalizeOnboardingGoal,
  normalizeOnboardingGoalPace,
} from "./guestUserBuilder";

export interface OnboardingSubmissionValues {
  weightKg: number;
  heightCm: number;
  ageYears: number;
  gender: string;
  activityLevel: ActivityLevelKey;
  goal: NutritionGoal;
  goalPace: GoalPace;
}

interface OnboardingPersistenceInput extends OnboardingSubmissionValues {
  guestFirstName: string;
}

const writeOnboardingStorage = ({
  weightKg,
  heightCm,
  ageYears,
  gender,
  activityLevel,
  goal,
  goalPace,
  guestFirstName,
  bmrKcal,
  tdeeKcal,
  activeTargets,
}: OnboardingPersistenceInput & {
  bmrKcal: number;
  tdeeKcal: number;
  activeTargets: ReturnType<typeof resolveActiveDailyTargets>;
}) => {
  Storage.setItem("USER_WEIGHT", String(weightKg));
  Storage.setItem("USER_HEIGHT", String(heightCm));
  Storage.setItem("USER_AGE", String(ageYears));
  Storage.setItem("USER_GENDER", gender);
  Storage.setItem("USER_FIXED_ACTIVITY", activityLevel);
  Storage.setItem("USER_TARGET_GOAL", goal);
  Storage.setItem("ONBOARDING_COMPLETED", "true");
  Storage.setItem("IS_GUEST", "true");
  Storage.setItem("LOCAL_BMR", String(bmrKcal));
  Storage.setItem("LOCAL_TDEE", String(tdeeKcal));
  Storage.setItem(
    "USER",
    JSON.stringify(
      buildGuestUser({
        measurements: { weightKg, heightCm, ageYears },
        gender,
        activityLevel,
        goal,
        goalPace,
        guestFirstName,
        nutritionalNeed: {
          calories: activeTargets.targetCalories,
          carbs: activeTargets.carbsGrams,
          protein: activeTargets.proteinGrams,
          fat: activeTargets.fatGrams,
        },
      }),
    ),
  );
};

export const persistOnboardingCompletion = (
  input: OnboardingPersistenceInput,
): void => {
  const activityOption = getActivityLevelByKey(input.activityLevel);
  const normalizedGoal = normalizeOnboardingGoal(input.goal);
  const normalizedGoalPace = normalizeOnboardingGoalPace(input.goalPace);

  const store = useNutritionSystemStore.getState();
  store.hydrate();
  store.updateProfile({
    weightKg: input.weightKg,
    heightCm: input.heightCm,
    age: input.ageYears,
    ...(input.gender === "male" || input.gender === "female"
      ? { sex: input.gender }
      : {}),
    goal: normalizedGoal,
    goalPace: normalizedGoalPace,
    standardActivityLevel: activityOption.key,
  });

  const { state: syncedState, plan: syncedPlan } =
    useNutritionSystemStore.getState();
  const activeTargets = resolveActiveDailyTargets(syncedState, syncedPlan);
  writeOnboardingStorage({
    ...input,
    activityLevel: activityOption.key,
    goal: normalizedGoal,
    goalPace: normalizedGoalPace,
    bmrKcal: activeTargets.bmrKcal,
    tdeeKcal: activeTargets.tdeeKcal,
    activeTargets,
  });
  store.flushPersistence();
};
