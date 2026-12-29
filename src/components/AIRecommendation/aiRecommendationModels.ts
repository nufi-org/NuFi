import type { TFunction } from "i18next";
import type { AIRecommendation } from "@/src/query/hooks/useAIRecommendation";
import type {
  AiCompactModel,
  AiFoodQualityModel,
  AiFoodQualitySegment,
  AiHeaderModel,
  AiLiveSyncChip,
  AiLiveSyncModel,
  AiTargetTile,
  ScoreToneContext,
} from "./aiRecommendationTypes";
import {
  resolveCompactBadgeStyle,
  resolveHeaderBadgeStyle,
  resolveHeaderCopy,
  resolveNonScoreShortText,
} from "./aiRecommendationTone";

type FoodQualitySummary = AIRecommendation["foodQualitySummary"];

interface FoodQualitySegmentSpec {
  id: string; pct: number;
  barClass: string; labelKey: string;
}

const buildFoodQualitySegment = (
  t: TFunction,
  { id, pct, barClass, labelKey }: FoodQualitySegmentSpec,
): AiFoodQualitySegment => ({
  id,
  pct,
  barClass,
  dotClass: barClass,
  label: t(labelKey, { pct }),
});

const buildFoodQualitySegments = (
  t: TFunction,
  fq: FoodQualitySummary,
): AiFoodQualitySegment[] => {
  const segments = [
    buildFoodQualitySegment(t, { id: "whole", pct: fq.wholeCaloriesPct, barClass: "bg-emerald-500", labelKey: "aiRecommendation.ui.wholeSegmentLabel" }),
    buildFoodQualitySegment(t, { id: "moderate", pct: fq.moderateCaloriesPct, barClass: "bg-amber-400", labelKey: "aiRecommendation.ui.moderateSegmentLabel" }),
    buildFoodQualitySegment(t, { id: "processed", pct: fq.processedCaloriesPct, barClass: "bg-rose-500", labelKey: "aiRecommendation.ui.processedSegmentLabel" }),
  ];
  if (fq.unverifiedCaloriesPct > 0) {
    segments.push(
      buildFoodQualitySegment(t, { id: "unverified", pct: fq.unverifiedCaloriesPct, barClass: "bg-slate-400", labelKey: "aiRecommendation.ui.unverifiedSegmentLabel" }),
    );
  }
  return segments;
};

const resolveFoodQualitySplitSummary = (t: TFunction, fq: FoodQualitySummary) =>
  t(
    fq.unverifiedCaloriesPct > 0
      ? "aiRecommendation.ui.foodQualitySplitWithUnverified"
      : "aiRecommendation.ui.foodQualitySplit",
    {
      wholePct: fq.wholeCaloriesPct,
      moderatePct: fq.moderateCaloriesPct,
      processedPct: fq.processedCaloriesPct,
      unverifiedPct: fq.unverifiedCaloriesPct,
      count: fq.totalFoodItems,
    },
  );

const resolveFoodQualityEmptyCopy = (t: TFunction, ctx: ScoreToneContext) => {
  if (!ctx.hasNonMealState) {
    return {
      emptyTitle: t("aiRecommendation.ui.noFoodsTitle"),
      emptyBody: t("aiRecommendation.ui.noFoodsBody"),
    };
  }
  return {
    emptyTitle: t(`aiRecommendation.ui.${ctx.nonMealScenarioKey}NoFoodsTitle`),
    emptyBody: t(`aiRecommendation.ui.${ctx.nonMealScenarioKey}NoFoodsBody`),
  };
};

export const buildFoodQualityModel = (
  t: TFunction,
  recommendation: AIRecommendation,
  ctx: ScoreToneContext,
): AiFoodQualityModel => {
  const fq = recommendation.foodQualitySummary;
  return {
    title: t("aiRecommendation.ui.foodImpactTitle"),
    hasFoods: fq.totalFoodItems > 0,
    splitSummary: resolveFoodQualitySplitSummary(t, fq),
    segments: buildFoodQualitySegments(t, fq),
    fiberDensityLabel: t("aiRecommendation.ui.fiberDensityLabel"),
    fiberDensityValue: t("aiRecommendation.ui.fiberDensityValue", { value: fq.fiberPer1000Kcal }),
    freeSugarLabel: t("aiRecommendation.ui.freeSugarLabel"),
    freeSugarValue: `${fq.freeSugarPctOfEnergy}%`,
    satFatLabel: t("aiRecommendation.ui.satFatLabel"),
    satFatValue: `${fq.satFatPctOfEnergy}%`,
    foodImpacts: recommendation.foodImpacts,
    ...resolveFoodQualityEmptyCopy(t, ctx),
    logMealCta: t("aiRecommendation.ui.logMealCta"),
  };
};

type LiveMealContext = NonNullable<AIRecommendation["liveMealContext"]>;

