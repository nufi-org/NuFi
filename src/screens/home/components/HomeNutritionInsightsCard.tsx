import { memo } from "react";
import { Pressable, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useModeTokens } from "@/src/modes/useModeTokens";
import { ADVISOR_BADGE_STYLES } from "./insightsCardViewModel";
import { useHomeNutritionInsightsModel } from "./useHomeNutritionInsightsModel";

interface HomeNutritionInsightsCardProps {
  startDate?: string;
}

interface NutritionNavigationRowsProps {
  chevronName: "chevron-back" | "chevron-forward";
  adherenceText: string;
  unlockedText: string;
  onPressMicronutrients: () => void;
  onPressNutritionSystem: () => void;
}

const NutritionNavigationRows = ({
  chevronName,
  adherenceText,
  unlockedText,
  onPressMicronutrients,
  onPressNutritionSystem,
}: NutritionNavigationRowsProps) => {
  const { t } = useTranslation();

  return (
    <>
      <Pressable
        testID="home-micronutrients-entry"
        accessibilityRole="button"
        accessibilityLabel={t("nutritionSystem.micros.hub.homeEntryTitle")}
        onPress={onPressMicronutrients}
        className="flex-row items-center justify-between gap-2.5 rounded-2xl border border-teal-200 bg-teal-50/90 px-3.5 py-2.5 active:opacity-85 dark:border-teal-900/50 dark:bg-teal-950/35"
      >
        <View className="flex-1 flex-row items-center gap-2.5">
          <View className="h-8 w-8 items-center justify-center rounded-xl bg-teal-600/15 dark:bg-teal-400/15">
            <Ionicons name="flask-outline" size={18} color="#0F766E" />
          </View>
          <View className="flex-1 gap-0.5">
            <Text className="text-xs font-extrabold text-teal-950 dark:text-teal-100">
              {t("nutritionSystem.micros.hub.homeEntryTitle")}
            </Text>
            <Text
              numberOfLines={1}
              className="text-[11px] font-medium text-teal-800 dark:text-teal-300"
            >
              {t("nutritionSystem.micros.hub.homeEntrySubtitle")}
            </Text>
          </View>
        </View>
        <View className="flex-row items-center gap-1 rounded-lg border border-teal-200 bg-white/85 px-2 py-1 dark:border-teal-800/60 dark:bg-zinc-900/80">
          <Text className="text-[11px] font-bold text-teal-800 dark:text-teal-300">
            {t("nutritionSystem.micros.hub.homeEntryCta")}
          </Text>
          <Ionicons name={chevronName} size={13} color="#0F766E" />
        </View>
      </Pressable>

      <Pressable
        testID="home-insights-plan-row"
        accessibilityRole="button"
        accessibilityLabel={t("nutritionSystem.dashboard.openNutritionSystem")}
        onPress={onPressNutritionSystem}
        className="flex-row items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 active:opacity-85 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <View className="flex-1 flex-row items-center gap-2">
          <Ionicons name="analytics-outline" size={15} color="#059669" />
          <Text
            numberOfLines={1}
            className="flex-1 text-[11px] font-semibold text-gray-700 dark:text-gray-300"
          >
            {adherenceText}
          </Text>
        </View>
        <Text className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
          {unlockedText}
        </Text>
      </Pressable>
    </>
  );
};

const HomeNutritionInsightsCard = memo(function HomeNutritionInsightsCard({
  startDate,
}: HomeNutritionInsightsCardProps) {
  const { t } = useTranslation();
  const tokens = useModeTokens();
  const model = useHomeNutritionInsightsModel(startDate);
  const badgeStyle = model.advisorBadge
    ? ADVISOR_BADGE_STYLES[model.advisorBadge.tone]
    : null;

  return (
    <View
      testID="home-nutrition-insights-card"
      style={{
        direction: tokens.direction,
        gap: tokens.spacing.sm,
        padding: tokens.spacing.xs,
      }}
      className="mt-2.5 gap-2"
    >
      {model.underloggedBanner ? (
        <View
          testID="home-underlogged-day-banner"
          className="flex-row items-start gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-3 py-2.5 dark:border-amber-800/70 dark:bg-amber-950/40"
        >
          <Ionicons name="warning-outline" size={17} color="#B45309" />
          <View className="flex-1 gap-0.5">
            <Text className="text-xs font-extrabold text-amber-950 dark:text-amber-200">
              {t("nutritionSystem.micros.hub.underloggedDayTitle")}
            </Text>
            <Text className="text-[11px] leading-4 text-amber-900 dark:text-amber-100/90">
              {t("nutritionSystem.micros.hub.homeUnderloggedBody", {
                calories: model.underloggedBanner.calories,
                target: model.underloggedBanner.target,
              })}
            </Text>
          </View>
        </View>
      ) : null}

      <Pressable
        testID="home-ai-recommendation-entry"
        accessibilityRole="button"
        accessibilityLabel={t("aiRecommendation.title")}
        onPress={model.onPressAiRecommendation}
        className="flex-row items-center justify-between gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-2.5 active:opacity-85 dark:border-emerald-900/50 dark:bg-emerald-950/40"
      >
        <View className="flex-1 flex-row items-center gap-2.5">
          <View className="h-8 w-8 items-center justify-center rounded-xl bg-emerald-600/15 dark:bg-emerald-400/15">
            <Ionicons name="sparkles-outline" size={18} color="#059669" />
          </View>
          <View className="flex-1 gap-0.5">
            <Text
              numberOfLines={1}
              className="text-xs font-extrabold text-emerald-950 dark:text-emerald-100"
            >
              {t("aiRecommendation.title")}
            </Text>
            <Text
              numberOfLines={1}
              style={{ lineHeight: 15 }}
              className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300"
            >
              {model.advisorSubtitle}
            </Text>
            <View style={{ height: 14, justifyContent: "center" }}>
              {model.aiSignalsCount > 0 ? (
                <Text
                  numberOfLines={1}
                  style={{ lineHeight: 14 }}
                  className="text-[10px] font-semibold text-emerald-700/85 dark:text-emerald-400"
                >
                  {t("aiRecommendation.homeCard.inputsActive", {
                    count: model.aiSignalsCount,
                  })}
                </Text>
              ) : null}
            </View>
          </View>
        </View>

        <View className="items-end gap-1">
          <View style={{ height: 15, justifyContent: "center" }}>
            {model.advisorBadge && badgeStyle ? (
              <View
                testID={model.advisorBadge.testID}
                className={badgeStyle.container}
              >
                <Text
                  numberOfLines={1}
                  style={
                    model.advisorBadge.tabular
                      ? { fontVariant: ["tabular-nums"] }
                      : undefined
                  }
                  className={badgeStyle.text}
                >
                  {model.advisorBadge.label}
                </Text>
              </View>
            ) : null}
          </View>
          <View className="flex-row items-center gap-1 rounded-lg border border-emerald-200 bg-white/90 px-2 py-1 dark:border-emerald-800/60 dark:bg-zinc-900/80">
            <Text className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
              {t("aiRecommendation.homeCard.openCta")}
            </Text>
            <Ionicons name={model.chevronName} size={13} color="#059669" />
          </View>
        </View>
      </Pressable>

      <NutritionNavigationRows
        chevronName={model.chevronName}
        adherenceText={model.adherenceText}
        unlockedText={model.unlockedText}
        onPressMicronutrients={model.onPressMicronutrients}
        onPressNutritionSystem={model.onPressNutritionSystem}
      />
    </View>
  );
});

export default HomeNutritionInsightsCard;
