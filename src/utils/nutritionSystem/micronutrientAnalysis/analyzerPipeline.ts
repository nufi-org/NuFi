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

type ParsedMedicalText = ReturnType<typeof parseNutritionText>;
type ParsedMedicalSignal = ParsedMedicalText["signals"][number];

interface AnalyzeSelection {
  effectiveTodayIso: string;
  selectedDate: string;
  dayContext: ResolvedMicronutrientDayContext;
  veganOverride: boolean;
}

interface WindowLogData {
  windowDates: string[];
  summary: ReturnType<typeof buildWindowLogSummary>;
  todayWaterMl: number;
}

interface MedicalScanResult {
  unmappedMedicalCuesCount: number;
  hasActiveMedicalCue: boolean;
}

interface MedicalTextEvaluation {
  unmappedCount: number;
  hasActiveCue: boolean;
}

interface UnderloggedMetrics {
  targetCaloriesMap: ReadonlyMap<string, number>;
  dailyCalorieTarget: number;
  minPlausibleDayCalories: number;
  selectedDayCalories: number;
  isSelectedDayUnderlogged: boolean;
  underloggedWindowDates: string[];
}

interface AnalysisResultContext {
  state: NutritionSystemState;
  selection: AnalyzeSelection;
  personalizedMicros: ReturnType<typeof computeMicronutrientsForLoad>;
  windowData: WindowLogData;
  items: ReturnType<typeof evaluateNutrientTarget>[];
  countsByStatus: ReturnType<typeof tallyStatusCounts>;
  interactions: ReturnType<typeof detectNutrientInteractions>;
  completeness: ReturnType<typeof computeCompletenessAndMissingKeys>;
  medicalScan: MedicalScanResult;
  requiresMedicalReview: boolean;
  underlogged: UnderloggedMetrics;
  evaluationMode: "cadence_default" | "selected_day_only";
}

const isVeganProfile = ({ state }: { state: NutritionSystemState }): boolean => {
  if (state.profile.currentEatingHabit === "vegan_plant") return true;
  return state.profile.foodSources?.dietaryPattern === "vegan";
};

const resolveAnalyzeSelection = ({
  state,
  isoDate,
  referenceTodayIso,
  preResolvedDayContext,
}: {
  state: NutritionSystemState;
  isoDate?: string;
  referenceTodayIso?: string;
  preResolvedDayContext?: ResolvedMicronutrientDayContext;
}): AnalyzeSelection => {
  const effectiveTodayIso = resolveIsoDateOrToday(referenceTodayIso);
  const selectedDate = isValidIsoDate(isoDate) ? isoDate : effectiveTodayIso;
  const dayContext =
    preResolvedDayContext ?? resolveMicronutrientDayContext(state, selectedDate);
  return {
    effectiveTodayIso,
    selectedDate,
    dayContext,
    veganOverride: isVeganProfile({ state }),
  };
};

