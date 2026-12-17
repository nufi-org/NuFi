import type { SupplementEntryMeta } from "@/src/screens/home/types";

type MealsProps = {
  title: string;
  calories: number;
  mealTime: string;
  startDate: string;
  endDate: string;
  isSupplementCategory?: boolean;
  itemCount?: number;
};

type MealSectionProps = {
  mealType: "breakfast" | "lunch" | "dinner" | "supplements";
  meals: {
    [key: string]: {
      id: string;
      foodName: string;
      energy: number;
      multiplier?: number;
      lowResImage: string;
      category_description: string;
      source?: "food" | "supplement";
      supplementMeta?: SupplementEntryMeta;
    }[];
  };
  energyNeed: number;
  startDate: string;
  endDate: string;
};

export type { MealsProps, MealSectionProps };
