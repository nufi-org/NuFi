import type {
  ClinicalConditionFlags,
  ResolvedSportContext,
  TimeOfDayPhase,
} from "@/src/utils/aiRecommendations/types";
import type { ChronotypeTier } from "@/src/utils/aiRecommendations/circadianProfile";
import type { PhysiologicalStatus } from "@/src/types/nutritionSystem";
import type { DailyTipCategory } from "./types";
import { round1 } from "./primitivesAndSeeds";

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
  limits: {
    calorieTarget: number;
    caloriesConsumed: number;
    isCalorieSurplusOverLimit: boolean;
    proteinPerKg: number;
    isExtremeProteinIntake: boolean;
    isOverhydration: boolean;
  };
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
  drift: {
    weeksInDeficit: number;
    longDeficitNeedsBreak: boolean;
    missedWorkoutToday: boolean;
    missedOrAdjustedDaysThisWeek: number;
    lowAdherenceStreak: boolean;
    plateauOrDriftRisk: boolean;
  };
  neglected: {
    isTeen: boolean;
    isLactating: boolean;
    noProduceToday: boolean;
    noWaterLoggedToday: boolean;
  };
  foods: DailyTipFoodEval;
  ai: DailyTipCoachEval;
}

export interface WhySpec {
  key: string;
  params?: Record<string, string | number>;
}

export interface TipRuleMetrics {
  readonly fiberVal: number;
  readonly sodiumVal: number;
  readonly sugarVal: number;
  readonly satFatVal: number;
  readonly waterGapVal: number;
  readonly waterPctVal: number;
  readonly sleepVal: number;
  readonly sweatVal: number;
  readonly workoutMinVal: number;
  readonly proteinGapVal: number;
  readonly aiScoreVal: number;
  readonly caffeineVal: number;
  readonly waterMlVal: number;
  readonly caloriesConsumedVal: number;
  readonly calorieTargetVal: number;
  readonly totalProteinVal: number;
  readonly weakestCoach: { key: string; score: number } | null;
  readonly isLowWater: boolean;
  readonly isHighFiberGap: boolean;
  readonly isHighSodium: boolean;
  readonly isHighSugar: boolean;
  readonly isHighSatFat: boolean;
  readonly isHighCaffeine: boolean;
  readonly isPregnantOrPostpartum: boolean;
}

export interface TipRuleSpec {
  readonly id: string;
  readonly category: DailyTipCategory;
  readonly actionKey: string;
  readonly sourceLabel: string;
  readonly sourceYear: string;
  readonly include?: (ctx: DailyTipEvalContext, m: TipRuleMetrics) => boolean;
  readonly isTimeSensitive?:
    | boolean
    | ((ctx: DailyTipEvalContext, m: TipRuleMetrics) => boolean);
  readonly why: (ctx: DailyTipEvalContext, m: TipRuleMetrics) => WhySpec;
  readonly score: (ctx: DailyTipEvalContext, m: TipRuleMetrics) => number;
  readonly params?: (
    ctx: DailyTipEvalContext,
    m: TipRuleMetrics,
  ) => Record<string, string | number>;
}

export const isLowScore = (score: number | null, threshold = 6.5): boolean =>
  score !== null && score < threshold;

export const w = (
  key: string,
  params?: Record<string, string | number>,
): WhySpec =>
  params
    ? { key: `dailyTips.why.${key}`, params }
    : { key: `dailyTips.why.${key}` };

export const defaultWhyForContext = (ctx: DailyTipEvalContext): WhySpec => {
  if (ctx.ai.overall !== null && ctx.ai.overall >= 8) {
    return w("coachHighScore", { score: round1(ctx.ai.overall) });
  }
  if (ctx.foods.totalItems === 0) return w("noMealsYet");
  if (ctx.foods.totalItems >= 3) return w("consistentLogging");
  return w("generalDaily");
};

const findWeakestCoachDimension = (
  ai: DailyTipCoachEval,
): { key: string; score: number } | null => {
  const candidates: readonly [string, number | null][] = [
    ["foodQuality", ai.foodQuality],
    ["macros", ai.macroAlignment],
    ["hydration", ai.hydration],
    ["micros", ai.micronutrients],
    ["timing", ai.recoveryAndTiming],
  ];
  const present = candidates
    .filter((entry): entry is [string, number] => entry[1] !== null)
    .map(([key, score]) => ({ key, score }));
  if (present.length === 0) return null;
  present.sort((a, b) => a.score - b.score);
  return present[0];
};

const resolveSleepVal = (sleepHours: number | null): number => {
  if (sleepHours === null || !Number.isFinite(sleepHours)) return 5.5;
  return round1(sleepHours);
};

const resolveAiScoreVal = (overall: number | null): number =>
  overall !== null ? round1(overall) : 5;

const resolveIsLowWater = (
  foods: DailyTipFoodEval,
  hydration: number | null,
): boolean => {
  const hasWaterTargetGap = foods.waterTargetMl > 0 && foods.waterPct < 55;
  return hasWaterTargetGap || isLowScore(hydration, 6.5);
};

const resolveIsHighCaffeine = (foods: DailyTipFoodEval): boolean =>
  foods.caffeineMg >= 300 || foods.caffeineItems >= 3;

const resolveIsPregnantOrPostpartum = (
  status: PhysiologicalStatus,
): boolean => status === "pregnant" || status === "postpartum";

export const buildTipMetrics = (ctx: DailyTipEvalContext): TipRuleMetrics => {
  const { foods, sport, ai } = ctx;
  return {
    fiberVal: round1(Math.max(0, foods.fiberG)),
    sodiumVal: Math.round(Math.max(0, foods.sodiumMg)),
    sugarVal: round1(Math.max(0, foods.sugarPct)),
    satFatVal: round1(Math.max(0, foods.satFatPct)),
    waterGapVal: Math.max(0, Math.round(foods.waterGapMl)),
    waterPctVal: Math.max(0, Math.round(foods.waterPct)),
    sleepVal: resolveSleepVal(ctx.sleepHours),
    sweatVal: Math.max(0, Math.round(sport.dailySweatMinutes)),
    workoutMinVal: Math.max(0, Math.round(sport.durationMinutes)),
    proteinGapVal: Math.max(0, Math.round(foods.proteinGapG)),
    aiScoreVal: resolveAiScoreVal(ai.overall),
    caffeineVal: Math.round(Math.max(0, foods.caffeineMg)),
    waterMlVal: Math.round(Math.max(0, foods.waterMl)),
    caloriesConsumedVal: Math.round(Math.max(0, ctx.limits.caloriesConsumed)),
    calorieTargetVal: Math.round(Math.max(0, ctx.limits.calorieTarget)),
    totalProteinVal: Math.round(Math.max(0, foods.totalProtein)),
    weakestCoach: findWeakestCoachDimension(ai),
    isLowWater: resolveIsLowWater(foods, ai.hydration),
    isHighFiberGap: foods.totalItems > 0 && foods.fiberG < 20,
    isHighSodium: foods.sodiumMg >= 1800,
    isHighSugar: foods.sugarPct >= 10,
    isHighSatFat: foods.satFatPct >= 10,
    isHighCaffeine: resolveIsHighCaffeine(foods),
    isPregnantOrPostpartum: resolveIsPregnantOrPostpartum(
      ctx.physiologicalStatus,
    ),
  };
};
