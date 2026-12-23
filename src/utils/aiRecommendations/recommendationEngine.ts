import { MealTime, type Food } from "@/src/screens/home/types";
import type {
  DayScheduleEntry,
  MenstrualCyclePhase,
  NutritionGoal,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import { isSupplementFoodEntry } from "@/src/utils/nutritionSystem/supplementUtils";
import {
  formatLocalDateKey,
  parseIsoDateToDayOfWeek,
  resolveActiveDailyTargets,
} from "@/src/utils/nutritionSystem/activeTargets";
import { evaluateNutritionCapabilities } from "@/src/utils/nutritionSystem/capabilities";
import { resolveConfiguredMainMealSlots } from "@/src/utils/nutritionSystem/mealSlots";
import { parseNutritionText } from "@/src/utils/nutritionSystem/semanticParser";
import {
  buildMealTimeline,
  deriveBudgetState,
  deriveMealTimingSignals,
  detectLateCaffeineFromInputs,
  extractClinicalFlags,
  getClockPartsInTimezone,
  resolveEvaluationScope,
  resolveSportContext,
  resolveVerifiedTimeContext,
  type RawTimelineSlotInput,
} from "./contextExtractors";
import {
  isHourInPersonalDinnerBuffer,
  isLocalTimePastFirstMealThreshold,
  resolveCircadianSchedule,
} from "./circadianProfile";
import {
  analyzeFoodLogHistory,
  evaluateFoodImpactForUser,
  summarizeFoodQuality,
} from "./foodQualityAnalyzer";
import {
  RULESET_VERSION,
  SCHEMA_VERSION,
  TAXONOMY_VERSION,
  TIMING_AND_PACING_THRESHOLDS,
} from "./contracts";
import type {
  AdvisorDiagnostics,
  AdvisorStateFlags,
  AdvisorTimeOfDay,
  AnalyzedFoodImpact,
  BudgetState,
  CompactSignalCounts,
  DailyAdvisorContext,
  DailyScenarioBadge,
  DataGapSummary,
  LocalizedTextRef,
  MealPacingStatus,
  MealSpacingPattern,
  RecommendationActionItem,
  RecommendationEngineInput,
  RecommendationPriority,
  ScoreBreakdown,
  SourceBasisCaveat,
  StructuredAIRecommendation,
  SuppressedCaveat,
  TargetsSnapshot,
  TimeOfDayPhase,
  UsdaSourceDataType,
  VerdictMode,
} from "./types";

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value));

const round1 = (value: number): number => Math.round(value * 10) / 10;

const EXPECTED_WATER_FRACTION_BY_PHASE: Record<TimeOfDayPhase, number> = {
  morning: 0.28,
  midday: 0.58,
  afternoon: 0.72,
  evening: 0.94,
  night: 1.0,
  past_day: 1.0,
  unverified: 0.5,
};

const countActiveInputs = (
  state: NutritionSystemState,
  dayEntry: DayScheduleEntry | undefined,
  foodCount: number,
  waterMl: number,
  historyCount: number,
): number => {
  let count = 0;
  if (state.profile.weightKg > 0 && state.profile.heightCm > 0) count += 1;
  if (state.profile.goal) count += 1;
  if (
    state.profile.physiologicalStatus &&
    state.profile.physiologicalStatus !== "standard"
  ) {
    count += 1;
  }
  if (
    state.profile.healthConditions.trim() ||
    state.profile.medications.trim() ||
    state.profile.labResults.trim()
  ) {
    count += 1;
  }
  if (dayEntry?.hasTraining || state.profile.doesExercise) count += 1;
  if (dayEntry?.executionLog?.sleepHours || dayEntry?.executionLog?.sleepQuality) {
    count += 1;
  }
  if ((dayEntry?.executionLog?.stateTags?.length ?? 0) > 0) count += 1;
  if (foodCount > 0) count += 1;
  if (waterMl > 0) count += 1;
  if (historyCount > 0) count += 1;
  return count;
};

const resolveCaffeineLimitMg = (
  state: NutritionSystemState,
  hasHypertension: boolean,
): number => {
  if (state.profile.physiologicalStatus === "pregnant") return 200; // ACOG / WHO
  if ((state.profile.age ?? 30) < 18) return 100; // AAP adolescent limit
  if (state.profile.physiologicalStatus === "lactating") return 300; // CDC
  if (hasHypertension) return 300;
  return 400; // FDA healthy adult ceiling
};

const resolveClinicalWaterTargetMl = (
  state: NutritionSystemState,
  baseWaterTargetMl: number,
  dailySweatMinutes: number,
  clinical?: {
    heartFailure?: boolean;
    kidneyStones?: boolean;
    kidneyCaution?: boolean;
  },
): number => {
  let target = Math.max(1600, baseWaterTargetMl || 2200);
  // AHA: avoid pushing high fluid targets automatically when heart failure / edema is noted
  if (clinical?.heartFailure) {
    return Math.round(Math.min(target, 2000));
  }
  // IOM / ACOG fluid recommendations for pregnancy (~2.7-3.0 L) and lactation (~3.2-3.8 L)
  if (state.profile.physiologicalStatus === "pregnant") {
    target = Math.max(target, 2700);
  } else if (state.profile.physiologicalStatus === "lactating") {
    target = Math.max(target, 3200);
  }
  // AUA / NIDDK: high fluid dilution to prevent kidney stone recurrence
  if (clinical?.kidneyStones && !clinical?.kidneyCaution) {
    target = Math.max(target, 2500);
  }
  if (dailySweatMinutes >= 60) {
    target = Math.max(target, Math.round(state.profile.weightKg * 38 + 450));
  }
  return Math.round(target);
};

const computeScoreBreakdown = (params: {
  timeOfDayPhase: TimeOfDayPhase;
  timeOfDay: AdvisorTimeOfDay;
  timeBindingApplied: boolean;
  targets: TargetsSnapshot;
  budgetState: BudgetState;
  remainingBudgetRatio: number | null;
  expectedRemainingMeals: number;
  isFirstMealOfDay: boolean;
  lateMealCalories: number;
  lateMealFat: number;
  userGoal: NutritionGoal;
  eveningWorkout: boolean;
  giRefluxOrIbs: boolean;
  nightShift: boolean;
  ramadanFasting: boolean;
  heavyLateDinnerNote: boolean;
  foodCount: number;
  foodSummary: ReturnType<typeof summarizeFoodQuality>;
  micronutrientItemsCount: number;
  microOptimalCount: number;
  microAttentionLow: number;
  microCriticalLow: number;
  microCriticalHigh: number;
  waterTargetMl: number;
  waterConsumedMl: number;
  dailySweatMinutes: number;
  sleepHours: number | null;
  sleepQuality: number | null;
  poorSleep: boolean;
  lateCaffeine: boolean;
  highStress: boolean;
  missedTraining: boolean;
  hypertension: boolean;
  dyslipidemia: boolean;
  diabetesOrIR: boolean;
  spacingPattern: MealSpacingPattern;
  pacingStatus: MealPacingStatus;
}): ScoreBreakdown => {
  const {
    timeOfDayPhase,
    timeOfDay,
    timeBindingApplied,
    targets,
    budgetState,
    remainingBudgetRatio,
    expectedRemainingMeals,
    isFirstMealOfDay,
    lateMealCalories,
    lateMealFat,
    userGoal,
    eveningWorkout,
    giRefluxOrIbs,
    nightShift,
    ramadanFasting,
    heavyLateDinnerNote,
    foodCount,
    foodSummary,
    micronutrientItemsCount,
    microOptimalCount,
    microAttentionLow,
    microCriticalLow,
    microCriticalHigh,
    waterTargetMl,
    waterConsumedMl,
    dailySweatMinutes,
    sleepHours,
    poorSleep,
    lateCaffeine,
    highStress,
    missedTraining,
    hypertension,
    dyslipidemia,
    diabetesOrIR,
    spacingPattern,
    pacingStatus,
  } = params;

  const calRatio = targets.caloriesConsumed / Math.max(1, targets.caloriesTarget);
  const proRatio = targets.proteinConsumed / Math.max(1, targets.proteinTarget);

  const hasCaloricFood = foodCount > 0 && targets.caloriesConsumed > 0;

  // 1. Macro Alignment (0-10) — capacity/budget weighted; never uses timeOfDay alone as a punitive deficit rule
  let macroAlignment: number | null = null;
  if (
    hasCaloricFood &&
    budgetState !== "unconfigured" &&
    remainingBudgetRatio !== null
  ) {
    let calScore = 9.4;
    if (budgetState === "over_budget") {
      const overRatio = Math.max(0, -remainingBudgetRatio);
      calScore = clamp(9.4 - overRatio * 14, 1.5, 8.6);
    } else if (
      !timeBindingApplied ||
      timeOfDayPhase === "unverified" ||
      isFirstMealOfDay
    ) {
      calScore = calRatio >= 0.75 ? 9.6 : 8.9;
    } else if (timeOfDayPhase === "past_day" || expectedRemainingMeals === 0) {
      if (calRatio >= 0.85 && calRatio <= 1.1) {
        calScore = 9.7;
      } else if (calRatio < 0.55) {
        calScore = clamp(5.2 + calRatio * 5.0, 3.0, 8.2);
      } else {
        calScore = clamp(7.8 + calRatio * 2.0, 7.2, 9.5);
      }
    } else {
      const perRemainingMealShare =
        Math.max(0, remainingBudgetRatio) / Math.max(1, expectedRemainingMeals);
      calScore =
        perRemainingMealShare > 0.65
          ? clamp(8.4 - (perRemainingMealShare - 0.65) * 3.0, 6.6, 8.5)
          : 9.4;
    }

    let proScore = 9.4;
    if (proRatio > 1.5) {
      proScore = 7.8;
    } else if (
      !timeBindingApplied ||
      isFirstMealOfDay ||
      expectedRemainingMeals >= 1
    ) {
      proScore = proRatio >= 0.85 ? 9.8 : 8.9;
    } else {
      proScore =
        proRatio >= 0.85 ? 9.8 : clamp(5.8 + proRatio * 4.2, 3.5, 9.2);
    }

    if (pacingStatus === "front_loaded") {
      calScore -= 1.1;
    } else if (pacingStatus === "late_low_budget") {
      calScore -= 1.2;
    }

    macroAlignment = round1(clamp(calScore * 0.55 + proScore * 0.45, 1, 10));
  }

  // 2. Food Quality (0-10, grounded in WHO & NIH NOVA guidelines) — only when caloric food is logged
  let foodQuality: number | null = null;
  if (hasCaloricFood) {
    let qualityScore = 7.8;
    qualityScore += (foodSummary.wholeCaloriesPct / 100) * 1.8;

    // NIH Hall et al. 2019 ultra-processed penalty
    qualityScore -= (foodSummary.processedCaloriesPct / 100) * 4.2;
    if (foodSummary.ultraProcessedCount >= 2) qualityScore -= 1.0;

    // WHO free sugars (<10% energy; stricter for diabetes/IR)
    if (foodSummary.freeSugarPctOfEnergy >= 18) qualityScore -= 2.0;
    else if (foodSummary.freeSugarPctOfEnergy >= 10) qualityScore -= 1.2;
    else if (diabetesOrIR && foodSummary.freeSugarPctOfEnergy >= 6) qualityScore -= 0.9;

    // WHO saturated fat (<10%; AHA <6% dyslipidemia) & Trans fat (<1%)
    if (foodSummary.transFatGrams >= 0.5) qualityScore -= 1.5;
    if (foodSummary.satFatPctOfEnergy >= 14) qualityScore -= 1.6;
    else if (foodSummary.satFatPctOfEnergy >= 10) qualityScore -= 0.9;
    else if (dyslipidemia && foodSummary.satFatPctOfEnergy >= 6.5) qualityScore -= 0.8;

    // Sodium (WHO <2000 mg; NASEM CDRR 2300 mg; AHA HTN <=1500 mg)
    const sodiumCeiling = hypertension ? 1500 : 2300;
    if (foodSummary.sodiumMg > sodiumCeiling * 1.35) qualityScore -= 1.6;
    else if (foodSummary.sodiumMg > sodiumCeiling) qualityScore -= 0.9;

    // Fiber density bonus (IOM/ADA >=14 g / 1000 kcal)
    if (foodSummary.fiberPer1000Kcal >= 14) qualityScore += 1.0;
    else if (foodSummary.fiberPer1000Kcal >= 9) qualityScore += 0.4;
    else if (targets.caloriesConsumed >= 500 && foodSummary.fiberPer1000Kcal < 5) {
      qualityScore -= 0.9;
    }

    if (foodSummary.omega3G >= 0.5) qualityScore += 0.4;
    if (foodSummary.potassiumMg >= 2500) qualityScore += 0.4;

    if (foodSummary.alcoholG > 0) qualityScore -= 1.0;
    foodQuality = round1(clamp(qualityScore, 1, 10));
  }

  // 3. Hydration (0-10) — only scored when water intake is actually logged (> 0 mL)
  let hydration: number | null = null;
  if (waterConsumedMl > 0) {
    const expectedWaterRatio = !timeBindingApplied
      ? 0.5
      : Math.max(0.25, EXPECTED_WATER_FRACTION_BY_PHASE[timeOfDayPhase]);
    const adjustedWaterTargetForHour = Math.max(
      450,
      waterTargetMl * expectedWaterRatio,
    );
    const waterPaceRatio = waterConsumedMl / adjustedWaterTargetForHour;
    let hydrationScore = clamp(waterPaceRatio * 9.2, 1.5, 10);
    if (
      timeBindingApplied &&
      dailySweatMinutes >= 45 &&
      waterConsumedMl < waterTargetMl * 0.45 &&
      timeOfDayPhase !== "morning"
    ) {
      hydrationScore = Math.min(hydrationScore, 5.2);
    }
    hydration = round1(hydrationScore);
  }

  // 4. Micronutrients (0-10) — only scored when real micronutrient items have data
  let micronutrients: number | null = null;
  if (micronutrientItemsCount > 0) {
    const base =
      (microOptimalCount / Math.max(1, micronutrientItemsCount)) * 9.5 + 1.0;
    const penalty =
      microCriticalLow * 0.7 +
      microCriticalHigh * 0.9 +
      microAttentionLow * 0.25;
    micronutrients = round1(clamp(base - penalty, 1.5, 10));
  }

  // 5. Recovery & Timing (0-10) — only scored when sleep, stress, caffeine, missed training, or meals are logged
  const hasRecoveryOrTimingData =
    sleepHours !== null ||
    params.sleepQuality !== null ||
    poorSleep ||
    lateCaffeine ||
    targets.caffeineMg > 0 ||
    highStress ||
    missedTraining ||
    hasCaloricFood;
  let recoveryAndTiming: number | null = null;
  if (hasRecoveryOrTimingData) {
    let recoveryScore = 8.4;
    if (poorSleep || (sleepHours !== null && sleepHours < 6.5)) {
      recoveryScore -= 2.2;
    } else if (sleepHours !== null && sleepHours >= 7 && sleepHours <= 9.5) {
      recoveryScore += 0.7;
    }
    if (lateCaffeine) recoveryScore -= 1.8;
    if (targets.caffeineMg > targets.caffeineLimitMg) recoveryScore -= 1.6;
    if (highStress) recoveryScore -= 0.9;
    if (missedTraining) recoveryScore -= 0.6;

    // Late-night heavy/fatty meal caveat: requires verified time + heavy/high-fat or GI/sleep trigger
    const isTrueLateHeavyMeal =
      timeBindingApplied &&
      !nightShift &&
      !ramadanFasting &&
      (timeOfDay === "late_night" ||
        (timeOfDay === "evening" &&
          lateMealCalories >= Math.max(700, targets.caloriesTarget * 0.48)) ||
        heavyLateDinnerNote) &&
      (lateMealCalories >= Math.max(550, targets.caloriesTarget * 0.3) ||
        lateMealFat >= 22 ||
        giRefluxOrIbs ||
        poorSleep);

    if (isTrueLateHeavyMeal) {
      let latePenalty = 1.2;
      if (eveningWorkout && lateMealFat < 28 && !giRefluxOrIbs && !poorSleep) {
        latePenalty = 0.5;
      } else if (giRefluxOrIbs || poorSleep || userGoal === "cut") {
        latePenalty = 1.5;
      }
      recoveryScore -= latePenalty; // AHA circadian insulin sensitivity & reflux impact
    }

    // Sequence/spacing & cumulative late-budget adjustments (kept distinct from foodQuality & groundingStatus)
    if (spacingPattern === "clustered") {
      recoveryScore -= 0.8;
    } else if (spacingPattern === "long_gap") {
      recoveryScore -= 0.6;
    }
    if (pacingStatus === "late_low_budget") {
      recoveryScore -= 1.0;
    }

    recoveryAndTiming = round1(clamp(recoveryScore, 1.5, 10));
  }

  const weightedPillars: { value: number | null; weight: number }[] = [
    { value: macroAlignment, weight: 0.26 },
    { value: foodQuality, weight: 0.28 },
    { value: hydration, weight: 0.16 },
    { value: micronutrients, weight: 0.14 },
    { value: recoveryAndTiming, weight: 0.16 },
  ];
  const activePillars = weightedPillars.filter(
    (pillar): pillar is { value: number; weight: number } =>
      pillar.value !== null,
  );
  // Never emit an overall daily nutrition score when no caloric meal/food has been logged
  // (e.g., water-only, supplements-only, sleep/recovery-only, or zero-calorie drinks).
  // Individual logged pillars (hydration, micronutrients, recoveryAndTiming) remain visible.
  const overall =
    !hasCaloricFood || activePillars.length === 0
      ? null
      : round1(
          clamp(
            activePillars.reduce((sum, p) => sum + p.value * p.weight, 0) /
              activePillars.reduce((sum, p) => sum + p.weight, 0),
            0,
            10,
          ),
        );

  return {
    overall,
    macroAlignment,
    foodQuality,
    hydration,
    micronutrients,
    recoveryAndTiming,
  };
};

