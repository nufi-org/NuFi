import { EXPECTED_FLUID_FRACTION_BY_PHASE } from "../primitives";
import {
  EMPTY_STAGE_PATCH,
  mergeStagePatches,
  type StageContext,
  type StagePatch,
} from "./mealAnalysisStage";

const buildHydrationPatch = (ctx: StageContext): StagePatch => {
  const {
    waterMl,
    timeBindingApplied,
    timeOfDayPhase,
    clinicalFlags,
    lifestyleFlags,
    sportContext,
  } = ctx.input;

  if (ctx.isOverWater) {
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
  }

  const expectedFluidFraction = !timeBindingApplied
    ? 0.4
    : EXPECTED_FLUID_FRACTION_BY_PHASE[timeOfDayPhase];
  const ramadanAllowedWindow =
    !lifestyleFlags.ramadanFasting ||
    timeOfDayPhase === "evening" ||
    timeOfDayPhase === "night" ||
    lifestyleFlags.dehydrationSymptom;
  const needsHydration =
    !clinicalFlags.heartFailure &&
    ramadanAllowedWindow &&
    (lifestyleFlags.dehydrationSymptom ||
      (ctx.targetsConfigured &&
        (timeBindingApplied || waterMl > 0) &&
        !ctx.isPastDay &&
        waterMl < ctx.waterTargetMl * expectedFluidFraction));

  if (!needsHydration) return EMPTY_STAGE_PATCH;

  const isUrgent =
    lifestyleFlags.dehydrationSymptom ||
    (timeBindingApplied &&
      timeOfDayPhase !== "morning" &&
      waterMl < ctx.waterTargetMl * 0.38);

  return {
    activeScenarios: [
      {
        id: "hydration_behind",
        tone: isUrgent ? "critical" : "warning",
        title: { key: "aiRecommendation.scenarios.hydrationBehind" },
      },
    ],
    recommendations: [
      {
        id: "hydration_action",
        priority: isUrgent ? "high" : "medium",
        category: "hydration",
        title: { key: "aiRecommendation.recs.hydrationTitle" },
        body: {
          key:
            sportContext.dailySweatMinutes >= 45
              ? "aiRecommendation.recs.hydrationSweatBody"
              : "aiRecommendation.recs.hydrationStandardBody",
          params: {
            consumed: Math.round(waterMl),
            target: ctx.waterTargetMl,
            remaining: Math.max(0, Math.round(ctx.waterTargetMl - waterMl)),
          },
        },
        actionTip: { key: "aiRecommendation.recs.hydrationAction" },
        evidenceSource: "ACSM / IOM",
      },
    ],
    suppressedCaveats: [],
  };
};

const buildSodiumPatch = (ctx: StageContext): StagePatch => {
  if (!ctx.isOverSodium) return EMPTY_STAGE_PATCH;
  const { clinicalFlags } = ctx.input;
  const sodium = ctx.foodQualitySummary.sodiumMg;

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
        priority:
          clinicalFlags.hypertension || sodium > ctx.sodiumLimit * 1.35
            ? "high"
            : "medium",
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

const buildSleepAndCaffeinePatch = (ctx: StageContext): StagePatch => {
  const { lifestyleFlags, sleepHours, lateCaffeine, nutritionState } = ctx.input;
  const patches: StagePatch[] = [];

  if (lifestyleFlags.poorSleep) {
    patches.push({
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
    });
  }

  if (
    ctx.foodQualitySummary.caffeineMg > ctx.caffeineLimitMg ||
    lateCaffeine
  ) {
    const isPregnant = nutritionState.profile.physiologicalStatus === "pregnant";
    patches.push({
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
    });
  }

  return mergeStagePatches(patches);
};

const buildConflictsSymptomsAndAlcoholPatch = (ctx: StageContext): StagePatch => {
  const { unresolvedConflicts, lifestyleFlags, nutritionState } = ctx.input;
  const patches: StagePatch[] = [];

  if (unresolvedConflicts.length > 0) {
    const highestPrecedence = unresolvedConflicts.some(
      (c) => c.precedence === "P1",
    )
      ? "P1"
      : unresolvedConflicts[0].precedence;
    patches.push({
      activeScenarios: [
        {
          id: "conflict_needs_confirmation",
          tone: "critical",
          title: {
            key: "aiRecommendation.scenarios.conflictNeedsConfirmation",
            params: { count: unresolvedConflicts.length, tier: highestPrecedence },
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
            params: { count: unresolvedConflicts.length, tier: highestPrecedence },
          },
          actionTip: {
            key: "aiRecommendation.recs.conflictNeedsConfirmationAction",
          },
          evidenceSource: "P1 > P2 > P3 > P4",
        },
      ],
      suppressedCaveats: [],
    });
  }

  if (
    lifestyleFlags.highStress ||
    lifestyleFlags.giDistress ||
    lifestyleFlags.dizzinessSymptom
  ) {
    patches.push({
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
    });
  }

  if (lifestyleFlags.lowEnergy) {
    patches.push({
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
    });
  }

  if (ctx.alcoholLogged) {
    const isPregnant = nutritionState.profile.physiologicalStatus === "pregnant";
    const grams = ctx.foodQualitySummary.alcoholG;
    patches.push({
      activeScenarios: [
        {
          id: "alcohol_alert",
          tone: isPregnant ? "critical" : "warning",
          title: { key: "aiRecommendation.scenarios.alcoholAlert" },
        },
      ],
      recommendations: [
        isPregnant
          ? {
              id: "alcohol_pregnant_alert",
              priority: "high",
              category: "clinical",
              title: { key: "aiRecommendation.recs.alcoholPregnantTitle" },
              body: {
                key: "aiRecommendation.recs.alcoholPregnantBody",
                params: { grams },
              },
              actionTip: { key: "aiRecommendation.recs.alcoholPregnantAction" },
              evidenceSource: "ACOG / CDC",
            }
          : {
              id: "alcohol_recovery",
              priority: grams >= 14 ? "high" : "medium",
              category: "recovery",
              title: {
                key: "aiRecommendation.recs.alcoholTitle",
                params: { grams },
              },
              body: { key: "aiRecommendation.recs.alcoholBody" },
              actionTip: { key: "aiRecommendation.recs.alcoholAction" },
              evidenceSource: "CDC / NHS",
            },
      ],
      suppressedCaveats: [],
    });
  }

  return mergeStagePatches(patches);
};

export const buildHydrationAndRecoveryPatch = (ctx: StageContext): StagePatch =>
  mergeStagePatches([
    buildHydrationPatch(ctx),
    buildSodiumPatch(ctx),
    buildSleepAndCaffeinePatch(ctx),
    buildConflictsSymptomsAndAlcoholPatch(ctx),
  ]);
