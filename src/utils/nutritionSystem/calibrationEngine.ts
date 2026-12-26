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
    for (const tag of log.stateTags ?? []) {
      tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
    }
    if (hasExecutionNotes(log)) notesDaysCount += 1;

    let dayHasMedicalCue = false;
    const dayNotes: readonly [
      "adjustmentNotes" | "headachesOrSymptoms" | "caffeineTiming" | "mealTimingNotes",
      string | undefined,
    ][] = [
      ["adjustmentNotes", log.adjustmentNotes],
      ["headachesOrSymptoms", log.headachesOrSymptoms],
      ["caffeineTiming", log.caffeineTiming],
      ["mealTimingNotes", log.mealTimingNotes],
    ];
    for (const [field, text] of dayNotes) {
      if (!text || !text.trim()) continue;
      const parsed = parseNutritionText(text, { field, enabled: semanticEnabled });
      unmappedNotesCount += parsed.unmappedTextCues?.length ?? 0;
      if (
        parsed.signals.some(
          (s) =>
            (s.category === "clinical" ||
              s.category === "medication" ||
              s.category === "symptom_cue") &&
            s.active &&
            s.polarity !== "uncertain",
        )
      ) {
        dayHasMedicalCue = true;
      }
    }
    if (dayHasMedicalCue) medicalCueDaysCount += 1;
  }

  return {
    adherenceCounts,
    tagCounts,
    notesDaysCount,
    ...(unmappedNotesCount > 0 ? { unmappedNotesCount } : {}),
    ...(medicalCueDaysCount > 0 ? { medicalCueDaysCount } : {}),
  };
};

