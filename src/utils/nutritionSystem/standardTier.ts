import type {
  CorePhysiologyProfile,
  StandardTierSummary,
} from "@/src/types/nutritionSystem";
import { getActivityLevelByKey } from "@/src/utils/measurementUnits";
import { evaluateMedicalRiskContext } from "./bodyComposition";
import {
  calculateMifflinBmr,
  resolveSafeCalorieBounds,
} from "./energyExpenditure";

const getStandardGoalDelta = (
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

export const computeStandardTierSummary = (
  profile: CorePhysiologyProfile,
  manualCalorieAdjustmentKcal = 0,
): StandardTierSummary => {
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

  const bmrRaw = calculateMifflinBmr(
    profile.sex,
    safeWeightKg,
    safeHeightCm,
    safeAge,
  );
  const bmrKcal = Math.round(bmrRaw);

  const activity = getActivityLevelByKey(profile.standardActivityLevel);
  const tdeeKcal = Math.round(bmrRaw * activity.factor);

  const rawDelta = getStandardGoalDelta(
    profile.goal,
    profile.goalPace,
    tdeeKcal,
  );
  const {
    effectiveManualAdj,
    safetyGuardOverrodeManualAdjustment,
    targetCalories,
    safetyBoundsApplied,
  } = resolveSafeCalorieBounds({
    profile,
    safeAge,
    tdeeKcal,
    rawDelta,
    manualCalorieAdjustmentKcal,
  });

  const proteinGPerKg =
    profile.goal === "cut" ? 1.8 : profile.goal === "bulk" ? 1.7 : 1.6;
  const minProtein = Math.round((targetCalories * 0.2) / 4);
  const maxProtein = Math.round((targetCalories * 0.35) / 4);
  const proteinGrams = Math.min(
    maxProtein,
    Math.max(minProtein, Math.round(safeWeightKg * proteinGPerKg)),
  );

  const fatGrams = Math.max(40, Math.round((targetCalories * 0.27) / 9));
  const remainingCarbKcal = Math.max(
    200,
    targetCalories - proteinGrams * 4 - fatGrams * 9,
  );
  const carbsGrams = Math.round(remainingCarbKcal / 4);

  const { medicalConsultationRequired, medicalConsultationReasons } =
    evaluateMedicalRiskContext(profile);

  return {
    bmrKcal,
    activityLevel: activity.key,
    activityFactor: activity.factor,
    tdeeKcal,
    goalDeltaKcal: targetCalories - tdeeKcal,
    targetCalories,
    safetyBoundsApplied,
    manualCalorieAdjustmentAppliedKcal: effectiveManualAdj,
    safetyGuardOverrodeManualAdjustment,
    proteinGrams,
    fatGrams,
    carbsGrams,
    medicalConsultationRequired,
    medicalConsultationReasons,
  };
};
