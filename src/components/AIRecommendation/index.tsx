import useAIRecommendation from "@/src/query/hooks/useAIRecommendation";
import type {
  FoodImpactTone,
  FoodQualityTier,
  LocalizedFoodImpact,
  LocalizedRecommendationItem,
  LocalizedScenarioBadge,
  RecommendationPriority,
  ScenarioTone,
  ScoreBreakdown,
} from "@/src/utils/aiRecommendations";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import { safeTranslate } from "@/src/i18n/safeTranslate";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { resolveAdvisorContextNavigationTarget } from "@/src/utils/navigation/advisorContextTarget";
import { useProportionalScale, type WidgetGridSize } from "@/src/utils/scaling";
import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { memo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, Text, View } from "react-native";

interface AiRecommendationViewProps {
  date?: string;
  compact?: boolean;
  size?: WidgetGridSize;
}

const getScenarioToneClasses = (tone: ScenarioTone) => {
  switch (tone) {
    case "critical":
      return {
        container:
          "border-rose-300 bg-rose-50 dark:border-rose-800/70 dark:bg-rose-950/50",
        text: "text-rose-800 dark:text-rose-200",
        icon: "#E11D48",
        iconName: "alert-circle" as const,
      };
    case "warning":
      return {
        container:
          "border-amber-300 bg-amber-50 dark:border-amber-800/70 dark:bg-amber-950/50",
        text: "text-amber-900 dark:text-amber-200",
        icon: "#D97706",
        iconName: "warning-outline" as const,
      };
    case "positive":
      return {
        container:
          "border-emerald-300 bg-emerald-50 dark:border-emerald-800/70 dark:bg-emerald-950/50",
        text: "text-emerald-900 dark:text-emerald-200",
        icon: "#059669",
        iconName: "checkmark-circle-outline" as const,
      };
    default:
      return {
        container:
          "border-sky-200 bg-sky-50 dark:border-sky-800/60 dark:bg-sky-950/40",
        text: "text-sky-900 dark:text-sky-200",
        icon: "#0284C7",
        iconName: "information-circle-outline" as const,
      };
  }
};

const getPriorityClasses = (priority: RecommendationPriority) => {
  switch (priority) {
    case "high":
      return {
        card: "border-rose-200 bg-white dark:border-rose-900/50 dark:bg-zinc-900",
        badge: "bg-rose-100 dark:bg-rose-950/70",
        badgeText: "text-rose-800 dark:text-rose-300",
        accent: "#E11D48",
      };
    case "medium":
      return {
        card: "border-amber-200 bg-white dark:border-amber-900/50 dark:bg-zinc-900",
        badge: "bg-amber-100 dark:bg-amber-950/70",
        badgeText: "text-amber-800 dark:text-amber-300",
        accent: "#D97706",
      };
    default:
      return {
        card: "border-emerald-200 bg-white dark:border-emerald-900/50 dark:bg-zinc-900",
        badge: "bg-emerald-100 dark:bg-emerald-950/70",
        badgeText: "text-emerald-800 dark:text-emerald-300",
        accent: "#059669",
      };
  }
};

const getFoodTierStyle = (tier: FoodQualityTier) => {
  switch (tier) {
    case "whole_nutrient_dense":
      return {
        badge: "bg-emerald-100 dark:bg-emerald-950/70",
        text: "text-emerald-800 dark:text-emerald-300",
      };
    case "ultra_processed_limit":
      return {
        badge: "bg-rose-100 dark:bg-rose-950/70",
        text: "text-rose-800 dark:text-rose-300",
      };
    case "processed_caution":
      return {
        badge: "bg-amber-100 dark:bg-amber-950/70",
        text: "text-amber-800 dark:text-amber-300",
      };
    case "context_dependent":
      return {
        badge: "bg-sky-100 dark:bg-sky-950/70",
        text: "text-sky-800 dark:text-sky-300",
      };
    case "unverified":
      return {
        badge: "bg-slate-200 dark:bg-zinc-800",
        text: "text-slate-700 dark:text-slate-300",
      };
    case "supplement":
      return {
        badge: "bg-indigo-100 dark:bg-indigo-950/70",
        text: "text-indigo-800 dark:text-indigo-300",
      };
    default:
      return {
        badge: "bg-gray-200 dark:bg-zinc-800",
        text: "text-gray-800 dark:text-gray-200",
      };
  }
};

const getFoodImpactStyle = (tone: FoodImpactTone) => {
  switch (tone) {
    case "positive":
      return {
        badge: "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-800/60",
        text: "text-emerald-800 dark:text-emerald-300",
        icon: "sparkles" as const,
        color: "#059669",
      };
    case "caution":
      return {
        badge: "bg-rose-50 border-rose-200 dark:bg-rose-950/40 dark:border-rose-800/60",
        text: "text-rose-800 dark:text-rose-300",
        icon: "alert-circle-outline" as const,
        color: "#E11D48",
      };
    default:
      return {
        badge: "bg-gray-50 border-gray-200 dark:bg-zinc-800/80 dark:border-zinc-700",
        text: "text-gray-700 dark:text-gray-300",
        icon: "remove-circle-outline" as const,
        color: "#6B7280",
      };
  }
};

const getBarColorClass = (value: number) => {
  if (value >= 7.5) return "bg-emerald-500 dark:bg-emerald-400";
  if (value >= 5) return "bg-amber-500 dark:bg-amber-400";
  return "bg-rose-500 dark:bg-rose-400";
};

const ScenarioPill = ({
  badge,
  onPress,
  isRtl = false,
  tapHint,
}: {
  badge: LocalizedScenarioBadge;
  onPress?: () => void;
  isRtl?: boolean;
  tapHint?: string;
}) => {
  const tone = getScenarioToneClasses(badge.tone);
  const chevron = isRtl ? "chevron-back" : "chevron-forward";

  if (!onPress) {
    return (
      <View
        className={`flex-row items-center gap-1.5 rounded-lg border px-2.5 py-1 ${tone.container}`}
      >
        <Ionicons name={tone.iconName} size={13} color={tone.icon} />
        <Text className={`text-xs font-semibold ${tone.text}`}>{badge.title}</Text>
      </View>
    );
  }

  return (
    <Pressable
      testID={`ai-scenario-pill-${badge.id}`}
      accessibilityRole="button"
      accessibilityLabel={badge.title}
      accessibilityHint={tapHint}
      onPress={onPress}
      className={`flex-row items-center gap-1.5 rounded-lg border px-2.5 py-1.5 active:opacity-75 ${tone.container}`}
    >
      <Ionicons name={tone.iconName} size={13} color={tone.icon} />
      <Text className={`text-xs font-semibold ${tone.text}`}>{badge.title}</Text>
      <Ionicons name={chevron} size={12} color={tone.icon} />
    </Pressable>
  );
};

