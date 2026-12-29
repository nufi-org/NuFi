import type {
  DailyScenarioBadge,
  RecommendationActionItem,
  SuppressedCaveat,
} from "../types";
import {
  EMPTY_STAGE_PATCH,
  mergeStagePatches,
  type StageContext,
  type StagePatch,
} from "./mealAnalysisStage";

type StageRefs = { ctx: StageContext };

const isMorningPreWorkout = ({ ctx }: StageRefs): boolean => {
  const { sportContext, timeOfDayPhase } = ctx.input;
  if (timeOfDayPhase !== "morning") return false;
  return ctx.breakfastCalories < 150;
};

const isPreWorkoutWindow = (ctx: StageContext): boolean => {
  const { sportContext, timeOfDayPhase } = ctx.input;
  if (sportContext.workoutTiming === "afternoon") {
    return timeOfDayPhase === "morning" || timeOfDayPhase === "midday";
  }
  if (sportContext.workoutTiming === "evening") {
    return timeOfDayPhase !== "evening" && timeOfDayPhase !== "night";
  }
  if (sportContext.workoutTiming !== "morning") return false;
  return isMorningPreWorkout({ ctx });
};

const buildEnduranceDisciplineRec = ({
  ctx,
}: StageRefs): RecommendationActionItem => {
  const { sportContext } = ctx.input;
  const isLongSession = sportContext.durationMinutes >= 60;
  const isHighPriority =
    isLongSession || sportContext.exertionTier === "high";
  return {
    id: "sport_endurance_fuel",
    priority: isHighPriority ? "high" : "medium",
    category: "sport",
    title: { key: "aiRecommendation.recs.enduranceFuelTitle" },
    body: {
      key: isLongSession
        ? "aiRecommendation.recs.enduranceLongBody"
        : "aiRecommendation.recs.enduranceStandardBody",
      params: {
        minutes: sportContext.durationMinutes,
        sweat: sportContext.dailySweatMinutes,
      },
    },
    actionTip: { key: "aiRecommendation.recs.enduranceFuelAction" },
    evidenceSource: "ISSN / ACSM",
  };
};

const buildResistanceDisciplineRec = ({
  ctx,
  preWorkout,
}: StageRefs & { preWorkout: boolean }): RecommendationActionItem => {
  const { sportContext, nutritionState } = ctx.input;
  const perMeal = Math.max(
    22,
    Math.round(nutritionState.profile.weightKg * 0.32),
  );
  return {
    id: "sport_resistance_mps",
    priority: "high",
    category: "sport",
    title: { key: "aiRecommendation.recs.resistanceMpsTitle" },
    body: {
      key: preWorkout
        ? "aiRecommendation.recs.resistancePreBody"
        : "aiRecommendation.recs.resistancePostBody",
      params: { perMeal, totalProtein: ctx.targetsSnapshot.proteinTarget },
    },
    actionTip: { key: "aiRecommendation.recs.resistanceMpsAction" },
    evidenceSource: "ISSN",
  };
};

const buildExplosiveDisciplineRec = ({
  ctx,
}: StageRefs): RecommendationActionItem => {
  const { sportContext } = ctx.input;
  return {
    id: "sport_explosive_fuel",
    priority: "high",
    category: "sport",
    title: { key: "aiRecommendation.recs.explosiveFuelTitle" },
    body: {
      key: "aiRecommendation.recs.explosiveFuelBody",
      params: { minutes: sportContext.durationMinutes },
    },
    actionTip: { key: "aiRecommendation.recs.explosiveFuelAction" },
    evidenceSource: "ISSN / ACSM",
  };
};

const buildMobilityDisciplineRec = (): RecommendationActionItem => ({
  id: "sport_mobility_support",
  priority: "info",
  category: "sport",
  title: { key: "aiRecommendation.recs.mobilityTitle" },
  body: { key: "aiRecommendation.recs.mobilityBody" },
  actionTip: { key: "aiRecommendation.recs.mobilityAction" },
  evidenceSource: "ACSM",
});