const PRIORITY_ORDER: Record<RecommendationPriority, number> = {
  high: 0,
  medium: 1,
  info: 2,
};

const getRecommendationUrgencyTier = (
  rec: RecommendationActionItem,
  context: {
    caloriesOver: number;
    isPregnantCut: boolean;
    isPregnant: boolean;
    isTeenCut: boolean;
    isPostpartumCut: boolean;
    isGallbladderAggressiveCut: boolean;
    dizzinessSymptom: boolean;
    isKidney: boolean;
    isHypertension: boolean;
    isDiabetes: boolean;
    isHeartFailure: boolean;
  },
): number => {
  // Tier 0: Immediate medical / safety guardrails & unresolved P1/P2 conflicts
  if (rec.id === "conflict_needs_confirmation") return 0;
  if (rec.id === "grapefruit_drug_alert") return 0;
  if (rec.id === "alcohol_pregnant_alert") return 0;
  if (rec.id === "teen_growth_safety" && context.isTeenCut) return 0;
  if (rec.id === "severe_undereating" && context.isDiabetes) return 0;
  if (rec.id === "clinical_kidney_guard" && context.isKidney) return 0;
  if (rec.id === "heart_failure_care" && context.isHeartFailure) return 0;
  if (rec.id === "pregnancy_support" && context.isPregnantCut) return 0;
  if (rec.id === "stress_symptom_care" && context.dizzinessSymptom) return 0;
  if (rec.id === "caffeine_timing_limit" && context.isPregnant) return 0;
  if (rec.id === "water_limit_exceeded") return 0;
  if (rec.id.startsWith("micro_high_") && rec.priority === "high") return 0;

  // Tier 1: Exceeded daily calorie limit, severe undereating, postpartum deficit, gallbladder crash cut, or critical clinical alerts
  if (rec.id === "calorie_surplus_alert" && context.caloriesOver >= 100) return 1;
  if (rec.id === "severe_undereating") return 1;
  if (rec.id === "celiac_gluten_alert") return 1;
  if (rec.id === "gallbladder_care" && context.isGallbladderAggressiveCut) return 1;
  if (rec.id === "postpartum_support" && context.isPostpartumCut) return 1;

  // Tier 2: Other exceeded daily limits & time-sensitive medication/substance guidance
  if (
    rec.id === "sodium_high_balance" ||
    rec.id === "who_free_sugar_limit" ||
    rec.id === "caffeine_timing_limit" ||
    rec.id === "protein_limit_exceeded" ||
    rec.id === "who_fats_quality" ||
    rec.id === "calorie_surplus_alert" ||
    rec.id === "alcohol_recovery" ||
    rec.id === "thyroid_medication_timing" ||
    rec.id === "glp1_nutrition_care" ||
    rec.id === "warfarin_vitamin_k_consistency" ||
    rec.id === "antibiotics_spacing" ||
    rec.id === "corticosteroids_care" ||
    rec.id === "grapefruit_med_note" ||
    rec.id.startsWith("micro_high_")
  ) {
    if (
      rec.id === "sodium_high_balance" &&
      (context.isHypertension || context.isHeartFailure)
    ) {
      return 1;
    }
    if (rec.id === "who_free_sugar_limit" && context.isDiabetes) return 1;
    return 2;
  }

  if (
    rec.id === "late_low_budget_fit" ||
    rec.id === "budget_front_loaded"
  ) {
    return 2;
  }

  // Tier 3: Acute recovery / hydration deficit / late heavy meal / spacing / low energy / fasting / shift-work / day-plan opening
  if (
    rec.id === "poor_sleep_regulation" ||
    rec.id === "late_night_circadian" ||
    rec.id === "meal_spacing_clustered" ||
    rec.id === "meal_spacing_long_gap" ||
    rec.id === "morning_start_fuel" ||
    rec.id === "midday_missed_meals" ||
    rec.id === "late_empty_log" ||
    rec.id === "day_plan_unverified_time" ||
    rec.id === "day_plan_past_empty" ||
    rec.id === "opening_day_plan" ||
    rec.id === "hydration_action" ||
    rec.id === "stress_symptom_care" ||
    rec.id === "low_energy_care" ||
    rec.id === "ramadan_fasting_guide" ||
    rec.id === "night_shift_nutrition"
  ) {
    return 3;
  }

  // Tier 4: Quality, clinical ongoing, sport, macros, life-stage & diet checklists
  if (
    rec.id === "early_light_density_need" ||
    rec.id === "early_heavy_density_need" ||
    rec.id === "food_quality_ultra_processed" ||
    rec.id === "teen_growth_safety" ||
    rec.id === "older_adult_aging_care" ||
    rec.id === "plant_based_checklist" ||
    rec.category === "clinical" ||
    rec.category === "sport" ||
    rec.category === "macros" ||
    rec.id === "fiber_produce_gap" ||
    rec.id.startsWith("micro_gap_")
  ) {
    return 4;
  }

  // Tier 5: Multi-day history, tomorrow-only, and gentle lifestyle insights
  return 5;
};

