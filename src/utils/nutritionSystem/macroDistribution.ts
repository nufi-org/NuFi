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

type NumericScalar = number | { readonly value: number };
type GoalValue = CorePhysiologyProfile["goal"];
type GoalInput = GoalValue | { readonly goal: GoalValue };
type PaceInput =
  | CorePhysiologyProfile["goalPace"]
  | { readonly pace: CorePhysiologyProfile["goalPace"] };
type SexInput =
  | CorePhysiologyProfile["sex"]
  | { readonly sex: CorePhysiologyProfile["sex"] };
type TierInput = DayExertionTier | { readonly tier: DayExertionTier };

const readScalar = (input: NumericScalar): number =>
  typeof input === "number" ? input : input.value;
const readGoal = (input: GoalInput): GoalValue =>
  typeof input === "string" ? input : input.goal;
const readPace = (input: PaceInput): CorePhysiologyProfile["goalPace"] =>
  typeof input === "string" ? input : input.pace;
const readSex = (input: SexInput): CorePhysiologyProfile["sex"] =>
  typeof input === "string" ? input : input.sex;
const readTier = (input: TierInput): DayExertionTier =>
  typeof input === "string" ? input : input.tier;

const roundTo = (valueInput: NumericScalar, decimalsInput: NumericScalar = 1): number => {
  const value = readScalar(valueInput);
  const factor = 10 ** readScalar(decimalsInput);
  return Math.round(value * factor) / factor;
};

export const getGoalCalorieDelta = (
  goalInput: GoalInput,
  paceInput: PaceInput,
  tdeeInput: NumericScalar,
): number => {
  const goal = readGoal(goalInput);
  const pace = readPace(paceInput);
  const tdee = readScalar(tdeeInput);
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
  weeklyTargetKcalInput: NumericScalar,
  referenceMassKgInput: NumericScalar,
  goalInput: GoalInput,
): FatBreakdown => {
  const weeklyTargetKcal = readScalar(weeklyTargetKcalInput);
  const referenceMassKg = readScalar(referenceMassKgInput);
  const goal = readGoal(goalInput);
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
  sexInput: SexInput,
  weeklyTargetKcalInput: NumericScalar,
): { targetGrams: number; range: { min: number; max: number } } => {
  const min = readSex(sexInput) === "female" ? 25 : 30;
  const max = 38;
  const rawByCalories = Math.round((readScalar(weeklyTargetKcalInput) / 1000) * 14);
  return {
    targetGrams: Math.min(max, Math.max(min, rawByCalories)),
    range: { min: 25, max: 38 },
  };
};

const resolveNormalizedWeightShares = (weights: readonly number[]) => {
  const safeWeights = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const weightSum = safeWeights.reduce((acc, w) => acc + w, 0);
  if (weightSum > 0) return { weights: safeWeights, sum: weightSum };
  return { weights: safeWeights.map(() => 1), sum: weights.length };
};

