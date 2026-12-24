import { useCallback, useMemo } from "react";
import { router, type Href } from "expo-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import useAIRecommendation from "@/src/query/hooks/useAIRecommendation";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type {
  LocalizedFoodImpact,
  LocalizedRecommendationItem,
  LocalizedScenarioBadge,
  ScoreBreakdown,
} from "@/src/utils/aiRecommendations";
import { resolveAdvisorContextNavigationTarget } from "@/src/utils/navigation/advisorContextTarget";
import { useProportionalScale, type WidgetGridSize } from "@/src/utils/scaling";

interface UseAiRecommendationStateProps {
  date?: string;
  compact?: boolean;
  size?: WidgetGridSize;
}

type RecommendationData = NonNullable<
  ReturnType<typeof useAIRecommendation>["recommendation"]
>;

type NonMealKey =
  | "waterOnly"
  | "supplementsOnly"
  | "recoveryOnly"
  | "nonMealPartial";

export interface AiStatusModel {
  kind: "loading" | "error" | "ready";
  loadingLabel: string;
  errorLabel: string;
  retryLabel: string;
}

export interface AiCompactModel {
  accessibilityLabel: string;
  heroScoreSize: number;
  heroTitleSize: number;
  hasScore: boolean;
  scoreBadgeBgClass: string;
  scoreTextClass: string;
  scoreText: string;
  title: string;
  subtitle: string;
  openCta: string;
  chevronName: "chevron-back" | "chevron-forward";
  topBadges: LocalizedScenarioBadge[];
  suggestion: string;
}

export interface AiHeaderModel {
  isRtl: boolean;
  hasScore: boolean;
  cardBorderClass: string;
  eyebrowClass: string;
  eyebrowText: string;
  heroTitleSize: number;
  heroTitleText: string;
  subtitleText: string;
  heroScoreSize: number;
  scoreBadgeBgClass: string;
  scoreTextClass: string;
  scoreText: string;
  refreshLabel: string;
  isFetching: boolean;
  activeScenariosTitle: string;
  tapHint: string;
  chevronName: "chevron-back" | "chevron-forward";
  showTimeUnverifiedBadge: boolean;
  timeUnverifiedLabel: string;
  circadianBadgeLabel: string | null;
  activeScenarios: LocalizedScenarioBadge[];
  degradedLookupNotice: string | null;
}

export interface AiOverviewModel {
  title: string;
  comments: string;
  topPriorityLabel: string;
  suggestions: string;
}

export interface AiPillarDisplayRow {
  key: keyof Omit<ScoreBreakdown, "overall">;
  label: string;
  value: number | null;
  outOfTenText: string;
}

export interface AiPillarsModel {
  title: string;
  partialHint: string | null;
  rows: AiPillarDisplayRow[];
  microNote: string | null;
}

export interface AiTargetTile {
  id: string;
  label: string;
  value: string;
}

export interface AiTargetsModel {
  title: string;
  tiles: AiTargetTile[];
}

export interface AiRecommendationsModel {
  title: string;
  items: LocalizedRecommendationItem[];
}

export interface AiFoodQualitySegment {
  id: string;
  pct: number;
  barClass: string;
  dotClass: string;
  label: string;
}

export interface AiFoodQualityModel {
  title: string;
  hasFoods: boolean;
  splitSummary: string;
  segments: AiFoodQualitySegment[];
  fiberDensityLabel: string;
  fiberDensityValue: string;
  freeSugarLabel: string;
  freeSugarValue: string;
  satFatLabel: string;
  satFatValue: string;
  foodImpacts: LocalizedFoodImpact[];
  emptyTitle: string;
  emptyBody: string;
  logMealCta: string;
}

export interface AiLiveSyncChip {
  id: string;
  containerClass: string;
  textClass: string;
  text: string;
}

export interface AiLiveSyncModel {
  title: string;
  metaText: string;
  chips: AiLiveSyncChip[];
}

export interface AiHistoryModel {
  title: string;
  summary: string;
  repeatedLabel: string;
  repeatedFoods: string[];
}

