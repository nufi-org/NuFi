import type {
  BodyCompositionResult,
  CalibrationSettings,
  CorePhysiologyProfile,
  DayMacroAllocation,
  DayOfWeek,
  DayScheduleEntry,
  EnergyExpenditureResult,
  FatBreakdown,
  MacrosAndFiberResult,
  MealMacroSlice,
} from "@/src/types/nutritionSystem";
import {
  calculatePlannedDayEnergy,
  DAYS_OF_WEEK,
  resolveEffectiveExertionTier,
} from "./energyExpenditure";

const roundTo = (value: number, decimals = 1): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const getGoalCalorieDelta = (
  goal: CorePhysiologyProfile["goal"],
  pace: CorePhysiologyProfile["goalPace"],
  tdee: number,
): number => {
  if (goal === "maintain") return 0;
  if (goal === "cut") {
    const requested =
      pace === "conservative" ? -300 : pace === "aggressive" ? -600 : -450;
    const maxSafeDeficit = -Math.round(tdee * 0.25);
    return Math.max(requested, maxSafeDeficit);
  }
  return pace === "conservative" ? 200 : pace === "aggressive" ? 450 : 300;
};

export const computeProteinReferenceMass = (
  profile: CorePhysiologyProfile,
  bodyComp: BodyCompositionResult,
): {
  massKg: number;
  basis: "lbm" | "adjusted_target_mass";
} => {
  if (!bodyComp.highBodyFatDetected) {
    return {
      massKg: bodyComp.lbmKg,
      basis: "lbm",
    };
  }

  const targetBf = profile.sex === "male" ? 0.18 : 0.25;
  const targetHealthyMass = bodyComp.lbmKg / (1 - targetBf);
  const adjusted =
    targetHealthyMass + 0.25 * Math.max(0, profile.weightKg - targetHealthyMass);

  return {
    massKg: roundTo(Math.max(bodyComp.lbmKg, adjusted), 1),
    basis: "adjusted_target_mass",
  };
};

export const computeFatBreakdown = (
  weeklyTargetKcal: number,
  referenceMassKg: number,
  goal: CorePhysiologyProfile["goal"],
): FatBreakdown => {
  const floorGramsPerKg = goal === "cut" ? 0.65 : 0.75;
  const floorGrams = Math.round(floorGramsPerKg * referenceMassKg);
  const pctBasedGrams = Math.round((weeklyTargetKcal * 0.25) / 9);
  const maxFatGrams = Math.round((weeklyTargetKcal * 0.35) / 9);

  const totalGrams = Math.max(
    40,
    Math.min(maxFatGrams, Math.max(floorGrams, pctBasedGrams)),
  );
  const totalKcal = totalGrams * 9;

  // Moderate saturated fat cap (< 10% of daily calories)
  const saturatedCapGrams = Math.max(
    1,
    Math.floor((weeklyTargetKcal * 0.099) / 9),
  );
  const saturatedTargetGrams = Math.min(
    saturatedCapGrams,
    Math.round(totalGrams * 0.27),
  );

  return {
    totalGrams,
    totalKcal,
    saturatedCapGrams,
    saturatedTargetGrams,
    transFatCapGrams: 0,
    floorGramsPerKg,
    unsaturatedFocusNoteKey: "nutritionSystem.macros.unsaturatedFocus",
  };
};

export const computeFiberTarget = (
  sex: CorePhysiologyProfile["sex"],
  weeklyTargetKcal: number,
): { targetGrams: number; range: { min: number; max: number } } => {
  const min = sex === "female" ? 25 : 30;
  const max = 38;
  const rawByCalories = Math.round((weeklyTargetKcal / 1000) * 14);
  return {
    targetGrams: Math.min(max, Math.max(min, rawByCalories)),
    range: { min: 25, max: 38 },
  };
};