export const summarizeProfileAndScheduleContext = (
  profile: CorePhysiologyProfile,
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
  semanticEnabled = true,
): ProfileAndScheduleReviewContext => {
  const guardCtx = {
    enabled: semanticEnabled,
    activeAllergies: profile.allergies,
    activeReligiousRules: profile.religiousDietaryRules,
    dietaryPattern: profile.foodSources?.dietaryPattern,
  };
  const visualParsed = parseNutritionText(profile.visualAssessmentNotes ?? "", {
    ...guardCtx,
    field: "visualAssessmentNotes",
  });
  const performanceParsed = parseNutritionText(profile.performanceNotes ?? "", {
    ...guardCtx,
    field: "performanceNotes",
  });
  const healthParsed = parseNutritionText(profile.healthConditions ?? "", {
    ...guardCtx,
    field: "healthConditions",
  });
  const medsParsed = parseNutritionText(profile.medications ?? "", {
    ...guardCtx,
    field: "medications",
  });
  const labsParsed = parseNutritionText(profile.labResults ?? "", {
    ...guardCtx,
    field: "labResults",
  });

  const bodyAppearanceCues = visualParsed.signals
    .filter(
      (s) =>
        s.category === "body_appearance" &&
        s.active &&
        s.polarity !== "uncertain",
    )
    .map((s) => s.code);
  const performanceCues = performanceParsed.signals
    .filter(
      (s) =>
        s.category === "performance" && s.active && s.polarity !== "uncertain",
    )
    .map((s) => s.code);
  const medicalCues = [
    ...healthParsed.signals,
    ...medsParsed.signals,
    ...labsParsed.signals,
  ]
    .filter(
      (s) =>
        s.category !== "unclassified_context" &&
        s.active &&
        s.polarity !== "uncertain",
    )
    .map((s) => s.code);
  const unmappedTextCues: UnmappedTextCue[] = [
    ...(visualParsed.unmappedTextCues ?? []),
    ...(performanceParsed.unmappedTextCues ?? []),
    ...(healthParsed.unmappedTextCues ?? []),
    ...(medsParsed.unmappedTextCues ?? []),
    ...(labsParsed.unmappedTextCues ?? []),
  ];

  const scheduleSummary = summarizeWeeklyScheduleState(
    weeklySchedule,
    semanticEnabled,
  );

  return {
    visualAssessmentNotesVerbatim: visualParsed.raw_text,
    performanceNotesVerbatim: performanceParsed.raw_text,
    healthNotesPresent: Boolean(
      profile.healthConditions?.trim() ||
        profile.medications?.trim() ||
        profile.labResults?.trim(),
    ),
    bodyAppearanceCues: [...new Set(bodyAppearanceCues)],
    performanceCues: [...new Set(performanceCues)],
    medicalCues: [...new Set(medicalCues)],
    unmappedTextCues,
    hasUnmappedContext:
      unmappedTextCues.length > 0 || (scheduleSummary.unmappedNotesCount ?? 0) > 0,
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

export const evaluateDataStability = (
  checkIns: CalibrationCheckIn[],
  analyzableEntries: CalibrationCheckIn[],
): StabilityCheckResult => {
  const source = analyzableEntries.length > 0 ? analyzableEntries : checkIns;
  const count = source.length;
  const safeDivisor = Math.max(1, count);

  const avgAdherence =
    count > 0
      ? source.reduce((sum, e) => sum + e.adherencePct, 0) / safeDivisor
      : 0;
  const fastedRatio =
    count > 0
      ? source.filter((e) => e.fastedMorningWeighIn).length / safeDivisor
      : 0;
  const hydrationRatio =
    count > 0
      ? source.filter((e) => e.hydrationConsistent).length / safeDivisor
      : 0;
  const symptomFreeRatio =
    count > 0
      ? source.filter((e) => !e.hasSymptomsOrDisruption).length / safeDivisor
      : 0;
  const avgSleep = computeAverageSleepHours(source);
  const waistCount = checkIns.filter(
    (e) => typeof e.waistCm === "number" && e.waistCm > 0,
  ).length;

  const checks: StabilityCheckResult["checks"] = {
    sufficientDays: analyzableEntries.length >= 7,
    adherenceOk: count > 0 && avgAdherence >= 80,
    weighInConditionsOk: count > 0 && fastedRatio >= 0.7,
    hydrationConsistent: count > 0 && hydrationRatio >= 0.7,
    sleepAndStateOk:
      count > 0 &&
      symptomFreeRatio >= 0.7 &&
      (avgSleep === null || avgSleep >= 6.5),
    waistTracked: waistCount >= 2,
  };

  const blockerKeys = STABILITY_BLOCKERS.filter(([key]) => !checks[key]).map(
    ([, reasonKey]) => reasonKey,
  );
  const passedCount = Object.values(checks).filter(Boolean).length;

  return {
    isStable:
      checks.sufficientDays &&
      checks.adherenceOk &&
      checks.weighInConditionsOk &&
      checks.hydrationConsistent &&
      checks.sleepAndStateOk,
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

const computeWindowTdeeEstimate = (
  analyzableWindow: readonly CalibrationCheckIn[],
  windowSpanDays: number,
  weeklyAverageTdeeKcal: number,
  trueTdeeReady: boolean,
  refNowMs: number,
): TdeeWindowEstimate => {
  if (analyzableWindow.length < 2 || windowSpanDays < 7) {
    return {
      trueTdeeKcal: null,
      estimatedVsTrueDeltaKcal: null,
      avgIntakeInWindowKcal: null,
      weightTrendKgPerWeek: null,
    };
  }

  const windowStartMs = parseIsoDayMs(analyzableWindow[0].date, refNowMs);
  const points = analyzableWindow.map((entry) => ({
    dayOffset: diffCalendarDays(windowStartMs, parseIsoDayMs(entry.date, refNowMs)),
    weightKg: entry.morningWeightKg,
  }));

  const slopeKgPerDay = computeWeightSlopeKgPerDay(points);
  const weightTrendKgPerWeek = roundTo(slopeKgPerDay * 7, 2);
  const avgIntakeInWindowKcal = Math.round(
    analyzableWindow.reduce((sum, e) => sum + e.caloriesLogged, 0) /
      analyzableWindow.length,
  );

  if (!trueTdeeReady) {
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
    estimatedVsTrueDeltaKcal: trueTdeeKcal - weeklyAverageTdeeKcal,
    avgIntakeInWindowKcal,
    weightTrendKgPerWeek,
  };
};

const resolveGoalAdjustment = (
  goal: CorePhysiologyProfile["goal"],
  weightTrendKgPerWeek: number,
): AdjustmentResolution => {
  if (goal === "cut") {
    if (weightTrendKgPerWeek > -0.15) {
      return {
        recommendedAdjustmentKcal: -150,
        adjustmentReasonKey: `${REASON_PREFIX}cutStalled`,
      };
    }
    if (weightTrendKgPerWeek < -0.95) {
      return {
        recommendedAdjustmentKcal: 150,
        adjustmentReasonKey: `${REASON_PREFIX}cutTooFast`,
      };
    }
    return {
      recommendedAdjustmentKcal: 0,
      adjustmentReasonKey: `${REASON_PREFIX}onTrack`,
    };
  }

  if (goal === "bulk") {
    if (weightTrendKgPerWeek < 0.1) {
      return {
        recommendedAdjustmentKcal: 150,
        adjustmentReasonKey: `${REASON_PREFIX}bulkStalled`,
      };
    }
    if (weightTrendKgPerWeek > 0.55) {
      return {
        recommendedAdjustmentKcal: -150,
        adjustmentReasonKey: `${REASON_PREFIX}bulkTooFast`,
      };
    }
    return {
      recommendedAdjustmentKcal: 0,
      adjustmentReasonKey: `${REASON_PREFIX}onTrack`,
    };
  }

  if (weightTrendKgPerWeek > 0.2) {
    return {
      recommendedAdjustmentKcal: -125,
      adjustmentReasonKey: `${REASON_PREFIX}maintainGain`,
    };
  }
  if (weightTrendKgPerWeek < -0.2) {
    return {
      recommendedAdjustmentKcal: 125,
      adjustmentReasonKey: `${REASON_PREFIX}maintainLoss`,
    };
  }
  return {
    recommendedAdjustmentKcal: 0,
    adjustmentReasonKey: `${REASON_PREFIX}onTrack`,
  };
};

const applyAdjustmentSafetyFloor = (
  resolution: AdjustmentResolution,
  macros: MacrosAndFiberResult,
  isNoDeficitStatus: boolean,
): AdjustmentResolution => {
  if (resolution.recommendedAdjustmentKcal >= 0) return resolution;
  if (isNoDeficitStatus) {
    return {
      recommendedAdjustmentKcal: 0,
      adjustmentReasonKey: `${REASON_PREFIX}onTrack`,
    };
  }
  if (
    macros.weeklyAverageTargetKcal + resolution.recommendedAdjustmentKcal >=
    macros.minSafeCalories
  ) {
    return resolution;
  }

  const clamped = Math.min(
    0,
    macros.minSafeCalories - macros.weeklyAverageTargetKcal,
  );
  return {
    recommendedAdjustmentKcal: clamped,
    adjustmentReasonKey:
      clamped === 0 ? `${REASON_PREFIX}onTrack` : resolution.adjustmentReasonKey,
  };
};

const isRestrictedDeficitProfile = (profile: CorePhysiologyProfile): boolean => {
  const safeAge =
    Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 28;
  return (
    profile.physiologicalStatus === "pregnant" ||
    profile.physiologicalStatus === "lactating" ||
    profile.physiologicalStatus === "postpartum" ||
    safeAge < 18
  );
};

export const computeCalibration = (
  profile: CorePhysiologyProfile,
  energy: EnergyExpenditureResult,
  macros: MacrosAndFiberResult,
  checkIns: CalibrationCheckIn[],
  calibration: CalibrationSettings,
  referenceNowIso = formatLocalIsoDate(),
): CalibrationResult => {
  const refNowMs = parseIsoDayMs(referenceNowIso);
  const windowInfo = extractAnalyzableWindow(checkIns, calibration, refNowMs);
  const stability = evaluateDataStability(
    windowInfo.sorted,
    windowInfo.analyzableWindow,
  );

  const trueTdeeReady =
    windowInfo.totalSpanDays >= 14 &&
    windowInfo.analyzableWindow.length >= 7 &&
    windowInfo.windowSpanDays >= 7 &&
    stability.isStable;

  const estimate = computeWindowTdeeEstimate(
    windowInfo.analyzableWindow,
    windowInfo.windowSpanDays,
    energy.weeklyAverageTdeeKcal,
    trueTdeeReady,
    refNowMs,
  );

  const rawResolution: AdjustmentResolution =
    trueTdeeReady &&
    estimate.trueTdeeKcal !== null &&
    estimate.weightTrendKgPerWeek !== null
      ? resolveGoalAdjustment(profile.goal, estimate.weightTrendKgPerWeek)
      : {
          recommendedAdjustmentKcal: 0,
          adjustmentReasonKey:
            !stability.isStable && windowInfo.sorted.length > 0
              ? `${REASON_PREFIX}stabilizeFirst`
              : `${REASON_PREFIX}waitStable`,
        };

  const isNoDeficitStatus = isRestrictedDeficitProfile(profile);
  const finalAdjustment = applyAdjustmentSafetyFloor(
    rawResolution,
    macros,
    isNoDeficitStatus,
  );

  const lastReviewMs = parseIsoDayMs(
    calibration.lastComprehensiveReviewDate ||
      calibration.programStartDate ||
      referenceNowIso,
    refNowMs,
  );
  const weeksSinceLastReview = diffCalendarWeeksFloor(lastReviewMs, refNowMs);

  return {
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
    dietBreakRecommended:
      !isNoDeficitStatus &&
      profile.goal === "cut" &&
      calibration.weeksInDeficit >= 8,
  };
};
