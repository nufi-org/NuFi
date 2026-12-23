import type { Food, MealTime } from "@/src/screens/home/types";

type MealsProps = {
  title: string;
  calories: number;
  targetCalories?: number;
  deltaCalories?: number;
  isLocked?: boolean;
  isPastDay?: boolean;
  mealTime: string;
  startDate: string;
  endDate: string;
  isSupplementCategory?: boolean;
  isFlexibleExtra?: boolean;
  itemCount?: number;
  isEditorOpen?: boolean;
  onToggleLock?: (slotId: string) => void;
  onToggleEditor?: (slotId: string) => void;
  onApplyTarget?: (slotId: string, nextTarget: number) => void;
  onAbsorbDelta?: (slotId: string, deltaKcal: number) => void;
};

type MealSectionProps = {
  mealType: MealTime;
  slotLabelOverride?: string;
  meals: {
    [key: string]: Food[];
  };
  consumedFromSnapshot?: number;
  energyNeed: number;
  deltaCalories?: number;
  isLocked?: boolean;
  isPastDay?: boolean;
  isEditorOpen?: boolean;
  onToggleLock?: (slotId: string) => void;
  onToggleEditor?: (slotId: string) => void;
  onApplyTarget?: (slotId: string, nextTarget: number) => void;
  onAbsorbDelta?: (slotId: string, deltaKcal: number) => void;
  onEditItem?: (item: Food, mealTime: MealTime) => void;
  startDate: string;
  endDate: string;
};

export type { MealsProps, MealSectionProps };