const buildLiveBaseChips = (t: TFunction, live: LiveMealContext): AiLiveSyncChip[] => {
  const chips: AiLiveSyncChip[] = [];
  if (live.offDayMode) {
    chips.push({
      id: "off-day",
      containerClass: "bg-indigo-100 dark:bg-indigo-950/60",
      textClass: "text-[10px] font-bold text-indigo-800 dark:text-indigo-200",
      text: t("aiRecommendation.liveSync.OFF_DAY_TAG"),
    });
  }
  chips.push({
    id: "beverage",
    containerClass: "bg-white dark:bg-zinc-800",
    textClass: "text-[10px] font-semibold text-slate-700 dark:text-slate-200",
    text: t("aiRecommendation.liveSync.BEVERAGE_SHARE", { pct: live.beverageCalorieSharePct }),
  });
  chips.push({
    id: "hydration",
    containerClass: live.hydrationSummary.isOverflow
      ? "bg-amber-100 dark:bg-amber-950/60"
      : "bg-white dark:bg-zinc-800",
    textClass: "text-[10px] font-semibold text-slate-700 dark:text-slate-200",
    text: live.hydrationSummary.isOverflow
      ? t("aiRecommendation.liveSync.HYDRATION_OVERFLOW", { ml: live.hydrationSummary.totalMl })
      : t("aiRecommendation.liveSync.HYDRATION_LINE", { ml: live.hydrationSummary.totalMl }),
  });
  return chips;
};

const appendLiveSecondaryChips = (
  t: TFunction,
  live: LiveMealContext,
  chips: AiLiveSyncChip[],
) => {
  if (live.weeklySmoothing.evaluatedDays > 0) {
    chips.push({
      id: "weekly-smoothing",
      containerClass: "bg-white dark:bg-zinc-800",
      textClass: "text-[10px] font-semibold text-slate-700 dark:text-slate-200",
      text: t("aiRecommendation.liveSync.WEEKLY_SMOOTHING", {
        avg: live.weeklySmoothing.rollingAverageKcal,
      }),
    });
  }
  if (live.isOverDailyGoal && !live.offDayMode) {
    chips.push({
      id: "overage",
      containerClass: "bg-amber-100 dark:bg-amber-950/60",
      textClass: "text-[10px] font-semibold text-amber-800 dark:text-amber-200",
      text: t("aiRecommendation.liveSync.OVERAGE_NOTE", { kcal: live.realOverageKcal }),
    });
  }
};

const buildLiveSyncMetaText = (t: TFunction, live: LiveMealContext) =>
  [
    live.isDraft
      ? t("aiRecommendation.liveSync.STATE_DRAFT")
      : t("aiRecommendation.liveSync.STATE_SAVED"),
    t("aiRecommendation.liveSync.FRESHNESS_LABEL", {
      version: live.snapshotVersion.slice(0, 6),
    }),
  ].join(" · ");

export const buildLiveSyncModel = (
  t: TFunction,
  recommendation: AIRecommendation,
): AiLiveSyncModel | null => {
  const live = recommendation.liveMealContext;
  if (!live) return null;
  const chips = buildLiveBaseChips(t, live);
  appendLiveSecondaryChips(t, live, chips);
  return {
    title: t("aiRecommendation.liveSync.SYNC_TITLE"),
    metaText: buildLiveSyncMetaText(t, live),
    chips,
  };
};

export const buildTargetTiles = (
  t: TFunction,
  recommendation: AIRecommendation,
  targetsConfigured: boolean,
): AiTargetTile[] => {
  const ts = recommendation.targetsSnapshot;
  const formatVal = (consumed: number, target: number, unitKey: string) =>
    targetsConfigured
      ? `${consumed} / ${target} ${t(unitKey)}`
      : `${consumed} ${t(unitKey)}`;
  return [
    { id: "calories", label: t("aiRecommendation.ui.caloriesLabel"), value: formatVal(ts.caloriesConsumed, ts.caloriesTarget, "aiRecommendation.ui.kcalUnit") },
    { id: "protein", label: t("aiRecommendation.ui.proteinLabel"), value: formatVal(ts.proteinConsumed, ts.proteinTarget, "aiRecommendation.ui.gramsUnit") },
    { id: "carbs", label: t("aiRecommendation.ui.carbsLabel"), value: formatVal(ts.carbsConsumed, ts.carbsTarget, "aiRecommendation.ui.gramsUnit") },
    { id: "fat", label: t("aiRecommendation.ui.fatLabel"), value: formatVal(ts.fatConsumed, ts.fatTarget, "aiRecommendation.ui.gramsUnit") },
    { id: "fiber", label: t("aiRecommendation.ui.fiberLabel"), value: formatVal(ts.fiberConsumed, ts.fiberTarget, "aiRecommendation.ui.gramsUnit") },
    { id: "water", label: t("aiRecommendation.ui.waterLabel"), value: formatVal(ts.waterConsumedMl, ts.waterTargetMl, "aiRecommendation.ui.mlUnit") },
    { id: "caffeine", label: t("aiRecommendation.ui.caffeineLabel"), value: `${ts.caffeineMg} / ${ts.caffeineLimitMg} ${t("aiRecommendation.ui.mgUnit")}` },
  ];
};

