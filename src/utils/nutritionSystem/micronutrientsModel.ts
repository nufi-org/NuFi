import type {
  CorePhysiologyProfile,
  DayOfWeek,
  DayScheduleEntry,
  MicronutrientCadence,
  MicronutrientTarget,
  MicronutrientUlScope,
  MicronutrientsResult,
} from "@/src/types/nutritionSystem";
import {
  DAYS_OF_WEEK,
  EXERTION_TIER_DEFAULTS,
  resolveEffectiveExertionTier,
} from "./energyExpenditure";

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
  menstrualPhaseActive?: boolean;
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
  const rawAge = Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 28;
  const age = Math.max(14, rawAge);
  const isTeen = age >= 14 && age <= 18;
  const safeWeightKg =
    Number.isFinite(profile.weightKg) && profile.weightKg > 0
      ? profile.weightKg
      : 70;
  const safeExertionMin =
    Number.isFinite(avgDailyExertionMin) && avgDailyExertionMin >= 0
      ? avgDailyExertionMin
      : 0;

  const status = profile.physiologicalStatus;
  const isPregnant = isFemale && status === "pregnant";
  const isLactating = isFemale && status === "lactating";
  const isVegan =
    Boolean(options.veganOverride) ||
    profile.foodSources?.dietaryPattern === "vegan" ||
    profile.currentEatingHabit === "vegan_plant";
  const isPlantFocused =
    isVegan || profile.foodSources?.dietaryPattern === "vegetarian";

  const sportProfile = options.sportProfile ?? "none";
  const isEnduranceSport = sportProfile === "endurance" || sportProfile === "mixed";
  const isStrengthSport = sportProfile === "resistance" || sportProfile === "explosive";

  const moderateSweatLoad = safeExertionMin >= 25 && safeExertionMin < 45;
  const highSweatLoad = safeExertionMin >= 45;
  const veryHighSweatLoad = safeExertionMin >= 75;

  // Hydration baseline: 35 mL/kg (min 1800 mL) + ACSM sweat replacement + pregnancy/lactation fluids (IOM)
  const baseWaterMl = Math.round(Math.max(1800, safeWeightKg * 35));
  const sweatWaterBufferMl = Math.round((safeExertionMin / 60) * 550);
  const pregnancyWaterBuffer = isPregnant ? 300 : isLactating ? 700 : 0;
  const recommendedHydrationMl =
    baseWaterMl + sweatWaterBufferMl + pregnancyWaterBuffer;

  // 1. Sodium (NASEM 2019: AI 1500 mg, CDRR 2300 mg; active sweat losses justify up to CDRR 2300 mg)
  const sodiumBase = 1500;
  const sodiumSweatAdd = veryHighSweatLoad
    ? 650
    : highSweatLoad
      ? 500
      : moderateSweatLoad
        ? 250
        : 0;
  const sodiumTarget = Math.min(2300, sodiumBase + sodiumSweatAdd);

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
  const potassiumTarget =
    potassiumBase + (veryHighSweatLoad ? 350 : highSweatLoad ? 300 : 0);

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
  const mgFactor = highSweatLoad
    ? isStrengthSport || isEnduranceSport
      ? 1.12
      : 1.1
    : 1.0;
  const magnesiumTarget = Math.round(magnesiumBase * mgFactor);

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
  // Endurance/footstrike losses can modestly increase needs (~10-15%) when athlete trains actively; stay below UL 45
  const enduranceIronFactor =
    isEnduranceSport && highSweatLoad ? 1.12 : 1.0;
  const plantIronFactor = isPlantFocused ? 1.5 : 1.0;
  const menstrualIronBonus =
    options.menstrualPhaseActive && isFemale && !isPregnant && age < 51
      ? 1.05
      : 1.0;
  const ironTarget = Math.min(
    40,
    roundTo(ironBase * plantIronFactor * enduranceIronFactor * menstrualIronBonus, 1),
  );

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
  const zincRecoveryFactor =
    isStrengthSport && highSweatLoad ? 1.1 : isPlantFocused ? 1.0 : 1.0;
  const zincTarget = Math.min(
    zincUl - 5,
    roundTo(zincBase * (isPlantFocused ? 1.25 : 1) * zincRecoveryFactor, 1),
  );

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

  const bExertionMult = veryHighSweatLoad ? 1.2 : highSweatLoad ? 1.15 : 1.0;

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
    },
    {
      id: "vitamin_b3",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b3",
      unit: "mg",
      driType: "RDA",
      baseDri: b3Base,
      adjustedTarget: roundTo(b3Base * (veryHighSweatLoad ? 1.1 : 1), 1),
      ul: b3Ul,
      ear: b3Ear,
      ulScope: "supplement_or_fortified",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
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
    },
    {
      id: "vitamin_b6",
      kind: "vitamin",
      category: "primary_exertion",
      nameKey: "nutritionSystem.micros.items.b6",
      unit: "mg",
      driType: "RDA",
      baseDri: b6Base,
      adjustedTarget: roundTo(b6Base * (highSweatLoad ? 1.08 : 1), 2),
      ul: b6Ul,
      ear: b6Ear,
      ulScope: "total",
      cadence: "daily",
      exertionUpliftNoteKey: "nutritionSystem.micros.notes.bEnergy",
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
    },
  ];

  return {
    primaryExertion,
    secondaryReference,
    recommendedHydrationMl,
    hydrationIncludesSweatBuffer: sweatWaterBufferMl > 0,
    plantIronBioavailabilityActive: isPlantFocused,
    sunExposureLowNotice: profile.sunExposure === "minimal",
    clinicalLabReferenceNoticeKey: "nutritionSystem.micros.clinicalLabNotice",
  };
};

export const computeMicronutrients = (
  profile: CorePhysiologyProfile,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
): MicronutrientsResult => {
  const weeklyActivityMinutes = DAYS_OF_WEEK.reduce((sum, day) => {
    const entry = weeklySchedule[day];
    const tier = resolveEffectiveExertionTier(entry);
    const tierDefaults = EXERTION_TIER_DEFAULTS[tier];
    const adherence = entry.executionLog?.adherenceStatus ?? "as_planned";

    const walkMin =
      typeof entry.mandatoryWalkingMinutes === "number" &&
      entry.mandatoryWalkingMinutes >= 0
        ? entry.mandatoryWalkingMinutes
        : tierDefaults.defaultWalkMin;
    const trainMin =
      adherence === "missed" || (tier !== "moderate" && tier !== "high")
        ? 0
        : typeof entry.trainingDurationMinutes === "number" &&
            entry.trainingDurationMinutes > 0
          ? entry.trainingDurationMinutes
          : tierDefaults.defaultTrainMin;

    return sum + walkMin + trainMin;
  }, 0);
  const avgDailyExertionMin = weeklyActivityMinutes / 7;

  return computeMicronutrientsForLoad(profile, avgDailyExertionMin);
};
