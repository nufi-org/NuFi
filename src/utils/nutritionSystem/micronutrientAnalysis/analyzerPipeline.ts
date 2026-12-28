import type {
  IntegratedNutritionPlan,
  MicronutrientsAnalysisResult,
  MicronutrientTarget,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import type { AppUsageSignals } from "../capabilities";
import { computeMicronutrientsForLoad } from "../micronutrientsModel";
import { parseNutritionText } from "../semanticParser";
import {
  resolveMicronutrientDayContext,
  type ResolvedMicronutrientDayContext,
} from "./dayContext";
import {
  buildActivityFallbackNotices,
  detectNutrientInteractions,
  evaluateNutrientTarget,
  tallyStatusCounts,
} from "./interactionsAndTargets";
import {
  buildRollingWindowDates,
  computeMinPlausibleDayCalories,
  isDayUnderlogged,
  isValidIsoDate,
  resolveIsoDateOrToday,
  safeNonNegative,
} from "./primitivesAndWindows";
import { resolveTargetCaloriesMap } from "./sportAndTargets";
import {
  buildWindowLogSummary,
  computeCompletenessAndMissingKeys,
} from "./windowAggregation";

export interface AnalyzeMicronutrientsParams {
  state: NutritionSystemState;
  plan?: IntegratedNutritionPlan;
  isoDate?: string;
  referenceTodayIso?: string;
  appSignals?: AppUsageSignals;
  evaluationMode?: "cadence_default" | "selected_day_only";
  dayContext?: ResolvedMicronutrientDayContext;
  dailyTargetCaloriesByDate?: ReadonlyMap<string, number>;
}

export const analyzeMicronutrients = ({
  state,
  plan,
  isoDate,
  referenceTodayIso,
  appSignals = {},
  evaluationMode = "cadence_default",
  dayContext: preResolvedDayContext,
  dailyTargetCaloriesByDate,
}: AnalyzeMicronutrientsParams): MicronutrientsAnalysisResult => {
  const effectiveTodayIso = resolveIsoDateOrToday(referenceTodayIso);
  const selectedDate = isValidIsoDate(isoDate) ? isoDate : effectiveTodayIso;
  const dayContext =
    preResolvedDayContext ?? resolveMicronutrientDayContext(state, selectedDate);
  const veganOverride =
    state.profile.currentEatingHabit === "vegan_plant" ||
    state.profile.foodSources?.dietaryPattern === "vegan";

  const personalizedMicros = computeMicronutrientsForLoad(
    state.profile,
    dayContext.dailySweatMinutes,
    {
      veganOverride,
      sportProfile: dayContext.sportCategory,
      sportLabel: dayContext.sportLabel,
      workoutIntensity: dayContext.workoutIntensity,
      workIntensity: dayContext.workDemandLevel,
      hasTrainingDay: dayContext.hasTrainingDay,
      isRestDay: !dayContext.hasTrainingDay,
      menstrualPhaseActive: dayContext.menstrualPhaseActive,
      dailySweatMinutes: dayContext.dailySweatMinutes,
      missingInputs: dayContext.missingInputs,
    },
  );

  const windowDates = buildRollingWindowDates(selectedDate, 7);
  const summary = buildWindowLogSummary(
    windowDates,
    appSignals.dailyLogs,
    selectedDate,
  );
  const todayWaterMl = Math.round(
    safeNonNegative(summary.todayLog?.waterMl) ||
      (selectedDate === effectiveTodayIso
        ? safeNonNegative(appSignals.todayWaterMl ?? state.profile.dailyWaterLoggedMl)
        : 0),
  );

  const allTargets: readonly MicronutrientTarget[] = [
    ...personalizedMicros.primaryExertion,
    ...personalizedMicros.secondaryReference,
  ];
  const items = allTargets.map((target) =>
    evaluateNutrientTarget(target, summary, evaluationMode),
  );
  const countsByStatus = tallyStatusCounts(items);

  const interactions = detectNutrientInteractions({
    items,
    summary,
    evaluationMode,
    plantIronBioavailabilityActive: personalizedMicros.plantIronBioavailabilityActive,
    menstrualPhaseActive: dayContext.menstrualPhaseActive,
    sunExposure: state.profile.sunExposure,
    veganOverride,
  });
  const { completenessScore, missingInputKeys } =
    computeCompletenessAndMissingKeys(state, dayContext, summary);
  const semanticEnabled = state.semanticParsingEnabled !== false;
  let unmappedMedicalCuesCount = 0;
  let hasActiveMedicalCue = false;
  const medicalTextFields: readonly [
    "healthConditions" | "medications" | "labResults",
    string | undefined,
  ][] = [
    ["healthConditions", state.profile.healthConditions],
    ["medications", state.profile.medications],
    ["labResults", state.profile.labResults],
  ];
  for (const [field, rawText] of medicalTextFields) {
    if (!rawText || !rawText.trim()) continue;
    const parsed = parseNutritionText(rawText, {
      field,
      enabled: semanticEnabled,
      activeAllergies: state.profile.allergies,
      activeReligiousRules: state.profile.religiousDietaryRules,
      dietaryPattern: state.profile.foodSources?.dietaryPattern,
    });
    if (parsed.source === "disabled_fallback") continue;
    const cueCount = parsed.unmappedTextCues?.length ?? 0;
    if (cueCount > 0) {
      unmappedMedicalCuesCount += cueCount;
    } else if (parsed.fallbackUsed || parsed.hasAmbiguousCues) {
      unmappedMedicalCuesCount += 1;
    }
    if (
      parsed.signals.some(
        (s) =>
          s.category !== "unclassified_context" &&
          s.active &&
          s.polarity !== "uncertain",
      ) ||
      parsed.conflicts.some((c) => c.precedence === "P1")
    ) {
      hasActiveMedicalCue = true;
    }
  }
  const requiresMedicalReview =
    countsByStatus.critical_low > 0 ||
    countsByStatus.critical_high > 0 ||
    state.profile.physiologicalStatus === "medical_condition" ||
    hasActiveMedicalCue ||
    unmappedMedicalCuesCount > 0;

  const targetCaloriesMap =
    dailyTargetCaloriesByDate ?? resolveTargetCaloriesMap(state, plan, windowDates);
  const dailyCalorieTarget = targetCaloriesMap.get(selectedDate) ?? 0;
  const minPlausibleDayCalories = computeMinPlausibleDayCalories(dailyCalorieTarget);
  const selectedDayCalories = Math.round(safeNonNegative(summary.todayLog?.calories));
  const isSelectedDayUnderlogged = isDayUnderlogged({
    date: selectedDate,
    referenceTodayIso: effectiveTodayIso,
    dayLog: summary.todayLog,
    dailyTargetKcal: dailyCalorieTarget,
  });
  const underloggedWindowDates = windowDates.filter((date) =>
    isDayUnderlogged({
      date,
      referenceTodayIso: effectiveTodayIso,
      dayLog: summary.logsByDate.get(date),
      dailyTargetKcal: targetCaloriesMap.get(date) ?? 0,
    }),
  );

  return {
    selectedDate,
    dayOfWeek: dayContext.dayOfWeek,
    tier: state.systemTier,
    evaluationMode,
    dayContext: {
      hasTrainingDay: dayContext.hasTrainingDay,
      adherenceStatus: dayContext.adherenceStatus,
      sportLabel: dayContext.sportLabel,
      sportCategory: dayContext.sportCategory,
      exertionTier: dayContext.exertionTier,
      workDemandLevel: dayContext.workDemandLevel,
      dailySweatMinutes: dayContext.dailySweatMinutes,
      menstrualPhase: dayContext.menstrualPhase,
    },
    targetDriverKeys: dayContext.driverKeys,
    recommendedHydrationMl: personalizedMicros.recommendedHydrationMl,
    todayWaterMl,
    completenessScore,
    missingInputKeys,
    activityFallbackNotices: buildActivityFallbackNotices(dayContext.missingInputs),
    windowDays: 7,
    loggedDaysCount: summary.loggedDaysCount,
    microLoggedDaysCount: summary.microLoggedDaysCount,
    supplementOnlyDaysCount: summary.supplementOnlyDaysCount,
    unloggedDaysCount: summary.unloggedDaysCount,
    waterOnlyDaysCount: summary.waterOnlyDaysCount,
    macroOnlyDaysCount: summary.macroOnlyDaysCount,
    todayHasFoodLog: summary.todayHasFoodLog,
    todayHasMicroData: summary.todayHasMicroData,
    todayHasSupplementData: summary.todayHasSupplementData,
    dailyCalorieTarget,
    minPlausibleDayCalories,
    selectedDayCalories,
    isSelectedDayUnderlogged,
    underloggedWindowDates,
    items,
    countsByStatus,
    interactions,
    requiresMedicalReview,
    clinicalNoticeKey: personalizedMicros.clinicalLabReferenceNoticeKey,
    ...(unmappedMedicalCuesCount > 0
      ? { hasUnmappedUserContext: true, unmappedMedicalCuesCount }
      : {}),
  };
};
