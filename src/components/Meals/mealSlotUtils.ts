import { Food, MealTime } from "@/src/screens/home/types";
import {
  formatLocalDateKey,
  normalizeLiveSlots,
  resolveMealSlotLabel,
  type LiveSlotDescriptor,
  type TranslateFn,
} from "@/src/utils/nutritionSystem";

export const MAX_RECORDS_TO_SHOW = 3;

export type QuickExtraConfig = {
  slotId: MealTime;
  label: string;
  icon: "cafe-outline" | "barbell-outline" | "fitness-outline" | "water-outline";
  containerClass: string;
  iconColor: string;
  titleClass: string;
  metaClass: string;
};

export const resolveDisplaySlotTitle = (
  mealType: MealTime,
  slotLabelOverride: string | undefined,
  orderedMainSlots: readonly MealTime[],
  t: TranslateFn,
): string => {
  if (slotLabelOverride && slotLabelOverride.trim()) {
    return slotLabelOverride.trim();
  }
  const known = resolveMealSlotLabel({
    mealTime: mealType,
    orderedMainSlots,
    t,
    variant: "full",
  });
  return known || String(mealType);
};

export const resolveEffectiveDateKey = (
  startDate: string | undefined,
  now: Date = new Date(),
): string => {
  const todayDateKey = formatLocalDateKey(now);
  return startDate && /^\d{4}-\d{2}-\d{2}/.test(startDate)
    ? startDate.slice(0, 10)
    : todayDateKey;
};

type DaySummaryHref = `/daySummary${"" | `?${string}`}`;

export const buildDaySummaryHref = (
  startDate?: string,
  endDate?: string,
): DaySummaryHref => {
  const params = new URLSearchParams();
  if (startDate) {
    params.set("startDate", startDate);
  }
  if (endDate) {
    params.set("endDate", endDate);
  }
  const query = params.toString();
  return query ? `/daySummary?${query}` : "/daySummary";
};

const resolveSnapshotCalories = ({
  consumedFromSnapshot,
  isSupplementSection,
}: {
  consumedFromSnapshot: number | undefined;
  isSupplementSection: boolean;
}): number | null => {
  if (isSupplementSection) return null;
  if (typeof consumedFromSnapshot !== "number") return null;
  if (!Number.isFinite(consumedFromSnapshot)) return null;
  return consumedFromSnapshot;
};

const resolveFoodMultiplier = ({ item }: { item: Food }): number => {
  const multiplier = item.multiplier;
  if (typeof multiplier !== "number") return 1;
  if (!Number.isFinite(multiplier)) return 1;
  if (multiplier <= 0) return 1;
  return multiplier;
};

const resolveFoodEnergy = ({ item }: { item: Food }): number => {
  const energy = Number(item.energy);
  return Number.isFinite(energy) ? energy : 0;
};

const computeMealItemsCalories = ({ mealData }: { mealData: readonly Food[] }): number =>
  mealData.reduce(
    (sum, item) =>
      sum + resolveFoodEnergy({ item }) * resolveFoodMultiplier({ item }),
    0,
  );

export const computeSlotLoggedCalories = (
  mealData: readonly Food[],
  consumedFromSnapshot: number | undefined,
  isSupplementSection: boolean,
): number => {
  const snapshotCalories = resolveSnapshotCalories({
    consumedFromSnapshot,
    isSupplementSection,
  });
  if (snapshotCalories !== null) return snapshotCalories;
  return computeMealItemsCalories({ mealData });
};

export const sortMealItemsForSection = (
  mealData: readonly Food[],
  isSupplementSection: boolean,
): Food[] => {
  if (isSupplementSection) {
    return [...mealData].slice(0, MAX_RECORDS_TO_SHOW);
  }

  return [...mealData]
    .sort((a, b) => {
      const energyB = Number.isFinite(Number(b.energy)) ? Number(b.energy) : 0;
      const energyA = Number.isFinite(Number(a.energy)) ? Number(a.energy) : 0;
      return energyB - energyA;
    })
    .slice(0, MAX_RECORDS_TO_SHOW);
};

const isExtraLoggedSlotEntry = ({
  slotId,
  list,
}: {
  slotId: string;
  list: Food[];
}): boolean => {
  if (slotId === MealTime.Supplements) return false;
  if (!Array.isArray(list)) return false;
  return list.length > 0;
};

const collectExtraLoggedKeys = ({
  meals,
}: {
  meals: Record<string, Food[]> | undefined;
}): string[] =>
  Object.entries(meals ?? {})
    .filter(([slotId, list]) => isExtraLoggedSlotEntry({ slotId, list }))
    .map(([slotId]) => slotId);

