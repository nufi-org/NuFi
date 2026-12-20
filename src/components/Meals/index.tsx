import { translateText } from "@/src/i18n";
import useMe from "@/src/query/hooks/useMe";
import useMeals from "@/src/query/hooks/useMeals";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import { useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { LightSpeedInLeft } from "react-native-reanimated";
import IconButton from "../IconButton";
import { MealSectionProps, MealsProps } from "./types";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  computeMealCalorieTargetsForSlots,
  isPureMicronutrientSupplement,
  isQuickExtraMealSlot,
  resolveActiveDailyTargets,
  resolveMealSlotLabel,
  resolveVisibleMealSlots,
} from "@/src/utils/nutritionSystem";
import { MealTime } from "@/src/screens/home/types";

import { resolveLocalizedMealFood } from "@/src/utils/localizeMealFood";

const MAX_RECORDS_TO_SHOW = 3;

// Header component for each meal section showing title, calories (or supplement count) and add button
const MealHeader = ({
  title,
  calories,
  mealTime,
  startDate,
  endDate,
  isSupplementCategory,
  isFlexibleExtra = false,
  itemCount = 0,
}: MealsProps) => {
  const { colorScheme } = useColorScheme();
  const { t } = useTranslation();

  const handleAddMeal = () => {
    router.push({
      pathname: `/addMeal`,
      params: { mealTime, startDate, endDate },
    });
  };

  const roundedCalories = Math.round(calories);
  const headerBadgeText = isSupplementCategory
    ? t("Meals.SUPPLEMENTS_COUNT", { count: itemCount })
    : isFlexibleExtra
      ? t("Meals.EXTRA_LOGGED_CALORIES", { calories: roundedCalories })
      : `${roundedCalories} ${t("General.CAL")}`;

  return (
    <View
      testID={`meal-section-header-${mealTime}`}
      className="flex flex-row items-center justify-between rounded-lg bg-gray-100 px-2 dark:bg-gray-700"
    >
      <Text className="py-2 text-lg font-semibold text-gray-900 dark:text-gray-100">
        {title}
        {translateText(" ")}
        <Text className="text-sm text-gray-400 dark:text-gray-300">
          {headerBadgeText}
        </Text>
      </Text>

      <IconButton
        testID={`meal-add-btn-${mealTime}`}
        icon={
          <Ionicons
            name="add"
            size={18}
            color={colorScheme === "dark" ? "white" : "black"}
          />
        }
        onPress={handleAddMeal}
      />
    </View>
  );
};

// Individual meal item showing food or supplement details
type MealItemProps = {
  title: string;
  calories: number;
  image: string;
  description: string;
  rightBadgeText?: string;
  isSupplementItem?: boolean;
  onPress: () => void;
};

const MealItem = ({
  title,
  calories,
  image,
  description,
  rightBadgeText,
  isSupplementItem,
  onPress,
}: MealItemProps) => {
  const MemorizedImage = useMemo(() => Image, []);
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const { responsiveSize } = useProportionalScale();
  const mealImageSize = responsiveSize(60, { min: 52, max: 72 });
  const suppIconBoxSize = responsiveSize(44, { min: 38, max: 52 });

  const trailingText = rightBadgeText ?? `${calories} ${t("General.CAL")}`;

  return (
    <Animated.View entering={LightSpeedInLeft}>
      <Pressable
        onPress={onPress}
        className="flex flex-row items-center justify-between px-4 py-3"
      >
        <View className="flex-1 flex-row items-center">
          {isSupplementItem ? (
            <View
              style={{
                width: suppIconBoxSize,
                height: suppIconBoxSize,
                marginEnd: 10,
              }}
              className="items-center justify-center rounded-xl bg-teal-50 dark:bg-teal-950/60"
            >
              <Ionicons
                name="medkit-outline"
                size={20}
                color={colorScheme === "dark" ? "#2DD4BF" : "#0F766E"}
              />
            </View>
          ) : image ? (
            <MemorizedImage
              source={{ uri: image }}
              style={{
                width: mealImageSize,
                height: mealImageSize,
                borderRadius: 4,
                borderWidth: 1,
                borderColor: "#00000030",
                marginEnd: 8,
              }}
            />
          ) : null}
          <View className="flex-1">
            <Text
              className="text-md w-3/4 font-semibold text-gray-900 dark:text-gray-100"
              numberOfLines={1}
            >
              {title}
            </Text>
            <Text
              className="text-md text-gray-400 dark:text-gray-300"
              numberOfLines={1}
            >
              {description}
            </Text>
          </View>
        </View>
        <Text className="text-xs font-semibold tabular-nums text-gray-500 dark:text-gray-300">
          {trailingText}
        </Text>
      </Pressable>
    </Animated.View>
  );
};

