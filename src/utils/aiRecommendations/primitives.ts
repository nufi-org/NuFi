import type { NutritionSystemState } from "@/src/types/nutritionSystem";
import type { TimeOfDayPhase } from "./types";

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

export const round1 = (value: number): number => Math.round(value * 10) / 10;

export const EXPECTED_WATER_FRACTION_BY_PHASE: Record<TimeOfDayPhase, number> = {
  morning: 0.28,
  midday: 0.58,
  afternoon: 0.72,
  evening: 0.94,
  night: 1.0,
  past_day: 1.0,
  unverified: 0.5,
};

export const EXPECTED_FLUID_FRACTION_BY_PHASE: Record<TimeOfDayPhase, number> = {
  morning: 0.22,
  midday: 0.45,
  afternoon: 0.65,
  evening: 0.85,
  night: 0.85,
  past_day: 0.85,
  unverified: 0.85,
};

export const resolveCaffeineLimitMg = (
  state: NutritionSystemState,
  hasHypertension: boolean,
): number => {
  if (state.profile.physiologicalStatus === "pregnant") return 200;
  if ((state.profile.age ?? 30) < 18) return 100;
  if (state.profile.physiologicalStatus === "lactating") return 300;
  if (hasHypertension) return 300;
  return 400;
};

export interface ClinicalWaterContext {
  heartFailure?: boolean;
  kidneyStones?: boolean;
  kidneyCaution?: boolean;
}

const LIFE_STAGE_WATER_FLOOR_ML: Partial<
  Record<NutritionSystemState["profile"]["physiologicalStatus"], number>
> = {
  pregnant: 2700,
  lactating: 3200,
};

function resolveBaseWaterTargetMl(baseWaterTargetMl: number): number {
  return Math.max(1600, baseWaterTargetMl || 2200);
}

function resolveLifeStageWaterFloor(
  status: NutritionSystemState["profile"]["physiologicalStatus"],
): number {
  return LIFE_STAGE_WATER_FLOOR_ML[status] ?? 0;
}

function resolveKidneyStonesFloor(clinical?: ClinicalWaterContext): number {
  if (clinical?.kidneyStones && !clinical?.kidneyCaution) return 2500;
  return 0;
}

function resolveSweatWaterFloor(
  state: NutritionSystemState,
  dailySweatMinutes: number,
): number {
  if (dailySweatMinutes < 60) return 0;
  return Math.round(state.profile.weightKg * 38 + 450);
}

export const resolveClinicalWaterTargetMl = (
  state: NutritionSystemState,
  baseWaterTargetMl: number,
  dailySweatMinutes: number,
  clinical?: ClinicalWaterContext,
): number => {
  const baseTarget = resolveBaseWaterTargetMl(baseWaterTargetMl);
  if (clinical?.heartFailure) return Math.round(Math.min(baseTarget, 2000));
  const candidateFloors = [
    baseTarget,
    resolveLifeStageWaterFloor(state.profile.physiologicalStatus),
    resolveKidneyStonesFloor(clinical),
    resolveSweatWaterFloor(state, dailySweatMinutes),
  ];
  return Math.round(Math.max(...candidateFloors));
};