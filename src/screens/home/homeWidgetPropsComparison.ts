import type { HomeWidgetRendererProps } from "./HomeWidgetRenderer";
import { resolveHomeWidgetComponentKey } from "./homeWidgetKeys";

type Comparator = (
  prev: HomeWidgetRendererProps,
  next: HomeWidgetRendererProps,
) => boolean;

const sameIdentity = (prev: HomeWidgetRendererProps, next: HomeWidgetRendererProps) => {
  if (prev.item !== next.item) return false;
  return prev.descriptor === next.descriptor;
};

const sameIconColor: Comparator = (prev, next) =>
  prev.iconColor === next.iconColor;

const sameDailyTargets: Comparator = (prev, next) => {
  if (prev.chevronName !== next.chevronName) return false;
  const a = prev.dailyTargets;
  const b = next.dailyTargets;
  if (a.tier !== b.tier) return false;
  if (a.tdeeKcal !== b.tdeeKcal) return false;
  if (a.bmrKcal !== b.bmrKcal) return false;
  if (a.isDayAdjusted !== b.isDayAdjusted) return false;
  return a.dayOfWeek === b.dayOfWeek;
};

const sameDateChange: Comparator = (prev, next) =>
  prev.onDateChange === next.onDateChange;

const sameDateRange: Comparator = (prev, next) => {
  if (prev.startDate !== next.startDate) return false;
  return prev.endDate === next.endDate;
};

const sameWater: Comparator = (prev, next) => {
  if (prev.startDate !== next.startDate) return false;
  return prev.dailyTargets.hydrationTargetMl === next.dailyTargets.hydrationTargetMl;
};

const sameStartDate: Comparator = (prev, next) =>
  prev.startDate === next.startDate;

const alwaysEqual: Comparator = () => true;

const sameAddonCallback: Comparator = (prev, next) =>
  prev.onHideAddon === next.onHideAddon;

const WIDGET_PROP_COMPARATORS: Record<string, Comparator> = {
  "home.mealHistory": sameIconColor,
  "home.addonStore": sameIconColor,
  "home.dailyTargets": sameDailyTargets,
  "home.dateSelector": sameDateChange,
  "home.overview": sameDateRange,
  "home.meals": sameDateRange,
  "home.water": sameWater,
  "home.nutritionInsights": sameStartDate,
  "home.tips": sameStartDate,
  "home.aiRecommendation": sameStartDate,
  "home.weight": alwaysEqual,
  "home.voiceInput": alwaysEqual,
};

const compareWidgetProps = (
  key: string | undefined,
  prev: HomeWidgetRendererProps,
  next: HomeWidgetRendererProps,
): boolean => {
  if (!key) return sameAddonCallback(prev, next);
  const comparator = WIDGET_PROP_COMPARATORS[key];
  if (!comparator) return sameAddonCallback(prev, next);
  return comparator(prev, next);
};

export const areHomeWidgetPropsEqual = (
  prev: HomeWidgetRendererProps,
  next: HomeWidgetRendererProps,
): boolean => {
  if (!sameIdentity(prev, next)) return false;
  const prevKey = resolveHomeWidgetComponentKey(prev.item, prev.descriptor);
  const nextKey = resolveHomeWidgetComponentKey(next.item, next.descriptor);
  if (prevKey !== nextKey) return false;
  return compareWidgetProps(nextKey, prev, next);
};
