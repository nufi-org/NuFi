import { EXPECTED_FLUID_FRACTION_BY_PHASE } from "../primitives";
import {
  EMPTY_STAGE_PATCH,
  mergeStagePatches,
  type StageContext,
  type StagePatch,
} from "./mealAnalysisStage";

const buildOverhydrationPatch = (ctx: StageContext): StagePatch => {
  const { waterMl } = ctx.input;
  return {
    activeScenarios: [
      {
        id: "overhydration_alert",
        tone: "warning",
        title: { key: "aiRecommendation.scenarios.overhydrationAlert" },
      },
    ],
    recommendations: [
      {
        id: "water_limit_exceeded",
        priority: waterMl >= 5000 ? "high" : "medium",
        category: "hydration",
        title: {
          key: "aiRecommendation.recs.waterExcessTitle",
          params: { consumed: Math.round(waterMl) },
        },
        body: {
          key: "aiRecommendation.recs.waterExcessBody",
          params: {
            consumed: Math.round(waterMl),
            target: ctx.waterTargetMl,
          },
        },
        actionTip: { key: "aiRecommendation.recs.waterExcessAction" },
        evidenceSource: "ACSM / NHS",
      },
    ],
    suppressedCaveats: [],
  };
};

const isRamadanAllowedWindow = (ctx: StageContext): boolean => {
  const { lifestyleFlags, timeOfDayPhase, timeBindingApplied } = ctx.input;
  if (timeBindingApplied && !lifestyleFlags.ramadanFasting) return true;
  if (!lifestyleFlags.ramadanFasting) return true;
  if (lifestyleFlags.dehydrationSymptom) return true;
  return timeOfDayPhase === "evening" || timeOfDayPhase === "night";
};

const isBelowFluidTarget = (ctx: StageContext): boolean => {
  const { timeBindingApplied, timeOfDayPhase, waterMl } = ctx.input;
  const expectedFraction = !timeBindingApplied
    ? 0.4
    : EXPECTED_FLUID_FRACTION_BY_PHASE[timeOfDayPhase];
  return (
    ctx.targetsConfigured &&
    (timeBindingApplied || waterMl > 0) &&
    !ctx.isPastDay &&
    waterMl < ctx.waterTargetMl * expectedFraction
  );
};

const shouldEmitHydration = (ctx: StageContext): boolean => {
  if (ctx.input.clinicalFlags.heartFailure) return false;
  if (!isRamadanAllowedWindow(ctx)) return false;
  if (ctx.input.lifestyleFlags.dehydrationSymptom) return true;
  return isBelowFluidTarget(ctx);
};

const isUrgentHydration = (ctx: StageContext): boolean => {
  const { lifestyleFlags, timeBindingApplied, timeOfDayPhase, waterMl } = ctx.input;
  if (lifestyleFlags.dehydrationSymptom) return true;
  return (
    timeBindingApplied &&
    timeOfDayPhase !== "morning" &&
    waterMl < ctx.waterTargetMl * 0.38
  );
};

const resolveHydrationBodyKey = (ctx: StageContext): string =>
  ctx.input.sportContext.dailySweatMinutes >= 45
    ? "aiRecommendation.recs.hydrationSweatBody"
    : "aiRecommendation.recs.hydrationStandardBody";

const buildHydrationAction = (ctx: StageContext, isUrgent: boolean): NonNullable<StagePatch["recommendations"]>[number] => {
  const { waterMl } = ctx.input;
  return {
    id: "hydration_action",
    priority: isUrgent ? "high" : "medium",
    category: "hydration",
    title: { key: "aiRecommendation.recs.hydrationTitle" },
    body: {
      key: resolveHydrationBodyKey(ctx),
      params: {
        consumed: Math.round(waterMl),
        target: ctx.waterTargetMl,
        remaining: Math.max(0, Math.round(ctx.waterTargetMl - waterMl)),
      },
    },
    actionTip: { key: "aiRecommendation.recs.hydrationAction" },
    evidenceSource: "ACSM / IOM",
  };
};

const buildHydrationBehindPatch = (ctx: StageContext): StagePatch => {
  const isUrgent = isUrgentHydration(ctx);
  return {
    activeScenarios: [
      {
        id: "hydration_behind",
        tone: isUrgent ? "critical" : "warning",
        title: { key: "aiRecommendation.scenarios.hydrationBehind" },
      },
    ],
    recommendations: [buildHydrationAction(ctx, isUrgent)],
    suppressedCaveats: [],
  };
};

const buildHydrationPatch = (ctx: StageContext): StagePatch => {
  if (ctx.isOverWater) return buildOverhydrationPatch(ctx);
  if (!shouldEmitHydration(ctx)) return EMPTY_STAGE_PATCH;
  return buildHydrationBehindPatch(ctx);
};