const distributeAcrossMeals = (
  mealsPerDay: number,
  proteinGrams: number,
  fatGrams: number,
  carbsGrams: number,
  fiberGrams: number,
  hasTraining: boolean,
  workoutTiming: DayScheduleEntry["workoutTiming"],
): MealMacroSlice[] => {
  const count = Math.min(6, Math.max(1, Math.round(mealsPerDay || 3)));

  const carbWeights = Array.from({ length: count }, () => 1);
  if (hasTraining && workoutTiming !== "none") {
    const workoutMealIdx =
      workoutTiming === "morning"
        ? 0
        : workoutTiming === "midday"
          ? Math.min(1, count - 1)
          : workoutTiming === "afternoon"
            ? Math.max(0, count - 2)
            : count - 1;
    carbWeights[workoutMealIdx] += 0.6;
    if (workoutMealIdx > 0) carbWeights[workoutMealIdx - 1] += 0.35;
  }
  const totalCarbWeight = carbWeights.reduce((sum, w) => sum + w, 0);

  const slices: MealMacroSlice[] = [];
  let remainingProtein = proteinGrams;
  let remainingFat = fatGrams;
  let remainingCarbs = carbsGrams;
  let remainingFiber = fiberGrams;

  for (let i = 0; i < count; i++) {
    const isLast = i === count - 1;
    const p = isLast ? remainingProtein : Math.round(proteinGrams / count);
    const f = isLast ? remainingFat : Math.round(fatGrams / count);
    const c = isLast
      ? remainingCarbs
      : Math.round((carbsGrams * carbWeights[i]) / totalCarbWeight);
    const fib = isLast ? remainingFiber : Math.round(fiberGrams / count);

    remainingProtein -= p;
    remainingFat -= f;
    remainingCarbs -= c;
    remainingFiber -= fib;

    slices.push({
      mealIndex: i + 1,
      labelKey: `nutritionSystem.macros.mealLabel`,
      proteinGrams: Math.max(0, p),
      fatGrams: Math.max(0, f),
      carbsGrams: Math.max(0, c),
      fiberGrams: Math.max(0, fib),
      kcal: Math.max(0, p * 4 + c * 4 + f * 9),
    });
  }

  return slices;
};

