import type { TFunction } from "i18next";
import { MealTime } from "@/src/screens/home/types";

export const MIN_MEALS_PER_DAY = 1;
export const MAX_MEALS_PER_DAY = 6;
export const DEFAULT_MEALS_PER_DAY = 3;

export const ALL_MAIN_MEAL_SLOTS: readonly MealTime[] = [
  MealTime.Breakfast,
  MealTime.Meal4,
  MealTime.Lunch,
  MealTime.Meal5,
  MealTime.Dinner,
  MealTime.Meal6,
] as const;

export const EXTRA_MAIN_STORAGE_SLOTS: readonly MealTime[] = [
  MealTime.Meal4,
  MealTime.Meal5,
  MealTime.Meal6,
] as const;

export const QUICK_EXTRA_MEAL_SLOTS: readonly MealTime[] = [
  MealTime.Snack,
  MealTime.PreWorkout,
  MealTime.PostWorkout,
  MealTime.Drink,
] as const;

export const LEGACY_LOGGED_EXTRA_SLOTS: readonly MealTime[] = [
  ...QUICK_EXTRA_MEAL_SLOTS,
  MealTime.QuickMeal,
] as const;

export const ALL_MEAL_SLOTS: readonly MealTime[] = [
  ...ALL_MAIN_MEAL_SLOTS,
  ...LEGACY_LOGGED_EXTRA_SLOTS,
  MealTime.Supplements,
] as const;

/**
 * Default ordering when mealsPerDay > 3 interleaves extra meals naturally:
 * - 1st extra (meal_4) -> after Breakfast (becomes Meal 2)
 * - 2nd extra (meal_5) -> after Lunch (becomes Meal 4)
 * - 3rd extra (meal_6) -> after Dinner (becomes Meal 6)
 */
const MAIN_SLOTS_BY_COUNT: Record<number, readonly MealTime[]> = {
  1: [MealTime.Lunch],
  2: [MealTime.Breakfast, MealTime.Dinner],
  3: [MealTime.Breakfast, MealTime.Lunch, MealTime.Dinner],
  4: [MealTime.Breakfast, MealTime.Meal4, MealTime.Lunch, MealTime.Dinner],
  5: [
    MealTime.Breakfast,
    MealTime.Meal4,
    MealTime.Lunch,
    MealTime.Meal5,
    MealTime.Dinner,
  ],
  6: [
    MealTime.Breakfast,
    MealTime.Meal4,
    MealTime.Lunch,
    MealTime.Meal5,
    MealTime.Dinner,
    MealTime.Meal6,
  ],
};

const SLOT_BASE_CALORIE_WEIGHT: Record<MealTime, number> = {
  [MealTime.Breakfast]: 0.3,
  [MealTime.Lunch]: 0.4,
  [MealTime.Dinner]: 0.3,
  [MealTime.Meal4]: 0.2,
  [MealTime.Meal5]: 0.2,
  [MealTime.Meal6]: 0.18,
  [MealTime.Snack]: 0,
  [MealTime.QuickMeal]: 0,
  [MealTime.PreWorkout]: 0,
  [MealTime.PostWorkout]: 0,
  [MealTime.Drink]: 0,
  [MealTime.Supplements]: 0,
};

export const MEAL_SLOT_I18N_KEYS: Record<MealTime, string> = {
  [MealTime.Breakfast]: "Meals.BREAKFAST",
  [MealTime.Lunch]: "Meals.LUNCH",
  [MealTime.Dinner]: "Meals.DINNER",
  [MealTime.Meal4]: "Meals.MEAL_4",
  [MealTime.Meal5]: "Meals.MEAL_5",
  [MealTime.Meal6]: "Meals.MEAL_6",
  [MealTime.Snack]: "Meals.SNACK",
  [MealTime.QuickMeal]: "Meals.QUICK_MEAL",
  [MealTime.PreWorkout]: "Meals.PRE_WORKOUT",
  [MealTime.PostWorkout]: "Meals.POST_WORKOUT",
  [MealTime.Drink]: "Meals.DRINK",
  [MealTime.Supplements]: "Meals.SUPPLEMENTS",
};