const buildSodiumPatch = (ctx: StageContext): StagePatch => {
  if (!ctx.isOverSodium) return EMPTY_STAGE_PATCH;
  const { clinicalFlags } = ctx.input;
  const sodium = ctx.foodQualitySummary.sodiumMg;
  const highPriority = clinicalFlags.hypertension || sodium > ctx.sodiumLimit * 1.35;
  return {
    activeScenarios: [
      {
        id: "sodium_exceeded",
        tone: clinicalFlags.hypertension ? "critical" : "warning",
        title: { key: "aiRecommendation.scenarios.sodiumExceeded" },
      },
    ],
    recommendations: [
      {
        id: "sodium_high_balance",
        priority: highPriority ? "high" : "medium",
        category: "hydration",
        title: {
          key: "aiRecommendation.recs.highSodiumTitle",
          params: { sodium },
        },
        body: {
          key: "aiRecommendation.recs.highSodiumBody",
          params: { sodium, limit: ctx.sodiumLimit },
        },
        actionTip: {
          key: clinicalFlags.kidneyCaution
            ? "aiRecommendation.recs.highSodiumKidneyAction"
            : "aiRecommendation.recs.highSodiumAction",
        },
        evidenceSource: clinicalFlags.hypertension
          ? "AHA DASH / Cleveland Clinic"
          : "WHO / Cleveland Clinic",
      },
    ],
    suppressedCaveats: [],
  };
};

const buildPoorSleepPatch = (ctx: StageContext): StagePatch => {
  const { lifestyleFlags, sleepHours } = ctx.input;
  if (!lifestyleFlags.poorSleep) return EMPTY_STAGE_PATCH;
  return {
    activeScenarios: [
      {
        id: "poor_sleep",
        tone: "warning",
        title: { key: "aiRecommendation.scenarios.poorSleep" },
      },
    ],
    recommendations: [
      {
        id: "poor_sleep_regulation",
        priority: "high",
        category: "recovery",
        title: {
          key: "aiRecommendation.recs.poorSleepTitle",
          params: { hours: sleepHours ?? 6 },
        },
        body: {
          key: "aiRecommendation.recs.poorSleepBody",
          params: { hours: sleepHours ?? 6 },
        },
        actionTip: { key: "aiRecommendation.recs.poorSleepAction" },
        evidenceSource: "CDC / AASM / NIH",
      },
    ],
    suppressedCaveats: [],
  };
};

const buildCaffeinePatch = (ctx: StageContext): StagePatch => {
  const { lateCaffeine, nutritionState } = ctx.input;
  const excess = ctx.foodQualitySummary.caffeineMg > ctx.caffeineLimitMg;
  if (!excess && !lateCaffeine) return EMPTY_STAGE_PATCH;
  const isPregnant = nutritionState.profile.physiologicalStatus === "pregnant";
  return {
    activeScenarios: [
      {
        id: "caffeine_alert",
        tone: "warning",
        title: { key: "aiRecommendation.scenarios.caffeineAlert" },
      },
    ],
    recommendations: [
      {
        id: "caffeine_timing_limit",
        priority: isPregnant || lateCaffeine ? "high" : "medium",
        category: "recovery",
        title: { key: "aiRecommendation.recs.caffeineTitle" },
        body: {
          key: lateCaffeine
            ? "aiRecommendation.recs.caffeineLateBody"
            : "aiRecommendation.recs.caffeineExcessBody",
          params: {
            caffeine: ctx.foodQualitySummary.caffeineMg,
            limit: ctx.caffeineLimitMg,
          },
        },
        actionTip: { key: "aiRecommendation.recs.caffeineAction" },
        evidenceSource: isPregnant ? "ACOG / AASM" : "FDA / AASM",
      },
    ],
    suppressedCaveats: [],
  };
};

const buildSleepAndCaffeinePatch = (ctx: StageContext): StagePatch =>
  mergeStagePatches([buildPoorSleepPatch(ctx), buildCaffeinePatch(ctx)]);

const resolveHighestPrecedence = (
  conflicts: StageContext["input"]["unresolvedConflicts"],
): "P1" | "P2" | "P3" | "P4" =>
  conflicts.some((c) => c.precedence === "P1") ? "P1" : conflicts[0].precedence;

const buildConflictPatch = (ctx: StageContext): StagePatch => {
  const { unresolvedConflicts } = ctx.input;
  if (unresolvedConflicts.length === 0) return EMPTY_STAGE_PATCH;
  const highestPrecedence = resolveHighestPrecedence(unresolvedConflicts);
  const params = { count: unresolvedConflicts.length, tier: highestPrecedence };
  return {
    activeScenarios: [
      {
        id: "conflict_needs_confirmation",
        tone: "critical",
        title: {
          key: "aiRecommendation.scenarios.conflictNeedsConfirmation",
          params,
        },
      },
    ],
    recommendations: [
      {
        id: "conflict_needs_confirmation",
        priority: "high",
        category: "clinical",
        title: { key: "aiRecommendation.recs.conflictNeedsConfirmationTitle" },
        body: {
          key: "aiRecommendation.recs.conflictNeedsConfirmationBody",
          params,
        },
        actionTip: { key: "aiRecommendation.recs.conflictNeedsConfirmationAction" },
        evidenceSource: "P1 > P2 > P3 > P4",
      },
    ],
    suppressedCaveats: [],
  };
};

