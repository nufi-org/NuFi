import Storage from "@/src/storage";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { resolveActiveDailyTargets } from "@/src/utils/nutritionSystem";
import type { CorePhysiologyProfile } from "@/src/types/nutritionSystem";
import { useMutation, useQuery } from "@tanstack/react-query";
import { _queryClient } from "../QueryProvider";

export type WeightHistory = {
  createdAt: string;
  id: string;
  newWeight: number;
  oldWeight: number;
};

export type NutritionalNeed = {
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
};

export type User = {
  email: string;
  height: number;
  weight: number;
  gender: string;
  age: number;
  firstName: string;
  lastName: string;
  nutritionalNeed: NutritionalNeed;
  weightHistory: WeightHistory[];
};

const readUser = (): User | undefined => {
  const storedUser = Storage.getItem("USER");
  if (storedUser === undefined) return undefined;
  try {
    return JSON.parse(storedUser) as User;
  } catch {
    Storage.removeItem("USER");
    return undefined;
  }
};

export const saveUpdatedUser = (changes: Partial<User>): User => {
  const currentUser = readUser();
  if (!currentUser) {
    throw new Error("No local profile is available to update.");
  }

  const nextEmail =
    changes.email?.trim().toLocaleLowerCase() ?? currentUser.email;
  const users = readLocalUserList();
  if (
    nextEmail &&
    users.some(
      (user) =>
        user.email.toLocaleLowerCase() === nextEmail &&
        user.email.toLocaleLowerCase() !==
          currentUser.email.toLocaleLowerCase(),
    )
  ) {
    throw new Error("A local profile already exists for this email.");
  }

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

  const userIndex = users.findIndex(
    (user) => user.email.toLowerCase() === currentUser.email.toLowerCase(),
  );
  if (userIndex >= 0) {
    users[userIndex] = nextUser;
    Storage.setItem("LOCAL_USERS", JSON.stringify(users));
  }
  if (typeof changes.weight === "number") {
    Storage.setItem("USER_WEIGHT", String(changes.weight));
  }
  if (typeof changes.height === "number") {
    Storage.setItem("USER_HEIGHT", String(changes.height));
  }
  if (typeof changes.age === "number") {
    Storage.setItem("USER_AGE", String(changes.age));
  }
  if (typeof changes.gender === "string") {
    Storage.setItem("USER_GENDER", changes.gender);
  }
  Storage.setItem("USER", JSON.stringify(nextUser));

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
      const syncedUser: User = {
        ...nextUser,
        nutritionalNeed: {
          calories: activeTargets.targetCalories,
          protein: activeTargets.proteinGrams,
          fat: activeTargets.fatGrams,
          carbs: activeTargets.carbsGrams,
        },
      };
      Storage.setItem("USER", JSON.stringify(syncedUser));
      return syncedUser;
    }
  }

  return nextUser;
};

const readLocalUserList = (): User[] => {
  const storedUsers = Storage.getItem("LOCAL_USERS");
  if (storedUsers === undefined) return [];
  try {
    return JSON.parse(storedUsers) as User[];
  } catch {
    Storage.removeItem("LOCAL_USERS");
    return [];
  }
};

const useMe = () => {
  const {
    data: me,
    isLoading,
    isError,
  } = useQuery<User | undefined, Error>({
    queryKey: ["me"],
    queryFn: readUser,
    staleTime: 1000 * 60 * 60 * 24,
  });

  const {
    mutate: updateMe,
    isSuccess: updateSuccess,
    isError: updateError,
    isPending: updatePending,
    error: updateErrorDetails,
  } = useMutation<User, Error, Partial<User>>({
    mutationFn: async (changes) => saveUpdatedUser(changes),
    onSuccess: (updatedUser) => {
      _queryClient.setQueryData(["me"], updatedUser);
    },
  });

  return {
    me,
    isLoading,
    isError,
    updateMe,
    updateError,
    updateSuccess,
    updatePending,
    updateErrorDetails,
  };
};

export default useMe;
