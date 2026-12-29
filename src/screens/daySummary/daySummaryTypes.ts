import { MealTime } from "@/src/screens/home/types";
import type { FoodToInsert } from "@/src/utils/services";

export type MealType = MealTime;

export type SaveEditValidationResult =
  | {
      status: "valid";
      multiplier: number;
      mealTime: MealTime;
      consumedAt: Date;
    }
  | { status: "invalid"; reason: "no_item" | "invalid_multiplier" | "invalid_date" };

export type MutationCommandResult =
  | { status: "valid" }
  | { status: "invalid"; reason: string };

export interface MealItemViewModel {
  key: string;
  id: string;
  title: string;
  category: string;
  badgeText: string;
  quantityBadge: string;
  macrosOrDescription: string;
  consumedTimeBadge: string | null;
  timeBadgeA11y: string | null;
  editItemA11y: string;
  deleteItemA11y: string;
  isSupplement: boolean;
  lowResImage?: string;
  thumbSize: number;
  actionBtnSize: number;
  isDark: boolean;
  isRTL: boolean;
  onEdit: () => void;
  onReplace: () => void;
  onDelete: () => void;
}

export interface MealSectionViewModel {
  type: MealType;
  index: number;
  title: string;
  addButtonA11y: string;
  isDark: boolean;
  isSupplementSection: boolean;
  isFlexibleExtra: boolean;
  showFlexibleText: boolean;
  supplementsCountText: string;
  flexibleText: string;
  consumedText: string;
  targetText: string;
  addBtnSize: number;
  emptyText: string;
  items: MealItemViewModel[];
  onAddMeal: () => void;
}

export interface DaySummaryHeaderModel {
  headerText: string;
  subtitle: string;
  addMealLabel: string;
  showMetaRow: boolean;
  showHistoricalBadge: boolean;
  historicalBadge: string;
  showOffDayBadge: boolean;
  offDayBadge: string;
  beverageShareLine: string | null;
  onAddPrimaryMeal: () => void;
}

export interface DaySummaryEditPayload {
  multiplier: number;
  mealTime: MealTime;
  consumedAt: Date;
}

export interface DaySummaryReplacementPayload {
  replacementFood: FoodToInsert;
  targetMealTime: MealTime;
}