const computePersonalizedMicros = ({
  state,
  dayContext,
  veganOverride,
}: {
  state: NutritionSystemState;
  dayContext: ResolvedMicronutrientDayContext;
  veganOverride: boolean;
}) =>
  computeMicronutrientsForLoad(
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

const resolveTodayWaterMl = ({
  state,
  summary,
  selectedDate,
  effectiveTodayIso,
  appSignals,
}: {
  state: NutritionSystemState;
  summary: ReturnType<typeof buildWindowLogSummary>;
  selectedDate: string;
  effectiveTodayIso: string;
  appSignals: AppUsageSignals;
}): number => {
  const loggedWater = safeNonNegative(summary.todayLog?.waterMl);
  if (loggedWater) return Math.round(loggedWater);
  if (selectedDate !== effectiveTodayIso) return 0;
  return Math.round(
    safeNonNegative(
      appSignals.todayWaterMl ?? state.profile.dailyWaterLoggedMl,
    ),
  );
};

const resolveWindowData = ({
  state,
  selectedDate,
  effectiveTodayIso,
  appSignals,
}: {
  state: NutritionSystemState;
  selectedDate: string;
  effectiveTodayIso: string;
  appSignals: AppUsageSignals;
}): WindowLogData => {
  const windowDates = buildRollingWindowDates(selectedDate, 7);
  const summary = buildWindowLogSummary(
    windowDates,
    appSignals.dailyLogs,
    selectedDate,
  );
  return {
    windowDates,
    summary,
    todayWaterMl: resolveTodayWaterMl({
      state,
      summary,
      selectedDate,
      effectiveTodayIso,
      appSignals,
    }),
  };
};

const evaluateTargets = ({
  personalizedMicros,
  summary,
  evaluationMode,
}: {
  personalizedMicros: ReturnType<typeof computeMicronutrientsForLoad>;
  summary: ReturnType<typeof buildWindowLogSummary>;
  evaluationMode: "cadence_default" | "selected_day_only";
}) => {
  const allTargets: readonly MicronutrientTarget[] = [
    ...personalizedMicros.primaryExertion,
    ...personalizedMicros.secondaryReference,
  ];
  return allTargets.map((target) =>
    evaluateNutrientTarget(target, summary, evaluationMode),
  );
};

const isActiveUnclassifiedSignal = ({
  signal,
}: {
  signal: ParsedMedicalSignal;
}): boolean => {
  if (signal.category === "unclassified_context") return false;
  if (!signal.active) return false;
  return signal.polarity !== "uncertain";
};

const hasActiveMedicalCueInParsed = ({
  parsed,
}: {
  parsed: ParsedMedicalText;
}): boolean => {
  const hasActiveSignal = parsed.signals.some((signal) =>
    isActiveUnclassifiedSignal({ signal }),
  );
  if (hasActiveSignal) return true;
  return parsed.conflicts.some((conflict) => conflict.precedence === "P1");
};

const resolveUnmappedCueCount = ({
  parsed,
}: {
  parsed: ParsedMedicalText;
}): number => {
  const cueCount = parsed.unmappedTextCues?.length ?? 0;
  if (cueCount > 0) return cueCount;
  if (parsed.fallbackUsed) return 1;
  return parsed.hasAmbiguousCues ? 1 : 0;
};

const evaluateMedicalTextField = ({
  field,
  rawText,
  state,
  semanticEnabled,
}: {
  field: "healthConditions" | "medications" | "labResults";
  rawText: string;
  state: NutritionSystemState;
  semanticEnabled: boolean;
}): MedicalTextEvaluation | null => {
  const parsed = parseNutritionText(rawText, {
    field,
    enabled: semanticEnabled,
    activeAllergies: state.profile.allergies,
    activeReligiousRules: state.profile.religiousDietaryRules,
    dietaryPattern: state.profile.foodSources?.dietaryPattern,
  });
  if (parsed.source === "disabled_fallback") return null;
  return {
    unmappedCount: resolveUnmappedCueCount({ parsed }),
    hasActiveCue: hasActiveMedicalCueInParsed({ parsed }),
  };
};

const scanMedicalCues = ({
  state,
  semanticEnabled,
}: {
  state: NutritionSystemState;
  semanticEnabled: boolean;
}): MedicalScanResult => {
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
    if (!rawText) continue;
    if (!rawText.trim()) continue;
    const evaluation = evaluateMedicalTextField({
      field,
      rawText,
      state,
      semanticEnabled,
    });
    if (!evaluation) continue;
    unmappedMedicalCuesCount += evaluation.unmappedCount;
    if (evaluation.hasActiveCue) hasActiveMedicalCue = true;
  }
  return { unmappedMedicalCuesCount, hasActiveMedicalCue };
};

const hasCriticalStatusCounts = ({
  countsByStatus,
}: {
  countsByStatus: ReturnType<typeof tallyStatusCounts>;
}): boolean => {
  if (countsByStatus.critical_low > 0) return true;
  return countsByStatus.critical_high > 0;
};

const resolveRequiresMedicalReview = ({
  state,
  countsByStatus,
  hasActiveMedicalCue,
  unmappedMedicalCuesCount,
}: {
  state: NutritionSystemState;
  countsByStatus: ReturnType<typeof tallyStatusCounts>;
  hasActiveMedicalCue: boolean;
  unmappedMedicalCuesCount: number;
}): boolean => {
  if (hasCriticalStatusCounts({ countsByStatus })) return true;
  if (state.profile.physiologicalStatus === "medical_condition") return true;
  if (hasActiveMedicalCue) return true;
  return unmappedMedicalCuesCount > 0;
};

const isWindowDateUnderlogged = ({
  date,
  referenceTodayIso,
  summary,
  targetCaloriesMap,
}: {
  date: string;
  referenceTodayIso: string;
  summary: ReturnType<typeof buildWindowLogSummary>;
  targetCaloriesMap: ReadonlyMap<string, number>;
}): boolean =>
  isDayUnderlogged({
    date,
    referenceTodayIso,
    dayLog: summary.logsByDate.get(date),
    dailyTargetKcal: targetCaloriesMap.get(date) ?? 0,
  });

