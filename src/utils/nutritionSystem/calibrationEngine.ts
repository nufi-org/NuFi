import type {
  CalibrationCheckIn,
  CalibrationResult,
  CalibrationSettings,
  CorePhysiologyProfile,
  DailyStateTag,
  DayOfWeek,
  DayScheduleEntry,
  EnergyExpenditureResult,
  MacrosAndFiberResult,
  StabilityCheckResult,
} from "@/src/types/nutritionSystem";
import {
  diffCalendarDays,
  diffCalendarWeeksFloor,
  parseIsoDayMs,
} from "./dayReference";
import { DAYS_OF_WEEK } from "./energyExpenditure";
import {
  formatLocalIsoDate,
  parseNutritionText,
  type UnmappedTextCue,
} from "./semanticParser";

const KCAL_PER_KG_TISSUE = 7700;
const FLUID_SHIFT_CUTOFF_DAYS = 6;
const ANALYZABLE_LOOKBACK_DAYS = 21;

export interface WeeklyScheduleStateSummary {
  adherenceCounts: {
    as_planned: number;
    adjusted: number;
    missed: number;
  };
  tagCounts: Partial<Record<DailyStateTag, number>>;
  notesDaysCount: number;
  unmappedNotesCount?: number;
  medicalCueDaysCount?: number;
}

export interface ProfileAndScheduleReviewContext {
  visualAssessmentNotesVerbatim: string;
  performanceNotesVerbatim: string;
  healthNotesPresent: boolean;
  bodyAppearanceCues: string[];
  performanceCues: string[];
  medicalCues: string[];
  unmappedTextCues: UnmappedTextCue[];
  hasUnmappedContext: boolean;
  scheduleSummary: WeeklyScheduleStateSummary;
}

export interface CalibrationWindowAnalysis {
  sorted: CalibrationCheckIn[];
  totalSpanDays: number;
  excludedShiftDays: number;
  analyzableWindow: CalibrationCheckIn[];
  windowSpanDays: number;
}

interface TdeeWindowEstimate {
  trueTdeeKcal: number | null;
  estimatedVsTrueDeltaKcal: number | null;
  avgIntakeInWindowKcal: number | null;
  weightTrendKgPerWeek: number | null;
}

interface AdjustmentResolution {
  recommendedAdjustmentKcal: number;
  adjustmentReasonKey: string;
}

const STABILITY_BLOCKERS: readonly (readonly [
  keyof StabilityCheckResult["checks"],
  string,
])[] = [
  ["sufficientDays", "nutritionSystem.calibration.blockers.insufficientDays"],
  ["adherenceOk", "nutritionSystem.calibration.blockers.lowAdherence"],
  [
    "weighInConditionsOk",
    "nutritionSystem.calibration.blockers.weighInConditions",
  ],
  ["hydrationConsistent", "nutritionSystem.calibration.blockers.hydration"],
  ["sleepAndStateOk", "nutritionSystem.calibration.blockers.sleepState"],
  ["waistTracked", "nutritionSystem.calibration.blockers.waistMissing"],
];

const REASON_PREFIX = "nutritionSystem.calibration.reasons.";

const orDefault = <T,>(value: T | null | undefined, fallback: T): T =>
  value ?? fallback;

type ParsedNutritionText = ReturnType<typeof parseNutritionText>;
type SemanticFieldName = NonNullable<Parameters<typeof parseNutritionText>[1]>["field"];
type ParsedNutritionSignal = ParsedNutritionText["signals"][number];

export const roundTo = (value: number, decimals = 2): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

export const computeWeightSlopeKgPerDay = (
  entries: readonly { dayOffset: number; weightKg: number }[],
): number => {
  if (entries.length < 2) return 0;
  const n = entries.length;
  const meanX = entries.reduce((acc, p) => acc + p.dayOffset, 0) / n;
  const meanY = entries.reduce((acc, p) => acc + p.weightKg, 0) / n;
  let numerator = 0;
  let denominator = 0;
  for (const p of entries) {
    const dx = p.dayOffset - meanX;
    numerator += dx * (p.weightKg - meanY);
    denominator += dx * dx;
  }
  return denominator > 0 ? numerator / denominator : 0;
};

const hasExecutionNotes = (log: DayScheduleEntry["executionLog"]): boolean =>
  Boolean(log.adjustmentNotes?.trim()) ||
  Boolean(log.headachesOrSymptoms?.trim()) ||
  Boolean(log.caffeineTiming?.trim()) ||
  Boolean(log.mealTimingNotes?.trim()) ||
  typeof log.sleepHours === "number" ||
  typeof log.energyLevel === "number";