// Shown when no meals are recorded
const NoRecords = () => {
  const { t } = useTranslation();
  return (
    <View className="flex flex-col justify-center px-4 py-3">
      <Text className="text-md text-gray-900 dark:text-gray-100">
        {t("Meals.NO_RECORDS")}
      </Text>
    </View>
  );
};

// Shows count of additional records beyond display limit
const MoreRecords = ({ count }: { count: number }) => {
  const { t } = useTranslation();
  return (
    <View className="mb-2 flex flex-col justify-center rounded-lg bg-gray-100 px-4 py-3 opacity-50 dark:bg-gray-700">
      <Text className="text-md text-gray-900 dark:text-gray-100">
        {t("Meals.MORE_RECORDS", { count })}
      </Text>
    </View>
  );
};

// Section component for each meal type (breakfast/lunch/dinner/supplements)
const MealSection = ({
  mealType,
  orderedMainSlots,
  meals,
  energyNeed,
  startDate,
  endDate,
}: MealSectionProps & { orderedMainSlots: readonly MealTime[] }) => {
  const { t, i18n } = useTranslation();
  const isSupplementSection = mealType === MealTime.Supplements;
  const isFlexibleExtra = isQuickExtraMealSlot(mealType);

  const sectionTitle = resolveMealSlotLabel({
    mealTime: mealType,
    orderedMainSlots,
    t,
    variant: "full",
  });
  const mealData = meals[mealType] || [];
  const loggedCaloriesSum = mealData.reduce((sum, item) => {
    if (isPureMicronutrientSupplement(item)) return sum;
    const mult =
      typeof item.multiplier === "number" && item.multiplier > 0
        ? item.multiplier
        : 1;
    return sum + (Number(item.energy) || 0) * mult;
  }, 0);
  const sortedMeals = (
    isSupplementSection
      ? [...mealData]
      : [...mealData].sort((a, b) => b.energy - a.energy)
  ).slice(0, MAX_RECORDS_TO_SHOW);

  const handleMealPress = () => {
    router.push(`/daySummary?startDate=${startDate}&endDate=${endDate}`);
  };

  return (
    <>
      <MealHeader
        title={sectionTitle}
        calories={isFlexibleExtra ? loggedCaloriesSum : energyNeed}
        mealTime={mealType}
        startDate={startDate}
        endDate={endDate}
        isSupplementCategory={isSupplementSection}
        isFlexibleExtra={isFlexibleExtra}
        itemCount={mealData.length}
      />

      {mealData.length === 0 ? (
        <NoRecords />
      ) : (
        sortedMeals.map((meal) => {
          const localized = resolveLocalizedMealFood(meal, {
            language: i18n.language,
            t,
          });
          const isSuppItem = isSupplementSection || localized.isSupplement;

          return (
            <MealItem
              key={meal.id}
              title={localized.title}
              calories={localized.scaledCalories}
              image={meal.lowResImage}
              description={localized.mealsListDescription}
              rightBadgeText={localized.rightBadgeText}
              isSupplementItem={isSuppItem}
              onPress={handleMealPress}
            />
          );
        })
      )}

      {mealData.length > MAX_RECORDS_TO_SHOW && (
        <MoreRecords count={mealData.length - MAX_RECORDS_TO_SHOW} />
      )}
    </>
  );
};

