import { memo, useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
import { MealTime } from "@/src/screens/home/types";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  clampMealsPerDay,
  isCustomMainMealOrder,
  MAX_MEALS_PER_DAY,
  MIN_MEALS_PER_DAY,
  moveMainMealSlot,
  resolveConfiguredMainMealSlots,
  resolveMealSlotLabel,
} from "@/src/utils/nutritionSystem/mealSlots";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { useProportionalScale } from "@/src/utils/scaling";
import { CollapsibleCard } from "./FormControls";

const MEAL_COUNT_OPTIONS = [1, 2, 3, 4, 5, 6] as const;

interface PreferenceCheckboxProps {
  testID: string;
  checked: boolean;
  question: string;
  hint: string;
  statusText: string;
  checkboxSize: number;
  isDark: boolean;
  onPress: () => void;
}

const PreferenceCheckboxRow = ({
  testID,
  checked,
  question,
  hint,
  statusText,
  checkboxSize,
  isDark,
  onPress,
}: PreferenceCheckboxProps) => (
  <Pressable
    testID={testID}
    accessibilityRole="checkbox"
    accessibilityState={{ checked }}
    accessibilityLabel={question}
    onPress={onPress}
    className={`flex-row items-start gap-3 rounded-xl border p-3 active:opacity-85 ${
      checked
        ? "border-emerald-400 bg-emerald-50/70 dark:border-emerald-700/70 dark:bg-emerald-950/35"
        : "border-gray-200 bg-white dark:border-zinc-800 dark:bg-zinc-950"
    }`}
  >
    <View
      style={{ width: checkboxSize, height: checkboxSize }}
      className={`mt-0.5 items-center justify-center rounded-lg border ${
        checked
          ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
          : "border-gray-300 bg-white dark:border-zinc-600 dark:bg-zinc-900"
      }`}
    >
      {checked ? (
        <Ionicons
          name="checkmark"
          size={16}
          color={isDark ? "#000000" : "#FFFFFF"}
        />
      ) : null}
    </View>

    <View className="flex-1 gap-0.5">
      <Text className="text-xs font-bold text-gray-900 dark:text-white">
        {question}
      </Text>
      <Text className="text-[11px] leading-4 text-gray-500 dark:text-gray-400">
        {hint}
      </Text>
      <Text
        className={`mt-0.5 text-[11px] font-semibold ${
          checked
            ? "text-emerald-700 dark:text-lime-400"
            : "text-gray-500 dark:text-gray-400"
        }`}
      >
        {statusText}
      </Text>
    </View>
  </Pressable>
);

