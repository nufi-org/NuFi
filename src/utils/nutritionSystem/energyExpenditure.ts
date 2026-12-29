import type {
  AdherenceStatus,
  BodyCompositionResult,
  CorePhysiologyProfile,
  DayEnergyBreakdown,
  DayExertionTier,
  DayOfWeek,
  DayScheduleEntry,
  EnergyExpenditureResult,
  WalkingPace,
  WorkMovementLevel,
} from "@/src/types/nutritionSystem";

export const DAYS_OF_WEEK: readonly DayOfWeek[] = [
  "saturday",
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
] as const;

const WORK_NEAT_FACTORS: Record<WorkMovementLevel, number> = {
  sedentary: 0.14,
  light_standing: 0.24,
  moderate_active: 0.36,
  heavy_physical: 0.5,
};

const WALKING_MET_VALUES: Record<WalkingPace, number> = {
  easy: 3.2,
  brisk: 4.3,
  incline: 6.0,
};

export const EXERTION_TIER_DEFAULTS: Record<
  DayExertionTier,
  {
    tierNeatBoost: number;
    defaultSteps: number;
    defaultWalkMin: number;
    defaultTrainMin: number;
    defaultSets: number;
    defaultMet: number;
  }
> = {
  rest: {
    tierNeatBoost: 0,
    defaultSteps: 4000,
    defaultWalkMin: 15,
    defaultTrainMin: 0,
    defaultSets: 0,
    defaultMet: 3.5,
  },
  light: {
    tierNeatBoost: 0.05,
    defaultSteps: 7000,
    defaultWalkMin: 40,
    defaultTrainMin: 0,
    defaultSets: 0,
    defaultMet: 4.0,
  },
  moderate: {
    tierNeatBoost: 0.04,
    defaultSteps: 5500,
    defaultWalkMin: 25,
    defaultTrainMin: 50,
    defaultSets: 14,
    defaultMet: 5.8,
  },
  high: {
    tierNeatBoost: 0.08,
    defaultSteps: 7500,
    defaultWalkMin: 35,
    defaultTrainMin: 80,
    defaultSets: 22,
    defaultMet: 6.6,
  },
};

export const ADHERENCE_MULTIPLIERS: Record<AdherenceStatus, number> = {
  as_planned: 1.0,
  adjusted: 0.78,
  missed: 0.0,
};

export const calculateMifflinBmr = (
  sex: CorePhysiologyProfile["sex"],
  weightKg: number,
  heightCm: number,
  age: number,
): number => {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * age;
  return sex === "male" ? base + 5 : base - 161;
};

export const calculateKatchMcArdleBmr = (lbmKg: number): number =>
  370 + 21.6 * lbmKg;

export const calculateCunninghamBmr = (lbmKg: number): number =>
  500 + 22 * lbmKg;

export const resolveEffectiveExertionTier = (
  dayEntry: DayScheduleEntry,
): DayExertionTier => {
  if (dayEntry.exertionTier) return dayEntry.exertionTier;
  return dayEntry.hasTraining ? "moderate" : "rest";
};

const resolveSafeMetric = ({
  value,
  fallback,
}: {
  value: number;
  fallback: number;
}): number => {
  if (!Number.isFinite(value)) return fallback;
  if (value <= 0) return fallback;
  return value;
};

const resolveNonNegativeMetric = ({
  value,
  fallback,
}: {
  value: unknown;
  fallback: number;
}): number => {
  if (typeof value !== "number") return fallback;
  if (value >= 0) return value;
  return fallback;
};

const resolvePositiveMetric = ({
  value,
  fallback,
}: {
  value: unknown;
  fallback: number;
}): number => {
  if (typeof value !== "number") return fallback;
  if (value > 0) return value;
  return fallback;
};

export interface SafeCalorieBoundsResult {
  clampedManualAdj: number;
  isNoDeficitStatus: boolean;
  protectedDelta: number;
  effectiveManualAdj: number;
  safetyGuardOverrodeManualAdjustment: boolean;
  minSafeCalories: number;
  maxSafeCalories: number;
  rawTarget: number;
  targetCalories: number;
  safetyBoundsApplied: boolean;
}

