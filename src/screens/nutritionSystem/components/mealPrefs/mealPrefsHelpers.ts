import type { TFunction } from "i18next";
import type { MealTime } from "@/src/screens/home/types";
import type { CorePhysiologyProfile } from "@/src/types/nutritionSystem";
import {
  clampMealsPerDay,
  moveMainMealSlot,
  resolveMealSlotLabel,
} from "@/src/utils/nutritionSystem/mealSlots";

type UpdateProfile = (patch: Partial<CorePhysiologyProfile>) => void;

export function buildSlotsSummaryText({
  resolvedSlots,
  t,
}: {
  resolvedSlots: MealTime[];
  t: TFunction;
}) {
  const separator = t("nutritionSystem.mealPrefs.slotSeparator");
  return resolvedSlots
    .map((slot) =>
      resolveMealSlotLabel({
        mealTime: slot,
        orderedMainSlots: resolvedSlots,
        t,
        variant: "short",
      }),
    )
    .join(separator);
}

export function buildMealPreferenceHandlers({
  normalizedMeals,
  resolvedSlots,
  takesSupplements,
  showWorkoutMeals,
  updateProfile,
}: {
  normalizedMeals: number;
  resolvedSlots: MealTime[];
  takesSupplements: boolean;
  showWorkoutMeals: boolean;
  updateProfile: UpdateProfile;
}) {
  const handleSelectMealCount = (next: number) => {
    const clamped = clampMealsPerDay(next);
    if (clamped === normalizedMeals) return;
    updateProfile({ mealsPerDay: clamped });
  };
  const handleMoveSlot = (index: number, direction: "up" | "down") => {
    const nextSlots = moveMainMealSlot(resolvedSlots, index, direction);
    updateProfile({ mainMealOrder: nextSlots });
  };
  const handleResetOrder = () => {
    updateProfile({ mainMealOrder: [] });
  };
  const handleToggleSupplements = () => {
    updateProfile({ takesSupplements: !takesSupplements });
  };
  const handleToggleWorkoutMeals = () => {
    updateProfile({ showWorkoutMeals: !showWorkoutMeals });
  };
  return {
    handleSelectMealCount,
    handleMoveSlot,
    handleResetOrder,
    handleToggleSupplements,
    handleToggleWorkoutMeals,
  };
}