export const buildCompactModel = (params: {
  t: TFunction;
  heroScoreSize: number;
  heroTitleSize: number;
  chevronName: "chevron-back" | "chevron-forward";
  recommendation: AIRecommendation;
  ctx: ScoreToneContext;
}): AiCompactModel => {
  const { t, heroScoreSize, heroTitleSize, chevronName, recommendation, ctx } = params;
  const badgeStyle = resolveCompactBadgeStyle(ctx);
  return {
    accessibilityLabel: t("aiRecommendation.title"),
    heroScoreSize,
    heroTitleSize,
    hasScore: ctx.hasScore,
    scoreBadgeBgClass: badgeStyle.bgClass,
    scoreTextClass: badgeStyle.textClass,
    scoreText: ctx.hasScore
      ? t("aiRecommendation.homeCard.scoreLabel", { score: ctx.scoreValue })
      : resolveNonScoreShortText(t, ctx),
    title: t("aiRecommendation.title"),
    subtitle: t("aiRecommendation.homeCard.inputsActive", { count: recommendation.inputsActiveCount }),
    openCta: t("aiRecommendation.homeCard.openCta"),
    chevronName,
    topBadges: recommendation.activeScenarios.slice(0, 3),
    suggestion: recommendation.suggestions,
  };
};

const resolveCircadianBadgeLabel = (
  t: TFunction,
  recommendation: AIRecommendation,
): string | null => {
  const daily = recommendation.dailyContext;
  const schedule = daily.circadianSchedule;
  if (!daily.timeBindingApplied) return null;
  if (!schedule) return null;
  if (schedule.source === "night_shift") return null;
  return t("aiRecommendation.scenarios.circadianScheduleBadge", {
    bedtime: schedule.bedLocalTime,
    eveningStart: schedule.eveningStartLocalTime,
    tier: t(`aiRecommendation.scenarios.circadianTier.${schedule.tier}`),
  });
};

const resolveDegradedLookupNotice = (
  t: TFunction,
  recommendation: AIRecommendation,
): string | null => {
  const failureCount = recommendation.diagnostics.dataGapsSummary?.lookupFailureCount ?? 0;
  if (failureCount <= 0) return null;
  return t("aiRecommendation.ui.degradedLookupNotice");
};

export const buildHeaderModel = (params: {
  t: TFunction;
  isRtl: boolean;
  isFetching: boolean;
  heroScoreSize: number;
  heroTitleSize: number;
  chevronName: "chevron-back" | "chevron-forward";
  recommendation: AIRecommendation;
  ctx: ScoreToneContext;
}): AiHeaderModel => {
  const { t, isRtl, isFetching, heroScoreSize, heroTitleSize, chevronName, recommendation, ctx } = params;
  const copy = resolveHeaderCopy(t, recommendation, ctx);
  const badgeStyle = resolveHeaderBadgeStyle(ctx);

  return {
    isRtl,
    hasScore: ctx.hasScore,
    cardBorderClass: ctx.hasScore ? "border-emerald-200 dark:border-emerald-900/50" : "border-gray-200 dark:border-zinc-800",
    eyebrowClass: ctx.hasScore ? "text-emerald-700 dark:text-emerald-400" : "text-gray-500 dark:text-gray-400",
    eyebrowText: copy.eyebrowText,
    heroTitleSize,
    heroTitleText: copy.heroTitleText,
    subtitleText: copy.subtitleText,
    heroScoreSize,
    scoreBadgeBgClass: badgeStyle.bgClass,
    scoreTextClass: badgeStyle.textClass,
    scoreText: ctx.hasScore ? String(ctx.scoreValue) : resolveNonScoreShortText(t, ctx),
    refreshLabel: t("aiRecommendation.ui.refreshButton"),
    isFetching,
    activeScenariosTitle: t("aiRecommendation.ui.activeScenariosTitle"),
    tapHint: t("aiRecommendation.ui.activeScenarioTapHint"),
    chevronName,
    showTimeUnverifiedBadge: !recommendation.diagnostics.timeBindingApplied,
    timeUnverifiedLabel: t("aiRecommendation.ui.timeUnverifiedBadge"),
    circadianBadgeLabel: resolveCircadianBadgeLabel(t, recommendation),
    activeScenarios: recommendation.activeScenarios,
    degradedLookupNotice: resolveDegradedLookupNotice(t, recommendation),
  };
};
