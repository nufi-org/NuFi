import type {
  ClinicalConditionFlags,
  ResolvedSportContext,
  TimeOfDayPhase,
} from "@/src/utils/aiRecommendations/types";
import type { DailyTipFoodEval } from "./catalogTypes";
import { phaseWeight } from "./primitivesAndSeeds";
import type { DailyTipCategory, PersonalizedDailyTip } from "./types";

export type ConflictPrecedence = "P1" | "P2" | "P3" | "P4";

export interface CoreTipsContext {
  readonly phase: TimeOfDayPhase;
  readonly isPastDay: boolean;
  readonly mealsPerDay: number;
  readonly takesSupplements: boolean;
  readonly isPlantBased: boolean;
  readonly isCutting: boolean;
  readonly isBulking: boolean;
  readonly isOlderAdult: boolean;
  readonly hasOliveOilPref: boolean;
  readonly hasPoorSleep: boolean;
  readonly hasHighStress: boolean;
  readonly isRamadan: boolean;
  readonly isNightShift: boolean;
  readonly isMenstrualOrLowIronRisk: boolean;
  readonly hasCaffeineEveningOrLogged: boolean;
  readonly clinical: ClinicalConditionFlags;
  readonly sport: ResolvedSportContext;
  readonly foods: DailyTipFoodEval;
  readonly conflictCodes: ReadonlyMap<string, ConflictPrecedence>;
}

interface CoreTipSpec {
  readonly id: string;
  readonly category: DailyTipCategory;
  readonly tipKey: string;
  readonly actionKey: string;
  readonly sourceLabel: string;
  readonly sourceYear: string;
  readonly isTimeSensitive: boolean | ((ctx: CoreTipsContext) => boolean);
  readonly include?: (ctx: CoreTipsContext) => boolean;
  readonly why: (ctx: CoreTipsContext) => {
    key: string;
    params?: Record<string, string | number>;
  };
  readonly score: (ctx: CoreTipsContext) => number;
  readonly params?: (ctx: CoreTipsContext) => Record<string, string | number>;
}

const buildConflictTip = (
  conflictCodes: ReadonlyMap<string, ConflictPrecedence>,
): PersonalizedDailyTip | null => {
  if (conflictCodes.size === 0) return null;
  const tiers = [...conflictCodes.values()];
  const highestTier = tiers.includes("P1") ? "P1" : tiers[0];
  return {
    id: "safety_conflict_needs_confirmation",
    category: "behavior",
    priorityScore: 100,
    titleRef: { key: "dailyTips.conflictNeedsConfirmation.title" },
    bodyRef: {
      key: "dailyTips.conflictNeedsConfirmation.body",
      params: { count: conflictCodes.size, tier: highestTier },
    },
    whyRef: {
      key: "dailyTips.conflictNeedsConfirmation.why",
      params: { tier: highestTier },
    },
    sourceLabel: "P1 > P2 > P3 > P4",
    sourceYear: "2026",
    studySummaryRef: {
      key: "dailyTips.conflictNeedsConfirmation.studySummary",
    },
    actionTagRef: { key: "dailyTips.conflictNeedsConfirmation.actionTag" },
    isTimeSensitive: true,
  };
};

const resolveTeaGapMatch = (
  ctx: CoreTipsContext,
): { score: number; whyKey: string } | null => {
  if (!ctx.foods.hasTeaOrCoffee) return null;
  if (ctx.foods.hasIronFoodOrSupplement) {
    return { score: 98, whyKey: "dailyTips.why.teaWithIronLogged" };
  }
  if (ctx.isMenstrualOrLowIronRisk) {
    return { score: 96, whyKey: "dailyTips.why.ironRiskWithCoffee" };
  }
  return { score: 84, whyKey: "dailyTips.why.teaOrCoffeeLogged" };
};

const resolveIronProfileMatch = (
  ctx: CoreTipsContext,
): { score: number; whyKey: string } => {
  if (ctx.isMenstrualOrLowIronRisk) {
    return { score: 86, whyKey: "dailyTips.why.ironRiskProfile" };
  }
  if (ctx.foods.hasIronFoodOrSupplement) {
    return { score: 78, whyKey: "dailyTips.why.ironFoodLogged" };
  }
  if (ctx.isPlantBased) {
    return { score: 76, whyKey: "dailyTips.why.plantBasedIron" };
  }
  return { score: 62, whyKey: "dailyTips.why.plantBasedIron" };
};