const DAY_NOTE_FIELDS = [
  "adjustmentNotes",
  "headachesOrSymptoms",
  "caffeineTiming",
  "mealTimingNotes",
] as const;

type DayNoteField = (typeof DAY_NOTE_FIELDS)[number];
type DayExecutionLog = NonNullable<DayScheduleEntry["executionLog"]>;

const isMedicalCueSignal = (signal: ParsedNutritionSignal): boolean => {
  if (!signal.active) return false;
  if (signal.polarity === "uncertain") return false;
  if (signal.category === "clinical") return true;
  if (signal.category === "medication") return true;
  return signal.category === "symptom_cue";
};

const collectDayNotes = (
  log: DayExecutionLog,
): { field: DayNoteField; text: string | undefined }[] =>
  DAY_NOTE_FIELDS.map((field) => ({ field, text: log[field] }));

const countDayTags = ({
  log,
  tagCounts,
}: {
  log: DayExecutionLog;
  tagCounts: Partial<Record<DailyStateTag, number>>;
}): void => {
  for (const tag of orDefault(log.stateTags, [])) {
    tagCounts[tag] = orDefault(tagCounts[tag], 0) + 1;
  }
};

const collectDaySemanticState = ({
  log,
  semanticEnabled,
}: {
  log: DayExecutionLog;
  semanticEnabled: boolean;
}): { unmappedCount: number; hasMedicalCue: boolean } => {
  let unmappedCount = 0;
  let hasMedicalCue = false;
  for (const { field, text } of collectDayNotes(log)) {
    if (!text || !text.trim()) continue;
    const parsed = parseNutritionText(text, { field, enabled: semanticEnabled });
    unmappedCount += orDefault(parsed.unmappedTextCues?.length, 0);
    if (parsed.signals.some(isMedicalCueSignal)) hasMedicalCue = true;
  }
  return { unmappedCount, hasMedicalCue };
};

const buildOptionalWeeklyCounts = ({
  unmappedNotesCount,
  medicalCueDaysCount,
}: {
  unmappedNotesCount: number;
  medicalCueDaysCount: number;
}): Pick<WeeklyScheduleStateSummary, "unmappedNotesCount" | "medicalCueDaysCount"> => {
  const optionalCounts: Pick<
    WeeklyScheduleStateSummary,
    "unmappedNotesCount" | "medicalCueDaysCount"
  > = {};
  if (unmappedNotesCount > 0) optionalCounts.unmappedNotesCount = unmappedNotesCount;
  if (medicalCueDaysCount > 0) optionalCounts.medicalCueDaysCount = medicalCueDaysCount;
  return optionalCounts;
};

export const summarizeWeeklyScheduleState = (
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
  semanticEnabled = true,
): WeeklyScheduleStateSummary => {
  const adherenceCounts = { as_planned: 0, adjusted: 0, missed: 0 };
  const tagCounts: Partial<Record<DailyStateTag, number>> = {};
  let notesDaysCount = 0;
  let unmappedNotesCount = 0;
  let medicalCueDaysCount = 0;

  for (const day of DAYS_OF_WEEK) {
    const log = weeklySchedule[day]?.executionLog;
    if (!log) continue;
    adherenceCounts[log.adherenceStatus] += 1;
    countDayTags({ log, tagCounts });
    if (hasExecutionNotes(log)) notesDaysCount += 1;
    const dayState = collectDaySemanticState({ log, semanticEnabled });
    unmappedNotesCount += dayState.unmappedCount;
    if (dayState.hasMedicalCue) medicalCueDaysCount += 1;
  }

  return {
    adherenceCounts,
    tagCounts,
    notesDaysCount,
    ...buildOptionalWeeklyCounts({ unmappedNotesCount, medicalCueDaysCount }),
  };
};

const buildSemanticGuardContext = (
  profile: CorePhysiologyProfile,
  semanticEnabled: boolean,
) => ({
  enabled: semanticEnabled,
  activeAllergies: profile.allergies,
  activeReligiousRules: profile.religiousDietaryRules,
  dietaryPattern: profile.foodSources?.dietaryPattern,
});

type ProfileSemanticGuardContext = ReturnType<typeof buildSemanticGuardContext>;

const parseProfileTextField = ({
  text,
  guardCtx,
  field,
}: {
  text?: string;
  guardCtx: ProfileSemanticGuardContext;
  field: SemanticFieldName;
}): ParsedNutritionText =>
  parseNutritionText(orDefault(text, ""), { ...guardCtx, field });

