import { MealTime } from "@/src/screens/home/types";
import { isLocalTimePastFirstMealThreshold } from "../circadianProfile";
import type {
  DailyScenarioBadge,
  LocalizedTextRef,
  RecommendationActionItem,
} from "../types";
import type { NonMealKind, StageContext, StagePatch } from "./mealAnalysisStage";

const EMPTY_PATCH: StagePatch = {
  activeScenarios: [],
  recommendations: [],
  suppressedCaveats: [],
};

const STATIC_NON_MEAL_TEMPLATES: Record<
  Exclude<NonMealKind, "empty" | "water_only">,
  { badge: DailyScenarioBadge; rec: RecommendationActionItem }
> = {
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

const buildWaterOnlyPatch = (ctx: StageContext): StagePatch => {
  const waterMl = Math.round(ctx.input.waterMl);
  return {
    activeScenarios: [
      {
        id: "water_only_day",
        tone: "info",
        title: { key: "aiRecommendation.scenarios.waterOnly" },
      },
    ],
    recommendations: [
      {
        id: "water_only_status",
        priority: "info",
        category: "hydration",
        title: { key: "aiRecommendation.recs.waterOnlyTitle" },
        body: ctx.targetsConfigured
          ? {
              key: "aiRecommendation.recs.waterOnlyBody",
              params: { waterMl, waterTarget: ctx.waterTargetMl },
            }
          : {
              key: "aiRecommendation.recs.waterOnlyQualitativeBody",
              params: { waterMl },
            },
        actionTip: { key: "aiRecommendation.recs.waterOnlyAction" },
        evidenceSource: "ACSM / WHO",
      },
    ],
    suppressedCaveats: [],
  };
};

const buildNonMealPatch = (
  ctx: StageContext,
  kind: Exclude<NonMealKind, "empty">,
): StagePatch => {
  if (kind === "water_only") return buildWaterOnlyPatch(ctx);
  const entry = STATIC_NON_MEAL_TEMPLATES[kind];
  return {
    activeScenarios: [entry.badge],
    recommendations: [entry.rec],
    suppressedCaveats: [],
  };
};

const isPastDayPhase = ({
  timeOfDayPhase,
}: {
  timeOfDayPhase: StageContext["input"]["timeOfDayPhase"];
}): boolean => timeOfDayPhase === "past_day";

const isMiddayOrAfternoonPhase = ({
  timeOfDayPhase,
}: {
  timeOfDayPhase: StageContext["input"]["timeOfDayPhase"];
}): boolean => {
  if (timeOfDayPhase === "midday") return true;
  return timeOfDayPhase === "afternoon";
};

interface TimingRecMeta {
  id: string;
  priority: RecommendationActionItem["priority"];
  titleKey: string;
  actionKey: string;
  evidenceSource: string;
}

const TIMING_REC_META: Record<
  | "skippedBreakfast"
  | "morningStart"
  | "middayMissed"
  | "lateEmpty"
  | "unverifiedTime"
  | "unverifiedPast"
  | "lateFirstMeal",
  TimingRecMeta
> = {
  skippedBreakfast: {
    id: "skipped_breakfast_pattern",
    priority: "medium",
    titleKey: "aiRecommendation.recs.skippedBreakfastTitle",
    actionKey: "aiRecommendation.recs.skippedBreakfastAction",
    evidenceSource: "AHA",
  },
  morningStart: {
    id: "morning_start_fuel",
    priority: "high",
    titleKey: "aiRecommendation.recs.morningStartTitle",
    actionKey: "aiRecommendation.recs.morningStartAction",
    evidenceSource: "AHA / ISSN",
  },
  middayMissed: {
    id: "midday_missed_meals",
    priority: "high",
    titleKey: "aiRecommendation.recs.middayUnloggedTitle",
    actionKey: "aiRecommendation.recs.middayUnloggedAction",
    evidenceSource: "AHA",
  },
  lateEmpty: {
    id: "late_empty_log",
    priority: "high",
    titleKey: "aiRecommendation.recs.lateUnloggedTitle",
    actionKey: "aiRecommendation.recs.lateUnloggedAction",
    evidenceSource: "WHO / AHA",
  },
  unverifiedTime: {
    id: "day_plan_unverified_time",
    priority: "medium",
    titleKey: "aiRecommendation.recs.unverifiedPlanTitle",
    actionKey: "aiRecommendation.recs.unverifiedPlanAction",
    evidenceSource: "WHO / AHA",
  },
  unverifiedPast: {
    id: "day_plan_past_empty",
    priority: "medium",
    titleKey: "aiRecommendation.recs.pastEmptyTitle",
    actionKey: "aiRecommendation.recs.unverifiedPlanAction",
    evidenceSource: "WHO / AHA",
  },
  lateFirstMeal: {
    id: "late_first_meal_pacing",
    priority: "info",
    titleKey: "aiRecommendation.recs.lateFirstMealTitle",
    actionKey: "aiRecommendation.recs.lateFirstMealAction",
    evidenceSource: "ISSN / AHA",
  },
};

const buildTimingRecommendation = ({
  meta,
  body,
  titleParams,
}: {
  meta: TimingRecMeta;
  body: LocalizedTextRef;
  titleParams?: LocalizedTextRef["params"];
}): RecommendationActionItem => {
  const title: LocalizedTextRef = titleParams
    ? { key: meta.titleKey, params: titleParams }
    : { key: meta.titleKey };
  return {
    id: meta.id,
    priority: meta.priority,
    category: "timing",
    title,
    body,
    actionTip: { key: meta.actionKey },
    evidenceSource: meta.evidenceSource,
  };
};

const PLAN_BODY_KEYS = {
  unverified: {
    quantitativeKey: "aiRecommendation.recs.unverifiedPlanBody",
    qualitativeKey: "aiRecommendation.recs.unverifiedPlanQualitativeBody",
  },
  morning: {
    quantitativeKey: "aiRecommendation.recs.morningStartBody",
    qualitativeKey: "aiRecommendation.recs.morningStartQualitativeBody",
  },
  midday: {
    quantitativeKey: "aiRecommendation.recs.middayUnloggedBody",
    qualitativeKey: "aiRecommendation.recs.middayUnloggedQualitativeBody",
  },
} as const;

type PlanBodyKind = keyof typeof PLAN_BODY_KEYS;

const resolvePlanBodyParams = ({
  ctx,
  kind,
}: {
  ctx: StageContext;
  kind: PlanBodyKind;
}): LocalizedTextRef["params"] => {
  const calories = ctx.targetsSnapshot.caloriesTarget;
  if (kind !== "morning") return { calories };
  const protein = Math.max(
    20,
    Math.round(ctx.targetsSnapshot.proteinTarget * 0.25),
  );
  return { protein, calories };
};

const buildPlanBody = ({
  ctx,
  kind,
}: {
  ctx: StageContext;
  kind: PlanBodyKind;
}): LocalizedTextRef => {
  const keys = PLAN_BODY_KEYS[kind];
  if (!ctx.targetsConfigured) return { key: keys.qualitativeKey };
  return {
    key: keys.quantitativeKey,
    params: resolvePlanBodyParams({ ctx, kind }),
  };
};

const buildUnloggedPlanRecommendation = (
  ctx: StageContext,
): RecommendationActionItem | null => {
  const { timeBindingApplied, timeOfDayPhase, lifestyleFlags } = ctx.input;
  if (!timeBindingApplied) {
    const isPastDay = isPastDayPhase({ timeOfDayPhase });
    const meta = isPastDay
      ? TIMING_REC_META.unverifiedPast
      : TIMING_REC_META.unverifiedTime;
    const body = buildPlanBody({ ctx, kind: "unverified" });
    return buildTimingRecommendation({ meta, body });
  }
  if (timeOfDayPhase === "morning") {
    return buildTimingRecommendation({
      meta: TIMING_REC_META.morningStart,
      body: buildPlanBody({ ctx, kind: "morning" }),
    });
  }
  if (lifestyleFlags.ramadanFasting) return null;
  if (isMiddayOrAfternoonPhase({ timeOfDayPhase })) {
    return buildTimingRecommendation({
      meta: TIMING_REC_META.middayMissed,
      body: buildPlanBody({ ctx, kind: "midday" }),
    });
  }
  return buildTimingRecommendation({
    meta: TIMING_REC_META.lateEmpty,
    body: { key: "aiRecommendation.recs.lateUnloggedBody" },
  });
};

const isLateFirstMealWindow = ({
  timeOfDayPhase,
  firstMealLocalTime,
  circadianSchedule,
}: {
  timeOfDayPhase: StageContext["input"]["timeOfDayPhase"];
  firstMealLocalTime: string | null;
  circadianSchedule: StageContext["input"]["circadianSchedule"];
}): boolean => {
  if (timeOfDayPhase === "midday") return true;
  if (timeOfDayPhase === "afternoon") return true;
  if (timeOfDayPhase === "evening") return true;
  if (firstMealLocalTime === null) return false;
  return isLocalTimePastFirstMealThreshold(
    firstMealLocalTime,
    circadianSchedule,
  );
};

const isLateFirstMeal = (ctx: StageContext): boolean => {
  const { timeBindingApplied, timeOfDayPhase, lifestyleFlags, circadianSchedule } =
    ctx.input;
  if (!timeBindingApplied) return false;
  if (!ctx.isFirstMealOfDay) return false;
  if (ctx.isOverCalories) return false;
  if (lifestyleFlags.ramadanFasting) return false;
  if (lifestyleFlags.nightShift) return false;
  return isLateFirstMealWindow({
    timeOfDayPhase,
    firstMealLocalTime: ctx.dailyContext.firstMealLocalTime,
    circadianSchedule,
  });
};

const isBreakfastPatternInputEligible = ({
  ctx,
}: {
  ctx: StageContext;
}): boolean => {
  const { timeBindingApplied, lifestyleFlags } = ctx.input;
  if (!timeBindingApplied) return false;
  if (lifestyleFlags.ramadanFasting) return false;
  if (lifestyleFlags.nightShift) return false;
  if (lifestyleFlags.isFastingPattern) return false;
  return !ctx.isMeaningfullyOverCalories;
};

const hasLaterMainMealCalories = ({
  ctx,
  laterMainCalories,
}: {
  ctx: StageContext;
  laterMainCalories: number;
}): boolean => {
  if (ctx.lunchCalories > 0) return true;
  if (ctx.dinnerCalories > 0) return true;
  return laterMainCalories > 0;
};

const isBreakfastPatternPhase = ({
  timeOfDayPhase,
}: {
  timeOfDayPhase: StageContext["input"]["timeOfDayPhase"];
}): boolean => {
  if (timeOfDayPhase === "midday") return true;
  if (timeOfDayPhase === "afternoon") return true;
  return timeOfDayPhase === "evening";
};

const resolveBreakfastPatternSignals = ({ ctx }: { ctx: StageContext }) => {
  const breakfastConfigured = ctx.configuredMainSlots.includes(
    MealTime.Breakfast,
  );
  const firstConfiguredSlot = ctx.configuredMainSlots[0] ?? MealTime.Breakfast;
  const firstSlotCalories =
    ctx.mealCaloriesBySlot.get(firstConfiguredSlot) ?? ctx.breakfastCalories;
  const laterMainCalories = ctx.configuredMainSlots
    .slice(1)
    .reduce((sum, slot) => sum + (ctx.mealCaloriesBySlot.get(slot) ?? 0), 0);
  return { breakfastConfigured, firstSlotCalories, laterMainCalories };
};

const isSkippedBreakfastPattern = (ctx: StageContext): boolean => {
  if (!isBreakfastPatternInputEligible({ ctx })) return false;
  if (ctx.loggedMealsCount < 2) return false;
  const signals = resolveBreakfastPatternSignals({ ctx });
  if (!signals.breakfastConfigured) return false;
  if (signals.firstSlotCalories !== 0) return false;
  if (ctx.breakfastCalories !== 0) return false;
  if (
    !hasLaterMainMealCalories({
      ctx,
      laterMainCalories: signals.laterMainCalories,
    })
  ) {
    return false;
  }
  return isBreakfastPatternPhase({
    timeOfDayPhase: ctx.input.timeOfDayPhase,
  });
};

const resolveLateFirstMealBody = ({
  ctx,
}: {
  ctx: StageContext;
}): LocalizedTextRef => {
  const qualitative = {
    key: "aiRecommendation.recs.lateFirstMealQualitativeBody",
  };
  if (!ctx.targetsConfigured) return qualitative;
  if (ctx.remainingCalories === null) return qualitative;
  if (ctx.remainingProtein === null) return qualitative;
  return {
    key: "aiRecommendation.recs.lateFirstMealBody",
    params: {
      remainingCalories: ctx.remainingCalories,
      remainingProtein: ctx.remainingProtein,
    },
  };
};

const buildLateFirstMealRec = ({
  ctx,
}: {
  ctx: StageContext;
}): RecommendationActionItem => {
  const firstTime =
    ctx.dailyContext.firstMealLocalTime ?? ctx.input.localTime ?? "";
  return buildTimingRecommendation({
    meta: TIMING_REC_META.lateFirstMeal,
    body: resolveLateFirstMealBody({ ctx }),
    titleParams: { firstTime },
  });
};

const buildSkippedBreakfastRec = (): RecommendationActionItem =>
  buildTimingRecommendation({
    meta: TIMING_REC_META.skippedBreakfast,
    body: { key: "aiRecommendation.recs.skippedBreakfastBody" },
  });

const buildFirstMealOrBreakfastRec = (
  ctx: StageContext,
): RecommendationActionItem | null => {
  if (isLateFirstMeal(ctx)) return buildLateFirstMealRec({ ctx });
  if (isSkippedBreakfastPattern(ctx)) return buildSkippedBreakfastRec();
  return null;
};

interface SpacingVariant {
  id: string;
  tone: DailyScenarioBadge["tone"];
  scenarioKey: string;
  titleKey: string;
  bodyKey: string;
  actionKey: string;
}

const SPACING_VARIANTS: Record<"clustered" | "long_gap", SpacingVariant> = {
  clustered: {
    id: "meal_spacing_clustered",
    tone: "warning",
    scenarioKey: "aiRecommendation.scenarios.mealClustered",
    titleKey: "aiRecommendation.recs.mealClusteredTitle",
    bodyKey: "aiRecommendation.recs.mealClusteredBody",
    actionKey: "aiRecommendation.recs.mealClusteredAction",
  },
  long_gap: {
    id: "meal_spacing_long_gap",
    tone: "info",
    scenarioKey: "aiRecommendation.scenarios.mealLongGap",
    titleKey: "aiRecommendation.recs.mealLongGapTitle",
    bodyKey: "aiRecommendation.recs.mealLongGapBody",
    actionKey: "aiRecommendation.recs.mealLongGapAction",
  },
};

const resolveClusteredGap = ({
  mealTimeline,
}: {
  mealTimeline: StageContext["mealTimeline"];
}): number | null => {
  if (mealTimeline.spacingPattern !== "clustered") return null;
  return mealTimeline.minGapHours;
};

const resolveLongGap = ({
  mealTimeline,
  isRamadanFasting,
}: {
  mealTimeline: StageContext["mealTimeline"];
  isRamadanFasting: boolean;
}): number | null => {
  if (mealTimeline.spacingPattern !== "long_gap") return null;
  if (mealTimeline.maxGapHours === null) return null;
  if (isRamadanFasting) return null;
  return mealTimeline.maxGapHours;
};

const buildSpacingScenarioPatch = ({
  variant,
  gap,
  count,
}: {
  variant: SpacingVariant;
  gap: number;
  count: number;
}): StagePatch => {
  const gapParams = { gap };
  return {
    activeScenarios: [
      {
        id: variant.id,
        tone: variant.tone,
        title: { key: variant.scenarioKey },
      },
    ],
    recommendations: [
      {
        id: variant.id,
        priority: "medium",
        category: "timing",
        title: { key: variant.titleKey, params: gapParams },
        body: {
          key: variant.bodyKey,
          params: { gap, count },
        },
        actionTip: { key: variant.actionKey },
        evidenceSource: "AHA / ISSN",
      },
    ],
    suppressedCaveats: [],
  };
};

const buildSpacingPatch = (ctx: StageContext): StagePatch => {
  const { mealTimeline } = ctx;
  const clusteredGap = resolveClusteredGap({ mealTimeline });
  if (clusteredGap !== null) {
    return buildSpacingScenarioPatch({
      variant: SPACING_VARIANTS.clustered,
      gap: clusteredGap,
      count: mealTimeline.entries.length,
    });
  }
  const longGap = resolveLongGap({
    mealTimeline,
    isRamadanFasting: ctx.input.lifestyleFlags.ramadanFasting,
  });
  if (longGap !== null) {
    return buildSpacingScenarioPatch({
      variant: SPACING_VARIANTS.long_gap,
      gap: longGap,
      count: mealTimeline.entries.length,
    });
  }
  return { activeScenarios: [], recommendations: [], suppressedCaveats: [] };
};

const buildLateLowBudgetPatch = ({
  pct,
  remainingCalories,
}: {
  pct: number;
  remainingCalories: number;
}): StagePatch => ({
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
});

const buildFrontLoadedPatch = ({
  ctx,
  pct,
  remainingCalories,
}: {
  ctx: StageContext;
  pct: number;
  remainingCalories: number;
}): StagePatch => {
  const sharedParams = {
    pct,
    hoursUntilBed: ctx.input.hoursUntilBedtime ?? 0,
    bedtime: ctx.input.circadianSchedule.bedLocalTime,
    eveningStart: ctx.input.circadianSchedule.eveningStartLocalTime,
  };
  const priority = pct >= 80 ? "high" : "medium";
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
        priority,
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
};

interface EarlyDensityInputs {
  remainingBudgetRatio: number;
  remainingCalories: number;
  remainingProtein: number;
}

const resolveEarlyDensityInputs = ({
  ctx,
}: {
  ctx: StageContext;
}): EarlyDensityInputs | null => {
  if (ctx.evaluationScope !== "partial_day") return null;
  if (!ctx.input.timeBindingApplied) return null;
  if (ctx.expectedRemainingMeals < 1) return null;
  const remainingBudgetRatio = ctx.remainingBudgetRatio;
  if (remainingBudgetRatio === null) return null;
  const remainingCalories = ctx.remainingCalories;
  if (remainingCalories === null) return null;
  const remainingProtein = ctx.remainingProtein;
  if (remainingProtein === null) return null;
  return { remainingBudgetRatio, remainingCalories, remainingProtein };
};

interface EarlyDensityVariant {
  id: string;
  titleKey: string;
  bodyKey: string;
  actionKey: string;
  evidenceSource: string;
}

const EARLY_DENSITY_VARIANTS: Record<"light" | "heavy", EarlyDensityVariant> = {
  light: {
    id: "early_light_density_need",
    titleKey: "aiRecommendation.recs.earlyLightDensityTitle",
    bodyKey: "aiRecommendation.recs.earlyLightDensityBody",
    actionKey: "aiRecommendation.recs.earlyLightDensityAction",
    evidenceSource: "ISSN / WHO",
  },
  heavy: {
    id: "early_heavy_density_need",
    titleKey: "aiRecommendation.recs.earlyHeavyDensityTitle",
    bodyKey: "aiRecommendation.recs.earlyHeavyDensityBody",
    actionKey: "aiRecommendation.recs.earlyHeavyDensityAction",
    evidenceSource: "WHO / AHA",
  },
};

const resolveEarlyDensityVariant = ({
  remainingBudgetRatio,
}: {
  remainingBudgetRatio: number;
}): EarlyDensityVariant => {
  if (remainingBudgetRatio >= 0.6) return EARLY_DENSITY_VARIANTS.light;
  return EARLY_DENSITY_VARIANTS.heavy;
};

const buildEarlyDensityPatch = (ctx: StageContext): StagePatch | null => {
  const inputs = resolveEarlyDensityInputs({ ctx });
  if (!inputs) return null;
  const variant = resolveEarlyDensityVariant({
    remainingBudgetRatio: inputs.remainingBudgetRatio,
  });
  return {
    activeScenarios: [],
    recommendations: [
      {
        id: variant.id,
        priority: "info",
        category: "macros",
        title: { key: variant.titleKey },
        body: {
          key: variant.bodyKey,
          params: {
            remainingCalories: inputs.remainingCalories,
            remainingProtein: inputs.remainingProtein,
          },
        },
        actionTip: { key: variant.actionKey },
        evidenceSource: variant.evidenceSource,
      },
    ],
    suppressedCaveats: [],
  };
};

const buildPacingPatch = (ctx: StageContext): StagePatch => {
  const { mealTimeline, isOverCalories, targetsConfigured, remainingCalories } = ctx;
  if (isOverCalories) return EMPTY_PATCH;
  if (!targetsConfigured) return EMPTY_PATCH;
  if (remainingCalories === null) return EMPTY_PATCH;
  const pct = mealTimeline.consumedBudgetPct ?? 0;
  if (mealTimeline.pacingStatus === "late_low_budget") {
    return buildLateLowBudgetPatch({ pct, remainingCalories });
  }
  if (mealTimeline.pacingStatus === "front_loaded") {
    return buildFrontLoadedPatch({ ctx, pct, remainingCalories });
  }
  return buildEarlyDensityPatch(ctx) ?? EMPTY_PATCH;
};

const isLatePhaseForTone = ({
  timeOfDayPhase,
}: {
  timeOfDayPhase: StageContext["input"]["timeOfDayPhase"];
}): boolean => {
  if (timeOfDayPhase === "afternoon") return true;
  if (timeOfDayPhase === "evening") return true;
  return timeOfDayPhase === "night";
};

const resolvePhaseTone = (ctx: StageContext): "warning" | "info" => {
  const { timeBindingApplied, timeOfDayPhase } = ctx.input;
  if (!timeBindingApplied) return "info";
  if (!ctx.hasNoMealsYet) return "info";
  if (!isLatePhaseForTone({ timeOfDayPhase })) return "info";
  return "warning";
};

const buildLateHeavyDinnerPatch = (ctx: StageContext): StagePatch => {
  if (!ctx.lateNightCaveatActive) return EMPTY_PATCH;
  const calories = Math.round(ctx.lateMealCalories);
  const { clinicalFlags } = ctx.input;
  const isHighPriority =
    clinicalFlags.diabetesOrInsulinResistance || clinicalFlags.giRefluxOrIbs;
  return {
    activeScenarios: [
      {
        id: "late_heavy_meal",
        tone: "warning",
        title: { key: "aiRecommendation.scenarios.lateHeavyMeal" },
      },
    ],
    recommendations: [
      {
        id: "late_night_circadian",
        priority: isHighPriority ? "high" : "medium",
        category: "timing",
        title: {
          key: "aiRecommendation.recs.lateHeavyDinnerTitle",
          params: { calories },
        },
        body: {
          key: "aiRecommendation.recs.lateHeavyDinnerBody",
          params: { calories },
        },
        actionTip: { key: "aiRecommendation.recs.lateHeavyDinnerAction" },
        evidenceSource: "AHA",
      },
    ],
    suppressedCaveats: [],
  };
};

export const buildTimingAndNonMealPatch = (ctx: StageContext): StagePatch => {
  const goal = ctx.input.nutritionState.profile.goal;
  const { timeOfDayPhase } = ctx.input;
  const activeScenarios: DailyScenarioBadge[] = [
    {
      id: `goal_${goal}`,
      tone: "info",
      title: { key: `aiRecommendation.scenarios.goal.${goal}` },
    },
    {
      id: `phase_${timeOfDayPhase}`,
      tone: resolvePhaseTone(ctx),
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

  const lateDinner = buildLateHeavyDinnerPatch(ctx);
  const spacing = buildSpacingPatch(ctx);
  const pacing = buildPacingPatch(ctx);

  return {
    activeScenarios: [
      ...activeScenarios,
      ...lateDinner.activeScenarios,
      ...spacing.activeScenarios,
      ...pacing.activeScenarios,
    ],
    recommendations: [
      ...recommendations,
      ...lateDinner.recommendations,
      ...spacing.recommendations,
      ...pacing.recommendations,
    ],
    suppressedCaveats: [],
  };
};