/**
 * Single source of truth for P1 safety precedence and manual calorie adjustment
 * clamping across Tier 1, Tier 2, and Tier 3.
 * - pregnant, lactating, postpartum, and minors (age < 18) never receive a deficit
 *   or negative manualCalorieAdjustmentKcal.
 * - Minors (age < 18) use their own TDEE floor and never leak adult 1200/1500 kcal floors.
 */
type CalorieBoundsProfile = Pick<
  CorePhysiologyProfile,
  "sex" | "physiologicalStatus"
>;

const resolveSafeTdee = ({ tdeeKcal }: { tdeeKcal: number }): number => {
  if (!Number.isFinite(tdeeKcal)) return 1;
  if (tdeeKcal <= 0) return 1;
  return Math.round(tdeeKcal);
};

const resolveClampedManualAdjustment = ({
  manualCalorieAdjustmentKcal,
}: {
  manualCalorieAdjustmentKcal: number;
}): number => {
  if (!Number.isFinite(manualCalorieAdjustmentKcal)) return 0;
  return Math.max(
    -300,
    Math.min(300, Math.round(manualCalorieAdjustmentKcal)),
  );
};

const isNoDeficitPhysiology = ({
  status,
  safeAge,
}: {
  status: CorePhysiologyProfile["physiologicalStatus"];
  safeAge: number;
}): boolean => {
  if (status === "pregnant") return true;
  if (status === "lactating") return true;
  if (status === "postpartum") return true;
  return safeAge < 18;
};

const resolveMinSafeCalories = ({
  profile,
  safeTdee,
  safeAge,
  status,
}: {
  profile: CalorieBoundsProfile;
  safeTdee: number;
  safeAge: number;
  status: CorePhysiologyProfile["physiologicalStatus"];
}): number => {
  if (safeAge < 18) return safeTdee;
  if (status === "lactating") return Math.max(1800, safeTdee);
  if (status === "pregnant") return Math.max(1600, safeTdee);
  if (status === "postpartum") return Math.max(1600, safeTdee);
  if (profile.sex === "female") return 1200;
  return 1500;
};

const isBoundsExceeded = ({
  rawTarget,
  minSafeCalories,
  maxSafeCalories,
  safetyGuardOverrodeManualAdjustment,
}: {
  rawTarget: number;
  minSafeCalories: number;
  maxSafeCalories: number;
  safetyGuardOverrodeManualAdjustment: boolean;
}): boolean => {
  if (rawTarget < minSafeCalories) return true;
  if (rawTarget > maxSafeCalories) return true;
  return safetyGuardOverrodeManualAdjustment;
};

export const resolveSafeCalorieBounds = (params: {
  profile: CalorieBoundsProfile;
  safeAge: number;
  tdeeKcal: number;
  rawDelta: number;
  manualCalorieAdjustmentKcal: number;
}): SafeCalorieBoundsResult => {
  const safeTdee = resolveSafeTdee({ tdeeKcal: params.tdeeKcal });
  const clampedManualAdj = resolveClampedManualAdjustment({
    manualCalorieAdjustmentKcal: params.manualCalorieAdjustmentKcal,
  });
  const status = params.profile.physiologicalStatus;
  const isMinor = params.safeAge < 18;
  const isNoDeficitStatus = isNoDeficitPhysiology({
    status,
    safeAge: params.safeAge,
  });
  const protectedDelta = isNoDeficitStatus
    ? Math.max(0, params.rawDelta)
    : params.rawDelta;
  const effectiveManualAdj = isNoDeficitStatus
    ? Math.max(0, clampedManualAdj)
    : clampedManualAdj;
  const safetyGuardOverrodeManualAdjustment =
    isNoDeficitStatus && clampedManualAdj < 0;
  const minSafeCalories = resolveMinSafeCalories({
    profile: params.profile,
    safeTdee,
    safeAge: params.safeAge,
    status,
  });
  const maxSafeCalories = safeTdee + 700;
  const rawTarget = safeTdee + protectedDelta + effectiveManualAdj;
  const targetCalories = Math.round(
    Math.min(maxSafeCalories, Math.max(minSafeCalories, rawTarget)),
  );
  const safetyBoundsApplied = isBoundsExceeded({
    rawTarget,
    minSafeCalories,
    maxSafeCalories,
    safetyGuardOverrodeManualAdjustment,
  });
  return {
    clampedManualAdj,
    isNoDeficitStatus,
    protectedDelta,
    effectiveManualAdj,
    safetyGuardOverrodeManualAdjustment,
    minSafeCalories,
    maxSafeCalories,
    rawTarget,
    targetCalories,
    safetyBoundsApplied,
  };
};
const resolveAdherenceStatus = (
  dayEntry: DayScheduleEntry,
): AdherenceStatus => {
  const executionLog = dayEntry.executionLog;
  if (!executionLog) return "as_planned";
  return executionLog.adherenceStatus ?? "as_planned";
};