const parseProfileTexts = ({
  profile,
  guardCtx,
}: {
  profile: CorePhysiologyProfile;
  guardCtx: ProfileSemanticGuardContext;
}) => ({
  visualParsed: parseProfileTextField({
    text: profile.visualAssessmentNotes,
    guardCtx,
    field: "visualAssessmentNotes",
  }),
  performanceParsed: parseProfileTextField({
    text: profile.performanceNotes,
    guardCtx,
    field: "performanceNotes",
  }),
  healthParsed: parseProfileTextField({
    text: profile.healthConditions,
    guardCtx,
    field: "healthConditions",
  }),
  medsParsed: parseProfileTextField({
    text: profile.medications,
    guardCtx,
    field: "medications",
  }),
  labsParsed: parseProfileTextField({
    text: profile.labResults,
    guardCtx,
    field: "labResults",
  }),
});

const isActiveCertainSignal = (signal: ParsedNutritionSignal): boolean => {
  if (!signal.active) return false;
  return signal.polarity !== "uncertain";
};

const isBodyAppearanceCue = (signal: ParsedNutritionSignal): boolean => {
  if (!isActiveCertainSignal(signal)) return false;
  return signal.category === "body_appearance";
};

const isPerformanceCue = (signal: ParsedNutritionSignal): boolean => {
  if (!isActiveCertainSignal(signal)) return false;
  return signal.category === "performance";
};

const isMedicalContextCue = (signal: ParsedNutritionSignal): boolean => {
  if (!isActiveCertainSignal(signal)) return false;
  return signal.category !== "unclassified_context";
};

const filterSignalCodes = (
  signals: readonly ParsedNutritionSignal[],
  predicate: (signal: ParsedNutritionSignal) => boolean,
): string[] => signals.filter(predicate).map((s) => s.code);

const collectUnmappedTextCues = (
  parsedList: readonly ParsedNutritionText[],
): UnmappedTextCue[] =>
  parsedList.flatMap((parsed) => orDefault(parsed.unmappedTextCues, []));

const HEALTH_NOTE_FIELDS = [
  "healthConditions",
  "medications",
  "labResults",
] as const;

const hasHealthNotes = (profile: CorePhysiologyProfile): boolean =>
  HEALTH_NOTE_FIELDS.some((field) => Boolean(profile[field]?.trim()));

const hasUnmappedProfileContext = ({
  unmappedTextCues,
  scheduleSummary,
}: {
  unmappedTextCues: readonly UnmappedTextCue[];
  scheduleSummary: WeeklyScheduleStateSummary;
}): boolean => {
  if (unmappedTextCues.length > 0) return true;
  return orDefault(scheduleSummary.unmappedNotesCount, 0) > 0;
};

export const summarizeProfileAndScheduleContext = (
  profile: CorePhysiologyProfile,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
  semanticEnabled = true,
): ProfileAndScheduleReviewContext => {
  const guardCtx = buildSemanticGuardContext(profile, semanticEnabled);
  const {
    visualParsed,
    performanceParsed,
    healthParsed,
    medsParsed,
    labsParsed,
  } = parseProfileTexts({ profile, guardCtx });
  const bodyAppearanceCues = filterSignalCodes(
    visualParsed.signals,
    isBodyAppearanceCue,
  );
  const performanceCues = filterSignalCodes(
    performanceParsed.signals,
    isPerformanceCue,
  );
  const medicalSignals = [
    ...healthParsed.signals,
    ...medsParsed.signals,
    ...labsParsed.signals,
  ];
  const medicalCues = filterSignalCodes(medicalSignals, isMedicalContextCue);
  const unmappedTextCues = collectUnmappedTextCues([
    visualParsed,
    performanceParsed,
    healthParsed,
    medsParsed,
    labsParsed,
  ]);
  const scheduleSummary = summarizeWeeklyScheduleState(
    weeklySchedule,
    semanticEnabled,
  );
  return {
    visualAssessmentNotesVerbatim: visualParsed.raw_text,
    performanceNotesVerbatim: performanceParsed.raw_text,
    healthNotesPresent: hasHealthNotes(profile),
    bodyAppearanceCues: [...new Set(bodyAppearanceCues)],
    performanceCues: [...new Set(performanceCues)],
    medicalCues: [...new Set(medicalCues)],
    unmappedTextCues,
    hasUnmappedContext: hasUnmappedProfileContext({
      unmappedTextCues,
      scheduleSummary,
    }),
    scheduleSummary,
  };
};

