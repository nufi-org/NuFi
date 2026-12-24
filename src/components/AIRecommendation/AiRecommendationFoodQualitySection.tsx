import React from "react";
import { Pressable, Text, View } from "react-native";
import { FoodImpactCard } from "./RecommendationCards";
import type { AiFoodQualityModel } from "./aiRecommendationTypes";

const MetricTile = ({ label, value }: { label: string; value: string }) => (
  <View className="min-w-[30%] flex-1 rounded-lg bg-gray-50 p-2 dark:bg-zinc-800/80">
    <Text className="text-[11px] text-gray-500 dark:text-gray-400">
      {label}
    </Text>
    <Text
      style={{ fontVariant: ["tabular-nums"] }}
      className="text-xs font-bold text-gray-900 dark:text-white"
    >
      {value}
    </Text>
  </View>
);

export const AiFoodQualitySection = ({
  model,
  onLogMeal,
}: {
  model: AiFoodQualityModel;
  onLogMeal: () => void;
}) => (
  <View className="gap-2.5">
    <Text className="px-0.5 text-sm font-extrabold text-gray-950 dark:text-white">
      {model.title}
    </Text>
    {model.hasFoods ? (
      <>
        <View className="gap-2.5 rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
          <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
            {model.splitSummary}
          </Text>
          <View
            testID="ai-food-quality-bar"
            className="h-2.5 w-full flex-row overflow-hidden rounded-full bg-gray-200 dark:bg-zinc-800"
          >
            {model.segments
              .filter((segment) => segment.pct > 0)
              .map((segment) => (
                <View
                  key={segment.id}
                  style={{ width: `${segment.pct}%` }}
                  className={`h-full ${segment.barClass}`}
                />
              ))}
          </View>
          <View className="flex-row flex-wrap gap-x-3 gap-y-1">
            {model.segments.map((segment) => (
              <View key={segment.id} className="flex-row items-center gap-1.5">
                <View className={`h-2 w-2 rounded-full ${segment.dotClass}`} />
                <Text className="text-[11px] font-medium text-gray-600 dark:text-gray-400">
                  {segment.label}
                </Text>
              </View>
            ))}
          </View>
          <View className="flex-row flex-wrap gap-2">
            <MetricTile
              label={model.fiberDensityLabel}
              value={model.fiberDensityValue}
            />
            <MetricTile
              label={model.freeSugarLabel}
              value={model.freeSugarValue}
            />
            <MetricTile label={model.satFatLabel} value={model.satFatValue} />
          </View>
        </View>
        {model.foodImpacts.map((food, idx) => (
          <FoodImpactCard
            key={`${food.id}-${food.mealTime}-${idx}`}
            item={food}
          />
        ))}
      </>
    ) : (
      <View
        testID="ai-recommendation-no-foods"
        className="gap-2 rounded-2xl border border-dashed border-gray-300 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900"
      >
        <Text className="text-sm font-bold text-gray-900 dark:text-white">
          {model.emptyTitle}
        </Text>
        <Text className="text-xs leading-5 text-gray-600 dark:text-gray-400">
          {model.emptyBody}
        </Text>
        <Pressable
          testID="ai-recommendation-log-food-cta"
          accessibilityRole="button"
          onPress={onLogMeal}
          className="mt-1 self-start rounded-xl bg-emerald-600 px-3.5 py-2 active:opacity-85"
        >
          <Text className="text-xs font-bold text-white">
            {model.logMealCta}
          </Text>
        </Pressable>
      </View>
    )}
  </View>
);
