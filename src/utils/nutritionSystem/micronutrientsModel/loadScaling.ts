import type {
  CorePhysiologyProfile,
  DayOfWeek,
  DayScheduleEntry,
  MicronutrientCadence,
  MicronutrientTarget,
  MicronutrientUlScope,
  MicronutrientsResult,
  Tier2ExerciseIntensity,
} from "@/src/types/nutritionSystem";
import {
  DAYS_OF_WEEK,
  EXERTION_TIER_DEFAULTS,
  resolveEffectiveExertionTier,
} from "../energyExpenditure";
import { DRIS_VERSION } from "../semanticParser";
import {
  buildTargetShiftReasonWithContext,
  type SportMicronutrientProfile,
  type TargetShiftReasonFlags,
  type WorkDemandInput,
} from "./shiftReason";

export const roundTo = (value: number, decimals = 1): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

export interface MicronutrientLoadOptions {
  veganOverride?: boolean;
  sportProfile?: SportMicronutrientProfile;
  sportLabel?: string | null;
  workoutIntensity?: Tier2ExerciseIntensity | null;
  workIntensity?: WorkDemandInput | null;
  hasTrainingDay?: boolean;
  isRestDay?: boolean;
  menstrualPhaseActive?: boolean;
  dailySweatMinutes?: number;
  missingInputs?: {
    missingSportType?: boolean;
    missingExerciseIntensity?: boolean;
    missingWorkLevel?: boolean;
  };
}

export interface MicronutrientScientificSpec {
  id: string;
  ulScope: MicronutrientUlScope;
  cadence: MicronutrientCadence;
  foodSourcesKey: string;
}

const SOURCE_PREFIX = "nutritionSystem.micros.hub.sources.";

const makeSpec = (
  id: string,
  ulScope: MicronutrientUlScope,
  cadence: MicronutrientCadence,
): MicronutrientScientificSpec => ({
  id,
  ulScope,
  cadence,
  foodSourcesKey: `${SOURCE_PREFIX}${id}`,
});

export const MICRONUTRIENT_SCIENTIFIC_SPECS: Record<
  string,
  MicronutrientScientificSpec
> = {
  sodium: makeSpec("sodium", "cdrr", "daily"),
  potassium: makeSpec("potassium", "none", "daily"),
  magnesium: makeSpec("magnesium", "supplement_or_fortified", "daily"),
  iron: makeSpec("iron", "total", "weekly_averaged"),
  zinc: makeSpec("zinc", "total", "weekly_averaged"),
  vitamin_b1: makeSpec("vitamin_b1", "none", "daily"),
  vitamin_b2: makeSpec("vitamin_b2", "none", "daily"),
  vitamin_b3: makeSpec("vitamin_b3", "supplement_or_fortified", "daily"),
  vitamin_b5: makeSpec("vitamin_b5", "none", "daily"),
  vitamin_b6: makeSpec("vitamin_b6", "total", "daily"),
  vitamin_b12: makeSpec("vitamin_b12", "none", "weekly_averaged"),
  vitamin_a: makeSpec("vitamin_a", "preformed_retinol", "weekly_averaged"),
  vitamin_d: makeSpec("vitamin_d", "total", "weekly_averaged"),
  vitamin_e: makeSpec("vitamin_e", "supplement_or_fortified", "weekly_averaged"),
  vitamin_k: makeSpec("vitamin_k", "none", "weekly_averaged"),
  vitamin_c: makeSpec("vitamin_c", "total", "daily"),
  folate: makeSpec("folate", "supplement_or_fortified", "weekly_averaged"),
  calcium: makeSpec("calcium", "total", "weekly_averaged"),
  phosphorus: makeSpec("phosphorus", "total", "weekly_averaged"),
  iodine: makeSpec("iodine", "total", "weekly_averaged"),
  selenium: makeSpec("selenium", "total", "weekly_averaged"),
  copper: makeSpec("copper", "total", "weekly_averaged"),
};

type IntensityTable = Record<Tier2ExerciseIntensity, number>;

const makeIntensityTable = (
  light: number,
  moderate: number,
  heavy: number,
  veryHeavy: number,
): IntensityTable => ({
  light,
  moderate,
  heavy,
  very_heavy: veryHeavy,
});

const SODIUM_SPORT_TABLE: Readonly<Partial<Record<SportMicronutrientProfile, IntensityTable>>> = {
  endurance: makeIntensityTable(150, 350, 500, 650),
  explosive: makeIntensityTable(150, 300, 450, 600),
  resistance: makeIntensityTable(100, 200, 300, 400),
  mixed: makeIntensityTable(100, 250, 350, 500),
};

const WORK_SODIUM_TABLE: Readonly<Partial<Record<WorkDemandInput, number>>> = {
  heavy_physical: 350,
  moderate_active: 200,
  light_movement: 100,
  standing: 50,
  light_standing: 50,
};

const POTASSIUM_SPORT_TABLE: Readonly<Partial<Record<SportMicronutrientProfile, IntensityTable>>> = {
  endurance: makeIntensityTable(100, 200, 300, 400),
  explosive: makeIntensityTable(100, 150, 250, 350),
  resistance: makeIntensityTable(50, 100, 200, 250),
  mixed: makeIntensityTable(75, 150, 200, 300),
};

