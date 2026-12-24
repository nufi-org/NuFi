import React from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import {
  FoodImpactCard,
  PillarRow,
  RecommendationCard,
  ScenarioPill,
} from "./RecommendationCards";
import type {
  AiCompactModel,
  AiFoodQualityModel,
  AiHeaderModel,
  AiHistoryModel,
  AiLiveSyncModel,
  AiOverviewModel,
  AiPillarsModel,
  AiRecommendationsModel,
  AiStatusModel,
  AiTargetsModel,
} from "./useAiRecommendationState";

export const AiLoadingCard = ({ status }: { status: AiStatusModel }) => (
  <View
    testID="ai-recommendation-loading"
    className="items-center justify-center gap-3 rounded-2xl border border-gray-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900"
  >
    <ActivityIndicator size="large" color="#059669" />
    <Text className="text-center text-sm font-semibold text-gray-700 dark:text-gray-300">
      {status.loadingLabel}
    </Text>
  </View>
);

export const AiErrorCard = ({
  status,
  onRetry,
}: {
  status: AiStatusModel;
  onRetry: () => void;
}) => (
  <View
    testID="ai-recommendation-error"
    className="items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900/50 dark:bg-rose-950/30"
  >
    <Ionicons name="alert-circle-outline" size={28} color="#E11D48" />
    <Text className="text-center text-sm font-semibold text-rose-900 dark:text-rose-200">
      {status.errorLabel}
    </Text>
    <Pressable
      accessibilityRole="button"
      onPress={onRetry}
      className="rounded-xl bg-rose-600 px-4 py-2 active:opacity-85"
    >
      <Text className="text-xs font-bold text-white">{status.retryLabel}</Text>
    </Pressable>
  </View>
);

export const AiCompactWidget = ({
  model,
  onPress,
}: {
  model: AiCompactModel;
  onPress: () => void;
}) => (
  <Pressable
    testID="ai-recommendation-compact-widget"
    accessibilityRole="button"
    accessibilityLabel={model.accessibilityLabel}
    onPress={onPress}
    className="gap-2.5 rounded-2xl border border-emerald-200 bg-white p-3.5 active:opacity-90 dark:border-emerald-900/50 dark:bg-zinc-900"
  >
    <View className="flex-row items-center justify-between gap-2">
      <View className="flex-1 flex-row items-center gap-2.5">
        <View
          style={{ width: model.heroScoreSize, height: model.heroScoreSize }}
          className={`items-center justify-center rounded-2xl ${model.scoreBadgeBgClass}`}
        >
          <Text
            style={model.hasScore ? { fontVariant: ["tabular-nums"] } : undefined}
            className={`text-center font-black ${model.scoreTextClass}`}
          >
            {model.scoreText}
          </Text>
        </View>
        <View className="flex-1 gap-0.5">
          <Text
            style={{ fontSize: model.heroTitleSize }}
            className="font-extrabold text-gray-950 dark:text-white"
          >
            {model.title}
          </Text>
          <Text className="text-xs font-medium text-gray-600 dark:text-gray-400">
            {model.subtitle}
          </Text>
        </View>
      </View>

      <View className="flex-row items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 dark:bg-emerald-950/60">
        <Text className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
          {model.openCta}
        </Text>
        <Ionicons name={model.chevronName} size={13} color="#059669" />
      </View>
    </View>

    <View className="flex-row flex-wrap gap-1.5">
      {model.topBadges.map((badge) => (
        <ScenarioPill key={badge.id} badge={badge} />
      ))}
    </View>

    <Text
      numberOfLines={2}
      className="text-xs leading-5 text-gray-700 dark:text-gray-300"
    >
      {model.suggestion}
    </Text>
  </Pressable>
);

