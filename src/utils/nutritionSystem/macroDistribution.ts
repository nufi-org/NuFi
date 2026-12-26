import type {
  BodyCompositionResult,
  CalibrationSettings,
  CorePhysiologyProfile,
  DayExertionTier,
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
  resolveSafeCalorieBounds,
} from "./energyExpenditure";

export interface MacroTargetInput {
  profile: CorePhysiologyProfile;
  bodyComp: BodyCompositionResult;
  energy: EnergyExpenditureResult;
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>;
  calibration: CalibrationSettings;
  options?: { rebalanceWeek?: boolean };
}

export interface MealDistributionInput {
  mealsPerDay: number;
  orderedSlotIds?: readonly string[];
  proteinGrams: number;
  fatGrams: number;
  carbsGrams: number;
  fiberGrams: number;
  hasTraining: boolean;
  workoutTiming: DayScheduleEntry["workoutTiming"];
}

const TIER_DEMAND_OFFSETS: Readonly<Record<DayExertionTier, number>> = {
  high: 0.2,
  moderate: 0.1,
  light: -0.03,
  rest: -0.1,
};

const roundTo = (value: number, decimals = 1): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

export const getGoalCalorieDelta = (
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
    return { massKg: bodyComp.lbmKg, basis: "lbm" };
  }

  const safeWeightKg =
    Number.isFinite(profile.weightKg) && profile.weightKg > 0
      ? profile.weightKg
      : 70;
  const targetBf = profile.sex === "male" ? 0.18 : 0.25;
  const targetHealthyMass = bodyComp.lbmKg / (1 - targetBf);
  const adjusted =
    targetHealthyMass + 0.25 * Math.max(0, safeWeightKg - targetHealthyMass);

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
    totalKcal: totalGrams * 9,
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

export const allocateWeightedIntegers = (
  total: number,
  weights: readonly number[],
): number[] => {
  const count = weights.length;
  if (count === 0) return [];
  const targetTotal = Number.isFinite(total) ? Math.max(0, Math.round(total)) : 0;
  const safeWeights = weights.map((w) =>
    Number.isFinite(w) && w > 0 ? w : 0,
  );
  const weightSum = safeWeights.reduce((acc, w) => acc + w, 0);
  const normalizedWeights =
    weightSum > 0 ? safeWeights : safeWeights.map(() => 1);
  const normalizedSum =
    weightSum > 0 ? weightSum : count;

  const exactShares = normalizedWeights.map(
    (w) => (targetTotal * w) / normalizedSum,
  );
  const allocated = exactShares.map((share) => Math.floor(share));
  const remainder = targetTotal - allocated.reduce((acc, v) => acc + v, 0);

  if (remainder > 0) {
    const rankedIndices = exactShares
      .map((share, index) => ({ index, fraction: share - allocated[index] }))
      .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
    for (let i = 0; i < remainder; i++) {
      allocated[rankedIndices[i].index] += 1;
    }
  }

  return allocated;
};

const resolveWorkoutMealIndex = (
  count: number,
  workoutTiming: DayScheduleEntry["workoutTiming"],
): number => {
  if (workoutTiming === "morning") return 0;
  if (workoutTiming === "midday") return Math.min(1, count - 1);
  if (workoutTiming === "afternoon") return Math.max(0, count - 2);
  return count - 1;
};

export const distributeAcrossMeals = (
  input: MealDistributionInput,
): MealMacroSlice[] => {
  const customSlots =
    Array.isArray(input.orderedSlotIds) && input.orderedSlotIds.length > 0
      ? input.orderedSlotIds.filter(
          (slot): slot is string =>
            typeof slot === "string" && slot.trim().length > 0,
        )
      : null;
  const count =
    customSlots && customSlots.length > 0
      ? customSlots.length
      : Math.max(1, Math.round(input.mealsPerDay || 3));
  const equalWeights = Array.from({ length: count }, () => 1);
  const carbWeights = [...equalWeights];

  if (input.hasTraining && input.workoutTiming !== "none") {
    const workoutIdx = resolveWorkoutMealIndex(count, input.workoutTiming);
    carbWeights[workoutIdx] += 0.6;
    if (workoutIdx > 0) carbWeights[workoutIdx - 1] += 0.35;
  }

  const proteinSlices = allocateWeightedIntegers(input.proteinGrams, equalWeights);
  const fatSlices = allocateWeightedIntegers(input.fatGrams, equalWeights);
  const carbSlices = allocateWeightedIntegers(input.carbsGrams, carbWeights);
  const fiberSlices = allocateWeightedIntegers(input.fiberGrams, equalWeights);

  return Array.from({ length: count }, (_, i) => {
    const p = proteinSlices[i];
    const f = fatSlices[i];
    const c = carbSlices[i];
    return {
      mealIndex: i + 1,
      labelKey: "nutritionSystem.macros.mealLabel",
      ...(customSlots ? { slotId: customSlots[i] } : {}),
      proteinGrams: p,
      fatGrams: f,
      carbsGrams: c,
      fiberGrams: fiberSlices[i],
      kcal: p * 4 + c * 4 + f * 9,
    };
  });
};