export interface AiActionsModel {
  onRefetch: () => void;
  onOpenCompact: () => void;
  onOpenLogMeal: () => void;
  onOpenContextBadge: (badgeId: string) => void;
}

interface ScoreToneContext {
  hasScore: boolean;
  scoreValue: number | null;
  hasNonMealState: boolean;
  nonMealScenarioKey: NonMealKey | null;
  isDayPlan: boolean;
  isEarlyDayFocus: boolean;
}

const NON_MEAL_SCENARIO_MAP: { id: string; key: NonMealKey }[] = [
  { id: "water_only_day", key: "waterOnly" },
  { id: "supplements_only_day", key: "supplementsOnly" },
  { id: "recovery_only_day", key: "recoveryOnly" },
  { id: "non_meal_partial_day", key: "nonMealPartial" },
];

const resolveNonMealScenarioKey = (
  recommendation: RecommendationData | null | undefined,
): NonMealKey | null => {
  if (!recommendation) return null;
  const match = NON_MEAL_SCENARIO_MAP.find((entry) =>
    recommendation.activeScenarios.some((badge) => badge.id === entry.id),
  );
  return match?.key ?? null;
};

const resolveCompactBadgeStyle = (ctx: ScoreToneContext) => {
  if (ctx.hasScore) {
    return {
      bgClass: "bg-emerald-600 dark:bg-emerald-500",
      textClass: "text-sm text-white",
    };
  }
  if (ctx.hasNonMealState) {
    return {
      bgClass: "bg-sky-100 dark:bg-sky-950/70",
      textClass: "px-1 text-[10px] text-sky-800 dark:text-sky-200",
    };
  }
  if (ctx.isDayPlan) {
    return {
      bgClass: "bg-emerald-100 dark:bg-emerald-950/70",
      textClass: "px-1 text-[10px] text-emerald-800 dark:text-emerald-200",
    };
  }
  return {
    bgClass: "bg-sky-100 dark:bg-sky-950/70",
    textClass: "px-1 text-[10px] text-sky-800 dark:text-sky-200",
  };
};

const resolveHeaderBadgeStyle = (ctx: ScoreToneContext) => {
  if (ctx.hasScore) {
    return {
      bgClass: "bg-emerald-600 dark:bg-emerald-500",
      textClass: "text-lg font-black text-white",
    };
  }
  if (ctx.hasNonMealState) {
    return {
      bgClass: "bg-sky-100 dark:bg-sky-950/70",
      textClass: "px-1 text-center text-[10px] font-bold text-sky-800 dark:text-sky-200",
    };
  }
  if (ctx.isDayPlan) {
    return {
      bgClass: "bg-emerald-100 dark:bg-emerald-950/70",
      textClass: "px-1 text-center text-[10px] font-bold text-emerald-800 dark:text-emerald-200",
    };
  }
  if (ctx.isEarlyDayFocus) {
    return {
      bgClass: "bg-sky-100 dark:bg-sky-950/70",
      textClass: "px-1 text-center text-[10px] font-bold text-sky-800 dark:text-sky-200",
    };
  }
  return {
    bgClass: "bg-gray-200 dark:bg-zinc-700",
    textClass: "text-lg font-black text-gray-600 dark:text-gray-300",
  };
};

const resolveNonScoreShortText = (t: TFunction, ctx: ScoreToneContext): string => {
  if (ctx.hasNonMealState) {
    return t(`aiRecommendation.ui.${ctx.nonMealScenarioKey}Short`);
  }
  if (ctx.isDayPlan) return t("aiRecommendation.ui.dayPlanScoreShort");
  if (ctx.isEarlyDayFocus) return t("aiRecommendation.ui.earlyDayScoreShort");
  return t("aiRecommendation.ui.noScoreShort");
};