export const computeMacrosAndFiber = (
  profile: CorePhysiologyProfile,
  bodyComp: BodyCompositionResult,
  energy: EnergyExpenditureResult,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
  calibration: CalibrationSettings,
  options: { rebalanceWeek?: boolean } = {},
): MacrosAndFiberResult => {
  const safeAge =
    Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 28;
  const safeWeightKg =
    Number.isFinite(profile.weightKg) && profile.weightKg > 0
      ? profile.weightKg
      : 70;
  const rebalanceWeek = options.rebalanceWeek === true;
  const rebalanceMode: "isolated" | "rebalanced" = rebalanceWeek
    ? "rebalanced"
    : "isolated";

  const plannedDayBreakdowns = DAYS_OF_WEEK.map((day) =>
    calculatePlannedDayEnergy(
      weeklySchedule[day],
      energy.combinedBmrKcal,
      safeWeightKg,
    ),
  );
  const plannedWeeklyAvgTdee = Math.max(
    1,
    Math.round(
      plannedDayBreakdowns.reduce((sum, d) => sum + d.totalDayTdeeKcal, 0) / 7,
    ),
  );
  const effectiveBaseTdee = rebalanceWeek
    ? energy.weeklyAverageTdeeKcal
    : plannedWeeklyAvgTdee;

  const minSafeCalories =
    profile.physiologicalStatus === "pregnant"
      ? 1600
      : safeAge < 18
        ? Math.max(1500, effectiveBaseTdee)
        : profile.sex === "female"
          ? 1200
          : 1500;
  const rawGoalDelta = getGoalCalorieDelta(
    profile.goal,
    profile.goalPace,
    effectiveBaseTdee,
  );
  const clampedManualAdj = Number.isFinite(calibration.manualCalorieAdjustmentKcal)
    ? Math.max(-300, Math.min(300, Math.round(calibration.manualCalorieAdjustmentKcal)))
    : 0;

  const isNoDeficitStatus =
    profile.physiologicalStatus === "pregnant" ||
    profile.physiologicalStatus === "lactating" ||
    safeAge < 18;
  const protectedDelta = isNoDeficitStatus
    ? Math.max(0, rawGoalDelta)
    : rawGoalDelta;
  const effectiveManualAdj = isNoDeficitStatus
    ? Math.max(0, clampedManualAdj)
    : clampedManualAdj;
  const safetyGuardOverrodeManualAdjustment =
    isNoDeficitStatus && clampedManualAdj < 0;

  const rawTarget = effectiveBaseTdee + protectedDelta + effectiveManualAdj;
  const maxSafeCalories = effectiveBaseTdee + 700;
  const weeklyAverageTargetKcal = Math.round(
    Math.min(maxSafeCalories, Math.max(minSafeCalories, rawTarget)),
  );
  const safetyBoundsApplied =
    rawTarget < minSafeCalories ||
    rawTarget > maxSafeCalories ||
    safetyGuardOverrodeManualAdjustment;

  const { massKg: proteinReferenceMassKg, basis: proteinBasis } =
    computeProteinReferenceMass(profile, bodyComp);

  const isPlantOnlyProtein =
    profile.foodSources?.dietaryPattern === "vegan" ||
    (Array.isArray(profile.foodSources?.proteinSources) &&
      profile.foodSources.proteinSources.length > 0 &&
      profile.foodSources.proteinSources.every(
        (s) => s === "legumes" || s === "tofu",
      ));

  let targetGPerKg =
    profile.goal === "cut" ? 2.0 : profile.goal === "bulk" ? 1.9 : 1.8;
  if (isPlantOnlyProtein) {
    targetGPerKg += 0.1;
  }
  const maxProteinByCalories = Math.round(
    (weeklyAverageTargetKcal * 0.4) / 4,
  );
  const rawProtein = Math.round(proteinReferenceMassKg * targetGPerKg);
  const minProtein = Math.round(proteinReferenceMassKg * 1.6);
  const proteinGramsPerDay = Math.min(
    maxProteinByCalories,
    Math.max(minProtein, rawProtein),
  );
  const proteinGramsPerKgBasis = roundTo(
    proteinGramsPerDay / Math.max(1, proteinReferenceMassKg),
    2,
  );

  const fatBreakdown = computeFatBreakdown(
    weeklyAverageTargetKcal,
    proteinReferenceMassKg,
    profile.goal,
  );

  const remainingCarbKcal = Math.max(
    200,
    weeklyAverageTargetKcal - proteinGramsPerDay * 4 - fatBreakdown.totalKcal,
  );
  const weeklyAverageCarbsGrams = Math.round(remainingCarbKcal / 4);

  const { targetGrams: fiberTargetGrams, range: fiberRange } =
    computeFiberTarget(profile.sex, weeklyAverageTargetKcal);

  const computeDemandWeight = (
    relWeight: number,
    effectiveTier: DayScheduleEntry["exertionTier"],
  ): number => {
    let demand = relWeight;
    if (effectiveTier === "high") {
      demand += 0.2;
    } else if (effectiveTier === "moderate") {
      demand += 0.1;
    } else if (effectiveTier === "light") {
      demand -= 0.03;
    } else {
      demand -= 0.1;
    }
    return Math.max(0.65, demand);
  };

  // Planned baseline carb weights (stable regardless of single-day execution overrides)
  const plannedWeights = DAYS_OF_WEEK.map((day, idx) => {
    const planned = plannedDayBreakdowns[idx];
    const relWeight = planned.totalDayTdeeKcal / plannedWeeklyAvgTdee;
    return computeDemandWeight(relWeight, planned.demandTier);
  });
  const plannedWeightSum = plannedWeights.reduce((acc, w) => acc + w, 0);
  const plannedMultipliers = plannedWeights.map(
    (w) => (w / plannedWeightSum) * 7,
  );
  const plannedDayCarbs = plannedMultipliers.map((mult) =>
    Math.max(40, Math.round(weeklyAverageCarbsGrams * mult)),
  );

  // Rebalanced weights (only used when user explicitly enables rebalanceWeek)
  const actualWeights = DAYS_OF_WEEK.map((day) => {
    const dayEnergy = energy.days[day];
    const entry = weeklySchedule[day];
    const effectiveTier =
      dayEnergy.demandTier ?? resolveEffectiveExertionTier(entry);
    return computeDemandWeight(dayEnergy.relativeWeight, effectiveTier);
  });
  const actualWeightSum = actualWeights.reduce((acc, w) => acc + w, 0);
  const actualMultipliers = actualWeights.map((w) => (w / actualWeightSum) * 7);

  const rebalancedDayCarbs = actualMultipliers.map((mult) =>
    Math.max(40, Math.round(weeklyAverageCarbsGrams * mult)),
  );
  if (rebalanceWeek) {
    // Distribute small rounding remainder evenly across training days (no single-day maxCarbIdx dump)
    const totalWeeklyCarbs = weeklyAverageCarbsGrams * 7;
    let remainder =
      totalWeeklyCarbs - rebalancedDayCarbs.reduce((acc, v) => acc + v, 0);
    let cursor = 0;
    while (remainder !== 0 && cursor < 28) {
      const idx = cursor % 7;
      if (remainder > 0) {
        rebalancedDayCarbs[idx] += 1;
        remainder -= 1;
      } else if (rebalancedDayCarbs[idx] > 40) {
        rebalancedDayCarbs[idx] -= 1;
        remainder += 1;
      }
      cursor += 1;
    }
  }

  const days = {} as Record<DayOfWeek, DayMacroAllocation>;
  DAYS_OF_WEEK.forEach((day, idx) => {
    const entry = weeklySchedule[day];
    const dayEnergy = energy.days[day];
    const plannedEnergy = plannedDayBreakdowns[idx];
    const adherenceStatus = entry.executionLog?.adherenceStatus ?? "as_planned";
    const contextFlags = entry.dayContextFlags ?? [];
    const hasOverride =
      adherenceStatus !== "as_planned" || contextFlags.length > 0;

    let dayCarbs = rebalanceWeek
      ? rebalancedDayCarbs[idx]
      : plannedDayCarbs[idx];
    let carbBiasMultiplier = rebalanceWeek
      ? actualMultipliers[idx]
      : plannedMultipliers[idx];
    let isIsolatedOverride = false;
    let overrideDeltaKcal = 0;
    let overrideReason: string | null = null;

    if (!rebalanceWeek && hasOverride) {
      // Isolate this single day's adjustment locally without touching the other 6 days
      const plannedBaseKcal =
        proteinGramsPerDay * 4 +
        fatBreakdown.totalGrams * 9 +
        plannedDayCarbs[idx] * 4;
      const energyDelta =
        dayEnergy.totalDayTdeeKcal - plannedEnergy.totalDayTdeeKcal;
      const carbDelta = Math.round(energyDelta / 4);
      const nextCarbs = Math.max(40, plannedDayCarbs[idx] + carbDelta);
      const candidateKcal =
        proteinGramsPerDay * 4 + fatBreakdown.totalGrams * 9 + nextCarbs * 4;
      const flooredKcal = Math.max(minSafeCalories, candidateKcal);
      dayCarbs =
        flooredKcal > candidateKcal
          ? Math.max(
              nextCarbs,
              Math.ceil(
                (minSafeCalories -
                  proteinGramsPerDay * 4 -
                  fatBreakdown.totalGrams * 9) /
                  4,
              ),
            )
          : nextCarbs;
      carbBiasMultiplier =
        dayCarbs / Math.max(1, weeklyAverageCarbsGrams);
      isIsolatedOverride = true;
      overrideDeltaKcal =
        proteinGramsPerDay * 4 +
        fatBreakdown.totalGrams * 9 +
        dayCarbs * 4 -
        plannedBaseKcal;
      overrideReason =
        adherenceStatus !== "as_planned"
          ? `adherence:${adherenceStatus}`
          : `context:${contextFlags.join(",")}`;
    }

    const dayHasTraining =
      dayEnergy.demandTier === "moderate" || dayEnergy.demandTier === "high";
    const dayKcal =
      proteinGramsPerDay * 4 + fatBreakdown.totalGrams * 9 + dayCarbs * 4;
    const workoutCarbFocusGrams = dayHasTraining
      ? Math.round(dayCarbs * 0.45)
      : 0;

    days[day] = {
      day,
      targetKcal: dayKcal,
      proteinGrams: proteinGramsPerDay,
      fatGrams: fatBreakdown.totalGrams,
      carbsGrams: dayCarbs,
      fiberGrams: fiberTargetGrams,
      carbBiasMultiplier: roundTo(carbBiasMultiplier, 2),
      workoutCarbFocusGrams,
      isIsolatedOverride,
      overrideDeltaKcal,
      overrideReason,
      meals: distributeAcrossMeals(
        profile.mealsPerDay,
        proteinGramsPerDay,
        fatBreakdown.totalGrams,
        dayCarbs,
        fiberTargetGrams,
        dayHasTraining,
        entry.workoutTiming,
      ),
    };
  });

  const dayList = DAYS_OF_WEEK.map((day) => days[day]);
  const weeklyAverageVerification = {
    avgKcal: Math.round(
      dayList.reduce((sum, d) => sum + d.targetKcal, 0) / 7,
    ),
    avgProtein: Math.round(
      dayList.reduce((sum, d) => sum + d.proteinGrams, 0) / 7,
    ),
    avgFat: Math.round(dayList.reduce((sum, d) => sum + d.fatGrams, 0) / 7),
    avgCarbs: Math.round(
      dayList.reduce((sum, d) => sum + d.carbsGrams, 0) / 7,
    ),
  };

  return {
    weeklyAverageTargetKcal,
    goalDeltaKcal: protectedDelta + effectiveManualAdj,
    safetyBoundsApplied,
    safetyGuardOverrodeManualAdjustment,
    rebalanceMode,
    weeklyPlannedBaselineKcal: Math.round(
      plannedWeeklyAvgTdee + protectedDelta + effectiveManualAdj,
    ),
    minSafeCalories,
    proteinGramsPerDay,
    proteinReferenceMassKg,
    proteinBasis,
    proteinGramsPerKgBasis,
    fatBreakdown,
    weeklyAverageCarbsGrams,
    fiberTargetGrams,
    fiberRange,
    days,
    weeklyAverageVerification,
  };
};