// Main Meals component
const Meals = ({
  startDate,
  endDate,
}: {
  startDate: string;
  endDate: string;
}) => {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { meals } = useMeals({ startDate, endDate });
  const { me } = useMe();
  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);

  const activeTargets = resolveActiveDailyTargets(
    nutritionState,
    nutritionPlan,
    startDate,
  );

  const totalCalories =
    activeTargets.targetCalories > 0
      ? activeTargets.targetCalories
      : me?.nutritionalNeed?.calories || 0;

  const visibleSlots = resolveVisibleMealSlots({
    mealsPerDay: nutritionState.profile.mealsPerDay,
    mainMealOrder: nutritionState.profile.mainMealOrder,
    takesSupplements: nutritionState.profile.takesSupplements,
    doesExercise: nutritionState.profile.doesExercise,
    showWorkoutMeals: nutritionState.profile.showWorkoutMeals,
    showDrinkShortcut: nutritionState.profile.showDrinkShortcut,
    loggedMealsByType: meals,
  });

  const energyNeedPerMeal = computeMealCalorieTargetsForSlots(
    totalCalories,
    visibleSlots.configuredMainSlots,
  );

  const handleOpenQuickSlot = (mealTime: MealTime) => {
    router.push({
      pathname: `/addMeal`,
      params: { mealTime, startDate, endDate },
    });
  };

  return (
    <View className="overflow-hidden rounded-lg bg-gray-50 p-2 dark:bg-gray-800">
      {visibleSlots.orderedSections.map((mealType) => (
        <MealSection
          key={mealType}
          mealType={mealType}
          orderedMainSlots={visibleSlots.mainSlots}
          meals={meals || { [mealType]: [] }}
          energyNeed={
            mealType === MealTime.Supplements || isQuickExtraMealSlot(mealType)
              ? 0
              : (energyNeedPerMeal[mealType] ?? 0)
          }
          startDate={startDate}
          endDate={endDate}
        />
      ))}

      {/* Quick additions: Snack + optional Pre-Workout, Post-Workout, and Drink */}
      <View
        testID="meals-quick-extras-bar"
        className="mt-2 flex-row flex-wrap gap-2 border-t border-gray-200/80 pt-2 dark:border-gray-700/80"
      >
        <Pressable
          testID="meal-quick-add-snack"
          accessibilityRole="button"
          accessibilityLabel={t("Meals.ADD_SNACK")}
          onPress={() => handleOpenQuickSlot(MealTime.Snack)}
          style={{ minWidth: "46%", flexGrow: 1, minHeight: 44 }}
          className="flex-row items-center justify-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50/90 px-2.5 py-2.5 active:opacity-80 dark:border-amber-800/60 dark:bg-amber-950/40"
        >
          <Ionicons
            name="cafe-outline"
            size={16}
            color={isDark ? "#FCD34D" : "#B45309"}
          />
          <Text
            numberOfLines={1}
            className="text-xs font-bold text-amber-900 dark:text-amber-200"
          >
            {t("Meals.ADD_SNACK")}
          </Text>
        </Pressable>

        {visibleSlots.showWorkoutButtons ? (
          <>
            <Pressable
              testID="meal-quick-add-pre_workout"
              accessibilityRole="button"
              accessibilityLabel={t("Meals.ADD_PRE_WORKOUT")}
              onPress={() => handleOpenQuickSlot(MealTime.PreWorkout)}
              style={{ minWidth: "46%", flexGrow: 1, minHeight: 44 }}
              className="flex-row items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50/90 px-2.5 py-2.5 active:opacity-80 dark:border-emerald-800/60 dark:bg-emerald-950/40"
            >
              <Ionicons
                name="barbell-outline"
                size={16}
                color={isDark ? "#6EE7B7" : "#047857"}
              />
              <Text
                numberOfLines={1}
                className="text-xs font-bold text-emerald-900 dark:text-emerald-200"
              >
                {t("Meals.ADD_PRE_WORKOUT")}
              </Text>
            </Pressable>

            <Pressable
              testID="meal-quick-add-post_workout"
              accessibilityRole="button"
              accessibilityLabel={t("Meals.ADD_POST_WORKOUT")}
              onPress={() => handleOpenQuickSlot(MealTime.PostWorkout)}
              style={{ minWidth: "46%", flexGrow: 1, minHeight: 44 }}
              className="flex-row items-center justify-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50/90 px-2.5 py-2.5 active:opacity-80 dark:border-teal-800/60 dark:bg-teal-950/40"
            >
              <Ionicons
                name="fitness-outline"
                size={16}
                color={isDark ? "#5EEAD4" : "#0F766E"}
              />
              <Text
                numberOfLines={1}
                className="text-xs font-bold text-teal-900 dark:text-teal-200"
              >
                {t("Meals.ADD_POST_WORKOUT")}
              </Text>
            </Pressable>
          </>
        ) : null}

        {visibleSlots.showDrinkButton ? (
          <Pressable
            testID="meal-quick-add-drink"
            accessibilityRole="button"
            accessibilityLabel={t("Meals.ADD_DRINK")}
            onPress={() => handleOpenQuickSlot(MealTime.Drink)}
            style={{ minWidth: "46%", flexGrow: 1, minHeight: 44 }}
            className="flex-row items-center justify-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50/90 px-2.5 py-2.5 active:opacity-80 dark:border-sky-800/60 dark:bg-sky-950/40"
          >
            <Ionicons
              name="water-outline"
              size={16}
              color={isDark ? "#7DD3FC" : "#0369A1"}
            />
            <Text
              numberOfLines={1}
              className="text-xs font-bold text-sky-900 dark:text-sky-200"
            >
              {t("Meals.ADD_DRINK")}
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
};

export default Meals;