const WORK_POTASSIUM_TABLE: Readonly<Partial<Record<WorkDemandInput, number>>> = {
  heavy_physical: 150,
  moderate_active: 75,
};

const MAGNESIUM_SPORT_TABLE: Readonly<Partial<Record<SportMicronutrientProfile, IntensityTable>>> = {
  endurance: makeIntensityTable(1.04, 1.08, 1.12, 1.15),
  explosive: makeIntensityTable(1.04, 1.08, 1.12, 1.15),
  resistance: makeIntensityTable(1.03, 1.06, 1.1, 1.13),
  mixed: makeIntensityTable(1.03, 1.06, 1.1, 1.12),
};

const WORK_MAG_FACTOR_TABLE: Readonly<Partial<Record<WorkDemandInput, number>>> = {
  heavy_physical: 1.05,
  moderate_active: 1.02,
};

const IRON_SPORT_TABLE: Readonly<Partial<Record<SportMicronutrientProfile, IntensityTable>>> = {
  endurance: makeIntensityTable(1.04, 1.08, 1.12, 1.15),
  explosive: makeIntensityTable(1.02, 1.02, 1.06, 1.08),
  mixed: makeIntensityTable(1.02, 1.02, 1.04, 1.06),
};

const ZINC_SPORT_TABLE: Readonly<Partial<Record<SportMicronutrientProfile, IntensityTable>>> = {
  resistance: makeIntensityTable(1.03, 1.06, 1.1, 1.12),
  explosive: makeIntensityTable(1.03, 1.05, 1.09, 1.11),
  mixed: makeIntensityTable(1.02, 1.02, 1.06, 1.08),
};

const B_COMPLEX_HIGH_SPORT = makeIntensityTable(1.04, 1.08, 1.12, 1.15);
const B_COMPLEX_BASE_SPORT = makeIntensityTable(1.02, 1.04, 1.08, 1.1);
const B6_RESISTANCE_SPORT = makeIntensityTable(1.02, 1.05, 1.08, 1.12);
const B6_BASE_SPORT = makeIntensityTable(1.02, 1.04, 1.07, 1.1);

interface ResolvedLoadContext {
  profile: CorePhysiologyProfile;
  isFemale: boolean;
  age: number;
  isTeen: boolean;
  safeWeightKg: number;
  safeExertionMin: number;
  isPregnant: boolean;
  isLactating: boolean;
  isVegan: boolean;
  isPlantFocused: boolean;
  hasTrainingDay: boolean;
  isRestDay: boolean;
  effectiveSport: SportMicronutrientProfile;
  effectiveIntensity: Tier2ExerciseIntensity;
  effectiveWork: WorkDemandInput;
  moderateSweatLoad: boolean;
  highSweatLoad: boolean;
  veryHighSweatLoad: boolean;
  menstrualPhaseActive: boolean;
  reasonCtx: TargetShiftReasonFlags;
}

const isExertionalSport = (
  hasTrainingDay: boolean,
  sport: SportMicronutrientProfile,
): boolean => hasTrainingDay && sport !== "none" && sport !== "mobility";

const resolveLoadContext = (
  profile: CorePhysiologyProfile,
  avgDailyExertionMin: number,
  options: MicronutrientLoadOptions,
): ResolvedLoadContext => {
  const isFemale = profile.sex === "female";
  const rawAge = Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 28;
  const age = Math.max(14, rawAge);
  const safeWeightKg =
    Number.isFinite(profile.weightKg) && profile.weightKg > 0 ? profile.weightKg : 70;
  const safeExertionMin =
    typeof options.dailySweatMinutes === "number" &&
    Number.isFinite(options.dailySweatMinutes)
      ? Math.max(0, options.dailySweatMinutes)
      : Number.isFinite(avgDailyExertionMin) && avgDailyExertionMin >= 0
        ? avgDailyExertionMin
        : 0;

  const status = profile.physiologicalStatus;
  const isPregnant = isFemale && status === "pregnant";
  const isLactating = isFemale && status === "lactating";
  const proteinSources = profile.foodSources?.proteinSources;
  const isPlantProteinOnly =
    Array.isArray(proteinSources) &&
    proteinSources.length > 0 &&
    proteinSources.every((s) => s === "legumes" || s === "tofu");
  const isVegan =
    Boolean(options.veganOverride) ||
    profile.foodSources?.dietaryPattern === "vegan" ||
    profile.currentEatingHabit === "vegan_plant";
  const isPlantFocused =
    isVegan ||
    profile.foodSources?.dietaryPattern === "vegetarian" ||
    isPlantProteinOnly;

  const isRestDay = Boolean(options.isRestDay) || options.hasTrainingDay === false;
  const defaultHasTraining =
    options.sportProfile !== undefined && options.sportProfile !== "none"
      ? true
      : profile.doesExercise;
  const hasTrainingDay = !isRestDay && (options.hasTrainingDay ?? defaultHasTraining);

  const effectiveSport: SportMicronutrientProfile = !hasTrainingDay
    ? "none"
    : options.sportProfile ?? (profile.doesExercise ? profile.exerciseType : "none");
  const effectiveIntensity: Tier2ExerciseIntensity = hasTrainingDay
    ? options.workoutIntensity ?? profile.exerciseIntensity ?? "moderate"
    : "light";
  const effectiveWork: WorkDemandInput =
    options.workIntensity ?? profile.dailyWorkLevel ?? "desk";
  const menstrualPhaseActive = Boolean(options.menstrualPhaseActive);

  return {
    profile,
    isFemale,
    age,
    isTeen: age >= 14 && age <= 18,
    safeWeightKg,
    safeExertionMin,
    isPregnant,
    isLactating,
    isVegan,
    isPlantFocused,
    hasTrainingDay,
    isRestDay,
    effectiveSport,
    effectiveIntensity,
    effectiveWork,
    moderateSweatLoad: safeExertionMin >= 25 && safeExertionMin < 45,
    highSweatLoad: safeExertionMin >= 45,
    veryHighSweatLoad: safeExertionMin >= 75,
    menstrualPhaseActive,
    reasonCtx: {
      sportProfile: effectiveSport,
      sportLabel: options.sportLabel ?? null,
      workoutIntensity: effectiveIntensity,
      workIntensity: effectiveWork,
      hasTrainingDay,
      isRestDay,
      isPlantFocused,
      menstrualPhaseActive,
    },
  };
};

