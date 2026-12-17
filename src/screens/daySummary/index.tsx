import AnimatedFloatingButton from "@/src/components/AnimatedFloatingButton";
import ScreenView from "@/src/components/ScreenView";
import useMeals from "@/src/query/hooks/useMeals";
import { Food } from "@/src/screens/home/types";
import { calculateTotalCalories } from "@/src/screens/home/utils";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  computeMealCalorieTargets,
  resolveActiveDailyTargets,
} from "@/src/utils/nutritionSystem";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

type DaySummaryProps = {
  startDate: string;
  endDate: string;
};

type MealType = (typeof mealTypes)[number];
const mealTypes = ["breakfast", "lunch", "dinner"] as const;

const MealItem = ({ meal }: { meal: Food }) => {
  const { t } = useTranslation();
  const mult =
    typeof meal.multiplier === "number" &&
    Number.isFinite(meal.multiplier) &&
    meal.multiplier > 0
      ? meal.multiplier
      : 1;
  const itemKcal = Math.round((meal.energy || 0) * mult);

  const itemCalText = `${itemKcal} ${t("General.CAL")}`;

  return (
    <View key={meal.id} className="mb-2 mt-2 flex flex-row items-center gap-2">
      <Image
        source={{ uri: meal.lowResImage }}
        style={{
          width: 60,
          height: 60,
          borderWidth: 1,
          borderColor: "#00000030",
          borderRadius: 4,
        }}
      />
      <View className="flex flex-1 flex-col space-y-1">
        <View className="flex-row items-center justify-between gap-2">
          <Text
            numberOfLines={1}
            className="flex-1 text-base font-bold text-black dark:text-white"
          >
            {meal.foodName}
          </Text>
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-xs font-semibold text-gray-600 dark:text-gray-300"
          >
            {itemCalText}
          </Text>
        </View>
        <Text className="text-xs font-semibold text-gray-800 dark:text-gray-400">
          {meal.category_description}
        </Text>
        <Text
          numberOfLines={2}
          className="text-xs text-gray-800 dark:text-gray-400"
        >
          {meal.main_food_description}
        </Text>
      </View>
    </View>
  );
};

const MealSection = ({
  type,
  meals,
  consumedKcal,
  targetKcal,
  index,
}: {
  type: MealType;
  meals: Food[];
  consumedKcal: number;
  targetKcal: number;
  index: number;
}) => {
  const { colorScheme } = useColorScheme();
  const { t } = useTranslation();
  const consumedText = `${Math.round(consumedKcal)} `;
  const targetText = `/ ${Math.round(targetKcal)} ${t("General.CAL")}`;

  return (
    <Animated.View className="p-0" entering={FadeIn.delay(300 * (index + 1))}>
      <View className="flex flex-col space-y-2 rounded-lg bg-gray-50 p-4 dark:bg-gray-800">
        <Text className="text-xl font-semibold text-green-600 dark:text-lime-400">
          {t(`Meals.${type.toUpperCase()}`)}
        </Text>

        <View className="mt-2 flex flex-row items-center gap-2">
          <Ionicons
            name="flame"
            size={18}
            color={colorScheme === "dark" ? "white" : "black"}
          />
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-xl font-semibold dark:text-white"
          >
            {consumedText}
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {targetText}
            </Text>
          </Text>
        </View>

        {meals.map((meal) => (
          <MealItem key={meal.id} meal={meal} />
        ))}
      </View>
    </Animated.View>
  );
};

const DaySummary = ({ startDate, endDate }: DaySummaryProps) => {
  const { meals } = useMeals({ startDate, endDate });
  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const activeTargets = resolveActiveDailyTargets(
    nutritionState,
    nutritionPlan,
    startDate,
  );
  const mealTargets = computeMealCalorieTargets(activeTargets.targetCalories);
  const calculated = calculateTotalCalories(meals as Record<string, Food[]>);

  return (
    <View className="flex-1">
      <ScreenView scrollable>
        <View className="gap-2 p-4">
          {mealTypes.map((type, index) => (
            <MealSection
              key={type}
              type={type}
              meals={meals?.[type] ?? []}
              consumedKcal={calculated[type].energy}
              targetKcal={mealTargets[type]}
              index={index}
            />
          ))}
        </View>
      </ScreenView>
      <AnimatedFloatingButton
        onButtonPress={() => {
          router.push(
            `/aiRecommendation?startDate=${startDate}&endDate=${endDate}`,
          );
        }}
      />
    </View>
  );
};

export default DaySummary;
