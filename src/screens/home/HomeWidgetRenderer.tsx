import React, { useCallback } from "react";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import AiRecommendationView from "@/src/components/AIRecommendation";
import DailyTips from "@/src/components/DailyTips";
import DatePickerSlider from "@/src/components/DatePickerSlider";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import IconButton from "@/src/components/IconButton";
import Meals from "@/src/components/Meals";
import NumberSelector from "@/src/components/NumberSelector";
import Overview from "@/src/components/Overview";
import { VoiceMicButton } from "@/src/components/VoiceMicButton";
import WaterOverview from "@/src/components/WaterOverview";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem } from "@/src/store/customizationStore";
import { buildFocusNonce } from "@/src/utils/navigation/focusTarget";
import type { ActiveDailyTargets } from "@/src/utils/nutritionSystem";
import HomeNutritionInsightsCard from "./components/HomeNutritionInsightsCard";

const TIER_TITLE_KEYS = {
  standard: "nutritionSystem.tiers.tier1Title",
  recommended: "nutritionSystem.tiers.tier2Title",
  advanced: "nutritionSystem.tiers.tier3Title",
} as const;

export type HomeDailyTargetsSummary = Pick<
  ActiveDailyTargets,
  "tier" | "tdeeKcal" | "bmrKcal" | "isDayAdjusted" | "dayOfWeek" | "hydrationTargetMl"
>;

export type HomeWidgetRendererProps = {
  item: LayoutItem;
  descriptor?: CustomizableWidget;
  startDate: string;
  endDate: string;
  dailyTargets: HomeDailyTargetsSummary;
  iconColor: string;
  chevronName: "chevron-back" | "chevron-forward";
  onDateChange: (date: Date) => void;
  onHideAddon: (instanceId: string) => void;
};

type WidgetRenderArgs = HomeWidgetRendererProps & {
  t: (key: string) => string;
};

const WIDGET_ID_TO_COMPONENT: Record<string, string> = {
  "navigation.meal_history": "home.mealHistory",
  "addons_store.shortcut": "home.addonStore",
  "daily_targets.summary": "home.dailyTargets",
  "calendar_selector.slider": "home.dateSelector",
  "calories_summary.overview": "home.overview",
  "nutrition_insights.card": "home.nutritionInsights",
  "meals_tracker.list": "home.meals",
  "water_tracker.overview": "home.water",
  "weight_tracker.selector": "home.weight",
  "daily_tips.cards": "home.tips",
  "voice_input.floating_mic": "home.voiceInput",
  "recommendation.ai": "home.aiRecommendation",
};

export const resolveHomeWidgetComponentKey = (
  item: LayoutItem,
  descriptor?: CustomizableWidget,
): string | undefined =>
  descriptor?.integration?.component ?? WIDGET_ID_TO_COMPONENT[item.widgetId];

const DailyTargetsWidget = ({
  dailyTargets,
  chevronName,
  t,
}: {
  dailyTargets: HomeDailyTargetsSummary;
  chevronName: "chevron-back" | "chevron-forward";
  t: (key: string) => string;
}) => {
  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  const tierLabel = t(TIER_TITLE_KEYS[dailyTargets.tier]);
  const energyMetaText = `${t("nutritionSystem.dashboard.tdeeShort")}: ${dailyTargets.tdeeKcal} ${kcalUnit} · ${t("nutritionSystem.dashboard.bmrShort")}: ${dailyTargets.bmrKcal} ${kcalUnit}`;
  const dayAdjustedText = `${t(`nutritionSystem.schedule.days.${dailyTargets.dayOfWeek}`)} · ${t("nutritionSystem.dashboard.dayAdjustedTag")}`;

  return (
    <Pressable
      testID="home-daily-targets-card"
      accessibilityRole="button"
      accessibilityLabel={t("customization.widgets.dailyTargets")}
      onPress={() =>
        router.push({
          pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
          params: {
            returnTo: "/(auth)/(tabs)/(home)",
            focusIntent: dailyTargets.isDayAdjusted
              ? "day_schedule"
              : "daily_targets",
            ...(dailyTargets.isDayAdjusted
              ? { focusDay: dailyTargets.dayOfWeek }
              : {}),
            focusTs: buildFocusNonce(),
          },
        } as Href)
      }
      className="flex-row flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5 active:opacity-85 dark:border-emerald-900/40 dark:bg-emerald-950/40"
    >
      <View className="min-w-0 flex-1 flex-row items-center gap-2">
        <Ionicons name="flame-outline" size={16} color="#059669" />
        <View className="min-w-0 flex-1">
          <Text
            numberOfLines={1}
            style={{ fontVariant: ["tabular-nums"] }}
            className="text-xs font-bold text-emerald-950 dark:text-emerald-100"
          >
            {energyMetaText}
          </Text>
          <Text
            numberOfLines={1}
            className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
          >
            {dailyTargets.isDayAdjusted
              ? dayAdjustedText
              : t("nutritionSystem.dashboard.manageTargets")}
          </Text>
        </View>
      </View>
      <View className="flex-row items-center gap-1 rounded-lg border border-emerald-200 bg-white/80 px-2 py-1 dark:border-emerald-800/60 dark:bg-zinc-900/80">
        <Text className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
          {tierLabel}
        </Text>
        <Ionicons name={chevronName} size={12} color="#059669" />
      </View>
    </Pressable>
  );
};

export const HOME_WIDGET_RENDERERS: Record<
  string,
  (args: WidgetRenderArgs) => React.ReactNode
