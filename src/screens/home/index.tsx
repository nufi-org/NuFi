import { translateText } from "@/src/i18n";
import ActivityOverview from "@/src/components/ActivityOverview";
import DailyTips from "@/src/components/DailyTips";
import DatePickerSlider from "@/src/components/DatePickerSlider";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import CustomizableScreenLayout from "@/src/components/CustomizableScreenLayout";
import Meals from "@/src/components/Meals";
import NumberSelector from "@/src/components/NumberSelector";
import Overview from "@/src/components/Overview";
import ScreenView from "@/src/components/ScreenView";
import WaterOverview from "@/src/components/WaterOverview";
import { VoiceMicButton } from "@/src/components/VoiceMicButton";
import { format } from "date-fns";
import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useColorScheme } from "nativewind";
import IconButton from "@/src/components/IconButton";
import Storage from "@/src/storage";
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

const Home = () => {
  const { t } = useTranslation();
  const { customize } = useLocalSearchParams<{ customize?: string }>();
  const { colorScheme } = useColorScheme();
  const iconColor = colorScheme === "dark" ? "white" : "black";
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

  useFocusEffect(
    useCallback(() => {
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
    }, []),
  );

  const [selectedDateRange, setSelectedDateRange] = useState({
    startDate: format(today, "yyyy-MM-dd"),
    endDate: format(today, "yyyy-MM-dd"),
  });

  const [{ localTdee, localBmr }] = useState(() => {
    const storedTdee = Storage.getItem("LOCAL_TDEE");
    const storedBmr = Storage.getItem("LOCAL_BMR");
    const storedGoal = Storage.getItem("USER_TARGET_GOAL");

    let localTdee = 2200;
    if (storedTdee) {
      const base = parseInt(storedTdee);
      let calculatedTarget = base;
      if (storedGoal === "bulk") calculatedTarget = base + 300;
      if (storedGoal === "cut") calculatedTarget = base - 400;
      localTdee = calculatedTarget;
    }

    return {
      localTdee,
      localBmr: storedBmr ? parseInt(storedBmr) : 1650,
    };
  });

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
    if (component === "home.dailyTargets") {
      return (
        <View className="flex-row items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2 dark:border-emerald-900/40 dark:bg-emerald-950/40">
          <View className="flex-row items-center gap-1.5">
            <Ionicons name="flame" size={16} color="#059669" />
            <Text className="text-xs font-bold text-emerald-900 dark:text-emerald-100">
              {t("Overview.TOTAL")}
              {translateText(": ")}
              {localTdee}
              {translateText(" ")}
              {t("General.CAL")}
            </Text>
          </View>
          <Text className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            {translateText("BMR: ")}
            {localBmr}
            {translateText(" ")}
            {t("General.CAL")}
          </Text>
        </View>
      );
    }
    if (component === "home.dateSelector") {
      return <DatePickerSlider onDateChange={handleDateChange} />;
    }
    if (component === "home.overview") {
      return (
        <Overview
          startDate={selectedDateRange.startDate}
          endDate={selectedDateRange.endDate}
        />
      );
    }
    if (component === "home.meals") {
      return (
        <View>
          <Text className="pb-1 text-base font-bold text-gray-900 dark:text-white">
            {t("home.MEALS")}
          </Text>
          <Meals
            startDate={selectedDateRange.startDate}
            endDate={selectedDateRange.endDate}
          />
        </View>
      );
    }
    if (component === "home.water") {
      return (
        <View>
          <Text className="pb-1 text-base font-bold text-gray-900 dark:text-white">
            {t("home.WATER_INTAKE")}
          </Text>
          <WaterOverview />
        </View>
      );
    }
    if (component === "home.activities") return <ActivityOverview />;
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
          <DailyTips />
        </View>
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
      <View className="flex-row items-center justify-between px-4 pb-1 pt-1">
        <IconButton
          onPress={() => {
            router.push("/(auth)/(tabs)/(home)/mealHistory");
          }}
          icon={
            <Ionicons name="calendar-outline" size={24} color={iconColor} />
          }
        />
        <IconButton
          onPress={() => router.push("/(auth)/(tabs)/(home)/addonsStore")}
          icon={<Ionicons name="cloud-outline" size={22} color={iconColor} />}
        />
      </View>

      <ScreenView scrollable bounces>
        <View
          className={
            customize === "1"
              ? "p-3 pt-1 pb-4 gap-3"
              : "p-3 pt-1 pb-24 gap-3"
          }
        >
          <InstalledAddonPlacements screenId="home" />
          <CustomizableScreenLayout
            screenId="home"
            items={layout.filter(
              (item) => item.widgetId !== "voice_input.floating_mic",
            )}
            widgets={widgets}
            renderItem={renderWidget}
          />
        </View>
      </ScreenView>

      {layout.some(
        (item) => item.widgetId === "voice_input.floating_mic" && item.visible,
      ) && customize !== "1" ? (
        <VoiceMicButton />
      ) : null}
    </SafeAreaView>
  );
};

export default Home;
