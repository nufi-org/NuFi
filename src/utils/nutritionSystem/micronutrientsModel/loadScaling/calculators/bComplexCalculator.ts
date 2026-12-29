import {
  isExertionalSport,
  pickDemographic,
  roundTo,
} from "../context/resolveLoadContext";
import {
  B12_BASE_DEMOGRAPHIC,
  B12_EAR_DEMOGRAPHIC,
  B1_BASE_DEMOGRAPHIC,
  B1_EAR_DEMOGRAPHIC,
  B2_BASE_DEMOGRAPHIC,
  B2_EAR_DEMOGRAPHIC,
  B3_BASE_DEMOGRAPHIC,
  B3_EAR_DEMOGRAPHIC,
  B5_BASE_DEMOGRAPHIC,
  B6_BASE_DEMOGRAPHIC,
  B6_EAR_DEMOGRAPHIC,
} from "../data/demographicTables";
import {
  B6_BASE_SPORT,
  B6_RESISTANCE_SPORT,
  B_COMPLEX_BASE_SPORT,
  B_COMPLEX_HIGH_SPORT,
} from "../data/sportTables";
import type {
  BComplexComputation,
  ResolvedLoadContext,
} from "../schemas/contracts";

function isHighDemandSport(sport: ResolvedLoadContext["effectiveSport"]): boolean {
  return sport === "endurance" || sport === "explosive";
}

function resolveBWorkoutMultiplier(
  ctx: ResolvedLoadContext,
  isExertional: boolean,
  highDemandSport: boolean,
): number {
  if (!isExertional) return 1.0;
  const table = highDemandSport ? B_COMPLEX_HIGH_SPORT : B_COMPLEX_BASE_SPORT;
  return table[ctx.effectiveIntensity];
}

function resolveBExertionMultiplier(workoutMult: number, work: ResolvedLoadContext["effectiveWork"]): number {
  const workBonus = work === "heavy_physical" ? 0.04 : 0;
  return Math.min(1.2, workoutMult + workBonus);
}

function resolveB6WorkoutMultiplier(ctx: ResolvedLoadContext, isExertional: boolean): number {
  if (!isExertional) return 1.0;
  const table = ctx.effectiveSport === "resistance" ? B6_RESISTANCE_SPORT : B6_BASE_SPORT;
  return table[ctx.effectiveIntensity];
}

function isHeavyHighDemandTraining(ctx: ResolvedLoadContext, highDemandSport: boolean): boolean {
  const isHeavy = ctx.effectiveIntensity === "heavy" || ctx.effectiveIntensity === "very_heavy";
  return ctx.hasTrainingDay && isHeavy && highDemandSport;
}

function resolveB3Adjusted(
  b3Base: number,
  isHeavyHighDemand: boolean,
  veryHighSweatLoad: boolean,
): number {
  const multiplier = isHeavyHighDemand || veryHighSweatLoad ? 1.1 : 1.0;
  return roundTo(b3Base * multiplier, 1);
}

export const computeBComplex = (
  ctx: ResolvedLoadContext,
): BComplexComputation => {
  const b1Base = pickDemographic(ctx, B1_BASE_DEMOGRAPHIC);
  const b1Ear = pickDemographic(ctx, B1_EAR_DEMOGRAPHIC);
  const b2Base = pickDemographic(ctx, B2_BASE_DEMOGRAPHIC);
  const b2Ear = pickDemographic(ctx, B2_EAR_DEMOGRAPHIC);
  const b3Base = pickDemographic(ctx, B3_BASE_DEMOGRAPHIC);
  const b3Ear = pickDemographic(ctx, B3_EAR_DEMOGRAPHIC);
  const b3Ul = ctx.isTeen ? 30 : 35;
  const b5Base = pickDemographic(ctx, B5_BASE_DEMOGRAPHIC);
  const b6Base = pickDemographic(ctx, B6_BASE_DEMOGRAPHIC);
  const b6Ear = pickDemographic(ctx, B6_EAR_DEMOGRAPHIC);
  const b6Ul = ctx.isTeen ? 80 : 100;
  const b12Base = pickDemographic(ctx, B12_BASE_DEMOGRAPHIC);
  const b12Ear = pickDemographic(ctx, B12_EAR_DEMOGRAPHIC);
  const isExertional = isExertionalSport(ctx.hasTrainingDay, ctx.effectiveSport);
  const highDemandSport = isHighDemandSport(ctx.effectiveSport);
  const bWorkoutMult = resolveBWorkoutMultiplier(ctx, isExertional, highDemandSport);
  const bExertionMult = resolveBExertionMultiplier(bWorkoutMult, ctx.effectiveWork);
  const b6WorkoutMult = resolveB6WorkoutMultiplier(ctx, isExertional);
  const heavyHighDemand = isHeavyHighDemandTraining(ctx, highDemandSport);
  return {
    b1Base, b1Ear, b2Base, b2Ear, b3Base, b3Ear, b3Ul,
    b3Adjusted: resolveB3Adjusted(b3Base, heavyHighDemand, ctx.veryHighSweatLoad),
    b5Base, b6Base, b6Ear, b6Ul,
    b6Adjusted: roundTo(b6Base * b6WorkoutMult, 2),
    b12Base, b12Ear,
    bExertionMult,
  };
};