const computeAverageSleepHours = (
  source: readonly CalibrationCheckIn[],
): number | null => {
  const sleepEntries = source.filter(
    (e): e is CalibrationCheckIn & { sleepHours: number } =>
      typeof e.sleepHours === "number" &&
      Number.isFinite(e.sleepHours) &&
      e.sleepHours > 0,
  );
  if (sleepEntries.length === 0) return null;
  const total = sleepEntries.reduce((sum, e) => sum + e.sleepHours, 0);
  return total / sleepEntries.length;
};

const resolveStabilitySource = (
  checkIns: readonly CalibrationCheckIn[],
  analyzableEntries: readonly CalibrationCheckIn[],
): readonly CalibrationCheckIn[] => {
  if (analyzableEntries.length > 0) return analyzableEntries;
  return checkIns;
};

const computeAverageAdherence = ({
  source,
  safeDivisor,
}: {
  source: readonly CalibrationCheckIn[];
  safeDivisor: number;
}): number => {
  if (source.length === 0) return 0;
  return source.reduce((sum, e) => sum + e.adherencePct, 0) / safeDivisor;
};

const computeEntryRatio = ({
  source,
  safeDivisor,
  predicate,
}: {
  source: readonly CalibrationCheckIn[];
  safeDivisor: number;
  predicate: (entry: CalibrationCheckIn) => boolean;
}): number => {
  if (source.length === 0) return 0;
  return source.filter(predicate).length / safeDivisor;
};

const countTrackedWaistEntries = (
  checkIns: readonly CalibrationCheckIn[],
): number =>
  checkIns.filter(
    (e) => typeof e.waistCm === "number" && e.waistCm > 0,
  ).length;

const isSleepAndStateOk = ({
  count,
  symptomFreeRatio,
  avgSleep,
}: {
  count: number;
  symptomFreeRatio: number;
  avgSleep: number | null;
}): boolean => {
  if (count <= 0) return false;
  if (symptomFreeRatio < 0.7) return false;
  if (avgSleep === null) return true;
  return avgSleep >= 6.5;
};

const buildStabilityChecks = ({
  count,
  analyzableDays,
  avgAdherence,
  fastedRatio,
  hydrationRatio,
  symptomFreeRatio,
  avgSleep,
  waistCount,
}: {
  count: number;
  analyzableDays: number;
  avgAdherence: number;
  fastedRatio: number;
  hydrationRatio: number;
  symptomFreeRatio: number;
  avgSleep: number | null;
  waistCount: number;
}): StabilityCheckResult["checks"] => {
  const hasData = count > 0;
  return {
    sufficientDays: analyzableDays >= 7,
    adherenceOk: hasData && avgAdherence >= 80,
    weighInConditionsOk: hasData && fastedRatio >= 0.7,
    hydrationConsistent: hasData && hydrationRatio >= 0.7,
    sleepAndStateOk: isSleepAndStateOk({
      count,
      symptomFreeRatio,
      avgSleep,
    }),
    waistTracked: waistCount >= 2,
  };
};

const CORE_STABILITY_CHECK_KEYS = [
  "sufficientDays",
  "adherenceOk",
  "weighInConditionsOk",
  "hydrationConsistent",
  "sleepAndStateOk",
] as const;

const isAllCoreChecksPassed = (
  checks: StabilityCheckResult["checks"],
): boolean =>
  CORE_STABILITY_CHECK_KEYS.every((key) => checks[key]);

export const evaluateDataStability = (
  checkIns: CalibrationCheckIn[],
  analyzableEntries: CalibrationCheckIn[],
): StabilityCheckResult => {
  const source = resolveStabilitySource(checkIns, analyzableEntries);
  const count = source.length;
  const safeDivisor = Math.max(1, count);
  const avgAdherence = computeAverageAdherence({ source, safeDivisor });
  const fastedRatio = computeEntryRatio({
    source,
    safeDivisor,
    predicate: (e) => e.fastedMorningWeighIn,
  });
  const hydrationRatio = computeEntryRatio({
    source,
    safeDivisor,
    predicate: (e) => e.hydrationConsistent,
  });
  const symptomFreeRatio = computeEntryRatio({
    source,
    safeDivisor,
    predicate: (e) => !e.hasSymptomsOrDisruption,
  });
  const avgSleep = computeAverageSleepHours([...source]);
  const waistCount = countTrackedWaistEntries(checkIns);
  const checks = buildStabilityChecks({
    count,
    analyzableDays: analyzableEntries.length,
    avgAdherence,
    fastedRatio,
    hydrationRatio,
    symptomFreeRatio,
    avgSleep,
    waistCount,
  });
  const blockerKeys = STABILITY_BLOCKERS.filter(([key]) => !checks[key]).map(
    ([, reasonKey]) => reasonKey,
  );
  const passedCount = Object.values(checks).filter(Boolean).length;
  return {
    isStable: isAllCoreChecksPassed(checks),
    score: Math.round((passedCount / 6) * 100),
    checks,
    blockerKeys,
  };
};

