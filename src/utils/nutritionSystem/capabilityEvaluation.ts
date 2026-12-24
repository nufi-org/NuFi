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

export const indexUsageDates = (
  dailyLogs: readonly DailyTrackedNutritionTotals[] | undefined,
  checkIns: NutritionSystemState["checkIns"],
): IndexedUsageDates => {
  const logsByDate = new Map<string, DailyTrackedNutritionTotals>();
  for (const log of dailyLogs ?? []) {
    if (isValidIsoDayString(log.date)) logsByDate.set(log.date, log);
  }

  const checkInsByDate = new Map<string, NutritionSystemState["checkIns"][number]>();
  for (const checkIn of checkIns) {
    const key = checkIn.date?.slice(0, 10);
    if (isValidIsoDayString(key)) checkInsByDate.set(key, checkIn);
  }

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

  return { logsByDate, checkInsByDate, allUsageDates, nutritionDates };
};

const evaluateMicronutrientDayAdherence = (
  dayLog: DailyTrackedNutritionTotals,
  coreTargets: MicronutrientTarget[],
): boolean => {
  const hasFoodMicros =
    dayLog.hasFoodMicronutrientData ?? dayLog.hasMicronutrientData;
  if (!hasFoodMicros) return true;

  const microSource = dayLog.foodMicronutrientTotals ?? dayLog.micronutrientTotals;
  const trackedTargets = coreTargets.filter((target) => {
    const val = microSource[target.id];
    return typeof val === "number" && Number.isFinite(val) && val > 0;
  });
  if (trackedTargets.length < 3) return true;

  let metCount = 0;
  let ratioSum = 0;
  for (const target of trackedTargets) {
    const intake = microSource[target.id] ?? 0;
    const ratio = target.adjustedTarget > 0 ? intake / target.adjustedTarget : 1;
    ratioSum += Math.min(1.5, ratio);
    if (ratio >= 0.65) metCount += 1;
  }

  return (
    metCount / trackedTargets.length >= 0.5 ||
    ratioSum / trackedTargets.length >= 0.65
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

const isDayMacrosAdherent = (
  mealLog: DailyTrackedNutritionTotals | undefined,
  checkIn: NutritionSystemState["checkIns"][number] | undefined,
  dayTargets: ReturnType<typeof resolveActiveDailyTargets>,
): boolean => {
  const foodMealsCount = mealLog ? (mealLog.foodMealsCount ?? mealLog.mealsCount) : 0;
  if (mealLog && foodMealsCount > 0) {
    const calRatio =
      dayTargets.targetCalories > 0
        ? mealLog.calories / dayTargets.targetCalories
        : 0;
    const proRatio =
      dayTargets.proteinGrams > 0
        ? mealLog.proteinGrams / dayTargets.proteinGrams
        : 1;
    const carbRatio =
      dayTargets.carbsGrams > 0
        ? mealLog.carbsGrams / dayTargets.carbsGrams
        : 1;
    const fatRatio =
      dayTargets.fatGrams > 0 ? mealLog.fatGrams / dayTargets.fatGrams : 1;

    return (
      isInRange(calRatio, 0.85, 1.15) &&
      isInRange(proRatio, 0.85, 1.4) &&
      isInRange(carbRatio, 0.75, 1.25) &&
      isInRange(fatRatio, 0.75, 1.25)
    );
  }

  if (!checkIn) return false;
  const calRatio =
    dayTargets.targetCalories > 0
      ? checkIn.caloriesLogged / dayTargets.targetCalories
      : 0;
  return isInRange(calRatio, 0.85, 1.15) && checkIn.adherencePct >= 80;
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

const isTrackedDayAdherent = (
  date: string,
  ctx: DailyAdherenceContext,
  baseTargets: ReturnType<typeof resolveActiveDailyTargets>,
  hydrationTarget: number,
): boolean => {
  const { state, plan, indexedUsage, microsApplicable } = ctx;
  const mealLog = indexedUsage.logsByDate.get(date);
  const checkIn = indexedUsage.checkInsByDate.get(date);
  const dayTargets =
    state.systemTier === "advanced"
      ? resolveActiveDailyTargets(state, plan, date)
      : baseTargets;

  if (!isDayMacrosAdherent(mealLog, checkIn, dayTargets)) return false;
  if (!isDayWaterAdherent(mealLog, checkIn, hydrationTarget)) return false;

  const foodMealsCount = mealLog ? (mealLog.foodMealsCount ?? mealLog.mealsCount) : 0;
  if (microsApplicable && mealLog && foodMealsCount > 0) {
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

const resolveProgressionNudge = (
  systemTier: NutritionSystemMode,
  adherence: AdherenceSummary,
  progressionMeta?: NutritionSystemState["progressionMeta"],
): ProgressionNudge | null => {
  const rule = PROGRESSION_NUDGE_RULES[systemTier];
  if (!rule) return null;
  if ((progressionMeta?.initialTier ?? systemTier) !== "standard") return null;
  if (progressionMeta?.earlySwitchTier != null) return null;
  if (progressionMeta?.dismissedNudges?.[rule.dismissKey]) return null;

  const fieldsOk = rule.requiresTier2Fields
    ? adherence.tier2FieldsComplete
    : adherence.tier1FieldsComplete;
  if (!fieldsOk) return null;
  if (adherence.usageDaysCount < rule.minUsageDays) return null;
  if (adherence.adherentDaysCount < rule.minAdherentDays) return null;

  return rule.nudge;
};

const hasScheduleCustomization = (
  weeklySchedule: NutritionSystemState["weeklySchedule"],
): boolean => {
  const dayTiers = new Set(DAYS_OF_WEEK.map((d) => weeklySchedule[d].exertionTier));
  if (dayTiers.size > 1) return true;

  return DAYS_OF_WEEK.some((d) => {
    const entry = weeklySchedule[d];
    return (
      typeof entry.nonExerciseSteps === "number" ||
      typeof entry.trainingDurationMinutes === "number" ||
      typeof entry.setsCount === "number" ||
      (entry.sportType?.trim().length ?? 0) > 0 ||
      entry.executionLog.adherenceStatus !== "as_planned" ||
      (entry.executionLog.stateTags?.length ?? 0) > 0
    );
  });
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

const buildCapabilitiesList = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  appSignals: AppUsageSignals,
): { capabilities: EvaluatedCapability[]; hydrationMicrosUnlocked: boolean } => {
  const { profile, weeklySchedule } = state;
  const { bodyComposition, recommended, macros, micronutrients } = plan;

  const hasValidCoreAnthropometrics =
    Number.isFinite(profile.weightKg) &&
    profile.weightKg > 0 &&
    Number.isFinite(profile.heightCm) &&
    profile.heightCm > 0 &&
    Number.isFinite(profile.age) &&
    profile.age > 0;
  const hasRealBodyFat = bodyComposition.bodyFatSource !== "estimated_fallback";
  const hasWaistReading = bodyComposition.waistToHeightRatio !== null;
  const hasDietaryContext =
    profile.currentEatingHabit !== "typical_mixed" ||
    profile.foodSources.dietaryPattern !== "omnivore" ||
    profile.foodSources.notes.trim().length > 0;

  const bodyCompUnlocked = hasValidCoreAnthropometrics && hasRealBodyFat;
  const waistUnlocked = hasValidCoreAnthropometrics && hasWaistReading;
  const precisionMacrosUnlocked =
    hasValidCoreAnthropometrics && (hasRealBodyFat || hasDietaryContext);
  const hydrationMicrosUnlocked =
    hasValidCoreAnthropometrics && hasHydrationAndSunSignals(profile, appSignals);

  const hasPeriodizationSignals =
    hasScheduleCustomization(weeklySchedule) &&
    (hasRealBodyFat ||
      profile.mealsPerDay !== 3 ||
      (appSignals.loggedMealsCount ?? 0) > 0 ||
      DAYS_OF_WEEK.some(
        (d) =>
          typeof weeklySchedule[d].trainingDurationMinutes === "number" ||
          typeof weeklySchedule[d].setsCount === "number",
      ));

  const bodyCompMissing = hasRealBodyFat
    ? []
    : [
        profile.bodyFatMethod === "direct"
          ? `${MISSING_PREFIX}directBf`
          : profile.sex === "female"
            ? `${MISSING_PREFIX}navyCircumferencesFemale`
            : `${MISSING_PREFIX}navyCircumferencesMale`,
      ];
  const carbValues = DAYS_OF_WEEK.map((d) => macros.days[d].carbsGrams);
  const trueTdeeUnlocked = plan.calibration.trueTdeeReady;
  const hydrationMl =
    state.systemTier === "advanced"
      ? micronutrients.recommendedHydrationMl
      : recommended.recommendedHydrationMl;

  const capabilities: EvaluatedCapability[] = [
    {
      id: "body_composition_precision",
      unlocked: bodyCompUnlocked,
      sourceTier: "recommended",
      titleKey: `${ITEM_PREFIX}bodyCompTitle`,
      missingDataKeys: bodyCompMissing,
      summaryValue: bodyCompUnlocked
        ? `${bodyComposition.effectiveBodyFatPct}% · ${bodyComposition.lbmKg} / ${recommended.ffmi}`
        : undefined,
    },
    {
      id: "central_adiposity_risk",
      unlocked: waistUnlocked,
      sourceTier: "recommended",
      titleKey: `${ITEM_PREFIX}waistRiskTitle`,
      missingDataKeys: hasWaistReading
        ? []
        : [`${MISSING_PREFIX}waistCircumference`],
      summaryValue: waistUnlocked
        ? `${bodyComposition.waistToHeightRatio}`
        : undefined,
    },
    {
      id: "precision_macros_and_fiber",
      unlocked: precisionMacrosUnlocked,
      sourceTier: "recommended",
      titleKey: `${ITEM_PREFIX}precisionMacrosTitle`,
      missingDataKeys: precisionMacrosUnlocked
        ? []
        : [`${MISSING_PREFIX}bodyFatOrEatingHabit`],
      summaryValue: precisionMacrosUnlocked
        ? `${recommended.proteinGrams}g P · ≤${recommended.saturatedCapGrams}g Sat · ${recommended.fiberGrams}g Fib`
        : undefined,
    },
    {
      id: "hydration_and_bioavailability",
      unlocked: hydrationMicrosUnlocked,
      sourceTier: "recommended",
      titleKey: `${ITEM_PREFIX}hydrationMicrosTitle`,
      missingDataKeys: hydrationMicrosUnlocked
        ? []
        : [`${MISSING_PREFIX}waterOrSunDiet`],
      summaryValue: hydrationMicrosUnlocked ? `${hydrationMl} mL` : undefined,
    },
    {
      id: "weekly_carb_periodization",
      unlocked: hasPeriodizationSignals,
      sourceTier: "advanced",
      titleKey: `${ITEM_PREFIX}carbPeriodizationTitle`,
      missingDataKeys: hasPeriodizationSignals
        ? []
        : [`${MISSING_PREFIX}scheduleOrMealLog`],
      summaryValue: hasPeriodizationSignals
        ? `${Math.min(...carbValues)}–${Math.max(...carbValues)} g`
        : undefined,
    },
    {
      id: "true_tdee_calibration",
      unlocked: trueTdeeUnlocked,
      sourceTier: "advanced",
      titleKey: `${ITEM_PREFIX}trueTdeeTitle`,
      missingDataKeys: trueTdeeUnlocked
        ? []
        : [`${MISSING_PREFIX}calibrationCheckIns`],
      summaryValue:
        trueTdeeUnlocked && plan.calibration.trueTdeeKcal !== null
          ? `${plan.calibration.trueTdeeKcal}`
          : undefined,
    },
  ];

  return { capabilities, hydrationMicrosUnlocked };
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