const ironTeaGapMatch = (
  ctx: CoreTipsContext,
): { score: number; whyKey: string } =>
  resolveTeaGapMatch(ctx) ?? resolveIronProfileMatch(ctx);

const mealSequencingMatch = (
  ctx: CoreTipsContext,
): { score: number; whyKey: string } => {
  if (ctx.clinical.diabetesOrInsulinResistance || ctx.clinical.pcos) {
    return { score: 93, whyKey: "dailyTips.why.glycemicProfile" };
  }
  if (ctx.foods.hasHeavyCarbMeal) {
    return { score: 86, whyKey: "dailyTips.why.carbMealLogged" };
  }
  if (ctx.isCutting) {
    return { score: 72, whyKey: "dailyTips.why.cutGoal" };
  }
  return { score: 60, whyKey: "dailyTips.why.generalMealOrder" };
};

const postMealWalkMatch = (
  ctx: CoreTipsContext,
): { score: number; whyKey: string } => {
  if (ctx.clinical.diabetesOrInsulinResistance || ctx.clinical.pcos) {
    return { score: 91, whyKey: "dailyTips.why.glycemicProfile" };
  }
  if (ctx.foods.hasHeavyCarbMeal || ctx.foods.hasLoggedDinner) {
    return {
      score: 84,
      whyKey: ctx.foods.hasLoggedDinner
        ? "dailyTips.why.dinnerLogged"
        : "dailyTips.why.carbMealLogged",
    };
  }
  if (ctx.isOlderAdult) {
    return { score: 76, whyKey: "dailyTips.why.olderAdult" };
  }
  if (!ctx.sport.hasTrainingToday) {
    return { score: 70, whyKey: "dailyTips.why.restDay" };
  }
  return { score: 58, whyKey: "dailyTips.why.generalPostMeal" };
};

const isSkewedBreakfast = (ctx: CoreTipsContext): boolean =>
  ctx.foods.totalItems > 0 &&
  ctx.foods.breakfastProtein < 15 &&
  ctx.foods.totalProtein >= 40;

