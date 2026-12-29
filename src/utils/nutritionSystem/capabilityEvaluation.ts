import type {
  BodyCompositionResult,
  CorePhysiologyProfile,
  IntegratedNutritionPlan,
  MicronutrientTarget,
  NutritionSystemMode,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import { resolveActiveDailyTargets } from "./activeTargets";
import {
  diffCalendarDays,
  getLocalTodayMidnightMs,
  isValidIsoDayString,
  parseIsoMs,
} from "./dayReference";
import { DAYS_OF_WEEK } from "./energyExpenditure";
import { formatLocalIsoDate } from "./semanticParser";

export type CapabilityId =
  | "body_composition_precision"
  | "central_adiposity_risk"
  | "precision_macros_and_fiber"
  | "hydration_and_bioavailability"
  | "weekly_carb_periodization"
  | "true_tdee_calibration";

export interface DailyTrackedNutritionTotals {
  date: string;
  mealsCount: number;
  foodMealsCount?: number;
  supplementEntriesCount?: number;
  hasSupplementData?: boolean;
  hasFoodMicronutrientData?: boolean;
  foodMicronutrientTotals?: Partial<Record<string, number>>;
  supplementMicronutrientTotals?: Partial<Record<string, number>>;
  supplementedNutrientIds?: string[];
  calories: number;
  proteinGrams: number;
  carbsGrams: number;
  fatGrams: number;
  waterMl: number;
  hasMicronutrientData: boolean;
  micronutrientTotals: Partial<Record<string, number>>;
  addedOrSupplementTotals?: Partial<Record<string, number>>;
  preformedRetinolMcg?: number;
  hasRetinolAssayData?: boolean;
  totalFoodsCount?: number;
  foodsWithMicroDataCount?: number;
  caffeineMg?: number;
  coLoggedNutrientPairs?: Partial<Record<string, boolean>>;
}

export interface AppUsageSignals {
  waterEntriesCount?: number;
  todayWaterMl?: number;
  loggedMealsCount?: number;
  dailyLogs?: DailyTrackedNutritionTotals[];
}

export interface EvaluatedCapability {
  id: CapabilityId;
  unlocked: boolean;
  sourceTier: "recommended" | "advanced";
  titleKey: string;
  missingDataKeys: string[];
  summaryValue?: string;
}

export interface ProgressionNudge {
  targetTier: "recommended" | "advanced";
  titleKey: string;
  bodyKey: string;
  prefillNoteKey: string;
  benefitsKeys: string[];
  ctaKey: string;
}

export interface AdherenceSummary {
  usageDaysCount: number;
  trackedDaysCount: number;
  adherentDaysCount: number;
  tier1FieldsComplete: boolean;
  tier2FieldsComplete: boolean;
}

export interface CapabilityEvaluationResult {
  daysActive: number;
  adherence: AdherenceSummary;
  unlockedCount: number;
  totalCount: number;
  capabilities: EvaluatedCapability[];
  unlockedCapabilities: EvaluatedCapability[];
  lockedCapabilities: EvaluatedCapability[];
  progressionNudge: ProgressionNudge | null;
}

export interface TierCompletionStatus {
  tier1FieldsComplete: boolean;
  tier2FieldsComplete: boolean;
}

export interface IndexedUsageDates {
  logsByDate: Map<string, DailyTrackedNutritionTotals>;
  checkInsByDate: Map<string, NutritionSystemState["checkIns"][number]>;
  allUsageDates: Set<string>;
  nutritionDates: Set<string>;
}

interface DailyAdherenceContext {
  state: NutritionSystemState;
  plan: IntegratedNutritionPlan;
  daysActive: number;
  indexedUsage: IndexedUsageDates;
  tierStatus: TierCompletionStatus;
  microsApplicable: boolean;
}

type WeeklyScheduleDay =
  NutritionSystemState["weeklySchedule"][keyof NutritionSystemState["weeklySchedule"]];

interface CapabilityBuildContext {
  state: NutritionSystemState;
  plan: IntegratedNutritionPlan;
  appSignals: AppUsageSignals;
  profile: CorePhysiologyProfile;
  weeklySchedule: NutritionSystemState["weeklySchedule"];
  bodyComposition: BodyCompositionResult;
  recommended: IntegratedNutritionPlan["recommended"];
  macros: IntegratedNutritionPlan["macros"];
  micronutrients: IntegratedNutritionPlan["micronutrients"];
}

interface ProgressionNudgeRule {
  dismissKey: "recommended" | "advanced";
  minUsageDays: number;
  minAdherentDays: number;
  requiresTier2Fields: boolean;
  nudge: ProgressionNudge;
}

const VALID_STANDARD_ACTIVITIES = new Set([
  "sedentary",
  "light",
  "moderate",
  "very",
  "extra",
]);
const VALID_WORK_LEVELS = new Set([
  "desk",
  "standing",
  "light_movement",
  "moderate_active",
  "heavy_physical",
]);
const VALID_EXERCISE_TYPES = new Set([
  "endurance",
  "resistance",
  "explosive",
  "mixed",
  "mobility",
]);
const VALID_EXERCISE_INTENSITIES = new Set([
  "light",
  "moderate",
  "heavy",
  "very_heavy",
]);
const VALID_EATING_HABITS = new Set([
  "healthy_balanced",
  "vegan_plant",
  "frequent_fast_food",
  "typical_mixed",
  "high_protein_clean",
]);

const NUDGE_PREFIX = "nutritionSystem.capabilities.nudges.";
const MISSING_PREFIX = "nutritionSystem.capabilities.missing.";
const ITEM_PREFIX = "nutritionSystem.capabilities.items.";

const PROGRESSION_NUDGE_RULES: Readonly<
  Partial<Record<NutritionSystemMode, ProgressionNudgeRule>>
> = {
  standard: {
    dismissKey: "recommended",
    minUsageDays: 6,
    minAdherentDays: 3,
    requiresTier2Fields: false,
    nudge: {
      targetTier: "recommended",
      titleKey: `${NUDGE_PREFIX}toTier2Title`,
      bodyKey: `${NUDGE_PREFIX}toTier2Body`,
      prefillNoteKey: `${NUDGE_PREFIX}prefilledHint`,
      benefitsKeys: [
        `${NUDGE_PREFIX}toTier2BenefitSport`,
        `${NUDGE_PREFIX}toTier2BenefitBodyFat`,
        `${NUDGE_PREFIX}toTier2BenefitMicros`,
      ],
      ctaKey: `${NUDGE_PREFIX}toTier2Cta`,
    },
  },
  recommended: {
    dismissKey: "advanced",
    minUsageDays: 10,
    minAdherentDays: 4,
    requiresTier2Fields: true,
    nudge: {
      targetTier: "advanced",
      titleKey: `${NUDGE_PREFIX}toTier3Title`,
      bodyKey: `${NUDGE_PREFIX}toTier3Body`,
      prefillNoteKey: `${NUDGE_PREFIX}prefilledHint`,
      benefitsKeys: [
        `${NUDGE_PREFIX}toTier3BenefitSchedule`,
        `${NUDGE_PREFIX}toTier3BenefitCarbs`,
        `${NUDGE_PREFIX}toTier3BenefitTdee`,
      ],
      ctaKey: `${NUDGE_PREFIX}toTier3Cta`,
    },
  },
};

const isInRange = (value: number, min: number, max: number): boolean =>
  Number.isFinite(value) && value >= min && value <= max;

const TIER1_FIELD_RULES: readonly ((p: CorePhysiologyProfile) => boolean)[] = [
  (p) => p.sex === "male" || p.sex === "female",
  (p) => isInRange(p.age, 10, 110),
  (p) => isInRange(p.heightCm, 80, 260),
  (p) => isInRange(p.weightKg, 25, 350),
  (p) => p.goal === "cut" || p.goal === "maintain" || p.goal === "bulk",
  (p) =>
    p.goal === "maintain" ||
    p.goalPace === "conservative" ||
    p.goalPace === "moderate" ||
    p.goalPace === "aggressive",
  (p) => VALID_STANDARD_ACTIVITIES.has(p.standardActivityLevel),
  (p) => p.healthStatusConfirmed === true,
];

const TIER2_FIELD_RULES: readonly ((
  p: CorePhysiologyProfile,
  bc: BodyCompositionResult,
) => boolean)[] = [
  (p) => VALID_WORK_LEVELS.has(p.dailyWorkLevel),
  (p) => typeof p.doesExercise === "boolean",
  (p) =>
    !p.doesExercise ||
    (VALID_EXERCISE_TYPES.has(p.exerciseType) &&
      VALID_EXERCISE_INTENSITIES.has(p.exerciseIntensity)),
  (p) => VALID_EATING_HABITS.has(p.currentEatingHabit),
  (_p, bc) => bc.bodyFatSource !== "estimated_fallback",
];

export const areTier1RequiredFieldsComplete = (
  profile: CorePhysiologyProfile,
): boolean => TIER1_FIELD_RULES.every((rule) => rule(profile));

export const areTier2RequiredFieldsComplete = (
  profile: CorePhysiologyProfile,
  bodyComposition: BodyCompositionResult,
): boolean =>
  areTier1RequiredFieldsComplete(profile) &&
  TIER2_FIELD_RULES.every((rule) => rule(profile, bodyComposition));

export const evaluateTierFieldCompleteness = (
  profile: CorePhysiologyProfile,
  bodyComposition: BodyCompositionResult,
): TierCompletionStatus => {
  const tier1FieldsComplete = areTier1RequiredFieldsComplete(profile);
  return {
    tier1FieldsComplete,
    tier2FieldsComplete:
      tier1FieldsComplete &&
      TIER2_FIELD_RULES.every((rule) => rule(profile, bodyComposition)),
  };
};

const indexLogsByDate = (
  dailyLogs: readonly DailyTrackedNutritionTotals[] | undefined,
): Map<string, DailyTrackedNutritionTotals> => {
  const logsByDate = new Map<string, DailyTrackedNutritionTotals>();
  for (const log of dailyLogs ?? []) {
    if (isValidIsoDayString(log.date)) logsByDate.set(log.date, log);
  }
  return logsByDate;
};

const indexCheckInsByDate = (
  checkIns: NutritionSystemState["checkIns"],
): Map<string, NutritionSystemState["checkIns"][number]> => {
  const checkInsByDate = new Map<
    string,
    NutritionSystemState["checkIns"][number]
  >();
  for (const checkIn of checkIns) {
    const key = checkIn.date?.slice(0, 10);
    if (isValidIsoDayString(key)) checkInsByDate.set(key, checkIn);
  }
  return checkInsByDate;
};

const collectUsageDates = (
  logsByDate: Map<string, DailyTrackedNutritionTotals>,
  checkInsByDate: Map<string, NutritionSystemState["checkIns"][number]>,
): { allUsageDates: Set<string>; nutritionDates: Set<string> } => {
  const allUsageDates = new Set<string>();
  const nutritionDates = new Set<string>();
  for (const [date, log] of logsByDate.entries()) {
    const foodMealsCount = log.foodMealsCount ?? log.mealsCount;
    if (foodMealsCount > 0 || log.waterMl > 0) allUsageDates.add(date);
    if (foodMealsCount > 0) nutritionDates.add(date);
  }
  for (const date of checkInsByDate.keys()) {
    allUsageDates.add(date);
    nutritionDates.add(date);
  }
  return { allUsageDates, nutritionDates };
};

export const indexUsageDates = (
  dailyLogs: readonly DailyTrackedNutritionTotals[] | undefined,
  checkIns: NutritionSystemState["checkIns"],
): IndexedUsageDates => {
  const logsByDate = indexLogsByDate(dailyLogs);
  const checkInsByDate = indexCheckInsByDate(checkIns);
  const { allUsageDates, nutritionDates } = collectUsageDates(
    logsByDate,
    checkInsByDate,
  );
  return { logsByDate, checkInsByDate, allUsageDates, nutritionDates };
};

const isPositiveFiniteNumber = (value: unknown): value is number => {
  if (typeof value !== "number") return false;
  if (!Number.isFinite(value)) return false;
  return value > 0;
};

const resolveAdjustedRatio = (
  intake: number,
  target: MicronutrientTarget,
): number => {
  if (target.adjustedTarget <= 0) return 1;
  return intake / target.adjustedTarget;
};

const isMicronutrientThresholdMet = (
  metCount: number,
  ratioSum: number,
  trackedCount: number,
): boolean => {
  if (metCount / trackedCount >= 0.5) return true;
  return ratioSum / trackedCount >= 0.65;
};

const evaluateMicronutrientDayAdherence = (
  dayLog: DailyTrackedNutritionTotals,
  coreTargets: MicronutrientTarget[],
): boolean => {
  const hasFoodMicros =
    dayLog.hasFoodMicronutrientData ?? dayLog.hasMicronutrientData;
  if (!hasFoodMicros) return true;

  const microSource =
    dayLog.foodMicronutrientTotals ?? dayLog.micronutrientTotals;
  const trackedTargets = coreTargets.filter((target) =>
    isPositiveFiniteNumber(microSource[target.id]),
  );
  if (trackedTargets.length < 3) return true;

  let metCount = 0;
  let ratioSum = 0;
  for (const target of trackedTargets) {
    const intake = microSource[target.id] ?? 0;
    const ratio = resolveAdjustedRatio(intake, target);
    ratioSum += Math.min(1.5, ratio);
    if (ratio >= 0.65) metCount += 1;
  }

  return isMicronutrientThresholdMet(
    metCount,
    ratioSum,
    trackedTargets.length,
  );
};

const resolveHydrationTarget = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
): number => {
  if (state.systemTier === "recommended") {
    return plan.recommended.recommendedHydrationMl;
  }
  if (state.systemTier === "advanced") {
    return plan.micronutrients.recommendedHydrationMl;
  }
  return state.profile.dailyWaterTargetMl > 0
    ? state.profile.dailyWaterTargetMl
    : plan.recommended.recommendedHydrationMl;
};

