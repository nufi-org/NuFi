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

const isPreWorkoutWindow = (ctx: StageContext): boolean => {
  const { sportContext, timeOfDayPhase } = ctx.input;
  if (sportContext.workoutTiming === "afternoon") {
    return timeOfDayPhase === "morning" || timeOfDayPhase === "midday";
  }
  if (sportContext.workoutTiming === "evening") {
    return timeOfDayPhase !== "evening" && timeOfDayPhase !== "night";
  }
  return (
    sportContext.workoutTiming === "morning" &&
    timeOfDayPhase === "morning" &&
    ctx.breakfastCalories < 150
  );
};

const buildTrainingDisciplineRec = (
  ctx: StageContext,
): RecommendationActionItem => {
  const { sportContext, nutritionState } = ctx.input;
  const preWorkout = isPreWorkoutWindow(ctx);

  switch (sportContext.discipline) {
    case "endurance":
      return {
        id: "sport_endurance_fuel",
        priority:
          sportContext.durationMinutes >= 60 ||
          sportContext.exertionTier === "high"
            ? "high"
            : "medium",
        category: "sport",
        title: { key: "aiRecommendation.recs.enduranceFuelTitle" },
        body: {
          key:
            sportContext.durationMinutes >= 60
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
    case "resistance":
      return {
        id: "sport_resistance_mps",
        priority: "high",
        category: "sport",
        title: { key: "aiRecommendation.recs.resistanceMpsTitle" },
        body: {
          key: preWorkout
            ? "aiRecommendation.recs.resistancePreBody"
            : "aiRecommendation.recs.resistancePostBody",
          params: {
            perMeal: Math.max(22, Math.round(nutritionState.profile.weightKg * 0.32)),
            totalProtein: ctx.targetsSnapshot.proteinTarget,
          },
        },
        actionTip: { key: "aiRecommendation.recs.resistanceMpsAction" },
        evidenceSource: "ISSN",
      };
    case "explosive":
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
    case "mobility":
      return {
        id: "sport_mobility_support",
        priority: "info",
        category: "sport",
        title: { key: "aiRecommendation.recs.mobilityTitle" },
        body: { key: "aiRecommendation.recs.mobilityBody" },
        actionTip: { key: "aiRecommendation.recs.mobilityAction" },
        evidenceSource: "ACSM",
      };
    default:
      return {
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
      };
  }
};

const buildSportPatch = (ctx: StageContext): StagePatch => {
  const { sportContext, dayEntry } = ctx.input;
  if (sportContext.adherenceStatus === "missed" && dayEntry?.hasTraining) {
    return {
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
    };
  }

  if (sportContext.hasTrainingToday) {
    return {
      activeScenarios: [
        {
          id: `sport_${sportContext.discipline}`,
          tone: "positive",
          title: {
            key: `aiRecommendation.scenarios.sport.${sportContext.discipline}`,
          },
        },
      ],
      recommendations: ctx.isMeaningfullyOverCalories
        ? []
        : [buildTrainingDisciplineRec(ctx)],
      suppressedCaveats: [],
    };
  }

  const recommendations: RecommendationActionItem[] =
    !ctx.isMeaningfullyOverCalories &&
    sportContext.steps < 5000 &&
    ctx.foodQualitySummary.totalFoodItems > 0
      ? [
          {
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
          },
        ]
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

const buildFoodQualityPatch = (ctx: StageContext): StagePatch => {
  const { foodQualitySummary, isMeaningfullyOverCalories, isOverCalories } = ctx;
  if (foodQualitySummary.totalFoodItems === 0) return EMPTY_STAGE_PATCH;

  const { clinicalFlags } = ctx.input;
  const activeScenarios: DailyScenarioBadge[] = [];
  const recommendations: RecommendationActionItem[] = [];
  const suppressedCaveats: SuppressedCaveat[] = [];

  if (foodQualitySummary.ultraProcessedCount > 0) {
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
  } else if (foodQualitySummary.wholeCaloriesPct >= 65) {
    if (isOverCalories) {
      suppressedCaveats.push({
        id: "whole_food_halo_badge",
        reason: "Whole/homemade food share cannot mask a calorie budget overrun",
        supersededBy: "over_budget_goal_guardrails",
      });
    } else {
      activeScenarios.push({
        id: "whole_food_strong",
        tone: "positive",
        title: { key: "aiRecommendation.scenarios.wholeFoodStrong" },
      });
    }
  }

  if (
    foodQualitySummary.freeSugarPctOfEnergy >= 10 ||
    (clinicalFlags.diabetesOrInsulinResistance &&
      foodQualitySummary.freeSugarPctOfEnergy >= 6)
  ) {
    recommendations.push({
      id: "who_free_sugar_limit",
      priority: clinicalFlags.diabetesOrInsulinResistance ? "high" : "medium",
      category: "food_quality",
      title: {
        key: "aiRecommendation.recs.freeSugarTitle",
        params: { pct: foodQualitySummary.freeSugarPctOfEnergy },
      },
      body: {
        key: "aiRecommendation.recs.freeSugarBody",
        params: { pct: foodQualitySummary.freeSugarPctOfEnergy },
      },
      actionTip: {
        key: isMeaningfullyOverCalories
          ? "aiRecommendation.recs.freeSugarResetAction"
          : "aiRecommendation.recs.freeSugarAction",
      },
      evidenceSource: "WHO / Cleveland Clinic",
    });
  }

  const satThreshold = clinicalFlags.dyslipidemia ? 6.5 : 10;
  if (
    foodQualitySummary.transFatGrams >= 0.5 ||
    foodQualitySummary.satFatPctOfEnergy >= satThreshold
  ) {
    recommendations.push({
      id: "who_fats_quality",
      priority:
        foodQualitySummary.transFatGrams >= 0.5 || clinicalFlags.dyslipidemia
          ? "high"
          : "medium",
      category: "food_quality",
      title: {
        key: "aiRecommendation.recs.satTransFatTitle",
        params: {
          satPct: foodQualitySummary.satFatPctOfEnergy,
          trans: foodQualitySummary.transFatGrams,
        },
      },
      body: {
        key: "aiRecommendation.recs.satTransFatBody",
        params: {
          satPct: foodQualitySummary.satFatPctOfEnergy,
          trans: foodQualitySummary.transFatGrams,
        },
      },
      actionTip: {
        key: isMeaningfullyOverCalories
          ? "aiRecommendation.recs.satTransFatResetAction"
          : "aiRecommendation.recs.satTransFatAction",
      },
      evidenceSource: clinicalFlags.dyslipidemia ? "AHA" : "WHO",
    });
  }

  if (
    !isMeaningfullyOverCalories &&
    ctx.caloriesConsumed >= 450 &&
    foodQualitySummary.fiberPer1000Kcal < 10
  ) {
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
  }

  return { activeScenarios, recommendations, suppressedCaveats };
};

const buildProteinMacroPatch = (ctx: StageContext): StagePatch => {
  const { clinicalFlags, isVegan, isVegetarian, isPlantBased, timeOfDayPhase } =
    ctx.input;
  const remainingProtein = Math.max(
    0,
    ctx.targetsSnapshot.proteinTarget - ctx.targetsSnapshot.proteinConsumed,
  );

  if (ctx.isOverProtein) {
    return {
      activeScenarios: [
        {
          id: "protein_exceeded",
          tone: clinicalFlags.kidneyCaution ? "critical" : "warning",
          title: { key: "aiRecommendation.scenarios.proteinExceeded" },
        },
      ],
      recommendations: [
        {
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
        },
      ],
      suppressedCaveats: [],
    };
  }

  const isLaterInDay =
    timeOfDayPhase === "afternoon" ||
    timeOfDayPhase === "evening" ||
    timeOfDayPhase === "past_day";
  if (remainingProtein < 25 || !isLaterInDay) return EMPTY_STAGE_PATCH;

  if (ctx.isMeaningfullyOverCalories) {
    return {
      activeScenarios: [],
      recommendations: [
        {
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
        },
      ],
      suppressedCaveats: [],
    };
  }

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
          key: isVegan
            ? "aiRecommendation.recs.proteinGapPlantAction"
            : isVegetarian
              ? "aiRecommendation.recs.proteinGapVegetarianAction"
              : "aiRecommendation.recs.proteinGapAction",
        },
        evidenceSource: "ISSN",
      },
    ],
    suppressedCaveats: [],
  };
};

