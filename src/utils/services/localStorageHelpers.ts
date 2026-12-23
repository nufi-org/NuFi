import Storage from "@/src/storage";
import { Food as MealFood, MealTime } from "@/src/screens/home/types";
import type { User } from "@/src/query/hooks/useMe";
import type { BuildSupplementFoodInput } from "@/src/utils/nutritionSystem/supplementUtils";

export type DailyTip = {
  id: number;
  title: string;
  content: string;
  image: string;
};

export interface Food {
  carbohydrate: number;
  protein: number;
  fat: number;
  energy: number;
  name: string;
  id: string;
  image: string;
  name_en?: string;
  name_ar?: string;
  categoryId?: number;
  category?: string;
  category_ar?: string;
  fromHistory?: boolean;
  historyTier?: 1 | 2 | 3;
  historyFrequency?: number;
}

export interface PageResponse {
  data: Food[];
  page: number;
  hasNextPage: boolean;
}

export type FoodToInsert = {
  id: string;
  multiplier?: number;
  name?: string;
  name_en?: string;
  name_ar?: string;
  protein?: number;
  carbohydrate?: number;
  fat?: number;
  energy?: number;
  source?: "food" | "supplement";
  supplementInput?: BuildSupplementFoodInput;
};

export type WaterIntake = {
  createdAt: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  day?: string;
  ml: number;
};

export type StoredMeal = {
  id: string;
  mealTime: MealTime;
  createdAt: string;
  loggedAt?: string;
  consumedAt?: string;
  timezone?: string;
  utcOffsetMinutes?: number;
  day?: string;
  mealOrder?: number;
  food: MealFood[];
};

export type MacroSummary = {
  date: string;
  fat: number;
  protein: number;
  carbohydrate: number;
};

export type LocalStorageJSONKey = "MEALS" | "WATER_INTAKES" | "LOCAL_USERS";

export const readStoredJSON = <T>(key: LocalStorageJSONKey, fallback: T): T => {
  const value = Storage.getItem(key);
  if (value === undefined) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    Storage.removeItem(key);
    return fallback;
  }
};

export const writeStoredJSON = (
  key: LocalStorageJSONKey,
  value: unknown,
): void => {
  Storage.setItem(key, JSON.stringify(value));
};

export const readMeals = () => readStoredJSON<StoredMeal[]>("MEALS", []);

export const readWaterIntakes = () =>
  readStoredJSON<WaterIntake[]>("WATER_INTAKES", []);

export const readLocalUsers = (): User[] =>
  readStoredJSON<User[]>("LOCAL_USERS", []);

export const saveLocalUser = (user: User) => {
  const users = readLocalUsers();
  const existingUserIndex = users.findIndex(
    (storedUser) =>
      storedUser.email.toLocaleLowerCase() === user.email.toLocaleLowerCase(),
  );
  if (existingUserIndex === -1) {
    users.push(user);
  } else {
    users[existingUserIndex] = user;
  }
  writeStoredJSON("LOCAL_USERS", users);
};

export const dateKey = (date: string | Date) => {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}/.test(date)) {
    return date.slice(0, 10);
  }
  const parsedDate = typeof date === "string" ? new Date(date) : date;
  const year = parsedDate.getFullYear();
  const month = String(parsedDate.getMonth() + 1).padStart(2, "0");
  const day = String(parsedDate.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const fetchDailyTips = async (): Promise<DailyTip[]> => [
  {
    id: 1,
    title: "Build a balanced plate",
    content:
      "Include a source of protein, whole grains, and vegetables in your meals.",
    image: "",
  },
  {
    id: 2,
    title: "Stay hydrated",
    content: "Keep water nearby and drink regularly throughout the day.",
    image: "",
  },
  {
    id: 3,
    title: "Choose whole foods",
    content:
      "Fruits, vegetables, and minimally processed foods add useful nutrients.",
    image: "",
  },
];
