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
  computeMealCalorieTargets,
  resolveActiveDailyTargets,
} from "@/src/utils/nutritionSystem";

const MAX_RECORDS_TO_SHOW = 3;

// Header component for each meal section showing title, calories (or supplement count) and add button
const MealHeader = ({
  title,
  calories,
  mealTime,
  startDate,
  endDate,
  isSupplementCategory,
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

  const headerBadgeText = isSupplementCategory
    ? t("Meals.SUPPLEMENTS_COUNT", { count: itemCount })
    : `${Math.round(calories)} ${t("General.CAL")}`;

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
  meals,
  energyNeed,
  startDate,
  endDate,
}: MealSectionProps) => {
  const { t } = useTranslation();
  const isSupplementSection = mealType === "supplements";

  const mealIcons = {
    breakfast: t("Meals.BREAKFAST"),
    lunch: t("Meals.LUNCH"),
    dinner: t("Meals.DINNER"),
    supplements: t("Meals.SUPPLEMENTS"),
  };

  const mealData = meals[mealType] || [];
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
        title={mealIcons[mealType]}
        calories={energyNeed}
        mealTime={mealType}
        startDate={startDate}
        endDate={endDate}
        isSupplementCategory={isSupplementSection}
        itemCount={mealData.length}
      />

      {mealData.length === 0 ? (
        <NoRecords />
      ) : (
        sortedMeals.map((meal) => {
          const mult =
            typeof meal.multiplier === "number" &&
            Number.isFinite(meal.multiplier) &&
            meal.multiplier > 0
              ? meal.multiplier
              : 1;
          const isSuppItem =
            isSupplementSection ||
            meal.source === "supplement" ||
            Boolean(meal.supplementMeta);
          const meta = meal.supplementMeta;
          const suppUnitLabel = meta
            ? t(`supplements.units.${meta.enteredUnit}`)
            : "";
          const suppFormLabel = meta?.formId
            ? t(`supplements.forms.${meta.formId}`, {
                defaultValue: meta.formLabel ?? meal.category_description,
              })
            : meta?.formLabel || meal.category_description;
          const descriptionText = isSuppItem && meta
            ? t("Meals.SUPPLEMENT_DOSE_LINE", {
                dose: Math.round(meta.enteredDose * mult * 100) / 100,
                unit: suppUnitLabel,
                form: suppFormLabel,
              })
            : meal.category_description;
          const rightBadgeText = isSuppItem && meta
            ? `${Math.round(meta.enteredDose * mult * 100) / 100} ${suppUnitLabel}`
            : undefined;

          return (
            <MealItem
              key={meal.id}
              title={meal.foodName}
              calories={Math.round((meal.energy || 0) * mult)}
              image={meal.lowResImage}
              description={descriptionText}
              rightBadgeText={rightBadgeText}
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
  const { meals } = useMeals({ startDate, endDate });
  const { me } = useMe();
  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);

  const activeTargets = resolveActiveDailyTargets(
    nutritionState,
    nutritionPlan,
    startDate,
  );

  // Calculate calorie distribution for each meal from active nutrition targets
  const totalCalories =
    activeTargets.targetCalories > 0
      ? activeTargets.targetCalories
      : me?.nutritionalNeed?.calories || 0;
  const energyNeedPerMeal = computeMealCalorieTargets(totalCalories);

  const mealTypes = ["breakfast", "lunch", "dinner", "supplements"] as const;

  return (
    <View className="overflow-hidden rounded-lg bg-gray-50 p-2 dark:bg-gray-800">
      {mealTypes.map((mealType) => (
        <MealSection
          key={mealType}
          mealType={mealType}
          meals={meals || { [mealType]: [] }}
          energyNeed={
            mealType === "supplements" ? 0 : energyNeedPerMeal[mealType]
          }
          startDate={startDate}
          endDate={endDate}
        />
      ))}
    </View>
  );
};

export default Meals;