const extractAnalyzableWindow = (
  checkIns: readonly CalibrationCheckIn[],
  calibration: CalibrationSettings,
  refNowMs: number,
): CalibrationWindowAnalysis => {
  const sorted = [...checkIns].sort(
    (a, b) => parseIsoDayMs(a.date, refNowMs) - parseIsoDayMs(b.date, refNowMs),
  );
  if (sorted.length === 0) {
    return {
      sorted,
      totalSpanDays: 0,
      excludedShiftDays: 0,
      analyzableWindow: [],
      windowSpanDays: 0,
    };
  }

  const firstDayMs = parseIsoDayMs(
    sorted[0].date || calibration.programStartDate,
    refNowMs,
  );
  const lastDayMs = parseIsoDayMs(sorted[sorted.length - 1].date, refNowMs);
  const totalSpanDays = Math.max(1, diffCalendarDays(firstDayMs, lastDayMs) + 1);

  const afterShift = sorted.filter(
    (entry) =>
      diffCalendarDays(firstDayMs, parseIsoDayMs(entry.date, refNowMs)) >=
      FLUID_SHIFT_CUTOFF_DAYS,
  );
  const latestPostShiftMs =
    afterShift.length > 0
      ? parseIsoDayMs(afterShift[afterShift.length - 1].date, refNowMs)
      : firstDayMs;
  const analyzableWindow = afterShift.filter(
    (entry) =>
      diffCalendarDays(parseIsoDayMs(entry.date, refNowMs), latestPostShiftMs) <=
      ANALYZABLE_LOOKBACK_DAYS,
  );
  const windowSpanDays =
    analyzableWindow.length >= 2
      ? diffCalendarDays(
          parseIsoDayMs(analyzableWindow[0].date, refNowMs),
          parseIsoDayMs(
            analyzableWindow[analyzableWindow.length - 1].date,
            refNowMs,
          ),
        )
      : 0;

  return {
    sorted,
    totalSpanDays,
    excludedShiftDays: sorted.length - afterShift.length,
    analyzableWindow,
    windowSpanDays,
  };
};

const buildEmptyWindowEstimate = (): TdeeWindowEstimate => ({
  trueTdeeKcal: null,
  estimatedVsTrueDeltaKcal: null,
  avgIntakeInWindowKcal: null,
  weightTrendKgPerWeek: null,
});

const buildWindowEstimatePoints = ({
  analyzableWindow,
  refNowMs,
}: {
  analyzableWindow: readonly CalibrationCheckIn[];
  refNowMs: number;
}): { dayOffset: number; weightKg: number }[] => {
  const windowStartMs = parseIsoDayMs(analyzableWindow[0].date, refNowMs);
  return analyzableWindow.map((entry) => ({
    dayOffset: diffCalendarDays(
      windowStartMs,
      parseIsoDayMs(entry.date, refNowMs),
    ),
    weightKg: entry.morningWeightKg,
  }));
};

const computeWindowAverageIntake = (
  analyzableWindow: readonly CalibrationCheckIn[],
): number =>
  Math.round(
    analyzableWindow.reduce((sum, e) => sum + e.caloriesLogged, 0) /
      analyzableWindow.length,
  );

