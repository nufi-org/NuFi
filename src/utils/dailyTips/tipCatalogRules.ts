import type {
  ClinicalConditionFlags,
  ResolvedSportContext,
  TimeOfDayPhase,
} from "@/src/utils/aiRecommendations/types";
import type { ChronotypeTier } from "@/src/utils/aiRecommendations/circadianProfile";
import type { PhysiologicalStatus } from "@/src/types/nutritionSystem";
import type { DailyTipCategory, PersonalizedDailyTip } from "./types";

export const DAILY_TIPS_CATALOG_COUNT = 220;

export interface DailyTipFoodEval {
  totalItems: number;
  hasTeaOrCoffee: boolean;
  hasRiceOrPotato: boolean;
  hasCruciferous: boolean;
  hasTomato: boolean;
  hasLegumesOrWholeGrains: boolean;
  hasDairyOrHighCalcium: boolean;
  hasFermentedFood: boolean;
  hasIronFoodOrSupplement: boolean;
  hasVitaminDSupplement: boolean;
  hasFatInCurrentMeals: boolean;
  hasHeavyCarbMeal: boolean;
  hasLoggedDinner: boolean;
  hasFishOrSeafood: boolean;
  hasLeafyGreens: boolean;
  hasGarlicOrOnion: boolean;
  hasBerriesOrFruit: boolean;
  hasOatsOrBarley: boolean;
  hasJuiceOrSugaryDrink: boolean;
  hasNutsOrSeeds: boolean;
  hasEggs: boolean;
  hasCannedOrSaltyFood: boolean;
  dinnerCalories: number;
  breakfastProtein: number;
  totalProtein: number;
  totalCalories: number;
  caffeineItems: number;
  fiberG: number;
  sodiumMg: number;
  sugarPct: number;
  satFatPct: number;
  transFatG: number;
  caffeineMg: number;
  alcoholG: number;
  omega3G: number;
  proteinGapG: number;
  waterMl: number;
  waterTargetMl: number;
  waterGapMl: number;
  waterPct: number;
}

export interface DailyTipCoachEval {
  overall: number | null;
  macroAlignment: number | null;
  foodQuality: number | null;
  hydration: number | null;
  micronutrients: number | null;
  recoveryAndTiming: number | null;
  upfCount: number;
  lowProduceHistory: boolean;
  lowDiversityHistory: boolean;
  noFishHistory: boolean;
  inputsActiveCount: number;
}

export interface DailyTipEvalContext {
  cleanDate: string;
  phase: TimeOfDayPhase;
  isPastDay: boolean;
  dayOfWeek: string;
  isWeekend: boolean;
  seed: number;
  age: number;
  isOlderAdult: boolean;
  mealsPerDay: number;
  takesSupplements: boolean;
  dietaryPattern: string;
  isPlantBased: boolean;
  isCutting: boolean;
  isBulking: boolean;
  fastCutPace: boolean;
  physiologicalStatus: PhysiologicalStatus;
  hasOliveOilPref: boolean;
  clinical: ClinicalConditionFlags;
  sport: ResolvedSportContext;
  isDeskWork: boolean;
  isPhysicalWork: boolean;
  hasPoorSleep: boolean;
  sleepHours: number | null;
  hasHighStress: boolean;
  poorWakeFeeling: boolean;
  lowEnergy: boolean;
  giSymptoms: boolean;
  headache: boolean;
  menstrualPhase: boolean;
  lutealPhase: boolean;
  isRamadan: boolean;
  isNightShift: boolean;
  lateCaffeine: boolean;
  hasEveningWorkout: boolean;
  // Circadian & personal bedtime rhythm
  circadian: {
    chronotypeTier: ChronotypeTier;
    hasCustomBedtime: boolean;
    bedtimeLabel: string;
    lastMealCutoffLabel: string;
    caffeineCutoffLabel: string;
    hoursUntilBed: number | null;
    isNearBedtimeCutoff: boolean;
    isPastCaffeineCutoff: boolean;
    isSleepWindow: boolean;
    timezoneShiftDetected: boolean;
  };
  // Over-limit & calorie balance
  limits: {
    calorieTarget: number;
    caloriesConsumed: number;
    isCalorieSurplusOverLimit: boolean;
    proteinPerKg: number;
    isExtremeProteinIntake: boolean;
    isOverhydration: boolean;
  };
  // Forgetting to log & sparse logging
  logging: {
    noMealsLoggedToday: boolean;
    noMealsByMiddayOrLater: boolean;
    waterOnlyDay: boolean;
    supplementsOnlyDay: boolean;
    eveningUnderlogged: boolean;
    recentLoggedDaysCount: number;
    hasSparseRecentHistory: boolean;
    isPastDayUnderlogged: boolean;
  };
  // Sparse profile inputs & tier/feature cues
  sparseInputs: {
    targetsUnconfigured: boolean;
    isStandardTier: boolean;
    healthNotConfirmed: boolean;
    missingBedtime: boolean;
    missingBodyComposition: boolean;
    waterConsistencyDays: number;
    lowWaterConsistency: boolean;
    noCheckInsYet: boolean;
    emptyDailyStateTags: boolean;
    hasDietaryPatternConfigured: boolean;
    hasCustomMealPrefs: boolean;
  };
  // Goal drift, plateaus, prolonged deficits & missed workouts
  drift: {
    weeksInDeficit: number;
    longDeficitNeedsBreak: boolean;
    missedWorkoutToday: boolean;
    missedOrAdjustedDaysThisWeek: number;
    lowAdherenceStreak: boolean;
    plateauOrDriftRisk: boolean;
  };
  // Neglected areas & diverse life contexts
  neglected: {
    isTeen: boolean;
    isLactating: boolean;
    noProduceToday: boolean;
    noWaterLoggedToday: boolean;
  };
  foods: DailyTipFoodEval;
  ai: DailyTipCoachEval;
}

const phaseBoost = (
  phase: TimeOfDayPhase,
  preferred: TimeOfDayPhase[],
  bonus = 10,
): number => {
  if (phase === "past_day") return 0;
  return preferred.includes(phase) ? bonus : 0;
};

const round1 = (val: number): number => Math.round(val * 10) / 10;

interface WhySpec {
  key: string;
  params?: Record<string, string | number>;
}

const w = (
  key: string,
  params?: Record<string, string | number>,
): WhySpec => (params ? { key: `dailyTips.why.${key}`, params } : { key: `dailyTips.why.${key}` });

const defaultWhyForContext = (ctx: DailyTipEvalContext): WhySpec => {
  if (ctx.ai.overall !== null && ctx.ai.overall >= 8) {
    return w("coachHighScore", { score: round1(ctx.ai.overall) });
  }
  if (ctx.foods.totalItems === 0) return w("noMealsYet");
  if (ctx.foods.totalItems >= 3) return w("consistentLogging");
  return w("generalDaily");
};

/**
 * Evaluates the 160-tip evidence-backed catalog against all user inputs:
 * physiology, medical conditions, supplements, diet pattern, logged foods/macros,
 * hydration, workout schedule, execution state, circadian phase, and AI Coach
 * scoreBreakdown/history insights.
 */