const safeRatio = (
  value: number,
  target: number,
  fallbackWhenTargetNonPositive: number,
): number => {
  if (target > 0) return value / target;
  return fallbackWhenTargetNonPositive;
};

const areMealMacrosWithinRange = (
  mealLog: DailyTrackedNutritionTotals,
  dayTargets: ReturnType<typeof resolveActiveDailyTargets>,
): boolean => {
  const calRatio = safeRatio(
    mealLog.calories,
    dayTargets.targetCalories,
    0,
  );
  const proRatio = safeRatio(
    mealLog.proteinGrams,
    dayTargets.proteinGrams,
    1,
  );
  const carbRatio = safeRatio(mealLog.carbsGrams, dayTargets.carbsGrams, 1);
  const fatRatio = safeRatio(mealLog.fatGrams, dayTargets.fatGrams, 1);
  if (!isInRange(calRatio, 0.85, 1.15)) return false;
  if (!isInRange(proRatio, 0.85, 1.4)) return false;
  if (!isInRange(carbRatio, 0.75, 1.25)) return false;
  return isInRange(fatRatio, 0.75, 1.25);
};

const isCheckInMacrosAdherent = (
  checkIn: NutritionSystemState["checkIns"][number],
  dayTargets: ReturnType<typeof resolveActiveDailyTargets>,
): boolean => {
  const calRatio = safeRatio(
    checkIn.caloriesLogged,
    dayTargets.targetCalories,
    0,
  );
  if (!isInRange(calRatio, 0.85, 1.15)) return false;
  return checkIn.adherencePct >= 80;
};