export const generateStructuredAIRecommendation = (
  input: RecommendationEngineInput,
  language?: string,
): StructuredAIRecommendation => {
  const {
    date,
    now: inputNow,
    timezone: inputTimezone,
    timeVerified,
    meals,
    mealTimestamps,
    waterMl,
    foodHistory,
    nutritionState,
    nutritionPlan,
    micronutrientAnalysis,
    dailyLogs = [],
  } = input;

  const rawNow = inputNow === undefined ? new Date() : inputNow;
  const validNow =
    rawNow instanceof Date && !Number.isNaN(rawNow.getTime()) ? rawNow : null;
  const cleanDate =
    date && /^\d{4}-\d{2}-\d{2}/.test(date)
      ? date.slice(0, 10)
      : validNow
        ? formatLocalDateKey(validNow)
        : "";
  // Derive day-of-week & targets strictly from cleanDate (or explicit reference time) without scattered clock reads
  const referenceDateKey =
    cleanDate || (validNow ? formatLocalDateKey(validNow) : undefined);
  const dayOfWeek = parseIsoDateToDayOfWeek(referenceDateKey);
  const dayEntry = nutritionState.weeklySchedule?.[dayOfWeek];
  const executionLog = dayEntry?.executionLog;

  const semanticEnabled = nutritionState.semanticParsingEnabled !== false;
  const semanticGuardCtx = {
    enabled: semanticEnabled,
    activeAllergies: nutritionState.profile.allergies,
    activeReligiousRules: nutritionState.profile.religiousDietaryRules,
    dietaryPattern: nutritionState.profile.foodSources?.dietaryPattern,
  };

  const symptomRaw = executionLog?.headachesOrSymptoms ?? "";
  const mealTimingRaw = executionLog?.mealTimingNotes ?? "";
  const adjustmentNotesRaw = executionLog?.adjustmentNotes ?? "";
  const profileNotesRaw = nutritionState.profile.foodSources?.notes ?? "";

  const parsedSymptoms = parseNutritionText(symptomRaw, {
    ...semanticGuardCtx,
    field: "headachesOrSymptoms",
  });
  const parsedMealTiming = parseNutritionText(mealTimingRaw, {
    ...semanticGuardCtx,
    field: "mealTimingNotes",
  });
  const parsedAdjustmentNotes = parseNutritionText(adjustmentNotesRaw, {
    ...semanticGuardCtx,
    field: "adjustmentNotes",
  });
  const parsedProfileNotes = parseNutritionText(profileNotesRaw, {
    ...semanticGuardCtx,
    field: "foodSourcesNotes",
  });

  const combinedActiveCodes: Record<string, boolean> = {
    ...parsedSymptoms.activeCodes,
    ...parsedMealTiming.activeCodes,
    ...parsedAdjustmentNotes.activeCodes,
    ...parsedProfileNotes.activeCodes,
  };
  const combinedConflictsMap = new Map<
    string,
    { code: string; precedence: "P1" | "P2" | "P3" | "P4"; status: string; messageKey: string }
  >();
  for (const c of [
    ...(nutritionState.auditLog ?? []),
    ...parsedAdjustmentNotes.conflicts,
    ...parsedMealTiming.conflicts,
    ...parsedSymptoms.conflicts,
    ...parsedProfileNotes.conflicts,
  ]) {
    if (c.status === "needs_confirmation" && !combinedConflictsMap.has(c.code)) {
      combinedConflictsMap.set(c.code, c);
    }
  }
  const unresolvedConflicts = [...combinedConflictsMap.values()];

  const symptomText = symptomRaw.toLowerCase();
  const mealTimingText = mealTimingRaw.toLowerCase();
  const adjustmentNotesText = adjustmentNotesRaw.toLowerCase();
  const profileNotesText = profileNotesRaw.toLowerCase();
  const combinedScheduleNotesText = [
    mealTimingRaw,
    adjustmentNotesRaw,
    profileNotesRaw,
  ]
    .filter(Boolean)
    .join(" ");
  const lifestyleText = `${mealTimingText} ${adjustmentNotesText} ${profileNotesText} ${symptomText}`;

  const ramadanFasting = semanticEnabled
    ? Boolean(combinedActiveCodes.ramadanFasting)
    : /(ramadan|suhoor|suhur|iftar|sahoor|رمضان|سحور|إفطار.?صائم|صيام.?رمضان|صائم|صيام.?إسلامي)/.test(
        lifestyleText,
      ) && !/\b(no|not|never|without)\b|لا|ما|مش|مو/.test(lifestyleText);
  const nightShift = semanticEnabled
    ? Boolean(combinedActiveCodes.nightShift)
    : /(night shift|shift work|graveyard shift|overnight shift|مناوبة.?ليلية|شفت.?ليلي|عمل.?ليلي|دوام.?ليلي|وردية.?ليلية)/.test(
        lifestyleText,
      ) && !/\b(no|not|never|without)\b|لا|ما|مش|مو/.test(lifestyleText);

  const effectiveBedtime =
    dayEntry?.executionLog?.usualBedtime ?? nutritionState.profile.usualBedtime;

  const timeCtx = resolveVerifiedTimeContext({
    targetDateIso: cleanDate,
    now: validNow,
    timezone: inputTimezone,
    timeVerified,
    usualWakeTime: nutritionState.profile.usualWakeTime,
    usualBedtime: effectiveBedtime,
    scheduleNotesText: combinedScheduleNotesText,
    nightShift,
  });
  const {
    timeBindingApplied,
    timeBasis,
    timeOfDayPhase,
    timeOfDay: advisorTimeOfDay,
    localTime,
    timezone: resolvedTimezone,
    hoursUntilBedtime,
  } = timeCtx;
  const circadianSchedule =
    timeCtx.circadianSchedule ??
    resolveCircadianSchedule({
      timezone: resolvedTimezone,
      usualWakeTime: nutritionState.profile.usualWakeTime,
      usualBedtime: effectiveBedtime,
      scheduleNotesText: combinedScheduleNotesText,
      nightShift,
    });

  const evaluation = evaluateNutritionCapabilities(
    nutritionState,
    nutritionPlan,
    referenceDateKey,
    {
      dailyLogs,
      todayWaterMl: waterMl,
    },
  );
  const activeTargets = resolveActiveDailyTargets(
    nutritionState,
    nutritionPlan,
    referenceDateKey,
    evaluation,
  );

  const clinicalFlags = extractClinicalFlags(nutritionState.profile);
  const sportContext = resolveSportContext(
    nutritionState,
    dayEntry,
    micronutrientAnalysis.dayContext.dailySweatMinutes,
  );
  const lateCaffeine = detectLateCaffeineFromInputs(
    dayEntry,
    meals,
    validNow,
    cleanDate,
    timeBindingApplied,
    resolvedTimezone,
    circadianSchedule,
    semanticEnabled,
  );

  const stateTags = executionLog?.stateTags ?? [];
  const sleepHours =
    typeof executionLog?.sleepHours === "number" && executionLog.sleepHours > 0
      ? executionLog.sleepHours
      : null;
  const sleepQuality =
    typeof executionLog?.sleepQuality === "number" && executionLog.sleepQuality > 0
      ? executionLog.sleepQuality
      : null;
  const wakeFeeling = executionLog?.wakeFeeling ?? null;
  const energyLevel =
    typeof executionLog?.energyLevel === "number" && executionLog.energyLevel > 0
      ? executionLog.energyLevel
      : null;

  const poorSleep =
    stateTags.includes("poor_sleep") ||
    (sleepHours !== null && sleepHours < 7) ||
    (sleepQuality !== null && sleepQuality <= 2) ||
    wakeFeeling === "fatigued";

  const highStress = stateTags.includes("high_stress");
  const heavyLateDinnerNote = semanticEnabled
    ? Boolean(combinedActiveCodes.heavyLateDinnerNote)
    : /(late|heavy|midnight|night dinner|عشاء.?ثقيل|عشاء.?متأخر|أكل.?متأخر)/i.test(
        `${mealTimingText} ${adjustmentNotesText}`,
      );
  const dehydrationSymptom = semanticEnabled
    ? Boolean(combinedActiveCodes.dehydrationSymptom)
    : /(dehydrat|thirst|dry mouth|جفاف|عطش)/i.test(
        `${symptomText} ${adjustmentNotesText}`,
      );
  const dizzinessSymptom = semanticEnabled
    ? Boolean(combinedActiveCodes.dizzinessSymptom)
    : /(dizz|vertigo|lighthead|دوار|دوخة)/i.test(
        `${symptomText} ${adjustmentNotesText}`,
      );

  const lowEnergy =
    stateTags.includes("low_energy") ||
    wakeFeeling === "fatigued" ||
    (typeof energyLevel === "number" && energyLevel <= 2);

  const giDistress =
    stateTags.includes("headache_gi") ||
    (semanticEnabled
      ? Boolean(
          combinedActiveCodes.giSymptomsCue ||
            combinedActiveCodes.giRefluxOrIbs ||
            combinedActiveCodes.headacheCue,
        )
      : Boolean(symptomText.trim()));

  const rawMenstrualPhase: MenstrualCyclePhase =
    nutritionState.profile.sex === "female"
      ? (executionLog?.menstrualCyclePhase ?? "not_applicable")
      : "not_applicable";
  const menstrualPhase: MenstrualCyclePhase =
    rawMenstrualPhase === "not_applicable" &&
    nutritionState.profile.sex === "female" &&
    stateTags.includes("menstrual_shift")
      ? "menstrual"
      : rawMenstrualPhase;

  const foodContext = {
    state: nutritionState,
    clinical: clinicalFlags,
    sport: sportContext,
    menstrualPhase,
    poorSleep,
    lateCaffeine,
    referenceLookup: input.referenceLookup,
  };

  const mealTimeOrder: MealTime[] = [
    MealTime.Breakfast,
    MealTime.Lunch,
    MealTime.Dinner,
    MealTime.Meal4,
    MealTime.Meal5,
    MealTime.Meal6,
    MealTime.Snack,
    MealTime.QuickMeal,
    MealTime.PreWorkout,
    MealTime.PostWorkout,
    MealTime.Drink,
    MealTime.Supplements,
  ];

  const foodImpacts: AnalyzedFoodImpact[] = [];
  let caloriesConsumed = 0;
  let proteinConsumed = 0;
  let carbsConsumed = 0;
  let fatConsumed = 0;
  let fiberConsumed = 0;
  let breakfastCalories = 0;
  let lunchCalories = 0;
  let dinnerCalories = 0;
  let lateWindowCalories = 0;
  let lateWindowFat = 0;
  let anyFoodHasExplicitLoggedAt = false;
  const mealCaloriesBySlot = new Map<MealTime, number>();
  const slotAggregates = new Map<MealTime, RawTimelineSlotInput>();
  const loggedMealSlots = new Set<MealTime>();

  for (const mt of mealTimeOrder) {
    const list: Food[] = meals[mt] ?? [];
    for (const food of list) {
      const analyzed = evaluateFoodImpactForUser(
        food,
        mt,
        foodContext,
        language,
      );
      foodImpacts.push(analyzed);

      const isSupplement = isSupplementFoodEntry(
        food as Partial<Food> & Record<string, unknown>,
        { mealTime: mt },
      );
      if (!isSupplement) {
        loggedMealSlots.add(mt);
        caloriesConsumed += analyzed.nutrients.calories;
        proteinConsumed += analyzed.nutrients.protein;
        carbsConsumed += analyzed.nutrients.carbs;
        fatConsumed += analyzed.nutrients.fat;
        fiberConsumed += analyzed.nutrients.fiber;

        mealCaloriesBySlot.set(
          mt,
          (mealCaloriesBySlot.get(mt) ?? 0) + analyzed.nutrients.calories,
        );
        if (mt === MealTime.Breakfast) {
          breakfastCalories += analyzed.nutrients.calories;
        } else if (mt === MealTime.Lunch) {
          lunchCalories += analyzed.nutrients.calories;
        } else if (mt === MealTime.Dinner) {
          dinnerCalories += analyzed.nutrients.calories;
        }

        const effectiveFoodTs = food.consumedAt ?? food.loggedAt;
        const parsedLoggedAt = effectiveFoodTs ? Date.parse(effectiveFoodTs) : NaN;
        const hasValidLoggedAt = Number.isFinite(parsedLoggedAt);
        if (hasValidLoggedAt) anyFoodHasExplicitLoggedAt = true;

        const slotTsRaw = mealTimestamps?.[mt];
        const parsedSlotTs = slotTsRaw ? Date.parse(slotTsRaw) : NaN;
        const itemTsMs = hasValidLoggedAt
          ? parsedLoggedAt
          : Number.isFinite(parsedSlotTs)
            ? parsedSlotTs
            : null;
        const itemTsIso = hasValidLoggedAt
          ? (effectiveFoodTs ?? null)
          : Number.isFinite(parsedSlotTs)
            ? (slotTsRaw ?? null)
            : null;

        const existingAgg = slotAggregates.get(mt);
        const itemId = String(food.id ?? food.name ?? "");
        const rawTsList = [effectiveFoodTs, slotTsRaw].filter(Boolean) as string[];
        if (!existingAgg) {
          slotAggregates.set(mt, {
            mealTime: mt,
            mealId: itemId || null,
            loggedAt: effectiveFoodTs ?? null,
            rawTimestamps: rawTsList,
            calories: analyzed.nutrients.calories,
            protein: analyzed.nutrients.protein,
            carbs: analyzed.nutrients.carbs,
            fat: analyzed.nutrients.fat,
            timestampIso: itemTsIso,
            timestampMs: itemTsMs,
          });
        } else {
          existingAgg.calories += analyzed.nutrients.calories;
          existingAgg.protein += analyzed.nutrients.protein;
          existingAgg.carbs += analyzed.nutrients.carbs;
          existingAgg.fat += analyzed.nutrients.fat;
          if (!existingAgg.rawTimestamps) existingAgg.rawTimestamps = [];
          existingAgg.rawTimestamps.push(...rawTsList);
          // Deterministic earliest-item selection with lexical mealId tie-breaker
          const isEarlier =
            itemTsMs !== null &&
            (existingAgg.timestampMs === null ||
              itemTsMs < existingAgg.timestampMs ||
              (itemTsMs === existingAgg.timestampMs &&
                itemId &&
                (!existingAgg.mealId || itemId.localeCompare(existingAgg.mealId) < 0)));
          if (isEarlier) {
            existingAgg.timestampMs = itemTsMs;
            existingAgg.timestampIso = itemTsIso;
            existingAgg.loggedAt = effectiveFoodTs ?? existingAgg.loggedAt ?? null;
            if (itemId) existingAgg.mealId = itemId;
          } else if (itemId && (!existingAgg.mealId || itemId.localeCompare(existingAgg.mealId) < 0)) {
            existingAgg.mealId = itemId;
          }
        }

        const loggedClock = hasValidLoggedAt
          ? getClockPartsInTimezone(new Date(parsedLoggedAt), resolvedTimezone)
          : null;
        const isLateLoggedAt =
          !nightShift &&
          loggedClock !== null &&
          isHourInPersonalDinnerBuffer(
            loggedClock.hour + loggedClock.minute / 60,
            circadianSchedule,
          );
        if (mt === MealTime.Dinner || isLateLoggedAt) {
          lateWindowCalories += analyzed.nutrients.calories;
          lateWindowFat += analyzed.nutrients.fat;
        }
      }
    }
  }

  const lateMealCalories =
    lateWindowCalories === 0 &&
    !anyFoodHasExplicitLoggedAt &&
    timeBindingApplied &&
    advisorTimeOfDay === "late_night" &&
    loggedMealSlots.size === 1
      ? caloriesConsumed
      : lateWindowCalories;
  const lateMealFat =
    lateWindowCalories === 0 &&
    !anyFoodHasExplicitLoggedAt &&
    timeBindingApplied &&
    advisorTimeOfDay === "late_night" &&
    loggedMealSlots.size === 1
      ? fatConsumed
      : lateWindowFat;

  const foodQualitySummary = summarizeFoodQuality(foodImpacts);
  const historyInsights = analyzeFoodLogHistory(
    foodHistory,
    referenceDateKey ?? "",
    language,
  );

  // Evidence-backed targets (IOM/ADA >=14g fiber per 1,000 kcal)
  const fiberTarget = Math.max(
    activeTargets.fiberGrams,
    Math.round((activeTargets.targetCalories / 1000) * 14),
  );
  const waterTargetMl = resolveClinicalWaterTargetMl(
    nutritionState,
    activeTargets.hydrationTargetMl,
    sportContext.dailySweatMinutes,
    clinicalFlags,
  );
  const caffeineLimitMg = resolveCaffeineLimitMg(
    nutritionState,
    clinicalFlags.hypertension,
  );

  const targetsSnapshot: TargetsSnapshot = {
    caloriesTarget: Math.round(activeTargets.targetCalories),
    caloriesConsumed: Math.round(caloriesConsumed),
    proteinTarget: Math.round(activeTargets.proteinGrams),
    proteinConsumed: Math.round(proteinConsumed),
    carbsTarget: Math.round(activeTargets.carbsGrams),
    carbsConsumed: Math.round(carbsConsumed),
    fatTarget: Math.round(activeTargets.fatGrams),
    fatConsumed: Math.round(fatConsumed),
    fiberTarget: Math.round(fiberTarget),
    fiberConsumed: Math.round(fiberConsumed),
    waterTargetMl,
    waterConsumedMl: Math.round(waterMl),
    caffeineMg: foodQualitySummary.caffeineMg,
    caffeineLimitMg,
  };

  const evaluatedMicros = micronutrientAnalysis.items.filter(
    (item) => item.status !== "no_data",
  );
  const microOptimal = evaluatedMicros.filter((i) => i.status === "optimal").length;
  const microCriticalLow = evaluatedMicros.filter(
    (i) => i.status === "critical_low",
  );
  const microAttentionLow = evaluatedMicros.filter(
    (i) => i.status === "attention_low",
  );
  const microHigh = evaluatedMicros.filter(
    (i) => i.status === "critical_high" || i.status === "attention_high",
  );

  const loggedMealsCount = loggedMealSlots.size;
  const isFirstMealOfDay = loggedMealsCount === 1;
  const evaluationScope = resolveEvaluationScope({
    loggedMealsCount,
    timeOfDayPhase,
    timeBindingApplied,
    configuredMealsPerDay: nutritionState.profile.mealsPerDay,
  });
  const verdictMode: VerdictMode =
    evaluationScope === "day_plan"
      ? "opening_plan"
      : evaluationScope === "partial_day"
        ? "provisional"
        : "full_day";
  const targetsConfigured =
    nutritionState.profile.weightKg > 0 &&
    nutritionState.profile.heightCm > 0 &&
    Number.isFinite(activeTargets.targetCalories) &&
    activeTargets.targetCalories > 0;

  const configuredMainSlots = resolveConfiguredMainMealSlots(
    nutritionState.profile.mealsPerDay,
    nutritionState.profile.mainMealOrder,
  );
  const remainingConfiguredMainSlots = configuredMainSlots.filter(
    (slot) => (mealCaloriesBySlot.get(slot) ?? 0) === 0,
  ).length;

  const { remainingBudgetRatio, budgetState } = deriveBudgetState(
    targetsSnapshot.caloriesTarget,
    targetsSnapshot.caloriesConsumed,
    nutritionState.profile.goal,
    targetsConfigured,
  );
  const expectedRemainingMeals =
    timeOfDayPhase === "past_day" ||
    budgetState === "over_budget" ||
    advisorTimeOfDay === "late_night"
      ? 0
      : advisorTimeOfDay === "evening"
        ? Math.min(1, remainingConfiguredMainSlots)
        : remainingConfiguredMainSlots;

  const { firstMealLocalTime, hoursSinceLastMeal } = deriveMealTimingSignals({
    meals,
    mealTimestamps,
    now: validNow,
    timezone: resolvedTimezone,
    timeBindingApplied,
  });

  const caloriesOver = targetsConfigured
    ? targetsSnapshot.caloriesConsumed - targetsSnapshot.caloriesTarget
    : 0;
  const isOverCalories =
    targetsConfigured &&
    foodQualitySummary.totalFoodItems > 0 &&
    (budgetState === "over_budget" ||
      caloriesOver >= 150 ||
      (nutritionState.profile.goal !== "bulk" && caloriesOver > 0));
  const isMeaningfullyOverCalories = isOverCalories;

  const proteinOver =
    targetsSnapshot.proteinConsumed - targetsSnapshot.proteinTarget;
  const isOverProtein =
    foodQualitySummary.totalFoodItems > 0 &&
    ((clinicalFlags.kidneyCaution &&
      proteinOver >= 15 &&
      targetsSnapshot.proteinConsumed > targetsSnapshot.proteinTarget * 1.15) ||
      (proteinOver >= 25 &&
        targetsSnapshot.proteinConsumed > targetsSnapshot.proteinTarget * 1.35));

  const isOverWater =
    waterMl >= 4500 || (waterMl > waterTargetMl * 1.45 && waterMl >= 3800);

  const userAge = nutritionState.profile.age ?? 30;
  const hasClinicalAlert =
    clinicalFlags.hasAnyClinicalNote ||
    nutritionState.profile.physiologicalStatus !== "standard" ||
    userAge < 18 ||
    foodQualitySummary.alcoholG > 0 ||
    isOverWater;

  const wouldApplyFirstMealLeniency =
    timeOfDayPhase !== "past_day" &&
    foodQualitySummary.totalFoodItems > 0 &&
    (isFirstMealOfDay || loggedMealsCount < 2 || advisorTimeOfDay === "morning");

  const lateNightCaveatActive =
    timeBindingApplied &&
    !ramadanFasting &&
    !nightShift &&
    foodQualitySummary.totalFoodItems > 0 &&
    (advisorTimeOfDay === "late_night" ||
      (advisorTimeOfDay === "evening" &&
        lateMealCalories >=
          Math.max(
            TIMING_AND_PACING_THRESHOLDS.eveningHeavyKcalFloor,
            targetsSnapshot.caloriesTarget *
              TIMING_AND_PACING_THRESHOLDS.eveningHeavyPctOfTarget,
          )) ||
      heavyLateDinnerNote) &&
    (lateMealCalories >=
      Math.max(
        TIMING_AND_PACING_THRESHOLDS.lateMealHeavyKcalFloor,
        targetsSnapshot.caloriesTarget *
          TIMING_AND_PACING_THRESHOLDS.lateMealHeavyPctOfTarget,
      ) ||
      lateMealFat >= TIMING_AND_PACING_THRESHOLDS.lateMealHeavyFatGrams ||
      clinicalFlags.giRefluxOrIbs ||
      poorSleep);

  // Explicit conflict precedence:
  // P1/P2 unresolved conflicts > Clinical safety > Over-budget / Goal guardrails > Late-night caveat > First-meal / partial-day framing
  const appliedConflictPrecedence: string[] = [];
  const appliedPrecedenceOrder: string[] = [];
  const suppressedCaveats: SuppressedCaveat[] = [];
  if (unresolvedConflicts.length > 0) {
    appliedPrecedenceOrder.push("p1_p2_needs_confirmation");
    appliedConflictPrecedence.push("p1_p2_needs_confirmation > lower_tiers");
  }
  if (hasClinicalAlert) appliedPrecedenceOrder.push("clinical_guardrails");
  if (isOverCalories) appliedPrecedenceOrder.push("over_budget_goal_guardrails");
  if (lateNightCaveatActive) appliedPrecedenceOrder.push("late_night_caveat");
  if (wouldApplyFirstMealLeniency) {
    appliedPrecedenceOrder.push("first_meal_partial_day_framing");
  }

  if (
    hasClinicalAlert &&
    (isOverCalories || lateNightCaveatActive || wouldApplyFirstMealLeniency)
  ) {
    appliedConflictPrecedence.push("clinical_guardrails > lower_tiers");
  }
  if (isOverCalories && lateNightCaveatActive) {
    appliedConflictPrecedence.push("over_budget > late_night_caveat");
  }
  if (isOverCalories && wouldApplyFirstMealLeniency) {
    appliedConflictPrecedence.push("over_budget > first_meal_leniency");
    suppressedCaveats.push({
      id: "first_meal_leniency",
      reason: "Daily calorie budget exceeded on logged meals",
      supersededBy: "over_budget_goal_guardrails",
    });
  }
  if (!isOverCalories && lateNightCaveatActive && wouldApplyFirstMealLeniency) {
    appliedConflictPrecedence.push("late_night_caveat > first_meal_leniency");
    suppressedCaveats.push({
      id: "first_meal_leniency_for_late_meal",
      reason: "Late-night meal caveat overrides first-meal leniency",
      supersededBy: "late_night_caveat",
    });
  }
  if (ramadanFasting && (advisorTimeOfDay === "late_night" || advisorTimeOfDay === "evening")) {
    suppressedCaveats.push({
      id: "late_night_circadian",
      reason: "Ramadan fasting schedule active",
      supersededBy: "ramadan_fasting_context",
    });
  }
  if (nightShift && (advisorTimeOfDay === "late_night" || advisorTimeOfDay === "evening")) {
    suppressedCaveats.push({
      id: "late_night_circadian",
      reason: "Night-shift chronotype schedule active",
      supersededBy: "night_shift_context",
    });
  }

  const mealTimeline = buildMealTimeline({
    slots: Array.from(slotAggregates.values()),
    timeBindingApplied,
    timeOfDayPhase,
    localTime,
    timezone: resolvedTimezone,
    caloriesTarget: targetsSnapshot.caloriesTarget,
    targetsConfigured,
    budgetState,
    remainingBudgetRatio,
    lateNightCaveatActive,
    circadianSchedule,
    nightShift,
  });

  // Attach chronological mealSequenceIndex & timestampLocal to each non-supplement food impact
  // (keeps food-level groundingStatus strictly separate from pacing/sequence state).
  const timelineBySlot = new Map(
    mealTimeline.entries.map((entry) => [entry.mealTime, entry]),
  );
  for (const impact of foodImpacts) {
    const entry = timelineBySlot.get(impact.mealTime);
    if (entry && impact.qualityTier !== "supplement") {
      impact.mealSequenceIndex = entry.mealSequenceIndex;
      impact.timestampLocal = entry.timestampLocal;
    } else {
      impact.mealSequenceIndex = null;
      impact.timestampLocal = null;
    }
  }

  const suppressDayVerdict = wouldApplyFirstMealLeniency && !isOverCalories;

  const baselineScoreBreakdown = computeScoreBreakdown({
    timeOfDayPhase,
    timeOfDay: advisorTimeOfDay,
    timeBindingApplied,
    targets: targetsSnapshot,
    budgetState,
    remainingBudgetRatio,
    expectedRemainingMeals,
    isFirstMealOfDay,
    lateMealCalories,
    lateMealFat,
    userGoal: nutritionState.profile.goal,
    eveningWorkout:
      sportContext.hasTrainingToday && sportContext.workoutTiming === "evening",
    giRefluxOrIbs: clinicalFlags.giRefluxOrIbs,
    nightShift,
    ramadanFasting,
    heavyLateDinnerNote,
    foodCount: foodQualitySummary.totalFoodItems,
    foodSummary: foodQualitySummary,
    micronutrientItemsCount: evaluatedMicros.length,
    microOptimalCount: microOptimal,
    microAttentionLow: microAttentionLow.length,
    microCriticalLow: microCriticalLow.length,
    microCriticalHigh: evaluatedMicros.filter((i) => i.status === "critical_high")
      .length,
    waterTargetMl,
    waterConsumedMl: waterMl,
    dailySweatMinutes: sportContext.dailySweatMinutes,
    sleepHours,
    sleepQuality,
    poorSleep,
    lateCaffeine,
    highStress,
    missedTraining:
      sportContext.adherenceStatus === "missed" &&
      Boolean(dayEntry?.hasTraining),
    hypertension: clinicalFlags.hypertension,
    dyslipidemia: clinicalFlags.dyslipidemia,
    diabetesOrIR: clinicalFlags.diabetesOrInsulinResistance,
    spacingPattern: "none",
    pacingStatus: "on_pace",
  });

  const rawScoreBreakdown = computeScoreBreakdown({
    timeOfDayPhase,
    timeOfDay: advisorTimeOfDay,
    timeBindingApplied,
    targets: targetsSnapshot,
    budgetState,
    remainingBudgetRatio,
    expectedRemainingMeals,
    isFirstMealOfDay,
    lateMealCalories,
    lateMealFat,
    userGoal: nutritionState.profile.goal,
    eveningWorkout:
      sportContext.hasTrainingToday && sportContext.workoutTiming === "evening",
    giRefluxOrIbs: clinicalFlags.giRefluxOrIbs,
    nightShift,
    ramadanFasting,
    heavyLateDinnerNote,
    foodCount: foodQualitySummary.totalFoodItems,
    foodSummary: foodQualitySummary,
    micronutrientItemsCount: evaluatedMicros.length,
    microOptimalCount: microOptimal,
    microAttentionLow: microAttentionLow.length,
    microCriticalLow: microCriticalLow.length,
    microCriticalHigh: evaluatedMicros.filter((i) => i.status === "critical_high")
      .length,
    waterTargetMl,
    waterConsumedMl: waterMl,
    dailySweatMinutes: sportContext.dailySweatMinutes,
    sleepHours,
    sleepQuality,
    poorSleep,
    lateCaffeine,
    highStress,
    missedTraining:
      sportContext.adherenceStatus === "missed" &&
      Boolean(dayEntry?.hasTraining),
    hypertension: clinicalFlags.hypertension,
    dyslipidemia: clinicalFlags.dyslipidemia,
    diabetesOrIR: clinicalFlags.diabetesOrInsulinResistance,
    spacingPattern: mealTimeline.spacingPattern,
    pacingStatus: mealTimeline.pacingStatus,
  });

  const dayFitDelta =
    baselineScoreBreakdown.overall !== null && rawScoreBreakdown.overall !== null
      ? round1(rawScoreBreakdown.overall - baselineScoreBreakdown.overall)
      : 0;
  mealTimeline.dayFitDelta = dayFitDelta;
  mealTimeline.dayFitAdjusted = dayFitDelta !== 0;

  const isEarlyInDay =
    timeBindingApplied &&
    timeOfDayPhase !== "past_day" &&
    (advisorTimeOfDay === "morning" || advisorTimeOfDay === "afternoon");

  // Missing/zero targets MUST remain null/unconfigured (never fabricate 0 remaining as if budget is exhausted)
  const remainingCalories: number | null = targetsConfigured
    ? Math.max(0, targetsSnapshot.caloriesTarget - targetsSnapshot.caloriesConsumed)
    : null;
  const remainingProtein: number | null = targetsConfigured
    ? Math.max(0, targetsSnapshot.proteinTarget - targetsSnapshot.proteinConsumed)
    : null;
  const remainingCarbs: number | null = targetsConfigured
    ? Math.max(0, targetsSnapshot.carbsTarget - targetsSnapshot.carbsConsumed)
    : null;
  const remainingFat: number | null = targetsConfigured
    ? Math.max(0, targetsSnapshot.fatTarget - targetsSnapshot.fatConsumed)
    : null;

  const isFastingPattern =
    ramadanFasting ||
    /(intermittent.?fast|fasting|omad|16:8|صيام.?متقطع)/i.test(lifestyleText) ||
    (nutritionState.profile.mealsPerDay ?? 3) <= 2;

  const sourceTypeCounts = new Map<UsdaSourceDataType, number>();
  let missingIngredientCount = 0;
  let loqGapCount = 0;
  for (const impact of foodImpacts) {
    if (impact.qualityTier === "supplement") continue;
    const dt: UsdaSourceDataType = impact.dataType ?? "unknown";
    sourceTypeCounts.set(dt, (sourceTypeCounts.get(dt) ?? 0) + 1);
    if (impact.ingredientCompleteness === "missing" || impact.ingredientsInspected === false) {
      missingIngredientCount += 1;
    }
    // Count nutrient sub-field / LOQ-like gaps where energy exists but micro/fiber detail is completely absent
    if (
      impact.nutrients.calories > 50 &&
      impact.nutrients.fiber === 0 &&
      impact.nutrients.sodiumMg === 0 &&
      impact.nutrients.potassiumMg === 0
    ) {
      loqGapCount += 1;
    }
  }
  const sourceBasisCaveats: SourceBasisCaveat[] = [];
  const sourceCaveatMeta: Record<UsdaSourceDataType, { noteKey: string; affectsPrecision: boolean }> = {
    foundation: { noteKey: "aiRecommendation.sourceBasis.foundation", affectsPrecision: false },
    sr_legacy: { noteKey: "aiRecommendation.sourceBasis.srLegacyHistorical", affectsPrecision: true },
    fndds: { noteKey: "aiRecommendation.sourceBasis.surveyFndds", affectsPrecision: false },
    branded: { noteKey: "aiRecommendation.sourceBasis.brandedLabelRounding", affectsPrecision: true },
    local_catalog: { noteKey: "aiRecommendation.sourceBasis.localCatalog", affectsPrecision: true },
    custom_user: { noteKey: "aiRecommendation.sourceBasis.customUser", affectsPrecision: true },
    unknown: { noteKey: "aiRecommendation.sourceBasis.unknownSource", affectsPrecision: true },
  };
  for (const [dt, count] of sourceTypeCounts.entries()) {
    if (count <= 0) continue;
    const meta = sourceCaveatMeta[dt];
    sourceBasisCaveats.push({
      dataType: dt,
      count,
      noteKey: meta.noteKey,
      affectsPrecision: meta.affectsPrecision,
    });
  }

  const lookupFailureCountInitial = foodImpacts.filter(
    (item) => item.lookupErrorReason != null,
  ).length;
  const missingTimestampCount = mealTimeline.entries.filter(
    (e) => !e.timestampVerified,
  ).length;
  const dataGapsSummary: DataGapSummary = {
    lookupFailureCount: lookupFailureCountInitial,
    unverifiedItemsCount: foodQualitySummary.unverifiedCount,
    lowConfidenceCount: foodQualitySummary.lowConfidenceCount,
    missingTimestampCount,
    missingIngredientCount,
    loqGapCount,
    timezoneShiftDetected: mealTimeline.timezoneShiftDetected,
    targetsConfigured,
    hasAnyGap:
      lookupFailureCountInitial > 0 ||
      foodQualitySummary.unverifiedCount > 0 ||
      foodQualitySummary.lowConfidenceCount > 0 ||
      missingTimestampCount > 0 ||
      mealTimeline.timezoneShiftDetected ||
      !targetsConfigured ||
      !timeBindingApplied,
  };

  const stateFlags: AdvisorStateFlags = {
    lateCaffeineFlag: lateCaffeine,
    ramadanFasting,
    nightShift,
    giRefluxOrIbs: clinicalFlags.giRefluxOrIbs,
    poorSleep,
    lateNightCaveatActive,
    isFastingPattern,
  };

  const unmappedInputs: string[] = [];
  if (inputTimezone !== undefined && inputTimezone !== null && !resolvedTimezone) {
    unmappedInputs.push("timezone_invalid");
  }
  if (inputNow === null) {
    unmappedInputs.push("now_missing");
  }

  const latestTimelineEntry =
    mealTimeline.entries.length > 0
      ? mealTimeline.entries[mealTimeline.entries.length - 1]
      : null;

  const placeholderSignalCounts: CompactSignalCounts = {
    critical: 0,
    caution: 0,
    info: 0,
    dataGaps: 0,
    unverified: dataGapsSummary.unverifiedItemsCount,
  };

  const dailyContext: DailyAdvisorContext = {
    evaluationScope,
    verdictMode,
    timeBindingApplied,
    timeBasis,
    localTime,
    timezone: resolvedTimezone,
    timeOfDay: advisorTimeOfDay,
    firstMealLocalTime,
    hoursSinceLastMeal,
    loggedMealsCount,
    mealSequenceIndex: latestTimelineEntry?.mealSequenceIndex ?? null,
    mealTimestampsLocal: mealTimeline.mealTimestampsLocal,
    mealSpacingHours: mealTimeline.mealSpacingHours,
    cumulativeCaloriesSoFar: mealTimeline.cumulativeCaloriesSoFar,
    cumulativeMacrosSoFar: mealTimeline.cumulativeMacrosSoFar,
    remainingDayFraction: mealTimeline.remainingDayFraction,
    mealTimeline,
    isFirstMealOfDay,
    isEarlyInDay,
    suppressDayVerdict,
    targetsConfigured,
    remainingCalories,
    remainingMacros:
      targetsConfigured &&
      remainingCalories !== null &&
      remainingProtein !== null &&
      remainingCarbs !== null &&
      remainingFat !== null
        ? {
            calories: remainingCalories,
            protein: remainingProtein,
            carbs: remainingCarbs,
            fat: remainingFat,
          }
        : null,
    remainingProtein,
    remainingCarbs,
    remainingFat,
    remainingBudgetRatio,
    budgetState,
    expectedRemainingMeals,
    timezoneShiftDetected: mealTimeline.timezoneShiftDetected,
    detectedTimezoneOffsets: mealTimeline.detectedTimezoneOffsets,
    appliedConflictPrecedence,
    appliedPrecedenceOrder,
    suppressedCaveats,
    dataGapsSummary,
    sourceBasisCaveats,
    signalCounts: placeholderSignalCounts,
    stateFlags,
    circadianSchedule: timeBindingApplied ? circadianSchedule : null,
    hoursUntilBedtime: timeBindingApplied && !nightShift ? hoursUntilBedtime : null,
    unmappedInputs,
  };

  // Suppress final end-of-day verdict/score on the first meal or early in the day unless over_budget overrides
  const scoreBreakdown: ScoreBreakdown = suppressDayVerdict
    ? {
        ...rawScoreBreakdown,
        overall: null,
        macroAlignment: null,
      }
    : rawScoreBreakdown;

  const sodiumLimit =
    clinicalFlags.hypertension || clinicalFlags.heartFailure ? 1500 : 2300;
  const isOverSodium = foodQualitySummary.sodiumMg > sodiumLimit;

  const dietaryPattern =
    nutritionState.profile.foodSources?.dietaryPattern ?? "omnivore";
  const isVegan = dietaryPattern === "vegan";
  const isVegetarian = dietaryPattern === "vegetarian";
  const isPlantBased = isVegan || isVegetarian;
  const isPastDay = timeOfDayPhase === "past_day";
  const severeUndereating =
    timeBindingApplied &&
    foodQualitySummary.totalFoodItems > 0 &&
    (timeOfDayPhase === "evening" || timeOfDayPhase === "night" || isPastDay) &&
    targetsSnapshot.caloriesConsumed > 0 &&
    targetsSnapshot.caloriesConsumed <
      Math.min(1100, targetsSnapshot.caloriesTarget * 0.45);
  const alcoholLogged = foodQualitySummary.alcoholG > 0;

  const activeScenarios: DailyScenarioBadge[] = [];
  const recommendations: RecommendationActionItem[] = [];

  // Scenario 1: Goal badge
  activeScenarios.push({
    id: `goal_${nutritionState.profile.goal}`,
    tone: "info",
    title: {
      key: `aiRecommendation.scenarios.goal.${nutritionState.profile.goal}`,
    },
  });

  const supplementsLoggedCount = foodImpacts.filter(
    (item) => item.qualityTier === "supplement",
  ).length;
  const hasWaterLogged = waterMl > 0;
  const hasSupplementsLogged = supplementsLoggedCount > 0;
  const hasRecoveryCheckinLogged =
    sleepHours !== null ||
    sleepQuality !== null ||
    poorSleep ||
    highStress ||
    lateCaffeine ||
    foodQualitySummary.caffeineMg > 0;
  const hasNoMealsYet =
    foodQualitySummary.totalFoodItems === 0 || caloriesConsumed <= 0;
  const nonMealKind:
    | "water_only"
    | "supplements_only"
    | "recovery_only"
    | "non_meal_partial"
    | "empty" =
    hasWaterLogged && !hasSupplementsLogged && !hasRecoveryCheckinLogged
      ? "water_only"
      : hasSupplementsLogged && !hasWaterLogged && !hasRecoveryCheckinLogged
        ? "supplements_only"
        : hasRecoveryCheckinLogged && !hasWaterLogged && !hasSupplementsLogged
          ? "recovery_only"
          : hasWaterLogged || hasSupplementsLogged || hasRecoveryCheckinLogged
            ? "non_meal_partial"
            : "empty";

  // Scenario 2: Time of Day & Meal Timing (only emit time-bound scenarios when timeBindingApplied)
  activeScenarios.push({
    id: `phase_${timeOfDayPhase}`,
    tone:
      timeBindingApplied &&
      hasNoMealsYet &&
      (timeOfDayPhase === "afternoon" ||
        timeOfDayPhase === "evening" ||
        timeOfDayPhase === "night")
        ? "warning"
        : "info",
    title: { key: `aiRecommendation.scenarios.phase.${timeOfDayPhase}` },
  });

  if (hasNoMealsYet && nonMealKind !== "empty") {
    if (nonMealKind === "water_only") {
      activeScenarios.push({
        id: "water_only_day",
        tone: "info",
        title: { key: "aiRecommendation.scenarios.waterOnly" },
      });
      recommendations.push({
        id: "water_only_status",
        priority: "info",
        category: "hydration",
        title: { key: "aiRecommendation.recs.waterOnlyTitle" },
        body: targetsConfigured
          ? {
              key: "aiRecommendation.recs.waterOnlyBody",
              params: {
                waterMl: Math.round(waterMl),
                waterTarget: waterTargetMl,
              },
            }
          : {
              key: "aiRecommendation.recs.waterOnlyQualitativeBody",
              params: {
                waterMl: Math.round(waterMl),
              },
            },
        actionTip: { key: "aiRecommendation.recs.waterOnlyAction" },
        evidenceSource: "ACSM / WHO",
      });
    } else if (nonMealKind === "supplements_only") {
      activeScenarios.push({
        id: "supplements_only_day",
        tone: "info",
        title: { key: "aiRecommendation.scenarios.supplementsOnly" },
      });
      recommendations.push({
        id: "supplements_only_status",
        priority: "info",
        category: "micronutrients",
        title: { key: "aiRecommendation.recs.supplementsOnlyTitle" },
        body: { key: "aiRecommendation.recs.supplementsOnlyBody" },
        actionTip: { key: "aiRecommendation.recs.supplementsOnlyAction" },
        evidenceSource: "NIH ODS / WHO",
      });
    } else if (nonMealKind === "recovery_only") {
      activeScenarios.push({
        id: "recovery_only_day",
        tone: "info",
        title: { key: "aiRecommendation.scenarios.recoveryOnly" },
      });
      recommendations.push({
        id: "recovery_only_status",
        priority: "info",
        category: "recovery",
        title: { key: "aiRecommendation.recs.recoveryOnlyTitle" },
        body: { key: "aiRecommendation.recs.recoveryOnlyBody" },
        actionTip: { key: "aiRecommendation.recs.recoveryOnlyAction" },
        evidenceSource: "CDC / AASM",
      });
    } else {
      activeScenarios.push({
        id: "non_meal_partial_day",
        tone: "info",
        title: { key: "aiRecommendation.scenarios.nonMealPartial" },
      });
      recommendations.push({
        id: "non_meal_partial_status",
        priority: "info",
        category: "timing",
        title: { key: "aiRecommendation.recs.nonMealPartialTitle" },
        body: { key: "aiRecommendation.recs.nonMealPartialBody" },
        actionTip: { key: "aiRecommendation.recs.nonMealPartialAction" },
        evidenceSource: "WHO / AHA",
      });
    }
  }

  if (hasNoMealsYet) {
    if (!timeBindingApplied) {
      // Unverified or past-day unlogged date: provide a calm opening plan without guessing morning/night
      recommendations.push({
        id:
          timeOfDayPhase === "past_day"
            ? "day_plan_past_empty"
            : "day_plan_unverified_time",
        priority: "medium",
        category: "timing",
        title: {
          key:
            timeOfDayPhase === "past_day"
              ? "aiRecommendation.recs.pastEmptyTitle"
              : "aiRecommendation.recs.unverifiedPlanTitle",
        },
        body: {
          key: targetsConfigured
            ? "aiRecommendation.recs.unverifiedPlanBody"
            : "aiRecommendation.recs.unverifiedPlanQualitativeBody",
          params: targetsConfigured
            ? { calories: targetsSnapshot.caloriesTarget }
            : undefined,
        },
        actionTip: { key: "aiRecommendation.recs.unverifiedPlanAction" },
        evidenceSource: "WHO / AHA",
      });
    } else if (timeOfDayPhase === "morning") {
      recommendations.push({
        id: "morning_start_fuel",
        priority: "high",
        category: "timing",
        title: { key: "aiRecommendation.recs.morningStartTitle" },
        body: targetsConfigured
          ? {
              key: "aiRecommendation.recs.morningStartBody",
              params: {
                protein: Math.max(20, Math.round(targetsSnapshot.proteinTarget * 0.25)),
                calories: targetsSnapshot.caloriesTarget,
              },
            }
          : {
              key: "aiRecommendation.recs.morningStartQualitativeBody",
            },
        actionTip: { key: "aiRecommendation.recs.morningStartAction" },
        evidenceSource: "AHA / ISSN",
      });
    } else if (
      !ramadanFasting &&
      (timeOfDayPhase === "midday" || timeOfDayPhase === "afternoon")
    ) {
      recommendations.push({
        id: "midday_missed_meals",
        priority: "high",
        category: "timing",
        title: { key: "aiRecommendation.recs.middayUnloggedTitle" },
        body: targetsConfigured
          ? {
              key: "aiRecommendation.recs.middayUnloggedBody",
              params: {
                calories: targetsSnapshot.caloriesTarget,
              },
            }
          : {
              key: "aiRecommendation.recs.middayUnloggedQualitativeBody",
            },
        actionTip: { key: "aiRecommendation.recs.middayUnloggedAction" },
        evidenceSource: "AHA",
      });
    } else if (!ramadanFasting) {
      recommendations.push({
        id: "late_empty_log",
        priority: "high",
        category: "timing",
        title: { key: "aiRecommendation.recs.lateUnloggedTitle" },
        body: { key: "aiRecommendation.recs.lateUnloggedBody" },
        actionTip: { key: "aiRecommendation.recs.lateUnloggedAction" },
        evidenceSource: "WHO / AHA",
      });
    }
  } else {
    const breakfastConfigured = configuredMainSlots.includes(MealTime.Breakfast);
    const firstConfiguredSlot =
      configuredMainSlots[0] ?? MealTime.Breakfast;
    const firstSlotCalories =
      mealCaloriesBySlot.get(firstConfiguredSlot) ?? breakfastCalories;
    const laterMainCalories = configuredMainSlots
      .slice(1)
      .reduce((sum, slot) => sum + (mealCaloriesBySlot.get(slot) ?? 0), 0);
    const isFastingPattern =
      ramadanFasting ||
      /(intermittent.?fast|fasting|omad|16:8|صيام.?متقطع)/i.test(lifestyleText) ||
      (nutritionState.profile.mealsPerDay ?? 3) <= 2;

    if (
      timeBindingApplied &&
      isFirstMealOfDay &&
      !isOverCalories &&
      !ramadanFasting &&
      !nightShift &&
      (timeOfDayPhase === "midday" ||
        timeOfDayPhase === "afternoon" ||
        timeOfDayPhase === "evening" ||
        (firstMealLocalTime !== null &&
          isLocalTimePastFirstMealThreshold(
            firstMealLocalTime,
            circadianSchedule,
          )))
    ) {
      recommendations.push({
        id: "late_first_meal_pacing",
        priority: "info",
        category: "timing",
        title: {
          key: "aiRecommendation.recs.lateFirstMealTitle",
          params: {
            firstTime: firstMealLocalTime ?? localTime ?? "",
          },
        },
        body:
          targetsConfigured && remainingCalories !== null && remainingProtein !== null
            ? {
                key: "aiRecommendation.recs.lateFirstMealBody",
                params: {
                  remainingCalories,
                  remainingProtein,
                },
              }
            : {
                key: "aiRecommendation.recs.lateFirstMealQualitativeBody",
              },
        actionTip: { key: "aiRecommendation.recs.lateFirstMealAction" },
        evidenceSource: "ISSN / AHA",
      });
    } else if (
      timeBindingApplied &&
      !ramadanFasting &&
      !nightShift &&
      !isFastingPattern &&
      !isMeaningfullyOverCalories &&
      loggedMealsCount >= 2 &&
      breakfastConfigured &&
      firstSlotCalories === 0 &&
      breakfastCalories === 0 &&
      (lunchCalories > 0 || dinnerCalories > 0 || laterMainCalories > 0) &&
      (timeOfDayPhase === "midday" ||
        timeOfDayPhase === "afternoon" ||
        timeOfDayPhase === "evening")
    ) {
      recommendations.push({
        id: "skipped_breakfast_pattern",
        priority: "medium",
        category: "timing",
        title: { key: "aiRecommendation.recs.skippedBreakfastTitle" },
        body: { key: "aiRecommendation.recs.skippedBreakfastBody" },
        actionTip: { key: "aiRecommendation.recs.skippedBreakfastAction" },
        evidenceSource: "AHA",
      });
    }

    if (lateNightCaveatActive) {
      activeScenarios.push({
        id: "late_heavy_meal",
        tone: "warning",
        title: { key: "aiRecommendation.scenarios.lateHeavyMeal" },
      });
      recommendations.push({
        id: "late_night_circadian",
        priority:
          clinicalFlags.diabetesOrInsulinResistance || clinicalFlags.giRefluxOrIbs
            ? "high"
            : "medium",
        category: "timing",
        title: {
          key: "aiRecommendation.recs.lateHeavyDinnerTitle",
          params: { calories: Math.round(lateMealCalories) },
        },
        body: {
          key: "aiRecommendation.recs.lateHeavyDinnerBody",
          params: { calories: Math.round(lateMealCalories) },
        },
        actionTip: { key: "aiRecommendation.recs.lateHeavyDinnerAction" },
        evidenceSource: "AHA",
      });
    }

    // Sequence & spacing guidance (tight clustering / long gaps)
    if (mealTimeline.spacingPattern === "clustered" && mealTimeline.minGapHours !== null) {
      activeScenarios.push({
        id: "meal_spacing_clustered",
        tone: "warning",
        title: { key: "aiRecommendation.scenarios.mealClustered" },
      });
      recommendations.push({
        id: "meal_spacing_clustered",
        priority: "medium",
        category: "timing",
        title: {
          key: "aiRecommendation.recs.mealClusteredTitle",
          params: { gap: mealTimeline.minGapHours },
        },
        body: {
          key: "aiRecommendation.recs.mealClusteredBody",
          params: {
            gap: mealTimeline.minGapHours,
            count: mealTimeline.entries.length,
          },
        },
        actionTip: { key: "aiRecommendation.recs.mealClusteredAction" },
        evidenceSource: "AHA / ISSN",
      });
    } else if (
      mealTimeline.spacingPattern === "long_gap" &&
      mealTimeline.maxGapHours !== null &&
      !ramadanFasting
    ) {
      activeScenarios.push({
        id: "meal_spacing_long_gap",
        tone: "info",
        title: { key: "aiRecommendation.scenarios.mealLongGap" },
      });
      recommendations.push({
        id: "meal_spacing_long_gap",
        priority: "medium",
        category: "timing",
        title: {
          key: "aiRecommendation.recs.mealLongGapTitle",
          params: { gap: mealTimeline.maxGapHours },
        },
        body: {
          key: "aiRecommendation.recs.mealLongGapBody",
          params: {
            gap: mealTimeline.maxGapHours,
            count: mealTimeline.entries.length,
          },
        },
        actionTip: { key: "aiRecommendation.recs.mealLongGapAction" },
        evidenceSource: "AHA / ISSN",
      });
    }

    // Cumulative pacing / day-fit guidance (kept separate from meal-level groundingStatus)
    if (
      mealTimeline.pacingStatus === "late_low_budget" &&
      !isOverCalories &&
      targetsConfigured &&
      remainingCalories !== null
    ) {
      activeScenarios.push({
        id: "pacing_late_low_budget",
        tone: "warning",
        title: { key: "aiRecommendation.scenarios.lateLowBudget" },
      });
      recommendations.push({
        id: "late_low_budget_fit",
        priority: "high",
        category: "timing",
        title: {
          key: "aiRecommendation.recs.lateLowBudgetTitle",
          params: { pct: mealTimeline.consumedBudgetPct ?? 0 },
        },
        body: {
          key: "aiRecommendation.recs.lateLowBudgetBody",
          params: {
            pct: mealTimeline.consumedBudgetPct ?? 0,
            remainingCalories,
          },
        },
        actionTip: { key: "aiRecommendation.recs.lateLowBudgetAction" },
        evidenceSource: "AHA / WHO",
      });
    } else if (
      mealTimeline.pacingStatus === "front_loaded" &&
      !isOverCalories &&
      targetsConfigured &&
      remainingCalories !== null
    ) {
      activeScenarios.push({
        id: "pacing_front_loaded",
        tone: "warning",
        title: { key: "aiRecommendation.scenarios.frontLoaded" },
      });
      recommendations.push({
        id: "budget_front_loaded",
        priority: (mealTimeline.consumedBudgetPct ?? 0) >= 80 ? "high" : "medium",
        category: "timing",
        title: {
          key: "aiRecommendation.recs.frontLoadedTitle",
          params: {
            pct: mealTimeline.consumedBudgetPct ?? 0,
            hoursUntilBed: hoursUntilBedtime ?? 0,
            bedtime: circadianSchedule.bedLocalTime,
            eveningStart: circadianSchedule.eveningStartLocalTime,
          },
        },
        body: {
          key: "aiRecommendation.recs.frontLoadedBody",
          params: {
            pct: mealTimeline.consumedBudgetPct ?? 0,
            remainingCalories,
            hoursUntilBed: hoursUntilBedtime ?? 0,
            bedtime: circadianSchedule.bedLocalTime,
            eveningStart: circadianSchedule.eveningStartLocalTime,
          },
        },
        actionTip: { key: "aiRecommendation.recs.frontLoadedAction" },
        evidenceSource: "WHO / AHA",
      });
    } else if (
      evaluationScope === "partial_day" &&
      !isOverCalories &&
      targetsConfigured &&
      timeBindingApplied &&
      expectedRemainingMeals >= 1 &&
      remainingBudgetRatio !== null &&
      remainingCalories !== null &&
      remainingProtein !== null
    ) {
      if (remainingBudgetRatio >= 0.6) {
        recommendations.push({
          id: "early_light_density_need",
          priority: "info",
          category: "macros",
          title: { key: "aiRecommendation.recs.earlyLightDensityTitle" },
          body: {
            key: "aiRecommendation.recs.earlyLightDensityBody",
            params: { remainingCalories, remainingProtein },
          },
          actionTip: { key: "aiRecommendation.recs.earlyLightDensityAction" },
          evidenceSource: "ISSN / WHO",
        });
      } else if (remainingBudgetRatio < 0.6) {
        recommendations.push({
          id: "early_heavy_density_need",
          priority: "info",
          category: "macros",
          title: { key: "aiRecommendation.recs.earlyHeavyDensityTitle" },
          body: {
            key: "aiRecommendation.recs.earlyHeavyDensityBody",
            params: { remainingCalories, remainingProtein },
          },
          actionTip: { key: "aiRecommendation.recs.earlyHeavyDensityAction" },
          evidenceSource: "WHO / AHA",
        });
      }
    }
  }

  // Scenario 3: Sport, Exertion & Adherence
  if (sportContext.adherenceStatus === "missed" && dayEntry?.hasTraining) {
    activeScenarios.push({
      id: "missed_workout",
      tone: "warning",
      title: { key: "aiRecommendation.scenarios.missedWorkout" },
    });
    recommendations.push({
      id: "missed_workout_adjustment",
      priority: "medium",
      category: "sport",
      title: { key: "aiRecommendation.recs.missedWorkoutTitle" },
      body: {
        key: "aiRecommendation.recs.missedWorkoutBody",
        params: { protein: targetsSnapshot.proteinTarget },
      },
      actionTip: { key: "aiRecommendation.recs.missedWorkoutAction" },
      evidenceSource: "ISSN",
    });
  } else if (sportContext.hasTrainingToday) {
    activeScenarios.push({
      id: `sport_${sportContext.discipline}`,
      tone: "positive",
      title: {
        key: `aiRecommendation.scenarios.sport.${sportContext.discipline}`,
      },
    });

    const isPreWorkoutWindow =
      (sportContext.workoutTiming === "afternoon" &&
        (timeOfDayPhase === "morning" || timeOfDayPhase === "midday")) ||
      (sportContext.workoutTiming === "evening" &&
        timeOfDayPhase !== "evening" &&
        timeOfDayPhase !== "night") ||
      (sportContext.workoutTiming === "morning" &&
        timeOfDayPhase === "morning" &&
        breakfastCalories < 150);

    // Do not push "eat more / build a balanced plate" sport-fuel prompts if user already exceeded daily calories
    if (!isMeaningfullyOverCalories) {
      if (sportContext.discipline === "endurance") {
        recommendations.push({
          id: "sport_endurance_fuel",
          priority:
            sportContext.durationMinutes >= 60 || sportContext.exertionTier === "high"
              ? "high"
              : "medium",
          category: "sport",
          title: { key: "aiRecommendation.recs.enduranceFuelTitle" },
          body: {
            key:
              sportContext.durationMinutes >= 60
                ? "aiRecommendation.recs.enduranceLongBody"
                : "aiRecommendation.recs.enduranceStandardBody",
            params: {
              minutes: sportContext.durationMinutes,
              sweat: sportContext.dailySweatMinutes,
            },
          },
          actionTip: { key: "aiRecommendation.recs.enduranceFuelAction" },
          evidenceSource: "ISSN / ACSM",
        });
      } else if (sportContext.discipline === "resistance") {
        const perMealProtein = Math.max(
          22,
          Math.round(nutritionState.profile.weightKg * 0.32),
        );
        recommendations.push({
          id: "sport_resistance_mps",
          priority: "high",
          category: "sport",
          title: { key: "aiRecommendation.recs.resistanceMpsTitle" },
          body: {
            key: isPreWorkoutWindow
              ? "aiRecommendation.recs.resistancePreBody"
              : "aiRecommendation.recs.resistancePostBody",
            params: {
              perMeal: perMealProtein,
              totalProtein: targetsSnapshot.proteinTarget,
            },
          },
          actionTip: { key: "aiRecommendation.recs.resistanceMpsAction" },
          evidenceSource: "ISSN",
        });
      } else if (sportContext.discipline === "explosive") {
        recommendations.push({
          id: "sport_explosive_fuel",
          priority: "high",
          category: "sport",
          title: { key: "aiRecommendation.recs.explosiveFuelTitle" },
          body: {
            key: "aiRecommendation.recs.explosiveFuelBody",
            params: { minutes: sportContext.durationMinutes },
          },
          actionTip: { key: "aiRecommendation.recs.explosiveFuelAction" },
          evidenceSource: "ISSN / ACSM",
        });
      } else if (sportContext.discipline === "mobility") {
        recommendations.push({
          id: "sport_mobility_support",
          priority: "info",
          category: "sport",
          title: { key: "aiRecommendation.recs.mobilityTitle" },
          body: { key: "aiRecommendation.recs.mobilityBody" },
          actionTip: { key: "aiRecommendation.recs.mobilityAction" },
          evidenceSource: "ACSM",
        });
      } else {
        recommendations.push({
          id: "sport_mixed_fuel",
          priority: "medium",
          category: "sport",
          title: { key: "aiRecommendation.recs.mixedSportTitle" },
          body: {
            key: isPreWorkoutWindow
              ? "aiRecommendation.recs.mixedSportPreBody"
              : "aiRecommendation.recs.mixedSportPostBody",
            params: { protein: targetsSnapshot.proteinTarget },
          },
          actionTip: { key: "aiRecommendation.recs.mixedSportAction" },
          evidenceSource: "ISSN / ACSM",
        });
      }
    }
  } else {
    activeScenarios.push({
      id: "rest_day",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.restDay" },
    });
    if (
      !isMeaningfullyOverCalories &&
      sportContext.steps < 5000 &&
      foodQualitySummary.totalFoodItems > 0
    ) {
      recommendations.push({
        id: "rest_day_neat",
        priority: "info",
        category: "sport",
        title: { key: "aiRecommendation.recs.restDayTitle" },
        body: {
          key: "aiRecommendation.recs.restDayBody",
          params: { protein: targetsSnapshot.proteinTarget },
        },
        actionTip: { key: "aiRecommendation.recs.restDayAction" },
        evidenceSource: "WHO / ISSN",
      });
    }
  }

  // Scenario 4: Food Quality vs Verified Ultra-Processed Differentiation (FAO 2019 NOVA / WHO 2023)
  if (foodQualitySummary.totalFoodItems > 0) {
    if (foodQualitySummary.ultraProcessedCount > 0) {
      activeScenarios.push({
        id: "ultra_processed_alert",
        tone: "warning",
        title: { key: "aiRecommendation.scenarios.ultraProcessedAlert" },
      });
      recommendations.push({
        id: "food_quality_ultra_processed",
        priority: "high",
        category: "food_quality",
        title: { key: "aiRecommendation.recs.ultraProcessedTitle" },
        body: {
          key: "aiRecommendation.recs.ultraProcessedBody",
          params: {
            pct: foodQualitySummary.processedCaloriesPct,
            count: foodQualitySummary.ultraProcessedCount,
          },
        },
        actionTip: {
          key: isMeaningfullyOverCalories
            ? "aiRecommendation.recs.ultraProcessedTomorrowAction"
            : "aiRecommendation.recs.ultraProcessedAction",
        },
        evidenceSource: "NIH (Hall 2019) / WHO",
      });
    } else if (foodQualitySummary.wholeCaloriesPct >= 65) {
      // Anti-halo decoupling: never emit positive whole_food_strong badge when daily calorie budget is exceeded
      // (leaves foodImpacts[i].preparationOrigin and groundingStatus completely untouched).
      if (isOverCalories) {
        suppressedCaveats.push({
          id: "whole_food_halo_badge",
          reason: "Whole/homemade food share cannot mask a calorie budget overrun",
          supersededBy: "over_budget_goal_guardrails",
        });
      } else {
        activeScenarios.push({
          id: "whole_food_strong",
          tone: "positive",
          title: { key: "aiRecommendation.scenarios.wholeFoodStrong" },
        });
      }
    }

    if (
      foodQualitySummary.freeSugarPctOfEnergy >= 10 ||
      (clinicalFlags.diabetesOrInsulinResistance &&
        foodQualitySummary.freeSugarPctOfEnergy >= 6)
    ) {
      recommendations.push({
        id: "who_free_sugar_limit",
        priority: clinicalFlags.diabetesOrInsulinResistance ? "high" : "medium",
        category: "food_quality",
        title: {
          key: "aiRecommendation.recs.freeSugarTitle",
          params: { pct: foodQualitySummary.freeSugarPctOfEnergy },
        },
        body: {
          key: "aiRecommendation.recs.freeSugarBody",
          params: { pct: foodQualitySummary.freeSugarPctOfEnergy },
        },
        actionTip: {
          key: isMeaningfullyOverCalories
            ? "aiRecommendation.recs.freeSugarResetAction"
            : "aiRecommendation.recs.freeSugarAction",
        },
        evidenceSource: "WHO / Cleveland Clinic",
      });
    }

    const satThreshold = clinicalFlags.dyslipidemia ? 6.5 : 10;
    if (
      foodQualitySummary.transFatGrams >= 0.5 ||
      foodQualitySummary.satFatPctOfEnergy >= satThreshold
    ) {
      recommendations.push({
        id: "who_fats_quality",
        priority:
          foodQualitySummary.transFatGrams >= 0.5 || clinicalFlags.dyslipidemia
            ? "high"
            : "medium",
        category: "food_quality",
        title: {
          key: "aiRecommendation.recs.satTransFatTitle",
          params: {
            satPct: foodQualitySummary.satFatPctOfEnergy,
            trans: foodQualitySummary.transFatGrams,
          },
        },
        body: {
          key: "aiRecommendation.recs.satTransFatBody",
          params: {
            satPct: foodQualitySummary.satFatPctOfEnergy,
            trans: foodQualitySummary.transFatGrams,
          },
        },
        actionTip: {
          key: isMeaningfullyOverCalories
            ? "aiRecommendation.recs.satTransFatResetAction"
            : "aiRecommendation.recs.satTransFatAction",
        },
        evidenceSource: clinicalFlags.dyslipidemia ? "AHA" : "WHO",
      });
    }

    if (
      !isMeaningfullyOverCalories &&
      caloriesConsumed >= 450 &&
      foodQualitySummary.fiberPer1000Kcal < 10
    ) {
      recommendations.push({
        id: "fiber_produce_gap",
        priority: "medium",
        category: "food_quality",
        title: { key: "aiRecommendation.recs.fiberGapTitle" },
        body: {
          key: "aiRecommendation.recs.fiberGapBody",
          params: {
            consumed: Math.round(fiberConsumed),
            target: targetsSnapshot.fiberTarget,
          },
        },
        actionTip: { key: "aiRecommendation.recs.fiberGapAction" },
        evidenceSource: "WHO / IOM",
      });
    }
  }

  // Scenario 5: Macros & Goal Pace Calibration
  if (foodQualitySummary.totalFoodItems > 0) {
    const remainingProtein = Math.max(
      0,
      targetsSnapshot.proteinTarget - targetsSnapshot.proteinConsumed,
    );
    const remainingCalories =
      targetsSnapshot.caloriesTarget - targetsSnapshot.caloriesConsumed;

    if (isOverProtein) {
      activeScenarios.push({
        id: "protein_exceeded",
        tone: clinicalFlags.kidneyCaution ? "critical" : "warning",
        title: { key: "aiRecommendation.scenarios.proteinExceeded" },
      });
      recommendations.push({
        id: "protein_limit_exceeded",
        priority: clinicalFlags.kidneyCaution ? "high" : "medium",
        category: "macros",
        title: {
          key: "aiRecommendation.recs.proteinExcessTitle",
          params: { over: Math.round(proteinOver) },
        },
        body: {
          key: "aiRecommendation.recs.proteinExcessBody",
          params: {
            consumed: targetsSnapshot.proteinConsumed,
            target: targetsSnapshot.proteinTarget,
          },
        },
        actionTip: {
          key: clinicalFlags.kidneyCaution
            ? "aiRecommendation.recs.proteinExcessKidneyAction"
            : "aiRecommendation.recs.proteinExcessAction",
        },
        evidenceSource: clinicalFlags.kidneyCaution ? "KDIGO" : "ISSN / Mayo Clinic",
      });
    } else if (
      remainingProtein >= 25 &&
      (timeOfDayPhase === "afternoon" ||
        timeOfDayPhase === "evening" ||
        timeOfDayPhase === "past_day")
    ) {
      if (isMeaningfullyOverCalories) {
        recommendations.push({
          id: "protein_gap_tomorrow",
          priority: "info",
          category: "macros",
          title: { key: "aiRecommendation.recs.proteinGapTomorrowTitle" },
          body: {
            key: "aiRecommendation.recs.proteinGapTomorrowBody",
            params: {
              consumed: targetsSnapshot.proteinConsumed,
              target: targetsSnapshot.proteinTarget,
            },
          },
          actionTip: {
            key: isPlantBased
              ? "aiRecommendation.recs.proteinGapTomorrowPlantAction"
              : "aiRecommendation.recs.proteinGapTomorrowAction",
          },
          evidenceSource: "Harvard Health / ISSN",
        });
      } else {
        recommendations.push({
          id: "protein_gap",
          priority: "high",
          category: "macros",
          title: { key: "aiRecommendation.recs.proteinGapTitle" },
          body: {
            key: "aiRecommendation.recs.proteinGapBody",
            params: {
              consumed: targetsSnapshot.proteinConsumed,
              target: targetsSnapshot.proteinTarget,
              remaining: remainingProtein,
            },
          },
          actionTip: {
            key: isVegan
              ? "aiRecommendation.recs.proteinGapPlantAction"
              : isVegetarian
                ? "aiRecommendation.recs.proteinGapVegetarianAction"
                : "aiRecommendation.recs.proteinGapAction",
          },
          evidenceSource: "ISSN",
        });
      }
    }

    if (isOverCalories) {
      const isUrgentOver =
        caloriesOver >= 300 ||
        (nutritionState.profile.goal === "cut" && caloriesOver >= 100) ||
        (nutritionState.profile.goal === "maintain" && caloriesOver >= 200);
      activeScenarios.push({
        id: "calorie_limit_exceeded",
        tone: caloriesOver >= 500 || isUrgentOver ? "critical" : "warning",
        title: { key: "aiRecommendation.scenarios.calorieLimitExceeded" },
      });
      recommendations.push({
        id: "calorie_surplus_alert",
        priority: isUrgentOver ? "high" : "medium",
        category: "macros",
        title: {
          key: "aiRecommendation.recs.calorieSurplusTitle",
          params: { over: Math.round(caloriesOver) },
        },
        body: {
          key: "aiRecommendation.recs.calorieSurplusBody",
          params: {
            over: Math.round(caloriesOver),
            target: targetsSnapshot.caloriesTarget,
          },
        },
        actionTip: {
          key: isOverWater
            ? "aiRecommendation.recs.calorieSurplusNoExtraWaterAction"
            : "aiRecommendation.recs.calorieSurplusAction",
        },
        evidenceSource: "Harvard Health / Mayo Clinic / Cleveland Clinic",
      });
    } else if (severeUndereating) {
      activeScenarios.push({
        id: "severe_undereating",
        tone: clinicalFlags.diabetesOrInsulinResistance
          ? "critical"
          : "warning",
        title: { key: "aiRecommendation.scenarios.severeUndereating" },
      });
      recommendations.push({
        id: "severe_undereating",
        priority: "high",
        category: "macros",
        title: {
          key: "aiRecommendation.recs.severeUndereatingTitle",
          params: { consumed: targetsSnapshot.caloriesConsumed },
        },
        body: {
          key: clinicalFlags.diabetesOrInsulinResistance
            ? "aiRecommendation.recs.severeUndereatingDiabetesBody"
            : "aiRecommendation.recs.severeUndereatingBody",
          params: {
            consumed: targetsSnapshot.caloriesConsumed,
            target: targetsSnapshot.caloriesTarget,
          },
        },
        actionTip: { key: "aiRecommendation.recs.severeUndereatingAction" },
        evidenceSource: clinicalFlags.diabetesOrInsulinResistance
          ? "ADA"
          : "Harvard Health / NIH",
      });
    } else if (
      nutritionState.profile.goal === "bulk" &&
      remainingCalories >= 450 &&
      (timeOfDayPhase === "evening" || timeOfDayPhase === "night")
    ) {
      recommendations.push({
        id: "bulk_calorie_under",
        priority: "medium",
        category: "macros",
        title: { key: "aiRecommendation.recs.bulkUnderTitle" },
        body: {
          key: "aiRecommendation.recs.bulkUnderBody",
          params: { remaining: Math.round(remainingCalories) },
        },
        actionTip: { key: "aiRecommendation.recs.bulkUnderAction" },
        evidenceSource: "ISSN",
      });
    }
  }

  // Adaptive Calibration / Diet Break from Weight Check-ins
  if (nutritionPlan.calibration?.dietBreakRecommended) {
    activeScenarios.push({
      id: "diet_break_recommended",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.dietBreak" },
    });
    recommendations.push({
      id: "calibration_diet_break",
      priority: "medium",
      category: "macros",
      title: { key: "aiRecommendation.recs.dietBreakTitle" },
      body: { key: "aiRecommendation.recs.dietBreakBody" },
      actionTip: { key: "aiRecommendation.recs.dietBreakAction" },
      evidenceSource: "ISSN",
    });
  }

  // Scenario 6: Hydration & Electrolytes (ACSM / WHO / NHS)
  const expectedFluidFraction = !timeBindingApplied
    ? 0.4
    : timeOfDayPhase === "morning"
      ? 0.22
      : timeOfDayPhase === "midday"
        ? 0.45
        : timeOfDayPhase === "afternoon"
          ? 0.65
          : 0.85;
  if (isOverWater) {
    activeScenarios.push({
      id: "overhydration_alert",
      tone: "warning",
      title: { key: "aiRecommendation.scenarios.overhydrationAlert" },
    });
    recommendations.push({
      id: "water_limit_exceeded",
      priority: waterMl >= 5000 ? "high" : "medium",
      category: "hydration",
      title: {
        key: "aiRecommendation.recs.waterExcessTitle",
        params: { consumed: Math.round(waterMl) },
      },
      body: {
        key: "aiRecommendation.recs.waterExcessBody",
        params: {
          consumed: Math.round(waterMl),
          target: waterTargetMl,
        },
      },
      actionTip: { key: "aiRecommendation.recs.waterExcessAction" },
      evidenceSource: "ACSM / NHS",
    });
  } else if (
    !clinicalFlags.heartFailure &&
    (!ramadanFasting ||
      timeOfDayPhase === "evening" ||
      timeOfDayPhase === "night" ||
      dehydrationSymptom) &&
    (dehydrationSymptom ||
      (targetsConfigured &&
        (timeBindingApplied || waterMl > 0) &&
        !isPastDay &&
        waterMl < waterTargetMl * expectedFluidFraction))
  ) {
    const isUrgent =
      dehydrationSymptom ||
      (timeBindingApplied &&
        timeOfDayPhase !== "morning" &&
        waterMl < waterTargetMl * 0.38);
    activeScenarios.push({
      id: "hydration_behind",
      tone: isUrgent ? "critical" : "warning",
      title: { key: "aiRecommendation.scenarios.hydrationBehind" },
    });
    recommendations.push({
      id: "hydration_action",
      priority: isUrgent ? "high" : "medium",
      category: "hydration",
      title: { key: "aiRecommendation.recs.hydrationTitle" },
      body: {
        key:
          sportContext.dailySweatMinutes >= 45
            ? "aiRecommendation.recs.hydrationSweatBody"
            : "aiRecommendation.recs.hydrationStandardBody",
        params: {
          consumed: Math.round(waterMl),
          target: waterTargetMl,
          remaining: Math.max(0, Math.round(waterTargetMl - waterMl)),
        },
      },
      actionTip: { key: "aiRecommendation.recs.hydrationAction" },
      evidenceSource: "ACSM / IOM",
    });
  }

  // Sodium vs Potassium Balance (WHO <2000 mg Na, >=3500 mg K; AHA DASH / Cleveland Clinic)
  if (isOverSodium) {
    activeScenarios.push({
      id: "sodium_exceeded",
      tone: clinicalFlags.hypertension ? "critical" : "warning",
      title: { key: "aiRecommendation.scenarios.sodiumExceeded" },
    });
    recommendations.push({
      id: "sodium_high_balance",
      priority:
        clinicalFlags.hypertension ||
        foodQualitySummary.sodiumMg > sodiumLimit * 1.35
          ? "high"
          : "medium",
      category: "hydration",
      title: {
        key: "aiRecommendation.recs.highSodiumTitle",
        params: { sodium: foodQualitySummary.sodiumMg },
      },
      body: {
        key: "aiRecommendation.recs.highSodiumBody",
        params: {
          sodium: foodQualitySummary.sodiumMg,
          limit: sodiumLimit,
        },
      },
      actionTip: {
        key: clinicalFlags.kidneyCaution
          ? "aiRecommendation.recs.highSodiumKidneyAction"
          : "aiRecommendation.recs.highSodiumAction",
      },
      evidenceSource: clinicalFlags.hypertension
        ? "AHA DASH / Cleveland Clinic"
        : "WHO / Cleveland Clinic",
    });
  }

  // Scenario 7: Sleep, Stress, Caffeine Timing & Symptoms (CDC/AASM/FDA)
  if (poorSleep) {
    activeScenarios.push({
      id: "poor_sleep",
      tone: "warning",
      title: { key: "aiRecommendation.scenarios.poorSleep" },
    });
    recommendations.push({
      id: "poor_sleep_regulation",
      priority: "high",
      category: "recovery",
      title: {
        key: "aiRecommendation.recs.poorSleepTitle",
        params: { hours: sleepHours ?? 6 },
      },
      body: {
        key: "aiRecommendation.recs.poorSleepBody",
        params: {
          hours: sleepHours ?? 6,
        },
      },
      actionTip: { key: "aiRecommendation.recs.poorSleepAction" },
      evidenceSource: "CDC / AASM / NIH",
    });
  }

  if (foodQualitySummary.caffeineMg > caffeineLimitMg || lateCaffeine) {
    activeScenarios.push({
      id: "caffeine_alert",
      tone: "warning",
      title: { key: "aiRecommendation.scenarios.caffeineAlert" },
    });
    recommendations.push({
      id: "caffeine_timing_limit",
      priority:
        nutritionState.profile.physiologicalStatus === "pregnant" || lateCaffeine
          ? "high"
          : "medium",
      category: "recovery",
      title: { key: "aiRecommendation.recs.caffeineTitle" },
      body: {
        key: lateCaffeine
          ? "aiRecommendation.recs.caffeineLateBody"
          : "aiRecommendation.recs.caffeineExcessBody",
        params: {
          caffeine: foodQualitySummary.caffeineMg,
          limit: caffeineLimitMg,
        },
      },
      actionTip: { key: "aiRecommendation.recs.caffeineAction" },
      evidenceSource:
        nutritionState.profile.physiologicalStatus === "pregnant"
          ? "ACOG / AASM"
          : "FDA / AASM",
    });
  }

  if (unresolvedConflicts.length > 0) {
    const highestPrecedence = unresolvedConflicts.some(
      (c) => c.precedence === "P1",
    )
      ? "P1"
      : unresolvedConflicts[0].precedence;
    activeScenarios.push({
      id: "conflict_needs_confirmation",
      tone: "critical",
      title: {
        key: "aiRecommendation.scenarios.conflictNeedsConfirmation",
        params: { count: unresolvedConflicts.length, tier: highestPrecedence },
      },
    });
    recommendations.push({
      id: "conflict_needs_confirmation",
      priority: "high",
      category: "clinical",
      title: { key: "aiRecommendation.recs.conflictNeedsConfirmationTitle" },
      body: {
        key: "aiRecommendation.recs.conflictNeedsConfirmationBody",
        params: { count: unresolvedConflicts.length, tier: highestPrecedence },
      },
      actionTip: {
        key: "aiRecommendation.recs.conflictNeedsConfirmationAction",
      },
      evidenceSource: "P1 > P2 > P3 > P4",
    });
  }

  if (highStress || giDistress || dizzinessSymptom) {
    activeScenarios.push({
      id: "symptom_or_stress",
      tone: dizzinessSymptom ? "critical" : "warning",
      title: { key: "aiRecommendation.scenarios.stressOrSymptoms" },
    });
    recommendations.push({
      id: "stress_symptom_care",
      priority: dizzinessSymptom ? "high" : "medium",
      category: "recovery",
      title: { key: "aiRecommendation.recs.symptomsStressTitle" },
      body: { key: "aiRecommendation.recs.symptomsStressBody" },
      actionTip: { key: "aiRecommendation.recs.symptomsStressAction" },
      evidenceSource: "WHO / NIDDK",
    });
  }

  if (lowEnergy) {
    activeScenarios.push({
      id: "low_energy_state",
      tone: "warning",
      title: { key: "aiRecommendation.scenarios.lowEnergyState" },
    });
    recommendations.push({
      id: "low_energy_care",
      priority: "medium",
      category: "recovery",
      title: { key: "aiRecommendation.recs.lowEnergyTitle" },
      body: { key: "aiRecommendation.recs.lowEnergyBody" },
      actionTip: { key: "aiRecommendation.recs.lowEnergyAction" },
      evidenceSource: "CDC / NIH / Harvard Health",
    });
  }

  if (alcoholLogged) {
    const isPregnantNow =
      nutritionState.profile.physiologicalStatus === "pregnant";
    activeScenarios.push({
      id: "alcohol_alert",
      tone: isPregnantNow ? "critical" : "warning",
      title: { key: "aiRecommendation.scenarios.alcoholAlert" },
    });
    recommendations.push(
      isPregnantNow
        ? {
            id: "alcohol_pregnant_alert",
            priority: "high",
            category: "clinical",
            title: { key: "aiRecommendation.recs.alcoholPregnantTitle" },
            body: {
              key: "aiRecommendation.recs.alcoholPregnantBody",
              params: { grams: foodQualitySummary.alcoholG },
            },
            actionTip: { key: "aiRecommendation.recs.alcoholPregnantAction" },
            evidenceSource: "ACOG / CDC",
          }
        : {
            id: "alcohol_recovery",
            priority: foodQualitySummary.alcoholG >= 14 ? "high" : "medium",
            category: "recovery",
            title: {
              key: "aiRecommendation.recs.alcoholTitle",
              params: { grams: foodQualitySummary.alcoholG },
            },
            body: { key: "aiRecommendation.recs.alcoholBody" },
            actionTip: { key: "aiRecommendation.recs.alcoholAction" },
            evidenceSource: "CDC / NHS",
          },
    );
  }

  // Scenario 8: Physiological Status & Menstrual Cycle (ACOG / IOM / NIH)
  if (nutritionState.profile.physiologicalStatus === "pregnant") {
    activeScenarios.push({
      id: "physiological_pregnant",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.pregnant" },
    });
    recommendations.push({
      id: "pregnancy_support",
      priority: nutritionState.profile.goal === "cut" ? "high" : "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.pregnantTitle" },
      body: {
        key:
          nutritionState.profile.goal === "cut"
            ? "aiRecommendation.recs.pregnantNoDeficitBody"
            : "aiRecommendation.recs.pregnantBody",
      },
      actionTip: { key: "aiRecommendation.recs.pregnantAction" },
      evidenceSource: "ACOG / IOM",
    });
  } else if (nutritionState.profile.physiologicalStatus === "lactating") {
    activeScenarios.push({
      id: "physiological_lactating",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.lactating" },
    });
    recommendations.push({
      id: "lactation_support",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.lactatingTitle" },
      body: {
        key: "aiRecommendation.recs.lactatingBody",
        params: { water: waterTargetMl },
      },
      actionTip: { key: "aiRecommendation.recs.lactatingAction" },
      evidenceSource: "ACOG / CDC / IOM",
    });
  } else if (nutritionState.profile.physiologicalStatus === "postpartum") {
    activeScenarios.push({
      id: "physiological_postpartum",
      tone: nutritionState.profile.goal === "cut" ? "warning" : "info",
      title: { key: "aiRecommendation.scenarios.postpartum" },
    });
    recommendations.push({
      id: "postpartum_support",
      priority: nutritionState.profile.goal === "cut" ? "high" : "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.postpartumTitle" },
      body: { key: "aiRecommendation.recs.postpartumBody" },
      actionTip: { key: "aiRecommendation.recs.postpartumAction" },
      evidenceSource: "ACOG",
    });
  } else if (menstrualPhase === "menstrual") {
    activeScenarios.push({
      id: "menstrual_phase",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.menstrualPhase" },
    });
    recommendations.push({
      id: "menstrual_iron_support",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.menstrualTitle" },
      body: { key: "aiRecommendation.recs.menstrualBody" },
      actionTip: { key: "aiRecommendation.recs.menstrualAction" },
      evidenceSource: "NIH / ACOG",
    });
  } else if (menstrualPhase === "luteal") {
    activeScenarios.push({
      id: "luteal_phase",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.lutealPhase" },
    });
    recommendations.push({
      id: "luteal_cravings_support",
      priority: "info",
      category: "clinical",
      title: { key: "aiRecommendation.recs.lutealTitle" },
      body: { key: "aiRecommendation.recs.lutealBody" },
      actionTip: { key: "aiRecommendation.recs.lutealAction" },
      evidenceSource: "ACOG",
    });
  }

  // Life-stage & Dietary-pattern guidance (AAP / CDC / NIA / AND)
  if (userAge < 18) {
    activeScenarios.push({
      id: "teen_growth",
      tone: nutritionState.profile.goal === "cut" ? "critical" : "info",
      title: { key: "aiRecommendation.scenarios.teenGrowth" },
    });
    recommendations.push({
      id: "teen_growth_safety",
      priority: nutritionState.profile.goal === "cut" ? "high" : "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.teenSafetyTitle" },
      body: { key: "aiRecommendation.recs.teenSafetyBody" },
      actionTip: { key: "aiRecommendation.recs.teenSafetyAction" },
      evidenceSource: "AAP / CDC",
    });
  } else if (userAge >= 65) {
    activeScenarios.push({
      id: "older_adult",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.olderAdult" },
    });
    recommendations.push({
      id: "older_adult_aging_care",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.olderAdultTitle" },
      body: { key: "aiRecommendation.recs.olderAdultBody" },
      actionTip: { key: "aiRecommendation.recs.olderAdultAction" },
      evidenceSource: "NIA / NIH",
    });
  }

  if (isPlantBased) {
    activeScenarios.push({
      id: "plant_based_diet",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.plantBased" },
    });
    recommendations.push({
      id: "plant_based_checklist",
      priority: "medium",
      category: "micronutrients",
      title: { key: "aiRecommendation.recs.plantBasedTitle" },
      body: { key: "aiRecommendation.recs.plantBasedBody" },
      actionTip: { key: "aiRecommendation.recs.plantBasedAction" },
      evidenceSource: "AND / NIH ODS",
    });
  }

  // Scenario 9: Specific Clinical Inputs
  if (clinicalFlags.diabetesOrInsulinResistance) {
    activeScenarios.push({
      id: "clinical_diabetes",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.diabetesControl" },
    });
    recommendations.push({
      id: "clinical_diabetes_guide",
      priority: foodQualitySummary.freeSugarPctOfEnergy >= 8 ? "high" : "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.diabetesTitle" },
      body: {
        key: "aiRecommendation.recs.diabetesBody",
        params: { fiberTarget: targetsSnapshot.fiberTarget },
      },
      actionTip: { key: "aiRecommendation.recs.diabetesAction" },
      evidenceSource: "ADA",
    });
  }

  if (clinicalFlags.hypertension) {
    activeScenarios.push({
      id: "clinical_hypertension",
      tone: foodQualitySummary.sodiumMg > 1500 ? "warning" : "info",
      title: { key: "aiRecommendation.scenarios.hypertensionDash" },
    });
  }

  if (clinicalFlags.kidneyCaution) {
    activeScenarios.push({
      id: "clinical_kidney",
      tone: "warning",
      title: { key: "aiRecommendation.scenarios.kidneyCaution" },
    });
    recommendations.push({
      id: "clinical_kidney_guard",
      priority: "high",
      category: "clinical",
      title: { key: "aiRecommendation.recs.kidneyTitle" },
      body: { key: "aiRecommendation.recs.kidneyBody" },
      actionTip: { key: "aiRecommendation.recs.kidneyAction" },
      evidenceSource: "KDIGO",
    });
  }

  if (clinicalFlags.thyroid) {
    activeScenarios.push({
      id: "clinical_thyroid",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.thyroidTiming" },
    });
    recommendations.push({
      id: "thyroid_medication_timing",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.thyroidTitle" },
      body: { key: "aiRecommendation.recs.thyroidBody" },
      actionTip: { key: "aiRecommendation.recs.thyroidAction" },
      evidenceSource: "Mayo Clinic",
    });
  }

  if (clinicalFlags.glp1Medication) {
    activeScenarios.push({
      id: "clinical_glp1",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.glp1Care" },
    });
    recommendations.push({
      id: "glp1_nutrition_care",
      priority: "high",
      category: "clinical",
      title: { key: "aiRecommendation.recs.glp1Title" },
      body: { key: "aiRecommendation.recs.glp1Body" },
      actionTip: { key: "aiRecommendation.recs.glp1Action" },
      evidenceSource: "Harvard Health / Cleveland Clinic",
    });
  }

  if (clinicalFlags.warfarinOrAnticoagulant) {
    activeScenarios.push({
      id: "clinical_warfarin",
      tone: "warning",
      title: { key: "aiRecommendation.scenarios.warfarinCare" },
    });
    recommendations.push({
      id: "warfarin_vitamin_k_consistency",
      priority: "high",
      category: "clinical",
      title: { key: "aiRecommendation.recs.warfarinTitle" },
      body: { key: "aiRecommendation.recs.warfarinBody" },
      actionTip: { key: "aiRecommendation.recs.warfarinAction" },
      evidenceSource: "NIH ODS / AHA",
    });
  }

  if (clinicalFlags.anemiaOrLowIron) {
    activeScenarios.push({
      id: "clinical_anemia",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.anemiaCare" },
    });
    recommendations.push({
      id: "anemia_iron_absorption",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.anemiaTitle" },
      body: { key: "aiRecommendation.recs.anemiaBody" },
      actionTip: { key: "aiRecommendation.recs.anemiaAction" },
      evidenceSource: "NIH ODS / WHO",
    });
  }

  if (clinicalFlags.gout) {
    activeScenarios.push({
      id: "clinical_gout",
      tone: "warning",
      title: { key: "aiRecommendation.scenarios.goutCare" },
    });
    recommendations.push({
      id: "gout_prevention",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.goutTitle" },
      body: { key: "aiRecommendation.recs.goutBody" },
      actionTip: { key: "aiRecommendation.recs.goutAction" },
      evidenceSource: "Mayo Clinic / Arthritis Foundation",
    });
  }

  if (clinicalFlags.giRefluxOrIbs) {
    activeScenarios.push({
      id: "clinical_gi_reflux",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.giRefluxCare" },
    });
    recommendations.push({
      id: "gi_reflux_ibs_timing",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.giRefluxTitle" },
      body: { key: "aiRecommendation.recs.giRefluxBody" },
      actionTip: { key: "aiRecommendation.recs.giRefluxAction" },
      evidenceSource: "NIDDK",
    });
  }

  if (clinicalFlags.pcos) {
    activeScenarios.push({
      id: "clinical_pcos",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.pcosCare" },
    });
    recommendations.push({
      id: "pcos_metabolic_balance",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.pcosTitle" },
      body: { key: "aiRecommendation.recs.pcosBody" },
      actionTip: { key: "aiRecommendation.recs.pcosAction" },
      evidenceSource: "ACOG / Johns Hopkins",
    });
  }

  if (clinicalFlags.dyslipidemia) {
    activeScenarios.push({
      id: "clinical_dyslipidemia",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.dyslipidemiaCare" },
    });
    recommendations.push({
      id: "dyslipidemia_heart_habits",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.dyslipidemiaTitle" },
      body: { key: "aiRecommendation.recs.dyslipidemiaBody" },
      actionTip: { key: "aiRecommendation.recs.dyslipidemiaAction" },
      evidenceSource: "AHA",
    });
  }

  // Additional evidence-based clinical, medication, allergen & lifestyle scenarios
  const hasGrapefruitInteraction = foodImpacts.some(
    (f) => f.personalImpact.key === "aiRecommendation.foodImpacts.grapefruitDrugCaution",
  );
  if (hasGrapefruitInteraction) {
    activeScenarios.push({
      id: "grapefruit_drug_alert",
      tone: "critical",
      title: { key: "aiRecommendation.scenarios.grapefruitAlert" },
    });
    recommendations.push({
      id: "grapefruit_drug_alert",
      priority: "high",
      category: "clinical",
      title: { key: "aiRecommendation.recs.grapefruitAlertTitle" },
      body: { key: "aiRecommendation.recs.grapefruitAlertBody" },
      actionTip: { key: "aiRecommendation.recs.grapefruitAlertAction" },
      evidenceSource: "FDA",
    });
  } else if (clinicalFlags.grapefruitSensitiveMed) {
    recommendations.push({
      id: "grapefruit_med_note",
      priority: "info",
      category: "clinical",
      title: { key: "aiRecommendation.recs.grapefruitNoteTitle" },
      body: { key: "aiRecommendation.recs.grapefruitNoteBody" },
      actionTip: { key: "aiRecommendation.recs.grapefruitNoteAction" },
      evidenceSource: "FDA",
    });
  }

  if (clinicalFlags.fattyLiver) {
    activeScenarios.push({
      id: "clinical_fatty_liver",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.fattyLiverCare" },
    });
    recommendations.push({
      id: "fatty_liver_care",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.fattyLiverTitle" },
      body: { key: "aiRecommendation.recs.fattyLiverBody" },
      actionTip: { key: "aiRecommendation.recs.fattyLiverAction" },
      evidenceSource: "AASLD / NIDDK",
    });
  }

  if (clinicalFlags.kidneyStones) {
    activeScenarios.push({
      id: "clinical_kidney_stones",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.kidneyStonesCare" },
    });
    recommendations.push({
      id: "kidney_stones_prevention",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.kidneyStonesTitle" },
      body: { key: "aiRecommendation.recs.kidneyStonesBody" },
      actionTip: { key: "aiRecommendation.recs.kidneyStonesAction" },
      evidenceSource: "AUA / NIDDK",
    });
  }

  const hasCeliacGlutenHit = foodImpacts.some(
    (f) => f.personalImpact.key === "aiRecommendation.foodImpacts.celiacGlutenCaution",
  );
  if (hasCeliacGlutenHit) {
    activeScenarios.push({
      id: "clinical_celiac_alert",
      tone: "critical",
      title: { key: "aiRecommendation.scenarios.celiacCare" },
    });
    recommendations.push({
      id: "celiac_gluten_alert",
      priority: "high",
      category: "clinical",
      title: { key: "aiRecommendation.recs.celiacAlertTitle" },
      body: { key: "aiRecommendation.recs.celiacAlertBody" },
      actionTip: { key: "aiRecommendation.recs.celiacAlertAction" },
      evidenceSource: "NIDDK / Celiac Disease Foundation",
    });
  } else if (clinicalFlags.celiac) {
    activeScenarios.push({
      id: "clinical_celiac",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.celiacCare" },
    });
    recommendations.push({
      id: "celiac_gluten_free_care",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.celiacTitle" },
      body: { key: "aiRecommendation.recs.celiacBody" },
      actionTip: { key: "aiRecommendation.recs.celiacAction" },
      evidenceSource: "NIDDK / Celiac Disease Foundation",
    });
  }

  if (clinicalFlags.lactoseIntolerance) {
    activeScenarios.push({
      id: "clinical_lactose",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.lactoseCare" },
    });
    recommendations.push({
      id: "lactose_calcium_care",
      priority: "info",
      category: "clinical",
      title: { key: "aiRecommendation.recs.lactoseTitle" },
      body: { key: "aiRecommendation.recs.lactoseBody" },
      actionTip: { key: "aiRecommendation.recs.lactoseAction" },
      evidenceSource: "NIDDK",
    });
  }

  if (clinicalFlags.osteoporosis) {
    activeScenarios.push({
      id: "clinical_osteoporosis",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.osteoporosisCare" },
    });
    recommendations.push({
      id: "osteoporosis_bone_care",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.osteoporosisTitle" },
      body: { key: "aiRecommendation.recs.osteoporosisBody" },
      actionTip: { key: "aiRecommendation.recs.osteoporosisAction" },
      evidenceSource: "NIH / BHOF",
    });
  }

  if (clinicalFlags.migraine) {
    activeScenarios.push({
      id: "clinical_migraine",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.migraineCare" },
    });
    recommendations.push({
      id: "migraine_trigger_care",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.migraineTitle" },
      body: { key: "aiRecommendation.recs.migraineBody" },
      actionTip: { key: "aiRecommendation.recs.migraineAction" },
      evidenceSource: "American Migraine Foundation / Migraine Trust",
    });
  }

  if (clinicalFlags.heartFailure) {
    activeScenarios.push({
      id: "clinical_heart_failure",
      tone: "critical",
      title: { key: "aiRecommendation.scenarios.heartFailureCare" },
    });
    recommendations.push({
      id: "heart_failure_care",
      priority: "high",
      category: "clinical",
      title: { key: "aiRecommendation.recs.heartFailureTitle" },
      body: { key: "aiRecommendation.recs.heartFailureBody" },
      actionTip: { key: "aiRecommendation.recs.heartFailureAction" },
      evidenceSource: "AHA",
    });
  }

  if (clinicalFlags.gallbladderCare) {
    const isAggCut =
      nutritionState.profile.goal === "cut" &&
      nutritionState.profile.goalPace === "aggressive";
    activeScenarios.push({
      id: "clinical_gallbladder",
      tone: isAggCut ? "warning" : "info",
      title: { key: "aiRecommendation.scenarios.gallbladderCare" },
    });
    recommendations.push({
      id: "gallbladder_care",
      priority: isAggCut ? "high" : "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.gallbladderTitle" },
      body: {
        key: isAggCut
          ? "aiRecommendation.recs.gallbladderRapidCutBody"
          : "aiRecommendation.recs.gallbladderBody",
      },
      actionTip: { key: "aiRecommendation.recs.gallbladderAction" },
      evidenceSource: "NIDDK / Mayo Clinic",
    });
  }

  if (clinicalFlags.corticosteroids) {
    activeScenarios.push({
      id: "clinical_corticosteroids",
      tone: "warning",
      title: { key: "aiRecommendation.scenarios.corticosteroidsCare" },
    });
    recommendations.push({
      id: "corticosteroids_care",
      priority: "high",
      category: "clinical",
      title: { key: "aiRecommendation.recs.corticosteroidsTitle" },
      body: { key: "aiRecommendation.recs.corticosteroidsBody" },
      actionTip: { key: "aiRecommendation.recs.corticosteroidsAction" },
      evidenceSource: "NHS / Mayo Clinic",
    });
  }

  if (clinicalFlags.ppiOrMetforminB12) {
    activeScenarios.push({
      id: "clinical_ppi_metformin_b12",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.ppiMetforminB12Care" },
    });
    recommendations.push({
      id: "ppi_metformin_b12_care",
      priority: "medium",
      category: "clinical",
      title: { key: "aiRecommendation.recs.ppiMetforminB12Title" },
      body: { key: "aiRecommendation.recs.ppiMetforminB12Body" },
      actionTip: { key: "aiRecommendation.recs.ppiMetforminB12Action" },
      evidenceSource: "FDA / NIH ODS",
    });
  }

  if (clinicalFlags.antibiotics) {
    activeScenarios.push({
      id: "clinical_antibiotics",
      tone: "warning",
      title: { key: "aiRecommendation.scenarios.antibioticsCare" },
    });
    recommendations.push({
      id: "antibiotics_spacing",
      priority: "high",
      category: "clinical",
      title: { key: "aiRecommendation.recs.antibioticsTitle" },
      body: { key: "aiRecommendation.recs.antibioticsBody" },
      actionTip: { key: "aiRecommendation.recs.antibioticsAction" },
      evidenceSource: "FDA / NIH",
    });
  }

  if (ramadanFasting) {
    activeScenarios.push({
      id: "ramadan_fasting",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.ramadanFasting" },
    });
    recommendations.push({
      id: "ramadan_fasting_guide",
      priority: "high",
      category: "timing",
      title: { key: "aiRecommendation.recs.ramadanTitle" },
      body: { key: "aiRecommendation.recs.ramadanBody" },
      actionTip: { key: "aiRecommendation.recs.ramadanAction" },
      evidenceSource: "WHO EMRO",
    });
  }

  if (nightShift) {
    activeScenarios.push({
      id: "night_shift_work",
      tone: "info",
      title: { key: "aiRecommendation.scenarios.nightShift" },
    });
    recommendations.push({
      id: "night_shift_nutrition",
      priority: "medium",
      category: "timing",
      title: { key: "aiRecommendation.recs.nightShiftTitle" },
      body: { key: "aiRecommendation.recs.nightShiftBody" },
      actionTip: { key: "aiRecommendation.recs.nightShiftAction" },
      evidenceSource: "CDC / NIOSH",
    });
  }

  if (
    nutritionState.profile.sunExposure === "minimal" ||
    clinicalFlags.vitaminDLow
  ) {
    recommendations.push({
      id: "sun_vitamin_d",
      priority: clinicalFlags.vitaminDLow ? "medium" : "info",
      category: "micronutrients",
      title: { key: "aiRecommendation.recs.vitaminDTitle" },
      body: { key: "aiRecommendation.recs.vitaminDBody" },
      actionTip: {
        key: isVegan
          ? "aiRecommendation.recs.vitaminDPlantAction"
          : "aiRecommendation.recs.vitaminDAction",
      },
      evidenceSource: "IOM / Endocrine",
    });
  }

  // Scenario 10: Micronutrient Deficits, Upper Limits & Interactions
  const priorityGap = microCriticalLow[0] ?? microAttentionLow[0];
  if (priorityGap && !isMeaningfullyOverCalories) {
    recommendations.push({
      id: `micro_gap_${priorityGap.id}`,
      priority: priorityGap.status === "critical_low" ? "high" : "medium",
      category: "micronutrients",
      title: {
        key: "aiRecommendation.recs.microGapTitle",
        params: { nutrientKey: priorityGap.nameKey },
      },
      body: {
        key: "aiRecommendation.recs.microGapBody",
        params: {
          nutrientKey: priorityGap.nameKey,
          intake: priorityGap.evaluatedIntake ?? 0,
          target: priorityGap.personalizedTarget,
          unit: priorityGap.unit,
        },
      },
      actionTip: { key: priorityGap.foodSourcesKey },
      evidenceSource: "IOM / DRI",
    });
  }

  const actionableMicroHigh = isOverSodium
    ? microHigh.filter((item) => item.id !== "sodium")
    : microHigh;
  if (actionableMicroHigh.length > 0) {
    const firstHigh = actionableMicroHigh[0];
    recommendations.push({
      id: `micro_high_${firstHigh.id}`,
      priority: firstHigh.status === "critical_high" ? "high" : "medium",
      category: "micronutrients",
      title: {
        key: "aiRecommendation.recs.microHighTitle",
        params: { nutrientKey: firstHigh.nameKey },
      },
      body: {
        key: "aiRecommendation.recs.microHighBody",
        params: {
          nutrientKey: firstHigh.nameKey,
          intake: firstHigh.evaluatedIntake ?? 0,
          ul: firstHigh.ul ?? firstHigh.personalizedTarget,
          unit: firstHigh.unit,
        },
      },
      actionTip: { key: "aiRecommendation.recs.microHighAction" },
      evidenceSource: "IOM / NASEM UL",
    });
  }

  if (micronutrientAnalysis.interactions.length > 0) {
    const firstInteraction = micronutrientAnalysis.interactions[0];
    recommendations.push({
      id: `micro_interaction_${firstInteraction.id}`,
      priority: firstInteraction.severity === "warning" ? "medium" : "info",
      category: "micronutrients",
      title: { key: firstInteraction.titleKey },
      body: { key: firstInteraction.bodyKey },
      actionTip: { key: "aiRecommendation.recs.microInteractionAction" },
      evidenceSource: "NIH / ODS",
    });
  }

  // Scenario 11: Multi-day Food Log History Patterns
  if (historyInsights.recentDaysCount >= 2) {
    if (historyInsights.ultraProcessedSharePct >= 35) {
      recommendations.push({
        id: "history_processed_pattern",
        priority: "medium",
        category: "history",
        title: { key: "aiRecommendation.recs.historyProcessedTitle" },
        body: {
          key: "aiRecommendation.recs.historyProcessedBody",
          params: {
            pct: historyInsights.ultraProcessedSharePct,
            days: historyInsights.recentDaysCount,
          },
        },
        actionTip: { key: "aiRecommendation.recs.historyProcessedAction" },
        evidenceSource: "NIH / WHO",
      });
    } else if (
      !historyInsights.hasFishInHistory &&
      historyInsights.recentEntriesCount >= 6
    ) {
      recommendations.push({
        id: "history_omega3_pattern",
        priority: "info",
        category: "history",
        title: { key: "aiRecommendation.recs.historyOmega3Title" },
        body: {
          key: "aiRecommendation.recs.historyOmega3Body",
          params: { days: historyInsights.recentDaysCount },
        },
        actionTip: {
          key: isPlantBased
            ? "aiRecommendation.recs.historyOmega3PlantAction"
            : "aiRecommendation.recs.historyOmega3Action",
        },
        evidenceSource: "AHA",
      });
    } else if (historyInsights.lowProduceDaysCount >= 2) {
      recommendations.push({
        id: "history_low_produce_pattern",
        priority: "medium",
        category: "history",
        title: { key: "aiRecommendation.recs.historyProduceTitle" },
        body: {
          key: "aiRecommendation.recs.historyProduceBody",
          params: {
            lowDays: historyInsights.lowProduceDaysCount,
            days: historyInsights.recentDaysCount,
          },
        },
        actionTip: { key: "aiRecommendation.recs.historyProduceAction" },
        evidenceSource: "WHO",
      });
    }
  }

  if (recommendations.length === 0) {
    if (evaluationScope === "day_plan") {
      recommendations.push({
        id: "opening_day_plan",
        priority: "info",
        category: "timing",
        title: { key: "aiRecommendation.recs.unverifiedPlanTitle" },
        body: {
          key: targetsConfigured
            ? "aiRecommendation.recs.unverifiedPlanBody"
            : "aiRecommendation.recs.unverifiedPlanQualitativeBody",
          params: targetsConfigured
            ? { calories: targetsSnapshot.caloriesTarget }
            : undefined,
        },
        actionTip: { key: "aiRecommendation.recs.unverifiedPlanAction" },
        evidenceSource: "WHO / AHA",
      });
    } else {
      recommendations.push({
        id: "strong_daily_alignment",
        priority: "info",
        category: "food_quality",
        title: { key: "aiRecommendation.recs.strongDayTitle" },
        body: {
          key: "aiRecommendation.recs.strongDayBody",
          params: {
            calories: targetsSnapshot.caloriesConsumed,
            protein: targetsSnapshot.proteinConsumed,
            wholePct: foodQualitySummary.wholeCaloriesPct,
          },
        },
        actionTip: { key: "aiRecommendation.recs.strongDayAction" },
        evidenceSource: "WHO / ISSN",
      });
    }
  }

  const urgencyCtx = {
    caloriesOver,
    isPregnantCut:
      nutritionState.profile.physiologicalStatus === "pregnant" &&
      nutritionState.profile.goal === "cut",
    isPregnant: nutritionState.profile.physiologicalStatus === "pregnant",
    isTeenCut: userAge < 18 && nutritionState.profile.goal === "cut",
    isPostpartumCut:
      nutritionState.profile.physiologicalStatus === "postpartum" &&
      nutritionState.profile.goal === "cut",
    isGallbladderAggressiveCut:
      clinicalFlags.gallbladderCare &&
      nutritionState.profile.goal === "cut" &&
      nutritionState.profile.goalPace === "aggressive",
    dizzinessSymptom,
    isKidney: clinicalFlags.kidneyCaution,
    isHypertension: clinicalFlags.hypertension,
    isDiabetes: clinicalFlags.diabetesOrInsulinResistance,
    isHeartFailure: clinicalFlags.heartFailure,
  };

  recommendations.sort((a, b) => {
    const tierDiff =
      getRecommendationUrgencyTier(a, urgencyCtx) -
      getRecommendationUrgencyTier(b, urgencyCtx);
    if (tierDiff !== 0) return tierDiff;
    return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
  });

  // When daily calories are already exceeded, keep all critical/limit-reset alerts
  // and trim secondary filler cards so coaching stays focused and calm.
  // In Off-Day / Social Mode, pause calorie cap/surplus nudges without touching clinical guardrails.
  const isOffDayMode = input.liveMealContext?.offDayMode === true;
  const scopedRecommendations = isOffDayMode
    ? recommendations.filter((rec) => rec.id !== "calorie_surplus_alert")
    : recommendations;
  const finalRecommendations = isMeaningfullyOverCalories
    ? scopedRecommendations.filter((rec, idx) => {
        const tier = getRecommendationUrgencyTier(rec, urgencyCtx);
        return tier <= 3 || idx < 5;
      })
    : scopedRecommendations;

  const commentsRef: LocalizedTextRef =
    hasNoMealsYet
      ? nonMealKind === "water_only"
        ? targetsConfigured
          ? {
              key: "aiRecommendation.summary.waterOnly",
              params: {
                waterMl: Math.round(waterMl),
                waterTarget: waterTargetMl,
                caloriesTarget: targetsSnapshot.caloriesTarget,
              },
            }
          : {
              key: "aiRecommendation.summary.waterOnlyQualitative",
              params: {
                waterMl: Math.round(waterMl),
              },
            }
        : nonMealKind === "supplements_only"
          ? {
              key: "aiRecommendation.summary.supplementsOnly",
              params: {
                waterMl: Math.round(waterMl),
                caloriesTarget: targetsSnapshot.caloriesTarget,
              },
            }
          : nonMealKind === "recovery_only"
            ? {
                key: "aiRecommendation.summary.recoveryOnly",
                params: {
                  caloriesTarget: targetsSnapshot.caloriesTarget,
                },
              }
            : nonMealKind === "non_meal_partial"
              ? {
                  key: "aiRecommendation.summary.nonMealPartial",
                  params: {
                    waterMl: Math.round(waterMl),
                    waterTarget: waterTargetMl,
                    caloriesTarget: targetsSnapshot.caloriesTarget,
                  },
                }
              : targetsConfigured
                ? {
                    key: `aiRecommendation.summary.noFood.${timeOfDayPhase}`,
                    params: {
                      caloriesTarget: targetsSnapshot.caloriesTarget,
                      waterMl: Math.round(waterMl),
                      waterTarget: waterTargetMl,
                    },
                  }
                : {
                    key: "aiRecommendation.summary.noFoodQualitative",
                    params: {
                      waterMl: Math.round(waterMl),
                    },
                  }
      : isOverCalories
        ? {
            key: "aiRecommendation.summary.loggedOverCalories",
            params: {
              over: Math.round(caloriesOver),
              calories: targetsSnapshot.caloriesConsumed,
              targetCalories: targetsSnapshot.caloriesTarget,
              protein: targetsSnapshot.proteinConsumed,
              proteinTarget: targetsSnapshot.proteinTarget,
            },
          }
        : suppressDayVerdict
          ? timeBindingApplied && dailyContext.localTime !== null
            ? targetsConfigured &&
              dailyContext.remainingCalories !== null &&
              dailyContext.remainingProtein !== null
              ? {
                  key: "aiRecommendation.summary.earlyDayMealFocus",
                  params: {
                    localTime: dailyContext.localTime,
                    mealsCount: dailyContext.loggedMealsCount,
                    calories: targetsSnapshot.caloriesConsumed,
                    targetCalories: targetsSnapshot.caloriesTarget,
                    remainingCalories: dailyContext.remainingCalories,
                    protein: targetsSnapshot.proteinConsumed,
                    remainingProtein: dailyContext.remainingProtein,
                  },
                }
              : {
                  key: "aiRecommendation.summary.earlyDayMealFocusQualitative",
                  params: {
                    localTime: dailyContext.localTime,
                    mealsCount: dailyContext.loggedMealsCount,
                    calories: targetsSnapshot.caloriesConsumed,
                    protein: targetsSnapshot.proteinConsumed,
                  },
                }
            : targetsConfigured &&
                dailyContext.remainingCalories !== null &&
                dailyContext.remainingProtein !== null
              ? {
                  key: "aiRecommendation.summary.timeUnverifiedMealFocus",
                  params: {
                    mealsCount: dailyContext.loggedMealsCount,
                    calories: targetsSnapshot.caloriesConsumed,
                    targetCalories: targetsSnapshot.caloriesTarget,
                    remainingCalories: dailyContext.remainingCalories,
                    remainingProtein: dailyContext.remainingProtein,
                  },
                }
              : {
                  key: "aiRecommendation.summary.timeUnverifiedMealFocusQualitative",
                  params: {
                    mealsCount: dailyContext.loggedMealsCount,
                    calories: targetsSnapshot.caloriesConsumed,
                    protein: targetsSnapshot.proteinConsumed,
                  },
                }
          : targetsConfigured
            ? {
                key:
                  foodQualitySummary.unverifiedCaloriesPct > 0
                    ? "aiRecommendation.summary.loggedOverviewWithUnverified"
                    : "aiRecommendation.summary.loggedOverview",
                params: {
                  calories: targetsSnapshot.caloriesConsumed,
                  targetCalories: targetsSnapshot.caloriesTarget,
                  protein: targetsSnapshot.proteinConsumed,
                  proteinTarget: targetsSnapshot.proteinTarget,
                  wholePct: foodQualitySummary.wholeCaloriesPct,
                  moderatePct: foodQualitySummary.moderateCaloriesPct,
                  processedPct: foodQualitySummary.processedCaloriesPct,
                  unverifiedPct: foodQualitySummary.unverifiedCaloriesPct,
                },
              }
            : {
                key:
                  foodQualitySummary.unverifiedCaloriesPct > 0
                    ? "aiRecommendation.summary.loggedOverviewQualitativeWithUnverified"
                    : "aiRecommendation.summary.loggedOverviewQualitative",
                params: {
                  calories: targetsSnapshot.caloriesConsumed,
                  protein: targetsSnapshot.proteinConsumed,
                  wholePct: foodQualitySummary.wholeCaloriesPct,
                  moderatePct: foodQualitySummary.moderateCaloriesPct,
                  processedPct: foodQualitySummary.processedCaloriesPct,
                  unverifiedPct: foodQualitySummary.unverifiedCaloriesPct,
                },
              };

  const topRec = finalRecommendations[0];
  const suggestionsRef: LocalizedTextRef = topRec
    ? topRec.actionTip
    : { key: "aiRecommendation.recs.strongDayAction" };

  const inputsActiveCount = countActiveInputs(
    nutritionState,
    dayEntry,
    foodQualitySummary.totalFoodItems,
    waterMl,
    historyInsights.recentEntriesCount,
  );

  const overviewExtraRecs = isOverCalories
    ? finalRecommendations.filter((r) => r.id !== "calorie_surplus_alert")
    : finalRecommendations;

  const lookupFailureCount = foodImpacts.filter(
    (item) => item.lookupErrorReason != null,
  ).length;
  const signalCounts: CompactSignalCounts = {
    critical: activeScenarios.filter((s) => s.tone === "critical").length,
    caution: activeScenarios.filter((s) => s.tone === "warning").length,
    info: activeScenarios.filter((s) => s.tone === "info" || s.tone === "positive").length,
    dataGaps:
      (dataGapsSummary.lookupFailureCount > 0 ? 1 : 0) +
      (dataGapsSummary.missingTimestampCount > 0 ? 1 : 0) +
      (dataGapsSummary.timezoneShiftDetected ? 1 : 0) +
      (!dataGapsSummary.targetsConfigured ? 1 : 0) +
      (!timeBindingApplied ? 1 : 0),
    unverified: dataGapsSummary.unverifiedItemsCount,
  };
  dailyContext.signalCounts = signalCounts;
  if (input.liveMealContext !== undefined) {
    dailyContext.liveMealContext = input.liveMealContext;
  }

  const diagnostics: AdvisorDiagnostics = {
    evaluationScope,
    verdictMode,
    timeBindingApplied,
    timeBasis,
    targetsConfigured,
    remainingBudgetRatio: targetsConfigured ? remainingBudgetRatio : null,
    budgetState,
    groundingStatus: foodQualitySummary.groundingStatus,
    lookupFailureCount,
    unverifiedItemsCount: foodQualitySummary.unverifiedCount,
    conflictPrecedence: appliedConflictPrecedence,
    appliedPrecedenceOrder,
    suppressedCaveats,
    dataGapsSummary,
    sourceBasisCaveats,
    signalCounts,
    timezoneShiftDetected: mealTimeline.timezoneShiftDetected,
    detectedTimezoneOffsets: mealTimeline.detectedTimezoneOffsets,
    mealSequenceCount: mealTimeline.entries.length,
    mealSpacingHours: mealTimeline.mealSpacingHours,
    remainingDayFraction: mealTimeline.remainingDayFraction,
    pacingStatus: mealTimeline.pacingStatus,
    spacingPattern: mealTimeline.spacingPattern,
    sequenceVerified: mealTimeline.hasVerifiedMealTimestamps,
    dayFitDelta: mealTimeline.dayFitDelta,
    unmappedInputs,
    surfaceScope: input.surfaceScope ?? "primary_advisor",
    schemaVersion: SCHEMA_VERSION,
    taxonomyVersion: TAXONOMY_VERSION,
    rulesetVersion: RULESET_VERSION,
  };

  return {
    date: cleanDate,
    dayOfWeek,
    timeOfDayPhase,
    evaluationScope,
    schemaVersion: SCHEMA_VERSION,
    taxonomyVersion: TAXONOMY_VERSION,
    rulesetVersion: RULESET_VERSION,
    dailyContext,
    diagnostics,
    goal: nutritionState.profile.goal,
    "healthiness-point":
      scoreBreakdown.overall === null
        ? null
        : Math.max(0, Math.min(10, Math.round(scoreBreakdown.overall))),
    scoreBreakdown,
    commentsRef,
    sequenceFactRef: mealTimeline.sequenceFactRef,
    suggestionsRef,
    extraCommentRefs: overviewExtraRecs.slice(0, 2).map((r) => r.body),
    activeScenarios,
    foodImpacts,
    foodQualitySummary,
    recommendations: finalRecommendations,
    historyInsights,
    targetsSnapshot,
    sportContext,
    clinicalFlags,
    stateSummary: {
      sleepHours,
      sleepQuality,
      wakeFeeling,
      energyLevel,
      menstrualPhase,
      stateTags,
      lateCaffeineFlag: lateCaffeine,
    },
    inputsActiveCount,
    ...(input.liveMealContext !== undefined
      ? { liveMealContext: input.liveMealContext }
      : {}),
  };
};
