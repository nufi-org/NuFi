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
import {
  classifySportTypeSemantic,
  DRIS_VERSION,
} from "../../../semanticParser";
import type {
  SportMicronutrientProfile,
  WorkDemandInput,
} from "../../shiftReason";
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

const WORK_RANK: Readonly<Record<string, number>> = {
  sedentary: 0,
  light_standing: 1,
  moderate_active: 2,
  heavy_physical: 3,
};

const INTENSITY_RANK: Readonly<Record<string, number>> = {
  light: 1,
  moderate: 2,
  heavy: 3,
  very_heavy: 4,
};

const resolveDayWorkoutMinutes = (entry: DayScheduleEntry): number => {
  const tier = resolveEffectiveExertionTier(entry);
  const tierDefaults = EXERTION_TIER_DEFAULTS[tier];
  const adherence = entry.executionLog?.adherenceStatus ?? "as_planned";
  const hasTrain = adherence !== "missed" && (tier === "moderate" || tier === "high");
  if (!hasTrain) return 0;
  const rawTrainMin =
    typeof entry.trainingDurationMinutes === "number" &&
    entry.trainingDurationMinutes > 0
      ? entry.trainingDurationMinutes
      : tierDefaults.defaultTrainMin;
  return adherence === "adjusted" ? Math.round(rawTrainMin * 0.78) : rawTrainMin;
};

const computeScheduleDayMinutes = (entry: DayScheduleEntry): number => {
  const tier = resolveEffectiveExertionTier(entry);
  const tierDefaults = EXERTION_TIER_DEFAULTS[tier];

  const walkMin =
    typeof entry.mandatoryWalkingMinutes === "number" &&
    entry.mandatoryWalkingMinutes >= 0
      ? entry.mandatoryWalkingMinutes
      : tierDefaults.defaultWalkMin;

  return walkMin + resolveDayWorkoutMinutes(entry);
};

const resolveEntrySportProfile = (
  entry: DayScheduleEntry,
  profile: CorePhysiologyProfile,
): SportMicronutrientProfile => {
  const raw = (entry.sportType ?? "").trim();
  if (raw) {
    const normalized = raw.toLowerCase();
    if (
      normalized === "endurance" ||
      normalized === "resistance" ||
      normalized === "explosive" ||
      normalized === "mixed" ||
      normalized === "mobility"
    ) {
      return normalized;
    }
    const semantic = classifySportTypeSemantic(raw, true);
    if (semantic) return semantic;
    return "mixed";
  }
  return profile.doesExercise ? profile.exerciseType : "mixed";
};

const resolveEntryIntensity = (
  entry: DayScheduleEntry,
): NonNullable<MicronutrientLoadOptions["workoutIntensity"]> => {
  const tier = resolveEffectiveExertionTier(entry);
  if (entry.effortMethod === "explosive") return "very_heavy";
  if (entry.effortMethod === "near_failure" || tier === "high") return "heavy";
  if (tier === "moderate") return "moderate";
  return "light";
};

export const computeMicronutrients = (
  profile: CorePhysiologyProfile,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
): MicronutrientsResult => {
  let menstrualPhaseActive = false;
  let trainingDaysCount = 0;
  let peakIntensity: NonNullable<MicronutrientLoadOptions["workoutIntensity"]> = "light";
  let peakWorkRank = 0;
  let dominantWork: WorkDemandInput | undefined;
  let explicitSportSeen = false;
  const sportWeights = new Map<SportMicronutrientProfile, number>();

  const weeklyActivityMinutes = DAYS_OF_WEEK.reduce((sum, day) => {
    const entry = weeklySchedule[day];
    if (!entry) return sum;
    if (hasMenstrualScheduleFlag(entry)) {
      menstrualPhaseActive = true;
    }
    const workRank = WORK_RANK[entry.workMovement] ?? 0;
    if (workRank > peakWorkRank) {
      peakWorkRank = workRank;
      dominantWork = entry.workMovement;
    }
    const trainMin = resolveDayWorkoutMinutes(entry);
    if (trainMin > 0) {
      trainingDaysCount += 1;
      if (entry.sportType?.trim()) explicitSportSeen = true;
      const sport = resolveEntrySportProfile(entry, profile);
      sportWeights.set(sport, (sportWeights.get(sport) ?? 0) + trainMin);
      const dayIntensity = resolveEntryIntensity(entry);
      if ((INTENSITY_RANK[dayIntensity] ?? 0) > (INTENSITY_RANK[peakIntensity] ?? 0)) {
        peakIntensity = dayIntensity;
      }
    }
    return sum + computeScheduleDayMinutes(entry);
  }, 0);

  let dominantSport: SportMicronutrientProfile | undefined;
  if (trainingDaysCount > 0 && (explicitSportSeen || profile.doesExercise)) {
    let bestWeight = -1;
    for (const [sport, weight] of sportWeights.entries()) {
      if (weight > bestWeight) {
        bestWeight = weight;
        dominantSport = sport;
      }
    }
  } else if (trainingDaysCount === 0) {
    dominantSport = "none";
  }

  return computeMicronutrientsForLoad(profile, weeklyActivityMinutes / 7, {
    menstrualPhaseActive,
    hasTrainingDay: trainingDaysCount > 0,
    isRestDay: trainingDaysCount === 0,
    ...(dominantSport !== undefined ? { sportProfile: dominantSport } : {}),
    ...(trainingDaysCount > 0 ? { workoutIntensity: peakIntensity } : {}),
    ...(dominantWork !== undefined ? { workIntensity: dominantWork } : {}),
  });
};