const hasFoodMeals = (
  log: DailyTrackedNutritionTotals | undefined,
): log is DailyTrackedNutritionTotals => {
  if (!log) return false;
  const foodMealsCount = log.foodMealsCount ?? log.mealsCount;
  return foodMealsCount > 0;
};

const isDayMacrosAdherent = (
  mealLog: DailyTrackedNutritionTotals | undefined,
  checkIn: NutritionSystemState["checkIns"][number] | undefined,
  dayTargets: ReturnType<typeof resolveActiveDailyTargets>,
): boolean => {
  if (hasFoodMeals(mealLog)) {
    return areMealMacrosWithinRange(mealLog, dayTargets);
  }
  if (!checkIn) return false;
  return isCheckInMacrosAdherent(checkIn, dayTargets);
};

const isDayWaterAdherent = (
  mealLog: DailyTrackedNutritionTotals | undefined,
  checkIn: NutritionSystemState["checkIns"][number] | undefined,
  hydrationTarget: number,
): boolean => {
  if (mealLog && mealLog.waterMl > 0) {
    return mealLog.waterMl >= hydrationTarget * 0.8;
  }
  return checkIn?.hydrationConsistent !== false;
};

const resolveTrackedDayTargets = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  date: string,
  baseTargets: ReturnType<typeof resolveActiveDailyTargets>,
): ReturnType<typeof resolveActiveDailyTargets> => {
  if (state.systemTier === "advanced") {
    return resolveActiveDailyTargets(state, plan, date);
  }
  return baseTargets;
};

