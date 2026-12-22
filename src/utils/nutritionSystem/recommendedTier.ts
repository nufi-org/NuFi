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

export const computeRecommendedTierSummary = (
  profile: CorePhysiologyProfile,
  bodyComp: BodyCompositionResult,
  manualCalorieAdjustmentKcal = 0,
): RecommendedTierSummary => {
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

  const workFactor =
    WORK_LEVEL_NEAT_FACTORS[profile.dailyWorkLevel] ??
    WORK_LEVEL_NEAT_FACTORS.desk;
  const workNeatKcal = Math.round(combinedBmrKcal * workFactor);

  let exerciseDailyKcal = 0;
  if (profile.doesExercise) {
    const baseAt70 =
      EXERCISE_BASE_DAILY_KCAL_AT_70KG[profile.exerciseType] ?? 210;
    const intensityMult =
      EXERCISE_INTENSITY_MULTIPLIERS[profile.exerciseIntensity] ?? 1.0;
    exerciseDailyKcal = Math.round(
      baseAt70 * intensityMult * (safeWeightKg / 70),
    );
  }

  const tdeeKcal = Math.max(
    1,
    Math.round(combinedBmrKcal + workNeatKcal + exerciseDailyKcal),
  );

  const rawDelta = getGoalCalorieDelta(
    profile.goal,
    profile.goalPace,
    tdeeKcal,
  );
  const clampedManualAdj = Number.isFinite(manualCalorieAdjustmentKcal)
    ? Math.max(-300, Math.min(300, Math.round(manualCalorieAdjustmentKcal)))
    : 0;
  const isNoDeficitStatus =
    profile.physiologicalStatus === "pregnant" ||
    profile.physiologicalStatus === "lactating" ||
    safeAge < 18;
  const protectedDelta = isNoDeficitStatus ? Math.max(0, rawDelta) : rawDelta;
  const effectiveManualAdj = isNoDeficitStatus
    ? Math.max(0, clampedManualAdj)
    : clampedManualAdj;
  const safetyGuardOverrodeManualAdjustment =
    isNoDeficitStatus && clampedManualAdj < 0;

  const minSafeCalories =
    profile.physiologicalStatus === "pregnant"
      ? 1600
      : safeAge < 18
        ? Math.max(1500, tdeeKcal)
        : profile.sex === "female"
          ? 1200
          : 1500;
  const maxSafeCalories = tdeeKcal + 700;
  const rawTarget = tdeeKcal + protectedDelta + effectiveManualAdj;
  const targetCalories = Math.round(
    Math.min(maxSafeCalories, Math.max(minSafeCalories, rawTarget)),
  );
  const safetyBoundsApplied =
    rawTarget < minSafeCalories ||
    rawTarget > maxSafeCalories ||
    safetyGuardOverrodeManualAdjustment;

  const { massKg: proteinRefMassKg, basis: proteinBasis } =
    computeProteinReferenceMass(profile, bodyComp);

  let targetGPerKg =
    profile.goal === "cut" ? 1.95 : profile.goal === "bulk" ? 1.85 : 1.75;
  if (!profile.doesExercise || profile.exerciseType === "mobility") {
    targetGPerKg -= 0.15;
  } else if (
    profile.exerciseType === "resistance" ||
    profile.exerciseType === "explosive"
  ) {
    targetGPerKg += 0.1;
  }
  const isPlantOnlyProtein =
    profile.currentEatingHabit === "vegan_plant" ||
    profile.foodSources?.dietaryPattern === "vegan" ||
    (Array.isArray(profile.foodSources?.proteinSources) &&
      profile.foodSources.proteinSources.length > 0 &&
      profile.foodSources.proteinSources.every(
        (s) => s === "legumes" || s === "tofu",
      ));
  if (isPlantOnlyProtein) {
    targetGPerKg += 0.1;
  }
  const maxProteinByCalories = Math.round((targetCalories * 0.4) / 4);
  const minProtein = Math.round(proteinRefMassKg * 1.5);
  const rawProtein = Math.round(proteinRefMassKg * targetGPerKg);
  const proteinGrams = Math.min(
    maxProteinByCalories,
    Math.max(minProtein, rawProtein),
  );
  const proteinGramsPerKgBasis = roundTo(
    proteinGrams / Math.max(1, proteinRefMassKg),
    2,
  );
  const proteinGramsPerKgWeight = roundTo(
    proteinGrams / Math.max(1, safeWeightKg),
    2,
  );

  const fatBreakdown = computeFatBreakdown(
    targetCalories,
    proteinRefMassKg,
    profile.goal,
  );
  const remainingCarbKcal = Math.max(
    200,
    targetCalories - proteinGrams * 4 - fatBreakdown.totalKcal,
  );
  const carbsGrams = Math.round(remainingCarbKcal / 4);

  const { targetGrams: fiberGrams, range: fiberRange } = computeFiberTarget(
    profile.sex,
    targetCalories,
  );

  const workExertionMin =
    WORK_LEVEL_EXERTION_MINUTES[profile.dailyWorkLevel] ?? 10;
  const exerciseExertionMin = profile.doesExercise
    ? (EXERCISE_EXERTION_MINUTES[profile.exerciseIntensity] ?? 30) *
      (profile.exerciseType === "mobility" ? 0.5 : 1)
    : 0;
  const avgDailyExertionMin = workExertionMin + exerciseExertionMin;

  const isVeganHabit = profile.currentEatingHabit === "vegan_plant";
  const microsResult = computeMicronutrientsForLoad(
    profile,
    avgDailyExertionMin,
    isVeganHabit,
  );
  const allMicros = [
    ...microsResult.primaryExertion,
    ...microsResult.secondaryReference,
  ];
  const coreMicronutrients: MicronutrientTarget[] = allMicros.filter((item) =>
    CORE_MICRONUTRIENT_IDS.has(item.id),
  );

  const heightM = safeHeightCm / 100;
  const bmi = roundTo(safeWeightKg / (heightM * heightM), 1);
  const bmiCategoryKey: RecommendedTierSummary["bmiCategoryKey"] =
    bmi < 18.5
      ? "underweight"
      : bmi < 25
        ? "normal"
        : bmi < 30
          ? "overweight"
          : "obesity";
  const ffmi = roundTo(bodyComp.lbmKg / (heightM * heightM), 1);
  const waistRiskKey: RecommendedTierSummary["waistRiskKey"] =
    bodyComp.waistToHeightRatio === null
      ? null
      : bodyComp.waistToHeightRatio < 0.5
        ? "healthy"
        : bodyComp.waistToHeightRatio < 0.6
          ? "elevated"
          : "high";

  const effectiveDelta = targetCalories - tdeeKcal;
  const estimatedWeeklyWeightChangeKg = roundTo((effectiveDelta * 7) / 7700, 2);

  const { medicalConsultationRequired, medicalConsultationReasons } =
    evaluateMedicalRiskContext(profile);

  return {
    mifflinBmrKcal,
    lbmBmrKcal,
    lbmEquationUsed,
    combinedBmrKcal,
    workNeatKcal,
    exerciseDailyKcal,
    tdeeKcal,
    goalDeltaKcal: effectiveDelta,
    targetCalories,
    safetyBoundsApplied,
    manualCalorieAdjustmentAppliedKcal: effectiveManualAdj,
    safetyGuardOverrodeManualAdjustment,
    proteinGrams,
    proteinBasis,
    proteinGramsPerKgBasis,
    proteinGramsPerKgWeight,
    fatGrams: fatBreakdown.totalGrams,
    saturatedCapGrams: fatBreakdown.saturatedCapGrams,
    saturatedTargetGrams: fatBreakdown.saturatedTargetGrams,
    carbsGrams,
    fiberGrams,
    fiberRange,
    recommendedHydrationMl: microsResult.recommendedHydrationMl,
    bmi,
    bmiCategoryKey,
    ffmi,
    waistRiskKey,
    estimatedWeeklyWeightChangeKg,
    dietInsightKey:
      DIET_INSIGHT_KEYS[profile.currentEatingHabit] ??
      DIET_INSIGHT_KEYS.typical_mixed,
    coreMicronutrients,
    medicalConsultationRequired,
    medicalConsultationReasons,
  };
};
