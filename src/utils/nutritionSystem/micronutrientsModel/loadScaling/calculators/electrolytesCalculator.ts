import {
  lookupSportValue,
  pickByAgeBand,
  pickDemographic,
} from "../context/resolveLoadContext";
import {
  MAGNESIUM_BASE_BANDS,
  MAGNESIUM_EAR_BANDS,
  POTASSIUM_BASE_DEMOGRAPHIC,
} from "../data/demographicTables";
import {
  MAGNESIUM_SPORT_TABLE,
  POTASSIUM_SPORT_TABLE,
  SODIUM_SPORT_TABLE,
  WORK_MAG_FACTOR_TABLE,
  WORK_POTASSIUM_TABLE,
  WORK_SODIUM_TABLE,
} from "../data/sportTables";
import type {
  ElectrolytesComputation,
  ResolvedLoadContext,
} from "../schemas/contracts";

const computeSweatSodiumBuffer = (ctx: ResolvedLoadContext): number => {
  if (ctx.veryHighSweatLoad) return 650;
  if (ctx.highSweatLoad) return 500;
  return ctx.moderateSweatLoad ? 250 : 0;
};

const computeSweatPotassiumBuffer = (ctx: ResolvedLoadContext): number => {
  if (ctx.veryHighSweatLoad) return 350;
  return ctx.highSweatLoad ? 300 : 0;
};

export const computeElectrolytes = (
  ctx: ResolvedLoadContext,
): ElectrolytesComputation => {
  const baseWaterMl = Math.round(Math.max(1800, ctx.safeWeightKg * 35));
  const sweatWaterBufferMl = Math.round((ctx.safeExertionMin / 60) * 550);
  const pregnancyWaterBuffer = ctx.isPregnant ? 300 : ctx.isLactating ? 700 : 0;
  const recommendedHydrationMl =
    baseWaterMl + sweatWaterBufferMl + pregnancyWaterBuffer;

  const sodiumBase = 1500;
  const workoutSodiumAdd = lookupSportValue(SODIUM_SPORT_TABLE, ctx, 0);
  const workSodiumAdd = WORK_SODIUM_TABLE[ctx.effectiveWork] ?? 0;
  const sodiumTarget = Math.min(
    2300,
    sodiumBase +
      Math.max(workoutSodiumAdd + workSodiumAdd, computeSweatSodiumBuffer(ctx)),
  );

  const potassiumBase = pickDemographic(ctx, POTASSIUM_BASE_DEMOGRAPHIC);
  const workoutPotassiumAdd = lookupSportValue(POTASSIUM_SPORT_TABLE, ctx, 0);
  const workPotassiumAdd = WORK_POTASSIUM_TABLE[ctx.effectiveWork] ?? 0;
  const potassiumTarget =
    potassiumBase +
    Math.min(
      600,
      Math.max(workoutPotassiumAdd + workPotassiumAdd, computeSweatPotassiumBuffer(ctx)),
    );

  const magnesiumBase = pickByAgeBand(ctx, MAGNESIUM_BASE_BANDS);
  const magnesiumEar = pickByAgeBand(ctx, MAGNESIUM_EAR_BANDS);
  const workoutMagFactor = lookupSportValue(MAGNESIUM_SPORT_TABLE, ctx, 1.0);
  const workMagFactor = WORK_MAG_FACTOR_TABLE[ctx.effectiveWork] ?? 1.0;
  const fallbackSweatMag = ctx.highSweatLoad ? 1.1 : 1.0;
  const magnesiumTarget = Math.round(
    magnesiumBase *
      Math.min(1.2, Math.max(workoutMagFactor * workMagFactor, fallbackSweatMag)),
  );

  return {
    recommendedHydrationMl,
    sweatWaterBufferMl,
    sodiumBase,
    sodiumTarget,
    potassiumBase,
    potassiumTarget,
    magnesiumBase,
    magnesiumEar,
    magnesiumTarget,
  };
};