const shouldEvaluateMicronutrientAdherence = (
  microsApplicable: boolean,
  mealLog: DailyTrackedNutritionTotals | undefined,
): mealLog is DailyTrackedNutritionTotals => {
  if (!microsApplicable) return false;
  return hasFoodMeals(mealLog);
};

const isTrackedDayAdherent = (
  date: string,
  ctx: DailyAdherenceContext,
  baseTargets: ReturnType<typeof resolveActiveDailyTargets>,
  hydrationTarget: number,
): boolean => {
  const { state, plan, indexedUsage, microsApplicable } = ctx;
  const mealLog = indexedUsage.logsByDate.get(date);
  const checkIn = indexedUsage.checkInsByDate.get(date);
  const dayTargets = resolveTrackedDayTargets(state, plan, date, baseTargets);

  if (!isDayMacrosAdherent(mealLog, checkIn, dayTargets)) return false;
  if (!isDayWaterAdherent(mealLog, checkIn, hydrationTarget)) return false;

  if (shouldEvaluateMicronutrientAdherence(microsApplicable, mealLog)) {
    return evaluateMicronutrientDayAdherence(
      mealLog,
      plan.recommended.coreMicronutrients,
    );
  }
  return true;
};

const evaluateDailyAdherence = (ctx: DailyAdherenceContext): AdherenceSummary => {
  const baseTargets = resolveActiveDailyTargets(ctx.state, ctx.plan);
  const hydrationTarget = resolveHydrationTarget(ctx.state, ctx.plan);
  let adherentDaysCount = 0;

  for (const date of ctx.indexedUsage.nutritionDates) {
    if (isTrackedDayAdherent(date, ctx, baseTargets, hydrationTarget)) {
      adherentDaysCount += 1;
    }
  }

  return {
    usageDaysCount: Math.max(ctx.daysActive, ctx.indexedUsage.allUsageDates.size),
    trackedDaysCount: ctx.indexedUsage.allUsageDates.size,
    adherentDaysCount,
    tier1FieldsComplete: ctx.tierStatus.tier1FieldsComplete,
    tier2FieldsComplete: ctx.tierStatus.tier2FieldsComplete,
  };
};

