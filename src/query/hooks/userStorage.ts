import Storage from "@/src/storage";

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

export const readUser = (): User | undefined => {
  const storedUser = Storage.getItem("USER");
  if (storedUser === undefined) return undefined;
  try {
    return JSON.parse(storedUser) as User;
  } catch {
    Storage.removeItem("USER");
    return undefined;
  }
};

export const readLocalUserList = (): User[] => {
  const storedUsers = Storage.getItem("LOCAL_USERS");
  if (storedUsers === undefined) return [];
  try {
    return JSON.parse(storedUsers) as User[];
  } catch {
    Storage.removeItem("LOCAL_USERS");
    return [];
  }
};

export const writeUser = (user: User): void => {
  Storage.setItem("USER", JSON.stringify(user));
};

export const writeLocalUserList = (users: User[]): void => {
  Storage.setItem("LOCAL_USERS", JSON.stringify(users));
};

export const persistUserMeasurementFields = (changes: Partial<User>): void => {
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
};
