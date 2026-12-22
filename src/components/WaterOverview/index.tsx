import useWater from "@/src/query/hooks/useWater";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { useProportionalScale } from "@/src/utils/scaling";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import {
  formatLocalDateKey,
  resolveActiveDailyTargets,
} from "@/src/utils/nutritionSystem";

const FilledWater = () => {
  const { responsiveSize } = useProportionalScale();
  const glassHeight = responsiveSize(56, { min: 48, max: 64 });
  return (
    <View className="flex-1 items-center justify-center">
      <Animated.Image
        entering={FadeIn}
        source={require("../../assets/images/water-filled.png")}
        resizeMode="contain"
        style={{ height: glassHeight, width: "100%", maxWidth: 44 }}
      />
    </View>
  );
};

const EmptyWater = () => {
  const { responsiveSize } = useProportionalScale();
  const glassHeight = responsiveSize(56, { min: 48, max: 64 });
  return (
    <View className="flex-1 items-center justify-center">
      <Animated.Image
        exiting={FadeOut}
        source={require("../../assets/images/water-empty.png")}
        resizeMode="contain"
        style={{ height: glassHeight, width: "100%", maxWidth: 44 }}
      />
    </View>
  );
};

type WaterOverviewProps = {
  date?: string;
  targetMl?: number;
};

const TOTAL_GLASSES = 8;

const WaterOverview = ({ date, targetMl }: WaterOverviewProps) => {
  const { t } = useTranslation();
  const resolvedDate = date ?? formatLocalDateKey(new Date());
  const { water, isLoading } = useWater({
    date: resolvedDate,
  });

  const nutritionState = useNutritionSystemStore((s) => s.state);
  const nutritionPlan = useNutritionSystemStore((s) => s.plan);
  const fallbackTargets = resolveActiveDailyTargets(
    nutritionState,
    nutritionPlan,
    resolvedDate,
  );

  const resolvedTargetMl =
    typeof targetMl === "number" && Number.isFinite(targetMl) && targetMl > 0
      ? targetMl
      : fallbackTargets.hydrationTargetMl;

  const consumedMl = Math.round(water?.daily_total ?? 0);
  const ratio = resolvedTargetMl > 0 ? consumedMl / resolvedTargetMl : 0;
  const filledGlasses = Math.min(
    TOTAL_GLASSES,
    consumedMl > 0 ? Math.max(1, Math.round(ratio * TOTAL_GLASSES)) : 0,
  );
  const pct = Math.min(100, Math.round(ratio * 100));

  if (isLoading) {
    return (
      <Text className="text-sm text-gray-500 dark:text-gray-400">
        {t("foods.loading")}
      </Text>
    );
  }

  const glasses = new Array(TOTAL_GLASSES).fill(false);

  const pctLabel = `${pct}%`;

  return (
    <Pressable
      testID="water-overview-card"
      onPress={() => {
        router.push({
          pathname: "/(auth)/(tabs)/(home)/addWater",
          params: { date: resolvedDate },
        });
      }}
      className="gap-2 overflow-hidden rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <View className="flex-row items-center justify-between">
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-xs font-bold text-sky-700 dark:text-sky-300"
        >
          {t("nutritionSystem.dashboard.waterProgress", {
            consumed: consumedMl,
            target: resolvedTargetMl,
          })}
        </Text>
        <Text
          style={{ fontVariant: ["tabular-nums"] }}
          className="text-xs font-semibold text-gray-500 dark:text-gray-400"
        >
          {pctLabel}
        </Text>
      </View>

      <View className="flex-row justify-between">
        {glasses.map((_, index) =>
          index < filledGlasses ? (
            <FilledWater key={index} />
          ) : (
            <EmptyWater key={index} />
          ),
        )}
      </View>
    </Pressable>
  );
};

export default WaterOverview;
