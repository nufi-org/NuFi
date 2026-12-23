import {
  resetCalorieDistribution,
  toggleOffDayMode,
} from "@/src/screens/addMeal/mealRoutingStore";
import type { LiveMealSnapshot } from "@/src/utils/nutritionSystem";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

export type MealsLiveHeaderStripProps = {
  snapshot: LiveMealSnapshot;
  hasCustomSplit: boolean;
  isDark: boolean;
};

// Compact live header strip for Off-Day toggle/badge, Beverage share, Overage, and Split reset
export const MealsLiveHeaderStrip = ({
  snapshot,
  hasCustomSplit,
  isDark,
}: MealsLiveHeaderStripProps) => {
  const { t } = useTranslation();

  return (
    <View
      testID="meals-live-header"
      className="mb-2 flex-row flex-wrap items-center justify-between gap-1.5 border-b border-gray-200/80 pb-2 dark:border-gray-700/80"
    >
      <View className="flex-1 flex-row flex-wrap items-center gap-1.5">
        {!snapshot.isPastDay ? (
          <Pressable
            testID="meals-off-day-toggle"
            accessibilityRole="button"
            accessibilityLabel={t("MealsLive.OFF_DAY_TOGGLE_A11Y")}
            onPress={() => toggleOffDayMode(snapshot.date)}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
            style={{ minHeight: 36 }}
            className={`flex-row items-center justify-center gap-1 rounded-full border px-3 py-1.5 active:opacity-80 ${
              snapshot.offDayMode
                ? "border-indigo-300 bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/70"
                : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900"
            }`}
          >
            <Ionicons
              name={snapshot.offDayMode ? "sparkles" : "sparkles-outline"}
              size={12}
              color={
                snapshot.offDayMode
                  ? isDark
                    ? "#A5B4FC"
                    : "#4338CA"
                  : isDark
                    ? "#9CA3AF"
                    : "#4B5563"
              }
            />
            <Text
              className={`text-[11px] font-bold ${
                snapshot.offDayMode
                  ? "text-indigo-900 dark:text-indigo-200"
                  : "text-gray-700 dark:text-gray-300"
              }`}
            >
              {snapshot.offDayMode
                ? t("MealsLive.OFF_DAY_ACTIVE")
                : t("MealsLive.OFF_DAY_ENABLE")}
            </Text>
          </Pressable>
        ) : snapshot.offDayMode ? (
          <View
            testID="meals-off-day-chip"
            className="rounded-full bg-indigo-100 px-2.5 py-1 dark:bg-indigo-950/70"
          >
            <Text className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
              {t("MealsLive.OFF_DAY_ACTIVE")}
            </Text>
          </View>
        ) : null}

        {snapshot.offDayMode && !snapshot.isPastDay ? (
          <View
            testID="meals-off-day-chip"
            className="rounded-full bg-indigo-50 px-2 py-0.5 dark:bg-indigo-950/40"
          >
            <Text className="text-[10px] font-semibold text-indigo-800 dark:text-indigo-200">
              {t("Overview.OFF_DAY_BADGE")}
            </Text>
          </View>
        ) : null}

        {snapshot.beverageCalories > 0 ? (
          <View
            testID="meals-beverage-share-chip"
            className="rounded-full bg-sky-100 px-2.5 py-1 dark:bg-sky-950/60"
          >
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-[11px] font-semibold text-sky-900 dark:text-sky-200"
            >
              {t("MealsLive.BEVERAGE_SHARE", {
                kcal: snapshot.beverageCalories,
                pct: snapshot.beverageCalorieSharePct,
              })}
            </Text>
          </View>
        ) : null}

        {snapshot.isOverDailyGoal &&
        !snapshot.offDayMode &&
        snapshot.realOverageKcal > 0 ? (
          <View
            testID="meals-overage-chip"
            className="rounded-full bg-amber-100 px-2.5 py-1 dark:bg-amber-950/60"
          >
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-[11px] font-bold text-amber-800 dark:text-amber-200"
            >
              {t("MealsLive.OVERAGE_BADGE", {
                kcal: snapshot.realOverageKcal,
              })}
            </Text>
          </View>
        ) : null}

        {snapshot.hasLockedOverflow && snapshot.lockedOverflowKcal > 0 ? (
          <View
            testID="meals-locked-overflow-chip"
            className="rounded-full bg-amber-100 px-2.5 py-1 dark:bg-amber-950/60"
          >
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-[11px] font-bold text-amber-900 dark:text-amber-200"
            >
              {t("MealsLive.LOCKED_OVERFLOW", {
                kcal: snapshot.lockedOverflowKcal,
              })}
            </Text>
          </View>
        ) : null}

        {snapshot.historicalSnapshotUsed ? (
          <View
            testID="meals-historical-chip"
            className="rounded-full bg-slate-200 px-2.5 py-1 dark:bg-zinc-700"
          >
            <Text className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              {t("daySummary.historicalBadge")}
            </Text>
          </View>
        ) : null}
      </View>

      {!snapshot.isPastDay && hasCustomSplit ? (
        <Pressable
          testID="meals-reset-distribution-btn"
          accessibilityRole="button"
          onPress={resetCalorieDistribution}
          hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
          style={{ minHeight: 36 }}
          className="items-center justify-center rounded-full border border-slate-300 bg-white px-3 py-1.5 active:opacity-80 dark:border-zinc-600 dark:bg-zinc-900"
        >
          <Text className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
            {t("MealsLive.RESET_DISTRIBUTION")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};
