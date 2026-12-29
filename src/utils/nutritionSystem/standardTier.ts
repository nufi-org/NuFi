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

function resolveSafeStandardProfile(profile: CorePhysiologyProfile) {
  const safeWeightKg = Number.isFinite(profile.weightKg) && profile.weightKg > 0 ? profile.weightKg : 70;
  const safeHeightCm = Number.isFinite(profile.heightCm) && profile.heightCm > 0 ? profile.heightCm : 170;
  const safeAge = Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 28;
  return { safeWeightKg, safeHeightCm, safeAge };
}

function resolveProteinGPerKg(goal: CorePhysiologyProfile["goal"]): number {
  if (goal === "cut") return 1.8;
  if (goal === "bulk") return 1.7;
  return 1.6;
}

export const computeStandardTierSummary = (
  profile: CorePhysiologyProfile,
  manualCalorieAdjustmentKcal = 0,
): StandardTierSummary => {
  const { safeWeightKg, safeHeightCm, safeAge } = resolveSafeStandardProfile(profile);
  const bmrRaw = calculateMifflinBmr(profile.sex, safeWeightKg, safeHeightCm, safeAge);
  const bmrKcal = Math.round(bmrRaw);
  const activity = getActivityLevelByKey(profile.standardActivityLevel);
  const tdeeKcal = Math.round(bmrRaw * activity.factor);
  const rawDelta = getStandardGoalDelta(profile.goal, profile.goalPace, tdeeKcal);
  const bounds = resolveSafeCalorieBounds({
    profile,
    safeAge,
    tdeeKcal,
    rawDelta,
    manualCalorieAdjustmentKcal,
  });
  const { targetCalories } = bounds;
  const proteinGrams = Math.min(
    Math.round((targetCalories * 0.35) / 4),
    Math.max(
      Math.round((targetCalories * 0.2) / 4),
      Math.round(safeWeightKg * resolveProteinGPerKg(profile.goal)),
    ),
  );
  const fatGrams = Math.max(40, Math.round((targetCalories * 0.27) / 9));
  const remainingCarbKcal = Math.max(200, targetCalories - proteinGrams * 4 - fatGrams * 9);
  const carbsGrams = Math.round(remainingCarbKcal / 4);
  const { medicalConsultationRequired, medicalConsultationReasons } = evaluateMedicalRiskContext(profile);
  return {
    bmrKcal,
    activityLevel: activity.key,
    activityFactor: activity.factor,
    tdeeKcal,
    goalDeltaKcal: targetCalories - tdeeKcal,
    targetCalories,
    safetyBoundsApplied: bounds.safetyBoundsApplied,
    manualCalorieAdjustmentAppliedKcal: bounds.effectiveManualAdj,
    safetyGuardOverrodeManualAdjustment: bounds.safetyGuardOverrodeManualAdjustment,
    proteinGrams,
    fatGrams,
    carbsGrams,
    medicalConsultationRequired,
    medicalConsultationReasons,
  };
};