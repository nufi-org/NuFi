import type { MealTime, SupplementEntryMeta } from "@/src/screens/home/types";

type MealsProps = {
  title: string;
  calories: number;
  mealTime: string;
  startDate: string;
  endDate: string;
  isSupplementCategory?: boolean;
  isFlexibleExtra?: boolean;
  itemCount?: number;
};

type MealSectionProps = {
  mealType: MealTime;
  meals: {
    [key: string]: {
      id: string;
      foodName: string;
      name?: string;
      name_en?: string;
      name_ar?: string;
      energy: number;
      multiplier?: number;
      lowResImage: string;
      category_id?: number;
      wweia_category_number?: number;
      category_description: string;
      category_ar?: string;
      main_food_description?: string;
      main_food_description_ar?: string;
      source?: "food" | "supplement";
      supplementMeta?: SupplementEntryMeta;
    }[];
  };
  energyNeed: number;
  startDate: string;
  endDate: string;
};

export type { MealsProps, MealSectionProps };
