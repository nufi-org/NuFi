import type {
  BodyCompositionResult,
  CorePhysiologyProfile,
  IntegratedNutritionPlan,
  MicronutrientTarget,
  NutritionSystemMode,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import { DAYS_OF_WEEK } from "./energyExpenditure";
import { resolveActiveDailyTargets } from "./activeTargets";
import { formatLocalIsoDate } from "./semanticParser";

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const ISO_DAY_REGEX = /^\d{4}-\d{2}-\d{2}$/;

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

export type CapabilityId =
  | "body_composition_precision"
  | "central_adiposity_risk"
  | "precision_macros_and_fiber"
  | "hydration_and_bioavailability"
  | "weekly_carb_periodization"
  | "true_tdee_calibration";

export interface DailyTrackedNutritionTotals {
  date: string; // YYYY-MM-DD
  mealsCount: number;
  /** Number of regular food meals logged (excluding pure supplement entries) */
  foodMealsCount?: number;
  /** Number of supplement items logged on this date */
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
  /** Supplemental or fortified portion of nutrients with supplemental-only ULs (Mg, B3, Folate, Vit E, B12) */
  addedOrSupplementTotals?: Partial<Record<string, number>>;
  /** Preformed retinol (USDA 1105 / supplement vit A) for IOM 3,000 mcg UL checks */
  preformedRetinolMcg?: number;
  hasRetinolAssayData?: boolean;
  totalFoodsCount?: number;
  foodsWithMicroDataCount?: number;
  caffeineMg?: number;
  /** Optional explicit same-meal co-logged nutrient pair flags (e.g. iron_calcium, iron_vitamin_c). */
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

const parseIsoMs = (isoDate: string | undefined, fallbackMs: number): number => {
  if (!isoDate) return fallbackMs;
  const parsed = Date.parse(isoDate.slice(0, 10));
  return Number.isFinite(parsed) ? parsed : fallbackMs;
};

export const areTier1RequiredFieldsComplete = (
  profile: CorePhysiologyProfile,
): boolean => {
  const hasSex = profile.sex === "male" || profile.sex === "female";
  const hasAge =
    Number.isFinite(profile.age) && profile.age >= 10 && profile.age <= 110;
  const hasHeight =
    Number.isFinite(profile.heightCm) &&
    profile.heightCm >= 80 &&
    profile.heightCm <= 260;
  const hasWeight =
    Number.isFinite(profile.weightKg) &&
    profile.weightKg >= 25 &&
    profile.weightKg <= 350;
  const hasGoal =
    profile.goal === "cut" ||
    profile.goal === "maintain" ||
    profile.goal === "bulk";
  const hasPace =
    profile.goal === "maintain" ||
    profile.goalPace === "conservative" ||
    profile.goalPace === "moderate" ||
    profile.goalPace === "aggressive";
  const hasActivity = VALID_STANDARD_ACTIVITIES.has(
    profile.standardActivityLevel,
  );
  const hasConfirmedHealth = profile.healthStatusConfirmed === true;

  return (
    hasSex &&
    hasAge &&
    hasHeight &&
    hasWeight &&
    hasGoal &&
    hasPace &&
    hasActivity &&
    hasConfirmedHealth
  );
};

export const areTier2RequiredFieldsComplete = (
  profile: CorePhysiologyProfile,
  bodyComposition: BodyCompositionResult,
): boolean => {
  if (!areTier1RequiredFieldsComplete(profile)) return false;

  const hasWork = VALID_WORK_LEVELS.has(profile.dailyWorkLevel);
  const hasExerciseFlag = typeof profile.doesExercise === "boolean";
  const hasExerciseDetails =
    !profile.doesExercise ||
    (VALID_EXERCISE_TYPES.has(profile.exerciseType) &&
      VALID_EXERCISE_INTENSITIES.has(profile.exerciseIntensity));
  const hasDiet = VALID_EATING_HABITS.has(profile.currentEatingHabit);
  const hasRealBodyFat = bodyComposition.bodyFatSource !== "estimated_fallback";

  return (
    hasWork &&
    hasExerciseFlag &&
    hasExerciseDetails &&
    hasDiet &&
    hasRealBodyFat
  );
};

const evaluateMicronutrientDayAdherence = (
  dayLog: DailyTrackedNutritionTotals,
  coreTargets: MicronutrientTarget[],
): boolean => {
  const hasFoodMicros =
    dayLog.hasFoodMicronutrientData ?? dayLog.hasMicronutrientData;
  if (!hasFoodMicros) {
    // Safe fallback when logged foods lack micronutrient breakdown
    return true;
  }

  const microSource = dayLog.foodMicronutrientTotals ?? dayLog.micronutrientTotals;

  const trackedTargets = coreTargets.filter((target) => {
    const val = microSource[target.id];
    return typeof val === "number" && Number.isFinite(val) && val > 0;
  });

  if (trackedTargets.length < 3) {
    // Sparse micronutrient payload on this day: do not block progression
    return true;
  }

  let metCount = 0;
  let ratioSum = 0;

  for (const target of trackedTargets) {
    const intake = microSource[target.id] ?? 0;
    const ratio = target.adjustedTarget > 0 ? intake / target.adjustedTarget : 1;
    ratioSum += Math.min(1.5, ratio);
    if (ratio >= 0.65) {
      metCount += 1;
    }
  }

  const avgRatio = ratioSum / trackedTargets.length;
  return metCount / trackedTargets.length >= 0.5 || avgRatio >= 0.65;
};

const evaluateDailyAdherence = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  daysActive: number,
  appSignals: AppUsageSignals,
  microsApplicable: boolean,
): AdherenceSummary => {
  const tier1FieldsComplete = areTier1RequiredFieldsComplete(state.profile);
  const tier2FieldsComplete = areTier2RequiredFieldsComplete(
    state.profile,
    plan.bodyComposition,
  );

  const baseTargets = resolveActiveDailyTargets(state, plan);

  const logsByDate = new Map<string, DailyTrackedNutritionTotals>();
  for (const log of appSignals.dailyLogs ?? []) {
    if (ISO_DAY_REGEX.test(log.date)) {
      logsByDate.set(log.date, log);
    }
  }

  const checkInsByDate = new Map<string, NutritionSystemState["checkIns"][number]>();
  for (const checkIn of state.checkIns) {
    const key = checkIn.date?.slice(0, 10);
    if (key && ISO_DAY_REGEX.test(key)) {
      checkInsByDate.set(key, checkIn);
    }
  }

  const allUsageDates = new Set<string>();
  const nutritionDates = new Set<string>();

  for (const [date, log] of logsByDate.entries()) {
    const foodMealsCount = log.foodMealsCount ?? log.mealsCount;
    if (foodMealsCount > 0 || log.waterMl > 0) {
      allUsageDates.add(date);
    }
    if (foodMealsCount > 0) {
      nutritionDates.add(date);
    }
  }
  for (const date of checkInsByDate.keys()) {
    allUsageDates.add(date);
    nutritionDates.add(date);
  }

  let adherentDaysCount = 0;

  for (const date of nutritionDates) {
    const mealLog = logsByDate.get(date);
    const checkIn = checkInsByDate.get(date);
    const dayTargets =
      state.systemTier === "advanced"
        ? resolveActiveDailyTargets(state, plan, date)
        : baseTargets;
    const targetCalories = dayTargets.targetCalories;
    const targetProtein = dayTargets.proteinGrams;
    const targetCarbs = dayTargets.carbsGrams;
    const targetFat = dayTargets.fatGrams;
    const hydrationTarget =
      state.systemTier === "recommended"
        ? plan.recommended.recommendedHydrationMl
        : state.systemTier === "advanced"
          ? plan.micronutrients.recommendedHydrationMl
          : state.profile.dailyWaterTargetMl > 0
            ? state.profile.dailyWaterTargetMl
            : plan.recommended.recommendedHydrationMl;

    let caloriesAndMacrosOk = false;
    const foodMealsCount = mealLog
      ? (mealLog.foodMealsCount ?? mealLog.mealsCount)
      : 0;
    if (mealLog && foodMealsCount > 0) {
      const calRatio = targetCalories > 0 ? mealLog.calories / targetCalories : 0;
      const proRatio =
        targetProtein > 0 ? mealLog.proteinGrams / targetProtein : 1;
      const carbRatio = targetCarbs > 0 ? mealLog.carbsGrams / targetCarbs : 1;
      const fatRatio = targetFat > 0 ? mealLog.fatGrams / targetFat : 1;

      caloriesAndMacrosOk =
        calRatio >= 0.85 &&
        calRatio <= 1.15 &&
        proRatio >= 0.85 &&
        proRatio <= 1.4 &&
        carbRatio >= 0.75 &&
        carbRatio <= 1.25 &&
        fatRatio >= 0.75 &&
        fatRatio <= 1.25;
    } else if (checkIn) {
      const calRatio =
        targetCalories > 0 ? checkIn.caloriesLogged / targetCalories : 0;
      caloriesAndMacrosOk =
        calRatio >= 0.85 &&
        calRatio <= 1.15 &&
        checkIn.adherencePct >= 80;
    }

    if (!caloriesAndMacrosOk) continue;

    // Water adherence: checked when tracked on that date (or explicit in check-in); safe fallback if sparse/absent
    let waterOk = true;
    if (mealLog && mealLog.waterMl > 0) {
      waterOk = mealLog.waterMl >= hydrationTarget * 0.8;
    } else if (checkIn && checkIn.hydrationConsistent === false) {
      waterOk = false;
    }
    if (!waterOk) continue;

    // Micronutrient adherence: checked when applicable for profile and food log contains micronutrient records
    let microsOk = true;
    if (microsApplicable && mealLog && foodMealsCount > 0) {
      microsOk = evaluateMicronutrientDayAdherence(
        mealLog,
        plan.recommended.coreMicronutrients,
      );
    }
    if (!microsOk) continue;

    adherentDaysCount += 1;
  }

  const usageDaysCount = Math.max(daysActive, allUsageDates.size);

  return {
    usageDaysCount,
    trackedDaysCount: allUsageDates.size,
    adherentDaysCount,
    tier1FieldsComplete,
    tier2FieldsComplete,
  };
};

export const evaluateNutritionCapabilities = (
  state: NutritionSystemState,
  plan: IntegratedNutritionPlan,
  referenceNowIso = formatLocalIsoDate(),
  appSignals: AppUsageSignals = {},
): CapabilityEvaluationResult => {
  const { profile, weeklySchedule, calibration, systemTier, progressionMeta } =
    state;
  const { bodyComposition, recommended, macros, micronutrients } = plan;

  const nowMs = parseIsoMs(referenceNowIso, Date.now());
  const startMs = parseIsoMs(calibration.programStartDate, nowMs);
  const daysActive = Math.max(0, Math.floor((nowMs - startMs) / MS_PER_DAY));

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

  const hasWaterOrMicroSignals =
    (appSignals.waterEntriesCount ?? 0) > 0 ||
    (appSignals.todayWaterMl ?? 0) > 0 ||
    profile.dailyWaterLoggedMl !== 2000 ||
    profile.waterConsistencyDays !== 5 ||
    profile.sunExposure !== "moderate" ||
    profile.physiologicalStatus !== "standard" ||
    profile.foodSources.dietaryPattern !== "omnivore";

  const dayTiers = new Set(DAYS_OF_WEEK.map((d) => weeklySchedule[d].exertionTier));
  const hasScheduleCustomization =
    dayTiers.size > 1 ||
    DAYS_OF_WEEK.some((d) => {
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

  const hasPeriodizationSignals =
    hasScheduleCustomization &&
    (hasRealBodyFat ||
      profile.mealsPerDay !== 3 ||
      (appSignals.loggedMealsCount ?? 0) > 0 ||
      DAYS_OF_WEEK.some(
        (d) =>
          typeof weeklySchedule[d].trainingDurationMinutes === "number" ||
          typeof weeklySchedule[d].setsCount === "number",
      ));

  const bodyCompMissing: string[] = [];
  if (!hasRealBodyFat) {
    if (profile.bodyFatMethod === "direct") {
      bodyCompMissing.push("nutritionSystem.capabilities.missing.directBf");
    } else {
      bodyCompMissing.push(
        profile.sex === "female"
          ? "nutritionSystem.capabilities.missing.navyCircumferencesFemale"
          : "nutritionSystem.capabilities.missing.navyCircumferencesMale",
      );
    }
  }

  const waistMissing: string[] = hasWaistReading
    ? []
    : ["nutritionSystem.capabilities.missing.waistCircumference"];

  const precisionMacrosUnlocked =
    hasValidCoreAnthropometrics && (hasRealBodyFat || hasDietaryContext);
  const precisionMacrosMissing: string[] = precisionMacrosUnlocked
    ? []
    : ["nutritionSystem.capabilities.missing.bodyFatOrEatingHabit"];

  const hydrationMicrosUnlocked =
    hasValidCoreAnthropometrics && hasWaterOrMicroSignals;
  const hydrationMicrosMissing: string[] = hydrationMicrosUnlocked
    ? []
    : ["nutritionSystem.capabilities.missing.waterOrSunDiet"];

  const carbPeriodizationMissing: string[] = hasPeriodizationSignals
    ? []
    : ["nutritionSystem.capabilities.missing.scheduleOrMealLog"];

  const trueTdeeUnlocked = plan.calibration.trueTdeeReady;
  const trueTdeeMissing: string[] = trueTdeeUnlocked
    ? []
    : ["nutritionSystem.capabilities.missing.calibrationCheckIns"];

  const carbValues = DAYS_OF_WEEK.map((d) => macros.days[d].carbsGrams);
  const minDayCarbs = Math.min(...carbValues);
  const maxDayCarbs = Math.max(...carbValues);

  const capabilities: EvaluatedCapability[] = [
    {
      id: "body_composition_precision",
      unlocked: hasValidCoreAnthropometrics && hasRealBodyFat,
      sourceTier: "recommended",
      titleKey: "nutritionSystem.capabilities.items.bodyCompTitle",
      missingDataKeys: bodyCompMissing,
      summaryValue:
        hasValidCoreAnthropometrics && hasRealBodyFat
          ? `${bodyComposition.effectiveBodyFatPct}% · ${bodyComposition.lbmKg} / ${recommended.ffmi}`
          : undefined,
    },
    {
      id: "central_adiposity_risk",
      unlocked: hasValidCoreAnthropometrics && hasWaistReading,
      sourceTier: "recommended",
      titleKey: "nutritionSystem.capabilities.items.waistRiskTitle",
      missingDataKeys: waistMissing,
      summaryValue:
        hasValidCoreAnthropometrics && hasWaistReading
          ? `${bodyComposition.waistToHeightRatio}`
          : undefined,
    },
    {
      id: "precision_macros_and_fiber",
      unlocked: precisionMacrosUnlocked,
      sourceTier: "recommended",
      titleKey: "nutritionSystem.capabilities.items.precisionMacrosTitle",
      missingDataKeys: precisionMacrosMissing,
      summaryValue: precisionMacrosUnlocked
        ? `${recommended.proteinGrams}g P · ≤${recommended.saturatedCapGrams}g Sat · ${recommended.fiberGrams}g Fib`
        : undefined,
    },
    {
      id: "hydration_and_bioavailability",
      unlocked: hydrationMicrosUnlocked,
      sourceTier: "recommended",
      titleKey: "nutritionSystem.capabilities.items.hydrationMicrosTitle",
      missingDataKeys: hydrationMicrosMissing,
      summaryValue: hydrationMicrosUnlocked
        ? `${state.systemTier === "advanced" ? micronutrients.recommendedHydrationMl : recommended.recommendedHydrationMl} mL`
        : undefined,
    },
    {
      id: "weekly_carb_periodization",
      unlocked: hasPeriodizationSignals,
      sourceTier: "advanced",
      titleKey: "nutritionSystem.capabilities.items.carbPeriodizationTitle",
      missingDataKeys: carbPeriodizationMissing,
      summaryValue: hasPeriodizationSignals
        ? `${minDayCarbs}–${maxDayCarbs} g`
        : undefined,
    },
    {
      id: "true_tdee_calibration",
      unlocked: trueTdeeUnlocked,
      sourceTier: "advanced",
      titleKey: "nutritionSystem.capabilities.items.trueTdeeTitle",
      missingDataKeys: trueTdeeMissing,
      summaryValue:
        trueTdeeUnlocked && plan.calibration.trueTdeeKcal !== null
          ? `${plan.calibration.trueTdeeKcal}`
          : undefined,
    },
  ];

  const unlockedCapabilities = capabilities.filter((c) => c.unlocked);
  const lockedCapabilities = capabilities.filter((c) => !c.unlocked);

  const adherence = evaluateDailyAdherence(
    state,
    plan,
    daysActive,
    appSignals,
    systemTier === "recommended" || hydrationMicrosUnlocked,
  );

  const progressionNudge = resolveProgressionNudge(
    systemTier,
    adherence,
    progressionMeta,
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

const resolveProgressionNudge = (
  systemTier: NutritionSystemMode,
  adherence: AdherenceSummary,
  progressionMeta?: NutritionSystemState["progressionMeta"],
): ProgressionNudge | null => {
  // Never show upgrade prompts once on Tier 3
  if (systemTier === "advanced") return null;

  // Exclude users who started directly in Tier 2/3 or switched to a higher tier early
  const initialTier = progressionMeta?.initialTier ?? systemTier;
  if (initialTier !== "standard") return null;
  if (
    progressionMeta?.earlySwitchTier !== null &&
    progressionMeta?.earlySwitchTier !== undefined
  ) {
    return null;
  }

  const dismissed = progressionMeta?.dismissedNudges ?? {};

  if (systemTier === "standard") {
    if (dismissed.recommended) return null;
    if (
      adherence.tier1FieldsComplete &&
      adherence.usageDaysCount >= 6 &&
      adherence.adherentDaysCount >= 3
    ) {
      return {
        targetTier: "recommended",
        titleKey: "nutritionSystem.capabilities.nudges.toTier2Title",
        bodyKey: "nutritionSystem.capabilities.nudges.toTier2Body",
        prefillNoteKey: "nutritionSystem.capabilities.nudges.prefilledHint",
        benefitsKeys: [
          "nutritionSystem.capabilities.nudges.toTier2BenefitSport",
          "nutritionSystem.capabilities.nudges.toTier2BenefitBodyFat",
          "nutritionSystem.capabilities.nudges.toTier2BenefitMicros",
        ],
        ctaKey: "nutritionSystem.capabilities.nudges.toTier2Cta",
      };
    }
    return null;
  }

  if (systemTier === "recommended") {
    if (dismissed.advanced) return null;
    if (
      adherence.tier2FieldsComplete &&
      adherence.usageDaysCount >= 10 &&
      adherence.adherentDaysCount >= 4
    ) {
      return {
        targetTier: "advanced",
        titleKey: "nutritionSystem.capabilities.nudges.toTier3Title",
        bodyKey: "nutritionSystem.capabilities.nudges.toTier3Body",
        prefillNoteKey: "nutritionSystem.capabilities.nudges.prefilledHint",
        benefitsKeys: [
          "nutritionSystem.capabilities.nudges.toTier3BenefitSchedule",
          "nutritionSystem.capabilities.nudges.toTier3BenefitCarbs",
          "nutritionSystem.capabilities.nudges.toTier3BenefitTdee",
        ],
        ctaKey: "nutritionSystem.capabilities.nudges.toTier3Cta",
      };
    }
  }

  return null;
};