const resolveHeaderCopy = (
  t: TFunction,
  recommendation: RecommendationData,
  ctx: ScoreToneContext,
) => {
  const localTime =
    recommendation.dailyContext.localTime ??
    t("aiRecommendation.ui.timeUnverifiedBadge");

  if (ctx.hasScore) {
    return {
      eyebrowText: t("aiRecommendation.ui.healthScoreLabel"),
      heroTitleText: t("aiRecommendation.ui.scoreOutOfTen", {
        score: ctx.scoreValue,
      }),
      subtitleText: t("aiRecommendation.ui.inputsTracked", {
        count: recommendation.inputsActiveCount,
      }),
    };
  }
  if (ctx.hasNonMealState) {
    return {
      eyebrowText: t(`aiRecommendation.ui.${ctx.nonMealScenarioKey}Label`),
      heroTitleText: t(`aiRecommendation.ui.${ctx.nonMealScenarioKey}Title`),
      subtitleText: t(`aiRecommendation.ui.${ctx.nonMealScenarioKey}Subtitle`),
    };
  }
  if (ctx.isDayPlan) {
    return {
      eyebrowText: t("aiRecommendation.ui.dayPlanScoreLabel"),
      heroTitleText: t("aiRecommendation.ui.dayPlanScoreTitle"),
      subtitleText: t("aiRecommendation.ui.dayPlanScoreSubtitle", {
        time: localTime,
      }),
    };
  }
  if (ctx.isEarlyDayFocus) {
    return {
      eyebrowText: t("aiRecommendation.ui.earlyDayScoreLabel"),
      heroTitleText: t("aiRecommendation.ui.earlyDayScoreTitle"),
      subtitleText: t("aiRecommendation.ui.earlyDayScoreSubtitle", {
        time: localTime,
        count: recommendation.dailyContext.loggedMealsCount,
      }),
    };
  }
  return {
    eyebrowText: t("aiRecommendation.ui.healthScoreLabel"),
    heroTitleText: t("aiRecommendation.ui.noScoreTitle"),
    subtitleText: t("aiRecommendation.ui.noScoreSubtitle"),
  };
};

const buildFoodQualityModel = (
  t: TFunction,
  recommendation: RecommendationData,
  ctx: ScoreToneContext,
): AiFoodQualityModel => {
  const fq = recommendation.foodQualitySummary;
  const segments: AiFoodQualitySegment[] = [
    {
      id: "whole",
      pct: fq.wholeCaloriesPct,
      barClass: "bg-emerald-500",
      dotClass: "bg-emerald-500",
      label: t("aiRecommendation.ui.wholeSegmentLabel", {
        pct: fq.wholeCaloriesPct,
      }),
    },
    {
      id: "moderate",
      pct: fq.moderateCaloriesPct,
      barClass: "bg-amber-400",
      dotClass: "bg-amber-400",
      label: t("aiRecommendation.ui.moderateSegmentLabel", {
        pct: fq.moderateCaloriesPct,
      }),
    },
    {
      id: "processed",
      pct: fq.processedCaloriesPct,
      barClass: "bg-rose-500",
      dotClass: "bg-rose-500",
      label: t("aiRecommendation.ui.processedSegmentLabel", {
        pct: fq.processedCaloriesPct,
      }),
    },
  ];
  if (fq.unverifiedCaloriesPct > 0) {
    segments.push({
      id: "unverified",
      pct: fq.unverifiedCaloriesPct,
      barClass: "bg-slate-400",
      dotClass: "bg-slate-400",
      label: t("aiRecommendation.ui.unverifiedSegmentLabel", {
        pct: fq.unverifiedCaloriesPct,
      }),
    });
  }

  return {
    title: t("aiRecommendation.ui.foodImpactTitle"),
    hasFoods: fq.totalFoodItems > 0,
    splitSummary: t(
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
    ),
    segments,
    fiberDensityLabel: t("aiRecommendation.ui.fiberDensityLabel"),
    fiberDensityValue: t("aiRecommendation.ui.fiberDensityValue", {
      value: fq.fiberPer1000Kcal,
    }),
    freeSugarLabel: t("aiRecommendation.ui.freeSugarLabel"),
    freeSugarValue: `${fq.freeSugarPctOfEnergy}%`,
    satFatLabel: t("aiRecommendation.ui.satFatLabel"),
    satFatValue: `${fq.satFatPctOfEnergy}%`,
    foodImpacts: recommendation.foodImpacts,
    emptyTitle: ctx.hasNonMealState
      ? t(`aiRecommendation.ui.${ctx.nonMealScenarioKey}NoFoodsTitle`)
      : t("aiRecommendation.ui.noFoodsTitle"),
    emptyBody: ctx.hasNonMealState
      ? t(`aiRecommendation.ui.${ctx.nonMealScenarioKey}NoFoodsBody`)
      : t("aiRecommendation.ui.noFoodsBody"),
    logMealCta: t("aiRecommendation.ui.logMealCta"),
  };
};

