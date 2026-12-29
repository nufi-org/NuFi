import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { LiveMealSnapshot } from "@/src/utils/nutritionSystem";

export function RoutingReadOnlyStrip({
  snapshot,
  trendLabel,
}: {
  snapshot: LiveMealSnapshot;
  trendLabel: string;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row flex-wrap items-center gap-1.5">
      <View className="rounded-lg bg-white px-2 py-1 dark:bg-zinc-800">
        <Text className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
          {t("home.addMeal.routing.BEVERAGE_SHARE", {
            kcal: snapshot.beverageCalories,
            pct: snapshot.beverageCalorieSharePct,
          })}
        </Text>
      </View>
      <View
        className={`rounded-lg px-2 py-1 ${
          snapshot.hydrationSummary.isOverflow
            ? "bg-amber-100 dark:bg-amber-950/60"
            : "bg-white dark:bg-zinc-800"
        }`}
      >
        <Text className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
          {snapshot.hydrationSummary.isOverflow
            ? t("home.addMeal.routing.HYDRATION_OVERFLOW", {
                ml: snapshot.hydrationSummary.totalMl,
              })
            : t("home.addMeal.routing.HYDRATION_READONLY", {
                ml: snapshot.hydrationSummary.totalMl,
              })}
        </Text>
      </View>
      {snapshot.weeklySmoothing.evaluatedDays > 0 ? (
        <View className="rounded-lg bg-white px-2 py-1 dark:bg-zinc-800">
          <Text className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
            {[
              t("home.addMeal.routing.WEEKLY_SMOOTHING_LABEL", {
                avg: snapshot.weeklySmoothing.rollingAverageKcal,
                goal: snapshot.weeklySmoothing.rollingGoalKcal,
              }),
              trendLabel,
            ].join(" · ")}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