const isProgressionMetaEligible = (
  systemTier: NutritionSystemMode,
  progressionMeta: NutritionSystemState["progressionMeta"] | undefined,
  rule: ProgressionNudgeRule,
): boolean => {
  if ((progressionMeta?.initialTier ?? systemTier) !== "standard") return false;
  if (progressionMeta?.earlySwitchTier != null) return false;
  if (progressionMeta?.dismissedNudges?.[rule.dismissKey]) return false;
  return true;
};

const hasRequiredProgressionTierFields = (
  rule: ProgressionNudgeRule,
  adherence: AdherenceSummary,
): boolean => {
  if (rule.requiresTier2Fields) return adherence.tier2FieldsComplete;
  return adherence.tier1FieldsComplete;
};

const meetsProgressionDayThresholds = (
  adherence: AdherenceSummary,
  rule: ProgressionNudgeRule,
): boolean => {
  if (adherence.usageDaysCount < rule.minUsageDays) return false;
  return adherence.adherentDaysCount >= rule.minAdherentDays;
};

const resolveProgressionNudge = (
  systemTier: NutritionSystemMode,
  adherence: AdherenceSummary,
  progressionMeta?: NutritionSystemState["progressionMeta"],
): ProgressionNudge | null => {
  const rule = PROGRESSION_NUDGE_RULES[systemTier];
  if (!rule) return null;
  if (!isProgressionMetaEligible(systemTier, progressionMeta, rule)) return null;
  if (!hasRequiredProgressionTierFields(rule, adherence)) return null;
  if (!meetsProgressionDayThresholds(adherence, rule)) return null;
  return rule.nudge;
};

