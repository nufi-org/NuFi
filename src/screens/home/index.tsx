import AiRecommendationView from "@/src/components/AIRecommendation";
import DailyTips from "@/src/components/DailyTips";
import DatePickerSlider from "@/src/components/DatePickerSlider";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import CustomizableScreenLayout from "@/src/components/CustomizableScreenLayout";
import Meals from "@/src/components/Meals";
import NumberSelector from "@/src/components/NumberSelector";
import Overview from "@/src/components/Overview";
import ScreenView from "@/src/components/ScreenView";
import WaterOverview from "@/src/components/WaterOverview";
import { FocusHighlight, FocusHighlightProvider } from "@/src/components/FocusHighlight";
import { VoiceMicButton } from "@/src/components/VoiceMicButton";
import { format } from "date-fns";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import { Pressable, Text, View, type ScrollViewInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useColorScheme } from "nativewind";
import IconButton from "@/src/components/IconButton";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";
import {
  getBuiltInWidgets,
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import {
  useCustomizationStore,
  type LayoutItem,
} from "@/src/store/customizationStore";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import {
  evaluateNutritionCapabilities,
  resolveActiveDailyTargets,
} from "@/src/utils/nutritionSystem";
import {
  buildFocusNonce,
  getFirstParam,
  resolveHomeFocusSection,
} from "@/src/utils/navigation/focusTarget";
import HomeNutritionInsightsCard from "./components/HomeNutritionInsightsCard";

const TIER_TITLE_KEYS = {
  standard: "nutritionSystem.tiers.tier1Title",
  recommended: "nutritionSystem.tiers.tier2Title",
  advanced: "nutritionSystem.tiers.tier3Title",
} as const;

const Home = () => {
  const { t, i18n } = useTranslation();
  const { customize, focusSection, focusTs } = useLocalSearchParams<{
    customize?: string;
    focusSection?: string | string[];
    focusTs?: string | string[];
  }>();
  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);
  const resolvedFocusSection = resolveHomeFocusSection(focusSection);
  const resolvedFocusNonce =
    getFirstParam(focusTs) ?? (resolvedFocusSection ?? null);
  const { colorScheme } = useColorScheme();
  const iconColor = colorScheme === "dark" ? "white" : "black";
  const chevronName = i18n.dir() === "rtl" ? "chevron-back" : "chevron-forward";
  const today = new Date();
  const layout = useCustomizationStore((state) =>
    state.isEditing && customize === "1"
      ? (state.draftLayouts?.home ?? state.layouts.home ?? [])
      : (state.layouts.home ?? []),
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);
  const [widgets, setWidgets] = useState<CustomizableWidget[]>(() =>
    getBuiltInWidgets("home"),
  );

  const nutritionState = useNutritionSystemStore((state) => state.state);
  const nutritionPlan = useNutritionSystemStore((state) => state.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (state) => state.usageSignalsRevision,
  );
  const hydrateNutrition = useNutritionSystemStore((state) => state.hydrate);
  const syncUsageSignals = useNutritionSystemStore(
    (state) => state.syncUsageSignals,
  );

  useEffect(() => {
    hydrateNutrition();
  }, [hydrateNutrition]);

  useFocusEffect(
    useCallback(() => {
      hydrateNutrition();
      syncUsageSignals();
      let active = true;
      void getUnifiedWidgetRegistry("home").then(
        (loaded) => {
          if (active) setWidgets(loaded);
        },
        () => undefined,
      );
      return () => {
        active = false;
      };
    }, [hydrateNutrition, syncUsageSignals]),
  );

  const [selectedDateRange, setSelectedDateRange] = useState({
    startDate: format(today, "yyyy-MM-dd"),
    endDate: format(today, "yyyy-MM-dd"),
  });

  const appSignals = useMemo(
    () => readAppUsageSignalsFromStorage(),
    // Re-read storage logs on state changes or meal/water signal updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nutritionState.updatedAt, usageSignalsRevision],
  );

  const nutritionEvaluation = useMemo(
    () =>
      evaluateNutritionCapabilities(
        nutritionState,
        nutritionPlan,
        selectedDateRange.startDate,
        appSignals,
      ),
    [nutritionState, nutritionPlan, selectedDateRange.startDate, appSignals],
  );

  const activeTargets = useMemo(
    () =>
      resolveActiveDailyTargets(
        nutritionState,
        nutritionPlan,
        selectedDateRange.startDate,
        nutritionEvaluation,
      ),
    [
      nutritionState,
      nutritionPlan,
      selectedDateRange.startDate,
      nutritionEvaluation,
    ],
  );

  const handleDateChange = (date: Date) => {
    const selectedDay = format(date, "yyyy-MM-dd");
    setSelectedDateRange({
      startDate: selectedDay,
      endDate: selectedDay,
    });
  };

  const renderWidget = (item: LayoutItem) => {
    const descriptor = widgets.find((widget) => widget.id === item.widgetId);
    const component = descriptor?.integration?.component;
    if (component === "home.mealHistory") {
      return (
        <View
          testID="home-header-meal-history-button"
          className="self-start rounded-full"
        >
          <IconButton
            onPress={() => {
              router.push("/(auth)/(tabs)/(home)/mealHistory");
            }}
            icon={
              <Ionicons name="calendar-outline" size={24} color={iconColor} />
            }
          />
        </View>
      );
    }
    if (component === "home.addonStore") {
      return (
        <View
          testID="home-header-addons-store-button"
          className="self-start rounded-full"
        >
          <IconButton
            onPress={() => router.push("/(auth)/(tabs)/(home)/addonsStore")}
            icon={<Ionicons name="cloud-outline" size={22} color={iconColor} />}
          />
        </View>
      );
    }
    if (component === "home.dailyTargets") {
      const kcalUnit = t("nutritionSystem.summaryStrip.kcalUnit");
      const tierLabel = t(TIER_TITLE_KEYS[activeTargets.tier]);
      const targetCalText = `${t("nutritionSystem.dashboard.dailyTargetLabel")}: ${activeTargets.targetCalories} ${kcalUnit}`;
      const energyMetaText = `${t("nutritionSystem.dashboard.tdeeShort")}: ${activeTargets.tdeeKcal} ${kcalUnit} · ${t("nutritionSystem.dashboard.bmrShort")}: ${activeTargets.bmrKcal} ${kcalUnit}`;
      const dayAdjustedText = `${t(`nutritionSystem.schedule.days.${activeTargets.dayOfWeek}`)} · ${t("nutritionSystem.dashboard.dayAdjustedTag")}`;
      return (
        <Pressable
          testID="home-daily-targets-card"
          accessibilityRole="button"
          onPress={() =>
            router.push({
              pathname: "/(auth)/(tabs)/(profile)/nutritionSystem",
              params: {
                returnTo: "/(auth)/(tabs)/(home)",
                focusIntent: activeTargets.isDayAdjusted
                  ? "day_schedule"
                  : "daily_targets",
                ...(activeTargets.isDayAdjusted
                  ? { focusDay: activeTargets.dayOfWeek }
                  : {}),
                focusTs: buildFocusNonce(),
              },
            } as any)
          }
          className="gap-1.5 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5 active:opacity-85 dark:border-emerald-900/40 dark:bg-emerald-950/40"
        >
          <View className="flex-row items-center justify-between gap-2">
            <View className="flex-1 flex-row items-center gap-2">
              <Ionicons name="flame" size={17} color="#059669" />
              <Text
                style={{ fontVariant: ["tabular-nums"] }}
                className="text-sm font-extrabold text-emerald-950 dark:text-emerald-100"
              >
                {targetCalText}
              </Text>
            </View>
            <View className="flex-row items-center gap-1 rounded-lg border border-emerald-200 bg-white/80 px-2 py-0.5 dark:border-emerald-800/60 dark:bg-zinc-900/80">
              <Text className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                {tierLabel}
              </Text>
              <Ionicons name={chevronName} size={12} color="#059669" />
            </View>
          </View>

          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Text
              style={{ fontVariant: ["tabular-nums"] }}
              className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300"
            >
              {energyMetaText}
            </Text>
            {activeTargets.isDayAdjusted ? (
              <Text className="text-[11px] font-semibold text-emerald-700 dark:text-lime-400">
                {dayAdjustedText}
              </Text>
            ) : (
              <Text className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                {t("nutritionSystem.dashboard.manageTargets")}
              </Text>
            )}
          </View>
        </Pressable>
      );
    }
    if (component === "home.dateSelector") {
      return <DatePickerSlider onDateChange={handleDateChange} />;
    }
    if (component === "home.overview") {
      return (
        <View>
          <Overview
            startDate={selectedDateRange.startDate}
            endDate={selectedDateRange.endDate}
          />
          <HomeNutritionInsightsCard startDate={selectedDateRange.startDate} />
        </View>
      );
    }
    if (component === "home.meals") {
      return (
        <FocusHighlight id="home-meals">
          <View>
            <Text className="pb-1 text-base font-bold text-gray-900 dark:text-white">
              {t("home.MEALS")}
            </Text>
            <Meals
              startDate={selectedDateRange.startDate}
              endDate={selectedDateRange.endDate}
            />
          </View>
        </FocusHighlight>
      );
    }
    if (component === "home.water") {
      return (
        <View>
          <Text className="pb-1 text-base font-bold text-gray-900 dark:text-white">
            {t("home.WATER_INTAKE")}
          </Text>
          <WaterOverview
            date={selectedDateRange.startDate}
            targetMl={activeTargets.hydrationTargetMl}
          />
        </View>
      );
    }
    if (component === "home.weight") {
      return (
        <View>
          <Text className="pb-1 text-base font-bold text-gray-900 dark:text-white">
            {t("home.WEIGHT_UPDATE")}
          </Text>
          <NumberSelector />
        </View>
      );
    }
    if (component === "home.tips") {
      return (
        <View>
          <Text className="pb-1 text-base font-bold text-gray-900 dark:text-white">
            {t("home.DAILY_TIPS")}
          </Text>
          <DailyTips date={selectedDateRange.startDate} />
        </View>
      );
    }
    if (component === "home.voiceInput") {
      return (
        <FocusHighlight id="home-voice-input" borderRadius={999}>
          <View
            testID="home-voice-mic-button"
            className="self-start rounded-full"
          >
            <VoiceMicButton inline />
          </View>
        </FocusHighlight>
      );
    }
    if (component === "home.aiRecommendation") {
      return (
        <AiRecommendationView
          date={selectedDateRange.startDate}
          compact
          size={item.size}
        />
      );
    }
    const addon = descriptor?.installedWidget;
    return addon ? (
      <DynamicAddonRenderer
        widget={addon}
        screenId="home"
        size={item.size}
        onHide={() => {
          removeItem("home", item.instanceId);
        }}
      />
    ) : null;
  };

  return (
    <SafeAreaView
      edges={["top"]}
      className="flex-1 bg-gray-50 dark:bg-zinc-950"
    >
      <ScreenView scrollable bounces scrollRef={scrollViewRef}>
        <View
          ref={contentRef}
          collapsable={false}
          className={
            customize === "1"
              ? "p-3 pt-1 pb-4 gap-3"
              : "p-3 pt-1 pb-24 gap-3"
          }
        >
          <FocusHighlightProvider
            scrollViewRef={scrollViewRef}
            contentRef={contentRef}
            targetId={resolvedFocusSection ?? null}
            targetNonce={resolvedFocusNonce}
          >
            <InstalledAddonPlacements screenId="home" />
            <CustomizableScreenLayout
              screenId="home"
              items={layout}
              widgets={widgets}
              renderItem={renderWidget}
            />
          </FocusHighlightProvider>
        </View>
      </ScreenView>
    </SafeAreaView>
  );
};

export default Home;
