import React from "react";
import { Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { PillarRow, RecommendationCard } from "./RecommendationCards";
import type {
  AiHistoryModel,
  AiLiveSyncModel,
  AiOverviewModel,
  AiPillarsModel,
  AiRecommendationsModel,
  AiTargetsModel,
} from "./aiRecommendationTypes";

export const AiOverviewSection = ({ model }: { model: AiOverviewModel }) => (
  <View className="gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
    <View className="flex-row items-center gap-2">
      <Ionicons name="sparkles" size={18} color="#059669" />
      <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
        {model.title}
      </Text>
    </View>
    <Text className="text-xs leading-5 text-gray-700 dark:text-gray-300">
      {model.comments}
    </Text>
    <View className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/35">
      <Text className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
        {model.topPriorityLabel}
      </Text>
      <Text className="mt-0.5 text-xs font-semibold leading-5 text-emerald-950 dark:text-emerald-100">
        {model.suggestions}
      </Text>
    </View>
  </View>
);

export const AiPillarsSection = ({ model }: { model: AiPillarsModel }) => (
  <FocusHighlight id="score_breakdown">
    <View className="gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <View className="gap-1">
        <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
          {model.title}
        </Text>
        {model.partialHint ? (
          <Text className="text-[11px] leading-4 text-sky-800 dark:text-sky-300">
            {model.partialHint}
          </Text>
        ) : null}
      </View>
      <View className="gap-2.5">
        {model.rows.map((row) => (
          <PillarRow
            key={row.key}
            label={row.label}
            value={row.value}
            outOfTenText={row.outOfTenText}
          />
        ))}
      </View>
      {model.microNote ? (
        <Text className="text-[11px] leading-4 text-gray-500 dark:text-gray-400">
          {model.microNote}
        </Text>
      ) : null}
    </View>
  </FocusHighlight>
);

export const AiTargetsSection = ({ model }: { model: AiTargetsModel }) => (
  <View className="gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
    <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
      {model.title}
    </Text>
    <View className="flex-row flex-wrap gap-2">
      {model.tiles.map((tile) => (
        <View
          key={tile.id}
          className="min-w-[46%] flex-1 rounded-xl border border-gray-200 bg-gray-50 p-2.5 dark:border-zinc-800 dark:bg-zinc-800/70"
        >
          <Text className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
            {tile.label}
          </Text>
          <Text
            style={{ fontVariant: ["tabular-nums"] }}
            className="mt-0.5 text-xs font-extrabold text-gray-900 dark:text-white"
          >
            {tile.value}
          </Text>
        </View>
      ))}
    </View>
  </View>
);

export const AiRecommendationsSection = ({
  model,
}: {
  model: AiRecommendationsModel;
}) => (
  <View className="gap-2.5">
    <Text className="px-0.5 text-sm font-extrabold text-gray-950 dark:text-white">
      {model.title}
    </Text>
    {model.items.map((rec) => (
      <RecommendationCard key={rec.id} item={rec} />
    ))}
  </View>
);

export const AiLiveSyncSection = ({ model }: { model: AiLiveSyncModel }) => (
  <View
    testID="ai-recommendation-live-sync-strip"
    className="gap-1.5 rounded-2xl border border-emerald-200/70 bg-emerald-50/50 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30"
  >
    <View className="flex-row items-center justify-between gap-2">
      <Text className="text-xs font-extrabold text-emerald-950 dark:text-emerald-100">
        {model.title}
      </Text>
      <Text className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
        {model.metaText}
      </Text>
    </View>
    <View className="flex-row flex-wrap items-center gap-1.5">
      {model.chips.map((chip) => (
        <View
          key={chip.id}
          className={`rounded-full px-2 py-0.5 ${chip.containerClass}`}
        >
          <Text className={chip.textClass}>{chip.text}</Text>
        </View>
      ))}
    </View>
  </View>
);

export const AiHistorySection = ({ model }: { model: AiHistoryModel }) => (
  <View className="gap-2 rounded-2xl border border-gray-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
    <View className="flex-row items-center gap-2">
      <Ionicons name="calendar-outline" size={17} color="#0284C7" />
      <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
        {model.title}
      </Text>
    </View>
    <Text className="text-xs leading-5 text-gray-700 dark:text-gray-300">
      {model.summary}
    </Text>
    {model.repeatedFoods.length > 0 ? (
      <View className="gap-1 pt-1">
        <Text className="text-[11px] font-bold text-gray-500 dark:text-gray-400">
          {model.repeatedLabel}
        </Text>
        <View className="flex-row flex-wrap gap-1.5">
          {model.repeatedFoods.map((foodName, i) => (
            <View
              key={`${foodName}-${i}`}
              className="rounded-lg bg-sky-50 px-2.5 py-1 dark:bg-sky-950/40"
            >
              <Text className="text-xs font-semibold text-sky-900 dark:text-sky-200">
                {foodName}
              </Text>
            </View>
          ))}
        </View>
      </View>
    ) : null}
  </View>
);