const hasCustomScheduleDay = (entry: WeeklyScheduleDay): boolean => {
  if (typeof entry.nonExerciseSteps === "number") return true;
  if (typeof entry.trainingDurationMinutes === "number") return true;
  if (typeof entry.setsCount === "number") return true;
  if ((entry.sportType?.trim().length ?? 0) > 0) return true;
  if (entry.executionLog.adherenceStatus !== "as_planned") return true;
  return (entry.executionLog.stateTags?.length ?? 0) > 0;
};

const hasScheduleCustomization = (
  weeklySchedule: NutritionSystemState["weeklySchedule"],
): boolean => {
  const dayTiers = new Set(DAYS_OF_WEEK.map((d) => weeklySchedule[d].exertionTier));
  if (dayTiers.size > 1) return true;

  return DAYS_OF_WEEK.some((d) => hasCustomScheduleDay(weeklySchedule[d]));
};

const hasHydrationAndSunSignals = (
  profile: CorePhysiologyProfile,
  appSignals: AppUsageSignals,
): boolean =>
  (appSignals.waterEntriesCount ?? 0) > 0 ||
  (appSignals.todayWaterMl ?? 0) > 0 ||
  profile.dailyWaterLoggedMl !== 2000 ||
  profile.waterConsistencyDays !== 5 ||
  profile.sunExposure !== "moderate" ||
  profile.physiologicalStatus !== "standard" ||
  profile.foodSources.dietaryPattern !== "omnivore";

const hasRealBodyFat = (bodyComposition: BodyCompositionResult): boolean =>
  bodyComposition.bodyFatSource !== "estimated_fallback";

const hasWaistReading = (bodyComposition: BodyCompositionResult): boolean =>
  bodyComposition.waistToHeightRatio !== null;

const hasValidCoreAnthropometrics = (
  profile: CorePhysiologyProfile,
): boolean => {
  if (!isPositiveFiniteNumber(profile.weightKg)) return false;
  if (!isPositiveFiniteNumber(profile.heightCm)) return false;
  return isPositiveFiniteNumber(profile.age);
};

const hasDietaryContext = (profile: CorePhysiologyProfile): boolean => {
  if (profile.currentEatingHabit !== "typical_mixed") return true;
  if (profile.foodSources.dietaryPattern !== "omnivore") return true;
  return profile.foodSources.notes.trim().length > 0;
};

const hasTrainingDaySignal = (entry: WeeklyScheduleDay): boolean => {
  if (typeof entry.trainingDurationMinutes === "number") return true;
  return typeof entry.setsCount === "number";
};

const hasPeriodizationSignals = (ctx: CapabilityBuildContext): boolean => {
  if (!hasScheduleCustomization(ctx.weeklySchedule)) return false;
  if (hasRealBodyFat(ctx.bodyComposition)) return true;
  if (ctx.profile.mealsPerDay !== 3) return true;
  if ((ctx.appSignals.loggedMealsCount ?? 0) > 0) return true;
  return DAYS_OF_WEEK.some((d) =>
    hasTrainingDaySignal(ctx.weeklySchedule[d]),
  );
};

