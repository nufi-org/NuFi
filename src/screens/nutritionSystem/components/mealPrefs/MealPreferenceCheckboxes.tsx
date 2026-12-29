import { Text } from "react-native";
import { useTranslation } from "react-i18next";
import { PreferenceCheckboxRow } from "./PreferenceCheckboxRow";

export function MealPreferenceCheckboxes({
  takesSupplements,
  doesExercise,
  showWorkoutMeals,
  checkboxSize,
  isDark,
  onToggleSupplements,
  onToggleWorkoutMeals,
}: {
  takesSupplements: boolean;
  doesExercise: boolean;
  showWorkoutMeals: boolean;
  checkboxSize: number;
  isDark: boolean;
  onToggleSupplements: () => void;
  onToggleWorkoutMeals: () => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <PreferenceCheckboxRow
        testID="meal-prefs-supplements-checkbox"
        checked={takesSupplements}
        question={t("nutritionSystem.mealPrefs.takesSupplementsQuestion")}
        hint={t("nutritionSystem.mealPrefs.takesSupplementsHint")}
        statusText={
          takesSupplements
            ? t("nutritionSystem.mealPrefs.supplementsShownStatus")
            : t("nutritionSystem.mealPrefs.supplementsHiddenStatus")
        }
        checkboxSize={checkboxSize}
        isDark={isDark}
        onPress={onToggleSupplements}
      />

      {doesExercise ? (
        <PreferenceCheckboxRow
          testID="meal-prefs-workout-checkbox"
          checked={showWorkoutMeals}
          question={t("nutritionSystem.mealPrefs.workoutMealsQuestion")}
          hint={t("nutritionSystem.mealPrefs.workoutMealsHint")}
          statusText={
            showWorkoutMeals
              ? t("nutritionSystem.mealPrefs.workoutMealsShownStatus")
              : t("nutritionSystem.mealPrefs.workoutMealsHiddenStatus")
          }
          checkboxSize={checkboxSize}
          isDark={isDark}
          onPress={onToggleWorkoutMeals}
        />
      ) : null}

      <Text className="text-[11px] leading-4 text-gray-500 dark:text-gray-400">
        {t("nutritionSystem.mealPrefs.quickExtrasNote")}
      </Text>
    </>
  );
}