export const MEAL_SLOT_SHORT_I18N_KEYS: Record<MealTime, string> = {
  [MealTime.Breakfast]: "home.addMeal.MEAL_NAMES_SHORT.BREAKFAST",
  [MealTime.Lunch]: "home.addMeal.MEAL_NAMES_SHORT.LUNCH",
  [MealTime.Dinner]: "home.addMeal.MEAL_NAMES_SHORT.DINNER",
  [MealTime.Meal4]: "home.addMeal.MEAL_NAMES_SHORT.MEAL_4",
  [MealTime.Meal5]: "home.addMeal.MEAL_NAMES_SHORT.MEAL_5",
  [MealTime.Meal6]: "home.addMeal.MEAL_NAMES_SHORT.MEAL_6",
  [MealTime.Snack]: "home.addMeal.MEAL_NAMES_SHORT.SNACK",
  [MealTime.QuickMeal]: "home.addMeal.MEAL_NAMES_SHORT.QUICK_MEAL",
  [MealTime.PreWorkout]: "home.addMeal.MEAL_NAMES_SHORT.PRE_WORKOUT",
  [MealTime.PostWorkout]: "home.addMeal.MEAL_NAMES_SHORT.POST_WORKOUT",
  [MealTime.Drink]: "home.addMeal.MEAL_NAMES_SHORT.DRINK",
  [MealTime.Supplements]: "Meals.SUPPLEMENTS",
};

export const clampMealsPerDay = (
  value: number | null | undefined,
  fallback: number = DEFAULT_MEALS_PER_DAY,
): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }
  const rounded = Math.round(value);
  return Math.min(MAX_MEALS_PER_DAY, Math.max(MIN_MEALS_PER_DAY, rounded));
};

export const isQuickExtraMealSlot = (mealTime: MealTime): boolean =>
  LEGACY_LOGGED_EXTRA_SLOTS.includes(mealTime);

export const isExtraStorageMainSlot = (mealTime: MealTime): boolean =>
  EXTRA_MAIN_STORAGE_SLOTS.includes(mealTime);

export const isMainMealSlot = (mealTime: MealTime): boolean =>
  ALL_MAIN_MEAL_SLOTS.includes(mealTime);

export const isWorkoutMealSlot = (mealTime: MealTime): boolean =>
  mealTime === MealTime.PreWorkout || mealTime === MealTime.PostWorkout;

/**
 * Resolves the user's configured main meal slots for `mealsPerDay`,
 * preserving any valid custom ordering when `mealsPerDay > 3` while inserting
 * newly unlocked slots at their smart default anchor position.
 */
const hasNonEmptyOrder = ({
  customOrder,
}: {
  customOrder?: readonly string[] | null;
}): boolean => {
  if (!Array.isArray(customOrder)) return false;
  return customOrder.length > 0;
};

const collectValidCustomSlots = ({
  customOrder,
  defaultOrder,
}: {
  customOrder: readonly string[];
  defaultOrder: readonly MealTime[];
}) => {
  const defaultSet = new Set<MealTime>(defaultOrder);
  const resolved: MealTime[] = [];
  const seen = new Set<MealTime>();
  for (const raw of customOrder) {
    const slot = raw as MealTime;
    if (!defaultSet.has(slot)) continue;
    if (seen.has(slot)) continue;
    resolved.push(slot);
    seen.add(slot);
  }
  return { resolved, seen };
};

const insertMissingDefaultSlots = ({
  defaultOrder,
  resolved,
  seen,
}: {
  defaultOrder: readonly MealTime[];
  resolved: MealTime[];
  seen: Set<MealTime>;
}) => {
  for (let i = 0; i < defaultOrder.length; i++) {
    const slot = defaultOrder[i];
    if (seen.has(slot)) continue;
    const prevAnchor = i > 0 ? defaultOrder[i - 1] : null;
    const anchorIndex = prevAnchor ? resolved.indexOf(prevAnchor) : -1;
    const insertIndex =
      anchorIndex >= 0 ? anchorIndex + 1 : Math.min(i, resolved.length);
    resolved.splice(insertIndex, 0, slot);
    seen.add(slot);
  }
};

export const resolveConfiguredMainMealSlots = (
  mealsPerDay: number | null | undefined,
  customOrder?: readonly string[] | null,
): MealTime[] => {
  const count = clampMealsPerDay(mealsPerDay);
  const defaultOrder = [
    ...(MAIN_SLOTS_BY_COUNT[count] ?? MAIN_SLOTS_BY_COUNT[DEFAULT_MEALS_PER_DAY]),
  ];
  if (count <= 3) return defaultOrder;
  if (!hasNonEmptyOrder({ customOrder })) return defaultOrder;
  const { resolved, seen } = collectValidCustomSlots({
    customOrder: customOrder as readonly string[],
    defaultOrder,
  });
  insertMissingDefaultSlots({ defaultOrder, resolved, seen });
  return resolved;
};

const isValidSlotMove = ({
  slots,
  index,
  targetIndex,
}: {
  slots: readonly MealTime[];
  index: number;
  targetIndex: number;
}): boolean => {
  if (index < 0) return false;
  if (index >= slots.length) return false;
  if (targetIndex < 0) return false;
  return targetIndex < slots.length;
};

