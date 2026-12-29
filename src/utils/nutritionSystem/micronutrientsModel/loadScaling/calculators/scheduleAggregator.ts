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

const SPORT_PROFILE_VALUES = new Set<string>([
  "endurance",
  "resistance",
  "explosive",
  "mixed",
  "mobility",
]);

const resolveExplicitSportProfile = (
  rawSportType: string,
): SportMicronutrientProfile | null => {
  const normalized = rawSportType.toLowerCase();
  if (SPORT_PROFILE_VALUES.has(normalized)) {
    return normalized as SportMicronutrientProfile;
  }
  return classifySportTypeSemantic(rawSportType, true);
};

const resolveEntrySportProfile = (
  entry: DayScheduleEntry,
  profile: CorePhysiologyProfile,
): SportMicronutrientProfile => {
  const raw = (entry.sportType ?? "").trim();
  if (!raw) {
    return profile.doesExercise ? profile.exerciseType : "mixed";
  }
  return resolveExplicitSportProfile(raw) ?? "mixed";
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

interface WeeklyScheduleAggregate {
  menstrualPhaseActive: boolean;
  trainingDaysCount: number;
  peakIntensity: NonNullable<MicronutrientLoadOptions["workoutIntensity"]>;
  peakWorkRank: number;
  dominantWork?: WorkDemandInput;
  explicitSportSeen: boolean;
  sportWeights: Map<SportMicronutrientProfile, number>;
}

const updateWorkDemand = (
  aggregate: WeeklyScheduleAggregate,
  entry: DayScheduleEntry,
): void => {
  const workRank = WORK_RANK[entry.workMovement] ?? 0;
  if (workRank > aggregate.peakWorkRank) {
    aggregate.peakWorkRank = workRank;
    aggregate.dominantWork = entry.workMovement;
  }
};

const updateTrainingAggregate = ({
  aggregate,
  entry,
  profile,
  trainMin,
}: {
  aggregate: WeeklyScheduleAggregate;
  entry: DayScheduleEntry;
  profile: CorePhysiologyProfile;
  trainMin: number;
}): void => {
  aggregate.trainingDaysCount += 1;
  if (entry.sportType?.trim()) aggregate.explicitSportSeen = true;
  const sport = resolveEntrySportProfile(entry, profile);
  aggregate.sportWeights.set(
    sport,
    (aggregate.sportWeights.get(sport) ?? 0) + trainMin,
  );
  const dayIntensity = resolveEntryIntensity(entry);
  const peakRank = INTENSITY_RANK[aggregate.peakIntensity] ?? 0;
  if ((INTENSITY_RANK[dayIntensity] ?? 0) > peakRank) {
    aggregate.peakIntensity = dayIntensity;
  }
};

const accumulateScheduleDay = ({
  aggregate,
  entry,
  profile,
}: {
  aggregate: WeeklyScheduleAggregate;
  entry: DayScheduleEntry;
  profile: CorePhysiologyProfile;
}): number => {
  if (hasMenstrualScheduleFlag(entry)) {
    aggregate.menstrualPhaseActive = true;
  }
  updateWorkDemand(aggregate, entry);
  const trainMin = resolveDayWorkoutMinutes(entry);
  if (trainMin > 0) {
    updateTrainingAggregate({ aggregate, entry, profile, trainMin });
  }
  return computeScheduleDayMinutes(entry);
};

const resolveDominantSport = (
  aggregate: WeeklyScheduleAggregate,
  profile: CorePhysiologyProfile,
): SportMicronutrientProfile | undefined => {
  if (aggregate.trainingDaysCount === 0) return "none";
  const hasSportSource = aggregate.explicitSportSeen || profile.doesExercise;
  if (!hasSportSource) return undefined;
  let dominantSport: SportMicronutrientProfile | undefined;
  let bestWeight = -1;
  for (const [sport, weight] of aggregate.sportWeights.entries()) {
    if (weight > bestWeight) {
      bestWeight = weight;
      dominantSport = sport;
    }
  }
  return dominantSport;
};

export const computeMicronutrients = (
  profile: CorePhysiologyProfile,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
): MicronutrientsResult => {
  const aggregate: WeeklyScheduleAggregate = {
    menstrualPhaseActive: false,
    trainingDaysCount: 0,
    peakIntensity: "light",
    peakWorkRank: 0,
    explicitSportSeen: false,
    sportWeights: new Map<SportMicronutrientProfile, number>(),
  };

  const weeklyActivityMinutes = DAYS_OF_WEEK.reduce((sum, day) => {
    const entry = weeklySchedule[day];
    if (!entry) return sum;
    return sum + accumulateScheduleDay({ aggregate, entry, profile });
  }, 0);
  const dominantSport = resolveDominantSport(aggregate, profile);

  return computeMicronutrientsForLoad(profile, weeklyActivityMinutes / 7, {
    menstrualPhaseActive: aggregate.menstrualPhaseActive,
    hasTrainingDay: aggregate.trainingDaysCount > 0,
    isRestDay: aggregate.trainingDaysCount === 0,
    ...(dominantSport !== undefined ? { sportProfile: dominantSport } : {}),
    ...(aggregate.trainingDaysCount > 0
      ? { workoutIntensity: aggregate.peakIntensity }
      : {}),
    ...(aggregate.dominantWork !== undefined
      ? { workIntensity: aggregate.dominantWork }
      : {}),
  });
};
