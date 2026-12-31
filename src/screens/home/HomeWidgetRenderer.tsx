import React, { Suspense, useCallback } from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { router, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import DatePickerSlider from "@/src/components/DatePickerSlider";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import IconButton from "@/src/components/IconButton";
import Overview from "@/src/components/Overview";
import type { CustomizableWidget } from "@/src/screens/customization/builtInRegistry";
import type { LayoutItem } from "@/src/store/customizationStore";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { resolveFocusRingStyle } from "@/src/modes/safety";
import { buildFocusNonce } from "@/src/utils/navigation/focusTarget";
import { registerJumpIntent } from "@/src/utils/navigation/jumpIntent";
import type { ActiveDailyTargets } from "@/src/utils/nutritionSystem";
import HomeNutritionInsightsCard from "./components/HomeNutritionInsightsCard";
import { HomeWidgetSection } from "./HomeWidgetSection";
import { HomeWidgetPlaceholder, resolveHomeWidgetPlaceholderHeight } from "./HomeWidgetPlaceholder";
import {
  AiRecommendationView,
  DailyTips,
  Meals,
  NumberSelector,
  VoiceMicButton,
  WaterOverview,
} from "./homeWidgetImports";
import { areHomeWidgetPropsEqual } from "./homeWidgetPropsComparison";
import { resolveHomeWidgetComponentKey } from "./homeWidgetKeys";

export { resolveHomeWidgetComponentKey } from "./homeWidgetKeys";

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

const DailyTargetsWidget = ({
  dailyTargets,
  chevronName,
  t,
}: {
  dailyTargets: HomeDailyTargetsSummary;
  chevronName: "chevron-back" | "chevron-forward";
  t: (key: string) => string;
}) => {
  const tokens = useModeTokens();
  const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
  const tierLabel = t(TIER_TITLE_KEYS[dailyTargets.tier]);
  const energyMetaText = `${t("nutritionSystem.dashboard.tdeeShort")}: ${dailyTargets.tdeeKcal} ${kcalUnit} · ${t("nutritionSystem.dashboard.bmrShort")}: ${dailyTargets.bmrKcal} ${kcalUnit}`;
  const dayAdjustedText = `${t(`nutritionSystem.schedule.days.${dailyTargets.dayOfWeek}`)} · ${t("nutritionSystem.dashboard.dayAdjustedTag")}`;

  return (
    <Pressable
      testID="home-daily-targets-card"
      accessibilityRole="button"
      accessibilityLabel={t("customization.widgets.dailyTargets")}
      onPress={() => {
        registerJumpIntent(
          "/(auth)/(tabs)/(home)",
          "/(auth)/(tabs)/(profile)/nutritionSystem",
        );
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
        } as Href);
      }}
      className="flex-row flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5 active:opacity-85 dark:border-emerald-900/40 dark:bg-emerald-950/40"
      style={{
        direction: tokens.direction,
        gap: tokens.spacing.sm,
        paddingHorizontal: tokens.spacing.md,
        paddingVertical: tokens.spacing.sm,
        minHeight: Math.max(44, tokens.targetSize),
        ...resolveFocusRingStyle(tokens),
      }}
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

const HomeHeaderShortcutButton = ({
  testID,
  iconName,
  iconSize,
  iconColor,
  route,
}: {
  testID: string;
  iconName: keyof typeof Ionicons.glyphMap;
  iconSize: number;
  iconColor: string;
  route: Href;
}) => (
  <View testID={testID} className="self-start rounded-full">
    <IconButton
      onPress={() => {
        router.push(route);
      }}
      icon={<Ionicons name={iconName} size={iconSize} color={iconColor} />}
    />
  </View>
);

export const HOME_WIDGET_RENDERERS: Record<
  string,
  (args: WidgetRenderArgs) => React.ReactNode
> = {
  "home.mealHistory": ({ iconColor }) => (
    <HomeHeaderShortcutButton
      testID="home-header-meal-history-button"
      iconName="calendar-outline"
      iconSize={24}
      iconColor={iconColor}
      route="/(auth)/(tabs)/(home)/mealHistory"
    />
  ),
  "home.addonStore": ({ iconColor }) => (
    <HomeHeaderShortcutButton
      testID="home-header-addons-store-button"
      iconName="cloud-outline"
      iconSize={22}
      iconColor={iconColor}
      route="/(auth)/(tabs)/(home)/addonsStore"
    />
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
      <HomeWidgetSection testID="home-widget-section-meals" title={t("home.MEALS")}>
        <Meals startDate={startDate} endDate={endDate} />
      </HomeWidgetSection>
    </FocusHighlight>
  ),
  "home.water": ({ startDate, dailyTargets, t }) => (
    <HomeWidgetSection testID="home-widget-section-water" title={t("home.WATER_INTAKE")}>
      <WaterOverview date={startDate} targetMl={dailyTargets.hydrationTargetMl} />
    </HomeWidgetSection>
  ),
  "home.weight": ({ t }) => (
    <HomeWidgetSection testID="home-widget-section-weight" title={t("home.WEIGHT_UPDATE")}>
      <NumberSelector />
    </HomeWidgetSection>
  ),
  "home.tips": ({ startDate, t }) => (
    <HomeWidgetSection testID="home-widget-section-tips" title={t("home.DAILY_TIPS")}>
      <DailyTips date={startDate} />
    </HomeWidgetSection>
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
    const content = HOME_WIDGET_RENDERERS[componentKey]({ ...props, t });
    return (
      <Suspense
        fallback={
          <HomeWidgetPlaceholder
            instanceId={item.instanceId}
            height={resolveHomeWidgetPlaceholderHeight(descriptor?.sizing.minHeight)}
          />
        }
      >
        {content}
      </Suspense>
    );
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

export const HomeWidgetRenderer = React.memo(
  HomeWidgetRendererComponent,
  areHomeWidgetPropsEqual,
);