const hasLoggedMeal = ({
  meals,
  slot,
}: {
  meals: Record<string, Food[]> | undefined;
  slot: MealTime;
}): boolean => (meals?.[slot]?.length ?? 0) > 0;

const collectWorkoutSlots = ({
  visibleSlots,
  meals,
}: {
  visibleSlots: {
    mainSlots: readonly MealTime[];
    showWorkoutButtons: boolean;
    showDrinkButton: boolean;
  };
  meals: Record<string, Food[]> | undefined;
}): string[] => {
  if (visibleSlots.showWorkoutButtons) {
    return [MealTime.PreWorkout, MealTime.PostWorkout];
  }
  const slots: string[] = [];
  if (hasLoggedMeal({ meals, slot: MealTime.PreWorkout })) {
    slots.push(MealTime.PreWorkout);
  }
  if (hasLoggedMeal({ meals, slot: MealTime.PostWorkout })) {
    slots.push(MealTime.PostWorkout);
  }
  return slots;
};

const collectDrinkSlots = ({
  visibleSlots,
}: {
  visibleSlots: {
    mainSlots: readonly MealTime[];
    showWorkoutButtons: boolean;
    showDrinkButton: boolean;
  };
}): MealTime[] => (visibleSlots.showDrinkButton ? [MealTime.Drink] : []);

const collectQuickMealSlots = ({
  meals,
}: {
  meals: Record<string, Food[]> | undefined;
}): MealTime[] =>
  hasLoggedMeal({ meals, slot: MealTime.QuickMeal }) ? [MealTime.QuickMeal] : [];

export const buildLiveSlotOrder = (
  visibleSlots: {
    mainSlots: readonly MealTime[];
    showWorkoutButtons: boolean;
    showDrinkButton: boolean;
  },
  meals: Record<string, Food[]> | undefined,
): LiveSlotDescriptor[] => {
  const extraLoggedKeys = collectExtraLoggedKeys({ meals });
  const workoutSlots = collectWorkoutSlots({ visibleSlots, meals });
  const drinkSlots = collectDrinkSlots({ visibleSlots });
  const quickMealSlots = collectQuickMealSlots({ meals });
  return normalizeLiveSlots([
    ...visibleSlots.mainSlots,
    MealTime.Snack,
    ...workoutSlots,
    ...drinkSlots,
    ...quickMealSlots,
    ...extraLoggedKeys,
  ]);
};

export const buildQuickExtraConfigs = (
  t: TranslateFn,
  isDark: boolean,
  visibleSlots: {
    showWorkoutButtons: boolean;
    showDrinkButton: boolean;
  },
): QuickExtraConfig[] => {
  const items: QuickExtraConfig[] = [
    {
      slotId: MealTime.Snack,
      label: t("Meals.ADD_SNACK"),
      icon: "cafe-outline",
      containerClass:
        "border-amber-200 bg-amber-50/90 dark:border-amber-800/60 dark:bg-amber-950/40",
      iconColor: isDark ? "#FCD34D" : "#B45309",
      titleClass: "text-amber-900 dark:text-amber-200",
      metaClass: "text-amber-800/80 dark:text-amber-200/80",
    },
  ];

  if (visibleSlots.showWorkoutButtons) {
    items.push(
      {
        slotId: MealTime.PreWorkout,
        label: t("Meals.ADD_PRE_WORKOUT"),
        icon: "barbell-outline",
        containerClass:
          "border-emerald-200 bg-emerald-50/90 dark:border-emerald-800/60 dark:bg-emerald-950/40",
        iconColor: isDark ? "#6EE7B7" : "#047857",
        titleClass: "text-emerald-900 dark:text-emerald-200",
        metaClass: "text-emerald-800/80 dark:text-emerald-200/80",
      },
      {
        slotId: MealTime.PostWorkout,
        label: t("Meals.ADD_POST_WORKOUT"),
        icon: "fitness-outline",
        containerClass:
          "border-teal-200 bg-teal-50/90 dark:border-teal-800/60 dark:bg-teal-950/40",
        iconColor: isDark ? "#5EEAD4" : "#0F766E",
        titleClass: "text-teal-900 dark:text-teal-200",
        metaClass: "text-teal-800/80 dark:text-teal-200/80",
      },
    );
  }

  if (visibleSlots.showDrinkButton) {
    items.push({
      slotId: MealTime.Drink,
      label: t("Meals.ADD_DRINK"),
      icon: "water-outline",
      containerClass:
        "border-sky-200 bg-sky-50/90 dark:border-sky-800/60 dark:bg-sky-950/40",
      iconColor: isDark ? "#7DD3FC" : "#0369A1",
      titleClass: "text-sky-900 dark:text-sky-200",
      metaClass: "text-sky-800/80 dark:text-sky-200/80",
    });
  }

  return items;
};