export const AiHeaderSection = ({
  model,
  onRefresh,
  onOpenBadge,
}: {
  model: AiHeaderModel;
  onRefresh: () => void;
  onOpenBadge: (badgeId: string) => void;
}) => (
  <View
    className={`gap-3 rounded-2xl border bg-white p-4 dark:bg-zinc-900 ${model.cardBorderClass}`}
  >
    <View className="flex-row items-center justify-between gap-3">
      <View className="flex-1 gap-1">
        <Text
          style={{ textAlign: model.isRtl ? "right" : "left" }}
          className={`text-xs font-bold uppercase ${model.eyebrowClass}`}
        >
          {model.eyebrowText}
        </Text>
        <Text
          testID="ai-recommendation-hero-title"
          style={{
            fontSize: model.heroTitleSize,
            textAlign: model.isRtl ? "right" : "left",
            ...(model.hasScore ? { fontVariant: ["tabular-nums"] as const } : {}),
          }}
          className="self-start font-extrabold text-gray-950 dark:text-white"
        >
          {model.heroTitleText}
        </Text>
        <Text
          style={{ textAlign: model.isRtl ? "right" : "left" }}
          className="text-xs font-medium text-gray-600 dark:text-gray-400"
        >
          {model.subtitleText}
        </Text>
      </View>

      <View className="items-end gap-2">
        <View
          testID="ai-recommendation-score-badge"
          style={{ width: model.heroScoreSize, height: model.heroScoreSize }}
          className={`items-center justify-center rounded-2xl ${model.scoreBadgeBgClass}`}
        >
          <Text
            style={model.hasScore ? { fontVariant: ["tabular-nums"] } : undefined}
            className={model.scoreTextClass}
          >
            {model.scoreText}
          </Text>
        </View>
        <Pressable
          testID="ai-recommendation-refresh"
          accessibilityRole="button"
          accessibilityLabel={model.refreshLabel}
          onPress={onRefresh}
          className="flex-row items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
        >
          <Ionicons
            name="refresh-outline"
            size={13}
            color={model.isFetching ? "#059669" : "#6B7280"}
          />
          <Text className="text-[11px] font-bold text-gray-700 dark:text-gray-300">
            {model.refreshLabel}
          </Text>
        </Pressable>
      </View>
    </View>

    <FocusHighlight id="context_badges" borderRadius={12}>
      <View className="gap-1.5 border-t border-gray-100 pt-3 dark:border-zinc-800">
        <View className="gap-0.5">
          <Text className="text-xs font-bold text-gray-700 dark:text-gray-300">
            {model.activeScenariosTitle}
          </Text>
          <Text className="text-[11px] text-gray-500 dark:text-gray-400">
            {model.tapHint}
          </Text>
        </View>
        <View className="flex-row flex-wrap gap-1.5">
          {model.showTimeUnverifiedBadge ? (
            <Pressable
              testID="ai-time-unverified-badge"
              accessibilityRole="button"
              accessibilityLabel={model.timeUnverifiedLabel}
              accessibilityHint={model.tapHint}
              onPress={() => onOpenBadge("ai-time-unverified-badge")}
              className="flex-row items-center gap-1 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1.5 active:opacity-75 dark:border-zinc-700 dark:bg-zinc-800"
            >
              <Ionicons name="time-outline" size={13} color="#475569" />
              <Text className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                {model.timeUnverifiedLabel}
              </Text>
              <Ionicons name={model.chevronName} size={12} color="#475569" />
            </Pressable>
          ) : null}
          {model.circadianBadgeLabel ? (
            <Pressable
              testID="ai-circadian-schedule-badge"
              accessibilityRole="button"
              accessibilityLabel={model.circadianBadgeLabel}
              accessibilityHint={model.tapHint}
              onPress={() => onOpenBadge("ai-circadian-schedule-badge")}
              className="flex-row items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 active:opacity-75 dark:border-indigo-900 dark:bg-indigo-950/60"
            >
              <Ionicons name="moon-outline" size={13} color="#4338CA" />
              <Text className="text-xs font-semibold text-indigo-800 dark:text-indigo-200">
                {model.circadianBadgeLabel}
              </Text>
              <Ionicons name={model.chevronName} size={12} color="#4338CA" />
            </Pressable>
          ) : null}
          {model.activeScenarios.map((badge) => (
            <ScenarioPill
              key={badge.id}
              badge={badge}
              isRtl={model.isRtl}
              tapHint={model.tapHint}
              onPress={() => onOpenBadge(badge.id)}
            />
          ))}
        </View>
        {model.degradedLookupNotice ? (
          <Text
            testID="ai-degraded-lookup-notice"
            className="mt-1 text-[11px] font-medium text-amber-800 dark:text-amber-300"
          >
            {model.degradedLookupNotice}
          </Text>
        ) : null}
      </View>
    </FocusHighlight>
  </View>
);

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
