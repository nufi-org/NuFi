import { memo, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import type {
  MicronutrientAnalyzedItem,
  MicronutrientSeverityStatus,
  MicronutrientTrendDirection,
} from "@/src/types/nutritionSystem";
import { useProportionalScale } from "@/src/utils/scaling";

interface MicronutrientAnalysisCardProps {
  item: MicronutrientAnalyzedItem;
}

const STATUS_STYLE: Record<
  MicronutrientSeverityStatus,
  {
    borderClass: string;
    pillClass: string;
    textClass: string;
    barClass: string;
    icon: keyof typeof Ionicons.glyphMap;
    iconColor: string;
    labelKey: string;
  }
> = {
  optimal: {
    borderClass: "border-emerald-200 dark:border-emerald-900/50",
    pillClass: "bg-emerald-50 dark:bg-emerald-950/50",
    textClass: "text-emerald-800 dark:text-emerald-300",
    barClass: "bg-emerald-500",
    icon: "checkmark-circle",
    iconColor: "#059669",
    labelKey: "nutritionSystem.micros.hub.status.optimal",
  },
  attention_low: {
    borderClass: "border-amber-200 dark:border-amber-900/50",
    pillClass: "bg-amber-50 dark:bg-amber-950/50",
    textClass: "text-amber-800 dark:text-amber-300",
    barClass: "bg-amber-500",
    icon: "arrow-down-circle",
    iconColor: "#D97706",
    labelKey: "nutritionSystem.micros.hub.status.attention_low",
  },
  attention_high: {
    borderClass: "border-amber-200 dark:border-amber-900/50",
    pillClass: "bg-amber-50 dark:bg-amber-950/50",
    textClass: "text-amber-800 dark:text-amber-300",
    barClass: "bg-amber-500",
    icon: "arrow-up-circle",
    iconColor: "#D97706",
    labelKey: "nutritionSystem.micros.hub.status.attention_high",
  },
  critical_low: {
    borderClass: "border-rose-300 dark:border-rose-900/60",
    pillClass: "bg-rose-50 dark:bg-rose-950/50",
    textClass: "text-rose-800 dark:text-rose-300",
    barClass: "bg-rose-500",
    icon: "warning",
    iconColor: "#E11D48",
    labelKey: "nutritionSystem.micros.hub.status.critical_low",
  },
  critical_high: {
    borderClass: "border-rose-300 dark:border-rose-900/60",
    pillClass: "bg-rose-50 dark:bg-rose-950/50",
    textClass: "text-rose-800 dark:text-rose-300",
    barClass: "bg-rose-500",
    icon: "alert-circle",
    iconColor: "#E11D48",
    labelKey: "nutritionSystem.micros.hub.status.critical_high",
  },
  no_data: {
    borderClass: "border-gray-200 dark:border-zinc-800",
    pillClass: "bg-gray-100 dark:bg-zinc-800",
    textClass: "text-gray-600 dark:text-gray-300",
    barClass: "bg-gray-300 dark:bg-zinc-700",
    icon: "help-circle-outline",
    iconColor: "#6B7280",
    labelKey: "nutritionSystem.micros.hub.status.no_data",
  },
};

const TREND_ICON: Record<
  MicronutrientTrendDirection,
  { icon: keyof typeof Ionicons.glyphMap; color: string; key: string }
> = {
  rising: {
    icon: "trending-up",
    color: "#059669",
    key: "nutritionSystem.micros.hub.trend.rising",
  },
  falling: {
    icon: "trending-down",
    color: "#D97706",
    key: "nutritionSystem.micros.hub.trend.falling",
  },
  stable: {
    icon: "remove-outline",
    color: "#0284C7",
    key: "nutritionSystem.micros.hub.trend.stable",
  },
  insufficient_data: {
    icon: "ellipsis-horizontal",
    color: "#9CA3AF",
    key: "nutritionSystem.micros.hub.trend.insufficient",
  },
};

const formatSignedDelta = (delta: number, pct: number | null, unit: string) => {
  const sign = delta > 0 ? "+" : "";
  const pctPart =
    pct !== null ? ` (${pct > 0 ? "+" : ""}${pct}%)` : "";
  return `${sign}${delta} ${unit}${pctPart}`;
};

const MicronutrientAnalysisCard = memo(function MicronutrientAnalysisCard({
  item,
}: MicronutrientAnalysisCardProps) {
  const { t } = useTranslation();
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === "dark";
  const { responsiveSize } = useProportionalScale();
  const [expanded, setExpanded] = useState(
    item.status === "critical_low" || item.status === "critical_high",
  );

  const style = STATUS_STYLE[item.status];
  const trend = TREND_ICON[item.trendDirection];
  const unitLabel = t(`nutritionSystem.micros.hub.units.${item.unit}`);

  // Supplement-only ULs (Mg 350, B3 35, Folate 1000, Vit E 1000) do not apply to whole-food total intake bars
  const showUlOnBar =
    item.ul !== null &&
    item.ul > item.personalizedTarget &&
    item.ulScope !== "supplement_or_fortified";

  const usePiecewiseScale =
    showUlOnBar &&
    item.ul !== null &&
    item.personalizedTarget > 0 &&
    item.ul > item.personalizedTarget * 2.5;

  const linearMax =
    showUlOnBar && item.ul !== null
      ? item.ul * 1.1
      : item.personalizedTarget * 1.5;

  const mapValueToGauge = (value: number): number => {
    if (value <= 0) return 0;
    if (!usePiecewiseScale || item.ul === null) {
      return linearMax > 0 ? Math.min(1, value / linearMax) : 0;
    }
    const splitVal = Math.max(0.01, item.personalizedTarget * 1.5);
    if (value <= splitVal) {
      return (value / splitVal) * 0.72;
    }
    const upperMax = Math.max(splitVal + 0.01, item.ul * 1.1);
    const upperRatio = (value - splitVal) / (upperMax - splitVal);
    return Math.min(1, 0.72 + upperRatio * 0.28);
  };

  const fillRatio =
    item.evaluatedIntake === null
      ? 0
      : item.evaluatedIntake <= 0
        ? 0
        : Math.min(1, Math.max(0.03, mapValueToGauge(item.evaluatedIntake)));

  const targetPinRatio = Math.min(
    0.95,
    Math.max(0.08, mapValueToGauge(item.personalizedTarget)),
  );
  const ulPinRatio =
    showUlOnBar && item.ul !== null
      ? Math.min(0.98, mapValueToGauge(item.ul))
      : null;

  const isUsingWeeklyEvaluated =
    item.cadence === "weekly_averaged" &&
    (item.loggedDaysCount >= 2 ||
      (item.todayIntake === null && item.weeklyAverageIntake !== null));

  const isCritical =
    item.status === "critical_low" || item.status === "critical_high";

  return (
    <View
      testID={`micro-card-${item.id}`}
      className={`rounded-2xl border bg-white p-3.5 dark:bg-zinc-900 ${style.borderClass}`}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={t(item.nameKey)}
        onPress={() => setExpanded((prev) => !prev)}
        className="gap-2.5"
      >
        {/* Top Header Row: Nutrient Name + Cadence + Severity Pill */}
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1 gap-1">
            <View className="flex-row flex-wrap items-center gap-1.5">
              <Text className="text-sm font-extrabold text-gray-900 dark:text-white">
                {t(item.nameKey)}
              </Text>
              <View className="rounded-md bg-slate-100 px-1.5 py-0.5 dark:bg-zinc-800">
                <Text className="text-[10px] font-bold text-slate-700 dark:text-slate-300">
                  {item.cadence === "daily"
                    ? t("nutritionSystem.micros.hub.cadenceDaily")
                    : t("nutritionSystem.micros.hub.cadenceWeekly")}
                </Text>
              </View>
            </View>
            <Text className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
              {item.category === "primary_exertion"
                ? t("nutritionSystem.micros.hub.categoryExertion")
                : t("nutritionSystem.micros.hub.categoryBaseline")}
            </Text>
          </View>

          <View
            className={`flex-row items-center gap-1 rounded-xl px-2.5 py-1 ${style.pillClass}`}
          >
            <Ionicons
              name={style.icon}
              size={responsiveSize(14, { min: 12, max: 16 })}
              color={style.iconColor}
            />
            <Text className={`text-[11px] font-extrabold ${style.textClass}`}>
              {t(style.labelKey)}
            </Text>
          </View>
        </View>

        {/* Primary Metrics Grid: Evaluated/Actual vs Target + Delta + 7d Avg */}
        <View className="flex-row flex-wrap items-center justify-between gap-2 rounded-xl bg-gray-50 px-3 py-2 dark:bg-zinc-950/70">
          <View className="gap-0.5">
            <Text className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">
              {isUsingWeeklyEvaluated
                ? t("nutritionSystem.micros.hub.evaluatedWeeklyLabel")
                : t("nutritionSystem.micros.hub.todayIntakeLabel")}
            </Text>
            <Text className="font-mono text-sm font-extrabold tabular-nums text-gray-900 dark:text-white">
              {item.evaluatedIntake !== null
                ? t("nutritionSystem.micros.hub.valueWithTarget", {
                    actual: item.evaluatedIntake,
                    target: item.personalizedTarget,
                    unit: unitLabel,
                  })
                : t("nutritionSystem.micros.hub.noIntakeWithTarget", {
                    target: item.personalizedTarget,
                    unit: unitLabel,
                  })}
            </Text>
            {item.targetShiftReasonKey ? (
              <Text
                testID={`micro-shift-reason-${item.id}`}
                className="mt-0.5 text-[11px] font-semibold text-teal-800 dark:text-teal-300"
              >
                {t(item.targetShiftReasonKey, item.targetShiftParams ?? {})}
              </Text>
            ) : null}
          </View>

          <View className="items-end gap-0.5">
            {item.delta !== null ? (
              <Text
                className={`text-xs font-extrabold tabular-nums ${
                  item.status === "optimal"
                    ? "text-emerald-700 dark:text-emerald-300"
                    : isCritical
                      ? "text-rose-700 dark:text-rose-300"
                      : "text-amber-700 dark:text-amber-300"
                }`}
              >
                {formatSignedDelta(item.delta, item.deltaPct, unitLabel)}
              </Text>
            ) : (
              <Text className="text-xs font-semibold text-gray-400 dark:text-gray-500">
                {t("nutritionSystem.micros.hub.noDeltaLabel")}
              </Text>
            )}

            <View className="flex-row items-center gap-1">
              <Ionicons name={trend.icon} size={12} color={trend.color} />
              <Text className="text-[10px] font-semibold text-gray-500 dark:text-gray-400">
                {t(trend.key)}
              </Text>
            </View>
          </View>
        </View>

        {/* Visual Two-Sided Gauge: 0 -> Target -> UL */}
        <View className="gap-1">
          <View className="relative h-2.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-zinc-800">
            {fillRatio > 0 ? (
              <View
                style={{ width: `${Math.round(fillRatio * 100)}%` }}
                className={`h-full rounded-full ${style.barClass}`}
              />
            ) : null}
            <View
              style={{ left: `${Math.round(targetPinRatio * 100)}%` }}
              className="absolute bottom-0 top-0 w-0.5 bg-gray-900 dark:bg-white"
            />
            {ulPinRatio !== null ? (
              <View
                style={{ left: `${Math.round(ulPinRatio * 100)}%` }}
                className="absolute bottom-0 top-0 w-0.5 bg-rose-600 dark:bg-rose-400"
              />
            ) : null}
          </View>

          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Text className="text-[11px] font-medium tabular-nums text-gray-600 dark:text-gray-300">
              {item.todayIntake !== null && item.weeklyAverageIntake !== null
                ? t("nutritionSystem.micros.hub.todayAndWeeklyRow", {
                    today: item.todayIntake,
                    weekly: item.weeklyAverageIntake,
                    unit: unitLabel,
                  })
                : item.weeklyAverageIntake !== null
                  ? t("nutritionSystem.micros.hub.weeklyOnlyRow", {
                      weekly: item.weeklyAverageIntake,
                      unit: unitLabel,
                    })
                  : t("nutritionSystem.micros.driLabel", {
                      type: item.driType,
                      val: item.baseDri,
                      unit: unitLabel,
                    })}
            </Text>

            <View className="flex-row items-center gap-1">
              <Text className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
                {item.ul !== null
                  ? item.ulScope === "supplement_or_fortified"
                    ? t("nutritionSystem.micros.hub.ulSuppLabel", {
                        val: item.ul,
                        unit: unitLabel,
                      })
                    : item.ulScope === "cdrr"
                      ? t("nutritionSystem.micros.hub.ulCdrrLabel", {
                          val: item.ul,
                          unit: unitLabel,
                        })
                      : t("nutritionSystem.micros.ulLabel", {
                          val: item.ul,
                          unit: unitLabel,
                        })
                  : t("nutritionSystem.micros.ulNone")}
              </Text>
              <Ionicons
                name={expanded ? "chevron-up" : "chevron-down"}
                size={14}
                color={isDark ? "#9CA3AF" : "#6B7280"}
              />
            </View>
          </View>
        </View>
      </Pressable>

      {/* Expandable Clinical, Food Source & Logging Context Details */}
      {expanded ? (
        <View className="mt-3 gap-2 border-t border-gray-100 pt-3 dark:border-zinc-800">
          {item.guidanceKey ? (
            <View
              className={`rounded-xl p-2.5 ${
                isCritical
                  ? "bg-rose-50 dark:bg-rose-950/35"
                  : item.status === "optimal"
                    ? "bg-emerald-50/70 dark:bg-emerald-950/30"
                    : "bg-amber-50 dark:bg-amber-950/35"
              }`}
            >
              <Text
                className={`text-xs font-semibold leading-5 ${
                  isCritical
                    ? "text-rose-900 dark:text-rose-200"
                    : item.status === "optimal"
                      ? "text-emerald-900 dark:text-emerald-200"
                      : "text-amber-900 dark:text-amber-200"
                }`}
              >
                {t(item.guidanceKey)}
              </Text>
            </View>
          ) : null}

          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Text className="text-[11px] font-medium text-gray-600 dark:text-gray-300">
              {t("nutritionSystem.micros.hub.driAndEarRow", {
                driType: item.driType,
                dri: item.baseDri,
                ear:
                  item.ear !== null
                    ? `${item.ear} ${unitLabel}`
                    : t("nutritionSystem.micros.hub.notEstablished"),
                unit: unitLabel,
              })}
            </Text>
            <Text className="text-[11px] font-medium text-gray-500 dark:text-gray-400">
              {t("nutritionSystem.micros.hub.loggedZeroDaysRow", {
                logged: item.loggedDaysCount,
                zeroDays: item.loggedZeroDays,
              })}
            </Text>
          </View>

          {item.evaluatedFoodIntake !== null &&
          item.evaluatedSupplementalIntake > 0 ? (
            <Text className="text-[11px] leading-4 text-teal-700 dark:text-teal-300">
              {t("nutritionSystem.micros.hub.foodVsSupplementRow", {
                food: item.evaluatedFoodIntake,
                supp: item.evaluatedSupplementalIntake,
                unit: unitLabel,
              })}
            </Text>
          ) : null}

          {item.evaluatedSupplementalIntake > 0 ||
          item.ulScope === "supplement_or_fortified" ? (
            <Text className="text-[11px] leading-4 text-sky-700 dark:text-sky-300">
              {t("nutritionSystem.micros.hub.supplementBreakdownRow", {
                supp: item.evaluatedSupplementalIntake,
                unit: unitLabel,
              })}
            </Text>
          ) : null}

          {item.exertionUpliftNoteKey ? (
            <Text className="text-[11px] leading-4 text-sky-700 dark:text-sky-300">
              {t(item.exertionUpliftNoteKey)}
            </Text>
          ) : null}

          {item.bioavailabilityNoteKey ? (
            <Text className="text-[11px] leading-4 text-amber-700 dark:text-amber-300">
              {t(item.bioavailabilityNoteKey)}
            </Text>
          ) : null}

          {item.nonExertionalNoticeKey && item.category === "secondary_reference" ? (
            <Text className="text-[11px] leading-4 text-gray-600 dark:text-gray-400">
              {t(item.nonExertionalNoticeKey)}
            </Text>
          ) : null}

          <View className="rounded-xl bg-slate-50 px-2.5 py-2 dark:bg-zinc-950">
            <Text className="text-[10px] font-bold text-slate-600 dark:text-slate-400">
              {t("nutritionSystem.micros.hub.foodSourcesLabel")}
            </Text>
            <Text className="mt-0.5 text-xs leading-4 text-slate-800 dark:text-slate-200">
              {t(item.foodSourcesKey)}
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
});

export default MicronutrientAnalysisCard;