const CORE_TIP_RULES: readonly CoreTipSpec[] = [
  {
    id: "iron_vitamin_c_tea_gap",
    category: "bioavailability",
    tipKey: "ironTeaGap",
    actionKey: "waitOneHour",
    sourceLabel: "Ahmad Fuzi et al., AJCN · Hurrell & Egli",
    sourceYear: "2010 / 2017",
    isTimeSensitive: false,
    include: (ctx) =>
      ctx.foods.hasTeaOrCoffee ||
      ctx.foods.hasIronFoodOrSupplement ||
      ctx.isMenstrualOrLowIronRisk ||
      ctx.isPlantBased,
    why: (ctx) => ({ key: ironTeaGapMatch(ctx).whyKey }),
    score: (ctx) =>
      ironTeaGapMatch(ctx).score + phaseWeight(ctx.phase, ["morning", "midday"]),
  },
  {
    id: "alternate_day_iron",
    category: "bioavailability",
    tipKey: "alternateDayIron",
    actionKey: "morningEveryOtherDay",
    sourceLabel: "Stoffel et al., Lancet Haematology",
    sourceYear: "2017",
    isTimeSensitive: false,
    include: (ctx) =>
      ctx.takesSupplements &&
      (ctx.isMenstrualOrLowIronRisk || ctx.foods.hasIronFoodOrSupplement),
    why: (ctx) => ({
      key: ctx.clinical.anemiaOrLowIron
        ? "dailyTips.why.supplementAnemia"
        : "dailyTips.why.takesSupplementsIron",
    }),
    score: (ctx) =>
      (ctx.clinical.anemiaOrLowIron ? 94 : 80) +
      phaseWeight(ctx.phase, ["morning"]),
  },
  {
    id: "calcium_iron_separation",
    category: "bioavailability",
    tipKey: "calciumIronGap",
    actionKey: "separateMeals",
    sourceLabel: "Hallberg et al., AJCN",
    sourceYear: "1991",
    isTimeSensitive: false,
    include: (ctx) =>
      ctx.foods.hasDairyOrHighCalcium &&
      (ctx.foods.hasIronFoodOrSupplement ||
        ctx.isMenstrualOrLowIronRisk ||
        ctx.takesSupplements),
    why: (ctx) => ({
      key: ctx.foods.hasIronFoodOrSupplement
        ? "dailyTips.why.dairyAndIronLogged"
        : "dailyTips.why.dairyLoggedIronCare",
    }),
    score: (ctx) =>
      (ctx.foods.hasIronFoodOrSupplement ? 90 : 75) +
      phaseWeight(ctx.phase, ["morning", "midday", "evening"]),
  },
  {
    id: "vitamin_d_with_fat",
    category: "bioavailability",
    tipKey: "vitaminDFat",
    actionKey: "takeWithFatMeal",
    sourceLabel: "Dawson-Hughes et al., JAND",
    sourceYear: "2015",
    isTimeSensitive: false,
    include: (ctx) =>
      ctx.takesSupplements ||
      ctx.clinical.vitaminDLow ||
      ctx.foods.hasVitaminDSupplement,
    why: (ctx) => ({
      key: ctx.foods.hasVitaminDSupplement
        ? "dailyTips.why.vitDLogged"
        : ctx.clinical.vitaminDLow
          ? "dailyTips.why.vitDLowProfile"
          : "dailyTips.why.takesSupplementsGeneral",
    }),
    score: (ctx) =>
      (ctx.foods.hasVitaminDSupplement
        ? 95
        : ctx.clinical.vitaminDLow
          ? 88
          : 74) + phaseWeight(ctx.phase, ["morning", "midday"]),
  },
  {
    id: "meal_sequencing_order",
    category: "behavior",
    tipKey: "mealOrder",
    actionKey: "veggiesProteinFirst",
    sourceLabel: "Shukla et al., Diabetes Care",
    sourceYear: "2015 / 2017",
    isTimeSensitive: false,
    why: (ctx) => ({ key: mealSequencingMatch(ctx).whyKey }),
    score: (ctx) =>
      mealSequencingMatch(ctx).score +
      phaseWeight(ctx.phase, ["midday", "evening"]),
  },
  {
    id: "post_meal_light_walk",
    category: "timing",
    tipKey: "postMealWalk",
    actionKey: "walkTenMinutes",
    sourceLabel: "Buffey et al., Sports Medicine · DiPietro et al.",
    sourceYear: "2013 / 2022",
    isTimeSensitive: true,
    include: (ctx) => !ctx.isPastDay,
    why: (ctx) => ({ key: postMealWalkMatch(ctx).whyKey }),
    score: (ctx) =>
      postMealWalkMatch(ctx).score +
      phaseWeight(ctx.phase, ["midday", "evening"]),
  },
  {
    id: "resistant_starch_cooling",
    category: "food_science",
    tipKey: "cooledRice",
    actionKey: "chillAndReheat",
    sourceLabel: "Sonia et al., Asia Pac J Clin Nutr",
    sourceYear: "2015",
    isTimeSensitive: false,
    include: (ctx) =>
      ctx.foods.hasRiceOrPotato ||
      ctx.clinical.diabetesOrInsulinResistance ||
      ctx.clinical.pcos ||
      ctx.isCutting,
    why: (ctx) => ({
      key: ctx.foods.hasRiceOrPotato
        ? "dailyTips.why.riceOrPotatoLogged"
        : "dailyTips.why.glycemicOrCutPrep",
    }),
    score: (ctx) =>
      (ctx.foods.hasRiceOrPotato ? 92 : 68) +
      (ctx.clinical.diabetesOrInsulinResistance ? 8 : 0) +
      phaseWeight(ctx.phase, ["afternoon", "evening"]),
  },
  {
    id: "broccoli_mustard_myrosinase",
    category: "food_science",
    tipKey: "broccoliMustard",
    actionKey: "addMustardPinch",
    sourceLabel: "Okunade et al., Mol Nutr Food Res",
    sourceYear: "2018",
    isTimeSensitive: false,
    include: (ctx) =>
      ctx.foods.hasCruciferous || ctx.isPlantBased || ctx.clinical.fattyLiver,
    why: (ctx) => ({
      key: ctx.foods.hasCruciferous
        ? "dailyTips.why.cruciferousLogged"
        : "dailyTips.why.plantBasedCooking",
    }),
    score: (ctx) =>
      (ctx.foods.hasCruciferous ? 94 : ctx.isPlantBased ? 76 : 62) +
      phaseWeight(ctx.phase, ["midday", "evening"]),
  },
  {
    id: "tomato_olive_oil_lycopene",
    category: "food_science",
    tipKey: "tomatoOliveOil",
    actionKey: "cookWithOliveOil",
    sourceLabel: "Fielding et al., Asia Pac J Clin Nutr",
    sourceYear: "2005",
    isTimeSensitive: false,
    include: (ctx) =>
      ctx.foods.hasTomato ||
      ctx.clinical.dyslipidemia ||
      ctx.clinical.hypertension ||
      ctx.hasOliveOilPref,
    why: (ctx) => ({
      key: ctx.foods.hasTomato
        ? "dailyTips.why.tomatoLogged"
        : "dailyTips.why.heartHealthProfile",
    }),
    score: (ctx) =>
      (ctx.foods.hasTomato ? 89 : 66) +
      phaseWeight(ctx.phase, ["midday", "evening"]),
  },
  {
    id: "soak_legumes_phytate",
    category: "prep",
    tipKey: "soakLegumes",
    actionKey: "soakAndRinse",
    sourceLabel: "Hotz & Gibson, Journal of Nutrition",
    sourceYear: "2007",
    isTimeSensitive: false,
    include: (ctx) =>
      ctx.foods.hasLegumesOrWholeGrains ||
      ctx.isPlantBased ||
      ctx.clinical.giRefluxOrIbs,
    why: (ctx) => ({
      key: ctx.foods.hasLegumesOrWholeGrains
        ? "dailyTips.why.legumesLogged"
        : ctx.clinical.giRefluxOrIbs
          ? "dailyTips.why.giComfort"
          : "dailyTips.why.plantBasedCooking",
    }),
    score: (ctx) =>
      (ctx.foods.hasLegumesOrWholeGrains ? 85 : ctx.isPlantBased ? 79 : 70) +
      phaseWeight(ctx.phase, ["afternoon", "evening"]),
  },
  {
    id: "fermented_foods_microbiome",
    category: "food_science",
    tipKey: "fermentedFoods",
    actionKey: "addOneServing",
    sourceLabel: "Wastyk & Sonnenburg et al., Cell",
    sourceYear: "2021",
    isTimeSensitive: false,
    include: (ctx) =>
      !ctx.foods.hasFermentedFood ||
      ctx.clinical.giRefluxOrIbs ||
      ctx.clinical.antibiotics,
    why: (ctx) => ({
      key: ctx.clinical.antibiotics
        ? "dailyTips.why.antibioticsRecovery"
        : ctx.clinical.giRefluxOrIbs
          ? "dailyTips.why.giComfort"
          : "dailyTips.why.noFermentedToday",
    }),
    score: (ctx) =>
      (ctx.clinical.antibiotics
        ? 91
        : ctx.clinical.giRefluxOrIbs
          ? 83
          : !ctx.foods.hasFermentedFood
            ? 64
            : 50) + phaseWeight(ctx.phase, ["midday", "evening"]),
  },
  {
    id: "even_protein_pacing",
    category: "timing",
    tipKey: "proteinPacing",
    actionKey: "spreadAcrossMeals",
    sourceLabel: "Mamerow et al., Journal of Nutrition",
    sourceYear: "2014",
    isTimeSensitive: false,
    include: (ctx) => ctx.mealsPerDay >= 2,
    params: (ctx) => ({ meals: ctx.mealsPerDay }),
    why: (ctx) => ({
      key: isSkewedBreakfast(ctx)
        ? "dailyTips.why.skewedProtein"
        : ctx.isOlderAdult
          ? "dailyTips.why.olderAdult"
          : "dailyTips.why.mealsPerDayConfigured",
      params: { meals: ctx.mealsPerDay },
    }),
    score: (ctx) =>
      (isSkewedBreakfast(ctx)
        ? 88
        : ctx.sport.hasTrainingToday || ctx.isOlderAdult || ctx.isBulking
          ? 77
          : 61) + phaseWeight(ctx.phase, ["morning"]),
  },
  {
    id: "pre_meal_water_loading",
    category: "behavior",
    tipKey: "preMealWater",
    actionKey: "thirtyMinBeforeMeal",
    sourceLabel: "Dennis et al., Obesity",
    sourceYear: "2010",
    isTimeSensitive: true,
    // SAFETY: Never suggest high pre-meal water loading when heart failure / fluid caution is active.
    include: (ctx) =>
      ctx.isCutting &&
      !ctx.clinical.heartFailure &&
      !ctx.isRamadan &&
      !ctx.isPastDay,
    why: (ctx) => ({
      key: ctx.isOlderAdult
        ? "dailyTips.why.cutAndOlderAdult"
        : "dailyTips.why.cutGoal",
    }),
    score: (ctx) =>
      (ctx.isOlderAdult ? 83 : 71) +
      phaseWeight(ctx.phase, ["morning", "midday"]),
  },
  {
    id: "slow_eating_satiety",
    category: "behavior",
    tipKey: "slowEating",
    actionKey: "twentyMinMeal",
    sourceLabel: "Kokkinos et al., JCEM · Hurst & Fukuda",
    sourceYear: "2010 / 2018",
    isTimeSensitive: false,
    why: (ctx) => ({
      key: ctx.hasHighStress
        ? "dailyTips.why.stressDay"
        : ctx.clinical.glp1Medication
          ? "dailyTips.why.glp1Care"
          : ctx.isCutting
            ? "dailyTips.why.cutGoal"
            : "dailyTips.why.generalSatiety",
    }),
    score: (ctx) =>
      (ctx.isCutting ||
      ctx.clinical.diabetesOrInsulinResistance ||
      ctx.clinical.glp1Medication
        ? 78
        : ctx.hasHighStress
          ? 82
          : 55) + phaseWeight(ctx.phase, ["midday", "evening"]),
  },
  {
    id: "attentive_screen_free_eating",
    category: "behavior",
    tipKey: "attentiveEating",
    actionKey: "putScreensAway",
    sourceLabel: "Robinson et al., AJCN",
    sourceYear: "2013",
    isTimeSensitive: false,
    why: (ctx) => ({
      key: ctx.hasHighStress
        ? "dailyTips.why.stressDay"
        : "dailyTips.why.mealMemory",
    }),
    score: (ctx) =>
      (ctx.hasHighStress ? 85 : ctx.isCutting ? 74 : 54) +
      phaseWeight(ctx.phase, ["midday", "evening"]),
  },
  {
    id: "caffeine_sleep_cutoff",
    category: "recovery",
    tipKey: "caffeineCutoff",
    actionKey: "switchToHerbal",
    sourceLabel: "Gardiner et al., Sleep Med Rev · Drake et al.",
    sourceYear: "2013 / 2023",
    isTimeSensitive: true,
    include: (ctx) =>
      (ctx.hasCaffeineEveningOrLogged || ctx.isNightShift) && !ctx.isPastDay,
    why: (ctx) => ({
      key: ctx.hasPoorSleep
        ? "dailyTips.why.poorSleepDay"
        : ctx.foods.hasTeaOrCoffee
          ? "dailyTips.why.teaOrCoffeeLogged"
          : "dailyTips.why.afternoonWindow",
    }),
    score: (ctx) =>
      (ctx.phase === "afternoon" || ctx.phase === "evening"
        ? 95
        : ctx.hasPoorSleep
          ? 90
          : ctx.foods.hasTeaOrCoffee
            ? 79
            : 60) + phaseWeight(ctx.phase, ["afternoon", "evening"]),
  },
  {
    id: "dinner_bedtime_gap",
    category: "timing",
    tipKey: "dinnerGap",
    actionKey: "finishThreeHoursEarly",
    sourceLabel: "Gu et al., JCEM · ACG GERD Guideline",
    sourceYear: "2020 / 2022",
    isTimeSensitive: (ctx) => ctx.phase === "evening" || ctx.phase === "night",
    include: (ctx) => !ctx.isRamadan && !ctx.isNightShift,
    why: (ctx) => ({
      key: ctx.clinical.giRefluxOrIbs
        ? "dailyTips.why.refluxCare"
        : ctx.phase === "evening" || ctx.phase === "night"
          ? "dailyTips.why.eveningWindow"
          : "dailyTips.why.generalCircadian",
    }),
    score: (ctx) =>
      (ctx.clinical.giRefluxOrIbs
        ? 94
        : ctx.phase === "evening" || ctx.phase === "night"
          ? 86
          : 57) + phaseWeight(ctx.phase, ["evening", "night"]),
  },
  {
    id: "early_circadian_window",
    category: "timing",
    tipKey: "earlyWindow",
    actionKey: "frontLoadCalories",
    sourceLabel: "Sutton et al., Cell Metabolism",
    sourceYear: "2018",
    isTimeSensitive: false,
    include: (ctx) => !ctx.isRamadan && !ctx.isNightShift && !ctx.isBulking,
    why: (ctx) => ({
      key: ctx.clinical.diabetesOrInsulinResistance
        ? "dailyTips.why.glycemicProfile"
        : "dailyTips.why.generalCircadian",
    }),
    score: (ctx) =>
      (ctx.clinical.diabetesOrInsulinResistance || ctx.clinical.hypertension
        ? 81
        : 52) + phaseWeight(ctx.phase, ["morning"]),
  },
  {
    id: "pre_sleep_slow_protein",
    category: "recovery",
    tipKey: "preSleepProtein",
    actionKey: "caseinBeforeSleep",
    sourceLabel: "Trommelen & van Loon · Snijders et al.",
    sourceYear: "2016 / 2019",
    isTimeSensitive: (ctx) => ctx.phase === "evening" || ctx.phase === "night",
    // SAFETY: Do not suggest heavy pre-sleep snacks for users with GERD / acid reflux.
    include: (ctx) =>
      !ctx.clinical.giRefluxOrIbs &&
      !ctx.isRamadan &&
      (ctx.sport.discipline === "resistance" ||
        ctx.isOlderAdult ||
        ctx.isBulking),
    why: (ctx) => ({
      key: ctx.sport.hasTrainingToday
        ? "dailyTips.why.resistanceTrainingDay"
        : ctx.isOlderAdult
          ? "dailyTips.why.olderAdult"
          : "dailyTips.why.bulkGoal",
    }),
    score: (ctx) =>
      (ctx.sport.hasTrainingToday && ctx.sport.discipline === "resistance"
        ? 87
        : ctx.isOlderAdult
          ? 79
          : 66) + phaseWeight(ctx.phase, ["night", "evening"]),
  },
];