const buildMixedDisciplineRec = ({
  ctx,
  preWorkout,
}: StageRefs & { preWorkout: boolean }): RecommendationActionItem => ({
  id: "sport_mixed_fuel",
  priority: "medium",
  category: "sport",
  title: { key: "aiRecommendation.recs.mixedSportTitle" },
  body: {
    key: preWorkout
      ? "aiRecommendation.recs.mixedSportPreBody"
      : "aiRecommendation.recs.mixedSportPostBody",
    params: { protein: ctx.targetsSnapshot.proteinTarget },
  },
  actionTip: { key: "aiRecommendation.recs.mixedSportAction" },
  evidenceSource: "ISSN / ACSM",
});

const buildTrainingDisciplineRec = (
  ctx: StageContext,
): RecommendationActionItem => {
  const preWorkout = isPreWorkoutWindow(ctx);
  switch (ctx.input.sportContext.discipline) {
    case "endurance":
      return buildEnduranceDisciplineRec({ ctx });
    case "resistance":
      return buildResistanceDisciplineRec({ ctx, preWorkout });
    case "explosive":
      return buildExplosiveDisciplineRec({ ctx });
    case "mobility":
      return buildMobilityDisciplineRec();
    default:
      return buildMixedDisciplineRec({ ctx, preWorkout });
  }
};

const isMissedWorkoutDay = ({ ctx }: StageRefs): boolean => {
  const { sportContext, dayEntry } = ctx.input;
  if (sportContext.adherenceStatus !== "missed") return false;
  return dayEntry?.hasTraining === true;
};

const buildMissedWorkoutPatch = ({ ctx }: StageRefs): StagePatch => ({
  activeScenarios: [
    {
      id: "missed_workout",
      tone: "warning",
      title: { key: "aiRecommendation.scenarios.missedWorkout" },
    },
  ],
  recommendations: [
    {
      id: "missed_workout_adjustment",
      priority: "medium",
      category: "sport",
      title: { key: "aiRecommendation.recs.missedWorkoutTitle" },
      body: {
        key: "aiRecommendation.recs.missedWorkoutBody",
        params: { protein: ctx.targetsSnapshot.proteinTarget },
      },
      actionTip: { key: "aiRecommendation.recs.missedWorkoutAction" },
      evidenceSource: "ISSN",
    },
  ],
  suppressedCaveats: [],
});

const buildTrainingDayRecommendations = ({
  ctx,
}: StageRefs): RecommendationActionItem[] => {
  if (ctx.isMeaningfullyOverCalories) return [];
  return [buildTrainingDisciplineRec(ctx)];
};

const buildTrainingDayPatch = ({ ctx }: StageRefs): StagePatch => {
  const { discipline } = ctx.input.sportContext;
  return {
    activeScenarios: [
      {
        id: `sport_${discipline}`,
        tone: "positive",
        title: { key: `aiRecommendation.scenarios.sport.${discipline}` },
      },
    ],
    recommendations: buildTrainingDayRecommendations({ ctx }),
    suppressedCaveats: [],
  };
};

const isRestDayNeatNeeded = ({ ctx }: StageRefs): boolean => {
  const { sportContext } = ctx.input;
  if (ctx.isMeaningfullyOverCalories) return false;
  if (sportContext.steps >= 5000) return false;
  return ctx.foodQualitySummary.totalFoodItems > 0;
};

const buildRestDayNeatRec = ({ ctx }: StageRefs): RecommendationActionItem => ({
  id: "rest_day_neat",
  priority: "info",
  category: "sport",
  title: { key: "aiRecommendation.recs.restDayTitle" },
  body: {
    key: "aiRecommendation.recs.restDayBody",
    params: { protein: ctx.targetsSnapshot.proteinTarget },
  },
  actionTip: { key: "aiRecommendation.recs.restDayAction" },
  evidenceSource: "WHO / ISSN",
});

