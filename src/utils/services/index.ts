import {
  FOOD_CATALOG,
  findFood,
  LocalFoodDetails,
} from "@/src/mocks/foodCatalog";
import { SEARCH_FOOD_BY_IMAGE_API } from "@/src/constants/Api";
import Storage from "@/src/storage";
import { Food as MealFood, MealTime } from "@/src/screens/home/types";
import type { User } from "@/src/query/hooks/useMe";
import { File, UploadType } from "expo-file-system";
import { Platform } from "react-native";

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
}

export interface PageResponse {
  data: Food[];
  page: number;
}

export type FoodToInsert = {
  id: string;
  multiplier?: number;
  name?: string;
  protein?: number;
  carbohydrate?: number;
  fat?: number;
  energy?: number;
};

export type WaterIntake = {
  createdAt: string;
  day?: string;
  ml: number;
};

type StoredMeal = {
  id: string;
  mealTime: MealTime;
  createdAt: string;
  day?: string;
  food: MealFood[];
};

type MacroSummary = {
  date: string;
  fat: number;
  protein: number;
  carbohydrate: number;
};

const readStoredValue = <T>(key: "MEALS" | "WATER_INTAKES", fallback: T): T => {
  const value = Storage.getItem(key);
  if (value === undefined) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    Storage.removeItem(key);
    return fallback;
  }
};

const readMeals = () => readStoredValue<StoredMeal[]>("MEALS", []);
const readWaterIntakes = () =>
  readStoredValue<WaterIntake[]>("WATER_INTAKES", []);
export const readLocalUsers = (): User[] => {
  const users = Storage.getItem("LOCAL_USERS");
  if (users === undefined) return [];
  try {
    return JSON.parse(users) as User[];
  } catch {
    Storage.removeItem("LOCAL_USERS");
    return [];
  }
};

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
  Storage.setItem("LOCAL_USERS", JSON.stringify(users));
};

