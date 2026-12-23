import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type { CorePhysiologyProfile } from "@/src/types/nutritionSystem";
import { resolveActiveDailyTargets } from "@/src/utils/nutritionSystem";
import { _queryClient } from "../QueryProvider";
import {
  persistUserMeasurementFields,
  readLocalUserList,
  readUser,
  writeLocalUserList,
  writeUser,
  type User,
} from "./userStorage";

type ValidatedUserUpdate = {
  currentUser: User;
  nextEmail: string;
};

const normalizeEmail = (email?: string): string =>
  email?.trim().toLowerCase() ?? "";

const isPositiveFinite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

const isEmailTaken = (
  users: User[],
  currentEmail: string,
  nextEmail: string,
): boolean => {
  if (!nextEmail) return false;
  const currentNormalized = normalizeEmail(currentEmail);
  return users.some((user) => {
    const candidate = normalizeEmail(user.email);
    return candidate === nextEmail && candidate !== currentNormalized;
  });
};

const validateUserUpdate = (
  currentUser: User | undefined,
  changes: Partial<User>,
  users: User[],
): ValidatedUserUpdate => {
  if (!currentUser) {
    throw new Error("No local profile is available to update.");
  }

  const nextEmail = normalizeEmail(changes.email) || currentUser.email;
  if (isEmailTaken(users, currentUser.email, normalizeEmail(nextEmail))) {
    throw new Error("A local profile already exists for this email.");
  }

  return { currentUser, nextEmail };
};

const mergeUserProfile = (
  currentUser: User,
  changes: Partial<User>,
  nextEmail: string,
): User => {
  const existingHistory = currentUser.weightHistory ?? [];
  const weightChanged =
    typeof changes.weight === "number" && changes.weight !== currentUser.weight;

  const weightHistory = weightChanged
    ? [
        ...existingHistory,
        {
          id: `weight-${Date.now()}`,
          createdAt: new Date().toISOString(),
          oldWeight: currentUser.weight,
          newWeight: changes.weight as number,
        },
      ]
    : existingHistory;

  return {
    ...currentUser,
    ...changes,
    email: nextEmail,
    weightHistory,
  };
};

const buildPhysiologyPatch = (
  changes: Partial<User>,
): Partial<CorePhysiologyProfile> => {
  const profilePatch: Partial<CorePhysiologyProfile> = {};

  if (isPositiveFinite(changes.weight)) {
    profilePatch.weightKg = changes.weight;
  }
  if (isPositiveFinite(changes.height)) {
    profilePatch.heightCm = changes.height;
  }
  if (isPositiveFinite(changes.age)) {
    profilePatch.age = changes.age;
  }
  if (changes.gender === "male" || changes.gender === "female") {
    profilePatch.sex = changes.gender;
  }

  return profilePatch;
};

const updateLocalUserDirectory = (
  users: User[],
  currentEmail: string,
  nextUser: User,
): void => {
  const targetEmail = normalizeEmail(currentEmail);
  const userIndex = users.findIndex(
    (user) => normalizeEmail(user.email) === targetEmail,
  );
  if (userIndex < 0) return;

  users[userIndex] = nextUser;
  writeLocalUserList(users);
};

const syncNutritionProfileIfNeeded = (
  nextUser: User,
  changes: Partial<User>,
): User => {
  const profilePatch = buildPhysiologyPatch(changes);
  if (Object.keys(profilePatch).length === 0) {
    return nextUser;
  }

  const store = useNutritionSystemStore.getState();
  store.hydrate();
  store.updateProfile(profilePatch);

  if (changes.nutritionalNeed) {
    return nextUser;
  }

  const updatedStore = useNutritionSystemStore.getState();
  const activeTargets = resolveActiveDailyTargets(
    updatedStore.state,
    updatedStore.plan,
  );

  const finalUser: User = {
    ...nextUser,
    nutritionalNeed: {
      calories: activeTargets.targetCalories,
      protein: activeTargets.proteinGrams,
      fat: activeTargets.fatGrams,
      carbs: activeTargets.carbsGrams,
    },
  };
  writeUser(finalUser);
  return finalUser;
};

export const saveUpdatedUser = (changes: Partial<User>): User => {
  const users = readLocalUserList();
  const { currentUser, nextEmail } = validateUserUpdate(
    readUser(),
    changes,
    users,
  );
  const nextUser = mergeUserProfile(currentUser, changes, nextEmail);

  updateLocalUserDirectory(users, currentUser.email, nextUser);
  persistUserMeasurementFields(changes);
  writeUser(nextUser);

  const finalUser = syncNutritionProfileIfNeeded(nextUser, changes);
  _queryClient.setQueryData(["me"], finalUser);
  return finalUser;
};
