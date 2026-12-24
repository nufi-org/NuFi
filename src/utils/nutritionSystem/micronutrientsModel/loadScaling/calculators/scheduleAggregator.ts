import type {
  CorePhysiologyProfile,
  DayOfWeek,
  DayScheduleEntry,
  MicronutrientsResult,
} from "@/src/types/nutritionSystem";
import {
  DAYS_OF_WEEK,
  EXERTION_TIER_DEFAULTS,
  resolveEffectiveExertionTier,
} from "../../../energyExpenditure";
import { DRIS_VERSION } from "../../../semanticParser";
import { resolveLoadContext } from "../context/resolveLoadContext";
import "../guards/validateTables";
import type { MicronutrientLoadOptions } from "../schemas/contracts";
import { buildPrimaryTargets, buildSecondaryTargets } from "../targets/buildTargets";
import { computeBComplex } from "./bComplexCalculator";
import { computeElectrolytes } from "./electrolytesCalculator";
import { computeIronAndZinc } from "./ironZincCalculator";

export const computeMicronutrientsForLoad = (
  profile: CorePhysiologyProfile,
  avgDailyExertionMin: number,
  veganOverrideOrOptions: boolean | MicronutrientLoadOptions = false,
): MicronutrientsResult => {
  const options: MicronutrientLoadOptions =
    typeof veganOverrideOrOptions === "boolean"
      ? { veganOverride: veganOverrideOrOptions }
      : veganOverrideOrOptions;

  const ctx = resolveLoadContext(profile, avgDailyExertionMin, options);
  const electrolytes = computeElectrolytes(ctx);
  const trace = computeIronAndZinc(ctx);
  const bComplex = computeBComplex(ctx);

  return {
    primaryExertion: buildPrimaryTargets(ctx, electrolytes, trace, bComplex),
    secondaryReference: buildSecondaryTargets(ctx),
    recommendedHydrationMl: electrolytes.recommendedHydrationMl,
    hydrationIncludesSweatBuffer: electrolytes.sweatWaterBufferMl > 0,
    plantIronBioavailabilityActive: ctx.isPlantFocused,
    plantZincBioavailabilityActive: ctx.isPlantFocused,
    plantIronMultiplier: trace.plantIronMultiplier,
    plantZincMultiplier: trace.plantZincMultiplier,
    ironUlCapped: trace.ironUlCapped,
    zincUlCapped: trace.zincUlCapped,
    drisVersion: DRIS_VERSION,
    sunExposureLowNotice: profile.sunExposure === "minimal",
    clinicalLabReferenceNoticeKey: "nutritionSystem.micros.clinicalLabNotice",
  };
};

const hasMenstrualScheduleFlag = (entry: DayScheduleEntry): boolean =>
  entry.executionLog?.menstrualCyclePhase === "menstrual" ||
  Boolean(entry.executionLog?.stateTags?.includes("menstrual_shift"));

const computeScheduleDayMinutes = (entry: DayScheduleEntry): number => {
  const tier = resolveEffectiveExertionTier(entry);
  const tierDefaults = EXERTION_TIER_DEFAULTS[tier];
  const adherence = entry.executionLog?.adherenceStatus ?? "as_planned";

  const walkMin =
    typeof entry.mandatoryWalkingMinutes === "number" &&
    entry.mandatoryWalkingMinutes >= 0
      ? entry.mandatoryWalkingMinutes
      : tierDefaults.defaultWalkMin;

  const hasTrain = adherence !== "missed" && (tier === "moderate" || tier === "high");
  const rawTrainMin = !hasTrain
    ? 0
    : typeof entry.trainingDurationMinutes === "number" &&
        entry.trainingDurationMinutes > 0
      ? entry.trainingDurationMinutes
      : tierDefaults.defaultTrainMin;

  const trainMin =
    adherence === "adjusted" ? Math.round(rawTrainMin * 0.78) : rawTrainMin;

  return walkMin + trainMin;
};

export const computeMicronutrients = (
  profile: CorePhysiologyProfile,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
): MicronutrientsResult => {
  let menstrualPhaseActive = false;
  const weeklyActivityMinutes = DAYS_OF_WEEK.reduce((sum, day) => {
    const entry = weeklySchedule[day];
    if (!entry) return sum;
    if (hasMenstrualScheduleFlag(entry)) {
      menstrualPhaseActive = true;
    }
    return sum + computeScheduleDayMinutes(entry);
  }, 0);

  return computeMicronutrientsForLoad(profile, weeklyActivityMinutes / 7, {
    menstrualPhaseActive,
  });
};