export const moveMainMealSlot = (
  slots: readonly MealTime[],
  index: number,
  direction: "up" | "down",
): MealTime[] => {
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (!isValidSlotMove({ slots, index, targetIndex })) {
    return [...slots];
  }
  const next = [...slots];
  const [moved] = next.splice(index, 1);
  next.splice(targetIndex, 0, moved);
  return next;
};

export const isCustomMainMealOrder = (
  mealsPerDay: number | null | undefined,
  customOrder?: readonly string[] | null,
): boolean => {
  const count = clampMealsPerDay(mealsPerDay);
  if (count <= 3) return false;
  if (!hasNonEmptyOrder({ customOrder })) return false;
  const defaultOrder = resolveConfiguredMainMealSlots(count, null);
  const current = resolveConfiguredMainMealSlots(count, customOrder);
  return defaultOrder.some((slot, idx) => current[idx] !== slot);
};

export type TranslateFn =
  | TFunction
  | ((key: string, params?: Record<string, string | number>) => string);

const invokeTranslate = (
  t: TranslateFn,
  key: string,
  params?: Record<string, string | number>,
): string => (t as (k: string, p?: Record<string, string | number>) => string)(key, params);

/**
 * Resolves the user-facing name for any meal slot.
 * - Breakfast / Lunch / Dinner keep their fixed classic titles.
 * - Extra main slots (meal_4, meal_5, meal_6) take a dynamic ordinal title
 *   matching their exact 1-based position in the user's ordered meal list
 *   (e.g., index 0 -> "First Meal", index 1 -> "Meal 2", index 3 -> "Meal 4").
 */
const resolveVariantKey = ({
  variant,
  fullKey,
  shortKey,
}: {
  variant: "full" | "short";
  fullKey: string;
  shortKey: string;
}): string => (variant === "short" ? shortKey : fullKey);

const resolveFallbackExtraPosition = ({ mealTime }: { mealTime: MealTime }) => {
  if (mealTime === MealTime.Meal4) return 4;
  if (mealTime === MealTime.Meal5) return 5;
  return 6;
};

const resolveExtraMealPosition = ({
  mealTime,
  orderedMainSlots,
}: {
  mealTime: MealTime;
  orderedMainSlots: readonly MealTime[];
}) => {
  const posIndex = orderedMainSlots.indexOf(mealTime);
  if (posIndex < 0) return resolveFallbackExtraPosition({ mealTime });
  return posIndex + 1;
};

export const resolveMealSlotLabel = ({
  mealTime,
  orderedMainSlots,
  t,
  variant = "full",
}: {
  mealTime: MealTime;
  orderedMainSlots: readonly MealTime[];
  t: TranslateFn;
  variant?: "full" | "short";
}): string => {
  if (!isExtraStorageMainSlot(mealTime)) {
    return invokeTranslate(
      t,
      resolveVariantKey({
        variant,
        fullKey: MEAL_SLOT_I18N_KEYS[mealTime],
        shortKey: MEAL_SLOT_SHORT_I18N_KEYS[mealTime],
      }),
    );
  }
  const posIndex = orderedMainSlots.indexOf(mealTime);
  if (posIndex === 0) {
    return invokeTranslate(
      t,
      resolveVariantKey({
        variant,
        fullKey: "Meals.FIRST_MEAL",
        shortKey: "home.addMeal.MEAL_NAMES_SHORT.FIRST_MEAL",
      }),
    );
  }
  return invokeTranslate(
    t,
    resolveVariantKey({
      variant,
      fullKey: "Meals.POSITIONAL_MEAL",
      shortKey: "home.addMeal.MEAL_NAMES_SHORT.POSITIONAL_MEAL",
    }),
    { position: resolveExtraMealPosition({ mealTime, orderedMainSlots }) },
  );
};

export interface VisibleMealSlotsResult {
  mealsPerDay: number;
  configuredMainSlots: MealTime[];
  mainSlots: MealTime[];
  visibleExtraSlots: MealTime[];
  showWorkoutButtons: boolean;
  showDrinkButton: boolean;
  showSupplements: boolean;
  orderedSections: MealTime[];
}

