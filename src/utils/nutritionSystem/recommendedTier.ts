import type {
  BodyCompositionResult,
  CorePhysiologyProfile,
  MicronutrientTarget,
  RecommendedTierSummary,
  Tier2DailyWorkLevel,
  Tier2EatingHabit,
  Tier2ExerciseIntensity,
  Tier2ExerciseType,
} from "@/src/types/nutritionSystem";
import { evaluateMedicalRiskContext } from "./bodyComposition";
import {
  calculateCunninghamBmr,
  calculateKatchMcArdleBmr,
  calculateMifflinBmr,
  resolveSafeCalorieBounds,
} from "./energyExpenditure";
import {
  computeFatBreakdown,
  computeFiberTarget,
  computeProteinReferenceMass,
} from "./macrosAndFiber";
import { computeMicronutrientsForLoad } from "./micronutrientsModel";

const roundTo = (value: number, decimals = 1): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const WORK_LEVEL_NEAT_FACTORS: Record<Tier2DailyWorkLevel, number> = {
  desk: 0.2,
  standing: 0.29,
  light_movement: 0.37,
  moderate_active: 0.47,
  heavy_physical: 0.6,
};

const WORK_LEVEL_EXERTION_MINUTES: Record<Tier2DailyWorkLevel, number> = {
  desk: 10,
  standing: 20,
  light_movement: 30,
  moderate_active: 42,
  heavy_physical: 55,
};

const EXERCISE_BASE_DAILY_KCAL_AT_70KG: Record<Tier2ExerciseType, number> = {
  endurance: 260,
  resistance: 210,
  explosive: 245,
  mixed: 230,
  mobility: 115,
};

const EXERCISE_INTENSITY_MULTIPLIERS: Record<Tier2ExerciseIntensity, number> = {
  light: 0.65,
  moderate: 1.0,
  heavy: 1.35,
  very_heavy: 1.7,
};

const EXERCISE_EXERTION_MINUTES: Record<Tier2ExerciseIntensity, number> = {
  light: 20,
  moderate: 35,
  heavy: 50,
  very_heavy: 65,
};

const resolvePaceValue = ({
  pace,
  conservative,
  aggressive,
  moderate,
}: {
  pace: CorePhysiologyProfile["goalPace"];
  conservative: number;
  aggressive: number;
  moderate: number;
}): number => {
  if (pace === "conservative") return conservative;
  if (pace === "aggressive") return aggressive;
  return moderate;
};

const getGoalCalorieDelta = (
  goal: CorePhysiologyProfile["goal"],
  pace: CorePhysiologyProfile["goalPace"],
  tdee: number,
): number => {
  if (goal === "maintain") return 0;
  if (goal === "cut") {
    const requested = resolvePaceValue({
      pace,
      conservative: -300,
      aggressive: -600,
      moderate: -450,
    });
    const maxSafeDeficit = -Math.round(tdee * 0.25);
    return Math.max(requested, maxSafeDeficit);
  }
  return resolvePaceValue({
    pace,
    conservative: 200,
    aggressive: 450,
    moderate: 300,
  });
};

const CORE_MICRONUTRIENT_IDS = new Set([
  "sodium",
  "potassium",
  "magnesium",
  "iron",
  "zinc",
  "vitamin_b12",
  "vitamin_d",
  "vitamin_c",
  "calcium",
  "folate",
]);

const DIET_INSIGHT_KEYS: Record<Tier2EatingHabit, string> = {
  healthy_balanced: "nutritionSystem.recommended.dietInsights.healthy_balanced",
  vegan_plant: "nutritionSystem.recommended.dietInsights.vegan_plant",
  frequent_fast_food:
    "nutritionSystem.recommended.dietInsights.frequent_fast_food",
  typical_mixed: "nutritionSystem.recommended.dietInsights.typical_mixed",
  high_protein_clean:
    "nutritionSystem.recommended.dietInsights.high_protein_clean",
};

const PROTEIN_BOOST_EXERCISES = new Set(["resistance", "explosive"]);

interface VitalMetrics {
  safeWeightKg: number;
  safeHeightCm: number;
  safeAge: number;
}

interface BmrMetrics {
  mifflinBmrKcal: number;
  lbmBmrKcal: number;
  lbmEquationUsed: RecommendedTierSummary["lbmEquationUsed"];
  combinedBmrKcal: number;
}

interface ProteinMetrics {
  proteinRefMassKg: number;
  proteinBasis: RecommendedTierSummary["proteinBasis"];
  proteinGrams: number;
  proteinGramsPerKgBasis: number;
  proteinGramsPerKgWeight: number;
}