const resolveAdherenceMultiplier = ({
  status,
}: {
  status: AdherenceStatus;
}): number => ADHERENCE_MULTIPLIERS[status] ?? 1.0;

const resolveWorkNeatFactor = ({
  dayEntry,
}: {
  dayEntry: DayScheduleEntry;
}): number => WORK_NEAT_FACTORS[dayEntry.workMovement] ?? 0.14;

const resolveTierNeatBoost = ({
  status,
  tierDefaults,
}: {
  status: AdherenceStatus;
  tierDefaults: (typeof EXERTION_TIER_DEFAULTS)[DayExertionTier];
}): number => {
  if (status === "missed") return 0;
  return tierDefaults.tierNeatBoost;
};

const computeWorkNeatKcal = ({
  dayEntry,
  adherenceStatus,
  tierDefaults,
  safeWeightKg,
  safeBmrKcal,
}: {
  dayEntry: DayScheduleEntry;
  adherenceStatus: AdherenceStatus;
  tierDefaults: (typeof EXERTION_TIER_DEFAULTS)[DayExertionTier];
  safeWeightKg: number;
  safeBmrKcal: number;
}): number => {
  const workFactor =
    resolveWorkNeatFactor({ dayEntry }) +
    resolveTierNeatBoost({ status: adherenceStatus, tierDefaults });
  const steps = resolveNonNegativeMetric({
    value: dayEntry.nonExerciseSteps,
    fallback: tierDefaults.defaultSteps,
  });
  const effectiveSteps =
    adherenceStatus === "missed" ? Math.round(steps * 0.75) : steps;
  const stepsKcal = effectiveSteps * (0.04 * (safeWeightKg / 70));
  return Math.round(safeBmrKcal * workFactor + stepsKcal);
};

const resolveWalkAdherenceFactor = ({
  status,
}: {
  status: AdherenceStatus;
}): number => {
  if (status === "missed") return 0.5;
  if (status === "adjusted") return 0.85;
  return 1.0;
};

const computeWalkingKcal = ({
  dayEntry,
  adherenceStatus,
  safeWeightKg,
  tierDefaults,
}: {
  dayEntry: DayScheduleEntry;
  adherenceStatus: AdherenceStatus;
  safeWeightKg: number;
  tierDefaults: (typeof EXERTION_TIER_DEFAULTS)[DayExertionTier];
}): number => {
  const rawWalkingMin = resolveNonNegativeMetric({
    value: dayEntry.mandatoryWalkingMinutes,
    fallback: tierDefaults.defaultWalkMin,
  });
  const walkAdherenceFactor = resolveWalkAdherenceFactor({
    status: adherenceStatus,
  });
  const walkMet = WALKING_MET_VALUES[dayEntry.walkingPace] ?? 3.2;
  return Math.round(
    Math.max(
      0,
      (walkMet - 1) *
        safeWeightKg *
        ((rawWalkingMin * walkAdherenceFactor) / 60),
    ),
  );
};

