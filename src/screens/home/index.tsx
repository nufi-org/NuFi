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
import { useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Ionicons } from "@expo/vector-icons";
import Storage from "@/src/storage";
import InstalledAddonPlacements from "@/src/components/InstalledAddonPlacements";

const Home = () => {
  const { t } = useTranslation();
  const today = new Date();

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

  return (
    <View className="flex-1 bg-gray-50 dark:bg-zinc-900">
      <ScreenView scrollable bounces>
        <DatePickerSlider onDateChange={handleDateChange} />

        <View className="px-4 pt-2">
          <View className="flex-row items-center justify-between rounded-2xl bg-emerald-600 p-4 shadow-sm">
            <View>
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
            </View>
            <View className="items-end rounded-xl bg-emerald-700/60 px-3 py-2">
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
        </View>

        <View className="p-4 pt-2 pb-24">
          <InstalledAddonPlacements screenId="home" />
          <Text className="pb-2 text-lg font-bold text-black dark:text-white">
            {t("home.OVERVIEW")}
          </Text>
          <Overview
            startDate={selectedDateRange.startDate}
            endDate={selectedDateRange.endDate}
          />
          <Text className="pb-2 pt-2 text-lg font-bold text-black dark:text-white">
            {t("home.MEALS")}
          </Text>
          <Meals
            startDate={selectedDateRange.startDate}
            endDate={selectedDateRange.endDate}
          />
          <Text className="pb-2 pt-2 text-lg font-bold text-black dark:text-white">
            {t("home.DAILY_TIPS")}
          </Text>
          <DailyTips />
          <Text className="pb-2 pt-2 text-lg font-bold text-black dark:text-white">
            {t("home.WATER_INTAKE")}
          </Text>
          <WaterOverview />
          <Text className="pb-2 pt-2 text-lg font-bold text-black dark:text-white">
            {t("home.WEIGHT_UPDATE")}
          </Text>
          <NumberSelector />
          <Text className="pb-2 pt-2 text-lg font-bold text-black dark:text-white">
            {t("home.ACTIVITIES")}
          </Text>
          <ActivityOverview />
        </View>
      </ScreenView>

      {/* زر الميكروفون مستقل ومنظم بالكامل هنا */}
      <VoiceMicButton />
    </View>
  );
};

export default Home;