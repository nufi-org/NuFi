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
export const resolveSafeCalorieBounds = (params: {
  profile: Pick<CorePhysiologyProfile, "sex" | "physiologicalStatus">;
  safeAge: number;
  tdeeKcal: number;
  rawDelta: number;
  manualCalorieAdjustmentKcal: number;
}): SafeCalorieBoundsResult => {
  const safeTdee =
    Number.isFinite(params.tdeeKcal) && params.tdeeKcal > 0
      ? Math.round(params.tdeeKcal)
      : 1;
  const clampedManualAdj = Number.isFinite(params.manualCalorieAdjustmentKcal)
    ? Math.max(-300, Math.min(300, Math.round(params.manualCalorieAdjustmentKcal)))
    : 0;

  const status = params.profile.physiologicalStatus;
  const isMinor = params.safeAge < 18;
  const isNoDeficitStatus =
    status === "pregnant" ||
    status === "lactating" ||
    status === "postpartum" ||
    isMinor;

  const protectedDelta = isNoDeficitStatus
    ? Math.max(0, params.rawDelta)
    : params.rawDelta;
  const effectiveManualAdj = isNoDeficitStatus
    ? Math.max(0, clampedManualAdj)
    : clampedManualAdj;
  const safetyGuardOverrodeManualAdjustment =
    isNoDeficitStatus && clampedManualAdj < 0;

  const minSafeCalories = isMinor
    ? safeTdee
    : status === "lactating"
      ? Math.max(1800, safeTdee)
      : status === "pregnant" || status === "postpartum"
        ? Math.max(1600, safeTdee)
        : params.profile.sex === "female"
          ? 1200
          : 1500;
  const maxSafeCalories = safeTdee + 700;
  const rawTarget = safeTdee + protectedDelta + effectiveManualAdj;
  const targetCalories = Math.round(
    Math.min(maxSafeCalories, Math.max(minSafeCalories, rawTarget)),
  );
  const safetyBoundsApplied =
    rawTarget < minSafeCalories ||
    rawTarget > maxSafeCalories ||
    safetyGuardOverrodeManualAdjustment;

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

export const calculateDayEnergy = (
  dayEntry: DayScheduleEntry,
  combinedBmrKcal: number,
  weightKg: number,
): Omit<DayEnergyBreakdown, "relativeWeight"> => {
  const safeWeightKg =
    Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 70;
  const safeBmrKcal =
    Number.isFinite(combinedBmrKcal) && combinedBmrKcal > 0
      ? combinedBmrKcal
      : 1500;
  const plannedTier = resolveEffectiveExertionTier(dayEntry);
  const tierDefaults = EXERTION_TIER_DEFAULTS[plannedTier];
  const adherenceStatus = dayEntry.executionLog?.adherenceStatus ?? "as_planned";
  const adherenceMultiplier = ADHERENCE_MULTIPLIERS[adherenceStatus] ?? 1.0;

  const workFactor =
    (WORK_NEAT_FACTORS[dayEntry.workMovement] ?? 0.14) +
    (adherenceStatus === "missed" ? 0 : tierDefaults.tierNeatBoost);

  const steps =
    typeof dayEntry.nonExerciseSteps === "number" &&
    dayEntry.nonExerciseSteps >= 0
      ? dayEntry.nonExerciseSteps
      : tierDefaults.defaultSteps;
  const effectiveSteps =
    adherenceStatus === "missed" ? Math.round(steps * 0.75) : steps;
  const stepsKcal = effectiveSteps * (0.04 * (safeWeightKg / 70));
  const workNeatKcal = Math.round(safeBmrKcal * workFactor + stepsKcal);

  const rawWalkingMin =
    typeof dayEntry.mandatoryWalkingMinutes === "number" &&
    dayEntry.mandatoryWalkingMinutes >= 0
      ? dayEntry.mandatoryWalkingMinutes
      : tierDefaults.defaultWalkMin;
  const walkAdherenceFactor =
    adherenceStatus === "missed"
      ? 0.5
      : adherenceStatus === "adjusted"
        ? 0.85
        : 1.0;
  const walkMet = WALKING_MET_VALUES[dayEntry.walkingPace] ?? 3.2;
  const walkingKcal = Math.round(
    Math.max(
      0,
      (walkMet - 1) * safeWeightKg * ((rawWalkingMin * walkAdherenceFactor) / 60),
    ),
  );

  const tierHasTraining =
    plannedTier === "moderate" || plannedTier === "high";
  let trainingKcal = 0;

  if (tierHasTraining && adherenceMultiplier > 0) {
    const durationMin =
      typeof dayEntry.trainingDurationMinutes === "number" &&
      dayEntry.trainingDurationMinutes > 0
        ? dayEntry.trainingDurationMinutes
        : tierDefaults.defaultTrainMin;

    const setsCount =
      typeof dayEntry.setsCount === "number" && dayEntry.setsCount > 0
        ? dayEntry.setsCount
        : tierDefaults.defaultSets;

    const effortMet =
      dayEntry.effortMethod === "explosive"
        ? 6.5
        : dayEntry.effortMethod === "near_failure"
          ? 6.0
          : 5.2;
    const baseMet =
      plannedTier === "high"
        ? Math.max(tierDefaults.defaultMet, effortMet)
        : effortMet;

    const setEpocPerSet =
      dayEntry.effortMethod === "near_failure"
        ? 4.5
        : dayEntry.effortMethod === "explosive"
          ? 4.0
          : 3.0;

    const durationBurn = (baseMet - 1) * safeWeightKg * (durationMin / 60);
    const setsRecoveryBurn = setsCount * setEpocPerSet * (safeWeightKg / 70);
    const contextFlags = dayEntry.dayContextFlags ?? [];
    const contextTrainMultiplier = contextFlags.includes("heavy_training")
      ? 1.15
      : contextFlags.includes("deload")
        ? 0.85
        : 1.0;
    trainingKcal = Math.round(
      Math.max(
        0,
        (durationBurn + setsRecoveryBurn) *
          adherenceMultiplier *
          contextTrainMultiplier,
      ),
    );
  }

  const totalDayTdeeKcal = Math.round(
    safeBmrKcal + workNeatKcal + walkingKcal + trainingKcal,
  );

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

export const computeEnergyExpenditure = (
  profile: CorePhysiologyProfile,
  bodyComp: BodyCompositionResult,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
): EnergyExpenditureResult => {
  const safeWeightKg =
    Number.isFinite(profile.weightKg) && profile.weightKg > 0
      ? profile.weightKg
      : 70;
  const safeHeightCm =
    Number.isFinite(profile.heightCm) && profile.heightCm > 0
      ? profile.heightCm
      : 170;
  const safeAge =
    Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 28;

  const mifflinBmrKcal = Math.round(
    calculateMifflinBmr(profile.sex, safeWeightKg, safeHeightCm, safeAge),
  );

  const lbmEquationUsed = bodyComp.highMuscleMassDetected
    ? "cunningham"
    : "katch_mcardle";
  const lbmBmrKcal = Math.round(
    lbmEquationUsed === "cunningham"
      ? calculateCunninghamBmr(bodyComp.lbmKg)
      : calculateKatchMcArdleBmr(bodyComp.lbmKg),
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