const isTrainingTier = ({ tier }: { tier: DayExertionTier }): boolean => {
  if (tier === "moderate") return true;
  return tier === "high";
};

const resolveEffortMet = ({
  effortMethod,
}: {
  effortMethod: DayScheduleEntry["effortMethod"];
}): number => {
  if (effortMethod === "explosive") return 6.5;
  if (effortMethod === "near_failure") return 6.0;
  return 5.2;
};

const resolveSetEpocPerSet = ({
  effortMethod,
}: {
  effortMethod: DayScheduleEntry["effortMethod"];
}): number => {
  if (effortMethod === "near_failure") return 4.5;
  if (effortMethod === "explosive") return 4.0;
  return 3.0;
};

const resolveContextTrainMultiplier = ({
  contextFlags,
}: {
  contextFlags: string[];
}): number => {
  if (contextFlags.includes("heavy_training")) return 1.15;
  if (contextFlags.includes("deload")) return 0.85;
  return 1.0;
};

const computeTrainingKcal = ({
  dayEntry,
  plannedTier,
  tierDefaults,
  safeWeightKg,
  adherenceMultiplier,
}: {
  dayEntry: DayScheduleEntry;
  plannedTier: DayExertionTier;
  tierDefaults: (typeof EXERTION_TIER_DEFAULTS)[DayExertionTier];
  safeWeightKg: number;
  adherenceMultiplier: number;
}): number => {
  if (!isTrainingTier({ tier: plannedTier })) return 0;
  if (adherenceMultiplier <= 0) return 0;
  const durationMin = resolvePositiveMetric({
    value: dayEntry.trainingDurationMinutes,
    fallback: tierDefaults.defaultTrainMin,
  });
  const setsCount = resolvePositiveMetric({
    value: dayEntry.setsCount,
    fallback: tierDefaults.defaultSets,
  });
  const effortMet = resolveEffortMet({ effortMethod: dayEntry.effortMethod });
  const baseMet = plannedTier === "high"
    ? Math.max(tierDefaults.defaultMet, effortMet)
    : effortMet;
  const setEpocPerSet = resolveSetEpocPerSet({
    effortMethod: dayEntry.effortMethod,
  });
  const durationBurn = (baseMet - 1) * safeWeightKg * (durationMin / 60);
  const setsRecoveryBurn = setsCount * setEpocPerSet * (safeWeightKg / 70);
  const contextTrainMultiplier = resolveContextTrainMultiplier({
    contextFlags: dayEntry.dayContextFlags ?? [],
  });
  return Math.round(
    Math.max(
      0,
      (durationBurn + setsRecoveryBurn) *
        adherenceMultiplier *
        contextTrainMultiplier,
    ),
  );
};

export const calculateDayEnergy = (
  dayEntry: DayScheduleEntry,
  combinedBmrKcal: number,
  weightKg: number,
): Omit<DayEnergyBreakdown, "relativeWeight"> => {
  const safeWeightKg = resolveSafeMetric({ value: weightKg, fallback: 70 });
  const safeBmrKcal = resolveSafeMetric({
    value: combinedBmrKcal,
    fallback: 1500,
  });
  const plannedTier = resolveEffectiveExertionTier(dayEntry);
  const tierDefaults = EXERTION_TIER_DEFAULTS[plannedTier];
  const adherenceStatus = resolveAdherenceStatus(dayEntry);
  const adherenceMultiplier = resolveAdherenceMultiplier({
    status: adherenceStatus,
  });
  const workNeatKcal = computeWorkNeatKcal({
    dayEntry,
    adherenceStatus,
    tierDefaults,
    safeWeightKg,
    safeBmrKcal,
  });
  const walkingKcal = computeWalkingKcal({
    dayEntry,
    adherenceStatus,
    safeWeightKg,
    tierDefaults,
  });
  const trainingKcal = computeTrainingKcal({
    dayEntry,
    plannedTier,
    tierDefaults,
    safeWeightKg,
    adherenceMultiplier,
  });
  const totalDayTdeeKcal = Math.round(
    safeBmrKcal + workNeatKcal + walkingKcal + trainingKcal,
  );
  const tierHasTraining = isTrainingTier({ tier: plannedTier });
  const demandTier: DayExertionTier =
    adherenceStatus === "missed" && tierHasTraining ? "rest" : plannedTier;
  return {
    day: dayEntry.day,
    bmrKcal: Math.round(safeBmrKcal),
    workNeatKcal,
    walkingKcal,
    trainingKcal,
    totalDayTdeeKcal,
    adherenceMultiplier,
    demandTier,
  };
};
/**
 * Computes the planned baseline energy for a day ignoring single-day execution
 * overrides (missed/adjusted adherence and temporary dayContextFlags) so single-day
 * overrides can stay isolated without distorting the other 6 days of the week.
 */
