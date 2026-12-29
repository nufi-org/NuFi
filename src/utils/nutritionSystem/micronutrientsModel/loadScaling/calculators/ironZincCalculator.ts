import {
  lookupSportValue,
  pickDemographic,
  roundTo,
} from "../context/resolveLoadContext";
import {
  IRON_BASE_DEMOGRAPHIC,
  IRON_EAR_DEMOGRAPHIC,
  ZINC_BASE_DEMOGRAPHIC,
  ZINC_EAR_DEMOGRAPHIC,
} from "../data/demographicTables";
import { IRON_SPORT_TABLE, ZINC_SPORT_TABLE } from "../data/sportTables";
import type {
  IronAndZincComputation,
  ResolvedLoadContext,
} from "../schemas/contracts";

const resolveEnduranceIronFactor = (ctx: ResolvedLoadContext): number => {
  let factor = ctx.hasTrainingDay
    ? (IRON_SPORT_TABLE[ctx.effectiveSport]?.[ctx.effectiveIntensity] ?? 1.0)
    : 1.0;

  if (!ctx.highSweatLoad) return factor;
  if (ctx.effectiveSport !== "endurance") return factor;
  if (factor >= 1.12) return factor;
  return 1.12;
};

export const computeIronAndZinc = (
  ctx: ResolvedLoadContext,
): IronAndZincComputation => {
  const ironBase = pickDemographic(ctx, IRON_BASE_DEMOGRAPHIC);
  const ironEar = pickDemographic(ctx, IRON_EAR_DEMOGRAPHIC);
  const enduranceIronFactor = resolveEnduranceIronFactor(ctx);
  const plantIronMultiplier = ctx.isPlantFocused ? 1.8 : 1.0;
  const menstrualIronBonus =
    ctx.menstrualPhaseActive && ctx.isFemale && !ctx.isPregnant && ctx.age < 51
      ? 1.05
      : 1.0;

  const rawIronTarget = roundTo(
    ironBase * plantIronMultiplier * enduranceIronFactor * menstrualIronBonus,
    1,
  );
  const ironUl = 45;
  const ironUlCapped = rawIronTarget > ironUl;

  const zincBase = pickDemographic(ctx, ZINC_BASE_DEMOGRAPHIC);
  const zincEar = pickDemographic(ctx, ZINC_EAR_DEMOGRAPHIC);
  const zincUl = ctx.isTeen ? 34 : 40;
  const sportZincFactor = lookupSportValue(ZINC_SPORT_TABLE, ctx, 1.0);
  const plantZincMultiplier = ctx.isPlantFocused ? 1.5 : 1.0;
  const rawZincTarget = roundTo(
    zincBase * plantZincMultiplier * sportZincFactor,
    1,
  );

  return {
    ironBase,
    ironEar,
    ironUl,
    ironUlCapped,
    ironTarget: Math.min(ironUl, rawIronTarget),
    plantIronMultiplier,
    zincBase,
    zincEar,
    zincUl,
    zincUlCapped: rawZincTarget > zincUl,
    zincTarget: Math.min(zincUl, rawZincTarget),
    plantZincMultiplier,
  };
};