const lookupSportValue = (
  table: Readonly<Partial<Record<SportMicronutrientProfile, IntensityTable>>>,
  ctx: ResolvedLoadContext,
  fallbackValue: number,
): number => {
  if (!isExertionalSport(ctx.hasTrainingDay, ctx.effectiveSport)) {
    return fallbackValue;
  }
  const row = table[ctx.effectiveSport] ?? table.mixed;
  return row ? row[ctx.effectiveIntensity] : fallbackValue;
};

const pickDemographic = (
  ctx: ResolvedLoadContext,
  values: {
    pregTeen: number;
    pregAdult: number;
    lactTeen: number;
    lactAdult: number;
    femaleTeen: number;
    femaleAdult: number;
    maleTeen: number;
    maleAdult: number;
  },
): number => {
  if (ctx.isPregnant) return ctx.isTeen ? values.pregTeen : values.pregAdult;
  if (ctx.isLactating) return ctx.isTeen ? values.lactTeen : values.lactAdult;
  if (ctx.isFemale) return ctx.isTeen ? values.femaleTeen : values.femaleAdult;
  return ctx.isTeen ? values.maleTeen : values.maleAdult;
};

const pickByAgeBand = (
  ctx: ResolvedLoadContext,
  bands: {
    preg: [number, number, number];
    lact: [number, number, number];
    female: [number, number, number];
    male: [number, number, number];
  },
): number => {
  const idx = ctx.isTeen ? 0 : ctx.age <= 30 ? 1 : 2;
  if (ctx.isPregnant) return bands.preg[idx];
  if (ctx.isLactating) return bands.lact[idx];
  return ctx.isFemale ? bands.female[idx] : bands.male[idx];
};

const buildTarget = (
  spec: Omit<
    MicronutrientTarget,
    | "targetShiftReasonKey"
    | "targetShiftParams"
    | "isShiftedFromBaseline"
    | "shiftDelta"
    | "shiftPercent"
  >,
  reasonCtx: TargetShiftReasonFlags,
): MicronutrientTarget => ({
  ...spec,
  ...buildTargetShiftReasonWithContext({
    ...reasonCtx,
    nutrientId: spec.id,
    baseDri: spec.baseDri,
    adjustedTarget: spec.adjustedTarget,
    unit: spec.unit,
  }),
});