const resolveBodyCompMissingKeys = (
  profile: CorePhysiologyProfile,
  realBodyFat: boolean,
): string[] => {
  if (realBodyFat) return [];
  if (profile.bodyFatMethod === "direct") return [`${MISSING_PREFIX}directBf`];
  if (profile.sex === "female") {
    return [`${MISSING_PREFIX}navyCircumferencesFemale`];
  }
  return [`${MISSING_PREFIX}navyCircumferencesMale`];
};

const buildBodyCompCapability = (
  ctx: CapabilityBuildContext,
): EvaluatedCapability => {
  const realBodyFat = hasRealBodyFat(ctx.bodyComposition);
  const hasCore = hasValidCoreAnthropometrics(ctx.profile);
  const unlocked = hasCore && realBodyFat;
  return {
    id: "body_composition_precision",
    unlocked,
    sourceTier: "recommended",
    titleKey: `${ITEM_PREFIX}bodyCompTitle`,
    missingDataKeys: resolveBodyCompMissingKeys(ctx.profile, realBodyFat),
    summaryValue: unlocked
      ? `${ctx.bodyComposition.effectiveBodyFatPct}% · ${ctx.bodyComposition.lbmKg} / ${ctx.recommended.ffmi}`
      : undefined,
  };
};

const buildWaistCapability = (
  ctx: CapabilityBuildContext,
): EvaluatedCapability => {
  const hasWaist = hasWaistReading(ctx.bodyComposition);
  const unlocked = hasValidCoreAnthropometrics(ctx.profile) && hasWaist;
  return {
    id: "central_adiposity_risk",
    unlocked,
    sourceTier: "recommended",
    titleKey: `${ITEM_PREFIX}waistRiskTitle`,
    missingDataKeys: hasWaist
      ? []
      : [`${MISSING_PREFIX}waistCircumference`],
    summaryValue: unlocked
      ? `${ctx.bodyComposition.waistToHeightRatio}`
      : undefined,
  };
};

const isPrecisionMacrosUnlocked = (ctx: CapabilityBuildContext): boolean => {
  if (!hasValidCoreAnthropometrics(ctx.profile)) return false;
  if (hasRealBodyFat(ctx.bodyComposition)) return true;
  return hasDietaryContext(ctx.profile);
};

const buildPrecisionMacrosCapability = (
  ctx: CapabilityBuildContext,
): EvaluatedCapability => {
  const unlocked = isPrecisionMacrosUnlocked(ctx);
  return {
    id: "precision_macros_and_fiber",
    unlocked,
    sourceTier: "recommended",
    titleKey: `${ITEM_PREFIX}precisionMacrosTitle`,
    missingDataKeys: unlocked
      ? []
      : [`${MISSING_PREFIX}bodyFatOrEatingHabit`],
    summaryValue: unlocked
      ? `${ctx.recommended.proteinGrams}g P · ≤${ctx.recommended.saturatedCapGrams}g Sat · ${ctx.recommended.fiberGrams}g Fib`
      : undefined,
  };
};

const isHydrationMicrosUnlocked = (ctx: CapabilityBuildContext): boolean => {
  if (!hasValidCoreAnthropometrics(ctx.profile)) return false;
  return hasHydrationAndSunSignals(ctx.profile, ctx.appSignals);
};

const resolveHydrationDisplayMl = (ctx: CapabilityBuildContext): number => {
  if (ctx.state.systemTier === "advanced") {
    return ctx.micronutrients.recommendedHydrationMl;
  }
  return ctx.recommended.recommendedHydrationMl;
};

const buildHydrationMicrosCapability = (
  ctx: CapabilityBuildContext,
  unlocked: boolean,
): EvaluatedCapability => ({
  id: "hydration_and_bioavailability",
  unlocked,
  sourceTier: "recommended",
  titleKey: `${ITEM_PREFIX}hydrationMicrosTitle`,
  missingDataKeys: unlocked
    ? []
    : [`${MISSING_PREFIX}waterOrSunDiet`],
  summaryValue: unlocked ? `${resolveHydrationDisplayMl(ctx)} mL` : undefined,
});