const applyRemainderDistribution = (
  exactShares: readonly number[],
  allocated: number[],
  targetTotal: number,
): void => {
  const remainder = targetTotal - allocated.reduce((acc, v) => acc + v, 0);
  if (remainder <= 0) return;
  const rankedIndices = exactShares
    .map((share, index) => ({ index, fraction: share - allocated[index] }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let i = 0; i < remainder; i++) {
    allocated[rankedIndices[i].index] += 1;
  }
};

export const allocateWeightedIntegers = (
  totalInput: NumericScalar,
  weights: readonly number[],
): number[] => {
  const count = weights.length;
  if (count === 0) return [];
  const total = readScalar(totalInput);
  const targetTotal = Number.isFinite(total) ? Math.max(0, Math.round(total)) : 0;
  const normalized = resolveNormalizedWeightShares(weights);
  const exactShares = normalized.weights.map((w) => (targetTotal * w) / normalized.sum);
  const allocated = exactShares.map((share) => Math.floor(share));
  applyRemainderDistribution(exactShares, allocated, targetTotal);
  return allocated;
};
const resolveWorkoutMealIndex = (
  countInput: NumericScalar,
  workoutTiming: DayScheduleEntry["workoutTiming"],
): number => {
  const count = readScalar(countInput);
  if (workoutTiming === "morning") return 0;
  if (workoutTiming === "midday") return Math.min(1, count - 1);
  if (workoutTiming === "afternoon") return Math.max(0, count - 2);
  return count - 1;
};

const resolveCustomMealSlots = (
  orderedSlotIds: readonly string[] | undefined,
): string[] | null => {
  if (!Array.isArray(orderedSlotIds) || orderedSlotIds.length === 0) return null;
  return orderedSlotIds.filter(
    (slot): slot is string =>
      typeof slot === "string" && slot.trim().length > 0,
  );
};

const resolveMealSlotCount = (
  customSlots: string[] | null,
  mealsPerDayInput: NumericScalar,
): number => {
  if (customSlots && customSlots.length > 0) return customSlots.length;
  return Math.max(1, Math.round(readScalar(mealsPerDayInput) || 3));
};

const buildCarbWeights = ({
  count,
  hasTraining,
  workoutTiming,
}: {
  count: number;
  hasTraining: boolean;
  workoutTiming: MealDistributionInput["workoutTiming"];
}): number[] => {
  const weights = Array.from({ length: count }, () => 1);
  if (!hasTraining || workoutTiming === "none") return weights;
  const workoutIdx = resolveWorkoutMealIndex(count, workoutTiming);
  weights[workoutIdx] += 0.6;
  if (workoutIdx > 0) weights[workoutIdx - 1] += 0.35;
  return weights;
};

interface MealSliceBuildArgs {
  count: number;
  customSlots: string[] | null;
  proteinSlices: readonly number[];
  fatSlices: readonly number[];
  carbSlices: readonly number[];
  fiberSlices: readonly number[];
}

const buildMealSlices = ({
  count,
  customSlots,
  proteinSlices,
  fatSlices,
  carbSlices,
  fiberSlices,
}: MealSliceBuildArgs): MealMacroSlice[] =>
  Array.from({ length: count }, (_, i) => {
    const proteinGrams = proteinSlices[i];
    const fatGrams = fatSlices[i];
    const carbsGrams = carbSlices[i];
    return {
      mealIndex: i + 1,
      labelKey: "nutritionSystem.macros.mealLabel",
      ...(customSlots ? { slotId: customSlots[i] } : {}),
      proteinGrams,
      fatGrams,
      carbsGrams,
      fiberGrams: fiberSlices[i],
      kcal: proteinGrams * 4 + carbsGrams * 4 + fatGrams * 9,
    };
  });

export const distributeAcrossMeals = (
  input: MealDistributionInput,
): MealMacroSlice[] => {
  const customSlots = resolveCustomMealSlots(input.orderedSlotIds);
  const count = resolveMealSlotCount(customSlots, input.mealsPerDay);
  const equalWeights = Array.from({ length: count }, () => 1);
  const carbWeights = buildCarbWeights({
    count,
    hasTraining: input.hasTraining,
    workoutTiming: input.workoutTiming,
  });
  return buildMealSlices({
    count,
    customSlots,
    proteinSlices: allocateWeightedIntegers(input.proteinGrams, equalWeights),
    fatSlices: allocateWeightedIntegers(input.fatGrams, equalWeights),
    carbSlices: allocateWeightedIntegers(input.carbsGrams, carbWeights),
    fiberSlices: allocateWeightedIntegers(input.fiberGrams, equalWeights),
  });
};
const computeDemandWeight = (
  relWeightInput: NumericScalar,
  effectiveTierInput: TierInput,
): number =>
  Math.max(
    0.65,
    readScalar(relWeightInput) + TIER_DEMAND_OFFSETS[readTier(effectiveTierInput)],
  );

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

const isPlantOnlyProteinDiet = (profile: CorePhysiologyProfile): boolean => {
  const foodSources = profile.foodSources;
  if (foodSources?.dietaryPattern === "vegan") return true;
  if (!Array.isArray(foodSources?.proteinSources)) return false;
  if (foodSources.proteinSources.length === 0) return false;
  return foodSources.proteinSources.every(
    (source) => source === "legumes" || source === "tofu",
  );
};

const resolveBaseProteinPerKg = (
  goal: CorePhysiologyProfile["goal"],
): number => {
  if (goal === "cut") return 2.0;
  if (goal === "bulk") return 1.9;
  return 1.8;
};

const resolveDailyProteinGrams = ({
  profile,
  proteinReferenceMassKg,
  weeklyAverageTargetKcal,
}: {
  profile: CorePhysiologyProfile;
  proteinReferenceMassKg: number;
  weeklyAverageTargetKcal: number;
}): number => {
  const targetGPerKg =
    resolveBaseProteinPerKg(profile.goal) + (isPlantOnlyProteinDiet(profile) ? 0.1 : 0);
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

type PlannedDayBreakdown = ReturnType<typeof calculatePlannedDayEnergy>;
type CalorieBounds = ReturnType<typeof resolveSafeCalorieBounds>;

const resolveSafeAge = (ageInput: NumericScalar): number => {
  const age = readScalar(ageInput);
  return Number.isFinite(age) && age > 0 ? age : 28;
};

const resolveSafeWeightKg = (weightKgInput: NumericScalar): number => {
  const weightKg = readScalar(weightKgInput);
  return Number.isFinite(weightKg) && weightKg > 0 ? weightKg : 70;
};

const resolveCalorieBounds = ({
  profile,
  safeAge,
  tdeeKcal,
  manualCalorieAdjustmentKcal,
}: {
  profile: CorePhysiologyProfile;
  safeAge: number;
  tdeeKcal: number;
  manualCalorieAdjustmentKcal: number;
}): CalorieBounds =>
  resolveSafeCalorieBounds({
    profile,
    safeAge,
    tdeeKcal,
    rawDelta: getGoalCalorieDelta(profile.goal, profile.goalPace, tdeeKcal),
    manualCalorieAdjustmentKcal,
  });

const resolveMacroBaseline = (input: MacroTargetInput) => {
  const { profile, energy, weeklySchedule, calibration } = input;
  const safeAge = resolveSafeAge(profile.age);
  const safeWeightKg = resolveSafeWeightKg(profile.weightKg);
  const rebalanceWeek = input.options?.rebalanceWeek === true;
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
  const bounds = resolveCalorieBounds({
    profile,
    safeAge,
    tdeeKcal: effectiveBaseTdee,
    manualCalorieAdjustmentKcal: calibration.manualCalorieAdjustmentKcal,
  });
  const plannedBounds = resolveCalorieBounds({
    profile,
    safeAge,
    tdeeKcal: plannedWeeklyAvgTdee,
    manualCalorieAdjustmentKcal: calibration.manualCalorieAdjustmentKcal,
  });
  return {
    rebalanceWeek,
    rebalanceMode: rebalanceWeek ? ("rebalanced" as const) : ("isolated" as const),
    plannedDayBreakdowns,
    plannedWeeklyAvgTdee,
    bounds,
    plannedBounds,
  };
};

const resolveProteinTargets = ({
  profile,
  bodyComp,
  weeklyAverageTargetKcal,
}: {
  profile: CorePhysiologyProfile;
  bodyComp: BodyCompositionResult;
  weeklyAverageTargetKcal: number;
}) => {
  const { massKg: proteinReferenceMassKg, basis: proteinBasis } =
    computeProteinReferenceMass(profile, bodyComp);
  const proteinGramsPerDay = resolveDailyProteinGrams({
    profile,
    proteinReferenceMassKg,
    weeklyAverageTargetKcal,
  });
  const proteinGramsPerKgBasis = roundTo(
    proteinGramsPerDay / Math.max(1, proteinReferenceMassKg),
    2,
  );
  return {
    proteinReferenceMassKg,
    proteinBasis,
    proteinGramsPerDay,
    proteinGramsPerKgBasis,
  };
};

const resolveCarbAndFiberTargets = ({
  profile,
  weeklyAverageTargetKcal,
  proteinGramsPerDay,
  fatBreakdown,
}: {
  profile: CorePhysiologyProfile;
  weeklyAverageTargetKcal: number;
  proteinGramsPerDay: number;
  fatBreakdown: FatBreakdown;
}) => {
  const remainingCarbKcal = Math.max(
    200,
    weeklyAverageTargetKcal - proteinGramsPerDay * 4 - fatBreakdown.totalKcal,
  );
  const weeklyAverageCarbsGrams = Math.round(remainingCarbKcal / 4);
  const { targetGrams: fiberTargetGrams, range: fiberRange } =
    computeFiberTarget(profile.sex, weeklyAverageTargetKcal);
  return { weeklyAverageCarbsGrams, fiberTargetGrams, fiberRange };
};

const resolvePlannedCarbAllocation = ({
  plannedDayBreakdowns,
  plannedWeeklyAvgTdee,
  weeklyAverageCarbsGrams,
}: {
  plannedDayBreakdowns: PlannedDayBreakdown[];
  plannedWeeklyAvgTdee: number;
  weeklyAverageCarbsGrams: number;
}) => {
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
  return { plannedMultipliers, plannedDayCarbs };
};

const resolveActualCarbAllocation = ({
  energy,
  weeklySchedule,
  weeklyAverageCarbsGrams,
  rebalanceWeek,
}: {
  energy: EnergyExpenditureResult;
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>;
  weeklyAverageCarbsGrams: number;
  rebalanceWeek: boolean;
}) => {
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
  return { actualMultipliers, rebalancedDayCarbs };
};

interface DayMacroBuildContext {
  day: DayOfWeek;
  profile: CorePhysiologyProfile;
  entry: DayScheduleEntry;
  dayEnergy: EnergyExpenditureResult["days"][DayOfWeek];
  plannedBreakdown: PlannedDayBreakdown;
  plannedCarbsGrams: number;
  weeklyAverageCarbsGrams: number;
  proteinGrams: number;
  fatGrams: number;
  fiberGrams: number;
  minSafeCalories: number;
  rebalanceWeek: boolean;
  rebalancedCarbsGrams: number;
  actualMultiplier: number;
  plannedMultiplier: number;
}

const resolveDayCarbAllocation = (context: DayMacroBuildContext) => {
  const { entry, dayEnergy, plannedBreakdown, plannedCarbsGrams } = context;
  const adherenceStatus = entry.executionLog?.adherenceStatus ?? "as_planned";
  const hasOverride =
    adherenceStatus !== "as_planned" ||
    (entry.dayContextFlags?.length ?? 0) > 0;
  if (!context.rebalanceWeek && hasOverride) {
    return resolveIsolatedOverrideDay({
      entry,
      dayEnergyTotalKcal: dayEnergy.totalDayTdeeKcal,
      plannedEnergyTotalKcal: plannedBreakdown.totalDayTdeeKcal,
      plannedCarbsGrams,
      weeklyAverageCarbsGrams: context.weeklyAverageCarbsGrams,
      proteinGrams: context.proteinGrams,
      fatGrams: context.fatGrams,
      minSafeCalories: context.minSafeCalories,
    });
  }
  return {
    carbsGrams: context.rebalanceWeek
      ? context.rebalancedCarbsGrams
      : context.plannedCarbsGrams,
    carbBiasMultiplier: context.rebalanceWeek
      ? context.actualMultiplier
      : context.plannedMultiplier,
    isIsolatedOverride: false,
    overrideDeltaKcal: 0,
    overrideReason: null,
  };
};

const buildDayMacroAllocation = (
  context: DayMacroBuildContext,
): DayMacroAllocation => {
  const { day, profile, entry, dayEnergy, proteinGrams, fatGrams, fiberGrams } =
    context;
  const allocation = resolveDayCarbAllocation(context);
  const dayHasTraining =
    dayEnergy.demandTier === "moderate" || dayEnergy.demandTier === "high";
  const targetKcal =
    proteinGrams * 4 + fatGrams * 9 + allocation.carbsGrams * 4;
  const orderedSlotIds =
    Array.isArray(profile.mainMealOrder) && profile.mainMealOrder.length > 0
      ? profile.mainMealOrder
      : undefined;
  return {
    day,
    targetKcal,
    proteinGrams,
    fatGrams,
    carbsGrams: allocation.carbsGrams,
    fiberGrams,
    carbBiasMultiplier: roundTo(allocation.carbBiasMultiplier, 2),
    workoutCarbFocusGrams: dayHasTraining
      ? Math.round(allocation.carbsGrams * 0.45)
      : 0,
    isIsolatedOverride: allocation.isIsolatedOverride,
    overrideDeltaKcal: allocation.overrideDeltaKcal,
    overrideReason: allocation.overrideReason,
    meals: distributeAcrossMeals({
      mealsPerDay: profile.mealsPerDay,
      ...(orderedSlotIds ? { orderedSlotIds } : {}),
      proteinGrams,
      fatGrams,
      carbsGrams: allocation.carbsGrams,
      fiberGrams,
      hasTraining: dayHasTraining,
      workoutTiming: entry.workoutTiming,
    }),
  };
};

const buildWeeklyMacroDays = ({
  profile,
  energy,
  weeklySchedule,
  baseline,
  proteinGramsPerDay,
  fatBreakdown,
  fiberTargetGrams,
  carbTargets,
  planned,
  actual,
}: {
  profile: CorePhysiologyProfile;
  energy: EnergyExpenditureResult;
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>;
  baseline: ReturnType<typeof resolveMacroBaseline>;
  proteinGramsPerDay: number;
  fatBreakdown: FatBreakdown;
  fiberTargetGrams: number;
  carbTargets: ReturnType<typeof resolveCarbAndFiberTargets>;
  planned: ReturnType<typeof resolvePlannedCarbAllocation>;
  actual: ReturnType<typeof resolveActualCarbAllocation>;
}): Record<DayOfWeek, DayMacroAllocation> => {
  const days = {} as Record<DayOfWeek, DayMacroAllocation>;
  DAYS_OF_WEEK.forEach((day, idx) => {
    days[day] = buildDayMacroAllocation({
      day,
      profile,
      entry: weeklySchedule[day],
      dayEnergy: energy.days[day],
      plannedBreakdown: baseline.plannedDayBreakdowns[idx],
      plannedCarbsGrams: planned.plannedDayCarbs[idx],
      weeklyAverageCarbsGrams: carbTargets.weeklyAverageCarbsGrams,
      proteinGrams: proteinGramsPerDay,
      fatGrams: fatBreakdown.totalGrams,
      fiberGrams: fiberTargetGrams,
      minSafeCalories: baseline.bounds.minSafeCalories,
      rebalanceWeek: baseline.rebalanceWeek,
      rebalancedCarbsGrams: actual.rebalancedDayCarbs[idx],
      actualMultiplier: actual.actualMultipliers[idx],
      plannedMultiplier: planned.plannedMultipliers[idx],
    });
  });
  return days;
};

const buildWeeklyVerification = (
  days: Record<DayOfWeek, DayMacroAllocation>,
) => {
  const dayList = DAYS_OF_WEEK.map((day) => days[day]);
  return {
    avgKcal: Math.round(dayList.reduce((s, d) => s + d.targetKcal, 0) / 7),
    avgProtein: Math.round(dayList.reduce((s, d) => s + d.proteinGrams, 0) / 7),
    avgFat: Math.round(dayList.reduce((s, d) => s + d.fatGrams, 0) / 7),
    avgCarbs: Math.round(dayList.reduce((s, d) => s + d.carbsGrams, 0) / 7),
  };
};

const computeMacrosAndFiberInternal = (
  input: MacroTargetInput,
): MacrosAndFiberResult => {
  const { profile, bodyComp, energy, weeklySchedule } = input;
  const baseline = resolveMacroBaseline(input);
  const weeklyAverageTargetKcal = baseline.bounds.targetCalories;
  const protein = resolveProteinTargets({
    profile,
    bodyComp,
    weeklyAverageTargetKcal,
  });
  const fatBreakdown = computeFatBreakdown(
    weeklyAverageTargetKcal,
    protein.proteinReferenceMassKg,
    profile.goal,
  );
  const carbTargets = resolveCarbAndFiberTargets({
    profile,
    weeklyAverageTargetKcal,
    proteinGramsPerDay: protein.proteinGramsPerDay,
    fatBreakdown,
  });
  const planned = resolvePlannedCarbAllocation({
    plannedDayBreakdowns: baseline.plannedDayBreakdowns,
    plannedWeeklyAvgTdee: baseline.plannedWeeklyAvgTdee,
    weeklyAverageCarbsGrams: carbTargets.weeklyAverageCarbsGrams,
  });
  const actual = resolveActualCarbAllocation({
    energy,
    weeklySchedule,
    weeklyAverageCarbsGrams: carbTargets.weeklyAverageCarbsGrams,
    rebalanceWeek: baseline.rebalanceWeek,
  });
  const days = buildWeeklyMacroDays({
    profile,
    energy,
    weeklySchedule,
    baseline,
    proteinGramsPerDay: protein.proteinGramsPerDay,
    fatBreakdown,
    fiberTargetGrams: carbTargets.fiberTargetGrams,
    carbTargets,
    planned,
    actual,
  });
  return {
    weeklyAverageTargetKcal,
    goalDeltaKcal: baseline.bounds.protectedDelta + baseline.bounds.effectiveManualAdj,
    safetyBoundsApplied: baseline.bounds.safetyBoundsApplied,
    safetyGuardOverrodeManualAdjustment:
      baseline.bounds.safetyGuardOverrodeManualAdjustment,
    rebalanceMode: baseline.rebalanceMode,
    weeklyPlannedBaselineKcal: baseline.plannedBounds.targetCalories,
    minSafeCalories: baseline.bounds.minSafeCalories,
    proteinGramsPerDay: protein.proteinGramsPerDay,
    proteinReferenceMassKg: protein.proteinReferenceMassKg,
    proteinBasis: protein.proteinBasis,
    proteinGramsPerKgBasis: protein.proteinGramsPerKgBasis,
    fatBreakdown,
    weeklyAverageCarbsGrams: carbTargets.weeklyAverageCarbsGrams,
    fiberTargetGrams: carbTargets.fiberTargetGrams,
    fiberRange: carbTargets.fiberRange,
    days,
    weeklyAverageVerification: buildWeeklyVerification(days),
  };
};
type ComputeMacrosAndFiberArgs = [
  profile: CorePhysiologyProfile,
  bodyComp: BodyCompositionResult,
  energy: EnergyExpenditureResult,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
  calibration: CalibrationSettings,
  options?: { rebalanceWeek?: boolean },
];

export const computeMacrosAndFiber = (
  ...args: ComputeMacrosAndFiberArgs
): MacrosAndFiberResult => {
  const [profile, bodyComp, energy, weeklySchedule, calibration, options = {}] =
    args;
  return computeMacrosAndFiberInternal({
    profile,
    bodyComp,
    energy,
    weeklySchedule,
    calibration,
    options,
  });
};