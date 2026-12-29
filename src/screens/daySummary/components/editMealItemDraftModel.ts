import type { Datum } from "@/src/query/hooks/useFoodSearch";
import { Food, MealTime } from "@/src/screens/home/types";
import { parseValidDate } from "@/src/utils/consumedAt";
import {
  formatMultiplierText,
  isValidMultiplier,
  parseMultiplierInput,
  PORTION_QUANTITY_BOUNDS,
  stepMultiplier,
} from "@/src/utils/portionQuantity";
import type { useProportionalScale } from "@/src/utils/scaling";
import { FoodToInsert } from "@/src/utils/services";

export type EditMealMode = "edit" | "replace";

export type EditableMealItem = Food & {
  mealTime: MealTime;
};

export interface EditMealItemModalProps {
  visible: boolean;
  item: EditableMealItem | null;
  dateLabel: string;
  isPending: boolean;
  initialConfirmDelete?: boolean;
  onClose: () => void;
  onSave: (payload: {
    multiplier: number;
    mealTime: MealTime;
    consumedAt: Date;
  }) => Promise<void>;
  onReplace: (payload: {
    replacementFood: FoodToInsert;
    targetMealTime: MealTime;
  }) => Promise<void>;
  onDelete: () => Promise<void>;
}

export const QUICK_QUANTITIES = [0.5, 1, 1.5, 2] as const;

const MAIN_MEAL_SLOTS: ReadonlySet<MealTime> = new Set([
  MealTime.Breakfast,
  MealTime.Lunch,
  MealTime.Dinner,
  MealTime.Meal4,
  MealTime.Meal5,
  MealTime.Meal6,
]);

const SEMANTIC_TAG_LABEL_KEYS: Record<string, string> = {
  beverage: "daySummary.tagBeverage",
  fruit_snack: "daySummary.tagSnack",
  compound_item: "daySummary.tagCompound",
  supplement: "daySummary.tagSupplement",
};

export function resolveSemanticTagLabelKey(tag: string): string {
  return SEMANTIC_TAG_LABEL_KEYS[tag] ?? "daySummary.tagMain";
}

function pushUniqueSlot(options: MealTime[], slot: MealTime): void {
  if (!options.includes(slot)) {
    options.push(slot);
  }
}

function shouldIncludeWorkoutPair(params: {
  doesExercise: boolean;
  showWorkoutMeals: boolean;
}): boolean {
  return Boolean(params.doesExercise) && Boolean(params.showWorkoutMeals);
}

function isWorkoutSlot(slot: MealTime): boolean {
  if (slot === MealTime.PreWorkout) return true;
  return slot === MealTime.PostWorkout;
}

function appendWorkoutOptions(
  options: MealTime[],
  params: {
    itemMealTime: MealTime;
    doesExercise: boolean;
    showWorkoutMeals: boolean;
  },
): void {
  if (shouldIncludeWorkoutPair(params)) {
    pushUniqueSlot(options, MealTime.PreWorkout);
    pushUniqueSlot(options, MealTime.PostWorkout);
    return;
  }
  if (isWorkoutSlot(params.itemMealTime)) {
    pushUniqueSlot(options, params.itemMealTime);
  }
}

function appendSupplementOption(
  options: MealTime[],
  params: { itemMealTime: MealTime; takesSupplements: boolean },
): void {
  if (params.takesSupplements) {
    pushUniqueSlot(options, MealTime.Supplements);
    return;
  }
  if (params.itemMealTime === MealTime.Supplements) {
    pushUniqueSlot(options, MealTime.Supplements);
  }
}

export function resolveMealTypeOptions(params: {
  orderedMainSlots: MealTime[];
  itemMealTime: MealTime;
  doesExercise: boolean;
  showWorkoutMeals: boolean;
  takesSupplements: boolean;
}): MealTime[] {
  const options: MealTime[] = [...params.orderedMainSlots];
  const itemMealTime = params.itemMealTime;
  if (!options.includes(itemMealTime)) {
    if (MAIN_MEAL_SLOTS.has(itemMealTime)) {
      pushUniqueSlot(options, itemMealTime);
    }
  }
  pushUniqueSlot(options, MealTime.Snack);
  appendWorkoutOptions(options, params);
  pushUniqueSlot(options, MealTime.Drink);
  if (itemMealTime === MealTime.QuickMeal) {
    pushUniqueSlot(options, MealTime.QuickMeal);
  }
  appendSupplementOption(options, params);
  return options;
}

export function buildReplacementFoodPayload(
  food: Datum,
  multiplier: number,
): FoodToInsert {
  return {
    id: food.id,
    multiplier,
    name: food.name,
    name_en: food.name_en,
    name_ar: food.name_ar,
    protein: food.protein,
    carbohydrate: food.carbohydrate,
    fat: food.fat,
    energy: food.energy,
  };
}

export function resolveInitialDraftQty(multiplier: unknown): number {
  if (typeof multiplier !== "number") return 1;
  if (!Number.isFinite(multiplier)) return 1;
  if (multiplier <= 0) return 1;
  return multiplier;
}

export function resolveInitialDraftConsumedAt(item: EditableMealItem): Date {
  const consumedAt = parseValidDate(item.consumedAt);
  if (consumedAt) return consumedAt;
  const loggedAt = parseValidDate(item.loggedAt);
  if (loggedAt) return loggedAt;
  const loggedDay = parseValidDate(item.loggedDay);
  if (loggedDay) return loggedDay;
  return new Date();
}

export function resolveDraftQuantityState(qtyInput: string): {
  isValidQty: boolean;
  effectiveQty: number;
} {
  const parsedQty = parseMultiplierInput(qtyInput);
  const isValidQty = isValidMultiplier(
    parsedQty,
    PORTION_QUANTITY_BOUNDS.maxEdit,
  );
  const effectiveQty = isValidQty ? Math.round(parsedQty * 100) / 100 : 1;
  return { isValidQty, effectiveQty };
}

export function resolveSteppedQtyInput(params: {
  isValidQty: boolean;
  effectiveQty: number;
  delta: number;
}): string {
  const base = params.isValidQty ? params.effectiveQty : 1;
  const next = stepMultiplier(base, params.delta, {
    min: PORTION_QUANTITY_BOUNDS.minFine,
    max: PORTION_QUANTITY_BOUNDS.maxEdit,
    precision: 100,
  });
  return formatMultiplierText(next);
}

export function resolveEditMealDraftSizes(
  responsiveSize: ReturnType<typeof useProportionalScale>["responsiveSize"],
) {
  return {
    cardWidth: Math.min(
      responsiveSize(460, { axis: "width", min: 300, max: 520 }),
      520,
    ),
    closeBtnSize: responsiveSize(36, { min: 34, max: 42 }),
    stepperBtnSize: responsiveSize(42, { min: 38, max: 48 }),
    replaceListMaxHeight: responsiveSize(360, {
      axis: "height",
      min: 240,
      max: 420,
    }),
  };
}