const resolveUnderloggedMetrics = ({
  state,
  plan,
  dailyTargetCaloriesByDate,
  windowData,
  selectedDate,
  effectiveTodayIso,
}: {
  state: NutritionSystemState;
  plan?: IntegratedNutritionPlan;
  dailyTargetCaloriesByDate?: ReadonlyMap<string, number>;
  windowData: WindowLogData;
  selectedDate: string;
  effectiveTodayIso: string;
}): UnderloggedMetrics => {
  const { windowDates, summary } = windowData;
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
    isWindowDateUnderlogged({
      date,
      referenceTodayIso: effectiveTodayIso,
      summary,
      targetCaloriesMap,
    }),
  );
  return {
    targetCaloriesMap,
    dailyCalorieTarget,
    minPlausibleDayCalories,
    selectedDayCalories,
    isSelectedDayUnderlogged,
    underloggedWindowDates,
  };
};

const buildAnalysisResult = ({
  state,
  selection,
  personalizedMicros,
  windowData,
  items,
  countsByStatus,
  interactions,
  completeness,
  medicalScan,
  requiresMedicalReview,
  underlogged,
  evaluationMode,
}: AnalysisResultContext): MicronutrientsAnalysisResult => {
  const { dayContext, selectedDate } = selection;
  const { summary, todayWaterMl } = windowData;
  const { completenessScore, missingInputKeys } = completeness;
  const { dailyCalorieTarget, minPlausibleDayCalories, selectedDayCalories, isSelectedDayUnderlogged, underloggedWindowDates } = underlogged;
  const { unmappedMedicalCuesCount } = medicalScan;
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

const resolveAnalysisSignals = ({
  state,
  selection,
  personalizedMicros,
  windowData,
  evaluationMode,
  items,
  countsByStatus,
}: {
  state: NutritionSystemState;
  selection: AnalyzeSelection;
  personalizedMicros: ReturnType<typeof computeMicronutrientsForLoad>;
  windowData: WindowLogData;
  evaluationMode: "cadence_default" | "selected_day_only";
  items: ReturnType<typeof evaluateNutrientTarget>[];
  countsByStatus: ReturnType<typeof tallyStatusCounts>;
}) => {
  const { dayContext, veganOverride } = selection;
  const interactions = detectNutrientInteractions({
    items,
    summary: windowData.summary,
    evaluationMode,
    plantIronBioavailabilityActive: personalizedMicros.plantIronBioavailabilityActive,
    menstrualPhaseActive: dayContext.menstrualPhaseActive,
    sunExposure: state.profile.sunExposure,
    veganOverride,
  });
  const completeness = computeCompletenessAndMissingKeys(
    state,
    dayContext,
    windowData.summary,
  );
  const medicalScan = scanMedicalCues({
    state,
    semanticEnabled: state.semanticParsingEnabled !== false,
  });
  const requiresMedicalReview = resolveRequiresMedicalReview({
    state,
    countsByStatus,
    hasActiveMedicalCue: medicalScan.hasActiveMedicalCue,
    unmappedMedicalCuesCount: medicalScan.unmappedMedicalCuesCount,
  });
  return { interactions, completeness, medicalScan, requiresMedicalReview };
};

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
  const selection = resolveAnalyzeSelection({
    state,
    isoDate,
    referenceTodayIso,
    preResolvedDayContext,
  });
  const { selectedDate, dayContext, veganOverride, effectiveTodayIso } = selection;
  const personalizedMicros = computePersonalizedMicros({
    state,
    dayContext,
    veganOverride,
  });
  const windowData = resolveWindowData({
    state,
    selectedDate,
    effectiveTodayIso,
    appSignals,
  });
  const items = evaluateTargets({
    personalizedMicros,
    summary: windowData.summary,
    evaluationMode,
  });
  const countsByStatus = tallyStatusCounts(items);
  const signals = resolveAnalysisSignals({
    state,
    selection,
    personalizedMicros,
    windowData,
    evaluationMode,
    items,
    countsByStatus,
  });
  const underlogged = resolveUnderloggedMetrics({
    state,
    plan,
    dailyTargetCaloriesByDate,
    windowData,
    selectedDate,
    effectiveTodayIso,
  });
  return buildAnalysisResult({
    state,
    selection,
    personalizedMicros,
    windowData,
    items,
    countsByStatus,
    interactions: signals.interactions,
    completeness: signals.completeness,
    medicalScan: signals.medicalScan,
    requiresMedicalReview: signals.requiresMedicalReview,
    underlogged,
    evaluationMode,
  });
};
