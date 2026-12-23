import { useMemo } from "react";
import { Text, View } from "react-native";
import ChartCircle from "../ChartCircle";
import ChartLine from "../ChartLine";
import useMeals from "@/src/query/hooks/useMeals";
import { calculateTotalCalories } from "@/src/screens/home/utils";
import { Food } from "@/src/screens/home/types";
import useMe from "@/src/query/hooks/useMe";
import { cn } from "@/src/utils/cn";
import { IconColors } from "@/src/constants/Colors";
import { useTranslation } from "react-i18next";
import { translateText } from "@/src/i18n";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import {
  buildLiveMealSnapshot,
  evaluateNutritionCapabilities,
  formatLocalDateKey,
  normalizeLiveSlots,
  resolveActiveDailyTargets,
  resolveConfiguredMainMealSlots,
} from "@/src/utils/nutritionSystem";
import { useAddMealRoutingStore } from "@/src/screens/addMeal/mealRoutingStore";

type OverviewProps = {
  startDate: string;
  endDate: string;
};

const Overview = ({ startDate, endDate }: OverviewProps) => {
  const { t } = useTranslation();
  const { meals } = useMeals({
    startDate,
    endDate,
  });

  const { me } = useMe();
  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );

  const appSignals = useMemo(
    () => readAppUsageSignalsFromStorage(),
    // Re-read storage logs whenever state or meal/water signal revision changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nutritionState.updatedAt, usageSignalsRevision],
  );

  const evaluation = useMemo(
    () =>
      evaluateNutritionCapabilities(
        nutritionState,
        nutritionPlan,
        startDate,
        appSignals,
      ),
    [nutritionState, nutritionPlan, startDate, appSignals],
  );

  const activeTargets = useMemo(
    () =>
      resolveActiveDailyTargets(
        nutritionState,
        nutritionPlan,
        startDate,
        evaluation,
      ),
    [nutritionState, nutritionPlan, startDate, evaluation],
  );

  const totalCalories = calculateTotalCalories(meals as Record<string, Food[]>);

  const routingStore = useAddMealRoutingStore();
  const todayDateKey = useMemo(() => formatLocalDateKey(new Date()), []);
  const liveSnapshot = useMemo(() => {
    const mainSlots = resolveConfiguredMainMealSlots(
      nutritionState.profile.mealsPerDay,
      nutritionState.profile.mainMealOrder,
    );
    const liveSlots = normalizeLiveSlots([
      ...mainSlots,
      "snack",
      ...(nutritionState.profile.showWorkoutMeals
        ? ["pre_workout", "post_workout"]
        : []),
      ...(nutritionState.profile.showDrinkShortcut !== false ? ["drink"] : []),
    ]);
    return buildLiveMealSnapshot({
      date: startDate,
      todayDate: todayDateKey,
      dailyGoalKcal:
        activeTargets.targetCalories > 0
          ? activeTargets.targetCalories
          : me?.nutritionalNeed?.calories || 2400,
      liveSlots,
      mealsBySlot: meals,
      preferences: routingStore.prefs,
      waterMl: appSignals.todayWaterMl,
      waterTargetMl: activeTargets.hydrationTargetMl,
      dailyLogs: appSignals.dailyLogs,
      isDraft: false,
    });
  }, [
    activeTargets.hydrationTargetMl,
    activeTargets.targetCalories,
    appSignals.dailyLogs,
    appSignals.todayWaterMl,
    me?.nutritionalNeed?.calories,
    meals,
    nutritionState.profile.mainMealOrder,
    nutritionState.profile.mealsPerDay,
    nutritionState.profile.showDrinkShortcut,
    nutritionState.profile.showWorkoutMeals,
    routingStore.prefs,
    startDate,
    todayDateKey,
  ]);

  const total =
    activeTargets.targetCalories > 0
      ? activeTargets.targetCalories
      : me?.nutritionalNeed?.calories || 2400;
  const consumedCalories = Math.round(totalCalories.total.energy);
  const macroNutrients = {
    carbs: totalCalories.total.carbs || 0,
    protein: totalCalories.total.protein || 0,
    fat: totalCalories.total.fat || 0,
    fiber: totalCalories.total.fiber || 0,
    saturatedFat: totalCalories.total.saturatedFat || 0,
  };

  const maximumNutrients = {
    carbs: Math.max(
      1,
      activeTargets.carbsGrams || me?.nutritionalNeed?.carbs || 300,
    ),
    protein: Math.max(
      1,
      activeTargets.proteinGrams || me?.nutritionalNeed?.protein || 100,
    ),
    fat: Math.max(1, activeTargets.fatGrams || me?.nutritionalNeed?.fat || 70),
  };

  const showPrecisionSecondaryRow =
    nutritionState.systemTier !== "standard" ||
    evaluation.unlockedCapabilities.some(
      (cap) => cap.id === "precision_macros_and_fiber",
    );

  const fiberSummary = `${t("nutritionSystem.dashboard.fiberLabel")}: ${Math.round(macroNutrients.fiber)} / ${activeTargets.fiberGrams} ${t("General.GR")}`;
  const satFatSummary = `${t("nutritionSystem.dashboard.satFatCapLabel")}: ${Math.round(macroNutrients.saturatedFat)} / ≤${activeTargets.saturatedFatCapGrams} ${t("General.GR")}`;

  return (
    <View
      testID="overview-card"
      className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
    >
      <View className="flex-row items-center justify-between px-3 py-3">
        <View className="flex-1 items-center justify-center">
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-xl font-black text-gray-900 dark:text-gray-100"
          >
            {total}
          </Text>
          <Text className="mt-0.5 text-xs font-medium text-gray-500 dark:text-gray-400">
            {t("Overview.TOTAL")}
          </Text>
        </View>

        <ChartCircle calorie={consumedCalories} total={total} />

        <View className="flex-1 items-center justify-center">
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className={cn("text-xl font-black text-gray-900 dark:text-gray-100", {
              "text-rose-500 dark:text-rose-400": total < consumedCalories,
            })}
          >
            {Math.abs(Math.round(total - consumedCalories))}
          </Text>
          <Text
            className={cn("mt-0.5 text-xs font-medium", {
              "text-gray-500 dark:text-gray-400": total >= consumedCalories,
              "text-rose-500 dark:text-rose-400": total < consumedCalories,
            })}
          >
            {total >= consumedCalories
              ? t("Overview.REMAINING")
              : t("Overview.EXCEEDED")}
          </Text>
        </View>
      </View>

      <View className="flex-row items-center justify-around border-t border-gray-100 bg-gray-50/70 px-2 py-2.5 dark:border-zinc-800 dark:bg-zinc-800/80">
        <View className="flex-1 items-center px-1">
          <View className="mb-1 flex-row items-center gap-1.5">
            <View
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: IconColors.carbohydrate }}
            />
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("General.CARBS")}
            </Text>
          </View>
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="mb-1 text-xs font-bold text-gray-800 dark:text-gray-200"
          >
            {macroNutrients.carbs.toFixed(0)}
            {translateText(" / ")}
            {maximumNutrients.carbs}
            {translateText(" ")}
            {t("General.GR")}
          </Text>
          <ChartLine value={macroNutrients.carbs / maximumNutrients.carbs} />
        </View>

        <View className="flex-1 items-center px-1">
          <View className="mb-1 flex-row items-center gap-1.5">
            <View
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: IconColors.protein }}
            />
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("General.PROTEIN")}
            </Text>
          </View>
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="mb-1 text-xs font-bold text-gray-800 dark:text-gray-200"
          >
            {macroNutrients.protein.toFixed(0)}
            {translateText(" / ")}
            {maximumNutrients.protein}
            {translateText(" ")}
            {t("General.GR")}
          </Text>
          <ChartLine
            value={macroNutrients.protein / maximumNutrients.protein}
          />
        </View>

        <View className="flex-1 items-center px-1">
          <View className="mb-1 flex-row items-center gap-1.5">
            <View
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: IconColors.fat }}
            />
            <Text className="text-xs font-medium text-gray-600 dark:text-gray-300">
              {t("General.FAT")}
            </Text>
          </View>
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="mb-1 text-xs font-bold text-gray-800 dark:text-gray-200"
          >
            {macroNutrients.fat.toFixed(0)}
            {translateText(" / ")}
            {maximumNutrients.fat}
            {translateText(" ")}
            {t("General.GR")}
          </Text>
          <ChartLine value={macroNutrients.fat / maximumNutrients.fat} />
        </View>
      </View>

      {showPrecisionSecondaryRow ? (
        <View
          testID="overview-precision-secondary-row"
          className="flex-row items-center justify-between border-t border-gray-100 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-[11px] font-semibold text-gray-600 dark:text-gray-300"
          >
            {fiberSummary}
          </Text>
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className={cn(
              "text-[11px] font-semibold",
              macroNutrients.saturatedFat > activeTargets.saturatedFatCapGrams
                ? "text-amber-600 dark:text-amber-400"
                : "text-gray-600 dark:text-gray-300",
            )}
          >
            {satFatSummary}
          </Text>
        </View>
      ) : null}

      {liveSnapshot.offDayMode ||
      liveSnapshot.beverageCalories > 0 ||
      liveSnapshot.isOverDailyGoal ? (
        <View
          testID="overview-live-meal-sync-row"
          className="flex-row flex-wrap items-center gap-1.5 border-t border-gray-100 bg-gray-50/50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900"
        >
          {liveSnapshot.offDayMode ? (
            <View className="rounded-full bg-indigo-100 px-2 py-0.5 dark:bg-indigo-950/60">
              <Text className="text-[10px] font-bold text-indigo-800 dark:text-indigo-200">
                {t("Overview.OFF_DAY_BADGE")}
              </Text>
            </View>
          ) : null}
          {liveSnapshot.beverageCalories > 0 ? (
            <View className="rounded-full bg-sky-100 px-2 py-0.5 dark:bg-sky-950/60">
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-[10px] font-semibold text-sky-800 dark:text-sky-200"
              >
                {t("Overview.BEVERAGE_SHARE", {
                  kcal: liveSnapshot.beverageCalories,
                  pct: liveSnapshot.beverageCalorieSharePct,
                })}
              </Text>
            </View>
          ) : null}
          {liveSnapshot.isOverDailyGoal && !liveSnapshot.offDayMode ? (
            <View className="rounded-full bg-amber-100 px-2 py-0.5 dark:bg-amber-950/60">
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-[10px] font-semibold text-amber-800 dark:text-amber-200"
              >
                {t("Overview.OVERAGE_BADGE", {
                  kcal: liveSnapshot.realOverageKcal,
                })}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

export default Overview;