const buildCarbPeriodizationCapability = (
  ctx: CapabilityBuildContext,
): EvaluatedCapability => {
  const unlocked = hasPeriodizationSignals(ctx);
  const carbValues = DAYS_OF_WEEK.map((d) => ctx.macros.days[d].carbsGrams);
  return {
    id: "weekly_carb_periodization",
    unlocked,
    sourceTier: "advanced",
    titleKey: `${ITEM_PREFIX}carbPeriodizationTitle`,
    missingDataKeys: unlocked
      ? []
      : [`${MISSING_PREFIX}scheduleOrMealLog`],
    summaryValue: unlocked
      ? `${Math.min(...carbValues)}–${Math.max(...carbValues)} g`
      : undefined,
  };
};

const resolveTrueTdeeSummary = (
  unlocked: boolean,
  trueTdeeKcal: number | null,
): string | undefined => {
  if (!unlocked) return undefined;
  if (trueTdeeKcal === null) return undefined;
  return `${trueTdeeKcal}`;
};

const buildTrueTdeeCapability = (
  ctx: CapabilityBuildContext,
): EvaluatedCapability => {
  const unlocked = ctx.plan.calibration.trueTdeeReady;
  return {
    id: "true_tdee_calibration",
    unlocked,
    sourceTier: "advanced",
    titleKey: `${ITEM_PREFIX}trueTdeeTitle`,
    missingDataKeys: unlocked
      ? []
      : [`${MISSING_PREFIX}calibrationCheckIns`],
    summaryValue: resolveTrueTdeeSummary(
      unlocked,
      ctx.plan.calibration.trueTdeeKcal,
    ),
  };
};

const buildCapabilitiesList = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  appSignals: AppUsageSignals,
): { capabilities: EvaluatedCapability[]; hydrationMicrosUnlocked: boolean } => {
  const ctx: CapabilityBuildContext = {
    state,
    plan,
    appSignals,
    profile: state.profile,
    weeklySchedule: state.weeklySchedule,
    bodyComposition: plan.bodyComposition,
    recommended: plan.recommended,
    macros: plan.macros,
    micronutrients: plan.micronutrients,
  };
  const hydrationMicrosUnlocked = isHydrationMicrosUnlocked(ctx);
  return {
    capabilities: [
      buildBodyCompCapability(ctx),
      buildWaistCapability(ctx),
      buildPrecisionMacrosCapability(ctx),
      buildHydrationMicrosCapability(ctx, hydrationMicrosUnlocked),
      buildCarbPeriodizationCapability(ctx),
      buildTrueTdeeCapability(ctx),
    ],
    hydrationMicrosUnlocked,
  };
};

export const evaluateNutritionCapabilities = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  referenceNowIso = formatLocalIsoDate(),
  appSignals: AppUsageSignals = {},
): CapabilityEvaluationResult => {
  const todayMs = getLocalTodayMidnightMs();
  const nowMs = parseIsoMs(referenceNowIso, todayMs);
  const startMs = parseIsoMs(state.calibration.programStartDate, nowMs);
  const daysActive = Math.max(0, diffCalendarDays(startMs, nowMs));

  const tierStatus = evaluateTierFieldCompleteness(
    state.profile,
    plan.bodyComposition,
  );
  const { capabilities, hydrationMicrosUnlocked } = buildCapabilitiesList(
    state,
    plan,
    appSignals,
  );
  const unlockedCapabilities = capabilities.filter((c) => c.unlocked);
  const lockedCapabilities = capabilities.filter((c) => !c.unlocked);
  const indexedUsage = indexUsageDates(appSignals.dailyLogs, state.checkIns);

  const adherence = evaluateDailyAdherence({
    state,
    plan,
    daysActive,
    indexedUsage,
    tierStatus,
    microsApplicable: state.systemTier === "recommended" || hydrationMicrosUnlocked,
  });

  const progressionNudge = resolveProgressionNudge(
    state.systemTier,
    adherence,
    state.progressionMeta,
  );

  return {
    daysActive,
    adherence,
    unlockedCount: unlockedCapabilities.length,
    totalCount: capabilities.length,
    capabilities,
    unlockedCapabilities,
    lockedCapabilities,
    progressionNudge,
  };
};