interface MicrosSummaryData {
  microsResult: ReturnType<typeof computeMicronutrientsForLoad>;
  coreMicronutrients: MicronutrientTarget[];
}

interface BodyMetrics {
  bmi: number;
  bmiCategoryKey: RecommendedTierSummary["bmiCategoryKey"];
  ffmi: number;
  waistRiskKey: RecommendedTierSummary["waistRiskKey"];
}

interface RecommendedSummaryParts {
  profile: CorePhysiologyProfile;
  bodyComp: BodyCompositionResult;
  vitals: VitalMetrics;
  bmr: BmrMetrics;
  workNeatKcal: number;
  exerciseDailyKcal: number;
  tdeeKcal: number;
  calorieBounds: ReturnType<typeof resolveSafeCalorieBounds>;
  protein: ProteinMetrics;
  targetCalories: number;
  fatBreakdown: ReturnType<typeof computeFatBreakdown>;
  carbsGrams: number;
  fiberGrams: number;
  fiberRange: RecommendedTierSummary["fiberRange"];
  microData: MicrosSummaryData;
  bodyMetrics: BodyMetrics;
  estimatedWeeklyWeightChangeKg: number;
  effectiveDelta: number;
  medical: ReturnType<typeof evaluateMedicalRiskContext>;
}