const MealPreferencesSection = ({
  expandTrigger,
}: {
  expandTrigger?: string | null;
}) => {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { responsiveSize } = useProportionalScale();

  const prefs = useNutritionSystemStore(
    useShallow((s) => ({
      mealsPerDay: s.state.profile.mealsPerDay,
      mainMealOrder: s.state.profile.mainMealOrder,
      takesSupplements: s.state.profile.takesSupplements,
      doesExercise: s.state.profile.doesExercise,
      showWorkoutMeals: s.state.profile.showWorkoutMeals,
      showDrinkShortcut: s.state.profile.showDrinkShortcut,
    })),
  );
  const updateProfile = useNutritionSystemStore((s) => s.updateProfile);

  const normalizedMeals = clampMealsPerDay(prefs.mealsPerDay);
  const takesSupplements = Boolean(prefs.takesSupplements);
  const doesExercise = Boolean(prefs.doesExercise);
  const showWorkoutMeals = Boolean(prefs.showWorkoutMeals);
  const showDrinkShortcut = prefs.showDrinkShortcut !== false;

  const stepperSize = responsiveSize(38, { min: 34, max: 44 });
  const orderBtnSize = responsiveSize(34, { min: 32, max: 40 });
  const checkboxSize = responsiveSize(24, { min: 22, max: 28 });

  const resolvedSlots = useMemo(
    () =>
      resolveConfiguredMainMealSlots(normalizedMeals, prefs.mainMealOrder),
    [normalizedMeals, prefs.mainMealOrder],
  );

  const hasCustomOrder = useMemo(
    () => isCustomMainMealOrder(normalizedMeals, prefs.mainMealOrder),
    [normalizedMeals, prefs.mainMealOrder],
  );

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

  const handleToggleDrinkShortcut = () => {
    updateProfile({ showDrinkShortcut: !showDrinkShortcut });
  };

  const slotsSummaryText = useMemo(() => {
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
  }, [resolvedSlots, t]);

  const countLabelText = String(normalizedMeals);
  const previewText = t("nutritionSystem.mealPrefs.homeSlotsPreview", {
    slots: slotsSummaryText,
  });

  const canDecrement = normalizedMeals > MIN_MEALS_PER_DAY;
  const canIncrement = normalizedMeals < MAX_MEALS_PER_DAY;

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
      {/* Meals per day selector (supports realistic 1–6 meals) */}
      <View
        testID="meal-prefs-count-section"
        className="gap-2.5 rounded-xl border border-gray-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950"
      >
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-1 gap-0.5">
            <Text className="text-xs font-bold text-gray-900 dark:text-white">
              {t("nutritionSystem.body.mealsPerDay")}
            </Text>
            <Text className="text-[11px] leading-4 text-gray-500 dark:text-gray-400">
              {t("nutritionSystem.mealPrefs.mealsCountHint", {
                min: MIN_MEALS_PER_DAY,
                max: MAX_MEALS_PER_DAY,
              })}
            </Text>
          </View>

          <View className="flex-row items-center gap-2">
            <Pressable
              testID="meal-prefs-decrement"
              accessibilityRole="button"
              accessibilityLabel={t("nutritionSystem.mealPrefs.decreaseMeals")}
              disabled={!canDecrement}
              onPress={() => handleSelectMealCount(normalizedMeals - 1)}
              style={{ width: stepperSize, height: stepperSize }}
              className={`items-center justify-center rounded-xl border ${
                canDecrement
                  ? "border-gray-300 bg-gray-50 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
                  : "border-gray-200 bg-gray-100 opacity-45 dark:border-zinc-800 dark:bg-zinc-900"
              }`}
            >
              <Ionicons
                name="remove"
                size={18}
                color={isDark ? "#F3F4F6" : "#111827"}
              />
            </Pressable>

            <View className="min-w-[34px] items-center justify-center">
              <Text
                testID="meal-prefs-count-value"
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-base font-extrabold text-emerald-700 dark:text-lime-400"
              >
                {countLabelText}
              </Text>
            </View>

            <Pressable
              testID="meal-prefs-increment"
              accessibilityRole="button"
              accessibilityLabel={t("nutritionSystem.mealPrefs.increaseMeals")}
              disabled={!canIncrement}
              onPress={() => handleSelectMealCount(normalizedMeals + 1)}
              style={{ width: stepperSize, height: stepperSize }}
              className={`items-center justify-center rounded-xl border ${
                canIncrement
                  ? "border-gray-300 bg-gray-50 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
                  : "border-gray-200 bg-gray-100 opacity-45 dark:border-zinc-800 dark:bg-zinc-900"
              }`}
            >
              <Ionicons
                name="add"
                size={18}
                color={isDark ? "#F3F4F6" : "#111827"}
              />
            </Pressable>
          </View>
        </View>

        <View className="flex-row gap-1.5">
          {MEAL_COUNT_OPTIONS.map((count) => {
            const selected = count === normalizedMeals;
            const chipText = String(count);
            return (
              <Pressable
                key={count}
                testID={`meal-prefs-option-${count}`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={t("nutritionSystem.mealPrefs.selectMealsCount", {
                  count,
                })}
                onPress={() => handleSelectMealCount(count)}
                className={`flex-1 items-center justify-center rounded-xl border py-2 ${
                  selected
                    ? "border-emerald-600 bg-emerald-600 dark:border-lime-500 dark:bg-lime-500"
                    : "border-gray-200 bg-gray-50 dark:border-zinc-700 dark:bg-zinc-900"
                }`}
              >
                <Text
                  style={{ fontVariant: ["tabular-nums"] }}
                  className={`text-xs font-extrabold ${
                    selected
                      ? "text-white dark:text-black"
                      : "text-gray-700 dark:text-gray-200"
                  }`}
                >
                  {chipText}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text
          testID="meal-prefs-slots-preview"
          className="text-[11px] font-medium text-emerald-800 dark:text-lime-300"
        >
          {previewText}
        </Text>

        {/* Meal ordering controls unlocked whenever mealsPerDay > 3 */}
        {normalizedMeals > 3 ? (
          <View
            testID="meal-prefs-order-section"
            className="mt-1 gap-2 border-t border-gray-200/80 pt-2.5 dark:border-zinc-800"
          >
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-1 gap-0.5">
                <Text className="text-xs font-bold text-gray-900 dark:text-white">
                  {t("nutritionSystem.mealPrefs.orderTitle")}
                </Text>
                <Text className="text-[11px] leading-4 text-gray-500 dark:text-gray-400">
                  {t("nutritionSystem.mealPrefs.orderHint")}
                </Text>
              </View>
              {hasCustomOrder ? (
                <Pressable
                  testID="meal-prefs-order-reset"
                  accessibilityRole="button"
                  onPress={handleResetOrder}
                  className="rounded-lg border border-gray-300 bg-gray-50 px-2.5 py-1.5 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
                >
                  <Text className="text-[11px] font-semibold text-gray-700 dark:text-gray-200">
                    {t("nutritionSystem.mealPrefs.resetOrder")}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            <View className="gap-1.5">
              {resolvedSlots.map((slot, index) => {
                const slotLabel = resolveMealSlotLabel({
                  mealTime: slot,
                  orderedMainSlots: resolvedSlots,
                  t,
                  variant: "full",
                });
                const isFirst = index === 0;
                const isLast = index === resolvedSlots.length - 1;
                const indexText = String(index + 1);
                const isExtra =
                  slot === MealTime.Meal4 ||
                  slot === MealTime.Meal5 ||
                  slot === MealTime.Meal6;

                return (
                  <View
                    key={slot}
                    testID={`meal-prefs-order-row-${slot}`}
                    className={`flex-row items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 ${
                      isExtra
                        ? "border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/25"
                        : "border-gray-200 bg-gray-50/70 dark:border-zinc-800 dark:bg-zinc-900/60"
                    }`}
                  >
                    <View className="flex-1 flex-row items-center gap-2">
                      <View className="h-6 w-6 items-center justify-center rounded-md bg-white dark:bg-zinc-800">
                        <Text
                          style={{ fontVariant: ["tabular-nums"] }}
                          className="text-xs font-bold text-emerald-700 dark:text-lime-400"
                        >
                          {indexText}
                        </Text>
                      </View>
                      <Text
                        numberOfLines={1}
                        className="flex-1 text-xs font-semibold text-gray-900 dark:text-gray-100"
                      >
                        {slotLabel}
                      </Text>
                    </View>

                    <View className="flex-row items-center gap-1.5">
                      <Pressable
                        testID={`meal-prefs-move-up-${slot}`}
                        accessibilityRole="button"
                        accessibilityLabel={t(
                          "nutritionSystem.mealPrefs.moveUpLabel",
                          { meal: slotLabel },
                        )}
                        disabled={isFirst}
                        onPress={() => handleMoveSlot(index, "up")}
                        style={{ width: orderBtnSize, height: orderBtnSize }}
                        className={`items-center justify-center rounded-lg border ${
                          isFirst
                            ? "border-gray-200 bg-gray-100 opacity-35 dark:border-zinc-800 dark:bg-zinc-900"
                            : "border-gray-300 bg-white active:opacity-75 dark:border-zinc-700 dark:bg-zinc-800"
                        }`}
                      >
                        <Ionicons
                          name="chevron-up"
                          size={16}
                          color={isDark ? "#F3F4F6" : "#111827"}
                        />
                      </Pressable>

                      <Pressable
                        testID={`meal-prefs-move-down-${slot}`}
                        accessibilityRole="button"
                        accessibilityLabel={t(
                          "nutritionSystem.mealPrefs.moveDownLabel",
                          { meal: slotLabel },
                        )}
                        disabled={isLast}
                        onPress={() => handleMoveSlot(index, "down")}
                        style={{ width: orderBtnSize, height: orderBtnSize }}
                        className={`items-center justify-center rounded-lg border ${
                          isLast
                            ? "border-gray-200 bg-gray-100 opacity-35 dark:border-zinc-800 dark:bg-zinc-900"
                            : "border-gray-300 bg-white active:opacity-75 dark:border-zinc-700 dark:bg-zinc-800"
                        }`}
                      >
                        <Ionicons
                          name="chevron-down"
                          size={16}
                          color={isDark ? "#F3F4F6" : "#111827"}
                        />
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}
      </View>

      {/* Checkable question: Do you take dietary supplements? */}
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
        onPress={handleToggleSupplements}
      />

      {/* Conditional checkbox: Show Pre-Workout & Post-Workout buttons ONLY when user exercises */}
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
          onPress={handleToggleWorkoutMeals}
        />
      ) : null}

      {/* Checkable question: Show quick Drinks shortcut */}
      <PreferenceCheckboxRow
        testID="meal-prefs-drinks-checkbox"
        checked={showDrinkShortcut}
        question={t("nutritionSystem.mealPrefs.drinksQuestion")}
        hint={t("nutritionSystem.mealPrefs.drinksHint")}
        statusText={
          showDrinkShortcut
            ? t("nutritionSystem.mealPrefs.drinksShownStatus")
            : t("nutritionSystem.mealPrefs.drinksHiddenStatus")
        }
        checkboxSize={checkboxSize}
        isDark={isDark}
        onPress={handleToggleDrinkShortcut}
      />

      <Text className="text-[11px] leading-4 text-gray-500 dark:text-gray-400">
        {t("nutritionSystem.mealPrefs.quickExtrasNote")}
      </Text>
      </CollapsibleCard>
    </FocusHighlight>
  );
};

export default memo(MealPreferencesSection);