const buildSportPatch = (ctx: StageContext): StagePatch => {
  if (isMissedWorkoutDay({ ctx })) return buildMissedWorkoutPatch({ ctx });
  if (ctx.input.sportContext.hasTrainingToday) {
    return buildTrainingDayPatch({ ctx });
  }
  const recommendations = isRestDayNeatNeeded({ ctx })
    ? [buildRestDayNeatRec({ ctx })]
    : [];
  return {
    activeScenarios: [
      {
        id: "rest_day",
        tone: "info",
        title: { key: "aiRecommendation.scenarios.restDay" },
      },
    ],
    recommendations,
    suppressedCaveats: [],
  };
};

const appendUltraProcessedState = ({
  ctx,
  activeScenarios,
  recommendations,
}: StageRefs & {
  activeScenarios: DailyScenarioBadge[];
  recommendations: RecommendationActionItem[];
}): void => {
  const { foodQualitySummary, isMeaningfullyOverCalories } = ctx;
  activeScenarios.push({
    id: "ultra_processed_alert",
    tone: "warning",
    title: { key: "aiRecommendation.scenarios.ultraProcessedAlert" },
  });
  recommendations.push({
    id: "food_quality_ultra_processed",
    priority: "high",
    category: "food_quality",
    title: { key: "aiRecommendation.recs.ultraProcessedTitle" },
    body: {
      key: "aiRecommendation.recs.ultraProcessedBody",
      params: {
        pct: foodQualitySummary.processedCaloriesPct,
        count: foodQualitySummary.ultraProcessedCount,
      },
    },
    actionTip: {
      key: isMeaningfullyOverCalories
        ? "aiRecommendation.recs.ultraProcessedTomorrowAction"
        : "aiRecommendation.recs.ultraProcessedAction",
    },
    evidenceSource: "NIH (Hall 2019) / WHO",
  });
};

const appendWholeFoodState = ({
  ctx,
  activeScenarios,
  suppressedCaveats,
}: StageRefs & {
  activeScenarios: DailyScenarioBadge[];
  suppressedCaveats: SuppressedCaveat[];
}): void => {
  if (ctx.isOverCalories) {
    suppressedCaveats.push({
      id: "whole_food_halo_badge",
      reason: "Whole/homemade food share cannot mask a calorie budget overrun",
      supersededBy: "over_budget_goal_guardrails",
    });
    return;
  }
  activeScenarios.push({
    id: "whole_food_strong",
    tone: "positive",
    title: { key: "aiRecommendation.scenarios.wholeFoodStrong" },
  });
};

const appendQualityStyleState = ({
  ctx,
  activeScenarios,
  recommendations,
  suppressedCaveats,
}: StageRefs & {
  activeScenarios: DailyScenarioBadge[];
  recommendations: RecommendationActionItem[];
  suppressedCaveats: SuppressedCaveat[];
}): void => {
  const { foodQualitySummary } = ctx;
  if (foodQualitySummary.ultraProcessedCount > 0) {
    appendUltraProcessedState({ ctx, activeScenarios, recommendations });
    return;
  }
  if (foodQualitySummary.wholeCaloriesPct < 65) return;
  appendWholeFoodState({ ctx, activeScenarios, suppressedCaveats });
};

const isFreeSugarLimitExceeded = ({ ctx }: StageRefs): boolean => {
  const { clinicalFlags } = ctx.input;
  const { foodQualitySummary } = ctx;
  const pct = foodQualitySummary.freeSugarPctOfEnergy;
  if (pct >= 10) return true;
  if (!clinicalFlags.diabetesOrInsulinResistance) return false;
  return pct >= 6;
};