const buildCalorieMacroPatch = (ctx: StageContext): StagePatch => {
  const { nutritionState, clinicalFlags, timeOfDayPhase } = ctx.input;
  const remainingCalories =
    ctx.targetsSnapshot.caloriesTarget - ctx.targetsSnapshot.caloriesConsumed;

  if (ctx.isOverCalories) {
    const isUrgentOver =
      ctx.caloriesOver >= 300 ||
      (nutritionState.profile.goal === "cut" && ctx.caloriesOver >= 100) ||
      (nutritionState.profile.goal === "maintain" && ctx.caloriesOver >= 200);
    return {
      activeScenarios: [
        {
          id: "calorie_limit_exceeded",
          tone: ctx.caloriesOver >= 500 || isUrgentOver ? "critical" : "warning",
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
            params: { over: Math.round(ctx.caloriesOver) },
          },
          body: {
            key: "aiRecommendation.recs.calorieSurplusBody",
            params: {
              over: Math.round(ctx.caloriesOver),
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
  }

  if (ctx.severeUndereating) {
    return {
      activeScenarios: [
        {
          id: "severe_undereating",
          tone: clinicalFlags.diabetesOrInsulinResistance ? "critical" : "warning",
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
            key: clinicalFlags.diabetesOrInsulinResistance
              ? "aiRecommendation.recs.severeUndereatingDiabetesBody"
              : "aiRecommendation.recs.severeUndereatingBody",
            params: {
              consumed: ctx.targetsSnapshot.caloriesConsumed,
              target: ctx.targetsSnapshot.caloriesTarget,
            },
          },
          actionTip: { key: "aiRecommendation.recs.severeUndereatingAction" },
          evidenceSource: clinicalFlags.diabetesOrInsulinResistance
            ? "ADA"
            : "Harvard Health / NIH",
        },
      ],
      suppressedCaveats: [],
    };
  }

  if (
    nutritionState.profile.goal === "bulk" &&
    remainingCalories >= 450 &&
    (timeOfDayPhase === "evening" || timeOfDayPhase === "night")
  ) {
    return {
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
    };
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
