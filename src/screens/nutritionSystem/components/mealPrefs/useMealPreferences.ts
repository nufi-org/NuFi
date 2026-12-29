import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  clampMealsPerDay,
  isCustomMainMealOrder,
  MAX_MEALS_PER_DAY,
  MIN_MEALS_PER_DAY,
  resolveConfiguredMainMealSlots,
} from "@/src/utils/nutritionSystem/mealSlots";
import {
  buildMealPreferenceHandlers,
  buildSlotsSummaryText,
} from "./mealPrefsHelpers";
import { useMealPreferencesAppearance } from "./useMealPreferencesAppearance";

export function useMealPreferences() {
  const { t } = useTranslation();
  const { isDark, stepperSize, orderBtnSize, checkboxSize } =
    useMealPreferencesAppearance();

  const prefs = useNutritionSystemStore(
    useShallow((s) => ({
      mealsPerDay: s.state.profile.mealsPerDay,
      mainMealOrder: s.state.profile.mainMealOrder,
      takesSupplements: s.state.profile.takesSupplements,
      doesExercise: s.state.profile.doesExercise,
      showWorkoutMeals: s.state.profile.showWorkoutMeals,
    })),
  );
  const updateProfile = useNutritionSystemStore((s) => s.updateProfile);

  const normalizedMeals = clampMealsPerDay(prefs.mealsPerDay);
  const takesSupplements = Boolean(prefs.takesSupplements);
  const doesExercise = Boolean(prefs.doesExercise);
  const showWorkoutMeals = Boolean(prefs.showWorkoutMeals);

  const resolvedSlots = useMemo(
    () =>
      resolveConfiguredMainMealSlots(normalizedMeals, prefs.mainMealOrder),
    [normalizedMeals, prefs.mainMealOrder],
  );

  const hasCustomOrder = useMemo(
    () => isCustomMainMealOrder(normalizedMeals, prefs.mainMealOrder),
    [normalizedMeals, prefs.mainMealOrder],
  );

  const {
    handleSelectMealCount,
    handleMoveSlot,
    handleResetOrder,
    handleToggleSupplements,
    handleToggleWorkoutMeals,
  } = buildMealPreferenceHandlers({
    normalizedMeals,
    resolvedSlots,
    takesSupplements,
    showWorkoutMeals,
    updateProfile,
  });

  const slotsSummaryText = useMemo(
    () => buildSlotsSummaryText({ resolvedSlots, t }),
    [resolvedSlots, t],
  );

  return {
    t,
    isDark,
    normalizedMeals,
    takesSupplements,
    doesExercise,
    showWorkoutMeals,
    stepperSize,
    orderBtnSize,
    checkboxSize,
    resolvedSlots,
    hasCustomOrder,
    handleSelectMealCount,
    handleMoveSlot,
    handleResetOrder,
    handleToggleSupplements,
    handleToggleWorkoutMeals,
    countLabelText: String(normalizedMeals),
    previewText: t("nutritionSystem.mealPrefs.homeSlotsPreview", {
      slots: slotsSummaryText,
    }),
    canDecrement: normalizedMeals > MIN_MEALS_PER_DAY,
    canIncrement: normalizedMeals < MAX_MEALS_PER_DAY,
  };
}