const resolvePositiveStat = ({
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

const resolveVitalMetrics = ({
  profile,
}: {
  profile: CorePhysiologyProfile;
}): VitalMetrics => ({
  safeWeightKg: resolvePositiveStat({ value: profile.weightKg, fallback: 70 }),
  safeHeightCm: resolvePositiveStat({ value: profile.heightCm, fallback: 170 }),
  safeAge: resolvePositiveStat({ value: profile.age, fallback: 28 }),
});

const resolveLbmEquation = ({
  bodyComp,
}: {
  bodyComp: BodyCompositionResult;
}): BmrMetrics["lbmEquationUsed"] =>
  bodyComp.highMuscleMassDetected ? "cunningham" : "katch_mcardle";

const calculateLbmBmr = ({
  equation,
  lbmKg,
}: {
  equation: BmrMetrics["lbmEquationUsed"];
  lbmKg: number;
}): number =>
  equation === "cunningham"
    ? calculateCunninghamBmr(lbmKg)
    : calculateKatchMcArdleBmr(lbmKg);

const resolveBmrMetrics = ({
  profile,
  bodyComp,
  vitals,
}: {
  profile: CorePhysiologyProfile;
  bodyComp: BodyCompositionResult;
  vitals: VitalMetrics;
}): BmrMetrics => {
  const mifflinBmrKcal = Math.round(
    calculateMifflinBmr(
      profile.sex,
      vitals.safeWeightKg,
      vitals.safeHeightCm,
      vitals.safeAge,
    ),
  );
  const lbmEquationUsed = resolveLbmEquation({ bodyComp });
  const lbmBmrKcal = Math.round(
    calculateLbmBmr({ equation: lbmEquationUsed, lbmKg: bodyComp.lbmKg }),
  );
  return {
    mifflinBmrKcal,
    lbmBmrKcal,
    lbmEquationUsed,
    combinedBmrKcal: Math.round((mifflinBmrKcal + lbmBmrKcal) / 2),
  };
};

const resolveExerciseDailyKcal = ({
  profile,
  safeWeightKg,
}: {
  profile: CorePhysiologyProfile;
  safeWeightKg: number;
}): number => {
  if (!profile.doesExercise) return 0;
  const baseAt70 =
    EXERCISE_BASE_DAILY_KCAL_AT_70KG[profile.exerciseType] ?? 210;
  const intensityMult =
    EXERCISE_INTENSITY_MULTIPLIERS[profile.exerciseIntensity] ?? 1.0;
  return Math.round(baseAt70 * intensityMult * (safeWeightKg / 70));
};

const resolveGoalProteinBase = ({
  goal,
}: {
  goal: CorePhysiologyProfile["goal"];
}): number => {
  if (goal === "cut") return 1.95;
  if (goal === "bulk") return 1.85;
  return 1.75;
};

const applyExerciseProteinAdjustment = ({
  base,
  profile,
}: {
  base: number;
  profile: CorePhysiologyProfile;
}): number => {
  if (!profile.doesExercise) return base - 0.15;
  if (profile.exerciseType === "mobility") return base - 0.15;
  if (PROTEIN_BOOST_EXERCISES.has(profile.exerciseType)) return base + 0.1;
  return base;
};

const isPlantProteinSource = ({ source }: { source: string }): boolean => {
  if (source === "legumes") return true;
  return source === "tofu";
};

const hasVeganHabitProfile = ({
  profile,
}: {
  profile: CorePhysiologyProfile;
}): boolean => {
  if (profile.currentEatingHabit === "vegan_plant") return true;
  return profile.foodSources?.dietaryPattern === "vegan";
};

const hasPlantOnlyProteinSources = ({
  profile,
}: {
  profile: CorePhysiologyProfile;
}): boolean => {
  const sources = profile.foodSources?.proteinSources;
  if (!Array.isArray(sources)) return false;
  if (sources.length === 0) return false;
  return sources.every((source) => isPlantProteinSource({ source }));
};

const resolveTargetProteinPerKg = ({
  profile,
}: {
  profile: CorePhysiologyProfile;
}): number => {
  const base = resolveGoalProteinBase({ goal: profile.goal });
  let targetGPerKg = applyExerciseProteinAdjustment({ base, profile });
  if (hasVeganHabitProfile({ profile })) {
    targetGPerKg += 0.1;
  } else if (hasPlantOnlyProteinSources({ profile })) {
    targetGPerKg += 0.1;
  }
  return targetGPerKg;
};

const resolveProteinMetrics = ({
  profile,
  bodyComp,
  targetCalories,
  safeWeightKg,
}: {
  profile: CorePhysiologyProfile;
  bodyComp: BodyCompositionResult;
  targetCalories: number;
  safeWeightKg: number;
}): ProteinMetrics => {
  const { massKg: proteinRefMassKg, basis: proteinBasis } =
    computeProteinReferenceMass(profile, bodyComp);
  const targetGPerKg = resolveTargetProteinPerKg({ profile });
  const maxProteinByCalories = Math.round((targetCalories * 0.4) / 4);
  const minProtein = Math.round(proteinRefMassKg * 1.5);
  const rawProtein = Math.round(proteinRefMassKg * targetGPerKg);
  const proteinGrams = Math.min(
    maxProteinByCalories,
    Math.max(minProtein, rawProtein),
  );
  return {
    proteinRefMassKg,
    proteinBasis,
    proteinGrams,
    proteinGramsPerKgBasis: roundTo(
      proteinGrams / Math.max(1, proteinRefMassKg),
      2,
    ),
    proteinGramsPerKgWeight: roundTo(
      proteinGrams / Math.max(1, safeWeightKg),
      2,
    ),
  };
};

const resolveExerciseTypeFactor = ({
  exerciseType,
}: {
  exerciseType: Tier2ExerciseType;
}): number => (exerciseType === "mobility" ? 0.5 : 1);

const resolveExerciseExertionMinutes = ({
  profile,
}: {
  profile: CorePhysiologyProfile;
}): number => {
  if (!profile.doesExercise) return 0;
  const base = EXERCISE_EXERTION_MINUTES[profile.exerciseIntensity] ?? 30;
  return base * resolveExerciseTypeFactor({ exerciseType: profile.exerciseType });
};

const resolveAverageDailyExertionMinutes = ({
  profile,
}: {
  profile: CorePhysiologyProfile;
}): number => {
  const workExertionMin =
    WORK_LEVEL_EXERTION_MINUTES[profile.dailyWorkLevel] ?? 10;
  const exerciseExertionMin = resolveExerciseExertionMinutes({ profile });
  return workExertionMin + exerciseExertionMin;
};

const resolveMicrosSummaryData = ({
  profile,
  avgDailyExertionMin,
}: {
  profile: CorePhysiologyProfile;
  avgDailyExertionMin: number;
}): MicrosSummaryData => {
  const microsResult = computeMicronutrientsForLoad(
    profile,
    avgDailyExertionMin,
    {
      veganOverride: hasVeganHabitProfile({ profile }),
      sportProfile: profile.doesExercise ? profile.exerciseType : "none",
      workoutIntensity: profile.exerciseIntensity,
      workIntensity: profile.dailyWorkLevel,
      hasTrainingDay: profile.doesExercise,
      isRestDay: !profile.doesExercise,
    },
  );
  const allMicros = [
    ...microsResult.primaryExertion,
    ...microsResult.secondaryReference,
  ];
  const coreMicronutrients = allMicros.filter((item) =>
    CORE_MICRONUTRIENT_IDS.has(item.id),
  );
  return { microsResult, coreMicronutrients };
};

const resolveBmiCategoryKey = ({
  bmi,
}: {
  bmi: number;
}): RecommendedTierSummary["bmiCategoryKey"] => {
  if (bmi < 18.5) return "underweight";
  if (bmi < 25) return "normal";
  if (bmi < 30) return "overweight";
  return "obesity";
};

const resolveWaistRiskKey = ({
  ratio,
}: {
  ratio: number | null;
}): RecommendedTierSummary["waistRiskKey"] => {
  if (ratio === null) return null;
  if (ratio < 0.5) return "healthy";
  if (ratio < 0.6) return "elevated";
  return "high";
};

const resolveBodyMetrics = ({
  safeWeightKg,
  safeHeightCm,
  bodyComp,
}: {
  safeWeightKg: number;
  safeHeightCm: number;
  bodyComp: BodyCompositionResult;
}): BodyMetrics => {
  const heightM = safeHeightCm / 100;
  const bmi = roundTo(safeWeightKg / (heightM * heightM), 1);
  return {
    bmi,
    bmiCategoryKey: resolveBmiCategoryKey({ bmi }),
    ffmi: roundTo(bodyComp.lbmKg / (heightM * heightM), 1),
    waistRiskKey: resolveWaistRiskKey({ ratio: bodyComp.waistToHeightRatio }),
  };
};

const buildRecommendedTierSummary = ({
  profile,
  vitals,
  bmr,
  workNeatKcal,
  exerciseDailyKcal,
  tdeeKcal,
  calorieBounds,
  protein,
  targetCalories,
  fatBreakdown,
  carbsGrams,
  fiberGrams,
  fiberRange,
  microData,
  bodyMetrics,
  estimatedWeeklyWeightChangeKg,
  effectiveDelta,
  medical,
}: RecommendedSummaryParts): RecommendedTierSummary => ({
  mifflinBmrKcal: bmr.mifflinBmrKcal,
  lbmBmrKcal: bmr.lbmBmrKcal,
  lbmEquationUsed: bmr.lbmEquationUsed,
  combinedBmrKcal: bmr.combinedBmrKcal,
  workNeatKcal,
  exerciseDailyKcal,
  tdeeKcal,
  goalDeltaKcal: effectiveDelta,
  targetCalories,
  safetyBoundsApplied: calorieBounds.safetyBoundsApplied,
  manualCalorieAdjustmentAppliedKcal: calorieBounds.effectiveManualAdj,
  safetyGuardOverrodeManualAdjustment:
    calorieBounds.safetyGuardOverrodeManualAdjustment,
  proteinGrams: protein.proteinGrams,
  proteinBasis: protein.proteinBasis,
  proteinGramsPerKgBasis: protein.proteinGramsPerKgBasis,
  proteinGramsPerKgWeight: protein.proteinGramsPerKgWeight,
  fatGrams: fatBreakdown.totalGrams,
  saturatedCapGrams: fatBreakdown.saturatedCapGrams,
  saturatedTargetGrams: fatBreakdown.saturatedTargetGrams,
  carbsGrams,
  fiberGrams,
  fiberRange,
  recommendedHydrationMl: microData.microsResult.recommendedHydrationMl,
  bmi: bodyMetrics.bmi,
  bmiCategoryKey: bodyMetrics.bmiCategoryKey,
  ffmi: bodyMetrics.ffmi,
  waistRiskKey: bodyMetrics.waistRiskKey,
  estimatedWeeklyWeightChangeKg,
  dietInsightKey:
    DIET_INSIGHT_KEYS[profile.currentEatingHabit] ??
    DIET_INSIGHT_KEYS.typical_mixed,
  coreMicronutrients: microData.coreMicronutrients,
  medicalConsultationRequired: medical.medicalConsultationRequired,
  medicalConsultationReasons: medical.medicalConsultationReasons,
});

interface EnergyPlan {
  vitals: VitalMetrics;
  bmr: BmrMetrics;
  workNeatKcal: number;
  exerciseDailyKcal: number;
  tdeeKcal: number;
  calorieBounds: ReturnType<typeof resolveSafeCalorieBounds>;
  targetCalories: number;
  effectiveDelta: number;
  estimatedWeeklyWeightChangeKg: number;
}

const resolveEnergyPlan = ({
  profile,
  bodyComp,
  manualCalorieAdjustmentKcal,
}: {
  profile: CorePhysiologyProfile;
  bodyComp: BodyCompositionResult;
  manualCalorieAdjustmentKcal: number;
}): EnergyPlan => {
  const vitals = resolveVitalMetrics({ profile });
  const bmr = resolveBmrMetrics({ profile, bodyComp, vitals });
  const workFactor =
    WORK_LEVEL_NEAT_FACTORS[profile.dailyWorkLevel] ??
    WORK_LEVEL_NEAT_FACTORS.desk;
  const workNeatKcal = Math.round(bmr.combinedBmrKcal * workFactor);
  const exerciseDailyKcal = resolveExerciseDailyKcal({
    profile,
    safeWeightKg: vitals.safeWeightKg,
  });
  const tdeeKcal = Math.max(
    1,
    Math.round(bmr.combinedBmrKcal + workNeatKcal + exerciseDailyKcal),
  );
  const rawDelta = getGoalCalorieDelta(profile.goal, profile.goalPace, tdeeKcal);
  const calorieBounds = resolveSafeCalorieBounds({
    profile,
    safeAge: vitals.safeAge,
    tdeeKcal,
    rawDelta,
    manualCalorieAdjustmentKcal,
  });
  const targetCalories = calorieBounds.targetCalories;
  const effectiveDelta = targetCalories - tdeeKcal;
  return {
    vitals,
    bmr,
    workNeatKcal,
    exerciseDailyKcal,
    tdeeKcal,
    calorieBounds,
    targetCalories,
    effectiveDelta,
    estimatedWeeklyWeightChangeKg: roundTo(
      (effectiveDelta * 7) / 7700,
      2,
    ),
  };
};

interface NutritionPlan {
  protein: ProteinMetrics;
  fatBreakdown: ReturnType<typeof computeFatBreakdown>;
  carbsGrams: number;
  fiberGrams: number;
  fiberRange: RecommendedTierSummary["fiberRange"];
  microData: MicrosSummaryData;
  bodyMetrics: BodyMetrics;
  medical: ReturnType<typeof evaluateMedicalRiskContext>;
}

const resolveNutritionPlan = ({
  profile,
  bodyComp,
  targetCalories,
  safeWeightKg,
  safeHeightCm,
}: {
  profile: CorePhysiologyProfile;
  bodyComp: BodyCompositionResult;
  targetCalories: number;
  safeWeightKg: number;
  safeHeightCm: number;
}): NutritionPlan => {
  const protein = resolveProteinMetrics({
    profile,
    bodyComp,
    targetCalories,
    safeWeightKg,
  });
  const fatBreakdown = computeFatBreakdown(
    targetCalories,
    protein.proteinRefMassKg,
    profile.goal,
  );
  const remainingCarbKcal = Math.max(
    200,
    targetCalories - protein.proteinGrams * 4 - fatBreakdown.totalKcal,
  );
  const { targetGrams: fiberGrams, range: fiberRange } = computeFiberTarget(
    profile.sex,
    targetCalories,
  );
  const avgDailyExertionMin = resolveAverageDailyExertionMinutes({ profile });
  const microData = resolveMicrosSummaryData({
    profile,
    avgDailyExertionMin,
  });
  const bodyMetrics = resolveBodyMetrics({
    safeWeightKg,
    safeHeightCm,
    bodyComp,
  });
  return {
    protein,
    fatBreakdown,
    carbsGrams: Math.round(remainingCarbKcal / 4),
    fiberGrams,
    fiberRange,
    microData,
    bodyMetrics,
    medical: evaluateMedicalRiskContext(profile),
  };
};

export const computeRecommendedTierSummary = (
  profile: CorePhysiologyProfile,
  bodyComp: BodyCompositionResult,
  manualCalorieAdjustmentKcal = 0,
): RecommendedTierSummary => {
  const energy = resolveEnergyPlan({
    profile,
    bodyComp,
    manualCalorieAdjustmentKcal,
  });
  const nutrition = resolveNutritionPlan({
    profile,
    bodyComp,
    targetCalories: energy.targetCalories,
    safeWeightKg: energy.vitals.safeWeightKg,
    safeHeightCm: energy.vitals.safeHeightCm,
  });
  return buildRecommendedTierSummary({
    profile,
    bodyComp,
    vitals: energy.vitals,
    bmr: energy.bmr,
    workNeatKcal: energy.workNeatKcal,
    exerciseDailyKcal: energy.exerciseDailyKcal,
    tdeeKcal: energy.tdeeKcal,
    calorieBounds: energy.calorieBounds,
    protein: nutrition.protein,
    targetCalories: energy.targetCalories,
    fatBreakdown: nutrition.fatBreakdown,
    carbsGrams: nutrition.carbsGrams,
    fiberGrams: nutrition.fiberGrams,
    fiberRange: nutrition.fiberRange,
    microData: nutrition.microData,
    bodyMetrics: nutrition.bodyMetrics,
    estimatedWeeklyWeightChangeKg: energy.estimatedWeeklyWeightChangeKg,
    effectiveDelta: energy.effectiveDelta,
    medical: nutrition.medical,
  });
};
