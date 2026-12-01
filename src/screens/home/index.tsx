import { translateText } from "@/src/i18n";
import ActivityOverview from "@/src/components/ActivityOverview";
import DailyTips from "@/src/components/DailyTips";
import DatePickerSlider from "@/src/components/DatePickerSlider";
import Meals from "@/src/components/Meals";
import NumberSelector from "@/src/components/NumberSelector";
import Overview from "@/src/components/Overview";
import ScreenView from "@/src/components/ScreenView";
import WaterOverview from "@/src/components/WaterOverview";
import { VoiceMicButton } from "@/src/components/VoiceMicButton"; // استيراد المكون الجديد
import { format } from "date-fns";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import Storage from "@/src/storage";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";
import DynamicAddonRenderer from "@/src/components/DynamicAddonRenderer";
import {
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import { useCustomizationStore } from "@/src/store/customizationStore";

const Home = () => {
  const { t } = useTranslation();
  const today = new Date();
  const layout = useCustomizationStore(
    (state) => state.layouts.home ?? [],
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);
  const [widgets, setWidgets] = useState<CustomizableWidget[]>([]);
  const [registryError, setRegistryError] = useState(false);

  useEffect(() => {
    let active = true;
    void getUnifiedWidgetRegistry("home").then(
      (loaded) => {
        if (active) setWidgets(loaded);
      },
      () => {
        if (active) setRegistryError(true);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  const [selectedDateRange, setSelectedDateRange] = useState({
    startDate: format(today, "yyyy-MM-dd"),
    endDate: format(today, "yyyy-MM-dd"),
  });

  const [{ localTdee, localBmr, targetGoal, bodyFat }] = useState(() => {
    const storedTdee = Storage.getItem("LOCAL_TDEE");
    const storedBmr = Storage.getItem("LOCAL_BMR");
    const storedGoal = Storage.getItem("USER_TARGET_GOAL");
    const storedBodyFat = Storage.getItem("USER_BODY_FAT");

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
      targetGoal: storedGoal ?? "maintain",
      bodyFat: storedBodyFat ?? null,
    };
  });

  const handleDateChange = (date: Date) => {
    const selectedDay = format(date, "yyyy-MM-dd");
    setSelectedDateRange({
      startDate: selectedDay,
      endDate: selectedDay,
    });
  };

  const renderWidget = (widgetId: string) => {
    const descriptor = widgets.find((entry) => entry.id === widgetId);
    switch (descriptor?.integration?.component) {
      case "home.dailyTargets":
        return (
          <View className="rounded-2xl bg-emerald-600 p-4 shadow-sm">
            <View className="mb-1 flex-row items-center gap-1.5">
              <Ionicons name="shield-checkmark" size={14} color="#D1FAE5" />
              <Text className="text-[11px] font-medium text-emerald-100">
                {translateText("Local-First Target (")}
                {targetGoal.toUpperCase()}
                {translateText(") ")}
              </Text>
            </View>
            <Text className="text-2xl font-extrabold text-white">
              {localTdee}
              {translateText(" ")}
              <Text className="text-xs font-normal">
                {translateText("kcal / day")}
              </Text>
            </Text>
            <View className="mt-2 items-start rounded-xl bg-emerald-700/60 px-3 py-2">
              <Text className="text-[10px] text-emerald-200">
                {translateText("BMR: ")}
                {localBmr}
                {translateText(" kcal ")}
              </Text>
              <Text className="mt-0.5 text-[10px] text-emerald-200">
                {bodyFat
                  ? translateText(`Body Fat: ${bodyFat}%`)
                  : translateText("100% Secure")}
              </Text>
            </View>
          </View>
        );
      case "home.overview":
        return (
          <>
            <Text className="pb-2 text-lg font-bold text-black dark:text-white">
              {t("home.OVERVIEW")}
            </Text>
            <Overview
              startDate={selectedDateRange.startDate}
              endDate={selectedDateRange.endDate}
            />
          </>
        );
      case "home.meals":
        return (
          <>
            <Text className="pb-2 pt-2 text-lg font-bold text-black dark:text-white">
              {t("home.MEALS")}
            </Text>
            <Meals
              startDate={selectedDateRange.startDate}
              endDate={selectedDateRange.endDate}
            />
          </>
        );
      case "home.tips":
        return (
          <>
            <Text className="pb-2 pt-2 text-lg font-bold text-black dark:text-white">
              {t("home.DAILY_TIPS")}
            </Text>
            <DailyTips />
          </>
        );
      case "home.water":
        return (
          <>
            <Text className="pb-2 pt-2 text-lg font-bold text-black dark:text-white">
              {t("home.WATER_INTAKE")}
            </Text>
            <WaterOverview />
          </>
        );
      case "home.weight":
        return (
          <>
            <Text className="pb-2 pt-2 text-lg font-bold text-black dark:text-white">
              {t("home.WEIGHT_UPDATE")}
            </Text>
            <NumberSelector />
          </>
        );
      case "home.activities":
        return (
          <>
            <Text className="pb-2 pt-2 text-lg font-bold text-black dark:text-white">
              {t("home.ACTIVITIES")}
            </Text>
            <ActivityOverview />
          </>
        );
      case "home.dateSelector":
        return <DatePickerSlider onDateChange={handleDateChange} />;
      case "home.voiceInput":
        return null;
      default: {
        const widget = descriptor?.installedWidget;
        return widget ? (
          <DynamicAddonRenderer
            widget={widget}
            screenId="home"
            size={
              layout.find((item) => item.widgetId === widgetId)?.size
            }
            onHide={() => {
              const layoutItem = layout.find(
                (item) => item.widgetId === widgetId,
              );
              if (layoutItem) removeItem("home", layoutItem.instanceId);
            }}
          />
        ) : null;
      }
    }
  };

  return (
    <View className="flex-1 bg-gray-50 dark:bg-zinc-900">
      <ScreenView scrollable bounces>
        <View className="p-4 pt-2 pb-24">
          <InstalledAddonPlacements screenId="home" />
          {registryError ? (
            <Text className="mb-3 text-amber-700 dark:text-amber-300">
              {t("customization.registryError")}
            </Text>
          ) : null}
          <View className="flex-row flex-wrap gap-y-3">
            {layout
              .filter((item) => item.visible)
              .sort((left, right) => left.order - right.order)
              .filter(
                (item) =>
                  widgets.find((widget) => widget.id === item.widgetId)
                    ?.integration?.component !== "home.voiceInput",
              )
              .map((item) => {
                const descriptor = widgets.find(
                  (widget) => widget.id === item.widgetId,
                );
                const columns =
                  descriptor?.sizing.columns?.[item.size] ??
                  (item.size === "full" ? 2 : 1);
                return (
                  <View
                    key={item.instanceId}
                    style={{
                      width: columns === 2 ? "100%" : "50%",
                      minHeight: descriptor?.sizing.minHeight,
                      ...(item.size === "compact"
                        ? { maxHeight: descriptor?.sizing.minHeight ?? 128 }
                        : {}),
                    }}
                    className="px-1"
                  >
                    {renderWidget(item.widgetId)}
                  </View>
                );
              })}
          </View>
        </View>
      </ScreenView>

      {layout.some(
        (item) =>
          widgets.find((widget) => widget.id === item.widgetId)?.integration
            ?.component === "home.voiceInput" && item.visible,
      ) ? (
        <VoiceMicButton />
      ) : null}
    </View>
  );
};

export default Home;