const computeDemandWeight = (
  relWeight: number,
  effectiveTier: DayExertionTier,
): number => Math.max(0.65, relWeight + TIER_DEMAND_OFFSETS[effectiveTier]);

const reconcileWeeklyCarbSums = (
  dayCarbs: number[],
  weeklyAverageCarbsGrams: number,
): number[] => {
  const reconciled = [...dayCarbs];
  const totalWeeklyCarbs = weeklyAverageCarbsGrams * 7;
  let remainder = totalWeeklyCarbs - reconciled.reduce((acc, v) => acc + v, 0);
  let cursor = 0;
  const maxIterations = Math.max(28, Math.abs(remainder) * 7);

  while (remainder !== 0 && cursor < maxIterations) {
    const idx = cursor % 7;
    if (remainder > 0) {
      reconciled[idx] += 1;
      remainder -= 1;
    } else if (reconciled[idx] > 40) {
      reconciled[idx] -= 1;
      remainder += 1;
    }
    cursor += 1;
  }
  return reconciled;
};

const resolveDailyProteinGrams = (
  profile: CorePhysiologyProfile,
  proteinReferenceMassKg: number,
  weeklyAverageTargetKcal: number,
): number => {
  const isPlantOnlyProtein =
    profile.foodSources?.dietaryPattern === "vegan" ||
    (Array.isArray(profile.foodSources?.proteinSources) &&
      profile.foodSources.proteinSources.length > 0 &&
      profile.foodSources.proteinSources.every(
        (s) => s === "legumes" || s === "tofu",
      ));

  const baseGPerKg =
    profile.goal === "cut" ? 2.0 : profile.goal === "bulk" ? 1.9 : 1.8;
  const targetGPerKg = baseGPerKg + (isPlantOnlyProtein ? 0.1 : 0);
  const maxProteinByCalories = Math.round((weeklyAverageTargetKcal * 0.4) / 4);
  const rawProtein = Math.round(proteinReferenceMassKg * targetGPerKg);
  const minProtein = Math.round(proteinReferenceMassKg * 1.6);

  return Math.min(maxProteinByCalories, Math.max(minProtein, rawProtein));
};

const resolveIsolatedOverrideDay = (params: {
  entry: DayScheduleEntry;
  dayEnergyTotalKcal: number;
  plannedEnergyTotalKcal: number;
  plannedCarbsGrams: number;
  weeklyAverageCarbsGrams: number;
  proteinGrams: number;
  fatGrams: number;
  minSafeCalories: number;
}): {
  carbsGrams: number;
  carbBiasMultiplier: number;
  isIsolatedOverride: boolean;
  overrideDeltaKcal: number;
  overrideReason: string | null;
} => {
  const adherenceStatus = params.entry.executionLog?.adherenceStatus ?? "as_planned";
  const contextFlags = params.entry.dayContextFlags ?? [];
  const fixedMacroKcal = params.proteinGrams * 4 + params.fatGrams * 9;
  const plannedBaseKcal = fixedMacroKcal + params.plannedCarbsGrams * 4;
  const energyDelta = params.dayEnergyTotalKcal - params.plannedEnergyTotalKcal;
  const nextCarbs = Math.max(
    40,
    params.plannedCarbsGrams + Math.round(energyDelta / 4),
  );
  const candidateKcal = fixedMacroKcal + nextCarbs * 4;

  const carbsGrams =
    candidateKcal < params.minSafeCalories
      ? Math.max(
          nextCarbs,
          Math.ceil((params.minSafeCalories - fixedMacroKcal) / 4),
        )
      : nextCarbs;

  return {
    carbsGrams,
    carbBiasMultiplier: carbsGrams / Math.max(1, params.weeklyAverageCarbsGrams),
    isIsolatedOverride: true,
    overrideDeltaKcal: fixedMacroKcal + carbsGrams * 4 - plannedBaseKcal,
    overrideReason:
      adherenceStatus !== "as_planned"
        ? `adherence:${adherenceStatus}`
        : `context:${contextFlags.join(",")}`,
  };
};

