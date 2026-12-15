import type {
  CorePhysiologyProfile,
  DayOfWeek,
  DayScheduleEntry,
  MicronutrientTarget,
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

export const computeMicronutrientsForLoad = (
  profile: CorePhysiologyProfile,
  avgDailyExertionMin: number,
  veganOverride = false,
): MicronutrientsResult => {
  const isFemale = profile.sex === "female";
  const age = Math.max(1, profile.age || 28);
  const status = profile.physiologicalStatus;
  const isPregnant = status === "pregnant";
  const isLactating = status === "lactating";
  const isVegan =
    veganOverride || profile.foodSources.dietaryPattern === "vegan";
  const isPlantFocused =
    isVegan || profile.foodSources.dietaryPattern === "vegetarian";
  const highSweatLoad = avgDailyExertionMin >= 45;

  const baseWaterMl = Math.round(Math.max(1800, profile.weightKg * 35));
  const sweatWaterBufferMl = Math.round((avgDailyExertionMin / 60) * 550);
  const pregnancyWaterBuffer = isPregnant ? 300 : isLactating ? 700 : 0;
  const recommendedHydrationMl =
    baseWaterMl + sweatWaterBufferMl + pregnancyWaterBuffer;

  const sodiumBase = 1500;
  const sodiumTarget = Math.min(
    2300,
    sodiumBase + (highSweatLoad ? 500 : avgDailyExertionMin >= 25 ? 250 : 0),
  );

  const potassiumBase = isPregnant
    ? 2900
    : isLactating
      ? 2800
      : isFemale
        ? 2600
        : 3400;
  const potassiumTarget = potassiumBase + (highSweatLoad ? 300 : 0);

  const magnesiumBase = isPregnant
    ? age <= 30
      ? 350
      : 360
    : isLactating
      ? age <= 30
        ? 310
        : 320
      : isFemale
        ? age <= 30
          ? 310
          : 320
        : age <= 30
          ? 400
          : 420;
  const magnesiumTarget = Math.round(
    magnesiumBase * (highSweatLoad ? 1.1 : 1.0),
  );

  const ironBase = isPregnant
    ? 27
    : isLactating
      ? 9
      : isFemale
        ? age >= 51
          ? 8
          : 18
        : 8;
  const ironTarget = isPlantFocused
    ? Math.min(40, roundTo(ironBase * 1.5, 1))
    : ironBase;

  const zincBase = isPregnant
    ? 11
    : isLactating
      ? 12
      : isFemale
        ? 8
        : 11;
  const zincTarget = isPlantFocused
    ? Math.min(35, roundTo(zincBase * 1.25, 1))
    : zincBase;

  const b1Base = isPregnant || isLactating ? 1.4 : isFemale ? 1.1 : 1.2;
  const b2Base = isPregnant ? 1.4 : isLactating ? 1.6 : isFemale ? 1.1 : 1.3;
  const b3Base = isPregnant ? 18 : isLactating ? 17 : isFemale ? 14 : 16;
  const b5Base = isPregnant ? 6 : isLactating ? 7 : 5;
  const b6Base = isPregnant
    ? 1.9
    : isLactating
      ? 2.0
      : age >= 51
        ? isFemale
          ? 1.5
          : 1.7
        : 1.3;
  const b12Base = isPregnant ? 2.6 : isLactating ? 2.8 : 2.4;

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
      ul: 40,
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
      adjustedTarget: roundTo(b1Base * (highSweatLoad ? 1.15 : 1), 2),
      ul: null,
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
      adjustedTarget: roundTo(b2Base * (highSweatLoad ? 1.15 : 1), 2),
      ul: null,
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
      adjustedTarget: b3Base,
      ul: 35,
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
      adjustedTarget: b6Base,
      ul: 100,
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
      bioavailabilityNoteKey: isVegan
        ? "nutritionSystem.micros.notes.b12Vegan"
        : undefined,
    },
  ];

  const vitABase = isPregnant
    ? 770
    : isLactating
      ? 1300
      : isFemale
        ? 700
        : 900;
  const vitDBase = age >= 71 ? 20 : 15;
  const vitEBase = isLactating ? 19 : 15;
  const vitKBase = isFemale ? 90 : 120;
  const vitCBase = isPregnant
    ? 85
    : isLactating
      ? 120
      : isFemale
        ? 75
        : 90;
  const folateBase = isPregnant ? 600 : isLactating ? 500 : 400;

  const calciumBase = age >= 51 && isFemale ? 1200 : age >= 71 ? 1200 : 1000;
  const calciumUl = age >= 51 ? 2000 : 2500;
  const phosphorusBase = 700;
  const phosphorusUl = age >= 71 ? 3000 : 4000;
  const iodineBase = isPregnant ? 220 : isLactating ? 290 : 150;
  const seleniumBase = isPregnant ? 60 : isLactating ? 70 : 55;
  const copperBase = isPregnant ? 1000 : isLactating ? 1300 : 900;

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
      ul: 3000,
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
      ul: 1000,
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
      ul: 2000,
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
      ul: 1000,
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
      ul: 1100,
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
      ul: 10000,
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
