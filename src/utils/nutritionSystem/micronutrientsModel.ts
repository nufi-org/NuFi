import type {
  CorePhysiologyProfile,
  DayOfWeek,
  DayScheduleEntry,
  MicronutrientCadence,
  MicronutrientTarget,
  MicronutrientUlScope,
  MicronutrientsResult,
  StandardActivityLevel,
  Tier2DailyWorkLevel,
  Tier2ExerciseIntensity,
  WorkMovementLevel,
} from "@/src/types/nutritionSystem";
import {
  DAYS_OF_WEEK,
  EXERTION_TIER_DEFAULTS,
  resolveEffectiveExertionTier,
} from "./energyExpenditure";
import { DRIS_VERSION } from "./semanticParser";

const roundTo = (value: number, decimals = 1): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

export type SportMicronutrientProfile =
  | "none"
  | "endurance"
  | "resistance"
  | "explosive"
  | "mixed"
  | "mobility";

export interface MicronutrientLoadOptions {
  veganOverride?: boolean;
  sportProfile?: SportMicronutrientProfile;
  sportLabel?: string | null;
  workoutIntensity?: Tier2ExerciseIntensity | null;
  workIntensity?:
    | StandardActivityLevel
    | Tier2DailyWorkLevel
    | WorkMovementLevel
    | null;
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

/**
 * Authoritative NASEM/IOM Physiological Cadence & UL Scope Specs:
 * - "daily": Electrolytes & water-soluble B-vitamins (except B12) + Vitamin C whose renal/sweat
 *   turnover fluctuates rapidly day-to-day.
 * - "weekly_averaged": Fat-soluble vitamins (A, D, E, K), B12, Folate, and trace/macro minerals
 *   whose hepatic/bone/tissue stores or normal dietary variance reflect 7-day rolling balance.
 */
export const MICRONUTRIENT_SCIENTIFIC_SPECS: Record<
  string,
  MicronutrientScientificSpec
> = {
  sodium: {
    id: "sodium",
    ulScope: "cdrr",
    cadence: "daily",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.sodium",
  },
  potassium: {
    id: "potassium",
    ulScope: "none",
    cadence: "daily",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.potassium",
  },
  magnesium: {
    id: "magnesium",
    ulScope: "supplement_or_fortified",
    cadence: "daily",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.magnesium",
  },
  iron: {
    id: "iron",
    ulScope: "total",
    cadence: "weekly_averaged",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.iron",
  },
  zinc: {
    id: "zinc",
    ulScope: "total",
    cadence: "weekly_averaged",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.zinc",
  },
  vitamin_b1: {
    id: "vitamin_b1",
    ulScope: "none",
    cadence: "daily",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.vitamin_b1",
  },
  vitamin_b2: {
    id: "vitamin_b2",
    ulScope: "none",
    cadence: "daily",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.vitamin_b2",
  },
  vitamin_b3: {
    id: "vitamin_b3",
    ulScope: "supplement_or_fortified",
    cadence: "daily",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.vitamin_b3",
  },
  vitamin_b5: {
    id: "vitamin_b5",
    ulScope: "none",
    cadence: "daily",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.vitamin_b5",
  },
  vitamin_b6: {
    id: "vitamin_b6",
    ulScope: "total",
    cadence: "daily",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.vitamin_b6",
  },
  vitamin_b12: {
    id: "vitamin_b12",
    ulScope: "none",
    cadence: "weekly_averaged",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.vitamin_b12",
  },
  vitamin_a: {
    id: "vitamin_a",
    ulScope: "preformed_retinol",
    cadence: "weekly_averaged",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.vitamin_a",
  },
  vitamin_d: {
    id: "vitamin_d",
    ulScope: "total",
    cadence: "weekly_averaged",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.vitamin_d",
  },
  vitamin_e: {
    id: "vitamin_e",
    ulScope: "supplement_or_fortified",
    cadence: "weekly_averaged",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.vitamin_e",
  },
  vitamin_k: {
    id: "vitamin_k",
    ulScope: "none",
    cadence: "weekly_averaged",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.vitamin_k",
  },
  vitamin_c: {
    id: "vitamin_c",
    ulScope: "total",
    cadence: "daily",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.vitamin_c",
  },
  folate: {
    id: "folate",
    ulScope: "supplement_or_fortified",
    cadence: "weekly_averaged",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.folate",
  },
  calcium: {
    id: "calcium",
    ulScope: "total",
    cadence: "weekly_averaged",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.calcium",
  },
  phosphorus: {
    id: "phosphorus",
    ulScope: "total",
    cadence: "weekly_averaged",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.phosphorus",
  },
  iodine: {
    id: "iodine",
    ulScope: "total",
    cadence: "weekly_averaged",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.iodine",
  },
  selenium: {
    id: "selenium",
    ulScope: "total",
    cadence: "weekly_averaged",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.selenium",
  },
  copper: {
    id: "copper",
    ulScope: "total",
    cadence: "weekly_averaged",
    foodSourcesKey: "nutritionSystem.micros.hub.sources.copper",
  },
};

/**
 * Resolves a clear, human-readable reason for why a micronutrient target either
 * shifted from its DRI baseline (e.g. workout sweat, sport-specific muscular demand,
 * heavy physical labor, plant bioavailability) or remained at baseline DRI.
 */
export const buildTargetShiftReason = (
  nutrientId: string,
  baseDri: number,
  adjustedTarget: number,
  unit: string,
  ctx: {
    sportProfile: SportMicronutrientProfile;
    sportLabel: string | null;
    workoutIntensity: Tier2ExerciseIntensity;
    workIntensity:
      | StandardActivityLevel
      | Tier2DailyWorkLevel
      | WorkMovementLevel;
    hasTrainingDay: boolean;
    isRestDay: boolean;
    isPlantFocused: boolean;
    menstrualPhaseActive: boolean;
    isNonExertional?: boolean;
  },
): {
  targetShiftReasonKey: string;
  targetShiftParams: Record<string, string | number>;
  isShiftedFromBaseline: boolean;
  shiftDelta: number;
  shiftPercent: number;
} => {
  const isShifted = adjustedTarget !== baseDri;
  const shiftDelta = isShifted ? roundTo(adjustedTarget - baseDri, 1) : 0;
  const shiftPercent = isShifted
    ? Math.round(((adjustedTarget - baseDri) / baseDri) * 100)
    : 0;
  const deltaStr = shiftDelta > 0 ? `+${shiftDelta}` : `${shiftDelta}`;
  const pctStr = shiftPercent > 0 ? `+${shiftPercent}%` : `${shiftPercent}%`;

  const sportParam = ctx.sportLabel?.trim() || ctx.sportProfile;
  const intensityParam = ctx.workoutIntensity;
  const workParam = ctx.workIntensity;

  const baseParams: Record<string, string | number> = {
    delta: deltaStr,
    percent: pctStr,
    unit,
    sport: sportParam,
    intensity: intensityParam,
    work: workParam,
  };

  if (!isShifted) {
    if (ctx.isRestDay || !ctx.hasTrainingDay) {
      return {
        targetShiftReasonKey: "nutritionSystem.micros.hub.reasons.restDay",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: false,
        shiftDelta: 0,
        shiftPercent: 0,
      };
    }
    if (ctx.sportProfile === "mobility") {
      return {
        targetShiftReasonKey: "nutritionSystem.micros.hub.reasons.mobilitySession",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: false,
        shiftDelta: 0,
        shiftPercent: 0,
      };
    }
    if (ctx.isNonExertional) {
      return {
        targetShiftReasonKey: "nutritionSystem.micros.hub.reasons.nonExertional",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: false,
        shiftDelta: 0,
        shiftPercent: 0,
      };
    }
    return {
      targetShiftReasonKey: "nutritionSystem.micros.hub.reasons.baseline",
      targetShiftParams: baseParams,
      isShiftedFromBaseline: false,
      shiftDelta: 0,
      shiftPercent: 0,
    };
  }

  // Shifted cases:
  if (nutrientId === "iron") {
    if (
      ctx.isPlantFocused &&
      ctx.hasTrainingDay &&
      ctx.sportProfile === "endurance"
    ) {
      return {
        targetShiftReasonKey:
          "nutritionSystem.micros.hub.reasons.plantAndEnduranceIron",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: true,
        shiftDelta,
        shiftPercent,
      };
    }
    if (ctx.isPlantFocused) {
      return {
        targetShiftReasonKey:
          "nutritionSystem.micros.hub.reasons.plantBioavailability",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: true,
        shiftDelta,
        shiftPercent,
      };
    }
    if (ctx.menstrualPhaseActive) {
      return {
        targetShiftReasonKey:
          "nutritionSystem.micros.hub.reasons.menstrualShift",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: true,
        shiftDelta,
        shiftPercent,
      };
    }
    if (ctx.sportProfile === "endurance") {
      return {
        targetShiftReasonKey:
          "nutritionSystem.micros.hub.reasons.sportEndurance",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: true,
        shiftDelta,
        shiftPercent,
      };
    }
    return {
      targetShiftReasonKey: "nutritionSystem.micros.hub.reasons.sportMixed",
      targetShiftParams: baseParams,
      isShiftedFromBaseline: true,
      shiftDelta,
      shiftPercent,
    };
  }

  if (nutrientId === "zinc") {
    if (
      ctx.isPlantFocused &&
      ctx.hasTrainingDay &&
      (ctx.sportProfile === "resistance" || ctx.sportProfile === "explosive")
    ) {
      return {
        targetShiftReasonKey:
          "nutritionSystem.micros.hub.reasons.plantAndResistanceZinc",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: true,
        shiftDelta,
        shiftPercent,
      };
    }
    if (ctx.isPlantFocused) {
      return {
        targetShiftReasonKey:
          "nutritionSystem.micros.hub.reasons.plantBioavailability",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: true,
        shiftDelta,
        shiftPercent,
      };
    }
    if (ctx.sportProfile === "resistance") {
      return {
        targetShiftReasonKey:
          "nutritionSystem.micros.hub.reasons.sportResistance",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: true,
        shiftDelta,
        shiftPercent,
      };
    }
    if (ctx.sportProfile === "explosive") {
      return {
        targetShiftReasonKey:
          "nutritionSystem.micros.hub.reasons.sportExplosive",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: true,
        shiftDelta,
        shiftPercent,
      };
    }
    return {
      targetShiftReasonKey: "nutritionSystem.micros.hub.reasons.sportMixed",
      targetShiftParams: baseParams,
      isShiftedFromBaseline: true,
      shiftDelta,
      shiftPercent,
    };
  }

  const isPhysicalWork =
    ctx.workIntensity === "heavy_physical" ||
    ctx.workIntensity === "moderate_active";
  const hasSportUplift =
    ctx.hasTrainingDay &&
    ctx.sportProfile !== "none" &&
    ctx.sportProfile !== "mobility";

  if (isPhysicalWork && hasSportUplift) {
    return {
      targetShiftReasonKey:
        "nutritionSystem.micros.hub.reasons.stackedSportAndWork",
      targetShiftParams: baseParams,
      isShiftedFromBaseline: true,
      shiftDelta,
      shiftPercent,
    };
  }

  if (hasSportUplift) {
    if (ctx.sportProfile === "endurance") {
      return {
        targetShiftReasonKey:
          "nutritionSystem.micros.hub.reasons.sportEndurance",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: true,
        shiftDelta,
        shiftPercent,
      };
    }
    if (ctx.sportProfile === "resistance") {
      return {
        targetShiftReasonKey:
          "nutritionSystem.micros.hub.reasons.sportResistance",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: true,
        shiftDelta,
        shiftPercent,
      };
    }
    if (ctx.sportProfile === "explosive") {
      return {
        targetShiftReasonKey:
          "nutritionSystem.micros.hub.reasons.sportExplosive",
        targetShiftParams: baseParams,
        isShiftedFromBaseline: true,
        shiftDelta,
        shiftPercent,
      };
    }
    return {
      targetShiftReasonKey: "nutritionSystem.micros.hub.reasons.sportMixed",
      targetShiftParams: baseParams,
      isShiftedFromBaseline: true,
      shiftDelta,
      shiftPercent,
    };
  }

  if (isPhysicalWork) {
    return {
      targetShiftReasonKey: "nutritionSystem.micros.hub.reasons.heavyWork",
      targetShiftParams: baseParams,
      isShiftedFromBaseline: true,
      shiftDelta,
      shiftPercent,
    };
  }

  return {
    targetShiftReasonKey: "nutritionSystem.micros.hub.reasons.baseline",
    targetShiftParams: baseParams,
    isShiftedFromBaseline: true,
    shiftDelta,
    shiftPercent,
  };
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

  const isFemale = profile.sex === "female";
  const rawAge =
    Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 28;
  const age = Math.max(14, rawAge);
  const isTeen = age >= 14 && age <= 18;
  const safeWeightKg =
    Number.isFinite(profile.weightKg) && profile.weightKg > 0
      ? profile.weightKg
      : 70;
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
  const isPlantProteinOnly =
    Array.isArray(profile.foodSources?.proteinSources) &&
    profile.foodSources.proteinSources.length > 0 &&
    profile.foodSources.proteinSources.every(
      (s) => s === "legumes" || s === "tofu",
    );
  const isVegan =
    Boolean(options.veganOverride) ||
    profile.foodSources?.dietaryPattern === "vegan" ||
    profile.currentEatingHabit === "vegan_plant";
  const isPlantFocused =
    isVegan ||
    profile.foodSources?.dietaryPattern === "vegetarian" ||
    isPlantProteinOnly;

  // Clean differentiation between training days and rest days
  const isRestDay = Boolean(options.isRestDay) || options.hasTrainingDay === false;
  const hasTrainingDay = !isRestDay && (options.hasTrainingDay ?? (options.sportProfile !== undefined && options.sportProfile !== "none" ? true : profile.doesExercise));

  const effectiveSport: SportMicronutrientProfile = !hasTrainingDay
    ? "none"
    : options.sportProfile ?? (profile.doesExercise ? profile.exerciseType : "none");

  const effectiveIntensity: Tier2ExerciseIntensity = hasTrainingDay
    ? options.workoutIntensity ?? profile.exerciseIntensity ?? "moderate"
    : "light";

  const effectiveWork:
    | StandardActivityLevel
    | Tier2DailyWorkLevel
    | WorkMovementLevel =
    options.workIntensity ?? profile.dailyWorkLevel ?? "desk";

  const moderateSweatLoad = safeExertionMin >= 25 && safeExertionMin < 45;
  const highSweatLoad = safeExertionMin >= 45;
  const veryHighSweatLoad = safeExertionMin >= 75;

  // Hydration baseline: 35 mL/kg (min 1800 mL) + ACSM sweat replacement + pregnancy/lactation fluids (IOM)
  const baseWaterMl = Math.round(Math.max(1800, safeWeightKg * 35));
  const sweatWaterBufferMl = Math.round((safeExertionMin / 60) * 550);
  const pregnancyWaterBuffer = isPregnant ? 300 : isLactating ? 700 : 0;
  const recommendedHydrationMl =
    baseWaterMl + sweatWaterBufferMl + pregnancyWaterBuffer;

  // 1. Sodium (NASEM 2019: AI 1500 mg, CDRR 2300 mg)
  // Direct evidence: Sweat sodium is 0.5–2.0 g/L. We scale conservatively and strictly cap at CDRR 2300 mg.
  const sodiumBase = 1500;
  let workoutSodiumAdd = 0;
  if (hasTrainingDay && effectiveSport !== "none" && effectiveSport !== "mobility") {
    if (effectiveSport === "endurance") {
      workoutSodiumAdd =
        effectiveIntensity === "very_heavy"
          ? 650
          : effectiveIntensity === "heavy"
            ? 500
            : effectiveIntensity === "moderate"
              ? 350
              : 150;
    } else if (effectiveSport === "explosive") {
      workoutSodiumAdd =
        effectiveIntensity === "very_heavy"
          ? 600
          : effectiveIntensity === "heavy"
            ? 450
            : effectiveIntensity === "moderate"
              ? 300
              : 150;
    } else if (effectiveSport === "resistance") {
      workoutSodiumAdd =
        effectiveIntensity === "very_heavy"
          ? 400
          : effectiveIntensity === "heavy"
            ? 300
            : effectiveIntensity === "moderate"
              ? 200
              : 100;
    } else {
      // mixed
      workoutSodiumAdd =
        effectiveIntensity === "very_heavy"
          ? 500
          : effectiveIntensity === "heavy"
            ? 350
            : effectiveIntensity === "moderate"
              ? 250
              : 100;
    }
  }

  let workSodiumAdd = 0;
  if (effectiveWork === "heavy_physical") {
    workSodiumAdd = 350;
  } else if (effectiveWork === "moderate_active") {
    workSodiumAdd = 200;
  } else if (effectiveWork === "light_movement") {
    workSodiumAdd = 100;
  } else if (effectiveWork === "standing" || effectiveWork === "light_standing") {
    workSodiumAdd = 50;
  }

  const sweatBufferNa = veryHighSweatLoad
    ? 650
    : highSweatLoad
      ? 500
      : moderateSweatLoad
        ? 250
        : 0;

  const rawSodiumAdd = Math.max(workoutSodiumAdd + workSodiumAdd, sweatBufferNa);
  // Strictly capped at CDRR 2300 mg (safe blood pressure threshold)
  const sodiumTarget = Math.min(2300, sodiumBase + rawSodiumAdd);

  // 2. Potassium (NASEM 2019 AI: M19+ 3400, F19+ 2600, M14-18 3000, F14-18 2300, Preg 2900/2600, Lact 2800/2500)
  const potassiumBase = isPregnant
    ? isTeen
      ? 2600
      : 2900
    : isLactating
      ? isTeen
        ? 2500
        : 2800
      : isFemale
        ? isTeen
          ? 2300
          : 2600
        : isTeen
          ? 3000
          : 3400;

  let workoutPotassiumAdd = 0;
  if (hasTrainingDay && effectiveSport !== "none" && effectiveSport !== "mobility") {
    if (effectiveSport === "endurance") {
      workoutPotassiumAdd =
        effectiveIntensity === "very_heavy"
          ? 400
          : effectiveIntensity === "heavy"
            ? 300
            : effectiveIntensity === "moderate"
              ? 200
              : 100;
    } else if (effectiveSport === "explosive") {
      workoutPotassiumAdd =
        effectiveIntensity === "very_heavy"
          ? 350
          : effectiveIntensity === "heavy"
            ? 250
            : effectiveIntensity === "moderate"
              ? 150
              : 100;
    } else if (effectiveSport === "resistance") {
      workoutPotassiumAdd =
        effectiveIntensity === "very_heavy"
          ? 250
          : effectiveIntensity === "heavy"
            ? 200
            : effectiveIntensity === "moderate"
              ? 100
              : 50;
    } else {
      workoutPotassiumAdd =
        effectiveIntensity === "very_heavy"
          ? 300
          : effectiveIntensity === "heavy"
            ? 200
            : effectiveIntensity === "moderate"
              ? 150
              : 75;
    }
  }

  const workPotassiumAdd =
    effectiveWork === "heavy_physical"
      ? 150
      : effectiveWork === "moderate_active"
        ? 75
        : 0;

  const sweatBufferK = veryHighSweatLoad ? 350 : highSweatLoad ? 300 : 0;
  const potassiumTarget =
    potassiumBase +
    Math.min(600, Math.max(workoutPotassiumAdd + workPotassiumAdd, sweatBufferK));

  // 3. Magnesium (IOM 1997 RDA & EAR; UL 350 mg applies strictly to supplemental/pharmacological Mg)
  const magnesiumBase = isPregnant
    ? isTeen
      ? 400
      : age <= 30
        ? 350
        : 360
    : isLactating
      ? isTeen
        ? 360
        : age <= 30
          ? 310
          : 320
      : isFemale
        ? isTeen
          ? 360
          : age <= 30
            ? 310
            : 320
        : isTeen
          ? 410
          : age <= 30
            ? 400
            : 420;

  const magnesiumEar = isPregnant
    ? isTeen
      ? 335
      : age <= 30
        ? 290
        : 300
    : isLactating
      ? isTeen
        ? 300
        : age <= 30
          ? 255
          : 265
      : isFemale
        ? isTeen
          ? 300
          : age <= 30
            ? 255
            : 265
        : isTeen
          ? 340
          : age <= 30
            ? 330
            : 350;

  let workoutMagFactor = 1.0;
  if (hasTrainingDay && effectiveSport !== "none" && effectiveSport !== "mobility") {
    if (effectiveSport === "endurance" || effectiveSport === "explosive") {
      workoutMagFactor =
        effectiveIntensity === "very_heavy"
          ? 1.15
          : effectiveIntensity === "heavy"
            ? 1.12
            : effectiveIntensity === "moderate"
              ? 1.08
              : 1.04;
    } else if (effectiveSport === "resistance") {
      workoutMagFactor =
        effectiveIntensity === "very_heavy"
          ? 1.13
          : effectiveIntensity === "heavy"
            ? 1.10
            : effectiveIntensity === "moderate"
              ? 1.06
              : 1.03;
    } else {
      workoutMagFactor =
        effectiveIntensity === "very_heavy"
          ? 1.12
          : effectiveIntensity === "heavy"
            ? 1.10
            : effectiveIntensity === "moderate"
              ? 1.06
              : 1.03;
    }
  }

  const workMagFactor =
    effectiveWork === "heavy_physical"
      ? 1.05
      : effectiveWork === "moderate_active"
        ? 1.02
        : 1.0;

  // High sweat load fallback ensures athletes with high minutes still get appropriate replenishment
  const fallbackSweatMag = highSweatLoad ? 1.10 : 1.0;
  const combinedMagFactor = Math.min(
    1.20,
    Math.max(workoutMagFactor * workMagFactor, fallbackSweatMag),
  );
  const magnesiumTarget = Math.round(magnesiumBase * combinedMagFactor);

  // 4. Iron (IOM 2001 RDA & EAR; ACSM notes endurance running / menstrual & plant-based non-heme iron needs)
  const ironBase = isPregnant
    ? 27
    : isLactating
      ? isTeen
        ? 10
        : 9
      : isFemale
        ? isTeen
          ? 15
          : age >= 51
            ? 8
            : 18
        : isTeen
          ? 11
          : 8;

  const ironEar = isPregnant
    ? 22
    : isLactating
      ? isTeen
        ? 7.0
        : 6.5
      : isFemale
        ? isTeen
          ? 7.9
          : age >= 51
            ? 6.0
            : 8.1
        : isTeen
          ? 7.7
          : 6.0;

  // Endurance/footstrike losses and sweat losses: ACSM/IOC note 10-15% increase for endurance athletes
  let enduranceIronFactor = 1.0;
  if (hasTrainingDay && effectiveSport === "endurance") {
    enduranceIronFactor =
      effectiveIntensity === "very_heavy"
        ? 1.15
        : effectiveIntensity === "heavy"
          ? 1.12
          : effectiveIntensity === "moderate"
            ? 1.08
            : 1.04;
  } else if (hasTrainingDay && effectiveSport === "explosive") {
    enduranceIronFactor =
      effectiveIntensity === "very_heavy"
        ? 1.08
        : effectiveIntensity === "heavy"
          ? 1.06
          : 1.02;
  } else if (hasTrainingDay && effectiveSport === "mixed") {
    enduranceIronFactor =
      effectiveIntensity === "very_heavy"
        ? 1.06
        : effectiveIntensity === "heavy"
          ? 1.04
          : 1.02;
  }
  if (highSweatLoad && effectiveSport === "endurance" && enduranceIronFactor < 1.12) {
    enduranceIronFactor = 1.12;
  }

  // IOM/NIH ODS guidance: vegetarian/plant-based diets use ~1.8x iron multiplier
  // (lower non-heme bioavailability), strictly capped at the 45 mg total UL.
  const plantIronMultiplier = isPlantFocused ? 1.8 : 1.0;
  const menstrualIronBonus =
    options.menstrualPhaseActive && isFemale && !isPregnant && age < 51
      ? 1.05
      : 1.0;

  const rawIronTarget = roundTo(
    ironBase * plantIronMultiplier * enduranceIronFactor * menstrualIronBonus,
    1,
  );
  const ironUl = 45;
  const ironUlCapped = rawIronTarget > ironUl;
  const ironTarget = Math.min(ironUl, rawIronTarget);

  // 5. Zinc (IOM 2001 RDA/EAR; 14-18 F=9, M=11; 19+ F=8, M=11; UL 40 adults / 34 ages 14-18)
  const zincBase = isPregnant
    ? isTeen
      ? 12
      : 11
    : isLactating
      ? isTeen
        ? 13
        : 12
      : isFemale
        ? isTeen
          ? 9
          : 8
        : 11;

  const zincEar = isPregnant
    ? isTeen
      ? 10.5
      : 9.5
    : isLactating
      ? isTeen
        ? 10.9
        : 10.4
      : isFemale
        ? isTeen
          ? 7.3
          : 6.8
        : isTeen
          ? 8.5
          : 9.4;

  const zincUl = isTeen ? 34 : 40;
  let sportZincFactor = 1.0;
  if (hasTrainingDay && effectiveSport !== "none" && effectiveSport !== "mobility") {
    if (effectiveSport === "resistance") {
      sportZincFactor =
        effectiveIntensity === "very_heavy"
          ? 1.12
          : effectiveIntensity === "heavy"
            ? 1.10
            : effectiveIntensity === "moderate"
              ? 1.06
              : 1.03;
    } else if (effectiveSport === "explosive") {
      sportZincFactor =
        effectiveIntensity === "very_heavy"
          ? 1.11
          : effectiveIntensity === "heavy"
            ? 1.09
            : effectiveIntensity === "moderate"
              ? 1.05
              : 1.03;
    } else {
      sportZincFactor =
        effectiveIntensity === "very_heavy"
          ? 1.08
          : effectiveIntensity === "heavy"
            ? 1.06
            : 1.02;
    }
  }

  // IOM/NIH ODS guidance: high-phytate plant-based diets may need up to 1.5x zinc,
  // strictly capped at total UL (40 mg adults / 34 mg ages 14-18).
  const plantZincMultiplier = isPlantFocused ? 1.5 : 1.0;
  const rawZincTarget = roundTo(
    zincBase * plantZincMultiplier * sportZincFactor,
    1,
  );
  const zincUlCapped = rawZincTarget > zincUl;
  const zincTarget = Math.min(zincUl, rawZincTarget);

  // 6. B-Vitamins (IOM 1998; coenzymes for energy metabolism scale modestly with high energy throughput)
  const b1Base =
    isPregnant || isLactating
      ? 1.4
      : isFemale
        ? isTeen
          ? 1.0
          : 1.1
        : 1.2;
  const b1Ear =
    isPregnant || isLactating
      ? 1.2
      : isFemale
        ? 0.9
        : 1.0;

  const b2Base = isPregnant
    ? 1.4
    : isLactating
      ? 1.6
      : isFemale
        ? isTeen
          ? 1.0
          : 1.1
        : 1.3;
  const b2Ear = isPregnant
    ? 1.2
    : isLactating
      ? 1.3
      : isFemale
        ? 0.9
        : 1.1;

  const b3Base = isPregnant
    ? 18
    : isLactating
      ? 17
      : isFemale
        ? 14
        : 16;
  const b3Ear = isPregnant ? 14 : isLactating ? 13 : isFemale ? 11 : 12;
  const b3Ul = isTeen ? 30 : 35; // synthetic niacin UL only

  const b5Base = isPregnant ? 6 : isLactating ? 7 : 5;

  const b6Base = isPregnant
    ? 1.9
    : isLactating
      ? 2.0
      : isTeen
        ? isFemale
          ? 1.2
          : 1.3
        : age >= 51
          ? isFemale
            ? 1.5
            : 1.7
          : 1.3;

  const b6Ear = isPregnant
    ? 1.6
    : isLactating
      ? 1.7
      : isTeen
        ? isFemale
          ? 1.0
          : 1.1
        : age >= 51
          ? isFemale
            ? 1.3
            : 1.4
          : 1.1;
  const b6Ul = isTeen ? 80 : 100;

  const b12Base = isPregnant ? 2.6 : isLactating ? 2.8 : 2.4;
  const b12Ear = isPregnant ? 2.2 : isLactating ? 2.4 : 2.0;

  // B-Complex energetic multipliers:
  let bWorkoutMult = 1.0;
  if (hasTrainingDay && effectiveSport !== "none" && effectiveSport !== "mobility") {
    if (effectiveSport === "endurance" || effectiveSport === "explosive") {
      bWorkoutMult =
        effectiveIntensity === "very_heavy"
          ? 1.15
          : effectiveIntensity === "heavy"
            ? 1.12
            : effectiveIntensity === "moderate"
              ? 1.08
              : 1.04;
    } else {
      bWorkoutMult =
        effectiveIntensity === "very_heavy"
          ? 1.10
          : effectiveIntensity === "heavy"
            ? 1.08
            : effectiveIntensity === "moderate"
              ? 1.04
              : 1.02;
    }
  }

  const bWorkMult = effectiveWork === "heavy_physical" ? 0.04 : 0;
  const bExertionMult = Math.min(1.20, bWorkoutMult + bWorkMult);

  let b6WorkoutMult = 1.0;
  if (hasTrainingDay && effectiveSport !== "none" && effectiveSport !== "mobility") {
    if (effectiveSport === "resistance") {
      b6WorkoutMult =
        effectiveIntensity === "very_heavy"
          ? 1.12
          : effectiveIntensity === "heavy"
            ? 1.08
            : effectiveIntensity === "moderate"
              ? 1.05
              : 1.02;
    } else {
      b6WorkoutMult =
        effectiveIntensity === "very_heavy"
          ? 1.10
          : effectiveIntensity === "heavy"
            ? 1.07
            : effectiveIntensity === "moderate"
              ? 1.04
              : 1.02;
    }
  }
  const b6Adjusted = roundTo(b6Base * b6WorkoutMult, 2);

  const b3Adjusted = roundTo(
    b3Base *
      (hasTrainingDay &&
      (effectiveIntensity === "heavy" || effectiveIntensity === "very_heavy") &&
      (effectiveSport === "endurance" || effectiveSport === "explosive")
        ? 1.10
        : veryHighSweatLoad
          ? 1.10
          : 1.0),
    1,
  );

  const reasonCtx = {
    sportProfile: effectiveSport,
    sportLabel: options.sportLabel ?? null,
    workoutIntensity: effectiveIntensity,
    workIntensity: effectiveWork,
    hasTrainingDay,
    isRestDay,
    isPlantFocused,
    menstrualPhaseActive: Boolean(options.menstrualPhaseActive),
  };

  const primaryExertion: MicronutrientTarget[] = [
    {
      id: "sodium",
      kind: "mineral",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.sodium",
      unit: "mg",
      driType: "AI",
      baseDri: sodiumBase,
      adjustedTarget: sodiumTarget,
      ul: 2300,
      ear: null,
      ulScope: "cdrr",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.sodiumSweat",
      ...buildTargetShiftReason("sodium", sodiumBase, sodiumTarget, "mg", reasonCtx),
    },
    {
      id: "potassium",
      kind: "mineral",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.potassium",
      unit: "mg",
      driType: "AI",
      baseDri: potassiumBase,
      adjustedTarget: potassiumTarget,
      ul: null,
      ear: null,
      ulScope: "none",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.potassiumBalance",
      ...buildTargetShiftReason("potassium", potassiumBase, potassiumTarget, "mg", reasonCtx),
    },
    {
      id: "magnesium",
      kind: "mineral",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.magnesium",
      unit: "mg",
      driType: "RDA",
      baseDri: magnesiumBase,
      adjustedTarget: magnesiumTarget,
      ul: 350,
      ear: magnesiumEar,
      ulScope: "supplement_or_fortified",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.magnesiumWater",
      ...buildTargetShiftReason("magnesium", magnesiumBase, magnesiumTarget, "mg", reasonCtx),
    },
    {
      id: "iron",
      kind: "mineral",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.iron",
      unit: "mg",
      driType: "RDA",
      baseDri: ironBase,
      adjustedTarget: ironTarget,
      ul: 45,
      ear: ironEar,
      ulScope: "total",
      cadence: "weekly_averaged",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.ironOxygen",
      bioavailabilityNoteKey: "nutritionSystem.micros.notes.ironVitaminC",
      ...buildTargetShiftReason("iron", ironBase, ironTarget, "mg", reasonCtx),
    },
    {
      id: "zinc",
      kind: "mineral",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.zinc",
      unit: "mg",
      driType: "RDA",
      baseDri: zincBase,
      adjustedTarget: zincTarget,
      ul: zincUl,
      ear: zincEar,
      ulScope: "total",
      cadence: "weekly_averaged",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.zincRecovery",
      bioavailabilityNoteKey: isPlantFocused
        ? "nutritionSystem.micros.notes.zincPhytate"
        : undefined,
      ...buildTargetShiftReason("zinc", zincBase, zincTarget, "mg", reasonCtx),
    },
    {
      id: "vitamin_b1",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b1",
      unit: "mg",
      driType: "RDA",
      baseDri: b1Base,
      adjustedTarget: roundTo(b1Base * bExertionMult, 2),
      ul: null,
      ear: b1Ear,
      ulScope: "none",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
      ...buildTargetShiftReason(
        "vitamin_b1",
        b1Base,
        roundTo(b1Base * bExertionMult, 2),
        "mg",
        reasonCtx,
      ),
    },
    {
      id: "vitamin_b2",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b2",
      unit: "mg",
      driType: "RDA",
      baseDri: b2Base,
      adjustedTarget: roundTo(b2Base * bExertionMult, 2),
      ul: null,
      ear: b2Ear,
      ulScope: "none",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
      ...buildTargetShiftReason(
        "vitamin_b2",
        b2Base,
        roundTo(b2Base * bExertionMult, 2),
        "mg",
        reasonCtx,
      ),
    },
    {
      id: "vitamin_b3",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b3",
      unit: "mg",
      driType: "RDA",
      baseDri: b3Base,
      adjustedTarget: b3Adjusted,
      ul: b3Ul,
      ear: b3Ear,
      ulScope: "supplement_or_fortified",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
      ...buildTargetShiftReason("vitamin_b3", b3Base, b3Adjusted, "mg", reasonCtx),
    },
    {
      id: "vitamin_b5",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b5",
      unit: "mg",
      driType: "AI",
      baseDri: b5Base,
      adjustedTarget: b5Base,
      ul: null,
      ear: null,
      ulScope: "none",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
      ...buildTargetShiftReason("vitamin_b5", b5Base, b5Base, "mg", {
        ...reasonCtx,
        isNonExertional: true,
      }),
    },
    {
      id: "vitamin_b6",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b6",
      unit: "mg",
      driType: "RDA",
      baseDri: b6Base,
      adjustedTarget: b6Adjusted,
      ul: b6Ul,
      ear: b6Ear,
      ulScope: "total",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
      ...buildTargetShiftReason("vitamin_b6", b6Base, b6Adjusted, "mg", reasonCtx),
    },
    {
      id: "vitamin_b12",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b12",
      unit: "mcg",
      driType: "RDA",
      baseDri: b12Base,
      adjustedTarget: b12Base,
      ul: null,
      ear: b12Ear,
      ulScope: "none",
      cadence: "weekly_averaged",
      bioavailabilityNoteKey: isVegan
        ? "nutritionSystem.micros.notes.b12Vegan"
        : undefined,
      ...buildTargetShiftReason("vitamin_b12", b12Base, b12Base, "mcg", {
        ...reasonCtx,
        isNonExertional: true,
      }),
    },
  ];

  // Secondary Baseline Reference Vitamins & Minerals (IOM DRIs across 14-18 / 19-50 / 51-70 / 71+ / Pregnant / Lactating)
  const vitABase = isPregnant
    ? isTeen
      ? 750
      : 770
    : isLactating
      ? isTeen
        ? 1200
        : 1300
      : isFemale
        ? 700
        : 900;
  const vitAEar = isPregnant
    ? isTeen
      ? 530
      : 550
    : isLactating
      ? isTeen
        ? 885
        : 900
      : isFemale
        ? isTeen
          ? 485
          : 500
        : isTeen
          ? 630
          : 625;
  const vitAUl = isTeen ? 2800 : 3000;

  const vitDBase = age >= 71 ? 20 : 15;
  const vitDEar = 10;

  const vitEBase = isLactating ? 19 : 15;
  const vitEEar = isLactating ? 16 : 12;
  const vitEUl = isTeen ? 800 : 1000;

  const vitKBase = isTeen ? 75 : isFemale ? 90 : 120;

  const vitCBase = isPregnant
    ? isTeen
      ? 80
      : 85
    : isLactating
      ? isTeen
        ? 115
        : 120
      : isTeen
        ? isFemale
          ? 65
          : 75
        : isFemale
          ? 75
          : 90;
  const vitCEar = isPregnant
    ? isTeen
      ? 66
      : 70
    : isLactating
      ? isTeen
        ? 96
        : 100
      : isTeen
        ? isFemale
          ? 56
          : 63
        : isFemale
          ? 60
          : 75;
  const vitCUl = isTeen ? 1800 : 2000;

  const folateBase = isPregnant ? 600 : isLactating ? 500 : 400;
  const folateEar = isPregnant ? 520 : isLactating ? 450 : 320;
  const folateUl = isTeen ? 800 : 1000;

  const calciumBase = isTeen
    ? 1300
    : age >= 51 && isFemale
      ? 1200
      : age >= 71
        ? 1200
        : 1000;
  const calciumEar = isTeen
    ? 1100
    : age >= 51 && isFemale
      ? 1000
      : age >= 71
        ? 1000
        : 800;
  const calciumUl = isTeen ? 3000 : age >= 51 ? 2000 : 2500;

  const phosphorusBase = isTeen ? 1250 : 700;
  const phosphorusEar = isTeen ? 1055 : 580;
  const phosphorusUl =
    age >= 71 || isPregnant ? 3000 : 4000;

  const iodineBase = isPregnant ? 220 : isLactating ? 290 : 150;
  const iodineEar = isPregnant ? 160 : isLactating ? 209 : 95;
  const iodineUl = isTeen ? 900 : 1100;

  const seleniumBase = isPregnant ? 60 : isLactating ? 70 : 55;
  const seleniumEar = isPregnant ? 49 : isLactating ? 59 : 45;

  const copperBase = isPregnant
    ? 1000
    : isLactating
      ? 1300
      : isTeen
        ? 890
        : 900;
  const copperEar = isPregnant
    ? 800
    : isLactating
      ? 1000
      : isTeen
        ? 685
        : 700;
  const copperUl = isTeen ? 8000 : 10000;

  const nonExertionalCtx = {
    ...reasonCtx,
    isNonExertional: true,
  };

  const secondaryReference: MicronutrientTarget[] = [
    {
      id: "vitamin_a",
      kind: "vitamin",
      category: "secondary_reference",
      nameKey: "nutritionSystem.micros.items.vitA",
      unit: "mcg",
      driType: "RDA",
      baseDri: vitABase,
      adjustedTarget: vitABase,
      ul: vitAUl,
      ear: vitAEar,
      ulScope: "preformed_retinol",
      cadence: "weekly_averaged",
      nonExertionalNoticeKey: "nutritionSystem.micros.notes.nonExertionalStable",
      ...buildTargetShiftReason("vitamin_a", vitABase, vitABase, "mcg", nonExertionalCtx),
    },
    {
      id: "vitamin_d",
      kind: "vitamin",
      category: "secondary_reference",
      nameKey: "nutritionSystem.micros.items.vitD",
      unit: "mcg",
      driType: "RDA",
      baseDri: vitDBase,
      adjustedTarget: vitDBase,
      ul: 100,
      ear: vitDEar,
      ulScope: "total",
      cadence: "weekly_averaged",
      nonExertionalNoticeKey:
        profile.sunExposure === "minimal"
          ? "nutritionSystem.micros.notes.vitDSunLow"
          : "nutritionSystem.micros.notes.nonExertionalStable",
      ...buildTargetShiftReason("vitamin_d", vitDBase, vitDBase, "mcg", nonExertionalCtx),
    },
    {
      id: "vitamin_e",
      kind: "vitamin",
      category: "secondary_reference",
      nameKey: "nutritionSystem.micros.items.vitE",
      unit: "mg",
      driType: "RDA",
      baseDri: vitEBase,
      adjustedTarget: vitEBase,
      ul: vitEUl,
      ear: vitEEar,
      ulScope: "supplement_or_fortified",
      cadence: "weekly_averaged",
      nonExertionalNoticeKey: "nutritionSystem.micros.notes.nonExertionalStable",
      ...buildTargetShiftReason("vitamin_e", vitEBase, vitEBase, "mg", nonExertionalCtx),
    },
    {
      id: "vitamin_k",
      kind: "vitamin",
      category: "secondary_reference",
      nameKey: "nutritionSystem.micros.items.vitK",
      unit: "mcg",
      driType: "AI",
      baseDri: vitKBase,
      adjustedTarget: vitKBase,
      ul: null,
      ear: null,
      ulScope: "none",
      cadence: "weekly_averaged",
      nonExertionalNoticeKey: "nutritionSystem.micros.notes.nonExertionalStable",
      ...buildTargetShiftReason("vitamin_k", vitKBase, vitKBase, "mcg", nonExertionalCtx),
    },
    {
      id: "vitamin_c",
      kind: "vitamin",
      category: "secondary_reference",
      nameKey: "nutritionSystem.micros.items.vitC",
      unit: "mg",
      driType: "RDA",
      baseDri: vitCBase,
      adjustedTarget: vitCBase,
      ul: vitCUl,
      ear: vitCEar,
      ulScope: "total",
      cadence: "daily",
      bioavailabilityNoteKey: "nutritionSystem.micros.notes.ironVitaminC",
      nonExertionalNoticeKey: "nutritionSystem.micros.notes.nonExertionalStable",
      ...buildTargetShiftReason("vitamin_c", vitCBase, vitCBase, "mg", nonExertionalCtx),
    },
    {
      id: "folate",
      kind: "vitamin",
      category: "secondary_reference",
      nameKey: "nutritionSystem.micros.items.folate",
      unit: "mcg",
      driType: "RDA",
      baseDri: folateBase,
      adjustedTarget: folateBase,
      ul: folateUl,
      ear: folateEar,
      ulScope: "supplement_or_fortified",
      cadence: "weekly_averaged",
      nonExertionalNoticeKey: "nutritionSystem.micros.notes.nonExertionalStable",
      ...buildTargetShiftReason("folate", folateBase, folateBase, "mcg", nonExertionalCtx),
    },
    {
      id: "calcium",
      kind: "mineral",
      category: "secondary_reference",
      nameKey: "nutritionSystem.micros.items.calcium",
      unit: "mg",
      driType: "RDA",
      baseDri: calciumBase,
      adjustedTarget: calciumBase,
      ul: calciumUl,
      ear: calciumEar,
      ulScope: "total",
      cadence: "weekly_averaged",
      bioavailabilityNoteKey: "nutritionSystem.micros.notes.calciumIronTiming",
      nonExertionalNoticeKey: "nutritionSystem.micros.notes.nonExertionalStable",
      ...buildTargetShiftReason("calcium", calciumBase, calciumBase, "mg", nonExertionalCtx),
    },
    {
      id: "phosphorus",
      kind: "mineral",
      category: "secondary_reference",
      nameKey: "nutritionSystem.micros.items.phosphorus",
      unit: "mg",
      driType: "RDA",
      baseDri: phosphorusBase,
      adjustedTarget: phosphorusBase,
      ul: phosphorusUl,
      ear: phosphorusEar,
      ulScope: "total",
      cadence: "weekly_averaged",
      nonExertionalNoticeKey: "nutritionSystem.micros.notes.nonExertionalStable",
      ...buildTargetShiftReason("phosphorus", phosphorusBase, phosphorusBase, "mg", nonExertionalCtx),
    },
    {
      id: "iodine",
      kind: "mineral",
      category: "secondary_reference",
      nameKey: "nutritionSystem.micros.items.iodine",
      unit: "mcg",
      driType: "RDA",
      baseDri: iodineBase,
      adjustedTarget: iodineBase,
      ul: iodineUl,
      ear: iodineEar,
      ulScope: "total",
      cadence: "weekly_averaged",
      nonExertionalNoticeKey: "nutritionSystem.micros.notes.nonExertionalStable",
      ...buildTargetShiftReason("iodine", iodineBase, iodineBase, "mcg", nonExertionalCtx),
    },
    {
      id: "selenium",
      kind: "mineral",
      category: "secondary_reference",
      nameKey: "nutritionSystem.micros.items.selenium",
      unit: "mcg",
      driType: "RDA",
      baseDri: seleniumBase,
      adjustedTarget: seleniumBase,
      ul: 400,
      ear: seleniumEar,
      ulScope: "total",
      cadence: "weekly_averaged",
      nonExertionalNoticeKey: "nutritionSystem.micros.notes.nonExertionalStable",
      ...buildTargetShiftReason("selenium", seleniumBase, seleniumBase, "mcg", nonExertionalCtx),
    },
    {
      id: "copper",
      kind: "mineral",
      category: "secondary_reference",
      nameKey: "nutritionSystem.micros.items.copper",
      unit: "mcg",
      driType: "RDA",
      baseDri: copperBase,
      adjustedTarget: copperBase,
      ul: copperUl,
      ear: copperEar,
      ulScope: "total",
      cadence: "weekly_averaged",
      nonExertionalNoticeKey: "nutritionSystem.micros.notes.nonExertionalStable",
      ...buildTargetShiftReason("copper", copperBase, copperBase, "mcg", nonExertionalCtx),
    },
  ];

  return {
    primaryExertion,
    secondaryReference,
    recommendedHydrationMl,
    hydrationIncludesSweatBuffer: sweatWaterBufferMl > 0,
    plantIronBioavailabilityActive: isPlantFocused,
    plantZincBioavailabilityActive: isPlantFocused,
    plantIronMultiplier,
    plantZincMultiplier,
    ironUlCapped,
    zincUlCapped,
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
  const avgDailyExertionMin = weeklyActivityMinutes / 7;

  return computeMicronutrientsForLoad(profile, avgDailyExertionMin, {
    menstrualPhaseActive,
  });
};