export const calculatePlannedDayEnergy = (
  dayEntry: DayScheduleEntry,
  combinedBmrKcal: number,
  weightKg: number,
): Omit<DayEnergyBreakdown, "relativeWeight"> => {
  const baselineEntry: DayScheduleEntry = {
    ...dayEntry,
    dayContextFlags: [],
    executionLog: {
      ...dayEntry.executionLog,
      adherenceStatus: "as_planned",
    },
  };
  return calculateDayEnergy(baselineEntry, combinedBmrKcal, weightKg);
};

const resolveLbmEquation = ({
  highMuscleMassDetected,
}: {
  highMuscleMassDetected: boolean;
}): "cunningham" | "katch_mcardle" =>
  highMuscleMassDetected ? "cunningham" : "katch_mcardle";

const resolveLbmBmrKcal = ({
  equation,
  lbmKg,
}: {
  equation: "cunningham" | "katch_mcardle";
  lbmKg: number;
}): number => {
  if (equation === "cunningham") return calculateCunninghamBmr(lbmKg);
  return calculateKatchMcArdleBmr(lbmKg);
};

export const computeEnergyExpenditure = (
  profile: CorePhysiologyProfile,
  bodyComp: BodyCompositionResult,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
): EnergyExpenditureResult => {
  const safeWeightKg = resolveSafeMetric({ value: profile.weightKg, fallback: 70 });
  const safeHeightCm = resolveSafeMetric({ value: profile.heightCm, fallback: 170 });
  const safeAge = resolveSafeMetric({ value: profile.age, fallback: 28 });
  const mifflinBmrKcal = Math.round(
    calculateMifflinBmr(profile.sex, safeWeightKg, safeHeightCm, safeAge),
  );
  const lbmEquationUsed = resolveLbmEquation({
    highMuscleMassDetected: bodyComp.highMuscleMassDetected,
  });
  const lbmBmrKcal = Math.round(
    resolveLbmBmrKcal({
      equation: lbmEquationUsed,
      lbmKg: bodyComp.lbmKg,
    }),
  );

  const combinedBmrKcal = Math.round((mifflinBmrKcal + lbmBmrKcal) / 2);

  const rawDays = DAYS_OF_WEEK.map((day) =>
    calculateDayEnergy(weeklySchedule[day], combinedBmrKcal, safeWeightKg),
  );

  const totalWeeklyTdee = rawDays.reduce(
    (sum, item) => sum + item.totalDayTdeeKcal,
    0,
  );
  const weeklyAverageTdeeKcal = Math.max(1, Math.round(totalWeeklyTdee / 7));

  const days = {} as Record<DayOfWeek, DayEnergyBreakdown>;
  for (const rawDay of rawDays) {
    days[rawDay.day] = {
      ...rawDay,
      relativeWeight:
        Math.round((rawDay.totalDayTdeeKcal / weeklyAverageTdeeKcal) * 1000) /
        1000,
    };
  }

  return {
    mifflinBmrKcal,
    lbmEquationUsed,
    lbmBmrKcal,
    combinedBmrKcal,
    weeklyAverageTdeeKcal,
    days,
  };
};
