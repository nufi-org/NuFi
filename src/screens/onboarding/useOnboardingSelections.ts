import Storage from "@/src/storage";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type { GoalPace, NutritionGoal } from "@/src/types/nutritionSystem";
import type { ActivityLevelKey } from "@/src/utils/measurementUnits";
import { useCallback, useState } from "react";
import {
  DEFAULT_ONBOARDING_GOAL,
  DEFAULT_ONBOARDING_GOAL_PACE,
  normalizeOnboardingGoal,
  normalizeOnboardingGoalPace,
} from "./guestUserBuilder";
import type { InitialOnboardingSnapshot } from "./measurementValidation";

const resolveInitialGoal = (
  initialSnapshot: InitialOnboardingSnapshot,
): NutritionGoal => {
  const storedProfileGoal =
    useNutritionSystemStore.getState().state.profile?.goal;
  if (!initialSnapshot.hasCompletedBefore) return DEFAULT_ONBOARDING_GOAL;
  const rawStoredGoal = Storage.getItem("USER_TARGET_GOAL");
  return normalizeOnboardingGoal(rawStoredGoal || storedProfileGoal);
};

const resolveInitialGoalPace = (
  initialSnapshot: InitialOnboardingSnapshot,
): GoalPace => {
  if (!initialSnapshot.hasCompletedBefore) return DEFAULT_ONBOARDING_GOAL_PACE;
  const storedProfilePace =
    useNutritionSystemStore.getState().state.profile?.goalPace;
  return normalizeOnboardingGoalPace(storedProfilePace);
};

export const useOnboardingSelections = (
  initialSnapshot: InitialOnboardingSnapshot,
) => {
  const [gender, setGender] = useState<string>(initialSnapshot.gender);
  const [activityLevel, setActivityLevel] = useState<ActivityLevelKey>(
    initialSnapshot.activityLevel,
  );
  const [goal, setGoal] = useState<NutritionGoal>(() =>
    resolveInitialGoal(initialSnapshot),
  );
  const [goalPace, setGoalPace] = useState<GoalPace>(() =>
    resolveInitialGoalPace(initialSnapshot),
  );

  const handleGenderSelect = useCallback((selectedGender: string) => {
    setGender(selectedGender);
    Storage.setItem("USER_GENDER", selectedGender);
  }, []);

  const handleActivitySelect = useCallback(
    (selectedActivity: ActivityLevelKey) => {
      setActivityLevel(selectedActivity);
      Storage.setItem("USER_FIXED_ACTIVITY", selectedActivity);
    },
    [],
  );

  const handleGoalSelect = useCallback((nextGoal: NutritionGoal) => {
    const normalized = normalizeOnboardingGoal(nextGoal);
    setGoal(normalized);
    Storage.setItem("USER_TARGET_GOAL", normalized);
  }, []);

  const handleGoalPaceSelect = useCallback((nextPace: GoalPace) => {
    const normalized = normalizeOnboardingGoalPace(nextPace);
    setGoalPace(normalized);
  }, []);

  return {
    gender,
    activityLevel,
    goal,
    goalPace,
    handleGenderSelect,
    handleActivitySelect,
    handleGoalSelect,
    handleGoalPaceSelect,
  };
};