export const buildCatalogDailyTips = (
  ctx: DailyTipEvalContext,
): PersonalizedDailyTip[] => {
  const tips: PersonalizedDailyTip[] = [];
  const { clinical, sport, foods, ai, phase, isPastDay } = ctx;

  const isLow = (score: number | null, threshold = 6.5): boolean =>
    score !== null && score < threshold;

  const add = (
    id: string,
    category: DailyTipCategory,
    actionKey: string,
    why: WhySpec,
    score: number,
    sourceLabel: string,
    sourceYear: string,
    options?: {
      isTimeSensitive?: boolean;
      params?: Record<string, string | number>;
      include?: boolean;
    },
  ) => {
    if (options?.include === false) return;
    if (options?.isTimeSensitive && isPastDay) return;

    const cappedScore = Math.max(20, Math.min(94, Math.round(score)));
    const tipParams = options?.params;

    tips.push({
      id,
      category,
      priorityScore: cappedScore,
      titleRef: {
        key: `dailyTips.tips.${id}.title`,
        ...(tipParams ? { params: tipParams } : {}),
      },
      bodyRef: {
        key: `dailyTips.tips.${id}.body`,
        ...(tipParams ? { params: tipParams } : {}),
      },
      whyRef: why,
      sourceLabel,
      sourceYear,
      studySummaryRef: {
        key: `dailyTips.tips.${id}.study`,
        ...(tipParams ? { params: tipParams } : {}),
      },
      actionTagRef: { key: `dailyTips.actions.${actionKey}` },
      isTimeSensitive: Boolean(options?.isTimeSensitive),
    });
  };

  const fiberVal = round1(Math.max(0, foods.fiberG));
  const sodiumVal = Math.round(Math.max(0, foods.sodiumMg));
  const sugarVal = round1(Math.max(0, foods.sugarPct));
  const satFatVal = round1(Math.max(0, foods.satFatPct));
  const waterGapVal = Math.max(0, Math.round(foods.waterGapMl));
  const waterPctVal = Math.max(0, Math.round(foods.waterPct));
  const sleepVal =
    ctx.sleepHours !== null && Number.isFinite(ctx.sleepHours)
      ? round1(ctx.sleepHours)
      : 5.5;
  const sweatVal = Math.max(0, Math.round(sport.dailySweatMinutes));
  const workoutMinVal = Math.max(0, Math.round(sport.durationMinutes));
  const proteinGapVal = Math.max(0, Math.round(foods.proteinGapG));
  const aiScoreVal = ai.overall !== null ? round1(ai.overall) : 5;
  const caffeineVal = Math.round(Math.max(0, foods.caffeineMg));
  const waterMlVal = Math.round(Math.max(0, foods.waterMl));
  const caloriesConsumedVal = Math.round(Math.max(0, ctx.limits.caloriesConsumed));
  const calorieTargetVal = Math.round(Math.max(0, ctx.limits.calorieTarget));
  const totalProteinVal = Math.round(Math.max(0, foods.totalProtein));
  const { circadian, limits, logging, sparseInputs, drift, neglected } = ctx;

  const weakestCoach = (() => {
    const entries: { key: string; score: number }[] = [];
    if (ai.foodQuality !== null) entries.push({ key: "foodQuality", score: ai.foodQuality });
    if (ai.macroAlignment !== null) entries.push({ key: "macros", score: ai.macroAlignment });
    if (ai.hydration !== null) entries.push({ key: "hydration", score: ai.hydration });
    if (ai.micronutrients !== null) entries.push({ key: "micros", score: ai.micronutrients });
    if (ai.recoveryAndTiming !== null) entries.push({ key: "timing", score: ai.recoveryAndTiming });
    if (entries.length === 0) return null;
    entries.sort((a, b) => a.score - b.score);
    return entries[0];
  })();

  const isLowWater =
    (foods.waterTargetMl > 0 && foods.waterPct < 55) ||
    isLow(ai.hydration, 6.5);
  const isHighFiberGap =
    foods.totalItems > 0 && foods.fiberG < 20;
  const isHighSodium = foods.sodiumMg >= 1800;
  const isHighSugar = foods.sugarPct >= 10;
  const isHighSatFat = foods.satFatPct >= 10;
  const isHighCaffeine = foods.caffeineMg >= 300 || foods.caffeineItems >= 3;
  const isPregnantOrPostpartum =
    ctx.physiologicalStatus === "pregnant" ||
    ctx.physiologicalStatus === "postpartum";

  // ═══════════════════════════════════════════════════════════════════════════
  // 1. BIOAVAILABILITY (24)
  // ═══════════════════════════════════════════════════════════════════════════
  add(
    "b12ProteinAcid",
    "bioavailability",
    "pairWithProtein",
    clinical.ppiOrMetforminB12
      ? w("ppiOrMetformin")
      : isLow(ai.micronutrients)
        ? w("coachLowMicros", { score: round1(ai.micronutrients!) })
        : defaultWhyForContext(ctx),
    clinical.ppiOrMetforminB12
      ? 88
      : ctx.age >= 50 || ctx.isPlantBased
        ? 78
        : isLow(ai.micronutrients)
          ? 70
          : 44,
    "NIH Office of Dietary Supplements",
    "2024",
    { include: ctx.age >= 50 || clinical.ppiOrMetforminB12 || ctx.isPlantBased || isLow(ai.micronutrients) || ctx.takesSupplements },
  );

  add(
    "zincPhytateSoak",
    "bioavailability",
    "boilAndDrain",
    foods.hasLegumesOrWholeGrains
      ? w("legumesLogged")
      : isLow(ai.micronutrients)
        ? w("coachLowMicros", { score: round1(ai.micronutrients!) })
        : defaultWhyForContext(ctx),
    ctx.isPlantBased && foods.hasLegumesOrWholeGrains ? 82 : ctx.isPlantBased ? 72 : foods.hasLegumesOrWholeGrains ? 64 : 45,
    "NIH Office of Dietary Supplements",
    "2023",
  );

  add(
    "folateVitC",
    "bioavailability",
    "addLemonJuice",
    isPregnantOrPostpartum
      ? w("pregnantOrPostpartum")
      : foods.hasLeafyGreens
        ? w("generalDaily")
        : isLow(ai.micronutrients)
          ? w("coachLowMicros", { score: round1(ai.micronutrients!) })
          : defaultWhyForContext(ctx),
    isPregnantOrPostpartum ? 89 : foods.hasLeafyGreens ? 72 : 48,
    "NIH Office of Dietary Supplements",
    "2024",
  );

  add(
    "vitAKFatPair",
    "bioavailability",
    "useHealthyFat",
    foods.hasLeafyGreens
      ? w("generalDaily")
      : isLow(ai.micronutrients)
        ? w("coachLowMicros", { score: round1(ai.micronutrients!) })
        : defaultWhyForContext(ctx),
    foods.hasLeafyGreens && !foods.hasFatInCurrentMeals ? 83 : foods.hasLeafyGreens ? 69 : ctx.isCutting ? 63 : 49,
    "NIH ODS · AJCN Fat-Soluble Trials",
    "2023",
  );

  add(
    "turmericBlackPepper",
    "bioavailability",
    "addBlackPepper",
    defaultWhyForContext(ctx),
    sport.hasTrainingToday ? 58 : 44,
    "Shoba et al., Planta Medica",
    "1998",
  );

  add(
    "magnesiumMineralGap",
    "bioavailability",
    "waitTwoHours",
    ctx.takesSupplements ? defaultWhyForContext(ctx) : w("coachLowMicros", { score: round1(ai.micronutrients ?? 6) }),
    ctx.takesSupplements ? 71 : 50,
    "NIH Office of Dietary Supplements",
    "2024",
    { include: ctx.takesSupplements },
  );

  add(
    "calciumDoseSplit",
    "bioavailability",
    "splitCalcium",
    clinical.osteoporosis
      ? w("osteoporosisCare")
      : isPregnantOrPostpartum
        ? w("pregnantOrPostpartum")
        : defaultWhyForContext(ctx),
    clinical.osteoporosis ? 88 : ctx.takesSupplements ? 72 : foods.hasDairyOrHighCalcium ? 61 : 46,
    "NIH Office of Dietary Supplements",
    "2024",
    { include: ctx.takesSupplements || clinical.osteoporosis || ctx.isOlderAdult || foods.hasDairyOrHighCalcium || isPregnantOrPostpartum },
  );

  add(
    "garlicRestTenMin",
    "bioavailability",
    "restTenMin",
    foods.hasGarlicOrOnion
      ? w("generalDaily")
      : clinical.hypertension || clinical.dyslipidemia
        ? w("hypertensionCare")
        : defaultWhyForContext(ctx),
    foods.hasGarlicOrOnion ? 79 : clinical.hypertension || clinical.dyslipidemia ? 67 : 50,
    "Harvard T.H. Chan Nutrition Source",
    "2023",
  );

  add(
    "greenTeaLemon",
    "bioavailability",
    "addLemonJuice",
    foods.hasTeaOrCoffee ? w("teaOrCoffeeLogged") : defaultWhyForContext(ctx),
    foods.hasTeaOrCoffee && !ctx.isRamadan ? 68 : 43,
    "Purdue / Mol Nutr Food Res",
    "2007",
    { include: !clinical.anemiaOrLowIron },
  );

  add(
    "omega3WithMeal",
    "bioavailability",
    "useHealthyFat",
    defaultWhyForContext(ctx),
    ctx.takesSupplements && ai.noFishHistory ? 80 : ctx.takesSupplements ? 68 : 42,
    "NIH ODS · Clinical PK Trials",
    "2023",
    { include: ctx.takesSupplements },
  );

  add(
    "nonHemeCitrus",
    "bioavailability",
    "pairWithVitC",
    ctx.menstrualPhase
      ? w("menstrualPhase")
      : ctx.isPlantBased
        ? w("plantBasedIron")
        : foods.hasIronFoodOrSupplement
          ? w("ironFoodLogged")
          : defaultWhyForContext(ctx),
    ctx.menstrualPhase ? 85 : clinical.anemiaOrLowIron ? 84 : ctx.isPlantBased ? 73 : foods.hasIronFoodOrSupplement ? 69 : 48,
    "NIH Office of Dietary Supplements",
    "2024",
  );

  add(
    "hemeBoostsNonHeme",
    "bioavailability",
    "pairWithProtein",
    foods.hasLegumesOrWholeGrains ? w("legumesLogged") : defaultWhyForContext(ctx),
    !ctx.isPlantBased && clinical.anemiaOrLowIron ? 80 : !ctx.isPlantBased && foods.hasLegumesOrWholeGrains ? 64 : 43,
    "NIH Office of Dietary Supplements",
    "2024",
    { include: !ctx.isPlantBased },
  );

  add(
    "boilHighOxalateGreens",
    "bioavailability",
    "boilAndDrain",
    clinical.kidneyStones ? w("kidneyStonesCare") : defaultWhyForContext(ctx),
    clinical.kidneyStones ? 91 : clinical.osteoporosis ? 68 : 41,
    "J Agric Food Chem · Oxalate Trials",
    "2005",
    { include: clinical.kidneyStones || clinical.osteoporosis || foods.hasLeafyGreens },
  );

  add(
    "iodineCruciferousCook",
    "bioavailability",
    "steamLightly",
    clinical.thyroid ? w("thyroidCare") : defaultWhyForContext(ctx),
    clinical.thyroid ? 88 : 40,
    "NIH Office of Dietary Supplements",
    "2024",
    { include: clinical.thyroid },
  );

  add(
    "vitCRawSteamed",
    "bioavailability",
    "steamLightly",
    isLow(ai.micronutrients)
      ? w("coachLowMicros", { score: round1(ai.micronutrients!) })
      : defaultWhyForContext(ctx),
    foods.hasCruciferous ? 71 : isLow(ai.micronutrients) ? 67 : 49,
    "Nutrient Retention Reviews · USDA",
    "2018",
  );

  add(
    "potassiumSodiumRatio",
    "bioavailability",
    "addOneVeggie",
    isHighSodium
      ? w("sodiumHighToday", { sodiumMg: sodiumVal })
      : clinical.hypertension
        ? w("hypertensionCare")
        : defaultWhyForContext(ctx),
    clinical.kidneyCaution ? 20 : clinical.hypertension && isHighSodium ? 90 : clinical.hypertension ? 82 : isHighSodium ? 84 : 52,
    "WHO & AHA Dietary Guidance",
    "2023",
    // SAFETY: Do not push extra potassium aggressively for kidney disease without lab guidance.
    { include: !clinical.kidneyCaution },
  );

  add(
    "zincAnimalProtein",
    "bioavailability",
    "pairWithProtein",
    defaultWhyForContext(ctx),
    !ctx.isPlantBased && foods.hasNutsOrSeeds ? 64 : 43,
    "NIH Office of Dietary Supplements",
    "2023",
    { include: !ctx.isPlantBased },
  );

  add(
    "betaCaroteneChop",
    "bioavailability",
    "useHealthyFat",
    defaultWhyForContext(ctx),
    ai.lowProduceHistory ? 62 : 45,
    "J Nutr · Carotenoid Bioavailability",
    "2002",
  );

  add(
    "copperZincBalance",
    "bioavailability",
    "checkLabel",
    defaultWhyForContext(ctx),
    ctx.takesSupplements ? 63 : 41,
    "NIH Office of Dietary Supplements",
    "2023",
    { include: ctx.takesSupplements },
  );

  add(
    "ironAvoidBran",
    "bioavailability",
    "separateMeals",
    clinical.anemiaOrLowIron ? w("ironRiskProfile") : defaultWhyForContext(ctx),
    clinical.anemiaOrLowIron ? 81 : ctx.isPlantBased ? 60 : 42,
    "NIH Office of Dietary Supplements",
    "2024",
    { include: clinical.anemiaOrLowIron || ctx.isPlantBased || ctx.menstrualPhase },
  );

  add(
    "calciumVitaminDLink",
    "bioavailability",
    "morningLight",
    clinical.osteoporosis
      ? w("osteoporosisCare")
      : clinical.vitaminDLow
        ? w("vitDLowProfile")
        : defaultWhyForContext(ctx),
    clinical.osteoporosis ? 86 : clinical.vitaminDLow ? 78 : ctx.isOlderAdult ? 70 : 47,
    "NIH Office of Dietary Supplements",
    "2024",
  );

  add(
    "flaxGrindFresh",
    "bioavailability",
    "grindFresh",
    clinical.dyslipidemia
      ? w("dyslipidemiaCare")
      : ai.noFishHistory
        ? w("noFishHistory")
        : defaultWhyForContext(ctx),
    ai.noFishHistory || ctx.isPlantBased ? 73 : clinical.dyslipidemia ? 72 : 46,
    "Harvard T.H. Chan Nutrition Source",
    "2023",
  );

  add(
    "chiaSoakGel",
    "bioavailability",
    "soakAndRinse",
    isHighFiberGap
      ? w("fiberLowToday", { fiberG: fiberVal })
      : defaultWhyForContext(ctx),
    isHighFiberGap ? 69 : foods.hasNutsOrSeeds ? 64 : 46,
    "Functional Food & Satiety Reviews",
    "2021",
  );

  add(
    "warfarinConsistentK",
    "bioavailability",
    "regularMeals",
    w("warfarinCare"),
    92,
    "NIH ODS · Anticoagulation Guidance",
    "2024",
    { include: clinical.warfarinOrAnticoagulant },
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. FOOD SCIENCE (28)
  // ═══════════════════════════════════════════════════════════════════════════
  add(
    "whoFiberFloor",
    "food_science",
    "aim25gFiber",
    isHighFiberGap
      ? w("fiberLowToday", { fiberG: fiberVal })
      : isLow(ai.foodQuality)
        ? w("coachLowFoodQuality", { score: round1(ai.foodQuality!) })
        : defaultWhyForContext(ctx),
    isHighFiberGap ? 88 : isLow(ai.foodQuality) ? 75 : 53,
    "WHO Healthy Diet Fact Sheet",
    "2024",
    { params: { fiberG: fiberVal } },
  );

  add(
    "viscousFiberLdl",
    "food_science",
    "swapWholeGrain",
    clinical.dyslipidemia
      ? w("dyslipidemiaCare")
      : foods.hasOatsOrBarley
        ? w("legumesLogged")
        : defaultWhyForContext(ctx),
    clinical.dyslipidemia ? 89 : foods.hasOatsOrBarley ? 70 : 51,
    "Harvard T.H. Chan · AHA",
    "2023",
  );

  add(
    "wholeOverRefined",
    "food_science",
    "swapWholeGrain",
    isLow(ai.foodQuality)
      ? w("coachLowFoodQuality", { score: round1(ai.foodQuality!) })
      : clinical.diabetesOrInsulinResistance
        ? w("glycemicProfile")
        : defaultWhyForContext(ctx),
    clinical.diabetesOrInsulinResistance || clinical.fattyLiver ? 82 : isLow(ai.foodQuality) ? 74 : 55,
    "WHO · Dietary Guidelines",
    "2024",
  );

  add(
    "whoFreeSugarLimit",
    "food_science",
    "keepSugarLow",
    isHighSugar
      ? w("sugarHighToday", { sugarPct: sugarVal })
      : clinical.fattyLiver
        ? w("highFattyLiver")
        : defaultWhyForContext(ctx),
    isHighSugar ? 89 : clinical.fattyLiver || clinical.diabetesOrInsulinResistance ? 79 : 50,
    "WHO Guideline: Sugars Intake",
    "2015 / 2024",
    { params: { sugarPct: sugarVal }, include: isHighSugar || clinical.fattyLiver || clinical.diabetesOrInsulinResistance || foods.totalItems > 0 },
  );

  add(
    "liquidSugarSwap",
    "food_science",
    "cutLiquidSugar",
    foods.hasJuiceOrSugaryDrink
      ? w("sugarHighToday", { sugarPct: sugarVal })
      : clinical.fattyLiver
        ? w("highFattyLiver")
        : defaultWhyForContext(ctx),
    foods.hasJuiceOrSugaryDrink ? 88 : isHighSugar ? 78 : clinical.fattyLiver ? 72 : 47,
    "AHA Scientific Advisory",
    "2023",
  );

  add(
    "whoSodiumLimit",
    "food_science",
    "keepSodiumLow",
    isHighSodium
      ? w("sodiumHighToday", { sodiumMg: sodiumVal })
      : clinical.hypertension
        ? w("hypertensionCare")
        : defaultWhyForContext(ctx),
    isHighSodium && (clinical.hypertension || clinical.heartFailure || clinical.kidneyCaution)
      ? 92
      : isHighSodium
        ? 85
        : clinical.hypertension || clinical.corticosteroids
          ? 77
          : 49,
    "WHO Guideline: Sodium Intake",
    "2023",
    { params: { sodiumMg: sodiumVal }, include: isHighSodium || clinical.hypertension || clinical.heartFailure || clinical.kidneyCaution || clinical.corticosteroids || foods.totalItems > 0 },
  );

  add(
    "satFatSwap",
    "food_science",
    "useExtraVirgin",
    isHighSatFat
      ? w("satFatHighToday", { satFatPct: satFatVal })
      : clinical.dyslipidemia
        ? w("dyslipidemiaCare")
        : defaultWhyForContext(ctx),
    isHighSatFat && clinical.dyslipidemia ? 90 : isHighSatFat ? 84 : clinical.dyslipidemia ? 78 : 48,
    "WHO Saturated & Trans Fat Guideline",
    "2023",
    { params: { satFatPct: satFatVal }, include: isHighSatFat || clinical.dyslipidemia || foods.totalItems > 0 },
  );

  add(
    "transFatZero",
    "food_science",
    "swapTransFat",
    w("transFatLogged"),
    foods.transFatG > 0.2 ? 91 : 40,
    "WHO REPLACE / Trans Fat Limit",
    "2023",
    { include: foods.transFatG > 0.2 },
  );

  add(
    "upfSwapOne",
    "food_science",
    "swapProcessed",
    ai.upfCount > 0
      ? w("upfLoggedToday", { count: ai.upfCount })
      : isLow(ai.foodQuality)
        ? w("coachLowFoodQuality", { score: round1(ai.foodQuality!) })
        : defaultWhyForContext(ctx),
    ai.upfCount >= 2 ? 89 : ai.upfCount === 1 ? 82 : isLow(ai.foodQuality) ? 74 : 50,
    "AHA 2025 Advisory · WHO",
    "2025",
  );

  add(
    "rinseCannedBeans",
    "food_science",
    "rinseCanned",
    foods.hasCannedOrSaltyFood || isHighSodium
      ? w("sodiumHighToday", { sodiumMg: sodiumVal })
      : clinical.hypertension
        ? w("hypertensionCare")
        : defaultWhyForContext(ctx),
    foods.hasCannedOrSaltyFood ? 79 : isHighSodium || clinical.hypertension ? 70 : 48,
    "AHA Sodium Reduction Tips",
    "2024",
  );

  add(
    "legumeGrainCombo",
    "food_science",
    "pairWithProtein",
    ctx.isPlantBased ? w("plantBasedCooking") : defaultWhyForContext(ctx),
    ctx.isPlantBased ? 80 : foods.hasLegumesOrWholeGrains ? 63 : 45,
    "Nutritional Biochemistry · WHO",
    "2022",
  );

  add(
    "fattyFishTwice",
    "food_science",
    "eatTwoFish",
    ai.noFishHistory
      ? w("noFishHistory")
      : clinical.dyslipidemia
        ? w("dyslipidemiaCare")
        : defaultWhyForContext(ctx),
    ai.noFishHistory && !ctx.isPlantBased ? 81 : clinical.dyslipidemia && !ctx.isPlantBased ? 76 : 48,
    "AHA · ISSN Omega-3 Position",
    "2023 / 2025",
    { include: !ctx.isPlantBased },
  );

  add(
    "thirtyPlantsWeek",
    "food_science",
    "addOnePlant",
    ai.lowDiversityHistory
      ? w("lowDiversityHistory")
      : ai.lowProduceHistory
        ? w("lowProduceHistory")
        : defaultWhyForContext(ctx),
    ai.lowDiversityHistory ? 81 : ai.lowProduceHistory ? 74 : 54,
    "American Gut Project Cohort",
    "2018",
  );

  add(
    "prebioticAlliums",
    "food_science",
    "addPrebiotic",
    clinical.giRefluxOrIbs
      ? w("giComfort")
      : defaultWhyForContext(ctx),
    ctx.hasPoorSleep ? 65 : isHighFiberGap ? 68 : 49,
    "Sleep Foundation · Gut Reviews",
    "2024",
    { include: !ctx.giSymptoms },
  );

  add(
    "vinegarCarbMeal",
    "food_science",
    "addLemonJuice",
    clinical.diabetesOrInsulinResistance || clinical.pcos
      ? w("glycemicProfile")
      : foods.hasHeavyCarbMeal
        ? w("carbMealLogged")
        : defaultWhyForContext(ctx),
    clinical.diabetesOrInsulinResistance && !clinical.giRefluxOrIbs ? 78 : foods.hasHeavyCarbMeal && !clinical.giRefluxOrIbs ? 69 : 46,
    "Harvard T.H. Chan Nutrition Source",
    "2023",
    { include: !clinical.giRefluxOrIbs },
  );

  add(
    "extraVirginPolyphenols",
    "food_science",
    "useExtraVirgin",
    ctx.hasOliveOilPref || clinical.dyslipidemia
      ? w("heartHealthProfile")
      : defaultWhyForContext(ctx),
    clinical.dyslipidemia || clinical.hypertension ? 74 : ctx.hasOliveOilPref ? 66 : 52,
    "PREDIMED · AHA",
    "2018 / 2023",
  );

  add(
    "nutsDailyHandful",
    "food_science",
    "useUnsaltedNuts",
    clinical.dyslipidemia
      ? w("dyslipidemiaCare")
      : defaultWhyForContext(ctx),
    clinical.dyslipidemia ? 72 : !foods.hasNutsOrSeeds ? 58 : 46,
    "Harvard T.H. Chan Nutrition Source",
    "2023",
  );

  add(
    "berriesAnthocyanins",
    "food_science",
    "addOnePlant",
    ai.lowProduceHistory ? w("lowProduceHistory") : defaultWhyForContext(ctx),
    ai.lowProduceHistory ? 71 : sport.hasTrainingToday ? 60 : 51,
    "Harvard T.H. Chan Nutrition Source",
    "2023",
  );

  add(
    "oatsBetaGlucan",
    "food_science",
    "swapWholeGrain",
    clinical.dyslipidemia
      ? w("dyslipidemiaCare")
      : phase === "morning"
        ? w("morningPhase")
        : defaultWhyForContext(ctx),
    (clinical.dyslipidemia ? 75 : 50) + phaseBoost(phase, ["morning"], 12),
    "AHA · Soluble Fiber Guidance",
    "2023",
  );

  add(
    "wholeFruitOverJuice",
    "food_science",
    "wholeOverJuice",
    foods.hasJuiceOrSugaryDrink
      ? w("sugarHighToday", { sugarPct: sugarVal })
      : clinical.diabetesOrInsulinResistance
        ? w("glycemicProfile")
        : defaultWhyForContext(ctx),
    foods.hasJuiceOrSugaryDrink ? 84 : clinical.diabetesOrInsulinResistance ? 76 : 49,
    "WHO · Diabetes Cohort Analyses",
    "2024",
  );

  add(
    "coffeePolyphenols",
    "food_science",
    "checkLabel",
    foods.hasTeaOrCoffee ? w("teaOrCoffeeLogged") : defaultWhyForContext(ctx),
    foods.hasTeaOrCoffee ? 67 : 44,
    "Harvard T.H. Chan Nutrition Source",
    "2024",
    { include: foods.hasTeaOrCoffee },
  );

  add(
    "eggCholineNutrients",
    "food_science",
    "pairWithProtein",
    isPregnantOrPostpartum
      ? w("pregnantOrPostpartum")
      : foods.hasEggs
        ? w("generalDaily")
        : defaultWhyForContext(ctx),
    isPregnantOrPostpartum && !ctx.isPlantBased ? 80 : !ctx.isPlantBased && foods.hasEggs ? 64 : 44,
    "NIH ODS · Harvard Nutrition Source",
    "2023",
    { include: ctx.dietaryPattern !== "vegan" && !clinical.dyslipidemia },
  );

  add(
    "proteinQualityLeucine",
    "food_science",
    "pairWithProtein",
    foods.proteinGapG >= 25
      ? w("proteinGapToday", { proteinGapG: proteinGapVal })
      : ctx.isOlderAdult
        ? w("olderAdult")
        : defaultWhyForContext(ctx),
    foods.proteinGapG >= 25 && !clinical.kidneyCaution ? 78 : ctx.isOlderAdult || sport.discipline === "resistance" ? 69 : 48,
    "ISSN Protein Position Stand",
    "2017 / 2024",
    { include: !clinical.kidneyCaution },
  );

  add(
    "cookedVsRawColor",
    "food_science",
    "addOneVeggie",
    ai.lowProduceHistory ? w("lowProduceHistory") : defaultWhyForContext(ctx),
    ai.lowProduceHistory ? 68 : 50,
    "Harvard Healthy Eating Plate",
    "2023",
  );

  add(
    "cocoaFlavanols",
    "food_science",
    "swapProcessed",
    ctx.lutealPhase ? w("lutealPhase") : defaultWhyForContext(ctx),
    ctx.lutealPhase && !clinical.giRefluxOrIbs ? 70 : !clinical.giRefluxOrIbs ? 44 : 20,
    "Flavanol Endothelial Trials",
    "2022",
    { include: !clinical.giRefluxOrIbs && !clinical.migraine },
  );

  add(
    "fermentedDairyLactose",
    "food_science",
    "addOneServing",
    clinical.lactoseIntolerance ? w("lactoseCare") : defaultWhyForContext(ctx),
    clinical.lactoseIntolerance ? 88 : 40,
    "NIH NIDDK Lactose Guidance",
    "2023",
    { include: clinical.lactoseIntolerance && ctx.dietaryPattern !== "vegan" },
  );

  add(
    "seleniumBrazilian",
    "food_science",
    "eatTwoFish",
    clinical.thyroid ? w("thyroidCare") : defaultWhyForContext(ctx),
    clinical.thyroid ? 79 : 43,
    "NIH Office of Dietary Supplements",
    "2024",
  );

  add(
    "potassiumLowNaSnacks",
    "food_science",
    "keepSodiumLow",
    isHighSodium
      ? w("sodiumHighToday", { sodiumMg: sodiumVal })
      : clinical.hypertension
        ? w("hypertensionCare")
        : defaultWhyForContext(ctx),
    isHighSodium ? 76 : clinical.hypertension ? 74 : 47,
    "AHA Sodium-Potassium Guidance",
    "2023",
    { include: !clinical.kidneyCaution },
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. TIMING (28)
  // ═══════════════════════════════════════════════════════════════════════════
  add(
    "preWorkoutCarbs",
    "timing",
    "fuelBeforeRun",
    sport.durationMinutes >= 60
      ? w("longSession", { minutes: workoutMinVal })
      : w("generalDaily"),
    (sport.hasTrainingToday ? 78 : 30) + phaseBoost(phase, ["morning", "midday"], 10),
    "ACSM / ISSN Position Stand",
    "2016 / 2024",
    {
      include: sport.hasTrainingToday && workoutMinVal >= 30 && !ctx.isRamadan,
      isTimeSensitive: true,
      params: { minutes: workoutMinVal },
    },
  );

  add(
    "intraWorkoutFuel",
    "timing",
    "intraWorkoutFuel",
    w("longSession", { minutes: workoutMinVal }),
    86 + phaseBoost(phase, ["morning", "midday", "afternoon"], 6),
    "ISSN Endurance Guidelines",
    "2023",
    {
      include:
        sport.hasTrainingToday &&
        workoutMinVal >= 60 &&
        (sport.discipline === "endurance" || sport.discipline === "mixed") &&
        !ctx.isRamadan,
      isTimeSensitive: true,
    },
  );

  add(
    "postWorkoutCombo",
    "timing",
    "refuelFast",
    sport.setsCount >= 16
      ? w("highVolumeSets", { sets: sport.setsCount })
      : sport.discipline === "endurance"
        ? w("enduranceDay")
        : w("resistanceTrainingDay"),
    (sport.hasTrainingToday ? 79 : 30) + phaseBoost(phase, ["midday", "afternoon", "evening"], 9),
    "ISSN Nutrient Timing Stand",
    "2017",
    {
      include: sport.hasTrainingToday && !ctx.isRamadan,
      isTimeSensitive: true,
    },
  );

  add(
    "rapidDoubleSession",
    "timing",
    "refuelFast",
    w("longSession", { minutes: workoutMinVal }),
    sport.exertionTier === "high" && workoutMinVal >= 90 ? 83 : 42,
    "ISSN Nutrient Timing Stand",
    "2017",
    { include: sport.hasTrainingToday && sport.exertionTier === "high" && workoutMinVal >= 90 },
  );

  add(
    "breakfastProteinAnchor",
    "timing",
    "anchorBreakfast",
    foods.totalItems > 0 && foods.breakfastProtein < 18
      ? w("skewedProtein")
      : phase === "morning"
        ? w("morningPhase")
        : defaultWhyForContext(ctx),
    (foods.totalItems > 0 && foods.breakfastProtein < 18 ? 82 : 55) +
      phaseBoost(phase, ["morning"], 14),
    "Clinical Meal-Timing Trials",
    "2015 / 2022",
    { include: !ctx.isRamadan && !ctx.isNightShift },
  );

  add(
    "afternoonSlumpSnack",
    "timing",
    "midAfternoonPair",
    phase === "afternoon" ? w("afternoonPhase") : defaultWhyForContext(ctx),
    52 + phaseBoost(phase, ["afternoon"], 24),
    "Glycemic & Satiety Reviews",
    "2020",
    { include: !ctx.isRamadan, isTimeSensitive: phase === "afternoon" },
  );

  add(
    "noCoffeeEmptyStomach",
    "timing",
    "noEmptyCoffee",
    foods.hasTeaOrCoffee ? w("teaOrCoffeeLogged") : clinical.giRefluxOrIbs ? w("refluxCare") : defaultWhyForContext(ctx),
    (clinical.giRefluxOrIbs && foods.hasTeaOrCoffee ? 83 : foods.hasTeaOrCoffee ? 67 : 48) +
      phaseBoost(phase, ["morning"], 10),
    "Harvard T.H. Chan Nutrition Source",
    "2024",
    { include: foods.hasTeaOrCoffee || clinical.giRefluxOrIbs },
  );

  add(
    "consistentMealRhythm",
    "timing",
    "regularMeals",
    isLow(ai.recoveryAndTiming)
      ? w("coachLowTiming", { score: round1(ai.recoveryAndTiming!) })
      : clinical.migraine
        ? w("migraineCare")
        : defaultWhyForContext(ctx),
    clinical.migraine ? 81 : isLow(ai.recoveryAndTiming) ? 74 : 50,
    "Chrononutrition Reviews",
    "2023",
    { include: !ctx.isRamadan },
  );

  add(
    "weekendScheduleAnchor",
    "timing",
    "weekendAnchor",
    defaultWhyForContext(ctx),
    ctx.isWeekend ? 75 : 35,
    "Circadian Epidemiology Reviews",
    "2022",
    { include: ctx.isWeekend && !ctx.isRamadan && !ctx.isNightShift },
  );

  add(
    "avoidHugeGaps",
    "timing",
    "midAfternoonPair",
    ctx.isCutting ? w("cutGoal") : w("postMealGap"),
    ctx.isCutting && !ctx.isRamadan ? 68 : !ctx.isRamadan ? 49 : 20,
    "Behavioral Appetite Trials",
    "2021",
    { include: !ctx.isRamadan && ctx.mealsPerDay >= 3 },
  );

  add(
    "lunchFocusBalance",
    "timing",
    "plateMethod",
    phase === "midday"
      ? w("middayPhase")
      : ctx.isDeskWork
        ? w("deskWork")
        : defaultWhyForContext(ctx),
    50 + phaseBoost(phase, ["midday"], 22) + (ctx.isDeskWork ? 8 : 0),
    "Postprandial Alertness Studies",
    "2020",
    { include: !ctx.isRamadan },
  );

  add(
    "enduranceCarbLoadDay",
    "timing",
    "fuelBeforeRun",
    w("enduranceDay"),
    sport.discipline === "endurance" && sport.exertionTier === "high" ? 86 : 74,
    "ACSM / ISSN Endurance Stand",
    "2016 / 2024",
    { include: sport.hasTrainingToday && sport.discipline === "endurance" },
  );

  add(
    "restDayCarbScale",
    "timing",
    "plateMethod",
    sport.adherenceStatus === "missed"
      ? w("missedWorkout")
      : sport.discipline === "mobility"
        ? w("mobilityDay")
        : w("restDay"),
    sport.adherenceStatus === "missed" ? 78 : !sport.hasTrainingToday ? 60 : 30,
    "Periodized Nutrition Guidelines",
    "2021",
    { include: !sport.hasTrainingToday || sport.discipline === "mobility" },
  );

  add(
    "morningWaterFrontLoad",
    "timing",
    "sipSteadily",
    isLowWater
      ? w("waterGapLarge", { waterGapMl: waterGapVal })
      : w("morningPhase"),
    (isLowWater ? 79 : 54) + phaseBoost(phase, ["morning"], 13),
    "Physiological Hydration Guidance",
    "2023",
    {
      include: !clinical.heartFailure && !ctx.isRamadan && waterGapVal >= 250,
      isTimeSensitive: true,
      params: { waterGapMl: waterGapVal },
    },
  );

  add(
    "spreadWaterEvenly",
    "timing",
    "sipSteadily",
    isLow(ai.hydration)
      ? w("coachLowHydration", { score: round1(ai.hydration!) })
      : w("waterLowPct", { waterPct: waterPctVal }),
    isLow(ai.hydration) ? 84 : foods.waterPct < 60 ? 78 : 50,
    "ACSM Hydration Guidance",
    "2023",
    {
      include: !clinical.heartFailure && !ctx.isRamadan && foods.waterTargetMl > 0,
      params: { waterPct: waterPctVal },
    },
  );

  add(
    "ramadanSuhoorSlow",
    "timing",
    "regularMeals",
    w("ramadanMode"),
    92,
    "WHO Ramadan Nutrition Guidance",
    "2024",
    { include: ctx.isRamadan },
  );

  add(
    "ramadanIftarGentle",
    "timing",
    "twentyMinMeal",
    w("ramadanMode"),
    91,
    "WHO Ramadan Nutrition Guidance",
    "2024",
    { include: ctx.isRamadan },
  );

  add(
    "nightShiftAnchor",
    "timing",
    "regularMeals",
    w("nightShiftMode"),
    92,
    "CDC / NIOSH Shift-Work Guidance",
    "2023",
    { include: ctx.isNightShift },
  );

  add(
    "preRunLowFiber",
    "timing",
    "fuelBeforeRun",
    w("enduranceDay"),
    sport.discipline === "endurance" ? 73 : 42,
    "Sports Gastroenterology Consensus",
    "2020",
    { include: sport.hasTrainingToday && sport.discipline === "endurance" && !ctx.isRamadan },
  );

  add(
    "waterWithCreatine",
    "timing",
    "sipSteadily",
    w("takesSupplementsGeneral"),
    sport.discipline === "resistance" || sport.discipline === "explosive" ? 71 : 50,
    "ISSN Creatine Position Stand",
    "2017",
    { include: ctx.takesSupplements && !clinical.kidneyCaution && !clinical.heartFailure && sport.hasTrainingToday },
  );

  add(
    "olderAdultProteinDose",
    "timing",
    "spreadAcrossMeals",
    w("olderAdult"),
    ctx.isOlderAdult ? 83 : 30,
    "ESPEN Geriatric Nutrition Guideline",
    "2022",
    {
      include: ctx.isOlderAdult && !clinical.kidneyCaution,
      params: { meals: ctx.mealsPerDay },
    },
  );

  add(
    "glycemicLateNightAvoid",
    "timing",
    "frontLoadCalories",
    clinical.diabetesOrInsulinResistance || clinical.pcos
      ? w("glycemicProfile")
      : phase === "evening" || phase === "night"
        ? w("nightPhase")
        : defaultWhyForContext(ctx),
    (clinical.diabetesOrInsulinResistance || clinical.pcos ? 79 : 50) +
      phaseBoost(phase, ["evening", "night"], 11),
    "Circadian Nutrition Trials",
    "2020",
    { include: !ctx.isRamadan && !ctx.isNightShift },
  );

  add(
    "hydrationPreWorkout",
    "timing",
    "sipSteadily",
    w("heatOrHydration"),
    (sport.hasTrainingToday ? 71 : 30) + phaseBoost(phase, ["morning", "midday"], 8),
    "ACSM / ISSN Pre-Exercise Fluid",
    "2023",
    {
      include: sport.hasTrainingToday && !clinical.heartFailure && !ctx.isRamadan,
      isTimeSensitive: true,
    },
  );

  add(
    "electrolyteHotDay",
    "timing",
    "addElectrolytes",
    w("sweatHighToday", { sweatMin: sweatVal }),
    sweatVal >= 60 ? 86 : 74,
    "ACSM Exercise Hydration Stand",
    "2023",
    {
      include: sweatVal >= 35 && !clinical.heartFailure && !clinical.kidneyCaution && !clinical.hypertension && !ctx.isRamadan,
      params: { sweatMin: sweatVal },
    },
  );

  add(
    "gallbladderSmallFat",
    "timing",
    "regularMeals",
    w("gallbladderCare"),
    89,
    "Clinical Biliary Nutrition Guidance",
    "2023",
    { include: clinical.gallbladderCare },
  );

  add(
    "thyroidMedGap",
    "timing",
    "waitTwoHours",
    w("thyroidCare"),
    90,
    "Endocrine Society Levothyroxine Guide",
    "2023",
    { include: clinical.thyroid },
  );

  add(
    "spaceFattyMealSleep",
    "timing",
    "finishThreeHoursEarly",
    clinical.giRefluxOrIbs
      ? w("refluxCare")
      : phase === "evening" || phase === "night"
        ? w("nightPhase")
        : defaultWhyForContext(ctx),
    (clinical.giRefluxOrIbs ? 85 : 53) + phaseBoost(phase, ["evening", "night"], 14),
    "ACG GERD & Sleep Studies",
    "2022",
    { include: !ctx.isRamadan },
  );

  add(
    "spacingForFocus",
    "timing",
    "regularMeals",
    w("mealsPerDayConfigured", { meals: ctx.mealsPerDay }),
    ctx.mealsPerDay >= 3 && ctx.mealsPerDay <= 5 ? 51 : 40,
    "ISSN Protein-Pacing Guidance",
    "2018",
    { include: !ctx.isRamadan },
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // 4. BEHAVIOR (28)
  // ═══════════════════════════════════════════════════════════════════════════
  add(
    "hungerVsThirstCheck",
    "behavior",
    "pauseAndCheck",
    isLowWater
      ? w("waterLowPct", { waterPct: waterPctVal })
      : defaultWhyForContext(ctx),
    isLowWater ? 74 : ctx.isCutting ? 65 : 49,
    "Behavioral Appetite Reviews",
    "2020",
    { include: !clinical.heartFailure && !ctx.isRamadan },
  );

  add(
    "hungerScalePause",
    "behavior",
    "pauseAndCheck",
    ctx.hasHighStress ? w("stressDay") : defaultWhyForContext(ctx),
    ctx.hasHighStress ? 75 : ctx.isCutting ? 64 : 47,
    "Mindful-Eating Interventions",
    "2021",
  );

  add(
    "stopAtEightyPct",
    "behavior",
    "stopAt80",
    ctx.isCutting ? w("cutGoal") : clinical.glp1Medication ? w("glp1Care") : defaultWhyForContext(ctx),
    clinical.glp1Medication ? 81 : ctx.isCutting ? 70 : 48,
    "Satiety-Delay Research",
    "2019",
  );

  add(
    "plateTemplateHalfVeg",
    "behavior",
    "plateMethod",
    isLow(ai.macroAlignment)
      ? w("coachLowMacros", { score: round1(ai.macroAlignment!) })
      : ai.lowProduceHistory
        ? w("lowProduceHistory")
        : defaultWhyForContext(ctx),
    isLow(ai.macroAlignment) ? 80 : ai.lowProduceHistory ? 72 : 57,
    "Harvard Healthy Eating Plate",
    "2024",
  );

  add(
    "smallerPlateCue",
    "behavior",
    "stopAt80",
    ctx.isCutting ? w("cutGoal") : defaultWhyForContext(ctx),
    ctx.isCutting ? 67 : 44,
    "Food-Environment Meta-Analyses",
    "2019",
    { include: !ctx.isBulking },
  );

  add(
    "shopGroceryPerimeter",
    "behavior",
    "shopPerimeter",
    ai.upfCount > 0
      ? w("upfLoggedToday", { count: ai.upfCount })
      : defaultWhyForContext(ctx),
    ai.upfCount > 0 ? 70 : ctx.isWeekend ? 65 : 46,
    "WHO & AHA Shopping Guidance",
    "2024",
  );

  add(
    "labelTopThree",
    "behavior",
    "checkLabel",
    ai.upfCount > 0
      ? w("upfLoggedToday", { count: ai.upfCount })
      : isHighSugar || isHighSodium
        ? w("sugarHighToday", { sugarPct: sugarVal })
        : defaultWhyForContext(ctx),
    ai.upfCount > 0 || isHighSugar ? 73 : 48,
    "WHO / AHA Nutrition Literacy",
    "2024",
  );

  add(
    "visibleFruitBowl",
    "behavior",
    "addOnePlant",
    ai.lowProduceHistory ? w("lowProduceHistory") : defaultWhyForContext(ctx),
    ai.lowProduceHistory ? 66 : 45,
    "Choice-Architecture Trials",
    "2019",
  );

  add(
    "restaurantOrderFirst",
    "behavior",
    "orderSmart",
    isHighSodium ? w("sodiumHighToday", { sodiumMg: sodiumVal }) : defaultWhyForContext(ctx),
    ctx.isWeekend ? 66 : isHighSodium ? 69 : 46,
    "AHA Dining-Out Tips",
    "2024",
  );

  add(
    "cravingTenMinSurf",
    "behavior",
    "pauseAndCheck",
    ctx.lutealPhase
      ? w("lutealPhase")
      : ctx.hasPoorSleep
        ? w("poorSleepDay")
        : ctx.hasHighStress
          ? w("stressDay")
          : defaultWhyForContext(ctx),
    ctx.lutealPhase || ctx.hasPoorSleep ? 74 : ctx.isCutting ? 63 : 45,
    "Behavioral Urge-Surfing Studies",
    "2020",
  );

  add(
    "chewThoroughly",
    "behavior",
    "twentyMinMeal",
    clinical.glp1Medication ? w("glp1Care") : defaultWhyForContext(ctx),
    clinical.glp1Medication ? 77 : ctx.giSymptoms ? 68 : 47,
    "Clinical Chewing & Satiety Trials",
    "2018",
  );

  add(
    "kitchenCloseCue",
    "behavior",
    "herbalTeaNight",
    phase === "evening" || phase === "night" ? w("nightPhase") : defaultWhyForContext(ctx),
    (ctx.isCutting ? 61 : 45) + phaseBoost(phase, ["evening", "night"], 15),
    "Implementation-Intention Research",
    "2020",
    { include: !ctx.isRamadan && !ctx.isNightShift && !ctx.isBulking },
  );

  add(
    "eatSeatedAtTable",
    "behavior",
    "putScreensAway",
    ctx.isPhysicalWork ? w("physicalWork") : defaultWhyForContext(ctx),
    ctx.hasHighStress ? 66 : 46,
    "Eating-Context Studies",
    "2018",
  );

  add(
    "snackPairingRule",
    "behavior",
    "midAfternoonPair",
    clinical.pcos
      ? w("pcosCare")
      : clinical.diabetesOrInsulinResistance
        ? w("glycemicProfile")
        : defaultWhyForContext(ctx),
    clinical.pcos || clinical.diabetesOrInsulinResistance ? 78 : isLow(ai.macroAlignment) ? 68 : 50,
    "Combined Macronutrient Trials",
    "2021",
  );

  add(
    "logRightAfterMeal",
    "behavior",
    "logRightAway",
    foods.totalItems === 0 ? w("noMealsYet") : w("consistentLogging"),
    foods.totalItems === 0 ? 74 : 46,
    "Self-Monitoring Behavior Trials",
    "2019",
  );

  add(
    "singleIngredientSwap",
    "behavior",
    "swapProcessed",
    ai.upfCount > 0
      ? w("upfLoggedToday", { count: ai.upfCount })
      : isLow(ai.foodQuality)
        ? w("coachLowFoodQuality", { score: round1(ai.foodQuality!) })
        : defaultWhyForContext(ctx),
    isLow(ai.foodQuality) ? 76 : 51,
    "AHA Healthy Eating Guidance",
    "2024",
  );

  add(
    "mindfulFirstThreeBites",
    "behavior",
    "twentyMinMeal",
    defaultWhyForContext(ctx),
    ctx.isCutting ? 57 : 42,
    "Sensory-Specific Satiety Research",
    "2017",
  );

  add(
    "packTravelSnackKit",
    "behavior",
    "packBackup",
    ctx.isPhysicalWork ? w("physicalWork") : defaultWhyForContext(ctx),
    ctx.isPhysicalWork ? 66 : 46,
    "Environmental-Planning Studies",
    "2020",
  );

  add(
    "socialEventBuffer",
    "behavior",
    "midAfternoonPair",
    defaultWhyForContext(ctx),
    ctx.isWeekend ? 68 : 42,
    "Restraint-Disinhibition Studies",
    "2018",
    { include: !ctx.isRamadan },
  );

  add(
    "selfCompassionReset",
    "behavior",
    "pauseAndCheck",
    sport.adherenceStatus === "missed"
      ? w("missedWorkout")
      : ai.overall !== null && ai.overall < 5
        ? w("coachLowFoodQuality", { score: aiScoreVal })
        : defaultWhyForContext(ctx),
    sport.adherenceStatus === "missed" || (ai.overall !== null && ai.overall < 5) ? 79 : 44,
    "Psychological Weight-Management",
    "2021",
  );

  add(
    "celebrateHabitStreak",
    "behavior",
    "celebrateWin",
    w("coachHighScore", { score: aiScoreVal }),
    82,
    "Habit-Formation Science",
    "2020",
    {
      include: ai.overall !== null && ai.overall >= 8,
      params: { aiScore: aiScoreVal },
    },
  );

  add(
    "coachFocusWeakest",
    "behavior",
    "reviewCoach",
    weakestCoach?.key === "foodQuality"
      ? w("coachLowFoodQuality", { score: round1(weakestCoach.score) })
      : weakestCoach?.key === "macros"
        ? w("coachLowMacros", { score: round1(weakestCoach.score) })
        : weakestCoach?.key === "hydration"
          ? w("coachLowHydration", { score: round1(weakestCoach.score) })
          : weakestCoach?.key === "micros"
            ? w("coachLowMicros", { score: round1(weakestCoach.score) })
            : w("coachLowTiming", { score: round1(weakestCoach?.score ?? 5) }),
    80,
    "Goal-Setting & Adherence Research",
    "2019",
    {
      include: ai.overall !== null && ai.overall < 7.2 && weakestCoach !== null,
      params: { aiScore: aiScoreVal },
    },
  );

  add(
    "stressEatPause",
    "behavior",
    "breathBeforeMeal",
    w("stressDay"),
    ctx.hasHighStress ? 83 : 42,
    "Autonomic Breathing Studies",
    "2021",
    { include: ctx.hasHighStress || clinical.giRefluxOrIbs },
  );

  add(
    "reduceDistractionDesk",
    "behavior",
    "putScreensAway",
    w("deskWork"),
    (ctx.isDeskWork ? 68 : 42) + phaseBoost(phase, ["midday"], 10),
    "Occupational & Attentive-Eating",
    "2019",
    { include: ctx.isDeskWork },
  );

  add(
    "swapSaltForCitrus",
    "behavior",
    "seasonWithHerbs",
    isHighSodium
      ? w("sodiumHighToday", { sodiumMg: sodiumVal })
      : clinical.hypertension
        ? w("hypertensionCare")
        : defaultWhyForContext(ctx),
    isHighSodium ? 78 : clinical.hypertension ? 74 : 49,
    "WHO & AHA Culinary Guidance",
    "2023",
  );

  add(
    "drinkZeroSugarHabit",
    "behavior",
    "cutLiquidSugar",
    ctx.isDeskWork ? w("deskWork") : defaultWhyForContext(ctx),
    foods.hasJuiceOrSugaryDrink ? 77 : ctx.isDeskWork ? 60 : 45,
    "Habit-Loop Beverage Literature",
    "2020",
  );

  add(
    "addOneExtraVeg",
    "behavior",
    "addOneVeggie",
    ai.lowProduceHistory
      ? w("lowProduceHistory")
      : isHighFiberGap
        ? w("fiberLowToday", { fiberG: fiberVal })
        : defaultWhyForContext(ctx),
    ai.lowProduceHistory ? 78 : isHighFiberGap ? 72 : 53,
    "WHO Fruit & Vegetable Floor (≥400g)",
    "2024",
  );

  add(
    "planFirstMealTonight",
    "behavior",
    "planTomorrow",
    phase === "evening" || phase === "night" ? w("nightPhase") : defaultWhyForContext(ctx),
    48 + phaseBoost(phase, ["evening", "night"], 19),
    "Implementation-Intention Research",
    "2020",
    { isTimeSensitive: phase === "evening" || phase === "night" },
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // 5. RECOVERY (26)
  // ═══════════════════════════════════════════════════════════════════════════
  add(
    "morningSunlight",
    "recovery",
    "morningLight",
    ctx.poorWakeFeeling
      ? w("poorWakeFeeling")
      : ctx.hasPoorSleep
        ? w("poorSleepDay")
        : w("morningPhase"),
    (ctx.hasPoorSleep || ctx.poorWakeFeeling ? 76 : 52) +
      phaseBoost(phase, ["morning"], 18),
    "Sleep Foundation Circadian Guide",
    "2024",
    { include: !ctx.isNightShift, isTimeSensitive: phase === "morning" },
  );

  add(
    "digitalSunset",
    "recovery",
    "dimScreens",
    ctx.hasPoorSleep
      ? w("poorSleepDay")
      : phase === "evening" || phase === "night"
        ? w("nightPhase")
        : defaultWhyForContext(ctx),
    (ctx.hasPoorSleep ? 77 : 49) + phaseBoost(phase, ["evening", "night"], 18),
    "Sleep Foundation",
    "2024",
    { isTimeSensitive: phase === "evening" || phase === "night" },
  );

  add(
    "consistentWakeTime",
    "recovery",
    "consistentWake",
    ctx.hasPoorSleep ? w("poorSleepDay") : defaultWhyForContext(ctx),
    ctx.isWeekend || ctx.hasPoorSleep ? 71 : 47,
    "CDC & Sleep Foundation",
    "2024",
    { include: !ctx.isNightShift },
  );

  add(
    "sleepDebtAppetite",
    "recovery",
    "anchorBreakfast",
    w("sleepHoursLow", { sleepHours: sleepVal }),
    ctx.hasPoorSleep ? 88 : 25,
    "Controlled Sleep-Restriction Trials",
    "2022",
    {
      include: ctx.hasPoorSleep,
      params: { sleepHours: sleepVal },
    },
  );

  add(
    "powerNapShort",
    "recovery",
    "shortNap",
    ctx.lowEnergy ? w("lowEnergyDay") : w("poorSleepDay"),
    (ctx.hasPoorSleep || ctx.lowEnergy ? 69 : 40) + phaseBoost(phase, ["midday", "afternoon"], 12),
    "Sleep Foundation",
    "2024",
    { include: (ctx.hasPoorSleep || ctx.lowEnergy) && !isPastDay, isTimeSensitive: true },
  );

  add(
    "rehydrate125PostSweat",
    "recovery",
    "rehydrate125",
    w("sweatHighToday", { sweatMin: sweatVal }),
    sweatVal >= 60 ? 85 : 74,
    "ACSM / ISSN Recovery Guidelines",
    "2023",
    {
      include: sweatVal >= 35 && !clinical.heartFailure && !ctx.isRamadan,
      params: { sweatMin: sweatVal },
    },
  );

  add(
    "omega3Soreness",
    "recovery",
    "eatTwoFish",
    sport.setsCount >= 14
      ? w("highVolumeSets", { sets: sport.setsCount })
      : ai.noFishHistory
        ? w("noFishHistory")
        : defaultWhyForContext(ctx),
    sport.hasTrainingToday && ai.noFishHistory ? 78 : sport.hasTrainingToday ? 64 : 44,
    "ISSN Omega-3 Recovery Update",
    "2025",
  );

  add(
    "avoidMegaAntioxAroundTrain",
    "recovery",
    "avoidHighAntiox",
    w("takesSupplementsGeneral"),
    sport.hasTrainingToday && ctx.takesSupplements ? 73 : 42,
    "ISSN Exercise Adaptation Guidance",
    "2023",
    { include: ctx.takesSupplements && sport.hasTrainingToday },
  );

  add(
    "alcoholSleepWarning",
    "recovery",
    "sipSteadily",
    w("alcoholLoggedToday"),
    92,
    "Sleep Medicine REM Reviews",
    "2023",
    { include: foods.alcoholG >= 5 },
  );

  add(
    "tartCherryPolyphenols",
    "recovery",
    "addOnePlant",
    sport.setsCount >= 16
      ? w("highVolumeSets", { sets: sport.setsCount })
      : w("longSession", { minutes: workoutMinVal }),
    sport.exertionTier === "high" ? 71 : 48,
    "Sports Nutrition Polyphenol Trials",
    "2021",
    { include: sport.hasTrainingToday && (sport.exertionTier === "high" || sport.setsCount >= 14) },
  );

  add(
    "magnesiumDinnerFoods",
    "recovery",
    "eveningWindDown",
    ctx.hasPoorSleep ? w("poorSleepDay") : phase === "evening" ? w("nightPhase") : defaultWhyForContext(ctx),
    (ctx.hasPoorSleep ? 73 : 48) + phaseBoost(phase, ["evening"], 10),
    "NIH Office of Dietary Supplements",
    "2024",
  );

  add(
    "eveningHerbalTea",
    "recovery",
    "herbalTeaNight",
    isHighCaffeine
      ? w("caffeineHighToday", { caffeineMg: caffeineVal })
      : phase === "evening" || phase === "night"
        ? w("nightPhase")
        : defaultWhyForContext(ctx),
    (isHighCaffeine ? 82 : 46) + phaseBoost(phase, ["evening", "night"], 15),
    "Sleep Foundation",
    "2024",
    { isTimeSensitive: phase === "evening" || phase === "night" },
  );

  add(
    "coolDarkBedroom",
    "recovery",
    "coolBedroom",
    ctx.hasPoorSleep ? w("poorSleepDay") : defaultWhyForContext(ctx),
    (ctx.hasPoorSleep ? 72 : 44) + phaseBoost(phase, ["night"], 16),
    "CDC & Sleep Foundation",
    "2024",
    { isTimeSensitive: phase === "night" },
  );

  add(
    "activeRecoveryWalk",
    "recovery",
    "walkTenMinutes",
    sport.steps < 5000
      ? w("stepsLowToday", { steps: sport.steps })
      : w("restDay"),
    !sport.hasTrainingToday && sport.steps < 5500 ? 73 : !sport.hasTrainingToday ? 58 : 35,
    "WHO Physical-Activity Guidelines",
    "2020",
  );

  add(
    "hourlyMoveBreak",
    "recovery",
    "standAndStretch",
    ctx.isDeskWork
      ? w("deskWork")
      : w("stepsLowToday", { steps: sport.steps }),
    ctx.isDeskWork ? 74 : sport.steps < 5000 ? 67 : 44,
    "WHO Sedentary-Behavior Guidelines",
    "2020",
    { include: ctx.isDeskWork || sport.steps < 6000 },
  );

  add(
    "menstrualIronComfort",
    "recovery",
    "gentleFoods",
    w("menstrualPhase"),
    90,
    "WHO & NIH ODS",
    "2024",
    { include: ctx.menstrualPhase },
  );

  add(
    "lutealAppetiteSupport",
    "recovery",
    "aim25gFiber",
    w("lutealPhase"),
    86,
    "Cycle Physiology Reviews",
    "2022",
    { include: ctx.lutealPhase },
  );

  add(
    "lowEnergyDiagnostic",
    "recovery",
    "checkPeeColor",
    w("lowEnergyDay"),
    84,
    "Clinical Fatigue Evaluation Guide",
    "2023",
    {
      include: ctx.lowEnergy || ctx.poorWakeFeeling,
      params: { waterPct: waterPctVal },
    },
  );

  add(
    "headacheHydrationCheck",
    "recovery",
    "sipSteadily",
    ctx.headache ? w("headacheDay") : w("migraineCare"),
    ctx.headache ? 88 : 79,
    "Clinical Headache Prevention Guide",
    "2023",
    { include: ctx.headache || clinical.migraine },
  );

  add(
    "giGentleRecovery",
    "recovery",
    "gentleFoods",
    ctx.giSymptoms ? w("giSymptomDay") : w("giComfort"),
    ctx.giSymptoms ? 90 : 72,
    "Clinical Gastroenterology Guidance",
    "2023",
    { include: ctx.giSymptoms || clinical.giRefluxOrIbs },
  );

  add(
    "lateHardExerciseBuffer",
    "recovery",
    "eveningWindDown",
    w("nightPhase"),
    76,
    "Sleep & Exercise Timing Studies",
    "2022",
    { include: ctx.hasEveningWorkout && sport.hasTrainingToday && !isPastDay, isTimeSensitive: true },
  );

  add(
    "urineHydrationCue",
    "recovery",
    "checkPeeColor",
    isLowWater ? w("waterLowPct", { waterPct: waterPctVal }) : defaultWhyForContext(ctx),
    isLowWater ? 71 : sport.hasTrainingToday ? 58 : 45,
    "ACSM Athletic Hydration Stand",
    "2023",
    { include: !clinical.heartFailure },
  );

  add(
    "cutSleepMuscleShield",
    "recovery",
    "coolBedroom",
    ctx.hasPoorSleep ? w("poorSleepDay") : w("fastCutPace"),
    ctx.isCutting && ctx.hasPoorSleep ? 87 : ctx.fastCutPace ? 75 : 58,
    "Nedeltcheva et al., Ann Intern Med",
    "2010",
    { include: ctx.isCutting },
  );

  add(
    "nightSmallSipsOnly",
    "recovery",
    "coolBedroom",
    w("nightPhase"),
    66,
    "Sleep-Hygiene Fluid Guidance",
    "2023",
    { include: phase === "night" && !ctx.isRamadan && !isPastDay, isTimeSensitive: true },
  );

  add(
    "goutHydrationPurine",
    "recovery",
    "sipSteadily",
    w("goutCare"),
    90,
    "ACR Gout Dietary Guidelines",
    "2023",
    { include: clinical.gout },
  );

  add(
    "kidneyProteinCaution",
    "recovery",
    "checkLabel",
    w("kidneyCare"),
    92,
    "KDIGO Nephrology Nutrition Guide",
    "2024",
    { include: clinical.kidneyCaution },
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // 6. PREP (26)
  // ═══════════════════════════════════════════════════════════════════════════
  add(
    "batchCookLeanProtein",
    "prep",
    "prepAhead",
    foods.proteinGapG >= 25
      ? w("proteinGapToday", { proteinGapG: proteinGapVal })
      : defaultWhyForContext(ctx),
    ctx.isWeekend ? 74 : foods.proteinGapG >= 25 ? 69 : 48,
    "Meal-Prep Cohort Studies",
    "2020",
  );

  add(
    "preWashCutVeggies",
    "prep",
    "addOneVeggie",
    ai.lowProduceHistory ? w("lowProduceHistory") : defaultWhyForContext(ctx),
    ai.lowProduceHistory ? 71 : 47,
    "Behavioral Produce-Prep Studies",
    "2019",
  );

  add(
    "freezeBerrySpinach",
    "prep",
    "useFrozenProduce",
    ai.lowProduceHistory ? w("lowProduceHistory") : defaultWhyForContext(ctx),
    ai.lowProduceHistory ? 67 : 45,
    "Nutrient-Retention Frozen Studies",
    "2017",
  );

  add(
    "overnightOatsPrep",
    "prep",
    "prepAhead",
    phase === "evening" || phase === "night" ? w("nightPhase") : defaultWhyForContext(ctx),
    (isHighFiberGap ? 64 : 46) + phaseBoost(phase, ["evening", "night"], 12),
    "Advance Breakfast Prep Studies",
    "2020",
  );

  add(
    "marinateBeforeGrill",
    "prep",
    "marinateFirst",
    defaultWhyForContext(ctx),
    !ctx.isPlantBased ? 56 : 30,
    "Harvard T.H. Chan Nutrition Source",
    "2023",
    { include: !ctx.isPlantBased },
  );

  add(
    "moistHeatAges",
    "prep",
    "useMoistHeat",
    clinical.diabetesOrInsulinResistance
      ? w("glycemicProfile")
      : clinical.fattyLiver
        ? w("highFattyLiver")
        : defaultWhyForContext(ctx),
    clinical.diabetesOrInsulinResistance || clinical.fattyLiver ? 74 : 49,
    "Dietary AGEs & Cooking Guidance",
    "2021",
  );

  add(
    "preFillDeskBottle",
    "prep",
    "sipSteadily",
    w("waterGapLarge", { waterGapMl: waterGapVal }),
    isLowWater && waterGapVal >= 1000 ? 85 : isLowWater ? 79 : 51,
    "Cue-Based Hydration Studies",
    "2021",
    {
      include: !clinical.heartFailure && !ctx.isRamadan && waterGapVal >= 250,
      params: { waterGapMl: waterGapVal },
    },
  );

  add(
    "measureCookingOil",
    "prep",
    "measureOil",
    ctx.isCutting ? w("cutGoal") : defaultWhyForContext(ctx),
    ctx.isCutting ? 68 : 44,
    "Energy-Density Nutrition Research",
    "2019",
    { include: !ctx.isBulking },
  );

  add(
    "storeOliveOilDark",
    "prep",
    "storeDarkCool",
    ctx.hasOliveOilPref ? w("heartHealthProfile") : defaultWhyForContext(ctx),
    ctx.hasOliveOilPref ? 60 : 41,
    "Food-Chemistry Stability Studies",
    "2020",
  );

  add(
    "washBerriesDry",
    "prep",
    "washBerriesDry",
    defaultWhyForContext(ctx),
    foods.hasBerriesOrFruit ? 57 : 40,
    "USDA Produce Food-Safety Guide",
    "2023",
  );

  add(
    "planTwoFishNights",
    "prep",
    "eatTwoFish",
    w("noFishHistory"),
    ai.noFishHistory && !ctx.isPlantBased ? 77 : 44,
    "AHA Weekly Fish Guidance",
    "2023",
    { include: !ctx.isPlantBased },
  );

  add(
    "extraLentilsSalad",
    "prep",
    "aim25gFiber",
    isHighFiberGap
      ? w("fiberLowToday", { fiberG: fiberVal })
      : ctx.isPlantBased
        ? w("plantBasedCooking")
        : defaultWhyForContext(ctx),
    ctx.isPlantBased || isHighFiberGap ? 69 : 46,
    "WHO Fiber & Pulse Prep",
    "2024",
  );

  add(
    "portionSnacksBags",
    "prep",
    "useUnsaltedNuts",
    ctx.isCutting ? w("cutGoal") : defaultWhyForContext(ctx),
    ctx.isCutting ? 64 : 43,
    "Portion-Control Trials",
    "2018",
    { include: !ctx.isBulking },
  );

  add(
    "lemonAfterCooking",
    "prep",
    "addLemonJuice",
    isHighSodium ? w("sodiumHighToday", { sodiumMg: sodiumVal }) : defaultWhyForContext(ctx),
    isHighSodium || foods.hasIronFoodOrSupplement ? 67 : 49,
    "Culinary Vitamin C Retention",
    "2020",
  );

  add(
    "herbsUprightWater",
    "prep",
    "seasonWithHerbs",
    defaultWhyForContext(ctx),
    ai.lowDiversityHistory ? 56 : 41,
    "Culinary Herb Preservation",
    "2021",
  );

  add(
    "steamCruciferousShort",
    "prep",
    "steamLightly",
    foods.hasCruciferous ? w("cruciferousLogged") : defaultWhyForContext(ctx),
    foods.hasCruciferous ? 74 : 45,
    "Food-Science Vitamin Retention",
    "2018",
  );

  add(
    "dryRoastNutsGentle",
    "prep",
    "useUnsaltedNuts",
    isHighSodium ? w("sodiumHighToday", { sodiumMg: sodiumVal }) : defaultWhyForContext(ctx),
    foods.hasNutsOrSeeds ? 60 : 44,
    "AHA & Harvard Nutrition Source",
    "2023",
  );

  add(
    "deskEmergencyDrawer",
    "prep",
    "packBackup",
    w("deskWork"),
    ctx.isDeskWork ? 65 : 42,
    "Workplace Choice Architecture",
    "2020",
  );

  add(
    "packPostWorkoutBottle",
    "prep",
    "packBackup",
    sport.hasTrainingToday ? w("resistanceTrainingDay") : defaultWhyForContext(ctx),
    sport.hasTrainingToday && !clinical.heartFailure ? 64 : 38,
    "Exercise Preparation Studies",
    "2020",
    { include: sport.hasTrainingToday && !clinical.heartFailure },
  );

  add(
    "keepFrozenEdamame",
    "prep",
    "useFrozenProduce",
    ctx.isPlantBased ? w("plantBasedCooking") : defaultWhyForContext(ctx),
    ctx.isPlantBased ? 71 : 45,
    "Soy Protein & Folate Reviews",
    "2021",
  );

  add(
    "makeJarDressing",
    "prep",
    "useExtraVirgin",
    isHighSodium ? w("sodiumHighToday", { sodiumMg: sodiumVal }) : defaultWhyForContext(ctx),
    isHighSodium || clinical.hypertension ? 66 : 47,
    "WHO / AHA Dressing Swaps",
    "2023",
  );

  add(
    "coolLeftoversSafely",
    "prep",
    "prepAhead",
    foods.hasRiceOrPotato ? w("riceOrPotatoLogged") : defaultWhyForContext(ctx),
    foods.hasRiceOrPotato ? 63 : 41,
    "WHO / CDC Food-Safety Guide",
    "2024",
  );

  add(
    "reheatSteamingHot",
    "prep",
    "chillAndReheat",
    foods.hasRiceOrPotato ? w("riceOrPotatoLogged") : defaultWhyForContext(ctx),
    foods.hasRiceOrPotato ? 65 : 40,
    "CDC · Sonia et al. (RS3)",
    "2015 / 2024",
  );

  add(
    "keepSpiceRackReady",
    "prep",
    "seasonWithHerbs",
    clinical.hypertension ? w("hypertensionCare") : defaultWhyForContext(ctx),
    clinical.hypertension ? 68 : 45,
    "AHA Sodium-Reduction Advice",
    "2023",
  );

  add(
    "prepCinnamonOats",
    "prep",
    "keepSugarLow",
    isHighSugar ? w("sugarHighToday", { sugarPct: sugarVal }) : defaultWhyForContext(ctx),
    isHighSugar ? 68 : foods.hasOatsOrBarley ? 61 : 43,
    "Flavor-Substitution Strategies",
    "2021",
  );

  add(
    "hydrationPairWithCoffee",
    "prep",
    "sipSteadily",
    foods.hasTeaOrCoffee ? w("teaOrCoffeeLogged") : defaultWhyForContext(ctx),
    foods.hasTeaOrCoffee && !clinical.heartFailure && !ctx.isRamadan ? 73 : 40,
    "Habit-Stacking Behavioral Science",
    "2020",
    { include: foods.hasTeaOrCoffee && !clinical.heartFailure && !ctx.isRamadan },
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // 7. SLEEP, PERSONAL BEDTIME & CITY / TIMEZONE CHRONOBIOLOGY (8)
  // ═══════════════════════════════════════════════════════════════════════════
  add(
    "personalBedtimeCutoff",
    "timing",
    "finishBeforeCutoff",
    w("personalBedtimeCue", {
      bedtime: circadian.bedtimeLabel,
      cutoff: circadian.lastMealCutoffLabel,
    }),
    circadian.isNearBedtimeCutoff
      ? 89
      : circadian.hasCustomBedtime
        ? 73
        : 54,
    "Mason et al., PNAS · Qian et al.",
    "2019 / 2022",
    {
      include: !ctx.isRamadan && !ctx.isNightShift,
      params: {
        bedtime: circadian.bedtimeLabel,
        cutoff: circadian.lastMealCutoffLabel,
      },
    },
  );

  add(
    "personalCaffeineBedAnchor",
    "recovery",
    "switchToHerbal",
    w("personalCaffeineWindow", {
      bedtime: circadian.bedtimeLabel,
      caffeineCutoff: circadian.caffeineCutoffLabel,
    }),
    circadian.isPastCaffeineCutoff && (foods.hasTeaOrCoffee || ctx.hasPoorSleep)
      ? 88
      : circadian.hasCustomBedtime
        ? 67
        : 48,
    "Drake et al., JCSM · Gardiner et al.",
    "2013 / 2023",
    {
      include: !isPastDay && !ctx.isNightShift,
      isTimeSensitive: true,
      params: {
        bedtime: circadian.bedtimeLabel,
        caffeineCutoff: circadian.caffeineCutoffLabel,
      },
    },
  );

  add(
    "lateCityChronotypeWindow",
    "timing",
    "anchorSleepWindow",
    w("lateChronotypeCity", { bedtime: circadian.bedtimeLabel }),
    circadian.chronotypeTier === "late" || circadian.chronotypeTier === "very_late"
      ? 74
      : 42,
    "Global Chrononutrition & Sleep Cycle Cohorts",
    "2022",
    {
      include:
        !ctx.isRamadan &&
        !ctx.isNightShift &&
        (circadian.chronotypeTier === "late" ||
          circadian.chronotypeTier === "very_late"),
      params: { bedtime: circadian.bedtimeLabel },
    },
  );

  add(
    "earlyRiserFrontLoad",
    "timing",
    "frontLoadCalories",
    w("earlyChronotypeSchedule", { bedtime: circadian.bedtimeLabel }),
    circadian.chronotypeTier === "early" || circadian.chronotypeTier === "very_early"
      ? 74
      : 44,
    "Sutton et al., Cell Metabolism",
    "2018",
    {
      include:
        !ctx.isRamadan &&
        !ctx.isNightShift &&
        (circadian.chronotypeTier === "early" ||
          circadian.chronotypeTier === "very_early"),
      params: { bedtime: circadian.bedtimeLabel },
    },
  );

  add(
    "jetlagDestinationAnchor",
    "timing",
    "matchDestinationTime",
    circadian.timezoneShiftDetected ? w("timezoneShiftCue") : defaultWhyForContext(ctx),
    circadian.timezoneShiftDetected ? 90 : 41,
    "Northwestern Chronobiology (Chaos)",
    "2023",
  );

  add(
    "socialJetlagWeekendDrift",
    "recovery",
    "keepSleepSteady",
    ctx.isWeekend
      ? w("weekendSocialJetlag")
      : defaultWhyForContext(ctx),
    ctx.isWeekend ? 74 : ctx.hasPoorSleep ? 65 : 44,
    "Roenneberg et al., Chronobiology",
    "2019",
  );

  add(
    "awakePastBedtimeLight",
    "recovery",
    "lightNightSip",
    w("awakePastBedtime", { bedtime: circadian.bedtimeLabel }),
    circadian.isSleepWindow ? 91 : 40,
    "Garaulet et al., Diabetes Care",
    "2022",
    {
      include: circadian.isSleepWindow && !ctx.isNightShift,
      isTimeSensitive: true,
      params: { bedtime: circadian.bedtimeLabel },
    },
  );

  add(
    "sleepIrregularityGlycemia",
    "recovery",
    "consistentWake",
    ctx.hasPoorSleep || ctx.poorWakeFeeling
      ? w("poorWakeFeeling")
      : defaultWhyForContext(ctx),
    ctx.hasPoorSleep ? 73 : 49,
    "Chaput et al., Sleep Health Consensus",
    "2020",
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // 8. EXCEEDING LIMITS & RECOVERY (9)
  // ═══════════════════════════════════════════════════════════════════════════
  add(
    "calorieSurplusNoCrashFast",
    "behavior",
    "resumeNormalMeal",
    limits.isCalorieSurplusOverLimit
      ? w("calorieSurplusToday", {
          caloriesConsumed: caloriesConsumedVal,
          calorieTarget: calorieTargetVal,
        })
      : defaultWhyForContext(ctx),
    limits.isCalorieSurplusOverLimit ? 90 : 46,
    "CBT & Behavioral Weight-Loss Trials",
    "2021",
    {
      include: limits.calorieTarget > 0,
      params: {
        caloriesConsumed: caloriesConsumedVal,
        calorieTarget: calorieTargetVal,
      },
    },
  );

  add(
    "postSurplusScaleWaterTruth",
    "recovery",
    "walkTenMinutes",
    limits.isCalorieSurplusOverLimit || isHighSodium
      ? w("calorieSurplusToday", {
          caloriesConsumed: caloriesConsumedVal,
          calorieTarget: calorieTargetVal,
        })
      : defaultWhyForContext(ctx),
    limits.isCalorieSurplusOverLimit ? 83 : 43,
    "Hall & Guo, Gastroenterology",
    "2017",
  );

  add(
    "overhydrationSodiumGuard",
    "recovery",
    "drinkToThirst",
    w("overhydrationAlert", { waterMl: waterMlVal }),
    limits.isOverhydration ? 93 : 38,
    "Hew-Butler et al., Clin J Sport Med · NIH",
    "2020",
    {
      include: limits.isOverhydration,
      params: { waterMl: waterMlVal },
    },
  );

  add(
    "highProteinHydrationFiber",
    "food_science",
    "aim25gFiber",
    w("extremeProteinLoad", { proteinG: totalProteinVal }),
    limits.isExtremeProteinIntake ? 85 : 46,
    "Antonio et al., ISSN Protein Position Stand",
    "2017",
    {
      include: !clinical.kidneyCaution && (limits.isExtremeProteinIntake || foods.totalProtein >= 150),
      params: { proteinG: totalProteinVal },
    },
  );

  add(
    "supplementStackingUpperLimits",
    "bioavailability",
    "auditSupplementLabels",
    w("supplementStackRisk"),
    ctx.takesSupplements ? 74 : 38,
    "NIH Office of Dietary Supplements (UL Tables)",
    "2024",
    { include: ctx.takesSupplements },
  );

  add(
    "preformedVitARetinolSafety",
    "bioavailability",
    "auditSupplementLabels",
    isPregnantOrPostpartum ? w("pregnantOrPostpartum") : w("supplementStackRisk"),
    isPregnantOrPostpartum && ctx.takesSupplements ? 86 : ctx.takesSupplements ? 63 : 35,
    "NIH ODS Vitamin A Fact Sheet",
    "2023",
    { include: ctx.takesSupplements || isPregnantOrPostpartum },
  );

  add(
    "caffeineDailyCeilingCheck",
    "recovery",
    "switchToHerbal",
    w("caffeineHighToday", { caffeineMg: caffeineVal }),
    isHighCaffeine ? 87 : 42,
    "EFSA · FDA · ACOG Caffeine Limits",
    "2023",
    {
      include: isHighCaffeine || (isPregnantOrPostpartum && foods.caffeineMg >= 150),
      params: { caffeineMg: caffeineVal },
    },
  );

  add(
    "highSodiumAcuteRecovery",
    "food_science",
    "swapPotassiumFoods",
    w("sodiumHighToday", { sodiumMg: sodiumVal }),
    isHighSodium && !clinical.kidneyCaution ? 86 : 45,
    "WHO Sodium-Potassium Ratio · Nutrients",
    "2023",
    {
      include: !clinical.kidneyCaution && (isHighSodium || clinical.hypertension),
      params: { sodiumMg: sodiumVal },
    },
  );

  add(
    "bulkExcessSurplusControl",
    "behavior",
    "resumeNormalMeal",
    limits.isCalorieSurplusOverLimit && ctx.isBulking
      ? w("calorieSurplusToday", {
          caloriesConsumed: caloriesConsumedVal,
          calorieTarget: calorieTargetVal,
        })
      : w("bulkGoal"),
    ctx.isBulking && limits.isCalorieSurplusOverLimit ? 84 : ctx.isBulking ? 64 : 36,
    "Iraki et al., Sports (MDPI)",
    "2019",
    { include: ctx.isBulking },
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // 9. FORGETTING TO LOG & LOGGING GAPS RECOVERY (8)
  // ═══════════════════════════════════════════════════════════════════════════
  add(
    "waterOnlyDayAnchorMeal",
    "behavior",
    "logQuickAnchor",
    w("waterOnlyToday", { waterMl: waterMlVal }),
    logging.waterOnlyDay ? 88 : 38,
    "Burke et al., J Acad Nutr Diet",
    "2011",
    {
      include: logging.waterOnlyDay,
      params: { waterMl: waterMlVal },
    },
  );

  add(
    "eveningUnderloggedBackfillCheck",
    "behavior",
    "logQuickAnchor",
    w("eveningUnderlogged", { caloriesConsumed: caloriesConsumedVal }),
    logging.eveningUnderlogged ? 86 : 40,
    "Digital Self-Monitoring Adherence Studies",
    "2020",
    {
      include: logging.eveningUnderlogged,
      isTimeSensitive: true,
      params: { caloriesConsumed: caloriesConsumedVal },
    },
  );

  add(
    "supplementOnlyNeedsRealMeal",
    "bioavailability",
    "logQuickAnchor",
    w("supplementsOnlyToday"),
    logging.supplementsOnlyDay ? 87 : 38,
    "NIH ODS Fat-Soluble Absorption · Coach Logic",
    "2023",
    { include: logging.supplementsOnlyDay },
  );

  add(
    "sparseRecentHistoryMomentum",
    "behavior",
    "celebrateWin",
    w("sparseHistoryDays", { days: Math.max(1, logging.recentLoggedDaysCount) }),
    logging.hasSparseRecentHistory ? 81 : 44,
    "JMIR mHealth Adherence & Restart Research",
    "2021",
    {
      include: logging.hasSparseRecentHistory || logging.isPastDayUnderlogged,
      params: { days: Math.max(1, logging.recentLoggedDaysCount) },
    },
  );

  add(
    "middayEmptyLogQuickStart",
    "behavior",
    "logQuickAnchor",
    w("middayNoMeals"),
    logging.noMealsByMiddayOrLater ? 83 : 42,
    "Ecological Momentary Assessment Recall Studies",
    "2019",
    {
      include: logging.noMealsByMiddayOrLater && !ctx.isRamadan,
      isTimeSensitive: true,
    },
  );

  add(
    "forgottenYesterdayBackdateTip",
    "prep",
    "backdateYesterday",
    logging.isPastDayUnderlogged
      ? w("sparseHistoryDays", { days: Math.max(1, logging.recentLoggedDaysCount) })
      : defaultWhyForContext(ctx),
    logging.isPastDayUnderlogged || logging.noMealsByMiddayOrLater ? 75 : 46,
    "Behavioral Self-Monitoring Continuity",
    "2020",
  );

  add(
    "diningOutRoughEstimateRule",
    "prep",
    "estimateWithHand",
    ctx.isWeekend ? w("consistentLogging") : defaultWhyForContext(ctx),
    logging.hasSparseRecentHistory || ctx.isWeekend ? 64 : 45,
    "Dietary Portion-Estimation Trials",
    "2018",
  );

  add(
    "drinksSilentCaloriesCapture",
    "prep",
    "logLiquidCalories",
    foods.hasTeaOrCoffee || foods.hasJuiceOrSugaryDrink
      ? w("teaOrCoffeeLogged")
      : defaultWhyForContext(ctx),
    foods.hasJuiceOrSugaryDrink ? 77 : logging.noMealsLoggedToday ? 58 : 47,
    "USDA Dietary Recall Omission Research",
    "2019",
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // 10. SPARSE INPUTS & UNCONFIGURED PROFILE SIGNALS (8)
  // ═══════════════════════════════════════════════════════════════════════════
  add(
    "completeCoreTargetsSetup",
    "behavior",
    "completeSetupInfo",
    w("targetsUnconfigured"),
    sparseInputs.targetsUnconfigured ? 89 : 34,
    "Mifflin-St Jeor & Personalized TDEE Standards",
    "2023",
    { include: sparseInputs.targetsUnconfigured },
  );

  add(
    "setPersonalBedtimeOverride",
    "timing",
    "setBedtimeNow",
    w("missingCustomBedtime", { bedtime: circadian.bedtimeLabel }),
    sparseInputs.missingBedtime ? 76 : 36,
    "Chrononutrition & Individual DLMO Alignment",
    "2022",
    {
      include: sparseInputs.missingBedtime,
      params: { bedtime: circadian.bedtimeLabel },
    },
  );

  add(
    "confirmHealthSafetyProfile",
    "recovery",
    "completeSetupInfo",
    w("healthUnconfirmed"),
    sparseInputs.healthNotConfirmed ? 78 : 35,
    "Clinical Drug-Nutrient Interaction Screening",
    "2023",
    { include: sparseInputs.healthNotConfirmed },
  );

  add(
    "addWaistOrBodyFatEstimate",
    "behavior",
    "completeSetupInfo",
    w("missingBodyComposition"),
    sparseInputs.missingBodyComposition && !sparseInputs.isStandardTier ? 72 : 46,
    "Katch-McArdle LBM · WHO Waist-to-Height",
    "2022",
    { include: sparseInputs.missingBodyComposition },
  );

  add(
    "buildThreeDayWaterStreak",
    "recovery",
    "sipSteadily",
    w("waterStreakLow", { waterDays: sparseInputs.waterConsistencyDays }),
    sparseInputs.lowWaterConsistency ? 73 : 42,
    "Hydration Stability & Body-Mass Variance",
    "2021",
    {
      include: sparseInputs.lowWaterConsistency && !clinical.heartFailure,
      params: { waterDays: sparseInputs.waterConsistencyDays },
    },
  );

  add(
    "logWeeklyCalibrationCheckIn",
    "behavior",
    "logWeeklyCheckIn",
    w("noCheckInsYet"),
    sparseInputs.noCheckInsYet && !sparseInputs.isStandardTier ? 71 : 44,
    "Adaptive Energy-Balance Modeling (Hall)",
    "2019",
    { include: sparseInputs.noCheckInsYet },
  );

  add(
    "fillTodayStateEnergyTags",
    "recovery",
    "completeSetupInfo",
    w("emptyDailyStateTags"),
    sparseInputs.emptyDailyStateTags ? 69 : 39,
    "Biopsychosocial Nutrition Adaptation",
    "2022",
    { include: sparseInputs.emptyDailyStateTags },
  );

  add(
    "chooseDietaryPatternPreferences",
    "food_science",
    "completeSetupInfo",
    defaultWhyForContext(ctx),
    !sparseInputs.hasDietaryPatternConfigured ? 66 : 41,
    "Academy of Nutrition Dietary Personalization",
    "2021",
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // 11. APP FEATURE DISCOVERY (9)
  // ═══════════════════════════════════════════════════════════════════════════
  add(
    "discoverDrinkShortcutHome",
    "prep",
    "openDrinkShortcut",
    w("featureDiscoveryTip"),
    logging.waterOnlyDay || foods.hasTeaOrCoffee || foods.hasJuiceOrSugaryDrink ? 63 : 49,
    "Nutrition App Workflow Guide",
    "2025",
  );

  add(
    "discoverConsumedAtTimePicker",
    "timing",
    "useConsumedAtChip",
    w("featureDiscoveryTip"),
    logging.eveningUnderlogged || isPastDay || logging.hasSparseRecentHistory ? 67 : 50,
    "Chrononutrition Time-Stamping Feature",
    "2025",
  );

  add(
    "discoverCustomMealCountOrder",
    "prep",
    "customizeMealsOrder",
    w("featureDiscoveryTip"),
    !sparseInputs.hasCustomMealPrefs ? 58 : 44,
    "Personalized Meal-Slot Architecture",
    "2025",
  );

  add(
    "discoverCoachContextTapEdit",
    "timing",
    "tapCoachBadge",
    w("featureDiscoveryTip"),
    sparseInputs.missingBedtime || ctx.hasPoorSleep ? 65 : 48,
    "Interactive AI Coach Navigation",
    "2025",
  );

  add(
    "discoverMicronutrientsHubVsToday",
    "bioavailability",
    "openMicrosHub",
    isLow(ai.micronutrients) ? w("coachLowMicros", { score: round1(ai.micronutrients!) }) : w("featureDiscoveryTip"),
    isLow(ai.micronutrients) ? 69 : 51,
    "Daily vs 7-Day Micronutrient Analytics",
    "2025",
  );

  add(
    "discoverCustomizeScreenLayouts",
    "prep",
    "openCustomizeMode",
    w("featureDiscoveryTip"),
    50,
    "Adaptive Mobile Screen Customization",
    "2025",
  );

  add(
    "discoverVoiceAndCameraLogging",
    "prep",
    "tryVoiceOrPhoto",
    logging.noMealsByMiddayOrLater || logging.hasSparseRecentHistory
      ? w("featureDiscoveryTip")
      : defaultWhyForContext(ctx),
    logging.noMealsByMiddayOrLater || logging.hasSparseRecentHistory ? 68 : 49,
    "Low-Friction Food Capture Research",
    "2024",
  );

  add(
    "discoverHandPortionEstimator",
    "behavior",
    "estimateWithHand",
    w("featureDiscoveryTip"),
    52,
    "Visual Hand-Portion Estimation Validation",
    "2021",
  );

  add(
    "discoverNutritionTiersAndSchedule",
    "prep",
    "tryNutritionTiers",
    w("featureDiscoveryTip"),
    sparseInputs.isStandardTier ? 61 : 47,
    "Progressive 3-Tier Nutrition Engine",
    "2025",
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // 12. GOAL DRIFT, PLATEAUS, DIET BREAKS & MISSED DAYS RECOVERY (8)
  // ═══════════════════════════════════════════════════════════════════════════
  add(
    "matadorStructuredDietBreak",
    "recovery",
    "takeDietBreak",
    w("extendedDeficitBreak", { weeks: Math.max(6, drift.weeksInDeficit) }),
    drift.longDeficitNeedsBreak ? 91 : ctx.isCutting ? 54 : 35,
    "Byrne et al., Int J Obesity (MATADOR Trial)",
    "2018",
    {
      include: ctx.isCutting,
      params: { weeks: Math.max(6, drift.weeksInDeficit) },
    },
  );

  add(
    "plateauSilentNeatDrop",
    "behavior",
    "hourlyMoveBreak",
    drift.plateauOrDriftRisk ? w("plateauOrDriftCue") : w("cutGoal"),
    drift.plateauOrDriftRisk ? 82 : ctx.isCutting ? 61 : 43,
    "Trexler et al., JISSN Metabolic Adaptation",
    "2014",
    { include: ctx.isCutting || drift.plateauOrDriftRisk },
  );

  add(
    "returnAfterOffPlanStreak",
    "behavior",
    "resumeNormalMeal",
    w("plateauOrDriftCue"),
    drift.missedOrAdjustedDaysThisWeek >= 2 || drift.lowAdherenceStreak ? 86 : 45,
    "Self-Compassion & Lapse Recovery Trials",
    "2022",
    { include: drift.missedOrAdjustedDaysThisWeek >= 1 || drift.lowAdherenceStreak },
  );

  add(
    "missedTrainingDayFuelShift",
    "recovery",
    "keepProteinOnRest",
    w("missedWorkout"),
    drift.missedWorkoutToday ? 84 : 42,
    "ACSM / ISSN Injury & Rest-Day Retention",
    "2020",
    { include: drift.missedWorkoutToday },
  );

  add(
    "lowAdherenceDecisionFatigue",
    "behavior",
    "simplifyThreeMeals",
    w("plateauOrDriftCue"),
    drift.lowAdherenceStreak ? 85 : 46,
    "Wansink · Behavioral Menu Simplification",
    "2018",
    { include: drift.lowAdherenceStreak || drift.plateauOrDriftRisk },
  );

  add(
    "weekendWeekdayCalorieBalance",
    "behavior",
    "weekendAnchor",
    ctx.isWeekend ? w("consistentLogging") : defaultWhyForContext(ctx),
    ctx.isWeekend ? 74 : 48,
    "Orsama et al., PLOS ONE Weekly Weight Rhythms",
    "2014",
  );

  add(
    "fastCutLeanMassProtection",
    "food_science",
    "spreadAcrossMeals",
    w("fastCutPace"),
    ctx.fastCutPace ? 86 : ctx.isCutting ? 58 : 36,
    "Helms et al., JISSN Evidence-Based Prep",
    "2014",
    { include: ctx.isCutting },
  );

  add(
    "refeedCarbGlycogenRecovery",
    "timing",
    "preWorkoutCarbs",
    sport.hasTrainingToday && ctx.isCutting ? w("fastCutPace") : defaultWhyForContext(ctx),
    ctx.isCutting && sport.hasTrainingToday && drift.weeksInDeficit >= 3 ? 78 : 42,
    "Campbell et al., J Functional Morphology (Refeeds)",
    "2020",
    { include: ctx.isCutting && sport.hasTrainingToday },
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // 13. NEGLECTED HABITS & DIVERSE LIFE CONTEXTS (10)
  // ═══════════════════════════════════════════════════════════════════════════
  add(
    "neglectedProduceNextMeal",
    "food_science",
    "addOneVeggie",
    w("noProduceToday"),
    neglected.noProduceToday && foods.totalItems > 0 ? 84 : 47,
    "WHO 400 g Produce Guideline",
    "2023",
    { include: foods.totalItems > 0 },
  );

  add(
    "neglectedZeroWaterReminder",
    "recovery",
    "sipSteadily",
    w("zeroWaterToday"),
    neglected.noWaterLoggedToday && !isPastDay && !ctx.isRamadan ? 82 : 40,
    "Armstrong et al., Hydration & Cognition",
    "2018",
    { include: neglected.noWaterLoggedToday && !clinical.heartFailure && !ctx.isRamadan },
  );

  add(
    "neglectedSlowFiberRamp",
    "food_science",
    "addSlowFiber",
    isHighFiberGap
      ? w("fiberLowToday", { fiberG: fiberVal })
      : defaultWhyForContext(ctx),
    isHighFiberGap ? 76 : 45,
    "AGA Clinical Fiber Titration Guidance",
    "2022",
    { params: { fiberG: fiberVal } },
  );

  add(
    "neglectedVitaminEFatSources",
    "bioavailability",
    "useUnsaltedNuts",
    isLow(ai.micronutrients)
      ? w("coachLowMicros", { score: round1(ai.micronutrients!) })
      : defaultWhyForContext(ctx),
    !foods.hasNutsOrSeeds && !ctx.hasOliveOilPref ? 66 : 44,
    "NIH ODS Vitamin E Fact Sheet",
    "2023",
  );

  add(
    "teenGrowthSafetyNutrition",
    "recovery",
    "protectGrowthFuel",
    w("teenGrowthCare"),
    neglected.isTeen ? (ctx.isCutting ? 93 : 82) : 30,
    "AAP Policy · CDC Adolescent Nutrition",
    "2022",
    { include: neglected.isTeen },
  );

  add(
    "lactationExtraFluidCholine",
    "recovery",
    "boostLactationFluids",
    w("lactationSupport"),
    neglected.isLactating ? 89 : 30,
    "ACOG · National Academies Lactation DRI",
    "2023",
    { include: neglected.isLactating },
  );

  add(
    "pregnancyIronFolateCholine",
    "bioavailability",
    "pairWithVitC",
    w("pregnantOrPostpartum"),
    ctx.physiologicalStatus === "pregnant" ? 90 : 30,
    "ACOG Prenatal Nutrition Guidelines",
    "2023",
    { include: ctx.physiologicalStatus === "pregnant" },
  );

  add(
    "pcosMorningProteinLowGi",
    "food_science",
    "anchorBreakfast",
    w("pcosCare"),
    clinical.pcos ? 86 : 36,
    "Teede et al., Int Evidence-Based PCOS Guideline",
    "2023",
    { include: clinical.pcos },
  );

  add(
    "olderAdultLeucineThreshold",
    "food_science",
    "spreadAcrossMeals",
    w("olderAdult"),
    ctx.isOlderAdult ? 83 : 40,
    "Bauer et al., PROT-AGE · ESPEN",
    "2018",
    { include: ctx.isOlderAdult },
  );

  add(
    "postIllnessGentleElectrolytes",
    "recovery",
    "gentleFoods",
    ctx.giSymptoms || ctx.headache ? w("giSymptomDay") : defaultWhyForContext(ctx),
    ctx.giSymptoms || ctx.headache ? 80 : 41,
    "ESPEN Clinical Hydration & Gentle Refeeding",
    "2021",
  );

  return tips;
};