const PillarRow = ({
  label,
  value,
  outOfTenText,
}: {
  label: string;
  value: number | null;
  outOfTenText: string;
}) => {
  const hasValue = typeof value === "number";
  const pct = hasValue
    ? Math.max(4, Math.min(100, Math.round((value / 10) * 100)))
    : 0;
  return (
    <View className="gap-1.5">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="flex-1 text-xs font-semibold text-gray-800 dark:text-gray-200">
          {label}
        </Text>
        <Text
          style={hasValue ? { fontVariant: ["tabular-nums"] } : undefined}
          className={
            hasValue
              ? "text-xs font-extrabold text-gray-900 dark:text-white"
              : "text-xs font-semibold text-gray-500 dark:text-gray-400"
          }
        >
          {outOfTenText}
        </Text>
      </View>
      <View className="h-2 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-zinc-800">
        {hasValue ? (
          <View
            style={{ width: `${pct}%` }}
            className={`h-full rounded-full ${getBarColorClass(value)}`}
          />
        ) : null}
      </View>
    </View>
  );
};

const RecommendationCard = ({ item }: { item: LocalizedRecommendationItem }) => {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === "rtl";
  const style = getPriorityClasses(item.priority);
  const sourceText = `${t("aiRecommendation.ui.sourceLabel")}: ${item.evidenceSource}`;

  return (
    <View
      testID={`ai-rec-card-${item.id}`}
      className={`gap-2 rounded-2xl border p-3.5 ${style.card}`}
    >
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <View className={`rounded-md px-2 py-0.5 ${style.badge}`}>
          <Text className={`text-[11px] font-bold ${style.badgeText}`}>
            {safeTranslate(
              t,
              `aiRecommendation.priorities.${item.priority}`,
              undefined,
              { language: i18n.language },
            )}
          </Text>
        </View>
        <Text className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
          {sourceText}
        </Text>
      </View>

      <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
        {item.title}
      </Text>
      <Text className="text-xs leading-5 text-gray-700 dark:text-gray-300">
        {item.body}
      </Text>

      <View className="mt-0.5 flex-row items-start gap-2 rounded-xl bg-gray-50 p-2.5 dark:bg-zinc-800/80">
        <Ionicons
          name={isRtl ? "arrow-back-circle" : "arrow-forward-circle"}
          size={16}
          color={style.accent}
          style={{ marginTop: 1 }}
        />
        <View className="flex-1 gap-0.5">
          <Text className="text-[11px] font-bold text-gray-600 dark:text-gray-400">
            {t("aiRecommendation.ui.actionLabel")}
          </Text>
          <Text className="text-xs font-semibold leading-4 text-gray-900 dark:text-gray-100">
            {item.actionTip}
          </Text>
        </View>
      </View>
    </View>
  );
};