const buildSymptomPatch = (ctx: StageContext): StagePatch => {
  const { lifestyleFlags } = ctx.input;
  const hasSymptom =
    lifestyleFlags.highStress ||
    lifestyleFlags.giDistress ||
    lifestyleFlags.dizzinessSymptom;
  if (!hasSymptom) return EMPTY_STAGE_PATCH;
  return {
    activeScenarios: [
      {
        id: "symptom_or_stress",
        tone: lifestyleFlags.dizzinessSymptom ? "critical" : "warning",
        title: { key: "aiRecommendation.scenarios.stressOrSymptoms" },
      },
    ],
    recommendations: [
      {
        id: "stress_symptom_care",
        priority: lifestyleFlags.dizzinessSymptom ? "high" : "medium",
        category: "recovery",
        title: { key: "aiRecommendation.recs.symptomsStressTitle" },
        body: { key: "aiRecommendation.recs.symptomsStressBody" },
        actionTip: { key: "aiRecommendation.recs.symptomsStressAction" },
        evidenceSource: "WHO / NIDDK",
      },
    ],
    suppressedCaveats: [],
  };
};

const buildLowEnergyPatch = (ctx: StageContext): StagePatch => {
  if (!ctx.input.lifestyleFlags.lowEnergy) return EMPTY_STAGE_PATCH;
  return {
    activeScenarios: [
      {
        id: "low_energy_state",
        tone: "warning",
        title: { key: "aiRecommendation.scenarios.lowEnergyState" },
      },
    ],
    recommendations: [
      {
        id: "low_energy_care",
        priority: "medium",
        category: "recovery",
        title: { key: "aiRecommendation.recs.lowEnergyTitle" },
        body: { key: "aiRecommendation.recs.lowEnergyBody" },
        actionTip: { key: "aiRecommendation.recs.lowEnergyAction" },
        evidenceSource: "CDC / NIH / Harvard Health",
      },
    ],
    suppressedCaveats: [],
  };
};

const buildPregnantAlcoholRecommendation = (grams: number) => ({
  id: "alcohol_pregnant_alert",
  priority: "high" as const,
  category: "clinical" as const,
  title: { key: "aiRecommendation.recs.alcoholPregnantTitle" },
  body: {
    key: "aiRecommendation.recs.alcoholPregnantBody",
    params: { grams },
  },
  actionTip: { key: "aiRecommendation.recs.alcoholPregnantAction" },
  evidenceSource: "ACOG / CDC",
});

const buildStandardAlcoholRecommendation = (grams: number) => ({
  id: "alcohol_recovery",
  priority: grams >= 14 ? ("high" as const) : ("medium" as const),
  category: "recovery" as const,
  title: {
    key: "aiRecommendation.recs.alcoholTitle",
    params: { grams },
  },
  body: { key: "aiRecommendation.recs.alcoholBody" },
  actionTip: { key: "aiRecommendation.recs.alcoholAction" },
  evidenceSource: "CDC / NHS",
});

const buildAlcoholPatch = (ctx: StageContext): StagePatch => {
  if (!ctx.alcoholLogged) return EMPTY_STAGE_PATCH;
  const isPregnant = ctx.input.nutritionState.profile.physiologicalStatus === "pregnant";
  const grams = ctx.foodQualitySummary.alcoholG;
  const recommendation = isPregnant
    ? buildPregnantAlcoholRecommendation(grams)
    : buildStandardAlcoholRecommendation(grams);
  return {
    activeScenarios: [
      {
        id: "alcohol_alert",
        tone: isPregnant ? "critical" : "warning",
        title: { key: "aiRecommendation.scenarios.alcoholAlert" },
      },
    ],
    recommendations: [recommendation],
    suppressedCaveats: [],
  };
};

const buildConflictsSymptomsAndAlcoholPatch = (ctx: StageContext): StagePatch =>
  mergeStagePatches([
    buildConflictPatch(ctx),
    buildSymptomPatch(ctx),
    buildLowEnergyPatch(ctx),
    buildAlcoholPatch(ctx),
  ]);

export const buildHydrationAndRecoveryPatch = (ctx: StageContext): StagePatch =>
  mergeStagePatches([
    buildHydrationPatch(ctx),
    buildSodiumPatch(ctx),
    buildSleepAndCaffeinePatch(ctx),
    buildConflictsSymptomsAndAlcoholPatch(ctx),
  ]);