const computeElectrolytes = (ctx: ResolvedLoadContext) => {
  const baseWaterMl = Math.round(Math.max(1800, ctx.safeWeightKg * 35));
  const sweatWaterBufferMl = Math.round((ctx.safeExertionMin / 60) * 550);
  const pregnancyWaterBuffer = ctx.isPregnant ? 300 : ctx.isLactating ? 700 : 0;
  const recommendedHydrationMl =
    baseWaterMl + sweatWaterBufferMl + pregnancyWaterBuffer;

  const sodiumBase = 1500;
  const workoutSodiumAdd = lookupSportValue(SODIUM_SPORT_TABLE, ctx, 0);
  const workSodiumAdd = WORK_SODIUM_TABLE[ctx.effectiveWork] ?? 0;
  const sweatBufferNa = ctx.veryHighSweatLoad
    ? 650
    : ctx.highSweatLoad
      ? 500
      : ctx.moderateSweatLoad
        ? 250
        : 0;
  const sodiumTarget = Math.min(
    2300,
    sodiumBase + Math.max(workoutSodiumAdd + workSodiumAdd, sweatBufferNa),
  );

  const potassiumBase = pickDemographic(ctx, {
    pregTeen: 2600,
    pregAdult: 2900,
    lactTeen: 2500,
    lactAdult: 2800,
    femaleTeen: 2300,
    femaleAdult: 2600,
    maleTeen: 3000,
    maleAdult: 3400,
  });
  const workoutPotassiumAdd = lookupSportValue(POTASSIUM_SPORT_TABLE, ctx, 0);
  const workPotassiumAdd = WORK_POTASSIUM_TABLE[ctx.effectiveWork] ?? 0;
  const sweatBufferK = ctx.veryHighSweatLoad ? 350 : ctx.highSweatLoad ? 300 : 0;
  const potassiumTarget =
    potassiumBase +
    Math.min(600, Math.max(workoutPotassiumAdd + workPotassiumAdd, sweatBufferK));

  const magnesiumBase = pickByAgeBand(ctx, {
    preg: [400, 350, 360],
    lact: [360, 310, 320],
    female: [360, 310, 320],
    male: [410, 400, 420],
  });
  const magnesiumEar = pickByAgeBand(ctx, {
    preg: [335, 290, 300],
    lact: [300, 255, 265],
    female: [300, 255, 265],
    male: [340, 330, 350],
  });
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

const computeIronAndZinc = (ctx: ResolvedLoadContext) => {
  const ironBase = pickDemographic(ctx, {
    pregTeen: 27,
    pregAdult: 27,
    lactTeen: 10,
    lactAdult: 9,
    femaleTeen: 15,
    femaleAdult: ctx.age >= 51 ? 8 : 18,
    maleTeen: 11,
    maleAdult: 8,
  });
  const ironEar = pickDemographic(ctx, {
    pregTeen: 22,
    pregAdult: 22,
    lactTeen: 7.0,
    lactAdult: 6.5,
    femaleTeen: 7.9,
    femaleAdult: ctx.age >= 51 ? 6.0 : 8.1,
    maleTeen: 7.7,
    maleAdult: 6.0,
  });
  let enduranceIronFactor = ctx.hasTrainingDay
    ? (IRON_SPORT_TABLE[ctx.effectiveSport]?.[ctx.effectiveIntensity] ?? 1.0)
    : 1.0;
  if (
    ctx.highSweatLoad &&
    ctx.effectiveSport === "endurance" &&
    enduranceIronFactor < 1.12
  ) {
    enduranceIronFactor = 1.12;
  }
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
  const ironTarget = Math.min(ironUl, rawIronTarget);

  const zincBase = pickDemographic(ctx, {
    pregTeen: 12,
    pregAdult: 11,
    lactTeen: 13,
    lactAdult: 12,
    femaleTeen: 9,
    femaleAdult: 8,
    maleTeen: 11,
    maleAdult: 11,
  });
  const zincEar = pickDemographic(ctx, {
    pregTeen: 10.5,
    pregAdult: 9.5,
    lactTeen: 10.9,
    lactAdult: 10.4,
    femaleTeen: 7.3,
    femaleAdult: 6.8,
    maleTeen: 8.5,
    maleAdult: 9.4,
  });
  const zincUl = ctx.isTeen ? 34 : 40;
  const sportZincFactor = lookupSportValue(ZINC_SPORT_TABLE, ctx, 1.0);
  const plantZincMultiplier = ctx.isPlantFocused ? 1.5 : 1.0;
  const rawZincTarget = roundTo(
    zincBase * plantZincMultiplier * sportZincFactor,
    1,
  );
  const zincUlCapped = rawZincTarget > zincUl;
  const zincTarget = Math.min(zincUl, rawZincTarget);

  return {
    ironBase,
    ironEar,
    ironUl,
    ironUlCapped,
    ironTarget,
    plantIronMultiplier,
    zincBase,
    zincEar,
    zincUl,
    zincUlCapped,
    zincTarget,
    plantZincMultiplier,
  };
};

const computeBComplex = (ctx: ResolvedLoadContext) => {
  const b1Base =
    ctx.isPregnant || ctx.isLactating
      ? 1.4
      : ctx.isFemale
        ? ctx.isTeen
          ? 1.0
          : 1.1
        : 1.2;
  const b1Ear =
    ctx.isPregnant || ctx.isLactating ? 1.2 : ctx.isFemale ? 0.9 : 1.0;

  const b2Base = ctx.isPregnant
    ? 1.4
    : ctx.isLactating
      ? 1.6
      : ctx.isFemale
        ? ctx.isTeen
          ? 1.0
          : 1.1
        : 1.3;
  const b2Ear = ctx.isPregnant
    ? 1.2
    : ctx.isLactating
      ? 1.3
      : ctx.isFemale
        ? 0.9
        : 1.1;

  const b3Base = ctx.isPregnant
    ? 18
    : ctx.isLactating
      ? 17
      : ctx.isFemale
        ? 14
        : 16;
  const b3Ear = ctx.isPregnant ? 14 : ctx.isLactating ? 13 : ctx.isFemale ? 11 : 12;
  const b3Ul = ctx.isTeen ? 30 : 35;
  const b5Base = ctx.isPregnant ? 6 : ctx.isLactating ? 7 : 5;

  const b6Base = ctx.isPregnant
    ? 1.9
    : ctx.isLactating
      ? 2.0
      : ctx.isTeen
        ? ctx.isFemale
          ? 1.2
          : 1.3
        : ctx.age >= 51
          ? ctx.isFemale
            ? 1.5
            : 1.7
          : 1.3;
  const b6Ear = ctx.isPregnant
    ? 1.6
    : ctx.isLactating
      ? 1.7
      : ctx.isTeen
        ? ctx.isFemale
          ? 1.0
          : 1.1
        : ctx.age >= 51
          ? ctx.isFemale
            ? 1.3
            : 1.4
          : 1.1;
  const b6Ul = ctx.isTeen ? 80 : 100;

  const b12Base = ctx.isPregnant ? 2.6 : ctx.isLactating ? 2.8 : 2.4;
  const b12Ear = ctx.isPregnant ? 2.2 : ctx.isLactating ? 2.4 : 2.0;

  const isHighDemandSport =
    ctx.effectiveSport === "endurance" || ctx.effectiveSport === "explosive";
  const bWorkoutMult = isExertionalSport(ctx.hasTrainingDay, ctx.effectiveSport)
    ? (isHighDemandSport ? B_COMPLEX_HIGH_SPORT : B_COMPLEX_BASE_SPORT)[
        ctx.effectiveIntensity
      ]
    : 1.0;
  const bExertionMult = Math.min(
    1.2,
    bWorkoutMult + (ctx.effectiveWork === "heavy_physical" ? 0.04 : 0),
  );

  const b6WorkoutMult = isExertionalSport(ctx.hasTrainingDay, ctx.effectiveSport)
    ? (ctx.effectiveSport === "resistance" ? B6_RESISTANCE_SPORT : B6_BASE_SPORT)[
        ctx.effectiveIntensity
      ]
    : 1.0;

  const isHeavyHighDemand =
    ctx.hasTrainingDay &&
    (ctx.effectiveIntensity === "heavy" || ctx.effectiveIntensity === "very_heavy") &&
    isHighDemandSport;
  const b3Adjusted = roundTo(
    b3Base * (isHeavyHighDemand || ctx.veryHighSweatLoad ? 1.1 : 1.0),
    1,
  );

  return {
    b1Base,
    b1Ear,
    b2Base,
    b2Ear,
    b3Base,
    b3Ear,
    b3Ul,
    b3Adjusted,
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

const buildPrimaryTargets = (
  ctx: ResolvedLoadContext,
  electrolytes: ReturnType<typeof computeElectrolytes>,
  trace: ReturnType<typeof computeIronAndZinc>,
  bComplex: ReturnType<typeof computeBComplex>,
): MicronutrientTarget[] => {
  const nonExertionalCtx: TargetShiftReasonFlags = {
    ...ctx.reasonCtx,
    isNonExertional: true,
  };
  const b1Adjusted = roundTo(bComplex.b1Base * bComplex.bExertionMult, 2);
  const b2Adjusted = roundTo(bComplex.b2Base * bComplex.bExertionMult, 2);

  return [
    buildTarget(
      {
        id: "sodium",
        kind: "mineral",
        category: "primary_exertion",
        nameKey: "nutritionSystem.micros.items.sodium",
        unit: "mg",
        driType: "AI",
        baseDri: electrolytes.sodiumBase,
        adjustedTarget: electrolytes.sodiumTarget,
        ul: 2300,
        ear: null,
        ulScope: "cdrr",
        cadence: "daily",
        exertionUpliftNoteKey: "nutritionSystem.micros.notes.sodiumSweat",
      },
      ctx.reasonCtx,
    ),
    buildTarget(
      {
        id: "potassium",
        kind: "mineral",
        category: "primary_exertion",
        nameKey: "nutritionSystem.micros.items.potassium",
        unit: "mg",
        driType: "AI",
        baseDri: electrolytes.potassiumBase,
        adjustedTarget: electrolytes.potassiumTarget,
        ul: null,
        ear: null,
        ulScope: "none",
        cadence: "daily",
        exertionUpliftNoteKey: "nutritionSystem.micros.notes.potassiumBalance",
      },
      ctx.reasonCtx,
    ),
    buildTarget(
      {
        id: "magnesium",
        kind: "mineral",
        category: "primary_exertion",
        nameKey: "nutritionSystem.micros.items.magnesium",
        unit: "mg",
        driType: "RDA",
        baseDri: electrolytes.magnesiumBase,
        adjustedTarget: electrolytes.magnesiumTarget,
        ul: 350,
        ear: electrolytes.magnesiumEar,
        ulScope: "supplement_or_fortified",
        cadence: "daily",
        exertionUpliftNoteKey: "nutritionSystem.micros.notes.magnesiumWater",
      },
      ctx.reasonCtx,
    ),
    buildTarget(
      {
        id: "iron",
        kind: "mineral",
        category: "primary_exertion",
        nameKey: "nutritionSystem.micros.items.iron",
        unit: "mg",
        driType: "RDA",
        baseDri: trace.ironBase,
        adjustedTarget: trace.ironTarget,
        ul: trace.ironUl,
        ear: trace.ironEar,
        ulScope: "total",
        cadence: "weekly_averaged",
        exertionUpliftNoteKey: "nutritionSystem.micros.notes.ironOxygen",
        bioavailabilityNoteKey: "nutritionSystem.micros.notes.ironVitaminC",
      },
      ctx.reasonCtx,
    ),
    buildTarget(
      {
        id: "zinc",
        kind: "mineral",
        category: "primary_exertion",
        nameKey: "nutritionSystem.micros.items.zinc",
        unit: "mg",
        driType: "RDA",
        baseDri: trace.zincBase,
        adjustedTarget: trace.zincTarget,
        ul: trace.zincUl,
        ear: trace.zincEar,
        ulScope: "total",
        cadence: "weekly_averaged",
        exertionUpliftNoteKey: "nutritionSystem.micros.notes.zincRecovery",
        bioavailabilityNoteKey: ctx.isPlantFocused
          ? "nutritionSystem.micros.notes.zincPhytate"
          : undefined,
      },
      ctx.reasonCtx,
    ),
    buildTarget(
      {
        id: "vitamin_b1",
        kind: "vitamin",
        category: "primary_exertion",
        nameKey: "nutritionSystem.micros.items.b1",
        unit: "mg",
        driType: "RDA",
        baseDri: bComplex.b1Base,
        adjustedTarget: b1Adjusted,
        ul: null,
        ear: bComplex.b1Ear,
        ulScope: "none",
        cadence: "daily",
        exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
      },
      ctx.reasonCtx,
    ),
    buildTarget(
      {
        id: "vitamin_b2",
        kind: "vitamin",
        category: "primary_exertion",
        nameKey: "nutritionSystem.micros.items.b2",
        unit: "mg",
        driType: "RDA",
        baseDri: bComplex.b2Base,
        adjustedTarget: b2Adjusted,
        ul: null,
        ear: bComplex.b2Ear,
        ulScope: "none",
        cadence: "daily",
        exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
      },
      ctx.reasonCtx,
    ),
    buildTarget(
      {
        id: "vitamin_b3",
        kind: "vitamin",
        category: "primary_exertion",
        nameKey: "nutritionSystem.micros.items.b3",
        unit: "mg",
        driType: "RDA",
        baseDri: bComplex.b3Base,
        adjustedTarget: bComplex.b3Adjusted,
        ul: bComplex.b3Ul,
        ear: bComplex.b3Ear,
        ulScope: "supplement_or_fortified",
        cadence: "daily",
        exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
      },
      ctx.reasonCtx,
    ),
    buildTarget(
      {
        id: "vitamin_b5",
        kind: "vitamin",
        category: "primary_exertion",
        nameKey: "nutritionSystem.micros.items.b5",
        unit: "mg",
        driType: "AI",
        baseDri: bComplex.b5Base,
        adjustedTarget: bComplex.b5Base,
        ul: null,
        ear: null,
        ulScope: "none",
        cadence: "daily",
        exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
      },
      nonExertionalCtx,
    ),
    buildTarget(
      {
        id: "vitamin_b6",
        kind: "vitamin",
        category: "primary_exertion",
        nameKey: "nutritionSystem.micros.items.b6",
        unit: "mg",
        driType: "RDA",
        baseDri: bComplex.b6Base,
        adjustedTarget: bComplex.b6Adjusted,
        ul: bComplex.b6Ul,
        ear: bComplex.b6Ear,
        ulScope: "total",
        cadence: "daily",
        exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
      },
      ctx.reasonCtx,
    ),
    buildTarget(
      {
        id: "vitamin_b12",
        kind: "vitamin",
        category: "primary_exertion",
        nameKey: "nutritionSystem.micros.items.b12",
        unit: "mcg",
        driType: "RDA",
        baseDri: bComplex.b12Base,
        adjustedTarget: bComplex.b12Base,
        ul: null,
        ear: bComplex.b12Ear,
        ulScope: "none",
        cadence: "weekly_averaged",
        bioavailabilityNoteKey: ctx.isVegan
          ? "nutritionSystem.micros.notes.b12Vegan"
          : undefined,
      },
      nonExertionalCtx,
    ),
  ];
};

const STABLE_NOTICE = "nutritionSystem.micros.notes.nonExertionalStable";

const buildSecondaryTargets = (ctx: ResolvedLoadContext): MicronutrientTarget[] => {
  const reasonCtx: TargetShiftReasonFlags = {
    ...ctx.reasonCtx,
    isNonExertional: true,
  };
  const makeRef = (
    id: string,
    kind: "vitamin" | "mineral",
    nameKey: string,
    unit: "mg" | "mcg",
    driType: "RDA" | "AI",
    baseDri: number,
    ear: number | null,
    ul: number | null,
    ulScope: MicronutrientUlScope,
    cadence: MicronutrientCadence,
    extra: Partial<
      Pick<MicronutrientTarget, "bioavailabilityNoteKey" | "nonExertionalNoticeKey">
    > = {},
  ): MicronutrientTarget =>
    buildTarget(
      {
        id,
        kind,
        category: "secondary_reference",
        nameKey,
        unit,
        driType,
        baseDri,
        adjustedTarget: baseDri,
        ul,
        ear,
        ulScope,
        cadence,
        nonExertionalNoticeKey: extra.nonExertionalNoticeKey ?? STABLE_NOTICE,
        ...(extra.bioavailabilityNoteKey
          ? { bioavailabilityNoteKey: extra.bioavailabilityNoteKey }
          : {}),
      },
      reasonCtx,
    );

  const vitABase = pickDemographic(ctx, {
    pregTeen: 750,
    pregAdult: 770,
    lactTeen: 1200,
    lactAdult: 1300,
    femaleTeen: 700,
    femaleAdult: 700,
    maleTeen: 900,
    maleAdult: 900,
  });
  const vitAEar = pickDemographic(ctx, {
    pregTeen: 530,
    pregAdult: 550,
    lactTeen: 885,
    lactAdult: 900,
    femaleTeen: 485,
    femaleAdult: 500,
    maleTeen: 630,
    maleAdult: 625,
  });
  const vitDBase = ctx.age >= 71 ? 20 : 15;
  const vitEBase = ctx.isLactating ? 19 : 15;
  const vitEEar = ctx.isLactating ? 16 : 12;
  const vitKBase = ctx.isTeen ? 75 : ctx.isFemale ? 90 : 120;
  const vitCBase = pickDemographic(ctx, {
    pregTeen: 80,
    pregAdult: 85,
    lactTeen: 115,
    lactAdult: 120,
    femaleTeen: 65,
    femaleAdult: 75,
    maleTeen: 75,
    maleAdult: 90,
  });
  const vitCEar = pickDemographic(ctx, {
    pregTeen: 66,
    pregAdult: 70,
    lactTeen: 96,
    lactAdult: 100,
    femaleTeen: 56,
    femaleAdult: 60,
    maleTeen: 63,
    maleAdult: 75,
  });
  const folateBase = ctx.isPregnant ? 600 : ctx.isLactating ? 500 : 400;
  const folateEar = ctx.isPregnant ? 520 : ctx.isLactating ? 450 : 320;
  const higherCalcium = (ctx.age >= 51 && ctx.isFemale) || ctx.age >= 71;
  const calciumBase = ctx.isTeen ? 1300 : higherCalcium ? 1200 : 1000;
  const calciumEar = ctx.isTeen ? 1100 : higherCalcium ? 1000 : 800;
  const calciumUl = ctx.isTeen ? 3000 : ctx.age >= 51 ? 2000 : 2500;
  const phosphorusBase = ctx.isTeen ? 1250 : 700;
  const phosphorusEar = ctx.isTeen ? 1055 : 580;
  const phosphorusUl = ctx.age >= 71 || ctx.isPregnant ? 3000 : 4000;
  const iodineBase = ctx.isPregnant ? 220 : ctx.isLactating ? 290 : 150;
  const iodineEar = ctx.isPregnant ? 160 : ctx.isLactating ? 209 : 95;
  const seleniumBase = ctx.isPregnant ? 60 : ctx.isLactating ? 70 : 55;
  const seleniumEar = ctx.isPregnant ? 49 : ctx.isLactating ? 59 : 45;
  const copperBase = ctx.isPregnant
    ? 1000
    : ctx.isLactating
      ? 1300
      : ctx.isTeen
        ? 890
        : 900;
  const copperEar = ctx.isPregnant
    ? 800
    : ctx.isLactating
      ? 1000
      : ctx.isTeen
        ? 685
        : 700;

  return [
    makeRef(
      "vitamin_a",
      "vitamin",
      "nutritionSystem.micros.items.vitA",
      "mcg",
      "RDA",
      vitABase,
      vitAEar,
      ctx.isTeen ? 2800 : 3000,
      "preformed_retinol",
      "weekly_averaged",
    ),
    makeRef(
      "vitamin_d",
      "vitamin",
      "nutritionSystem.micros.items.vitD",
      "mcg",
      "RDA",
      vitDBase,
      10,
      100,
      "total",
      "weekly_averaged",
      {
        nonExertionalNoticeKey:
          ctx.profile.sunExposure === "minimal"
            ? "nutritionSystem.micros.notes.vitDSunLow"
            : STABLE_NOTICE,
      },
    ),
    makeRef(
      "vitamin_e",
      "vitamin",
      "nutritionSystem.micros.items.vitE",
      "mg",
      "RDA",
      vitEBase,
      vitEEar,
      ctx.isTeen ? 800 : 1000,
      "supplement_or_fortified",
      "weekly_averaged",
    ),
    makeRef(
      "vitamin_k",
      "vitamin",
      "nutritionSystem.micros.items.vitK",
      "mcg",
      "AI",
      vitKBase,
      null,
      null,
      "none",
      "weekly_averaged",
    ),
    makeRef(
      "vitamin_c",
      "vitamin",
      "nutritionSystem.micros.items.vitC",
      "mg",
      "RDA",
      vitCBase,
      vitCEar,
      ctx.isTeen ? 1800 : 2000,
      "total",
      "daily",
      { bioavailabilityNoteKey: "nutritionSystem.micros.notes.ironVitaminC" },
    ),
    makeRef(
      "folate",
      "vitamin",
      "nutritionSystem.micros.items.folate",
      "mcg",
      "RDA",
      folateBase,
      folateEar,
      ctx.isTeen ? 800 : 1000,
      "supplement_or_fortified",
      "weekly_averaged",
    ),
    makeRef(
      "calcium",
      "mineral",
      "nutritionSystem.micros.items.calcium",
      "mg",
      "RDA",
      calciumBase,
      calciumEar,
      calciumUl,
      "total",
      "weekly_averaged",
      { bioavailabilityNoteKey: "nutritionSystem.micros.notes.calciumIronTiming" },
    ),
    makeRef(
      "phosphorus",
      "mineral",
      "nutritionSystem.micros.items.phosphorus",
      "mg",
      "RDA",
      phosphorusBase,
      phosphorusEar,
      phosphorusUl,
      "total",
      "weekly_averaged",
    ),
    makeRef(
      "iodine",
      "mineral",
      "nutritionSystem.micros.items.iodine",
      "mcg",
      "RDA",
      iodineBase,
      iodineEar,
      ctx.isTeen ? 900 : 1100,
      "total",
      "weekly_averaged",
    ),
    makeRef(
      "selenium",
      "mineral",
      "nutritionSystem.micros.items.selenium",
      "mcg",
      "RDA",
      seleniumBase,
      seleniumEar,
      400,
      "total",
      "weekly_averaged",
    ),
    makeRef(
      "copper",
      "mineral",
      "nutritionSystem.micros.items.copper",
      "mcg",
      "RDA",
      copperBase,
      copperEar,
      ctx.isTeen ? 8000 : 10000,
      "total",
      "weekly_averaged",
    ),
  ];
};

export const computeMicronutrientsForLoad = (
  profile: CorePhysiologyProfile,
  avgDailyExertionMin: number,
  veganOverrideOrOptions: boolean | MicronutrientLoadOptions = false,
): MicronutrientsResult => {
  const options: MicronutrientLoadOptions =
    typeof veganOverrideOrOptions === "boolean"
      ? { veganOverride: veganOverrideOrOptions }
      : veganOverrideOrOptions;

  const ctx = resolveLoadContext(profile, avgDailyExertionMin, options);
  const electrolytes = computeElectrolytes(ctx);
  const trace = computeIronAndZinc(ctx);
  const bComplex = computeBComplex(ctx);

  return {
    primaryExertion: buildPrimaryTargets(ctx, electrolytes, trace, bComplex),
    secondaryReference: buildSecondaryTargets(ctx),
    recommendedHydrationMl: electrolytes.recommendedHydrationMl,
    hydrationIncludesSweatBuffer: electrolytes.sweatWaterBufferMl > 0,
    plantIronBioavailabilityActive: ctx.isPlantFocused,
    plantZincBioavailabilityActive: ctx.isPlantFocused,
    plantIronMultiplier: trace.plantIronMultiplier,
    plantZincMultiplier: trace.plantZincMultiplier,
    ironUlCapped: trace.ironUlCapped,
    zincUlCapped: trace.zincUlCapped,
    drisVersion: DRIS_VERSION,
    sunExposureLowNotice: profile.sunExposure === "minimal",
    clinicalLabReferenceNoticeKey: "nutritionSystem.micros.clinicalLabNotice",
  };
};

export const computeMicronutrients = (
  profile: CorePhysiologyProfile,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
): MicronutrientsResult => {
  let menstrualPhaseActive = false;
  const weeklyActivityMinutes = DAYS_OF_WEEK.reduce((sum, day) => {
    const entry = weeklySchedule[day];
    if (!entry) return sum;
    const tier = resolveEffectiveExertionTier(entry);
    const tierDefaults = EXERTION_TIER_DEFAULTS[tier];
    const adherence = entry.executionLog?.adherenceStatus ?? "as_planned";

    if (
      entry.executionLog?.menstrualCyclePhase === "menstrual" ||
      entry.executionLog?.stateTags?.includes("menstrual_shift")
    ) {
      menstrualPhaseActive = true;
    }

    const walkMin =
      typeof entry.mandatoryWalkingMinutes === "number" &&
      entry.mandatoryWalkingMinutes >= 0
        ? entry.mandatoryWalkingMinutes
        : tierDefaults.defaultWalkMin;
    const rawTrainMin =
      adherence === "missed" || (tier !== "moderate" && tier !== "high")
        ? 0
        : typeof entry.trainingDurationMinutes === "number" &&
            entry.trainingDurationMinutes > 0
          ? entry.trainingDurationMinutes
          : tierDefaults.defaultTrainMin;
    const trainMin =
      adherence === "adjusted" ? Math.round(rawTrainMin * 0.78) : rawTrainMin;

    return sum + walkMin + trainMin;
  }, 0);

  return computeMicronutrientsForLoad(profile, weeklyActivityMinutes / 7, {
    menstrualPhaseActive,
  });
};