const FoodImpactCard = ({ item }: { item: LocalizedFoodImpact }) => {
  const { t, i18n } = useTranslation();
  const tierStyle = getFoodTierStyle(item.qualityTier);
  const impactStyle = getFoodImpactStyle(item.impactTone);
  const lang = i18n.language;
  const sequencePrefix =
    typeof item.mealSequenceIndex === "number"
      ? `${safeTranslate(t, "aiRecommendation.ui.mealSequenceBadge", { index: item.mealSequenceIndex }, { language: lang })}${item.timestampLocal ? ` (${item.timestampLocal})` : ""} · `
      : "";
  const mealTimeLabel = safeTranslate(
    t,
    `aiRecommendation.mealTimes.${item.mealTime || "unknown"}`,
    undefined,
    { language: lang },
  );
  const macroMetaText = `${sequencePrefix}${mealTimeLabel} · ${item.calories} ${t("aiRecommendation.ui.kcalUnit")} · ${item.protein}${t("aiRecommendation.ui.gramsUnit")} ${t("aiRecommendation.ui.proteinLabel")}`;

  // Two-signal UI rendering & strict badge suppression (Phase 4):
  // Never merge general FAO/WHO/NOVA citations into an item-level verified badge.
  const effectiveOrigin = item.preparationOrigin ?? null;
  const rawRecordGrounding =
    item.recordGroundingStatus ??
    (item.groundingStatus === "verified"
      ? "verified_item"
      : item.groundingStatus === "unverified"
        ? "unverified_item"
        : item.groundingStatus);
  const mustSuppressVerified =
    item.suppressVerifiedBadge === true ||
    item.matchConfidence === "low" ||
    item.lookupStatus === "unverified_lookup" ||
    rawRecordGrounding === "needs_ingredient_check" ||
    rawRecordGrounding === "unverified_item" ||
    rawRecordGrounding === "low_confidence" ||
    (item.ingredientCompleteness === "missing" &&
      (effectiveOrigin === "commercial_standard" ||
        effectiveOrigin === "unknown_origin"));
  const displayedGrounding =
    mustSuppressVerified &&
    rawRecordGrounding === "verified_item"
      ? item.ingredientCompleteness === "missing"
        ? "needs_ingredient_check"
        : "unverified_item"
      : rawRecordGrounding;
  const isVerifiedBadgeAllowed =
    !mustSuppressVerified &&
    displayedGrounding === "verified_item";
  const groundingBadgeClasses = isVerifiedBadgeAllowed
    ? "border-emerald-200 bg-emerald-50 dark:border-emerald-800/60 dark:bg-emerald-950/40"
    : displayedGrounding === "needs_ingredient_check" ||
        displayedGrounding === "low_confidence"
      ? "border-amber-200 bg-amber-50 dark:border-amber-800/60 dark:bg-amber-950/40"
      : "border-slate-200 bg-slate-100 dark:border-zinc-700 dark:bg-zinc-800";
  const groundingTextClasses = isVerifiedBadgeAllowed
    ? "text-emerald-800 dark:text-emerald-200"
    : displayedGrounding === "needs_ingredient_check" ||
        displayedGrounding === "low_confidence"
      ? "text-amber-900 dark:text-amber-200"
      : "text-slate-700 dark:text-slate-300";

  const originLabel = effectiveOrigin
    ? safeTranslate(
        t,
        `aiRecommendation.ui.preparationOriginLabels.${effectiveOrigin}`,
        undefined,
        { language: lang },
      )
    : null;
  const groundingLabel = displayedGrounding
    ? safeTranslate(
        t,
        `aiRecommendation.ui.groundingStatusLabels.${displayedGrounding}`,
        undefined,
        { language: lang },
      )
    : null;
  const originBadgeText = originLabel
    ? `${safeTranslate(t, "aiRecommendation.ui.originLabel", undefined, { language: lang })}: ${originLabel}`
    : null;
  const groundingBadgeText = groundingLabel
    ? `${safeTranslate(t, "aiRecommendation.ui.groundingLabel", undefined, { language: lang })}: ${groundingLabel}`
    : null;
  const referenceText =
    item.referenceCitation ??
    item.lookupSource ??
    safeTranslate(t, "aiRecommendation.ui.unverifiedSourceLabel", undefined, {
      language: lang,
    });

  return (
    <View
      testID={`ai-food-impact-${item.id}`}
      className="gap-2 rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1 gap-0.5">
          <Text className="text-sm font-bold text-gray-950 dark:text-white">
            {item.name}
          </Text>
          <Text className="text-[11px] font-semibold text-gray-500 dark:text-gray-400">
            {macroMetaText}
          </Text>
        </View>

        <View className={`rounded-md px-2 py-0.5 ${tierStyle.badge}`}>
          <Text className={`text-[11px] font-bold ${tierStyle.text}`}>
            {safeTranslate(
              t,
              `aiRecommendation.tiers.${item.qualityTier}`,
              undefined,
              { language: lang },
            )}
          </Text>
        </View>
      </View>

      {item.lookupSource ||
      item.referenceCitation ||
      item.novaGroup !== null ||
      item.lookupStatus === "unverified_lookup" ||
      originLabel ||
      groundingLabel ? (
        <View className="gap-1">
          <View className="flex-row flex-wrap items-center gap-1.5">
            {item.novaGroup !== null ? (
              <View className="rounded-md border border-gray-200 bg-gray-50 px-2 py-0.5 dark:border-zinc-700 dark:bg-zinc-800">
                <Text className="text-[10px] font-bold text-gray-700 dark:text-gray-300">
                  {safeTranslate(
                    t,
                    "aiRecommendation.ui.novaGroupLabel",
                    { group: item.novaGroup },
                    { language: lang },
                  )}
                </Text>
              </View>
            ) : null}
            {originBadgeText ? (
              <View
                testID={`ai-food-origin-${item.id}`}
                className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 dark:border-indigo-800/60 dark:bg-indigo-950/40"
              >
                <Text className="text-[10px] font-bold text-indigo-800 dark:text-indigo-200">
                  {originBadgeText}
                </Text>
              </View>
            ) : null}
            {groundingBadgeText ? (
              <View
                testID={`ai-food-grounding-${item.id}`}
                className={`rounded-md border px-2 py-0.5 ${groundingBadgeClasses}`}
              >
                <Text className={`text-[10px] font-bold ${groundingTextClasses}`}>
                  {groundingBadgeText}
                </Text>
              </View>
            ) : null}
          </View>
          <Text className="text-[10px] font-medium text-gray-500 dark:text-gray-400">
            {referenceText}
          </Text>
        </View>
      ) : null}

      {item.positiveHighlights.length > 0 ? (
        <View className="gap-1">
          <Text className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
            {t("aiRecommendation.ui.positiveHighlightsTitle")}
          </Text>
          <View className="flex-row flex-wrap gap-1.5">
            {item.positiveHighlights.map((note, idx) => (
              <View
                key={`${item.id}-pos-${idx}`}
                className="rounded-md bg-emerald-50 px-2 py-1 dark:bg-emerald-950/40"
              >
                <Text className="text-[11px] text-emerald-800 dark:text-emerald-200">
                  {note}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {item.cookingAndNutrientNotes.length > 0 ? (
        <View className="gap-1">
          <Text className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
            {t("aiRecommendation.ui.cookingNotesTitle")}
          </Text>
          <View className="flex-row flex-wrap gap-1.5">
            {item.cookingAndNutrientNotes.map((note, idx) => (
              <View
                key={`${item.id}-cook-${idx}`}
                className="rounded-md bg-amber-50 px-2 py-1 dark:bg-amber-950/40"
              >
                <Text className="text-[11px] text-amber-900 dark:text-amber-200">
                  {note}
                </Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {item.positiveHighlights.length === 0 &&
      item.cookingAndNutrientNotes.length === 0 &&
      item.qualityReasons.length > 0 ? (
        <View className="flex-row flex-wrap gap-1.5">
          {item.qualityReasons.map((reason, idx) => (
            <View
              key={`${item.id}-r-${idx}`}
              className="rounded-md bg-gray-100 px-2 py-1 dark:bg-zinc-800"
            >
              <Text className="text-[11px] text-gray-700 dark:text-gray-300">
                {reason}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View
        className={`flex-row items-start gap-2 rounded-xl border p-2.5 ${impactStyle.badge}`}
      >
        <Ionicons
          name={impactStyle.icon}
          size={15}
          color={impactStyle.color}
          style={{ marginTop: 1 }}
        />
        <View className="flex-1 gap-0.5">
          <Text className={`text-[11px] font-bold ${impactStyle.text}`}>
            {safeTranslate(
              t,
              `aiRecommendation.impactTones.${item.impactTone}`,
              undefined,
              { language: lang },
            )}
          </Text>
          <Text className="text-xs leading-4 text-gray-800 dark:text-gray-200">
            {item.personalImpact}
          </Text>
        </View>
      </View>
    </View>
  );
};

const AiRecommendationView = memo(function AiRecommendationView({
  date,
  compact = false,
  size = "full",
}: AiRecommendationViewProps) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === "rtl";
  const systemTier = useNutritionSystemStore((s) => s.state.systemTier);
  const { responsiveSize, gridDefaultSize } = useProportionalScale();
  const { recommendation, effectiveDate, isLoading, isFetching, isError, refetch } =
    useAIRecommendation({ date });

  const handleOpenContextBadgeSource = useCallback(
    (badgeId: string) => {
      const target = resolveAdvisorContextNavigationTarget({
        badgeId,
        effectiveDate,
        systemTier,
        caffeineMg: recommendation?.targetsSnapshot.caffeineMg,
        caffeineLimitMg: recommendation?.targetsSnapshot.caffeineLimitMg,
      });
      router.push({
        pathname: target.pathname,
        params: target.params,
      } as Href);
    },
    [
      effectiveDate,
      recommendation?.targetsSnapshot.caffeineLimitMg,
      recommendation?.targetsSnapshot.caffeineMg,
      systemTier,
    ],
  );

  const chevronName = i18n.dir() === "rtl" ? "chevron-back" : "chevron-forward";

  const heroScoreSize = Math.round(
    gridDefaultSize(compact ? 42 : 56, size, { min: 36, max: 64 }),
  );
  const heroTitleSize = Math.round(
    responsiveSize(compact ? 15 : 18, { min: 14, max: 22 }),
  );

  if (isLoading && !recommendation) {
    return (
      <View
        testID="ai-recommendation-loading"
        className="items-center justify-center gap-3 rounded-2xl border border-gray-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <ActivityIndicator size="large" color="#059669" />
        <Text className="text-center text-sm font-semibold text-gray-700 dark:text-gray-300">
          {t("aiRecommendation.ui.loadingState")}
        </Text>
      </View>
    );
  }

  if (isError || !recommendation) {
    return (
      <View
        testID="ai-recommendation-error"
        className="items-center gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-5 dark:border-rose-900/50 dark:bg-rose-950/30"
      >
        <Ionicons name="alert-circle-outline" size={28} color="#E11D48" />
        <Text className="text-center text-sm font-semibold text-rose-900 dark:text-rose-200">
          {t("aiRecommendation.ui.errorState")}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => void refetch()}
          className="rounded-xl bg-rose-600 px-4 py-2 active:opacity-85"
        >
          <Text className="text-xs font-bold text-white">
            {t("aiRecommendation.ui.refreshButton")}
          </Text>
        </Pressable>
      </View>
    );
  }

  const scoreValue = recommendation.scoreBreakdown.overall;
  const hasScore = typeof scoreValue === "number";
  const evaluationScope =
    recommendation.evaluationScope ??
    recommendation.dailyContext?.evaluationScope ??
    (recommendation.dailyContext?.loggedMealsCount === 0
      ? "day_plan"
      : "partial_day");
  const isDayPlan = evaluationScope === "day_plan";
  const isEarlyDayFocus = Boolean(
    recommendation.dailyContext?.suppressDayVerdict ||
      evaluationScope === "partial_day",
  );
  const nonMealScenarioKey = recommendation.activeScenarios.some(
    (s) => s.id === "water_only_day",
  )
    ? "waterOnly"
    : recommendation.activeScenarios.some((s) => s.id === "supplements_only_day")
      ? "supplementsOnly"
      : recommendation.activeScenarios.some((s) => s.id === "recovery_only_day")
        ? "recoveryOnly"
        : recommendation.activeScenarios.some((s) => s.id === "non_meal_partial_day")
          ? "nonMealPartial"
          : null;
  const hasNonMealState = !hasScore && nonMealScenarioKey !== null;

  if (compact) {
    return (
      <Pressable
        testID="ai-recommendation-compact-widget"
        accessibilityRole="button"
        accessibilityLabel={t("aiRecommendation.title")}
        onPress={() =>
          router.push({
            pathname: "/(auth)/(tabs)/(home)/aiRecommendation",
            params: { startDate: effectiveDate, endDate: effectiveDate },
          })
        }
        className="gap-2.5 rounded-2xl border border-emerald-200 bg-white p-3.5 active:opacity-90 dark:border-emerald-900/50 dark:bg-zinc-900"
      >
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-1 flex-row items-center gap-2.5">
            <View
              style={{ width: heroScoreSize, height: heroScoreSize }}
              className={`items-center justify-center rounded-2xl ${
                hasScore
                  ? "bg-emerald-600 dark:bg-emerald-500"
                  : hasNonMealState
                    ? "bg-sky-100 dark:bg-sky-950/70"
                    : isDayPlan
                      ? "bg-emerald-100 dark:bg-emerald-950/70"
                      : "bg-sky-100 dark:bg-sky-950/70"
              }`}
            >
              <Text
                style={hasScore ? { fontVariant: ["tabular-nums"] } : undefined}
                className={`text-center font-black ${
                  hasScore
                    ? "text-sm text-white"
                    : hasNonMealState
                      ? "px-1 text-[10px] text-sky-800 dark:text-sky-200"
                      : isDayPlan
                        ? "px-1 text-[10px] text-emerald-800 dark:text-emerald-200"
                        : "px-1 text-[10px] text-sky-800 dark:text-sky-200"
                }`}
              >
                {hasScore
                  ? t("aiRecommendation.homeCard.scoreLabel", {
                      score: scoreValue,
                    })
                  : hasNonMealState
                    ? t(`aiRecommendation.ui.${nonMealScenarioKey}Short`)
                    : isDayPlan
                      ? t("aiRecommendation.ui.dayPlanScoreShort")
                      : isEarlyDayFocus
                        ? t("aiRecommendation.ui.earlyDayScoreShort")
                        : t("aiRecommendation.ui.noScoreShort")}
              </Text>
            </View>
            <View className="flex-1 gap-0.5">
              <Text
                style={{ fontSize: heroTitleSize }}
                className="font-extrabold text-gray-950 dark:text-white"
              >
                {t("aiRecommendation.title")}
              </Text>
              <Text className="text-xs font-medium text-gray-600 dark:text-gray-400">
                {t("aiRecommendation.homeCard.inputsActive", {
                  count: recommendation.inputsActiveCount,
                })}
              </Text>
            </View>
          </View>

          <View className="flex-row items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 dark:bg-emerald-950/60">
            <Text className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
              {t("aiRecommendation.homeCard.openCta")}
            </Text>
            <Ionicons name={chevronName} size={13} color="#059669" />
          </View>
        </View>

        <View className="flex-row flex-wrap gap-1.5">
          {recommendation.activeScenarios.slice(0, 3).map((badge) => (
            <ScenarioPill key={badge.id} badge={badge} />
          ))}
        </View>

        <Text
          numberOfLines={2}
          className="text-xs leading-5 text-gray-700 dark:text-gray-300"
        >
          {recommendation.suggestions}
        </Text>
      </Pressable>
    );
  }

  const { scoreBreakdown, targetsSnapshot, foodQualitySummary } = recommendation;
  const freeSugarText = `${foodQualitySummary.freeSugarPctOfEnergy}%`;
  const satFatText = `${foodQualitySummary.satFatPctOfEnergy}%`;
  const pillarRows: { key: keyof Omit<ScoreBreakdown, "overall">; label: string }[] =
    [
      { key: "macroAlignment", label: t("aiRecommendation.pillars.macroAlignment") },
      { key: "foodQuality", label: t("aiRecommendation.pillars.foodQuality") },
      { key: "hydration", label: t("aiRecommendation.pillars.hydration") },
      { key: "micronutrients", label: t("aiRecommendation.pillars.micronutrients") },
      {
        key: "recoveryAndTiming",
        label: t("aiRecommendation.pillars.recoveryAndTiming"),
      },
    ];

  const targetsConfigured =
    recommendation.dailyContext?.targetsConfigured !== false;
  const targetTiles = [
    {
      id: "calories",
      label: t("aiRecommendation.ui.caloriesLabel"),
      value: targetsConfigured
        ? `${targetsSnapshot.caloriesConsumed} / ${targetsSnapshot.caloriesTarget} ${t("aiRecommendation.ui.kcalUnit")}`
        : `${targetsSnapshot.caloriesConsumed} ${t("aiRecommendation.ui.kcalUnit")}`,
    },
    {
      id: "protein",
      label: t("aiRecommendation.ui.proteinLabel"),
      value: targetsConfigured
        ? `${targetsSnapshot.proteinConsumed} / ${targetsSnapshot.proteinTarget} ${t("aiRecommendation.ui.gramsUnit")}`
        : `${targetsSnapshot.proteinConsumed} ${t("aiRecommendation.ui.gramsUnit")}`,
    },
    {
      id: "carbs",
      label: t("aiRecommendation.ui.carbsLabel"),
      value: targetsConfigured
        ? `${targetsSnapshot.carbsConsumed} / ${targetsSnapshot.carbsTarget} ${t("aiRecommendation.ui.gramsUnit")}`
        : `${targetsSnapshot.carbsConsumed} ${t("aiRecommendation.ui.gramsUnit")}`,
    },
    {
      id: "fat",
      label: t("aiRecommendation.ui.fatLabel"),
      value: targetsConfigured
        ? `${targetsSnapshot.fatConsumed} / ${targetsSnapshot.fatTarget} ${t("aiRecommendation.ui.gramsUnit")}`
        : `${targetsSnapshot.fatConsumed} ${t("aiRecommendation.ui.gramsUnit")}`,
    },
    {
      id: "fiber",
      label: t("aiRecommendation.ui.fiberLabel"),
      value: targetsConfigured
        ? `${targetsSnapshot.fiberConsumed} / ${targetsSnapshot.fiberTarget} ${t("aiRecommendation.ui.gramsUnit")}`
        : `${targetsSnapshot.fiberConsumed} ${t("aiRecommendation.ui.gramsUnit")}`,
    },
    {
      id: "water",
      label: t("aiRecommendation.ui.waterLabel"),
      value: targetsConfigured
        ? `${targetsSnapshot.waterConsumedMl} / ${targetsSnapshot.waterTargetMl} ${t("aiRecommendation.ui.mlUnit")}`
        : `${targetsSnapshot.waterConsumedMl} ${t("aiRecommendation.ui.mlUnit")}`,
    },
    {
      id: "caffeine",
      label: t("aiRecommendation.ui.caffeineLabel"),
      value: `${targetsSnapshot.caffeineMg} / ${targetsSnapshot.caffeineLimitMg} ${t("aiRecommendation.ui.mgUnit")}`,
    },
  ];

  return (
    <View testID="ai-recommendation-report" className="gap-4">
      {/* 1. Health Score & Active Context Header */}
      <View
        className={`gap-3 rounded-2xl border bg-white p-4 dark:bg-zinc-900 ${
          hasScore
            ? "border-emerald-200 dark:border-emerald-900/50"
            : "border-gray-200 dark:border-zinc-800"
        }`}
      >
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-1 gap-1">
            <Text
              style={{ textAlign: i18n.dir() === "rtl" ? "right" : "left" }}
              className={`text-xs font-bold uppercase ${
                hasScore
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-gray-500 dark:text-gray-400"
              }`}
            >
              {hasNonMealState
                ? t(`aiRecommendation.ui.${nonMealScenarioKey}Label`)
                : isDayPlan
                  ? t("aiRecommendation.ui.dayPlanScoreLabel")
                  : isEarlyDayFocus
                    ? t("aiRecommendation.ui.earlyDayScoreLabel")
                    : t("aiRecommendation.ui.healthScoreLabel")}
            </Text>
            <Text
              testID="ai-recommendation-hero-title"
              style={{
                fontSize: heroTitleSize,
                textAlign: i18n.dir() === "rtl" ? "right" : "left",
                ...(hasScore ? { fontVariant: ["tabular-nums"] as const } : {}),
              }}
              className="self-start font-extrabold text-gray-950 dark:text-white"
            >
              {hasScore
                ? t("aiRecommendation.ui.scoreOutOfTen", { score: scoreValue })
                : hasNonMealState
                  ? t(`aiRecommendation.ui.${nonMealScenarioKey}Title`)
                  : isDayPlan
                    ? t("aiRecommendation.ui.dayPlanScoreTitle")
                    : isEarlyDayFocus
                      ? t("aiRecommendation.ui.earlyDayScoreTitle")
                      : t("aiRecommendation.ui.noScoreTitle")}
            </Text>
            <Text
              style={{ textAlign: i18n.dir() === "rtl" ? "right" : "left" }}
              className="text-xs font-medium text-gray-600 dark:text-gray-400"
            >
              {hasScore
                ? t("aiRecommendation.ui.inputsTracked", {
                    count: recommendation.inputsActiveCount,
                  })
                : hasNonMealState
                  ? t(`aiRecommendation.ui.${nonMealScenarioKey}Subtitle`)
                  : isDayPlan
                    ? t("aiRecommendation.ui.dayPlanScoreSubtitle", {
                        time:
                          recommendation.dailyContext.localTime ??
                          t("aiRecommendation.ui.timeUnverifiedBadge"),
                      })
                    : isEarlyDayFocus
                      ? t("aiRecommendation.ui.earlyDayScoreSubtitle", {
                          time:
                            recommendation.dailyContext.localTime ??
                            t("aiRecommendation.ui.timeUnverifiedBadge"),
                          count: recommendation.dailyContext.loggedMealsCount,
                        })
                      : t("aiRecommendation.ui.noScoreSubtitle")}
            </Text>
          </View>

          <View className="items-end gap-2">
            <View
              testID="ai-recommendation-score-badge"
              style={{ width: heroScoreSize, height: heroScoreSize }}
              className={`items-center justify-center rounded-2xl ${
                hasScore
                  ? "bg-emerald-600 dark:bg-emerald-500"
                  : hasNonMealState
                    ? "bg-sky-100 dark:bg-sky-950/70"
                    : isDayPlan
                      ? "bg-emerald-100 dark:bg-emerald-950/70"
                      : isEarlyDayFocus
                        ? "bg-sky-100 dark:bg-sky-950/70"
                        : "bg-gray-200 dark:bg-zinc-700"
              }`}
            >
              <Text
                style={hasScore ? { fontVariant: ["tabular-nums"] } : undefined}
                className={`${hasScore ? "text-lg font-black text-white" : hasNonMealState ? "px-1 text-center text-[10px] font-bold text-sky-800 dark:text-sky-200" : isDayPlan ? "px-1 text-center text-[10px] font-bold text-emerald-800 dark:text-emerald-200" : isEarlyDayFocus ? "px-1 text-center text-[10px] font-bold text-sky-800 dark:text-sky-200" : "text-lg font-black text-gray-600 dark:text-gray-300"}`}
              >
                {hasScore
                  ? scoreValue
                  : hasNonMealState
                    ? t(`aiRecommendation.ui.${nonMealScenarioKey}Short`)
                    : isDayPlan
                      ? t("aiRecommendation.ui.dayPlanScoreShort")
                      : isEarlyDayFocus
                        ? t("aiRecommendation.ui.earlyDayScoreShort")
                        : t("aiRecommendation.ui.noScoreShort")}
              </Text>
            </View>
            <Pressable
              testID="ai-recommendation-refresh"
              accessibilityRole="button"
              accessibilityLabel={t("aiRecommendation.ui.refreshButton")}
              onPress={() => void refetch()}
              className="flex-row items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1 active:opacity-80 dark:border-zinc-700 dark:bg-zinc-800"
            >
              <Ionicons
                name="refresh-outline"
                size={13}
                color={isFetching ? "#059669" : "#6B7280"}
              />
              <Text className="text-[11px] font-bold text-gray-700 dark:text-gray-300">
                {t("aiRecommendation.ui.refreshButton")}
              </Text>
            </Pressable>
          </View>
        </View>

        <FocusHighlight id="context_badges" borderRadius={12}>
          <View className="gap-1.5 border-t border-gray-100 pt-3 dark:border-zinc-800">
            <View className="gap-0.5">
              <Text className="text-xs font-bold text-gray-700 dark:text-gray-300">
                {t("aiRecommendation.ui.activeScenariosTitle")}
              </Text>
              <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                {t("aiRecommendation.ui.activeScenarioTapHint")}
              </Text>
            </View>
            <View className="flex-row flex-wrap gap-1.5">
              {!recommendation.diagnostics.timeBindingApplied ? (
                <Pressable
                  testID="ai-time-unverified-badge"
                  accessibilityRole="button"
                  accessibilityLabel={t("aiRecommendation.ui.timeUnverifiedBadge")}
                  accessibilityHint={t("aiRecommendation.ui.activeScenarioTapHint")}
                  onPress={() =>
                    handleOpenContextBadgeSource("ai-time-unverified-badge")
                  }
                  className="flex-row items-center gap-1 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1.5 active:opacity-75 dark:border-zinc-700 dark:bg-zinc-800"
                >
                  <Ionicons name="time-outline" size={13} color="#475569" />
                  <Text className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t("aiRecommendation.ui.timeUnverifiedBadge")}
                  </Text>
                  <Ionicons
                    name={isRtl ? "chevron-back" : "chevron-forward"}
                    size={12}
                    color="#475569"
                  />
                </Pressable>
              ) : null}
              {recommendation.dailyContext.timeBindingApplied &&
              recommendation.dailyContext.circadianSchedule &&
              recommendation.dailyContext.circadianSchedule.source !== "night_shift" ? (
                <Pressable
                  testID="ai-circadian-schedule-badge"
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    "aiRecommendation.scenarios.circadianScheduleBadge",
                    {
                      bedtime:
                        recommendation.dailyContext.circadianSchedule.bedLocalTime,
                      eveningStart:
                        recommendation.dailyContext.circadianSchedule
                          .eveningStartLocalTime,
                      tier: t(
                        `aiRecommendation.scenarios.circadianTier.${recommendation.dailyContext.circadianSchedule.tier}`,
                      ),
                    },
                  )}
                  accessibilityHint={t("aiRecommendation.ui.activeScenarioTapHint")}
                  onPress={() =>
                    handleOpenContextBadgeSource("ai-circadian-schedule-badge")
                  }
                  className="flex-row items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 active:opacity-75 dark:border-indigo-900 dark:bg-indigo-950/60"
                >
                  <Ionicons name="moon-outline" size={13} color="#4338CA" />
                  <Text className="text-xs font-semibold text-indigo-800 dark:text-indigo-200">
                    {t("aiRecommendation.scenarios.circadianScheduleBadge", {
                      bedtime: recommendation.dailyContext.circadianSchedule.bedLocalTime,
                      eveningStart:
                        recommendation.dailyContext.circadianSchedule.eveningStartLocalTime,
                      tier: t(
                        `aiRecommendation.scenarios.circadianTier.${recommendation.dailyContext.circadianSchedule.tier}`,
                      ),
                    })}
                  </Text>
                  <Ionicons
                    name={isRtl ? "chevron-back" : "chevron-forward"}
                    size={12}
                    color="#4338CA"
                  />
                </Pressable>
              ) : null}
              {recommendation.activeScenarios.map((badge) => (
                <ScenarioPill
                  key={badge.id}
                  badge={badge}
                  isRtl={isRtl}
                  tapHint={t("aiRecommendation.ui.activeScenarioTapHint")}
                  onPress={() => handleOpenContextBadgeSource(badge.id)}
                />
              ))}
            </View>
            {(recommendation.diagnostics.dataGapsSummary?.lookupFailureCount ?? 0) > 0 ? (
              <Text
                testID="ai-degraded-lookup-notice"
                className="mt-1 text-[11px] font-medium text-amber-800 dark:text-amber-300"
              >
                {t("aiRecommendation.ui.degradedLookupNotice")}
              </Text>
            ) : null}
          </View>
        </FocusHighlight>
      </View>

      {/* 2. Daily Overview & Top Priority */}
      <View className="gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <View className="flex-row items-center gap-2">
          <Ionicons name="sparkles" size={18} color="#059669" />
          <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
            {t("aiRecommendation.ui.overviewSummaryTitle")}
          </Text>
        </View>
        <Text className="text-xs leading-5 text-gray-700 dark:text-gray-300">
          {recommendation.comments}
        </Text>
        <View className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3 dark:border-emerald-800/60 dark:bg-emerald-950/35">
          <Text className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
            {t("aiRecommendation.ui.topPriorityLabel")}
          </Text>
          <Text className="mt-0.5 text-xs font-semibold leading-5 text-emerald-950 dark:text-emerald-100">
            {recommendation.suggestions}
          </Text>
        </View>
      </View>

      {/* 3. 5-Pillar Score Breakdown */}
      <FocusHighlight id="score_breakdown">
        <View className="gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <View className="gap-1">
            <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
              {t("aiRecommendation.ui.scoreBreakdownTitle")}
            </Text>
            {hasNonMealState ? (
              <Text className="text-[11px] leading-4 text-sky-800 dark:text-sky-300">
                {t("aiRecommendation.ui.pillarsPartialHint")}
              </Text>
            ) : null}
          </View>
          <View className="gap-2.5">
            {pillarRows.map((row) => {
              const pillarValue = scoreBreakdown[row.key];
              return (
                <PillarRow
                  key={row.key}
                  label={row.label}
                  value={pillarValue}
                  outOfTenText={
                    pillarValue === null
                      ? t("aiRecommendation.ui.noPillarData")
                      : t("aiRecommendation.ui.scoreOutOfTen", {
                          score: pillarValue,
                        })
                  }
                />
              );
            })}
          </View>
          {scoreBreakdown.micronutrients !== null ? (
            <Text className="text-[11px] leading-4 text-gray-500 dark:text-gray-400">
              {t("aiRecommendation.ui.microPillarTodayNote")}
            </Text>
          ) : null}
        </View>
      </FocusHighlight>

      {/* 4. Personal Targets vs Logged Intake */}
      <View className="gap-3 rounded-2xl border border-gray-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
          {t("aiRecommendation.ui.targetsOverviewTitle")}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {targetTiles.map((tile) => (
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

      {/* 5. Prioritized Actions */}
      <View className="gap-2.5">
        <Text className="px-0.5 text-sm font-extrabold text-gray-950 dark:text-white">
          {t("aiRecommendation.ui.recommendationsTitle")}
        </Text>
        {recommendation.recommendations.map((rec) => (
          <RecommendationCard key={rec.id} item={rec} />
        ))}
      </View>

      {/* 6. Food Quality & Personal Impact */}
      <View className="gap-2.5">
        <Text className="px-0.5 text-sm font-extrabold text-gray-950 dark:text-white">
          {t("aiRecommendation.ui.foodImpactTitle")}
        </Text>

        {foodQualitySummary.totalFoodItems > 0 ? (
          <>
            <View className="gap-2.5 rounded-2xl border border-gray-200 bg-white p-3.5 dark:border-zinc-800 dark:bg-zinc-900">
              <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                {t(
                  foodQualitySummary.unverifiedCaloriesPct > 0
                    ? "aiRecommendation.ui.foodQualitySplitWithUnverified"
                    : "aiRecommendation.ui.foodQualitySplit",
                  {
                    wholePct: foodQualitySummary.wholeCaloriesPct,
                    moderatePct: foodQualitySummary.moderateCaloriesPct,
                    processedPct: foodQualitySummary.processedCaloriesPct,
                    unverifiedPct: foodQualitySummary.unverifiedCaloriesPct,
                    count: foodQualitySummary.totalFoodItems,
                  },
                )}
              </Text>

              <View
                testID="ai-food-quality-bar"
                className="h-2.5 w-full flex-row overflow-hidden rounded-full bg-gray-200 dark:bg-zinc-800"
              >
                {foodQualitySummary.wholeCaloriesPct > 0 ? (
                  <View
                    style={{ width: `${foodQualitySummary.wholeCaloriesPct}%` }}
                    className="h-full bg-emerald-500"
                  />
                ) : null}
                {foodQualitySummary.moderateCaloriesPct > 0 ? (
                  <View
                    style={{ width: `${foodQualitySummary.moderateCaloriesPct}%` }}
                    className="h-full bg-amber-400"
                  />
                ) : null}
                {foodQualitySummary.processedCaloriesPct > 0 ? (
                  <View
                    style={{ width: `${foodQualitySummary.processedCaloriesPct}%` }}
                    className="h-full bg-rose-500"
                  />
                ) : null}
                {foodQualitySummary.unverifiedCaloriesPct > 0 ? (
                  <View
                    style={{ width: `${foodQualitySummary.unverifiedCaloriesPct}%` }}
                    className="h-full bg-slate-400"
                  />
                ) : null}
              </View>

              <View className="flex-row flex-wrap gap-x-3 gap-y-1">
                <View className="flex-row items-center gap-1.5">
                  <View className="h-2 w-2 rounded-full bg-emerald-500" />
                  <Text className="text-[11px] font-medium text-gray-600 dark:text-gray-400">
                    {t("aiRecommendation.ui.wholeSegmentLabel", {
                      pct: foodQualitySummary.wholeCaloriesPct,
                    })}
                  </Text>
                </View>
                <View className="flex-row items-center gap-1.5">
                  <View className="h-2 w-2 rounded-full bg-amber-400" />
                  <Text className="text-[11px] font-medium text-gray-600 dark:text-gray-400">
                    {t("aiRecommendation.ui.moderateSegmentLabel", {
                      pct: foodQualitySummary.moderateCaloriesPct,
                    })}
                  </Text>
                </View>
                <View className="flex-row items-center gap-1.5">
                  <View className="h-2 w-2 rounded-full bg-rose-500" />
                  <Text className="text-[11px] font-medium text-gray-600 dark:text-gray-400">
                    {t("aiRecommendation.ui.processedSegmentLabel", {
                      pct: foodQualitySummary.processedCaloriesPct,
                    })}
                  </Text>
                </View>
                {foodQualitySummary.unverifiedCaloriesPct > 0 ? (
                  <View className="flex-row items-center gap-1.5">
                    <View className="h-2 w-2 rounded-full bg-slate-400" />
                    <Text className="text-[11px] font-medium text-gray-600 dark:text-gray-400">
                      {t("aiRecommendation.ui.unverifiedSegmentLabel", {
                        pct: foodQualitySummary.unverifiedCaloriesPct,
                      })}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View className="flex-row flex-wrap gap-2">
                <View className="min-w-[30%] flex-1 rounded-lg bg-gray-50 p-2 dark:bg-zinc-800/80">
                  <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                    {t("aiRecommendation.ui.fiberDensityLabel")}
                  </Text>
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-xs font-bold text-gray-900 dark:text-white"
                  >
                    {t("aiRecommendation.ui.fiberDensityValue", {
                      value: foodQualitySummary.fiberPer1000Kcal,
                    })}
                  </Text>
                </View>
                <View className="min-w-[30%] flex-1 rounded-lg bg-gray-50 p-2 dark:bg-zinc-800/80">
                  <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                    {t("aiRecommendation.ui.freeSugarLabel")}
                  </Text>
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-xs font-bold text-gray-900 dark:text-white"
                  >
                    {freeSugarText}
                  </Text>
                </View>
                <View className="min-w-[30%] flex-1 rounded-lg bg-gray-50 p-2 dark:bg-zinc-800/80">
                  <Text className="text-[11px] text-gray-500 dark:text-gray-400">
                    {t("aiRecommendation.ui.satFatLabel")}
                  </Text>
                  <Text
                    style={{ fontVariant: ["tabular-nums"] }}
                    className="text-xs font-bold text-gray-900 dark:text-white"
                  >
                    {satFatText}
                  </Text>
                </View>
              </View>
            </View>

            {recommendation.foodImpacts.map((food, idx) => (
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
              {hasNonMealState
                ? t(`aiRecommendation.ui.${nonMealScenarioKey}NoFoodsTitle`)
                : t("aiRecommendation.ui.noFoodsTitle")}
            </Text>
            <Text className="text-xs leading-5 text-gray-600 dark:text-gray-400">
              {hasNonMealState
                ? t(`aiRecommendation.ui.${nonMealScenarioKey}NoFoodsBody`)
                : t("aiRecommendation.ui.noFoodsBody")}
            </Text>
            <Pressable
              testID="ai-recommendation-log-food-cta"
              accessibilityRole="button"
              onPress={() =>
                router.push({
                  pathname: "/(auth)/(tabs)/(home)/addMeal",
                  params: {
                    mealTime: "breakfast",
                    startDate: effectiveDate,
                    endDate: effectiveDate,
                  },
                })
              }
              className="mt-1 self-start rounded-xl bg-emerald-600 px-3.5 py-2 active:opacity-85"
            >
              <Text className="text-xs font-bold text-white">
                {t("aiRecommendation.ui.logMealCta")}
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {/* 6b. Live Meal Sync (optional, read-only) */}
      {recommendation.liveMealContext ? (
        <View
          testID="ai-recommendation-live-sync-strip"
          className="gap-1.5 rounded-2xl border border-emerald-200/70 bg-emerald-50/50 p-3 dark:border-emerald-900/50 dark:bg-emerald-950/30"
        >
          <View className="flex-row items-center justify-between gap-2">
            <Text className="text-xs font-extrabold text-emerald-950 dark:text-emerald-100">
              {t("aiRecommendation.liveSync.SYNC_TITLE")}
            </Text>
            <Text className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
              {[
                recommendation.liveMealContext.isDraft
                  ? t("aiRecommendation.liveSync.STATE_DRAFT")
                  : t("aiRecommendation.liveSync.STATE_SAVED"),
                t("aiRecommendation.liveSync.FRESHNESS_LABEL", {
                  version: recommendation.liveMealContext.snapshotVersion.slice(0, 6),
                }),
              ].join(" · ")}
            </Text>
          </View>
          <View className="flex-row flex-wrap items-center gap-1.5">
            {recommendation.liveMealContext.offDayMode ? (
              <View className="rounded-full bg-indigo-100 px-2 py-0.5 dark:bg-indigo-950/60">
                <Text className="text-[10px] font-bold text-indigo-800 dark:text-indigo-200">
                  {t("aiRecommendation.liveSync.OFF_DAY_TAG")}
                </Text>
              </View>
            ) : null}
            <View className="rounded-full bg-white px-2 py-0.5 dark:bg-zinc-800">
              <Text className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                {t("aiRecommendation.liveSync.BEVERAGE_SHARE", {
                  pct: recommendation.liveMealContext.beverageCalorieSharePct,
                })}
              </Text>
            </View>
            <View
              className={`rounded-full px-2 py-0.5 ${
                recommendation.liveMealContext.hydrationSummary.isOverflow
                  ? "bg-amber-100 dark:bg-amber-950/60"
                  : "bg-white dark:bg-zinc-800"
              }`}
            >
              <Text className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                {recommendation.liveMealContext.hydrationSummary.isOverflow
                  ? t("aiRecommendation.liveSync.HYDRATION_OVERFLOW", {
                      ml: recommendation.liveMealContext.hydrationSummary.totalMl,
                    })
                  : t("aiRecommendation.liveSync.HYDRATION_LINE", {
                      ml: recommendation.liveMealContext.hydrationSummary.totalMl,
                    })}
              </Text>
            </View>
            {recommendation.liveMealContext.weeklySmoothing.evaluatedDays > 0 ? (
              <View className="rounded-full bg-white px-2 py-0.5 dark:bg-zinc-800">
                <Text className="text-[10px] font-semibold text-slate-700 dark:text-slate-200">
                  {t("aiRecommendation.liveSync.WEEKLY_SMOOTHING", {
                    avg: recommendation.liveMealContext.weeklySmoothing
                      .rollingAverageKcal,
                  })}
                </Text>
              </View>
            ) : null}
            {recommendation.liveMealContext.isOverDailyGoal &&
            !recommendation.liveMealContext.offDayMode ? (
              <View className="rounded-full bg-amber-100 px-2 py-0.5 dark:bg-amber-950/60">
                <Text className="text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                  {t("aiRecommendation.liveSync.OVERAGE_NOTE", {
                    kcal: recommendation.liveMealContext.realOverageKcal,
                  })}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* 7. 14-Day History Insights */}
      <View className="gap-2 rounded-2xl border border-gray-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <View className="flex-row items-center gap-2">
          <Ionicons name="calendar-outline" size={17} color="#0284C7" />
          <Text className="text-sm font-extrabold text-gray-950 dark:text-white">
            {t("aiRecommendation.ui.historyTitle")}
          </Text>
        </View>
        <Text className="text-xs leading-5 text-gray-700 dark:text-gray-300">
          {recommendation.historySummary}
        </Text>
        {recommendation.historyInsights.repeatedFoods.length > 0 ? (
          <View className="gap-1 pt-1">
            <Text className="text-[11px] font-bold text-gray-500 dark:text-gray-400">
              {t("aiRecommendation.ui.historyRepeatedLabel")}
            </Text>
            <View className="flex-row flex-wrap gap-1.5">
              {recommendation.historyInsights.repeatedFoods.map((foodName, i) => (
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
    </View>
  );
});

export default AiRecommendationView;