const appendFreeSugarRecommendation = ({
  ctx,
  recommendations,
}: StageRefs & { recommendations: RecommendationActionItem[] }): void => {
  if (!isFreeSugarLimitExceeded({ ctx })) return;
  const { clinicalFlags } = ctx.input;
  const { foodQualitySummary } = ctx;
  const pct = foodQualitySummary.freeSugarPctOfEnergy;
  recommendations.push({
    id: "who_free_sugar_limit",
    priority: clinicalFlags.diabetesOrInsulinResistance ? "high" : "medium",
    category: "food_quality",
    title: {
      key: "aiRecommendation.recs.freeSugarTitle",
      params: { pct },
    },
    body: {
      key: "aiRecommendation.recs.freeSugarBody",
      params: { pct },
    },
    actionTip: {
      key: ctx.isMeaningfullyOverCalories
        ? "aiRecommendation.recs.freeSugarResetAction"
        : "aiRecommendation.recs.freeSugarAction",
    },
    evidenceSource: "WHO / Cleveland Clinic",
  });
};

const isFatQualityAlert = ({ ctx }: StageRefs): boolean => {
  const { clinicalFlags } = ctx.input;
  const { foodQualitySummary } = ctx;
  if (foodQualitySummary.transFatGrams >= 0.5) return true;
  const satThreshold = clinicalFlags.dyslipidemia ? 6.5 : 10;
  return foodQualitySummary.satFatPctOfEnergy >= satThreshold;
};

const appendFatQualityRecommendation = ({
  ctx,
  recommendations,
}: StageRefs & { recommendations: RecommendationActionItem[] }): void => {
  if (!isFatQualityAlert({ ctx })) return;
  const { clinicalFlags } = ctx.input;
  const { foodQualitySummary } = ctx;
  const satParams = {
    satPct: foodQualitySummary.satFatPctOfEnergy,
    trans: foodQualitySummary.transFatGrams,
  };
  const isHighFatPriority =
    foodQualitySummary.transFatGrams >= 0.5 || clinicalFlags.dyslipidemia;
  recommendations.push({
    id: "who_fats_quality",
    priority: isHighFatPriority ? "high" : "medium",
    category: "food_quality",
    title: {
      key: "aiRecommendation.recs.satTransFatTitle",
      params: satParams,
    },
    body: {
      key: "aiRecommendation.recs.satTransFatBody",
      params: satParams,
    },
    actionTip: {
      key: ctx.isMeaningfullyOverCalories
        ? "aiRecommendation.recs.satTransFatResetAction"
        : "aiRecommendation.recs.satTransFatAction",
    },
    evidenceSource: clinicalFlags.dyslipidemia ? "AHA" : "WHO",
  });
};

const isFiberGapIndicated = ({ ctx }: StageRefs): boolean => {
  if (ctx.isMeaningfullyOverCalories) return false;
  if (ctx.caloriesConsumed < 450) return false;
  return ctx.foodQualitySummary.fiberPer1000Kcal < 10;
};

const appendFiberGapRecommendation = ({
  ctx,
  recommendations,
}: StageRefs & { recommendations: RecommendationActionItem[] }): void => {
  if (!isFiberGapIndicated({ ctx })) return;
  recommendations.push({
    id: "fiber_produce_gap",
    priority: "medium",
    category: "food_quality",
    title: { key: "aiRecommendation.recs.fiberGapTitle" },
    body: {
      key: "aiRecommendation.recs.fiberGapBody",
      params: {
        consumed: Math.round(ctx.fiberConsumed),
        target: ctx.targetsSnapshot.fiberTarget,
      },
    },
    actionTip: { key: "aiRecommendation.recs.fiberGapAction" },
    evidenceSource: "WHO / IOM",
  });
};

