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
  const isHighDemandSport =
    ctx.effectiveSport === "endurance" || ctx.effectiveSport === "explosive";
  const bWorkoutMult = isExertional
    ? (isHighDemandSport ? B_COMPLEX_HIGH_SPORT : B_COMPLEX_BASE_SPORT)[
        ctx.effectiveIntensity
      ]
    : 1.0;
  const bExertionMult = Math.min(
    1.2,
    bWorkoutMult + (ctx.effectiveWork === "heavy_physical" ? 0.04 : 0),
  );

  const b6WorkoutMult = isExertional
    ? (ctx.effectiveSport === "resistance" ? B6_RESISTANCE_SPORT : B6_BASE_SPORT)[
        ctx.effectiveIntensity
      ]
    : 1.0;

  const isHeavyHighDemand =
    ctx.hasTrainingDay &&
    (ctx.effectiveIntensity === "heavy" || ctx.effectiveIntensity === "very_heavy") &&
    isHighDemandSport;

  return {
    b1Base,
    b1Ear,
    b2Base,
    b2Ear,
    b3Base,
    b3Ear,
    b3Ul,
    b3Adjusted: roundTo(
      b3Base * (isHeavyHighDemand || ctx.veryHighSweatLoad ? 1.1 : 1.0),
      1,
    ),
    b5Base,
    b6Base,
    b6Ear,
    b6Ul,
    b6Adjusted: roundTo(b6Base * b6WorkoutMult, 2),
    b12Base,
    b12Ear,
    bExertionMult,
  };
};