const computeWindowTdeeEstimate = (params: {
  analyzableWindow: readonly CalibrationCheckIn[];
  windowSpanDays: number;
  weeklyAverageTdeeKcal: number;
  trueTdeeReady: boolean;
  refNowMs: number;
}): TdeeWindowEstimate => {
  const { analyzableWindow, windowSpanDays, refNowMs } = params;
  if (analyzableWindow.length < 2) return buildEmptyWindowEstimate();
  if (windowSpanDays < 7) return buildEmptyWindowEstimate();
  const points = buildWindowEstimatePoints({ analyzableWindow, refNowMs });
  const slopeKgPerDay = computeWeightSlopeKgPerDay(points);
  const weightTrendKgPerWeek = roundTo(slopeKgPerDay * 7, 2);
  const avgIntakeInWindowKcal = computeWindowAverageIntake(analyzableWindow);
  if (!params.trueTdeeReady) {
    return {
      trueTdeeKcal: null,
      estimatedVsTrueDeltaKcal: null,
      avgIntakeInWindowKcal,
      weightTrendKgPerWeek,
    };
  }
  const rawTrueTdee = avgIntakeInWindowKcal - slopeKgPerDay * KCAL_PER_KG_TISSUE;
  const trueTdeeKcal = Math.round(Math.min(6500, Math.max(800, rawTrueTdee)));
  return {
    trueTdeeKcal,
    estimatedVsTrueDeltaKcal: trueTdeeKcal - params.weeklyAverageTdeeKcal,
    avgIntakeInWindowKcal,
    weightTrendKgPerWeek,
  };
};

const buildAdjustmentResolution = ({
  recommendedAdjustmentKcal,
  reasonSuffix,
}: {
  recommendedAdjustmentKcal: number;
  reasonSuffix: string;
}): AdjustmentResolution => ({
  recommendedAdjustmentKcal,
  adjustmentReasonKey: `${REASON_PREFIX}${reasonSuffix}`,
});

const resolveCutAdjustment = (weightTrendKgPerWeek: number): AdjustmentResolution => {
  if (weightTrendKgPerWeek > -0.15) {
    return buildAdjustmentResolution({
      recommendedAdjustmentKcal: -150,
      reasonSuffix: "cutStalled",
    });
  }
  if (weightTrendKgPerWeek < -0.95) {
    return buildAdjustmentResolution({
      recommendedAdjustmentKcal: 150,
      reasonSuffix: "cutTooFast",
    });
  }
  return buildAdjustmentResolution({
    recommendedAdjustmentKcal: 0,
    reasonSuffix: "onTrack",
  });
};

const resolveBulkAdjustment = (weightTrendKgPerWeek: number): AdjustmentResolution => {
  if (weightTrendKgPerWeek < 0.1) {
    return buildAdjustmentResolution({
      recommendedAdjustmentKcal: 150,
      reasonSuffix: "bulkStalled",
    });
  }
  if (weightTrendKgPerWeek > 0.55) {
    return buildAdjustmentResolution({
      recommendedAdjustmentKcal: -150,
      reasonSuffix: "bulkTooFast",
    });
  }
  return buildAdjustmentResolution({
    recommendedAdjustmentKcal: 0,
    reasonSuffix: "onTrack",
  });
};

const resolveMaintainAdjustment = (weightTrendKgPerWeek: number): AdjustmentResolution => {
  if (weightTrendKgPerWeek > 0.2) {
    return buildAdjustmentResolution({
      recommendedAdjustmentKcal: -125,
      reasonSuffix: "maintainGain",
    });
  }
  if (weightTrendKgPerWeek < -0.2) {
    return buildAdjustmentResolution({
      recommendedAdjustmentKcal: 125,
      reasonSuffix: "maintainLoss",
    });
  }
  return buildAdjustmentResolution({
    recommendedAdjustmentKcal: 0,
    reasonSuffix: "onTrack",
  });
};

const resolveGoalAdjustment = ({
  goal,
  weightTrendKgPerWeek,
}: {
  goal: CorePhysiologyProfile["goal"];
  weightTrendKgPerWeek: number;
}): AdjustmentResolution => {
  if (goal === "cut") return resolveCutAdjustment(weightTrendKgPerWeek);
  if (goal === "bulk") return resolveBulkAdjustment(weightTrendKgPerWeek);
  return resolveMaintainAdjustment(weightTrendKgPerWeek);
};

const buildOnTrackResolution = (): AdjustmentResolution => ({
  recommendedAdjustmentKcal: 0,
  adjustmentReasonKey: `${REASON_PREFIX}onTrack`,
});

const applyAdjustmentSafetyFloor = ({
  resolution,
  macros,
  isNoDeficitStatus,
}: {
  resolution: AdjustmentResolution;
  macros: MacrosAndFiberResult;
  isNoDeficitStatus: boolean;
}): AdjustmentResolution => {
  if (resolution.recommendedAdjustmentKcal >= 0) return resolution;
  if (isNoDeficitStatus) return buildOnTrackResolution();
  const projectedCalories =
    macros.weeklyAverageTargetKcal + resolution.recommendedAdjustmentKcal;
  if (projectedCalories >= macros.minSafeCalories) return resolution;
  const clamped = Math.min(
    0,
    macros.minSafeCalories - macros.weeklyAverageTargetKcal,
  );
  if (clamped === 0) return buildOnTrackResolution();
  return { ...resolution, recommendedAdjustmentKcal: clamped };
};

