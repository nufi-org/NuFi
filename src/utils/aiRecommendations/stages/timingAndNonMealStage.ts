import { MealTime } from "@/src/screens/home/types";
import { isLocalTimePastFirstMealThreshold } from "../circadianProfile";
import type {
  DailyScenarioBadge,
  RecommendationActionItem,
} from "../types";
import type { NonMealKind, StageContext, StagePatch } from "./mealAnalysisStage";

const buildNonMealPatch = (
  ctx: StageContext,
  kind: Exclude<NonMealKind, "empty">,
): StagePatch => {
  const { waterMl } = ctx.input;
  const templates: Record<
    Exclude<NonMealKind, "empty">,
    { badge: DailyScenarioBadge; rec: RecommendationActionItem }
  > = {
    water_only: {
      badge: {
        id: "water_only_day",
        tone: "info",
        title: { key: "aiRecommendation.scenarios.waterOnly" },
      },
      rec: {
        id: "water_only_status",
        priority: "info",
        category: "hydration",
        title: { key: "aiRecommendation.recs.waterOnlyTitle" },
        body: ctx.targetsConfigured
          ? {
              key: "aiRecommendation.recs.waterOnlyBody",
              params: {
                waterMl: Math.round(waterMl),
                waterTarget: ctx.waterTargetMl,
              },
            }
          : {
              key: "aiRecommendation.recs.waterOnlyQualitativeBody",
              params: { waterMl: Math.round(waterMl) },
            },
        actionTip: { key: "aiRecommendation.recs.waterOnlyAction" },
        evidenceSource: "ACSM / WHO",
      },
    },
    supplements_only: {
      badge: {
        id: "supplements_only_day",
        tone: "info",
        title: { key: "aiRecommendation.scenarios.supplementsOnly" },
      },
      rec: {
        id: "supplements_only_status",
        priority: "info",
        category: "micronutrients",
        title: { key: "aiRecommendation.recs.supplementsOnlyTitle" },
        body: { key: "aiRecommendation.recs.supplementsOnlyBody" },
        actionTip: { key: "aiRecommendation.recs.supplementsOnlyAction" },
        evidenceSource: "NIH ODS / WHO",
      },
    },
    recovery_only: {
      badge: {
        id: "recovery_only_day",
        tone: "info",
        title: { key: "aiRecommendation.scenarios.recoveryOnly" },
      },
      rec: {
        id: "recovery_only_status",
        priority: "info",
        category: "recovery",
        title: { key: "aiRecommendation.recs.recoveryOnlyTitle" },
        body: { key: "aiRecommendation.recs.recoveryOnlyBody" },
        actionTip: { key: "aiRecommendation.recs.recoveryOnlyAction" },
        evidenceSource: "CDC / AASM",
      },
    },
    non_meal_partial: {
      badge: {
        id: "non_meal_partial_day",
        tone: "info",
        title: { key: "aiRecommendation.scenarios.nonMealPartial" },
      },
      rec: {
        id: "non_meal_partial_status",
        priority: "info",
        category: "timing",
        title: { key: "aiRecommendation.recs.nonMealPartialTitle" },
        body: { key: "aiRecommendation.recs.nonMealPartialBody" },
        actionTip: { key: "aiRecommendation.recs.nonMealPartialAction" },
        evidenceSource: "WHO / AHA",
      },
    },
  };

  const entry = templates[kind];
  return {
    activeScenarios: [entry.badge],
    recommendations: [entry.rec],
    suppressedCaveats: [],
  };
};

