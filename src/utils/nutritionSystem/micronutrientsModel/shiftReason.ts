import type {
  StandardActivityLevel,
  Tier2DailyWorkLevel,
  Tier2ExerciseIntensity,
  WorkMovementLevel,
} from "@/src/types/nutritionSystem";

export type SportMicronutrientProfile =
  | "none"
  | "endurance"
  | "resistance"
  | "explosive"
  | "mixed"
  | "mobility";

export type WorkDemandInput =
  | StandardActivityLevel
  | Tier2DailyWorkLevel
  | WorkMovementLevel;

export interface TargetShiftReasonFlags {
  sportProfile: SportMicronutrientProfile;
  sportLabel: string | null;
  workoutIntensity: Tier2ExerciseIntensity;
  workIntensity: WorkDemandInput;
  hasTrainingDay: boolean;
  isRestDay: boolean;
  isPlantFocused: boolean;
  menstrualPhaseActive: boolean;
  isNonExertional?: boolean;
}

export interface TargetShiftReasonContext extends TargetShiftReasonFlags {
  nutrientId: string;
  baseDri: number;
  adjustedTarget: number;
  unit: string;
}

export interface TargetShiftReasonResult {
  targetShiftReasonKey: string;
  targetShiftParams: Record<string, string | number>;
  isShiftedFromBaseline: boolean;
  shiftDelta: number;
  shiftPercent: number;
}

const REASON_PREFIX = "nutritionSystem.micros.hub.reasons.";

const SPORT_REASON_KEYS: Readonly<Partial<Record<SportMicronutrientProfile, string>>> = {
  endurance: `${REASON_PREFIX}sportEndurance`,
  resistance: `${REASON_PREFIX}sportResistance`,
  explosive: `${REASON_PREFIX}sportExplosive`,
};

const roundDelta = (value: number): number => Math.round(value * 10) / 10;

const formatSigned = (value: number, suffix = ""): string =>
  value > 0 ? `+${value}${suffix}` : `${value}${suffix}`;

const resolveUnshiftedReasonKey = (ctx: TargetShiftReasonFlags): string => {
  if (ctx.isRestDay || !ctx.hasTrainingDay) {
    return `${REASON_PREFIX}restDay`;
  }
  if (ctx.sportProfile === "mobility") {
    return `${REASON_PREFIX}mobilitySession`;
  }
  if (ctx.isNonExertional) {
    return `${REASON_PREFIX}nonExertional`;
  }
  return `${REASON_PREFIX}baseline`;
};

const resolveIronReasonKey = (ctx: TargetShiftReasonFlags): string => {
  if (ctx.isPlantFocused && ctx.hasTrainingDay && ctx.sportProfile === "endurance") {
    return `${REASON_PREFIX}plantAndEnduranceIron`;
  }
  if (ctx.isPlantFocused) return `${REASON_PREFIX}plantBioavailability`;
  if (ctx.menstrualPhaseActive) return `${REASON_PREFIX}menstrualShift`;
  if (ctx.sportProfile === "endurance") return `${REASON_PREFIX}sportEndurance`;
  return `${REASON_PREFIX}sportMixed`;
};

const resolveZincReasonKey = (ctx: TargetShiftReasonFlags): string => {
  const isPowerSport =
    ctx.sportProfile === "resistance" || ctx.sportProfile === "explosive";
  if (ctx.isPlantFocused && ctx.hasTrainingDay && isPowerSport) {
    return `${REASON_PREFIX}plantAndResistanceZinc`;
  }
  if (ctx.isPlantFocused) return `${REASON_PREFIX}plantBioavailability`;
  if (ctx.sportProfile === "resistance") return `${REASON_PREFIX}sportResistance`;
  if (ctx.sportProfile === "explosive") return `${REASON_PREFIX}sportExplosive`;
  return `${REASON_PREFIX}sportMixed`;
};

const resolveShiftedReasonKey = (
  nutrientId: string,
  ctx: TargetShiftReasonFlags,
): string => {
  if (nutrientId === "iron") return resolveIronReasonKey(ctx);
  if (nutrientId === "zinc") return resolveZincReasonKey(ctx);

  const isPhysicalWork =
    ctx.workIntensity === "heavy_physical" ||
    ctx.workIntensity === "moderate_active";
  const hasSportUplift =
    ctx.hasTrainingDay &&
    ctx.sportProfile !== "none" &&
    ctx.sportProfile !== "mobility";

  if (isPhysicalWork && hasSportUplift) {
    return `${REASON_PREFIX}stackedSportAndWork`;
  }
  if (hasSportUplift) {
    return SPORT_REASON_KEYS[ctx.sportProfile] ?? `${REASON_PREFIX}sportMixed`;
  }
  if (isPhysicalWork) return `${REASON_PREFIX}heavyWork`;
  return `${REASON_PREFIX}baseline`;
};

export const buildTargetShiftReasonWithContext = (
  ctx: TargetShiftReasonContext,
): TargetShiftReasonResult => {
  const isShiftedFromBaseline = ctx.adjustedTarget !== ctx.baseDri;
  const shiftDelta = isShiftedFromBaseline
    ? roundDelta(ctx.adjustedTarget - ctx.baseDri)
    : 0;
  const shiftPercent = isShiftedFromBaseline
    ? Math.round(((ctx.adjustedTarget - ctx.baseDri) / ctx.baseDri) * 100)
    : 0;

  const targetShiftParams: Record<string, string | number> = {
    delta: formatSigned(shiftDelta),
    percent: formatSigned(shiftPercent, "%"),
    unit: ctx.unit,
    sport: ctx.sportLabel?.trim() || ctx.sportProfile,
    intensity: ctx.workoutIntensity,
    work: ctx.workIntensity,
  };

  const targetShiftReasonKey = isShiftedFromBaseline
    ? resolveShiftedReasonKey(ctx.nutrientId, ctx)
    : resolveUnshiftedReasonKey(ctx);

  return {
    targetShiftReasonKey,
    targetShiftParams,
    isShiftedFromBaseline,
    shiftDelta,
    shiftPercent,
  };
};

export const buildTargetShiftReason = (
  nutrientId: string,
  baseDri: number,
  adjustedTarget: number,
  unit: string,
  ctx: TargetShiftReasonFlags,
): TargetShiftReasonResult =>
  buildTargetShiftReasonWithContext({
    ...ctx,
    nutrientId,
    baseDri,
    adjustedTarget,
    unit,
  });