const isRestrictedPhysiologicalStatus = (
  status: CorePhysiologyProfile["physiologicalStatus"],
): boolean => {
  if (status === "pregnant") return true;
  if (status === "lactating") return true;
  return status === "postpartum";
};

const resolveSafeProfileAge = (age: number): number => {
  if (Number.isFinite(age) && age > 0) return age;
  return 28;
};

const isRestrictedDeficitProfile = (profile: CorePhysiologyProfile): boolean => {
  if (isRestrictedPhysiologicalStatus(profile.physiologicalStatus)) return true;
  return resolveSafeProfileAge(profile.age) < 18;
};

const isTrueTdeeReady = ({
  windowInfo,
  stability,
}: {
  windowInfo: CalibrationWindowAnalysis;
  stability: StabilityCheckResult;
}): boolean => {
  if (windowInfo.totalSpanDays < 14) return false;
  if (windowInfo.analyzableWindow.length < 7) return false;
  if (windowInfo.windowSpanDays < 7) return false;
  return stability.isStable;
};

const isEstimateAdjustable = (
  estimate: TdeeWindowEstimate,
  trueTdeeReady: boolean,
): boolean => {
  if (!trueTdeeReady) return false;
  if (estimate.trueTdeeKcal === null) return false;
  return estimate.weightTrendKgPerWeek !== null;
};

const buildInactiveAdjustment = ({
  stability,
  sortedCount,
}: {
  stability: StabilityCheckResult;
  sortedCount: number;
}): AdjustmentResolution => {
  const reasonKey =
    !stability.isStable && sortedCount > 0
      ? `${REASON_PREFIX}stabilizeFirst`
      : `${REASON_PREFIX}waitStable`;
  return { recommendedAdjustmentKcal: 0, adjustmentReasonKey: reasonKey };
};

const resolveRawAdjustment = ({
  trueTdeeReady,
  estimate,
  profile,
  stability,
  sortedCount,
}: {
  trueTdeeReady: boolean;
  estimate: TdeeWindowEstimate;
  profile: CorePhysiologyProfile;
  stability: StabilityCheckResult;
  sortedCount: number;
}): AdjustmentResolution => {
  if (!isEstimateAdjustable(estimate, trueTdeeReady)) {
    return buildInactiveAdjustment({ stability, sortedCount });
  }
  return resolveGoalAdjustment({
    goal: profile.goal,
    weightTrendKgPerWeek: estimate.weightTrendKgPerWeek!,
  });
};

const resolveReviewDate = ({
  calibration,
  referenceNowIso,
}: {
  calibration: CalibrationSettings;
  referenceNowIso: string;
}): string =>
  calibration.lastComprehensiveReviewDate ||
  calibration.programStartDate ||
  referenceNowIso;

const isDietBreakRecommended = ({
  isNoDeficitStatus,
  profile,
  calibration,
}: {
  isNoDeficitStatus: boolean;
  profile: CorePhysiologyProfile;
  calibration: CalibrationSettings;
}): boolean => {
  if (isNoDeficitStatus) return false;
  if (profile.goal !== "cut") return false;
  return calibration.weeksInDeficit >= 8;
};

const analyzeCalibrationWindow = ({
  checkIns,
  calibration,
  refNowMs,
}: {
  checkIns: CalibrationCheckIn[];
  calibration: CalibrationSettings;
  refNowMs: number;
}): {
  windowInfo: CalibrationWindowAnalysis;
  stability: StabilityCheckResult;
} => {
  const windowInfo = extractAnalyzableWindow(checkIns, calibration, refNowMs);
  const stability = evaluateDataStability(
    windowInfo.sorted,
    windowInfo.analyzableWindow,
  );
  return { windowInfo, stability };
};

