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

const validateUserUpdate = (
  currentUser: User | undefined,
  changes: Partial<User>,
  users: User[],
): ValidatedUserUpdate => {
  if (!currentUser) {
    throw new Error("No local profile is available to update.");
  }

  const nextEmail =
    changes.email?.trim().toLocaleLowerCase() ?? currentUser.email;
  const emailTaken =
    Boolean(nextEmail) &&
    users.some(
      (user) =>
        user.email.toLocaleLowerCase() === nextEmail &&
        user.email.toLocaleLowerCase() !==
          currentUser.email.toLocaleLowerCase(),
    );

  if (emailTaken) {
    throw new Error("A local profile already exists for this email.");
  }

  return { currentUser, nextEmail };
};

const mergeUserProfile = (
  currentUser: User,
  changes: Partial<User>,
  nextEmail: string,
): User => {
  const nextUser: User = {
    ...currentUser,
    ...changes,
    email: nextEmail,
    weightHistory: currentUser.weightHistory ?? [],
  };

  if (
    typeof changes.weight === "number" &&
    changes.weight !== currentUser.weight
  ) {
    nextUser.weightHistory = [
      ...nextUser.weightHistory,
      {
        id: `weight-${Date.now()}`,
        createdAt: new Date().toISOString(),
        oldWeight: currentUser.weight,
        newWeight: changes.weight,
      },
    ];
  }

  return nextUser;
};

const buildPhysiologyPatch = (
  changes: Partial<User>,
): Partial<CorePhysiologyProfile> => {
  const profilePatch: Partial<CorePhysiologyProfile> = {};

  if (
    typeof changes.weight === "number" &&
    Number.isFinite(changes.weight) &&
    changes.weight > 0
  ) {
    profilePatch.weightKg = changes.weight;
  }
  if (
    typeof changes.height === "number" &&
    Number.isFinite(changes.height) &&
    changes.height > 0
  ) {
    profilePatch.heightCm = changes.height;
  }
  if (
    typeof changes.age === "number" &&
    Number.isFinite(changes.age) &&
    changes.age > 0
  ) {
    profilePatch.age = changes.age;
  }
  if (changes.gender === "male" || changes.gender === "female") {
    profilePatch.sex = changes.gender;
  }

  return profilePatch;
};

const persistAndSyncUser = (
  currentUser: User,
  nextUser: User,
  changes: Partial<User>,
  users: User[],
): User => {
  const userIndex = users.findIndex(
    (user) => user.email.toLowerCase() === currentUser.email.toLowerCase(),
  );
  if (userIndex >= 0) {
    users[userIndex] = nextUser;
    writeLocalUserList(users);
  }

  persistUserMeasurementFields(changes);
  writeUser(nextUser);

  let finalUser = nextUser;
  const profilePatch = buildPhysiologyPatch(changes);

  if (Object.keys(profilePatch).length > 0) {
    const store = useNutritionSystemStore.getState();
    store.hydrate();
    store.updateProfile(profilePatch);
    const updatedStore = useNutritionSystemStore.getState();
    const activeTargets = resolveActiveDailyTargets(
      updatedStore.state,
      updatedStore.plan,
    );
    if (!changes.nutritionalNeed) {
      finalUser = {
        ...nextUser,
        nutritionalNeed: {
          calories: activeTargets.targetCalories,
          protein: activeTargets.proteinGrams,
          fat: activeTargets.fatGrams,
          carbs: activeTargets.carbsGrams,
        },
      };
      writeUser(finalUser);
    }
  }

  _queryClient.setQueryData(["me"], finalUser);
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
  return persistAndSyncUser(currentUser, nextUser, changes, users);
};