const buildUnloggedPlanRecommendation = (
  ctx: StageContext,
): RecommendationActionItem | null => {
  const { timeBindingApplied, timeOfDayPhase, lifestyleFlags } = ctx.input;
  if (!timeBindingApplied) {
    return {
      id:
        timeOfDayPhase === "past_day"
          ? "day_plan_past_empty"
          : "day_plan_unverified_time",
      priority: "medium",
      category: "timing",
      title: {
        key:
          timeOfDayPhase === "past_day"
            ? "aiRecommendation.recs.pastEmptyTitle"
            : "aiRecommendation.recs.unverifiedPlanTitle",
      },
      body: {
        key: ctx.targetsConfigured
          ? "aiRecommendation.recs.unverifiedPlanBody"
          : "aiRecommendation.recs.unverifiedPlanQualitativeBody",
        params: ctx.targetsConfigured
          ? { calories: ctx.targetsSnapshot.caloriesTarget }
          : undefined,
      },
      actionTip: { key: "aiRecommendation.recs.unverifiedPlanAction" },
      evidenceSource: "WHO / AHA",
    };
  }

  if (timeOfDayPhase === "morning") {
    return {
      id: "morning_start_fuel",
      priority: "high",
      category: "timing",
      title: { key: "aiRecommendation.recs.morningStartTitle" },
      body: ctx.targetsConfigured
        ? {
            key: "aiRecommendation.recs.morningStartBody",
            params: {
              protein: Math.max(
                20,
                Math.round(ctx.targetsSnapshot.proteinTarget * 0.25),
              ),
              calories: ctx.targetsSnapshot.caloriesTarget,
            },
          }
        : { key: "aiRecommendation.recs.morningStartQualitativeBody" },
      actionTip: { key: "aiRecommendation.recs.morningStartAction" },
      evidenceSource: "AHA / ISSN",
    };
  }

  if (lifestyleFlags.ramadanFasting) return null;

  if (timeOfDayPhase === "midday" || timeOfDayPhase === "afternoon") {
    return {
      id: "midday_missed_meals",
      priority: "high",
      category: "timing",
      title: { key: "aiRecommendation.recs.middayUnloggedTitle" },
      body: ctx.targetsConfigured
        ? {
            key: "aiRecommendation.recs.middayUnloggedBody",
            params: { calories: ctx.targetsSnapshot.caloriesTarget },
          }
        : { key: "aiRecommendation.recs.middayUnloggedQualitativeBody" },
      actionTip: { key: "aiRecommendation.recs.middayUnloggedAction" },
      evidenceSource: "AHA",
    };
  }

  return {
    id: "late_empty_log",
    priority: "high",
    category: "timing",
    title: { key: "aiRecommendation.recs.lateUnloggedTitle" },
    body: { key: "aiRecommendation.recs.lateUnloggedBody" },
    actionTip: { key: "aiRecommendation.recs.lateUnloggedAction" },
    evidenceSource: "WHO / AHA",
  };
};

const isLateFirstMeal = (ctx: StageContext): boolean => {
  const { timeBindingApplied, timeOfDayPhase, lifestyleFlags, circadianSchedule } =
    ctx.input;
  const firstMealLocalTime = ctx.dailyContext.firstMealLocalTime;
  return (
    timeBindingApplied &&
    ctx.isFirstMealOfDay &&
    !ctx.isOverCalories &&
    !lifestyleFlags.ramadanFasting &&
    !lifestyleFlags.nightShift &&
    (timeOfDayPhase === "midday" ||
      timeOfDayPhase === "afternoon" ||
      timeOfDayPhase === "evening" ||
      (firstMealLocalTime !== null &&
        isLocalTimePastFirstMealThreshold(firstMealLocalTime, circadianSchedule)))
  );
};

const isSkippedBreakfastPattern = (ctx: StageContext): boolean => {
  const { timeBindingApplied, timeOfDayPhase, lifestyleFlags } = ctx.input;
  const breakfastConfigured = ctx.configuredMainSlots.includes(MealTime.Breakfast);
  const firstConfiguredSlot = ctx.configuredMainSlots[0] ?? MealTime.Breakfast;
  const firstSlotCalories =
    ctx.mealCaloriesBySlot.get(firstConfiguredSlot) ?? ctx.breakfastCalories;
  const laterMainCalories = ctx.configuredMainSlots
    .slice(1)
    .reduce((sum, slot) => sum + (ctx.mealCaloriesBySlot.get(slot) ?? 0), 0);

  return (
    timeBindingApplied &&
    !lifestyleFlags.ramadanFasting &&
    !lifestyleFlags.nightShift &&
    !lifestyleFlags.isFastingPattern &&
    !ctx.isMeaningfullyOverCalories &&
    ctx.loggedMealsCount >= 2 &&
    breakfastConfigured &&
    firstSlotCalories === 0 &&
    ctx.breakfastCalories === 0 &&
    (ctx.lunchCalories > 0 || ctx.dinnerCalories > 0 || laterMainCalories > 0) &&
    (timeOfDayPhase === "midday" ||
      timeOfDayPhase === "afternoon" ||
      timeOfDayPhase === "evening")
  );
};

const buildFirstMealOrBreakfastRec = (
  ctx: StageContext,
): RecommendationActionItem | null => {
  if (isLateFirstMeal(ctx)) {
    return {
      id: "late_first_meal_pacing",
      priority: "info",
      category: "timing",
      title: {
        key: "aiRecommendation.recs.lateFirstMealTitle",
        params: {
          firstTime: ctx.dailyContext.firstMealLocalTime ?? ctx.input.localTime ?? "",
        },
      },
      body:
        ctx.targetsConfigured &&
        ctx.remainingCalories !== null &&
        ctx.remainingProtein !== null
          ? {
              key: "aiRecommendation.recs.lateFirstMealBody",
              params: {
                remainingCalories: ctx.remainingCalories,
                remainingProtein: ctx.remainingProtein,
              },
            }
          : { key: "aiRecommendation.recs.lateFirstMealQualitativeBody" },
      actionTip: { key: "aiRecommendation.recs.lateFirstMealAction" },
      evidenceSource: "ISSN / AHA",
    };
  }
  if (isSkippedBreakfastPattern(ctx)) {
    return {
      id: "skipped_breakfast_pattern",
      priority: "medium",
      category: "timing",
      title: { key: "aiRecommendation.recs.skippedBreakfastTitle" },
      body: { key: "aiRecommendation.recs.skippedBreakfastBody" },
      actionTip: { key: "aiRecommendation.recs.skippedBreakfastAction" },
      evidenceSource: "AHA",
    };
  }
  return null;
};