const buildLiveSyncModel = (
  t: TFunction,
  recommendation: RecommendationData,
): AiLiveSyncModel | null => {
  const live = recommendation.liveMealContext;
  if (!live) return null;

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
    text: t("aiRecommendation.liveSync.BEVERAGE_SHARE", {
      pct: live.beverageCalorieSharePct,
    }),
  });
  chips.push({
    id: "hydration",
    containerClass: live.hydrationSummary.isOverflow
      ? "bg-amber-100 dark:bg-amber-950/60"
      : "bg-white dark:bg-zinc-800",
    textClass: "text-[10px] font-semibold text-slate-700 dark:text-slate-200",
    text: live.hydrationSummary.isOverflow
      ? t("aiRecommendation.liveSync.HYDRATION_OVERFLOW", {
          ml: live.hydrationSummary.totalMl,
        })
      : t("aiRecommendation.liveSync.HYDRATION_LINE", {
          ml: live.hydrationSummary.totalMl,
        }),
  });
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
      text: t("aiRecommendation.liveSync.OVERAGE_NOTE", {
        kcal: live.realOverageKcal,
      }),
    });
  }

  return {
    title: t("aiRecommendation.liveSync.SYNC_TITLE"),
    metaText: [
      live.isDraft
        ? t("aiRecommendation.liveSync.STATE_DRAFT")
        : t("aiRecommendation.liveSync.STATE_SAVED"),
      t("aiRecommendation.liveSync.FRESHNESS_LABEL", {
        version: live.snapshotVersion.slice(0, 6),
      }),
    ].join(" · "),
    chips,
  };
};

const buildTargetTiles = (
  t: TFunction,
  recommendation: RecommendationData,
  targetsConfigured: boolean,
): AiTargetTile[] => {
  const ts = recommendation.targetsSnapshot;
  const formatVal = (consumed: number, target: number, unitKey: string) =>
    targetsConfigured
      ? `${consumed} / ${target} ${t(unitKey)}`
      : `${consumed} ${t(unitKey)}`;
  return [
    {
      id: "calories",
      label: t("aiRecommendation.ui.caloriesLabel"),
      value: formatVal(
        ts.caloriesConsumed,
        ts.caloriesTarget,
        "aiRecommendation.ui.kcalUnit",
      ),
    },
    {
      id: "protein",
      label: t("aiRecommendation.ui.proteinLabel"),
      value: formatVal(
        ts.proteinConsumed,
        ts.proteinTarget,
        "aiRecommendation.ui.gramsUnit",
      ),
    },
    {
      id: "carbs",
      label: t("aiRecommendation.ui.carbsLabel"),
      value: formatVal(
        ts.carbsConsumed,
        ts.carbsTarget,
        "aiRecommendation.ui.gramsUnit",
      ),
    },
    {
      id: "fat",
      label: t("aiRecommendation.ui.fatLabel"),
      value: formatVal(
        ts.fatConsumed,
        ts.fatTarget,
        "aiRecommendation.ui.gramsUnit",
      ),
    },
    {
      id: "fiber",
      label: t("aiRecommendation.ui.fiberLabel"),
      value: formatVal(
        ts.fiberConsumed,
        ts.fiberTarget,
        "aiRecommendation.ui.gramsUnit",
      ),
    },
    {
      id: "water",
      label: t("aiRecommendation.ui.waterLabel"),
      value: formatVal(
        ts.waterConsumedMl,
        ts.waterTargetMl,
        "aiRecommendation.ui.mlUnit",
      ),
    },
    {
      id: "caffeine",
      label: t("aiRecommendation.ui.caffeineLabel"),
      value: `${ts.caffeineMg} / ${ts.caffeineLimitMg} ${t("aiRecommendation.ui.mgUnit")}`,
    },
  ];
};

