import { memo } from "react";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { CollapsibleCard } from "./FormControls";
import { MealCountCard } from "./mealPrefs/MealCountCard";
import { MealPreferenceCheckboxes } from "./mealPrefs/MealPreferenceCheckboxes";
import { useMealPreferences } from "./mealPrefs/useMealPreferences";

const MealPreferencesSection = ({
  expandTrigger,
}: {
  expandTrigger?: string | null;
}) => {
  const {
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
    countLabelText,
    previewText,
    canDecrement,
    canIncrement,
  } = useMealPreferences();

  return (
    <FocusHighlight id="meal-preferences">
      <CollapsibleCard
        testID="meal-prefs-collapsible"
        title={t("nutritionSystem.mealPrefs.title")}
        subtitle={t("nutritionSystem.mealPrefs.subtitle")}
        summary={previewText}
        defaultExpanded={false}
        expandTrigger={expandTrigger}
      >
        <MealCountCard
          normalizedMeals={normalizedMeals}
          countLabelText={countLabelText}
          previewText={previewText}
          stepperSize={stepperSize}
          orderBtnSize={orderBtnSize}
          isDark={isDark}
          canDecrement={canDecrement}
          canIncrement={canIncrement}
          resolvedSlots={resolvedSlots}
          hasCustomOrder={hasCustomOrder}
          onSelectMealCount={handleSelectMealCount}
          onMoveSlot={handleMoveSlot}
          onResetOrder={handleResetOrder}
        />

        <MealPreferenceCheckboxes
          takesSupplements={takesSupplements}
          doesExercise={doesExercise}
          showWorkoutMeals={showWorkoutMeals}
          checkboxSize={checkboxSize}
          isDark={isDark}
          onToggleSupplements={handleToggleSupplements}
          onToggleWorkoutMeals={handleToggleWorkoutMeals}
        />
      </CollapsibleCard>
    </FocusHighlight>
  );
};

export default memo(MealPreferencesSection);
