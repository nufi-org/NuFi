import type { Ionicons } from "@expo/vector-icons";
import type {
  MicronutrientAnalyzedItem,
  MicronutrientSeverityStatus,
  MicronutrientTrendDirection,
} from "@/src/types/nutritionSystem";

export const STATUS_STYLE: Record<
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

export const TREND_ICON: Record<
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

export const formatSignedDelta = (delta: number, pct: number | null, unit: string) => {
  const sign = delta > 0 ? "+" : "";
  const pctPart = pct !== null ? ` (${pct > 0 ? "+" : ""}${pct}%)` : "";
  return `${sign}${delta} ${unit}${pctPart}`;
};

interface GaugeInput {
  ul: number | null;
  ulScope: MicronutrientAnalyzedItem["ulScope"];
  personalizedTarget: number;
  evaluatedIntake: number | null;
}

interface GaugeConfig {
  showUlOnBar: boolean;
  usePiecewiseScale: boolean;
  linearMax: number;
}

const hasPlottableUl = (item: GaugeInput): boolean =>
  item.ul !== null &&
  item.ul > item.personalizedTarget &&
  item.ulScope !== "supplement_or_fortified";

const resolveGaugeConfig = (item: GaugeInput): GaugeConfig => {
  const showUlOnBar = hasPlottableUl(item);
  const usePiecewiseScale =
    showUlOnBar &&
    item.ul !== null &&
    item.personalizedTarget > 0 &&
    item.ul > item.personalizedTarget * 2.5;
  const linearMax = showUlOnBar && item.ul !== null ? item.ul * 1.1 : item.personalizedTarget * 1.5;
  return { showUlOnBar, usePiecewiseScale, linearMax };
};

interface MapGaugeParams {
  value: number;
  config: GaugeConfig;
  personalizedTarget: number;
  ul: number | null;
}

const mapPiecewiseValue = (params: MapGaugeParams, ul: number): number => {
  const splitVal = Math.max(0.01, params.personalizedTarget * 1.5);
  if (params.value <= splitVal) return (params.value / splitVal) * 0.72;
  const upperMax = Math.max(splitVal + 0.01, ul * 1.1);
  const upperRatio = (params.value - splitVal) / (upperMax - splitVal);
  return Math.min(1, 0.72 + upperRatio * 0.28);
};

const mapValueToGauge = (params: MapGaugeParams): number => {
  const { value, config } = params;
  if (value <= 0) return 0;
  if (!config.usePiecewiseScale || params.ul === null) {
    return config.linearMax > 0 ? Math.min(1, value / config.linearMax) : 0;
  }
  return mapPiecewiseValue(params, params.ul);
};

const resolveFillRatio = (item: GaugeInput, mapParams: Omit<MapGaugeParams, "value">): number => {
  if (item.evaluatedIntake === null || item.evaluatedIntake <= 0) return 0;
  const mapped = mapValueToGauge({ ...mapParams, value: item.evaluatedIntake });
  return Math.min(1, Math.max(0.03, mapped));
};

const resolvePinRatio = (value: number, mapParams: Omit<MapGaugeParams, "value">): number =>
  Math.min(0.95, Math.max(0.08, mapValueToGauge({ ...mapParams, value })));

export const computeGaugeModel = (item: MicronutrientAnalyzedItem) => {
  const config = resolveGaugeConfig(item);
  const mapParams = {
    config,
    personalizedTarget: item.personalizedTarget,
    ul: item.ul,
  };
  const fillRatio = resolveFillRatio(item, mapParams);
  const targetPinRatio = resolvePinRatio(item.personalizedTarget, mapParams);
  const ulPinRatio =
    config.showUlOnBar && item.ul !== null
      ? Math.min(0.98, mapValueToGauge({ ...mapParams, value: item.ul }))
      : null;
  return { showUlOnBar: config.showUlOnBar, fillRatio, targetPinRatio, ulPinRatio };
};

export const isWeeklyEvaluated = (item: MicronutrientAnalyzedItem): boolean =>
  item.cadence === "weekly_averaged" &&
  item.todayIntake !== null &&
  item.loggedDaysCount >= 2;

export const isCriticalStatus = (item: MicronutrientAnalyzedItem): boolean =>
  item.status === "critical_low" || item.status === "critical_high";

export const resolveUlLabelKey = (item: MicronutrientAnalyzedItem): string => {
  if (item.ul === null) return "nutritionSystem.micros.ulNone";
  if (item.ulScope === "supplement_or_fortified") return "nutritionSystem.micros.hub.ulSuppLabel";
  if (item.ulScope === "cdrr") return "nutritionSystem.micros.hub.ulCdrrLabel";
  return "nutritionSystem.micros.ulLabel";
};

export const resolveUlLabelParams = (item: MicronutrientAnalyzedItem, unitLabel: string) =>
  item.ul !== null ? { val: item.ul, unit: unitLabel } : {};