const buildHeaderModel = (params: {
  t: TFunction;
  isRtl: boolean;
  isFetching: boolean;
  heroScoreSize: number;
  heroTitleSize: number;
  chevronName: "chevron-back" | "chevron-forward";
  recommendation: RecommendationData;
  ctx: ScoreToneContext;
}): AiHeaderModel => {
  const {
    t,
    isRtl,
    isFetching,
    heroScoreSize,
    heroTitleSize,
    chevronName,
    recommendation,
    ctx,
  } = params;
  const copy = resolveHeaderCopy(t, recommendation, ctx);
  const badgeStyle = resolveHeaderBadgeStyle(ctx);
  const schedule = recommendation.dailyContext.circadianSchedule;
  const circadianBadgeLabel =
    recommendation.dailyContext.timeBindingApplied &&
    schedule &&
    schedule.source !== "night_shift"
      ? t("aiRecommendation.scenarios.circadianScheduleBadge", {
          bedtime: schedule.bedLocalTime,
          eveningStart: schedule.eveningStartLocalTime,
          tier: t(`aiRecommendation.scenarios.circadianTier.${schedule.tier}`),
        })
      : null;

  return {
    isRtl,
    hasScore: ctx.hasScore,
    cardBorderClass: ctx.hasScore
      ? "border-emerald-200 dark:border-emerald-900/50"
      : "border-gray-200 dark:border-zinc-800",
    eyebrowClass: ctx.hasScore
      ? "text-emerald-700 dark:text-emerald-400"
      : "text-gray-500 dark:text-gray-400",
    eyebrowText: copy.eyebrowText,
    heroTitleSize,
    heroTitleText: copy.heroTitleText,
    subtitleText: copy.subtitleText,
    heroScoreSize,
    scoreBadgeBgClass: badgeStyle.bgClass,
    scoreTextClass: badgeStyle.textClass,
    scoreText: ctx.hasScore
      ? String(ctx.scoreValue)
      : resolveNonScoreShortText(t, ctx),
    refreshLabel: t("aiRecommendation.ui.refreshButton"),
    isFetching,
    activeScenariosTitle: t("aiRecommendation.ui.activeScenariosTitle"),
    tapHint: t("aiRecommendation.ui.activeScenarioTapHint"),
    chevronName,
    showTimeUnverifiedBadge: !recommendation.diagnostics.timeBindingApplied,
    timeUnverifiedLabel: t("aiRecommendation.ui.timeUnverifiedBadge"),
    circadianBadgeLabel,
    activeScenarios: recommendation.activeScenarios,
    degradedLookupNotice:
      (recommendation.diagnostics.dataGapsSummary?.lookupFailureCount ?? 0) > 0
        ? t("aiRecommendation.ui.degradedLookupNotice")
        : null,
  };
};