export const resolveVisibleMealSlots = ({
  mealsPerDay,
  mainMealOrder,
  takesSupplements,
  doesExercise = false,
  showWorkoutMeals = false,
  showDrinkShortcut: _deprecatedShowDrinkShortcut,
  loggedMealsByType,
  keepLoggedSupplements = false,
}: {
  mealsPerDay: number | null | undefined;
  mainMealOrder?: readonly string[] | null;
  takesSupplements: boolean | null | undefined;
  doesExercise?: boolean | null;
  showWorkoutMeals?: boolean | null;
  /** @deprecated Drink shortcut is always shown; retained only for legacy callers/snapshots. */
  showDrinkShortcut?: boolean | null;
  loggedMealsByType?: Partial<Record<string, readonly unknown[]>>;
  keepLoggedSupplements?: boolean;
}): VisibleMealSlotsResult => {
  const normalizedCount = clampMealsPerDay(mealsPerDay);
  const configuredMainSlots = resolveConfiguredMainMealSlots(
    normalizedCount,
    mainMealOrder,
  );
  const configuredSet = new Set<MealTime>(configuredMainSlots);

  const hasItems = (slot: MealTime): boolean =>
    Boolean(loggedMealsByType?.[slot]?.length);

  // Preserve any main meal slot that already has logged records for the selected day
  const overflowLoggedMains = ALL_MAIN_MEAL_SLOTS.filter(
    (slot) => !configuredSet.has(slot) && hasItems(slot),
  );
  const mainSlots = [...configuredMainSlots, ...overflowLoggedMains];

  const showWorkoutButtons = Boolean(doesExercise) && Boolean(showWorkoutMeals);
  const showDrinkButton = true;

  const visibleExtraSlots = LEGACY_LOGGED_EXTRA_SLOTS.filter((slot) =>
    hasItems(slot),
  );

  const showSupplements =
    Boolean(takesSupplements) ||
    (keepLoggedSupplements && hasItems(MealTime.Supplements));

  const orderedSections: MealTime[] = [
    ...mainSlots,
    ...visibleExtraSlots,
    ...(showSupplements ? [MealTime.Supplements] : []),
  ];

  return {
    mealsPerDay: normalizedCount,
    configuredMainSlots,
    mainSlots,
    visibleExtraSlots,
    showWorkoutButtons,
    showDrinkButton,
    showSupplements,
    orderedSections,
  };
};

const normalizeCalorieTotal = ({
  totalCalories,
}: {
  totalCalories: number;
}): number => {
  if (typeof totalCalories !== "number") return 0;
  if (!Number.isFinite(totalCalories)) return 0;
  if (totalCalories <= 0) return 0;
  return Math.round(totalCalories);
};

export const computeMealCalorieTargetsForSlots = (
  totalCalories: number,
  configuredSlots: readonly MealTime[],
): Record<MealTime, number> => {
  const result: Record<MealTime, number> = {
    [MealTime.Breakfast]: 0,
    [MealTime.Lunch]: 0,
    [MealTime.Dinner]: 0,
    [MealTime.Meal4]: 0,
    [MealTime.Meal5]: 0,
    [MealTime.Meal6]: 0,
    [MealTime.Snack]: 0,
    [MealTime.QuickMeal]: 0,
    [MealTime.PreWorkout]: 0,
    [MealTime.PostWorkout]: 0,
    [MealTime.Drink]: 0,
    [MealTime.Supplements]: 0,
  };

  const safeTotal = normalizeCalorieTotal({ totalCalories });

  if (safeTotal <= 0 || configuredSlots.length === 0) {
    return result;
  }

  // Normalize weights semantically per slot so Lunch keeps its anchor share
  // even when extra meals (e.g. Meal 2) sit before it.
  const rawWeights = configuredSlots.map(
    (slot) => SLOT_BASE_CALORIE_WEIGHT[slot] || 0.2,
  );
  const weightSum = rawWeights.reduce((acc, w) => acc + w, 0) || 1;

  let allocated = 0;
  configuredSlots.forEach((slot, index) => {
    if (index === configuredSlots.length - 1) {
      result[slot] = Math.max(0, safeTotal - allocated);
      return;
    }
    const normalizedWeight = rawWeights[index] / weightSum;
    const kcal = Math.round(safeTotal * normalizedWeight);
    result[slot] = kcal;
    allocated += kcal;
  });

  return result;
};

export const createEmptyMealsByTime = <T>(): Record<MealTime, T[]> => ({
  [MealTime.Breakfast]: [],
  [MealTime.Lunch]: [],
  [MealTime.Dinner]: [],
  [MealTime.Meal4]: [],
  [MealTime.Meal5]: [],
  [MealTime.Meal6]: [],
  [MealTime.Snack]: [],
  [MealTime.QuickMeal]: [],
  [MealTime.PreWorkout]: [],
  [MealTime.PostWorkout]: [],
  [MealTime.Drink]: [],
  [MealTime.Supplements]: [],
});
