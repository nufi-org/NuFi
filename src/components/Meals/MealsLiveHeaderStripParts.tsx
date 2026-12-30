import {
  resetCalorieDistribution,
  toggleOffDayMode,
} from "@/src/screens/addMeal/mealRoutingStore";
import type { LiveMealSnapshot } from "@/src/utils/nutritionSystem";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { Pressable, Text, View } from "react-native";

function renderMealsHeaderChip(params: {
  testID: string;
  containerClass: string;
  textClass: string;
  text: string;
  tabularNums?: boolean;
}) {
  return (
    <View testID={params.testID} className={params.containerClass}>
      <Text
        style={params.tabularNums ? { fontVariant: ["tabular-nums"] } : undefined}
        className={params.textClass}
      >
        {params.text}
      </Text>
    </View>
  );
}

function renderAmberHeaderChip(params: {
  testID: string;
  textClass: string;
  text: string;
}) {
  return renderMealsHeaderChip({
    testID: params.testID,
    containerClass:
      "rounded-full bg-amber-100 px-2.5 py-1 dark:bg-amber-950/60",
    textClass: params.textClass,
    text: params.text,
    tabularNums: true,
  });
}

const offDayToggleClass = (offDayMode: boolean): string =>
  offDayMode
    ? "border-indigo-300 bg-indigo-100 dark:border-indigo-700 dark:bg-indigo-950/70"
    : "border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-900";

const offDayLabelClass = (offDayMode: boolean): string =>
  offDayMode
    ? "text-indigo-900 dark:text-indigo-200"
    : "text-gray-700 dark:text-gray-300";

function resolveOffDayIconColor(offDayMode: boolean, isDark: boolean): string {
  if (offDayMode) return isDark ? "#A5B4FC" : "#4338CA";
  return isDark ? "#9CA3AF" : "#4B5563";
}

function OffDayPastChip() {
  const { t } = useTranslation();
  return renderMealsHeaderChip({
    testID: "meals-off-day-chip",
    containerClass:
      "rounded-full bg-indigo-100 px-2.5 py-1 dark:bg-indigo-950/70",
    textClass: "text-[11px] font-bold text-indigo-900 dark:text-indigo-200",
    text: t("MealsLive.OFF_DAY_ACTIVE"),
  });
}

export function MealsOffDayControl({
  snapshot,
  isDark,
}: {
  snapshot: LiveMealSnapshot;
  isDark: boolean;
}) {
  const { t } = useTranslation();
  if (snapshot.isPastDay) {
    return snapshot.offDayMode ? <OffDayPastChip /> : null;
  }
  return (
    <Pressable
      testID="meals-off-day-toggle"
      accessibilityRole="button"
      accessibilityLabel={t("MealsLive.OFF_DAY_TOGGLE_A11Y")}
      onPress={() => toggleOffDayMode(snapshot.date)}
      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
      style={{ minHeight: 36 }}
      className={`flex-row items-center justify-center gap-1 rounded-full border px-3 py-1.5 active:opacity-80 ${offDayToggleClass(snapshot.offDayMode)}`}
    >
      <Ionicons
        name={snapshot.offDayMode ? "sparkles" : "sparkles-outline"}
        size={12}
        color={resolveOffDayIconColor(snapshot.offDayMode, isDark)}
      />
      <Text className={`text-[11px] font-bold ${offDayLabelClass(snapshot.offDayMode)}`}>
        {snapshot.offDayMode
          ? t("MealsLive.OFF_DAY_ACTIVE")
          : t("MealsLive.OFF_DAY_ENABLE")}
      </Text>
    </Pressable>
  );
}

export function MealsOffDayBadge({ snapshot }: { snapshot: LiveMealSnapshot }) {
  const { t } = useTranslation();
  if (!snapshot.offDayMode || snapshot.isPastDay) return null;
  return renderMealsHeaderChip({
    testID: "meals-off-day-chip",
    containerClass:
      "rounded-full bg-indigo-50 px-2 py-0.5 dark:bg-indigo-950/40",
    textClass: "text-[10px] font-semibold text-indigo-800 dark:text-indigo-200",
    text: t("Overview.OFF_DAY_BADGE"),
  });
}

export function MealsBeverageShareChip({
  snapshot,
}: {
  snapshot: LiveMealSnapshot;
}) {
  const { t } = useTranslation();
  if (snapshot.beverageCalories <= 0) return null;
  return renderMealsHeaderChip({
    testID: "meals-beverage-share-chip",
    containerClass:
      "rounded-full bg-sky-100 px-2.5 py-1 dark:bg-sky-950/60",
    textClass: "text-[11px] font-semibold text-sky-900 dark:text-sky-200",
    text: t("MealsLive.BEVERAGE_SHARE", {
      kcal: snapshot.beverageCalories,
      pct: snapshot.beverageCalorieSharePct,
    }),
    tabularNums: true,
  });
}

export function MealsOverageChip({ snapshot }: { snapshot: LiveMealSnapshot }) {
  const { t } = useTranslation();
  const show =
    snapshot.isOverDailyGoal &&
    !snapshot.offDayMode &&
    snapshot.realOverageKcal > 0;
  if (!show) return null;
  return renderAmberHeaderChip({
    testID: "meals-overage-chip",
    textClass: "text-[11px] font-bold text-amber-800 dark:text-amber-200",
    text: t("MealsLive.OVERAGE_BADGE", {
      kcal: snapshot.realOverageKcal,
    }),
  });
}

export function MealsLockedOverflowChip({
  snapshot,
}: {
  snapshot: LiveMealSnapshot;
}) {
  const { t } = useTranslation();
  if (!snapshot.hasLockedOverflow || snapshot.lockedOverflowKcal <= 0) {
    return null;
  }
  return renderAmberHeaderChip({
    testID: "meals-locked-overflow-chip",
    textClass: "text-[11px] font-bold text-amber-900 dark:text-amber-200",
    text: t("MealsLive.LOCKED_OVERFLOW", {
      kcal: snapshot.lockedOverflowKcal,
    }),
  });
}

export function MealsHistoricalChip({
  snapshot,
}: {
  snapshot: LiveMealSnapshot;
}) {
  const { t } = useTranslation();
  if (!snapshot.historicalSnapshotUsed) return null;
  return renderMealsHeaderChip({
    testID: "meals-historical-chip",
    containerClass:
      "rounded-full bg-slate-200 px-2.5 py-1 dark:bg-zinc-700",
    textClass: "text-[11px] font-bold text-slate-700 dark:text-slate-200",
    text: t("daySummary.historicalBadge"),
  });
}

export function MealsResetDistributionButton() {
  const { t } = useTranslation();
  return (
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
  );
}