export function useAiRecommendationState({
  date,
  compact = false,
  size = "full",
}: UseAiRecommendationStateProps) {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.dir() === "rtl";
  const systemTier = useNutritionSystemStore((s) => s.state.systemTier);
  const { responsiveSize, gridDefaultSize } = useProportionalScale();
  const {
    recommendation,
    effectiveDate,
    isLoading,
    isFetching,
    isError,
    refetch,
  } = useAIRecommendation({ date });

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

  const handleOpenCompact = useCallback(() => {
    router.push({
      pathname: "/(auth)/(tabs)/(home)/aiRecommendation",
      params: { startDate: effectiveDate, endDate: effectiveDate },
    });
  }, [effectiveDate]);

  const handleOpenLogMeal = useCallback(() => {
    router.push({
      pathname: "/(auth)/(tabs)/(home)/addMeal",
      params: {
        mealTime: "breakfast",
        startDate: effectiveDate,
        endDate: effectiveDate,
      },
    });
  }, [effectiveDate]);

  const handleRefetch = useCallback(() => {
    void refetch();
  }, [refetch]);

  const chevronName: "chevron-back" | "chevron-forward" = isRtl
    ? "chevron-back"
    : "chevron-forward";

  const heroScoreSize = Math.round(
    gridDefaultSize(compact ? 42 : 56, size, { min: 36, max: 64 }),
  );
  const heroTitleSize = Math.round(
    responsiveSize(compact ? 15 : 18, { min: 14, max: 22 }),
  );

  const scoreValue = recommendation?.scoreBreakdown.overall ?? null;
  const hasScore = typeof scoreValue === "number";

  const evaluationScope =
    recommendation?.evaluationScope ??
    recommendation?.dailyContext?.evaluationScope ??
    (recommendation?.dailyContext?.loggedMealsCount === 0
      ? "day_plan"
      : "partial_day");
  const isDayPlan = evaluationScope === "day_plan";
  const isEarlyDayFocus = Boolean(
    recommendation?.dailyContext?.suppressDayVerdict ||
      evaluationScope === "partial_day",
  );

  const nonMealScenarioKey = useMemo(
    () => resolveNonMealScenarioKey(recommendation),
    [recommendation],
  );
  const hasNonMealState = !hasScore && nonMealScenarioKey !== null;

  const toneContext = useMemo<ScoreToneContext>(
    () => ({
      hasScore,
      scoreValue,
      hasNonMealState,
      nonMealScenarioKey,
      isDayPlan,
      isEarlyDayFocus,
    }),
    [
      hasNonMealState,
      hasScore,
      isDayPlan,
      isEarlyDayFocus,
      nonMealScenarioKey,
      scoreValue,
    ],
  );

  const pillarRows: {
    key: keyof Omit<ScoreBreakdown, "overall">;
    label: string;
  }[] = useMemo(
    () => [
      {
        key: "macroAlignment",
        label: t("aiRecommendation.pillars.macroAlignment"),
      },
      { key: "foodQuality", label: t("aiRecommendation.pillars.foodQuality") },
      { key: "hydration", label: t("aiRecommendation.pillars.hydration") },
      {
        key: "micronutrients",
        label: t("aiRecommendation.pillars.micronutrients"),
      },
      {
        key: "recoveryAndTiming",
        label: t("aiRecommendation.pillars.recoveryAndTiming"),
      },
    ],
    [t],
  );

  const targetsConfigured =
    recommendation?.dailyContext?.targetsConfigured !== false;

  const targetTiles = useMemo(
    () =>
      recommendation
        ? buildTargetTiles(t, recommendation, targetsConfigured)
        : [],
    [recommendation, t, targetsConfigured],
  );

  const statusModel = useMemo<AiStatusModel>(
    () => ({
      kind:
        isLoading && !recommendation
          ? "loading"
          : isError || !recommendation
            ? "error"
            : "ready",
      loadingLabel: t("aiRecommendation.ui.loadingState"),
      errorLabel: t("aiRecommendation.ui.errorState"),
      retryLabel: t("aiRecommendation.ui.refreshButton"),
    }),
    [isError, isLoading, recommendation, t],
  );

  const compactModel = useMemo<AiCompactModel | null>(() => {
    if (!recommendation) return null;
    const badgeStyle = resolveCompactBadgeStyle(toneContext);
    return {
      accessibilityLabel: t("aiRecommendation.title"),
      heroScoreSize,
      heroTitleSize,
      hasScore,
      scoreBadgeBgClass: badgeStyle.bgClass,
      scoreTextClass: badgeStyle.textClass,
      scoreText: hasScore
        ? t("aiRecommendation.homeCard.scoreLabel", { score: scoreValue })
        : resolveNonScoreShortText(t, toneContext),
      title: t("aiRecommendation.title"),
      subtitle: t("aiRecommendation.homeCard.inputsActive", {
        count: recommendation.inputsActiveCount,
      }),
      openCta: t("aiRecommendation.homeCard.openCta"),
      chevronName,
      topBadges: recommendation.activeScenarios.slice(0, 3),
      suggestion: recommendation.suggestions,
    };
  }, [
    chevronName,
    hasScore,
    heroScoreSize,
    heroTitleSize,
    recommendation,
    scoreValue,
    t,
    toneContext,
  ]);

  const headerModel = useMemo<AiHeaderModel | null>(
    () =>
      recommendation
        ? buildHeaderModel({
            t,
            isRtl,
            isFetching,
            heroScoreSize,
            heroTitleSize,
            chevronName,
            recommendation,
            ctx: toneContext,
          })
        : null,
    [
      chevronName,
      heroScoreSize,
      heroTitleSize,
      isFetching,
      isRtl,
      recommendation,
      t,
      toneContext,
    ],
  );

  const overviewModel = useMemo<AiOverviewModel | null>(
    () =>
      recommendation
        ? {
            title: t("aiRecommendation.ui.overviewSummaryTitle"),
            comments: recommendation.comments,
            topPriorityLabel: t("aiRecommendation.ui.topPriorityLabel"),
            suggestions: recommendation.suggestions,
          }
        : null,
    [recommendation, t],
  );

  const pillarsModel = useMemo<AiPillarsModel | null>(() => {
    if (!recommendation) return null;
    const sb = recommendation.scoreBreakdown;
    return {
      title: t("aiRecommendation.ui.scoreBreakdownTitle"),
      partialHint: hasNonMealState
        ? t("aiRecommendation.ui.pillarsPartialHint")
        : null,
      rows: pillarRows.map((row) => {
        const value = sb[row.key];
        return {
          key: row.key,
          label: row.label,
          value,
          outOfTenText:
            value === null
              ? t("aiRecommendation.ui.noPillarData")
              : t("aiRecommendation.ui.scoreOutOfTen", { score: value }),
        };
      }),
      microNote:
        sb.micronutrients !== null
          ? t("aiRecommendation.ui.microPillarTodayNote")
          : null,
    };
  }, [hasNonMealState, pillarRows, recommendation, t]);

  const targetsModel = useMemo<AiTargetsModel>(
    () => ({
      title: t("aiRecommendation.ui.targetsOverviewTitle"),
      tiles: targetTiles,
    }),
    [t, targetTiles],
  );

  const recommendationsModel = useMemo<AiRecommendationsModel | null>(
    () =>
      recommendation
        ? {
            title: t("aiRecommendation.ui.recommendationsTitle"),
            items: recommendation.recommendations,
          }
        : null,
    [recommendation, t],
  );

  const foodQualityModel = useMemo<AiFoodQualityModel | null>(
    () =>
      recommendation
        ? buildFoodQualityModel(t, recommendation, toneContext)
        : null,
    [recommendation, t, toneContext],
  );

  const liveSyncModel = useMemo<AiLiveSyncModel | null>(
    () => (recommendation ? buildLiveSyncModel(t, recommendation) : null),
    [recommendation, t],
  );

  const historyModel = useMemo<AiHistoryModel | null>(
    () =>
      recommendation
        ? {
            title: t("aiRecommendation.ui.historyTitle"),
            summary: recommendation.historySummary,
            repeatedLabel: t("aiRecommendation.ui.historyRepeatedLabel"),
            repeatedFoods: recommendation.historyInsights.repeatedFoods,
          }
        : null,
    [recommendation, t],
  );

  const actionsModel = useMemo<AiActionsModel>(
    () => ({
      onRefetch: handleRefetch,
      onOpenCompact: handleOpenCompact,
      onOpenLogMeal: handleOpenLogMeal,
      onOpenContextBadge: handleOpenContextBadgeSource,
    }),
    [
      handleOpenCompact,
      handleOpenContextBadgeSource,
      handleOpenLogMeal,
      handleRefetch,
    ],
  );

  return {
    t,
    i18n,
    isRtl,
    systemTier,
    recommendation,
    effectiveDate,
    isLoading,
    isFetching,
    isError,
    refetch,
    handleOpenContextBadgeSource,
    chevronName,
    heroScoreSize,
    heroTitleSize,
    scoreValue,
    hasScore,
    isDayPlan,
    isEarlyDayFocus,
    nonMealScenarioKey,
    hasNonMealState,
    pillarRows,
    targetTiles,
    statusModel,
    compactModel,
    headerModel,
    overviewModel,
    pillarsModel,
    targetsModel,
    recommendationsModel,
    foodQualityModel,
    liveSyncModel,
    historyModel,
    actionsModel,
  };
}