const buildFoodQualityPatch = (ctx: StageContext): StagePatch => {
  if (ctx.foodQualitySummary.totalFoodItems === 0) return EMPTY_STAGE_PATCH;
  const activeScenarios: DailyScenarioBadge[] = [];
  const recommendations: RecommendationActionItem[] = [];
  const suppressedCaveats: SuppressedCaveat[] = [];
  appendQualityStyleState({
    ctx,
    activeScenarios,
    recommendations,
    suppressedCaveats,
  });
  appendFreeSugarRecommendation({ ctx, recommendations });
  appendFatQualityRecommendation({ ctx, recommendations });
  appendFiberGapRecommendation({ ctx, recommendations });
  return { activeScenarios, recommendations, suppressedCaveats };
};

const buildProteinExceededRecommendation = ({
  ctx,
}: StageRefs): RecommendationActionItem => {
  const { clinicalFlags } = ctx.input;
  return {
    id: "protein_limit_exceeded",
    priority: clinicalFlags.kidneyCaution ? "high" : "medium",
    category: "macros",
    title: {
      key: "aiRecommendation.recs.proteinExcessTitle",
      params: { over: Math.round(ctx.proteinOver) },
    },
    body: {
      key: "aiRecommendation.recs.proteinExcessBody",
      params: {
        consumed: ctx.targetsSnapshot.proteinConsumed,
        target: ctx.targetsSnapshot.proteinTarget,
      },
    },
    actionTip: {
      key: clinicalFlags.kidneyCaution
        ? "aiRecommendation.recs.proteinExcessKidneyAction"
        : "aiRecommendation.recs.proteinExcessAction",
    },
    evidenceSource: clinicalFlags.kidneyCaution
      ? "KDIGO"
      : "ISSN / Mayo Clinic",
  };
};

const buildProteinExceededPatch = ({ ctx }: StageRefs): StagePatch => {
  const { clinicalFlags } = ctx.input;
  return {
    activeScenarios: [
      {
        id: "protein_exceeded",
        tone: clinicalFlags.kidneyCaution ? "critical" : "warning",
        title: { key: "aiRecommendation.scenarios.proteinExceeded" },
      },
    ],
    recommendations: [buildProteinExceededRecommendation({ ctx })],
    suppressedCaveats: [],
  };
};

const isLaterInDayPhase = ({
  timeOfDayPhase,
}: {
  timeOfDayPhase: StageContext["input"]["timeOfDayPhase"];
}): boolean => {
  if (timeOfDayPhase === "afternoon") return true;
  if (timeOfDayPhase === "evening") return true;
  return timeOfDayPhase === "past_day";
};

const buildProteinGapTomorrowRecommendation = ({
  ctx,
}: StageRefs): RecommendationActionItem => {
  const { isPlantBased } = ctx.input;
  return {
    id: "protein_gap_tomorrow",
    priority: "info",
    category: "macros",
    title: { key: "aiRecommendation.recs.proteinGapTomorrowTitle" },
    body: {
      key: "aiRecommendation.recs.proteinGapTomorrowBody",
      params: {
        consumed: ctx.targetsSnapshot.proteinConsumed,
        target: ctx.targetsSnapshot.proteinTarget,
      },
    },
    actionTip: {
      key: isPlantBased
        ? "aiRecommendation.recs.proteinGapTomorrowPlantAction"
        : "aiRecommendation.recs.proteinGapTomorrowAction",
    },
    evidenceSource: "Harvard Health / ISSN",
  };
};

const buildProteinGapTomorrowPatch = ({ ctx }: StageRefs): StagePatch => ({
  activeScenarios: [],
  recommendations: [buildProteinGapTomorrowRecommendation({ ctx })],
  suppressedCaveats: [],
});

const resolveProteinGapActionKey = ({
  isVegan,
  isVegetarian,
}: {
  isVegan: boolean;
  isVegetarian: boolean;
}): string => {
  if (isVegan) return "aiRecommendation.recs.proteinGapPlantAction";
  if (isVegetarian) return "aiRecommendation.recs.proteinGapVegetarianAction";
  return "aiRecommendation.recs.proteinGapAction";
};