const resolveCalibrationAdjustment = ({
  profile,
  energy,
  macros,
  windowInfo,
  stability,
  refNowMs,
}: {
  profile: CorePhysiologyProfile;
  energy: EnergyExpenditureResult;
  macros: MacrosAndFiberResult;
  windowInfo: CalibrationWindowAnalysis;
  stability: StabilityCheckResult;
  refNowMs: number;
}): {
  trueTdeeReady: boolean;
  estimate: TdeeWindowEstimate;
  finalAdjustment: AdjustmentResolution;
  isNoDeficitStatus: boolean;
} => {
  const trueTdeeReady = isTrueTdeeReady({ windowInfo, stability });
  const estimate = computeWindowTdeeEstimate({
    analyzableWindow: windowInfo.analyzableWindow,
    windowSpanDays: windowInfo.windowSpanDays,
    weeklyAverageTdeeKcal: energy.weeklyAverageTdeeKcal,
    trueTdeeReady,
    refNowMs,
  });
  const rawResolution = resolveRawAdjustment({
    trueTdeeReady,
    estimate,
    profile,
    stability,
    sortedCount: windowInfo.sorted.length,
  });
  const isNoDeficitStatus = isRestrictedDeficitProfile(profile);
  const finalAdjustment = applyAdjustmentSafetyFloor({
    resolution: rawResolution,
    macros,
    isNoDeficitStatus,
  });
  return { trueTdeeReady, estimate, finalAdjustment, isNoDeficitStatus };
};

const buildCalibrationResult = ({
  stability,
  windowInfo,
  trueTdeeReady,
  estimate,
  finalAdjustment,
  weeksSinceLastReview,
  dietBreakRecommended,
}: {
  stability: StabilityCheckResult;
  windowInfo: CalibrationWindowAnalysis;
  trueTdeeReady: boolean;
  estimate: TdeeWindowEstimate;
  finalAdjustment: AdjustmentResolution;
  weeksSinceLastReview: number;
  dietBreakRecommended: boolean;
}): CalibrationResult => ({
  stability,
  totalTrackedDays: windowInfo.sorted.length,
  excludedShiftDays: windowInfo.excludedShiftDays,
  analyzableDays: windowInfo.analyzableWindow.length,
  trueTdeeReady,
  trueTdeeKcal: estimate.trueTdeeKcal,
  estimatedVsTrueDeltaKcal: estimate.estimatedVsTrueDeltaKcal,
  avgIntakeInWindowKcal: estimate.avgIntakeInWindowKcal,
  weightTrendKgPerWeek: estimate.weightTrendKgPerWeek,
  recommendedAdjustmentKcal: finalAdjustment.recommendedAdjustmentKcal,
  adjustmentReasonKey: finalAdjustment.adjustmentReasonKey,
  recalibrationIntervalWeeks: "2-3",
  comprehensiveReviewDue: weeksSinceLastReview >= 4,
  weeksSinceLastReview,
  dietBreakRecommended,
});

const computeCalibrationFromArgs = (args: {
  profile: CorePhysiologyProfile;
  energy: EnergyExpenditureResult;
  macros: MacrosAndFiberResult;
  checkIns: CalibrationCheckIn[];
  calibration: CalibrationSettings;
  referenceNowIso: string;
}): CalibrationResult => {
  const {
    profile,
    energy,
    macros,
    checkIns,
    calibration,
    referenceNowIso,
  } = args;
  const refNowMs = parseIsoDayMs(referenceNowIso);
  const { windowInfo, stability } = analyzeCalibrationWindow({
    checkIns,
    calibration,
    refNowMs,
  });
  const { trueTdeeReady, estimate, finalAdjustment, isNoDeficitStatus } =
    resolveCalibrationAdjustment({
      profile,
      energy,
      macros,
      windowInfo,
      stability,
      refNowMs,
    });
  const lastReviewMs = parseIsoDayMs(
    resolveReviewDate({ calibration, referenceNowIso }),
    refNowMs,
  );
  const weeksSinceLastReview = diffCalendarWeeksFloor(lastReviewMs, refNowMs);
  return buildCalibrationResult({
    stability,
    windowInfo,
    trueTdeeReady,
    estimate,
    finalAdjustment,
    weeksSinceLastReview,
    dietBreakRecommended: isDietBreakRecommended({
      isNoDeficitStatus,
      profile,
      calibration,
    }),
  });
};

export const computeCalibration = (
  ...args: [
    profile: CorePhysiologyProfile,
    energy: EnergyExpenditureResult,
    macros: MacrosAndFiberResult,
    checkIns: CalibrationCheckIn[],
    calibration: CalibrationSettings,
    referenceNowIso?: string,
  ]
): CalibrationResult => {
  const [
    profile,
    energy,
    macros,
    checkIns,
    calibration,
    referenceNowIso = formatLocalIsoDate(),
  ] = args;
  return computeCalibrationFromArgs({
    profile,
    energy,
    macros,
    checkIns,
    calibration,
    referenceNowIso,
  });
};