> = {
  "home.mealHistory": ({ iconColor }) => (
    <View
      testID="home-header-meal-history-button"
      className="self-start rounded-full"
    >
      <IconButton
        onPress={() => {
          router.push("/(auth)/(tabs)/(home)/mealHistory");
        }}
        icon={<Ionicons name="calendar-outline" size={24} color={iconColor} />}
      />
    </View>
  ),
  "home.addonStore": ({ iconColor }) => (
    <View
      testID="home-header-addons-store-button"
      className="self-start rounded-full"
    >
      <IconButton
        onPress={() => router.push("/(auth)/(tabs)/(home)/addonsStore")}
        icon={<Ionicons name="cloud-outline" size={22} color={iconColor} />}
      />
    </View>
  ),
  "home.dailyTargets": ({ dailyTargets, chevronName, t }) => (
    <DailyTargetsWidget
      dailyTargets={dailyTargets}
      chevronName={chevronName}
      t={t}
    />
  ),
  "home.dateSelector": ({ onDateChange }) => (
    <DatePickerSlider onDateChange={onDateChange} />
  ),
  "home.overview": ({ startDate, endDate }) => (
    <Overview startDate={startDate} endDate={endDate} />
  ),
  "home.nutritionInsights": ({ startDate }) => (
    <HomeNutritionInsightsCard startDate={startDate} />
  ),
  "home.meals": ({ startDate, endDate, t }) => (
    <FocusHighlight id="home-meals">
      <View>
        <Text className="pb-1 text-base font-bold text-gray-900 dark:text-white">
          {t("home.MEALS")}
        </Text>
        <Meals startDate={startDate} endDate={endDate} />
      </View>
    </FocusHighlight>
  ),
  "home.water": ({ startDate, dailyTargets, t }) => (
    <View>
      <Text className="pb-1 text-base font-bold text-gray-900 dark:text-white">
        {t("home.WATER_INTAKE")}
      </Text>
      <WaterOverview date={startDate} targetMl={dailyTargets.hydrationTargetMl} />
    </View>
  ),
  "home.weight": ({ t }) => (
    <View>
      <Text className="pb-1 text-base font-bold text-gray-900 dark:text-white">
        {t("home.WEIGHT_UPDATE")}
      </Text>
      <NumberSelector />
    </View>
  ),
  "home.tips": ({ startDate, t }) => (
    <View>
      <Text className="pb-1 text-base font-bold text-gray-900 dark:text-white">
        {t("home.DAILY_TIPS")}
      </Text>
      <DailyTips date={startDate} />
    </View>
  ),
  "home.voiceInput": () => (
    <FocusHighlight id="home-voice-input" borderRadius={999}>
      <View
        testID="home-voice-mic-button"
        className="self-end rounded-full"
      >
        <VoiceMicButton inline />
      </View>
    </FocusHighlight>
  ),
  "home.aiRecommendation": ({ startDate, item }) => (
    <AiRecommendationView date={startDate} compact size={item.size} />
  ),
};

const HomeWidgetRendererComponent = (props: HomeWidgetRendererProps) => {
  const { t } = useTranslation();
  const { item, descriptor, onHideAddon } = props;
  const componentKey = resolveHomeWidgetComponentKey(item, descriptor);

  const handleHide = useCallback(() => {
    onHideAddon(item.instanceId);
  }, [item.instanceId, onHideAddon]);

  if (componentKey && Object.prototype.hasOwnProperty.call(HOME_WIDGET_RENDERERS, componentKey)) {
    return HOME_WIDGET_RENDERERS[componentKey]({ ...props, t });
  }

  const addon = descriptor?.installedWidget;
  if (!addon) {
    return null;
  }

  return (
    <DynamicAddonRenderer
      widget={addon}
      screenId="home"
      size={item.size}
      onHide={handleHide}
    />
  );
};

const areHomeWidgetPropsEqual = (
  prev: HomeWidgetRendererProps,
  next: HomeWidgetRendererProps,
): boolean => {
  if (prev.item !== next.item || prev.descriptor !== next.descriptor) {
    return false;
  }

  const prevKey = resolveHomeWidgetComponentKey(prev.item, prev.descriptor);
  const nextKey = resolveHomeWidgetComponentKey(next.item, next.descriptor);
  if (prevKey !== nextKey) {
    return false;
  }

  switch (nextKey) {
    case "home.mealHistory":
    case "home.addonStore":
      return prev.iconColor === next.iconColor;
    case "home.dailyTargets":
      return (
        prev.chevronName === next.chevronName &&
        prev.dailyTargets.tier === next.dailyTargets.tier &&
        prev.dailyTargets.tdeeKcal === next.dailyTargets.tdeeKcal &&
        prev.dailyTargets.bmrKcal === next.dailyTargets.bmrKcal &&
        prev.dailyTargets.isDayAdjusted === next.dailyTargets.isDayAdjusted &&
        prev.dailyTargets.dayOfWeek === next.dailyTargets.dayOfWeek
      );
    case "home.dateSelector":
      return prev.onDateChange === next.onDateChange;
    case "home.overview":
    case "home.meals":
      return (
        prev.startDate === next.startDate && prev.endDate === next.endDate
      );
    case "home.water":
      return (
        prev.startDate === next.startDate &&
        prev.dailyTargets.hydrationTargetMl ===
          next.dailyTargets.hydrationTargetMl
      );
    case "home.nutritionInsights":
    case "home.tips":
    case "home.aiRecommendation":
      return prev.startDate === next.startDate;
    case "home.weight":
    case "home.voiceInput":
      return true;
    default:
      return prev.onHideAddon === next.onHideAddon;
  }
};

export const HomeWidgetRenderer = React.memo(
  HomeWidgetRendererComponent,
  areHomeWidgetPropsEqual,
);
