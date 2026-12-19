import type { Food, MealTime } from "@/src/screens/home/types";
import type { NutritionSystemState } from "@/src/types/nutritionSystem";

export type DailyTipCategory =
  | "food_science"
  | "bioavailability"
  | "behavior"
  | "timing"
  | "recovery"
  | "prep";

export interface DailyTipTextRef {
  key: string;
  params?: Record<string, string | number>;
}

export interface PersonalizedDailyTip {
  id: string;
  category: DailyTipCategory;
  priorityScore: number;
  titleRef: DailyTipTextRef;
  bodyRef: DailyTipTextRef;
  whyRef: DailyTipTextRef;
  sourceLabel: string;
  sourceYear: string;
  studySummaryRef: DailyTipTextRef;
  actionTagRef: DailyTipTextRef;
  isTimeSensitive: boolean;
}

export interface DailyTipsEngineInput {
  date: string;
  now?: Date;
  nutritionState: NutritionSystemState;
  meals: Partial<Record<MealTime | string, Food[]>>;
  waterMl?: number;
  maxTips?: number;
}