const computeMacrosAndFiberInternal = (
  input: MacroTargetInput,
): MacrosAndFiberResult => {
  const { profile, bodyComp, energy, weeklySchedule, calibration } = input;
  const safeAge =
    Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 28;
  const safeWeightKg =
    Number.isFinite(profile.weightKg) && profile.weightKg > 0
      ? profile.weightKg
      : 70;
  const rebalanceWeek = input.options?.rebalanceWeek === true;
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

  const bounds = resolveSafeCalorieBounds({
    profile,
    safeAge,
    tdeeKcal: effectiveBaseTdee,
    rawDelta: getGoalCalorieDelta(profile.goal, profile.goalPace, effectiveBaseTdee),
    manualCalorieAdjustmentKcal: calibration.manualCalorieAdjustmentKcal,
  });
  const plannedBounds = resolveSafeCalorieBounds({
    profile,
    safeAge,
    tdeeKcal: plannedWeeklyAvgTdee,
    rawDelta: getGoalCalorieDelta(
      profile.goal,
      profile.goalPace,
      plannedWeeklyAvgTdee,
    ),
    manualCalorieAdjustmentKcal: calibration.manualCalorieAdjustmentKcal,
  });

  const weeklyAverageTargetKcal = bounds.targetCalories;
  const { massKg: proteinReferenceMassKg, basis: proteinBasis } =
    computeProteinReferenceMass(profile, bodyComp);
  const proteinGramsPerDay = resolveDailyProteinGrams(
    profile,
    proteinReferenceMassKg,
    weeklyAverageTargetKcal,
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

  const plannedWeights = plannedDayBreakdowns.map((planned) =>
    computeDemandWeight(
      planned.totalDayTdeeKcal / plannedWeeklyAvgTdee,
      planned.demandTier,
    ),
  );
  const plannedWeightSum = plannedWeights.reduce((acc, w) => acc + w, 0);
  const plannedMultipliers = plannedWeights.map(
    (w) => (w / plannedWeightSum) * 7,
  );
  const plannedDayCarbs = plannedMultipliers.map((mult) =>
    Math.max(40, Math.round(weeklyAverageCarbsGrams * mult)),
  );

  const actualWeights = DAYS_OF_WEEK.map((day) => {
    const dayEnergy = energy.days[day];
    const effectiveTier =
      dayEnergy.demandTier ?? resolveEffectiveExertionTier(weeklySchedule[day]);
    return computeDemandWeight(dayEnergy.relativeWeight, effectiveTier);
  });
  const actualWeightSum = actualWeights.reduce((acc, w) => acc + w, 0);
  const actualMultipliers = actualWeights.map((w) => (w / actualWeightSum) * 7);
  const rawRebalancedDayCarbs = actualMultipliers.map((mult) =>
    Math.max(40, Math.round(weeklyAverageCarbsGrams * mult)),
  );
  const rebalancedDayCarbs = rebalanceWeek
    ? reconcileWeeklyCarbSums(rawRebalancedDayCarbs, weeklyAverageCarbsGrams)
    : rawRebalancedDayCarbs;

  const days = {} as Record<DayOfWeek, DayMacroAllocation>;
  DAYS_OF_WEEK.forEach((day, idx) => {
    const entry = weeklySchedule[day];
    const dayEnergy = energy.days[day];
    const adherenceStatus = entry.executionLog?.adherenceStatus ?? "as_planned";
    const hasOverride =
      adherenceStatus !== "as_planned" || (entry.dayContextFlags?.length ?? 0) > 0;

    const allocation =
      !rebalanceWeek && hasOverride
        ? resolveIsolatedOverrideDay({
            entry,
            dayEnergyTotalKcal: dayEnergy.totalDayTdeeKcal,
            plannedEnergyTotalKcal: plannedDayBreakdowns[idx].totalDayTdeeKcal,
            plannedCarbsGrams: plannedDayCarbs[idx],
            weeklyAverageCarbsGrams,
            proteinGrams: proteinGramsPerDay,
            fatGrams: fatBreakdown.totalGrams,
            minSafeCalories: bounds.minSafeCalories,
          })
        : {
            carbsGrams: rebalanceWeek ? rebalancedDayCarbs[idx] : plannedDayCarbs[idx],
            carbBiasMultiplier: rebalanceWeek
              ? actualMultipliers[idx]
              : plannedMultipliers[idx],
            isIsolatedOverride: false,
            overrideDeltaKcal: 0,
            overrideReason: null,
          };

    const dayHasTraining =
      dayEnergy.demandTier === "moderate" || dayEnergy.demandTier === "high";
    const targetKcal =
      proteinGramsPerDay * 4 +
      fatBreakdown.totalGrams * 9 +
      allocation.carbsGrams * 4;

    days[day] = {
      day,
      targetKcal,
      proteinGrams: proteinGramsPerDay,
      fatGrams: fatBreakdown.totalGrams,
      carbsGrams: allocation.carbsGrams,
      fiberGrams: fiberTargetGrams,
      carbBiasMultiplier: roundTo(allocation.carbBiasMultiplier, 2),
      workoutCarbFocusGrams: dayHasTraining
        ? Math.round(allocation.carbsGrams * 0.45)
        : 0,
      isIsolatedOverride: allocation.isIsolatedOverride,
      overrideDeltaKcal: allocation.overrideDeltaKcal,
      overrideReason: allocation.overrideReason,
      meals: distributeAcrossMeals({
        mealsPerDay: profile.mealsPerDay,
        ...(Array.isArray(profile.mainMealOrder) &&
        profile.mainMealOrder.length > 0
          ? { orderedSlotIds: profile.mainMealOrder }
          : {}),
        proteinGrams: proteinGramsPerDay,
        fatGrams: fatBreakdown.totalGrams,
        carbsGrams: allocation.carbsGrams,
        fiberGrams: fiberTargetGrams,
        hasTraining: dayHasTraining,
        workoutTiming: entry.workoutTiming,
      }),
    };
  });

  const dayList = DAYS_OF_WEEK.map((day) => days[day]);
  return {
    weeklyAverageTargetKcal,
    goalDeltaKcal: bounds.protectedDelta + bounds.effectiveManualAdj,
    safetyBoundsApplied: bounds.safetyBoundsApplied,
    safetyGuardOverrodeManualAdjustment: bounds.safetyGuardOverrodeManualAdjustment,
    rebalanceMode,
    weeklyPlannedBaselineKcal: plannedBounds.targetCalories,
    minSafeCalories: bounds.minSafeCalories,
    proteinGramsPerDay,
    proteinReferenceMassKg,
    proteinBasis,
    proteinGramsPerKgBasis,
    fatBreakdown,
    weeklyAverageCarbsGrams,
    fiberTargetGrams,
    fiberRange,
    days,
    weeklyAverageVerification: {
      avgKcal: Math.round(dayList.reduce((s, d) => s + d.targetKcal, 0) / 7),
      avgProtein: Math.round(dayList.reduce((s, d) => s + d.proteinGrams, 0) / 7),
      avgFat: Math.round(dayList.reduce((s, d) => s + d.fatGrams, 0) / 7),
      avgCarbs: Math.round(dayList.reduce((s, d) => s + d.carbsGrams, 0) / 7),
    },
  };
};

export const computeMacrosAndFiber = (
  profile: CorePhysiologyProfile,
  bodyComp: BodyCompositionResult,
  energy: EnergyExpenditureResult,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
  calibration: CalibrationSettings,
  options: { rebalanceWeek?: boolean } = {},
): MacrosAndFiberResult =>
  computeMacrosAndFiberInternal({
    profile,
    bodyComp,
    energy,
    weeklySchedule,
    calibration,
    options,
  });