const buildSpacingPatch = (ctx: StageContext): StagePatch => {
  const { mealTimeline } = ctx;
  if (
    mealTimeline.spacingPattern === "clustered" &&
    mealTimeline.minGapHours !== null
  ) {
    return {
      activeScenarios: [
        {
          id: "meal_spacing_clustered",
          tone: "warning",
          title: { key: "aiRecommendation.scenarios.mealClustered" },
        },
      ],
      recommendations: [
        {
          id: "meal_spacing_clustered",
          priority: "medium",
          category: "timing",
          title: {
            key: "aiRecommendation.recs.mealClusteredTitle",
            params: { gap: mealTimeline.minGapHours },
          },
          body: {
            key: "aiRecommendation.recs.mealClusteredBody",
            params: {
              gap: mealTimeline.minGapHours,
              count: mealTimeline.entries.length,
            },
          },
          actionTip: { key: "aiRecommendation.recs.mealClusteredAction" },
          evidenceSource: "AHA / ISSN",
        },
      ],
      suppressedCaveats: [],
    };
  }

  if (
    mealTimeline.spacingPattern === "long_gap" &&
    mealTimeline.maxGapHours !== null &&
    !ctx.input.lifestyleFlags.ramadanFasting
  ) {
    return {
      activeScenarios: [
        {
          id: "meal_spacing_long_gap",
          tone: "info",
          title: { key: "aiRecommendation.scenarios.mealLongGap" },
        },
      ],
      recommendations: [
        {
          id: "meal_spacing_long_gap",
          priority: "medium",
          category: "timing",
          title: {
            key: "aiRecommendation.recs.mealLongGapTitle",
            params: { gap: mealTimeline.maxGapHours },
          },
          body: {
            key: "aiRecommendation.recs.mealLongGapBody",
            params: {
              gap: mealTimeline.maxGapHours,
              count: mealTimeline.entries.length,
            },
          },
          actionTip: { key: "aiRecommendation.recs.mealLongGapAction" },
          evidenceSource: "AHA / ISSN",
        },
      ],
      suppressedCaveats: [],
    };
  }

  return { activeScenarios: [], recommendations: [], suppressedCaveats: [] };
};

const buildPacingPatch = (ctx: StageContext): StagePatch => {
  const { mealTimeline, isOverCalories, targetsConfigured, remainingCalories } = ctx;
  const pct = mealTimeline.consumedBudgetPct ?? 0;

  if (
    mealTimeline.pacingStatus === "late_low_budget" &&
    !isOverCalories &&
    targetsConfigured &&
    remainingCalories !== null
  ) {
    return {
      activeScenarios: [
        {
          id: "pacing_late_low_budget",
          tone: "warning",
          title: { key: "aiRecommendation.scenarios.lateLowBudget" },
        },
      ],
      recommendations: [
        {
          id: "late_low_budget_fit",
          priority: "high",
          category: "timing",
          title: { key: "aiRecommendation.recs.lateLowBudgetTitle", params: { pct } },
          body: {
            key: "aiRecommendation.recs.lateLowBudgetBody",
            params: { pct, remainingCalories },
          },
          actionTip: { key: "aiRecommendation.recs.lateLowBudgetAction" },
          evidenceSource: "AHA / WHO",
        },
      ],
      suppressedCaveats: [],
    };
  }

  if (
    mealTimeline.pacingStatus === "front_loaded" &&
    !isOverCalories &&
    targetsConfigured &&
    remainingCalories !== null
  ) {
    const sharedParams = {
      pct,
      hoursUntilBed: ctx.input.hoursUntilBedtime ?? 0,
      bedtime: ctx.input.circadianSchedule.bedLocalTime,
      eveningStart: ctx.input.circadianSchedule.eveningStartLocalTime,
    };
    return {
      activeScenarios: [
        {
          id: "pacing_front_loaded",
          tone: "warning",
          title: { key: "aiRecommendation.scenarios.frontLoaded" },
        },
      ],
      recommendations: [
        {
          id: "budget_front_loaded",
          priority: pct >= 80 ? "high" : "medium",
          category: "timing",
          title: { key: "aiRecommendation.recs.frontLoadedTitle", params: sharedParams },
          body: {
            key: "aiRecommendation.recs.frontLoadedBody",
            params: { ...sharedParams, remainingCalories },
          },
          actionTip: { key: "aiRecommendation.recs.frontLoadedAction" },
          evidenceSource: "WHO / AHA",
        },
      ],
      suppressedCaveats: [],
    };
  }

  if (
    ctx.evaluationScope === "partial_day" &&
    !isOverCalories &&
    targetsConfigured &&
    ctx.input.timeBindingApplied &&
    ctx.expectedRemainingMeals >= 1 &&
    ctx.remainingBudgetRatio !== null &&
    remainingCalories !== null &&
    ctx.remainingProtein !== null
  ) {
    const isLight = ctx.remainingBudgetRatio >= 0.6;
    return {
      activeScenarios: [],
      recommendations: [
        {
          id: isLight ? "early_light_density_need" : "early_heavy_density_need",
          priority: "info",
          category: "macros",
          title: {
            key: isLight
              ? "aiRecommendation.recs.earlyLightDensityTitle"
              : "aiRecommendation.recs.earlyHeavyDensityTitle",
          },
          body: {
            key: isLight
              ? "aiRecommendation.recs.earlyLightDensityBody"
              : "aiRecommendation.recs.earlyHeavyDensityBody",
            params: {
              remainingCalories,
              remainingProtein: ctx.remainingProtein,
            },
          },
          actionTip: {
            key: isLight
              ? "aiRecommendation.recs.earlyLightDensityAction"
              : "aiRecommendation.recs.earlyHeavyDensityAction",
          },
          evidenceSource: isLight ? "ISSN / WHO" : "WHO / AHA",
        },
      ],
      suppressedCaveats: [],
    };
  }

  return { activeScenarios: [], recommendations: [], suppressedCaveats: [] };
};