const buildProteinGapPatch = ({
  ctx,
  remainingProtein,
}: StageRefs & { remainingProtein: number }): StagePatch => {
  const { isVegan, isVegetarian } = ctx.input;
  return {
    activeScenarios: [],
    recommendations: [
      {
        id: "protein_gap",
        priority: "high",
        category: "macros",
        title: { key: "aiRecommendation.recs.proteinGapTitle" },
        body: {
          key: "aiRecommendation.recs.proteinGapBody",
          params: {
            consumed: ctx.targetsSnapshot.proteinConsumed,
            target: ctx.targetsSnapshot.proteinTarget,
            remaining: remainingProtein,
          },
        },
        actionTip: {
          key: resolveProteinGapActionKey({ isVegan, isVegetarian }),
        },
        evidenceSource: "ISSN",
      },
    ],
    suppressedCaveats: [],
  };
};

const buildProteinMacroPatch = (ctx: StageContext): StagePatch => {
  if (ctx.isOverProtein) return buildProteinExceededPatch({ ctx });
  const remainingProtein = Math.max(
    0,
    ctx.targetsSnapshot.proteinTarget - ctx.targetsSnapshot.proteinConsumed,
  );
  if (remainingProtein < 25) return EMPTY_STAGE_PATCH;
  if (!isLaterInDayPhase({ timeOfDayPhase: ctx.input.timeOfDayPhase })) {
    return EMPTY_STAGE_PATCH;
  }
  if (ctx.isMeaningfullyOverCalories) {
    return buildProteinGapTomorrowPatch({ ctx });
  }
  return buildProteinGapPatch({ ctx, remainingProtein });
};

const isUrgentCalorieOver = ({ ctx }: StageRefs): boolean => {
  const { nutritionState } = ctx.input;
  const over = ctx.caloriesOver;
  if (over >= 300) return true;
  if (nutritionState.profile.goal === "cut") return over >= 100;
  if (nutritionState.profile.goal === "maintain") return over >= 200;
  return false;
};

const isCriticalCalorieTone = ({
  ctx,
  isUrgentOver,
}: StageRefs & { isUrgentOver: boolean }): boolean => {
  if (ctx.caloriesOver >= 500) return true;
  return isUrgentOver;
};

const buildCalorieSurplusPatch = ({ ctx }: StageRefs): StagePatch => {
  const isUrgentOver = isUrgentCalorieOver({ ctx });
  const isCritical = isCriticalCalorieTone({ ctx, isUrgentOver });
  const roundedOver = Math.round(ctx.caloriesOver);
  return {
    activeScenarios: [
      {
        id: "calorie_limit_exceeded",
        tone: isCritical ? "critical" : "warning",
        title: { key: "aiRecommendation.scenarios.calorieLimitExceeded" },
      },
    ],
    recommendations: [
      {
        id: "calorie_surplus_alert",
        priority: isUrgentOver ? "high" : "medium",
        category: "macros",
        title: {
          key: "aiRecommendation.recs.calorieSurplusTitle",
          params: { over: roundedOver },
        },
        body: {
          key: "aiRecommendation.recs.calorieSurplusBody",
          params: {
            over: roundedOver,
            target: ctx.targetsSnapshot.caloriesTarget,
          },
        },
        actionTip: {
          key: ctx.isOverWater
            ? "aiRecommendation.recs.calorieSurplusNoExtraWaterAction"
            : "aiRecommendation.recs.calorieSurplusAction",
        },
        evidenceSource: "Harvard Health / Mayo Clinic / Cleveland Clinic",
      },
    ],
    suppressedCaveats: [],
  };
};