const evaluateCoreRule = (
  rule: CoreTipSpec,
  ctx: CoreTipsContext,
): PersonalizedDailyTip | null => {
  if (rule.include && !rule.include(ctx)) return null;
  const params = rule.params?.(ctx);
  const isTimeSensitive =
    typeof rule.isTimeSensitive === "function"
      ? rule.isTimeSensitive(ctx)
      : rule.isTimeSensitive;

  return {
    id: rule.id,
    category: rule.category,
    priorityScore: rule.score(ctx),
    titleRef: {
      key: `dailyTips.tips.${rule.tipKey}.title`,
      ...(params ? { params } : {}),
    },
    bodyRef: {
      key: `dailyTips.tips.${rule.tipKey}.body`,
      ...(params ? { params } : {}),
    },
    whyRef: rule.why(ctx),
    sourceLabel: rule.sourceLabel,
    sourceYear: rule.sourceYear,
    studySummaryRef: { key: `dailyTips.tips.${rule.tipKey}.study` },
    actionTagRef: { key: `dailyTips.actions.${rule.actionKey}` },
    isTimeSensitive,
  };
};

export const buildCoreDailyTips = (
  ctx: CoreTipsContext,
): PersonalizedDailyTip[] => {
  const tips: PersonalizedDailyTip[] = [];
  const conflictTip = buildConflictTip(ctx.conflictCodes);
  if (conflictTip) tips.push(conflictTip);

  for (const rule of CORE_TIP_RULES) {
    const tip = evaluateCoreRule(rule, ctx);
    if (tip) tips.push(tip);
  }
  return tips;
};