export const buildTimingAndNonMealPatch = (ctx: StageContext): StagePatch => {
  const goal = ctx.input.nutritionState.profile.goal;
  const { timeBindingApplied, timeOfDayPhase } = ctx.input;
  const phaseTone =
    timeBindingApplied &&
    ctx.hasNoMealsYet &&
    (timeOfDayPhase === "afternoon" ||
      timeOfDayPhase === "evening" ||
      timeOfDayPhase === "night")
      ? "warning"
      : "info";

  const activeScenarios: DailyScenarioBadge[] = [
    {
      id: `goal_${goal}`,
      tone: "info",
      title: { key: `aiRecommendation.scenarios.goal.${goal}` },
    },
    {
      id: `phase_${timeOfDayPhase}`,
      tone: phaseTone,
      title: { key: `aiRecommendation.scenarios.phase.${timeOfDayPhase}` },
    },
  ];
  const recommendations: RecommendationActionItem[] = [];

  if (ctx.hasNoMealsYet) {
    if (ctx.nonMealKind !== "empty") {
      const nonMeal = buildNonMealPatch(ctx, ctx.nonMealKind);
      activeScenarios.push(...nonMeal.activeScenarios);
      recommendations.push(...nonMeal.recommendations);
    }
    const planRec = buildUnloggedPlanRecommendation(ctx);
    if (planRec) recommendations.push(planRec);
    return { activeScenarios, recommendations, suppressedCaveats: [] };
  }

  const firstMealOrBreakfast = buildFirstMealOrBreakfastRec(ctx);
  if (firstMealOrBreakfast) recommendations.push(firstMealOrBreakfast);

  if (ctx.lateNightCaveatActive) {
    activeScenarios.push({
      id: "late_heavy_meal",
      tone: "warning",
      title: { key: "aiRecommendation.scenarios.lateHeavyMeal" },
    });
    recommendations.push({
      id: "late_night_circadian",
      priority:
        ctx.input.clinicalFlags.diabetesOrInsulinResistance ||
        ctx.input.clinicalFlags.giRefluxOrIbs
          ? "high"
          : "medium",
      category: "timing",
      title: {
        key: "aiRecommendation.recs.lateHeavyDinnerTitle",
        params: { calories: Math.round(ctx.lateMealCalories) },
      },
      body: {
        key: "aiRecommendation.recs.lateHeavyDinnerBody",
        params: { calories: Math.round(ctx.lateMealCalories) },
      },
      actionTip: { key: "aiRecommendation.recs.lateHeavyDinnerAction" },
      evidenceSource: "AHA",
    });
  }

  const spacing = buildSpacingPatch(ctx);
  const pacing = buildPacingPatch(ctx);

  return {
    activeScenarios: [
      ...activeScenarios,
      ...spacing.activeScenarios,
      ...pacing.activeScenarios,
    ],
    recommendations: [
      ...recommendations,
      ...spacing.recommendations,
      ...pacing.recommendations,
    ],
    suppressedCaveats: [],
  };
};