const buildSevereUndereatingPatch = ({ ctx }: StageRefs): StagePatch => {
  const { clinicalFlags } = ctx.input;
  const isDiabetes = clinicalFlags.diabetesOrInsulinResistance;
  return {
    activeScenarios: [
      {
        id: "severe_undereating",
        tone: isDiabetes ? "critical" : "warning",
        title: { key: "aiRecommendation.scenarios.severeUndereating" },
      },
    ],
    recommendations: [
      {
        id: "severe_undereating",
        priority: "high",
        category: "macros",
        title: {
          key: "aiRecommendation.recs.severeUndereatingTitle",
          params: { consumed: ctx.targetsSnapshot.caloriesConsumed },
        },
        body: {
          key: isDiabetes
            ? "aiRecommendation.recs.severeUndereatingDiabetesBody"
            : "aiRecommendation.recs.severeUndereatingBody",
          params: {
            consumed: ctx.targetsSnapshot.caloriesConsumed,
            target: ctx.targetsSnapshot.caloriesTarget,
          },
        },
        actionTip: { key: "aiRecommendation.recs.severeUndereatingAction" },
        evidenceSource: isDiabetes ? "ADA" : "Harvard Health / NIH",
      },
    ],
    suppressedCaveats: [],
  };
};

const isBulkUnderTarget = ({
  ctx,
  remainingCalories,
}: StageRefs & { remainingCalories: number }): boolean => {
  const { goal } = ctx.input.nutritionState.profile;
  if (goal !== "bulk") return false;
  if (remainingCalories < 450) return false;
  const phase = ctx.input.timeOfDayPhase;
  return phase === "evening" || phase === "night";
};

const buildBulkUnderPatch = ({
  remainingCalories,
}: {
  remainingCalories: number;
}): StagePatch => ({
  activeScenarios: [],
  recommendations: [
    {
      id: "bulk_calorie_under",
      priority: "medium",
      category: "macros",
      title: { key: "aiRecommendation.recs.bulkUnderTitle" },
      body: {
        key: "aiRecommendation.recs.bulkUnderBody",
        params: { remaining: Math.round(remainingCalories) },
      },
      actionTip: { key: "aiRecommendation.recs.bulkUnderAction" },
      evidenceSource: "ISSN",
    },
  ],
  suppressedCaveats: [],
});

const buildCalorieMacroPatch = (ctx: StageContext): StagePatch => {
  if (ctx.isOverCalories) return buildCalorieSurplusPatch({ ctx });
  if (ctx.severeUndereating) return buildSevereUndereatingPatch({ ctx });
  const remainingCalories =
    ctx.targetsSnapshot.caloriesTarget - ctx.targetsSnapshot.caloriesConsumed;
  if (isBulkUnderTarget({ ctx, remainingCalories })) {
    return buildBulkUnderPatch({ remainingCalories });
  }
  return EMPTY_STAGE_PATCH;
};

const buildDietBreakPatch = (ctx: StageContext): StagePatch =>
  ctx.input.nutritionPlan.calibration?.dietBreakRecommended
    ? {
        activeScenarios: [
          {
            id: "diet_break_recommended",
            tone: "info",
            title: { key: "aiRecommendation.scenarios.dietBreak" },
          },
        ],
        recommendations: [
          {
            id: "calibration_diet_break",
            priority: "medium",
            category: "macros",
            title: { key: "aiRecommendation.recs.dietBreakTitle" },
            body: { key: "aiRecommendation.recs.dietBreakBody" },
            actionTip: { key: "aiRecommendation.recs.dietBreakAction" },
            evidenceSource: "ISSN",
          },
        ],
        suppressedCaveats: [],
      }
    : EMPTY_STAGE_PATCH;

export const buildSportAndQualityPatch = (ctx: StageContext): StagePatch =>
  mergeStagePatches([
    buildSportPatch(ctx),
    buildFoodQualityPatch(ctx),
    ctx.foodQualitySummary.totalFoodItems > 0
      ? buildProteinMacroPatch(ctx)
      : EMPTY_STAGE_PATCH,
    ctx.foodQualitySummary.totalFoodItems > 0
      ? buildCalorieMacroPatch(ctx)
      : EMPTY_STAGE_PATCH,
    buildDietBreakPatch(ctx),
  ]);