const dateKey = (date: string | Date) => {
  if (typeof date === "string" && /^\d{4}-\d{2}-\d{2}/.test(date)) {
    return date.slice(0, 10);
  }
  const parsedDate = typeof date === "string" ? new Date(date) : date;
  const year = parsedDate.getFullYear();
  const month = String(parsedDate.getMonth() + 1).padStart(2, "0");
  const day = String(parsedDate.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const searchFood = (food: LocalFoodDetails): Food => ({
  id: food.id,
  name: food.name,
  carbohydrate: food.carbohydrate,
  protein: food.protein,
  fat: food.fat,
  energy: food.energy,
  image: food.image,
});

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

export const fetchFoodSearch = async ({
  searchTerm,
  page,
}: {
  searchTerm: string;
  page: number;
}): Promise<PageResponse> => {
  const normalizedTerm = searchTerm.trim().toLocaleLowerCase();
  const matchingFoods = normalizedTerm
    ? FOOD_CATALOG.filter((food) =>
        food.name.toLocaleLowerCase().includes(normalizedTerm),
      )
    : FOOD_CATALOG;
  const pageSize = 20;
  const start = (page - 1) * pageSize;

  return {
    data: matchingFoods.slice(start, start + pageSize).map(searchFood),
    page,
  };
};

export const fetchFoodDetails = async (
  foodId: string,
): Promise<LocalFoodDetails> => {
  const food = findFood(foodId);
  if (!food) {
    throw new Error(`Food "${foodId}" is not available in the local catalog.`);
  }
  return food;
};

export const fetchMeals = async ({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}): Promise<Record<MealTime, MealFood[]>> => {
  const mealsByTime: Record<MealTime, MealFood[]> = {
    [MealTime.Breakfast]: [],
    [MealTime.Lunch]: [],
    [MealTime.Dinner]: [],
  };
  const start = dateKey(startDate);
  const end = dateKey(endDate);

  readMeals()
    .filter((meal) => {
      const mealDate = meal.day ?? dateKey(meal.createdAt);
      return mealDate >= start && mealDate <= end;
    })
    .forEach((meal) => {
      mealsByTime[meal.mealTime].push(...meal.food);
    });

  return mealsByTime;
};

export const insertMeal = async ({
  mealTime,
  foods,
  date,
}: {
  mealTime: string;
  foods: FoodToInsert[];
  date: Date;
}) => {
  if (!Object.values(MealTime).includes(mealTime as MealTime)) {
    throw new Error(`Invalid meal time: ${mealTime}`);
  }
  if (!foods.length) {
    throw new Error("Select at least one food before saving a meal.");
  }

  const mealFoods = foods.map(({ id, multiplier = 1 }) => {
    const food = findFood(id);
    if (food) return { ...food, multiplier };

    const customFood = foods.find((item) => item.id === id);
    if (
      customFood?.name &&
      customFood.protein !== undefined &&
      customFood.carbohydrate !== undefined &&
      customFood.fat !== undefined &&
      customFood.energy !== undefined
    ) {
      const template = FOOD_CATALOG[0];
      return {
        ...template,
        id,
        name: customFood.name,
        protein: customFood.protein,
        carbohydrate: customFood.carbohydrate,
        fat: customFood.fat,
        energy: customFood.energy,
        multiplier,
      };
    }
    throw new Error(`Food "${id}" is not available in the local catalog.`);
  });
  const id = `meal-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const meals = readMeals();
  meals.push({
    id,
    mealTime: mealTime as MealTime,
    createdAt: date.toISOString(),
    day: dateKey(date),
    food: mealFoods,
  });
  Storage.setItem("MEALS", JSON.stringify(meals));

  return { status: true, payload: { id } };
};

export const fetchWater = async (date: string) => {
  const dailyIntakes = readWaterIntakes().filter(
    (intake) => (intake.day ?? dateKey(intake.createdAt)) === dateKey(date),
  );
  return {
    date,
    daily_intakes: dailyIntakes.map((intake) => ({
      createdAt: new Date(intake.createdAt),
      ml: intake.ml,
    })),
    daily_total: dailyIntakes.reduce((total, intake) => total + intake.ml, 0),
  };
};

export const addWater = async ({
  amount,
  date,
}: {
  amount: number;
  date: Date;
}) => {
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error("Water amount must be greater than zero.");
  }
  const intakes = readWaterIntakes();
  intakes.push({
    createdAt: date.toISOString(),
    day: dateKey(date),
    ml: amount,
  });
  Storage.setItem("WATER_INTAKES", JSON.stringify(intakes));
  return fetchWater(dateKey(date));
};

export const fetchSummary = async (
  startDate: string,
  endDate: string,
): Promise<MacroSummary[]> => {
  const start = dateKey(startDate);
  const end = dateKey(endDate);
  const summaries = new Map<string, MacroSummary>();

  readMeals()
    .filter((meal) => {
      const mealDate = meal.day ?? dateKey(meal.createdAt);
      return mealDate >= start && mealDate <= end;
    })
    .forEach((meal) => {
      const key = meal.day ?? dateKey(meal.createdAt);
      const summary = summaries.get(key) ?? {
        date: key,
        fat: 0,
        protein: 0,
        carbohydrate: 0,
      };
      meal.food.forEach((food) => {
        summary.fat += food.total_fat * food.multiplier;
        summary.protein += food.protein * food.multiplier;
        summary.carbohydrate += food.carbohydrate * food.multiplier;
      });
      summaries.set(key, summary);
    });

  return [...summaries.values()];
};

export const fetchAiRecommendation = async (date: string) => {
  const [meals, summary] = await Promise.all([
    fetchMeals({ startDate: date, endDate: date }),
    fetchSummary(date, date),
  ]);
  const totals = summary[0] ?? {
    fat: 0,
    protein: 0,
    carbohydrate: 0,
  };
  const calorieTotal = Object.values(meals)
    .flat()
    .reduce((total, food) => total + food.energy * food.multiplier, 0);

  return {
    comments: calorieTotal
      ? `You logged about ${Math.round(calorieTotal)} calories today.`
      : "Start by logging a meal to see your daily nutrition summary.",
    "healthiness-point": Math.min(
      10,
      Math.round((totals.protein + totals.carbohydrate + totals.fat) / 20),
    ),
    suggestions:
      totals.protein < 20
        ? "Consider including a protein-rich food in your next meal."
        : "Keep building balanced meals and drinking water throughout the day.",
  };
};

export const fetchSearchFoodByImage = async (
  image: string,
  onProgress: (progress: number) => void,
) => {
  if (Platform.OS === "web") {
    throw new Error("Food photo analysis is available in the mobile app only.");
  }
  if (!image || image === "local-camera-preview") {
    throw new Error("A real photo is required for food analysis.");
  }

  const response = await new File(image).upload(SEARCH_FOOD_BY_IMAGE_API, {
    fieldName: "image",
    mimeType: "image/jpeg",
    uploadType: UploadType.MULTIPART,
    onProgress: ({ bytesSent, totalBytes }) => {
      if (totalBytes > 0) {
        onProgress(bytesSent / totalBytes);
      }
    },
  });

  if (response.status < 200 || response.status >= 300) {
    throw new Error(`Food analysis failed (HTTP ${response.status}).`);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(response.body);
  } catch {
    throw new Error("Food analysis returned an invalid response.");
  }

  if (
    typeof payload !== "object" ||
    payload === null ||
    !("data" in payload) ||
    !Array.isArray(payload.data)
  ) {
    throw new Error("Food analysis returned no valid food results.");
  }

  const foods = payload.data.map((item): Food => {
    if (
      typeof item !== "object" ||
      item === null ||
      !("id" in item) ||
      !("name" in item)
    ) {
      throw new Error("Food analysis returned an invalid food item.");
    }

    const food = item as Record<string, unknown>;
    const carbohydrate = food.carbohydrate ?? food.carbonhydrate;
    if (
      typeof food.id !== "string" ||
      typeof food.name !== "string" ||
      typeof carbohydrate !== "number" ||
      typeof food.protein !== "number" ||
      typeof food.fat !== "number" ||
      typeof food.energy !== "number" ||
      typeof food.image !== "string"
    ) {
      throw new Error("Food analysis returned an incomplete food item.");
    }

    return {
      id: food.id,
      name: food.name,
      carbohydrate,
      protein: food.protein,
      fat: food.fat,
      energy: food.energy,
      image: food.image,
    };
  });

  onProgress(1);
  return { data: foods };
};
