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
import { DAYS_OF_WEEK } from "./energyExpenditure";
import { formatLocalIsoDate } from "./semanticParser";

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const KCAL_PER_KG_TISSUE = 7700;

const getLocalTodayMidnightMs = (): number => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
};

const parseIsoDayMs = (
  isoDate: string,
  fallbackMs: number = getLocalTodayMidnightMs(),
): number => {
  const clean = typeof isoDate === "string" ? isoDate.slice(0, 10) : "";
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const localMs = new Date(year, month - 1, day).getTime();
    if (Number.isFinite(localMs)) return localMs;
  }
  const parsed = Date.parse(clean);
  if (Number.isFinite(parsed)) {
    const d = new Date(parsed);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  }
  return fallbackMs;
};

const roundTo = (value: number, decimals = 2): number => {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
};

const computeWeightSlopeKgPerDay = (
  entries: { dayOffset: number; weightKg: number }[],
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
  if (denominator <= 0) return 0;
  return numerator / denominator;
};

export interface WeeklyScheduleStateSummary {
  adherenceCounts: {
    as_planned: number;
    adjusted: number;
    missed: number;
  };
  tagCounts: Partial<Record<DailyStateTag, number>>;
  notesDaysCount: number;
}

export const summarizeWeeklyScheduleState = (
  weeklySchedule: Record<DayOfWeek, DayScheduleEntry>,
): WeeklyScheduleStateSummary => {
  const adherenceCounts = { as_planned: 0, adjusted: 0, missed: 0 };
  const tagCounts: Partial<Record<DailyStateTag, number>> = {};
  let notesDaysCount = 0;

  for (const day of DAYS_OF_WEEK) {
    const log = weeklySchedule[day]?.executionLog;
    if (!log) continue;
    adherenceCounts[log.adherenceStatus] += 1;
    for (const tag of log.stateTags ?? []) {
      tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
    }
    if (
      Boolean(log.adjustmentNotes?.trim()) ||
      Boolean(log.headachesOrSymptoms?.trim()) ||
      Boolean(log.caffeineTiming?.trim()) ||
      Boolean(log.mealTimingNotes?.trim()) ||
      typeof log.sleepHours === "number" ||
      typeof log.energyLevel === "number"
    ) {
      notesDaysCount += 1;
    }
  }

  return { adherenceCounts, tagCounts, notesDaysCount };
};

export const evaluateDataStability = (
  checkIns: CalibrationCheckIn[],
  analyzableEntries: CalibrationCheckIn[],
): StabilityCheckResult => {
  const source = analyzableEntries.length > 0 ? analyzableEntries : checkIns;
  const count = source.length;

  const avgAdherence =
    count > 0
      ? source.reduce((sum, e) => sum + e.adherencePct, 0) / count
      : 0;
  const fastedRatio =
    count > 0
      ? source.filter((e) => e.fastedMorningWeighIn).length / count
      : 0;
  const hydrationRatio =
    count > 0
      ? source.filter((e) => e.hydrationConsistent).length / count
      : 0;

  // Sleep hours are optional in check-ins: evaluate average only across entries where logged
  const sleepEntries = source.filter(
    (e): e is CalibrationCheckIn & { sleepHours: number } =>
      typeof e.sleepHours === "number" && Number.isFinite(e.sleepHours) && e.sleepHours > 0,
  );
  const avgSleep =
    sleepEntries.length > 0
      ? sleepEntries.reduce((sum, e) => sum + e.sleepHours, 0) /
        sleepEntries.length
      : null;

  const symptomFreeRatio =
    count > 0
      ? source.filter((e) => !e.hasSymptomsOrDisruption).length / count
      : 0;
  const waistCount = checkIns.filter(
    (e) => typeof e.waistCm === "number" && e.waistCm > 0,
  ).length;

  const checks = {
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

  const blockerKeys: string[] = [];
  if (!checks.sufficientDays)
    blockerKeys.push("nutritionSystem.calibration.blockers.insufficientDays");
  if (!checks.adherenceOk)
    blockerKeys.push("nutritionSystem.calibration.blockers.lowAdherence");
  if (!checks.weighInConditionsOk)
    blockerKeys.push("nutritionSystem.calibration.blockers.weighInConditions");
  if (!checks.hydrationConsistent)
    blockerKeys.push("nutritionSystem.calibration.blockers.hydration");
  if (!checks.sleepAndStateOk)
    blockerKeys.push("nutritionSystem.calibration.blockers.sleepState");
  if (!checks.waistTracked)
    blockerKeys.push("nutritionSystem.calibration.blockers.waistMissing");

  const passedCount = Object.values(checks).filter(Boolean).length;
  const score = Math.round((passedCount / 6) * 100);

  return {
    isStable:
      checks.sufficientDays &&
      checks.adherenceOk &&
      checks.weighInConditionsOk &&
      checks.hydrationConsistent &&
      checks.sleepAndStateOk,
    score,
    checks,
    blockerKeys,
  };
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
  const sorted = [...checkIns].sort(
    (a, b) => parseIsoDayMs(a.date, refNowMs) - parseIsoDayMs(b.date, refNowMs),
  );

  const firstDayMs =
    sorted.length > 0
      ? parseIsoDayMs(sorted[0].date, refNowMs)
      : parseIsoDayMs(calibration.programStartDate || referenceNowIso, refNowMs);
  const lastDayMs =
    sorted.length > 0 ? parseIsoDayMs(sorted[sorted.length - 1].date) : firstDayMs;
  const totalSpanDays =
    sorted.length > 0
      ? Math.max(1, Math.round((lastDayMs - firstDayMs) / MS_PER_DAY) + 1)
      : 0;

  const shiftCutoffDays = 6;
  const afterShift = sorted.filter((entry) => {
    const dayOffset = Math.round(
      (parseIsoDayMs(entry.date) - firstDayMs) / MS_PER_DAY,
    );
    return dayOffset >= shiftCutoffDays;
  });

  const latestPostShiftMs =
    afterShift.length > 0
      ? parseIsoDayMs(afterShift[afterShift.length - 1].date)
      : firstDayMs;
  const analyzableWindow = afterShift.filter((entry) => {
    const daysFromLatest = Math.round(
      (latestPostShiftMs - parseIsoDayMs(entry.date)) / MS_PER_DAY,
    );
    return daysFromLatest <= 21;
  });

  const excludedShiftDays = sorted.length - afterShift.length;
  const stability = evaluateDataStability(sorted, analyzableWindow);

  const windowSpanDays =
    analyzableWindow.length >= 2
      ? Math.round(
          (parseIsoDayMs(analyzableWindow[analyzableWindow.length - 1].date) -
            parseIsoDayMs(analyzableWindow[0].date)) /
            MS_PER_DAY,
        )
      : 0;

  const trueTdeeReady =
    totalSpanDays >= 14 &&
    analyzableWindow.length >= 7 &&
    windowSpanDays >= 7 &&
    stability.isStable;

  let trueTdeeKcal: number | null = null;
  let estimatedVsTrueDeltaKcal: number | null = null;
  let avgIntakeInWindowKcal: number | null = null;
  let weightTrendKgPerWeek: number | null = null;

  if (analyzableWindow.length >= 2 && windowSpanDays >= 7) {
    const windowStartMs = parseIsoDayMs(analyzableWindow[0].date);
    const points = analyzableWindow.map((entry) => ({
      dayOffset: (parseIsoDayMs(entry.date) - windowStartMs) / MS_PER_DAY,
      weightKg: entry.morningWeightKg,
    }));

    const slopeKgPerDay = computeWeightSlopeKgPerDay(points);
    weightTrendKgPerWeek = roundTo(slopeKgPerDay * 7, 2);

    avgIntakeInWindowKcal = Math.round(
      analyzableWindow.reduce((sum, e) => sum + e.caloriesLogged, 0) /
        analyzableWindow.length,
    );

    if (trueTdeeReady) {
      const rawTrueTdee =
        avgIntakeInWindowKcal - slopeKgPerDay * KCAL_PER_KG_TISSUE;
      trueTdeeKcal = Math.round(Math.min(6500, Math.max(800, rawTrueTdee)));
      estimatedVsTrueDeltaKcal = trueTdeeKcal - energy.weeklyAverageTdeeKcal;
    }
  }

  let recommendedAdjustmentKcal = 0;
  let adjustmentReasonKey = "nutritionSystem.calibration.reasons.waitStable";

  if (trueTdeeReady && trueTdeeKcal !== null && weightTrendKgPerWeek !== null) {
    if (profile.goal === "cut") {
      if (weightTrendKgPerWeek > -0.15) {
        recommendedAdjustmentKcal = -150;
        adjustmentReasonKey = "nutritionSystem.calibration.reasons.cutStalled";
      } else if (weightTrendKgPerWeek < -0.95) {
        recommendedAdjustmentKcal = 150;
        adjustmentReasonKey = "nutritionSystem.calibration.reasons.cutTooFast";
      } else {
        adjustmentReasonKey = "nutritionSystem.calibration.reasons.onTrack";
      }
    } else if (profile.goal === "bulk") {
      if (weightTrendKgPerWeek < 0.1) {
        recommendedAdjustmentKcal = 150;
        adjustmentReasonKey = "nutritionSystem.calibration.reasons.bulkStalled";
      } else if (weightTrendKgPerWeek > 0.55) {
        recommendedAdjustmentKcal = -150;
        adjustmentReasonKey = "nutritionSystem.calibration.reasons.bulkTooFast";
      } else {
        adjustmentReasonKey = "nutritionSystem.calibration.reasons.onTrack";
      }
    } else {
      if (weightTrendKgPerWeek > 0.2) {
        recommendedAdjustmentKcal = -125;
        adjustmentReasonKey =
          "nutritionSystem.calibration.reasons.maintainGain";
      } else if (weightTrendKgPerWeek < -0.2) {
        recommendedAdjustmentKcal = 125;
        adjustmentReasonKey =
          "nutritionSystem.calibration.reasons.maintainLoss";
      } else {
        adjustmentReasonKey = "nutritionSystem.calibration.reasons.onTrack";
      }
    }
  } else if (!stability.isStable && sorted.length > 0) {
    adjustmentReasonKey = "nutritionSystem.calibration.reasons.stabilizeFirst";
  }

  const safeAge =
    Number.isFinite(profile.age) && profile.age > 0 ? profile.age : 28;
  const isNoDeficitStatus =
    profile.physiologicalStatus === "pregnant" ||
    profile.physiologicalStatus === "lactating" ||
    profile.physiologicalStatus === "postpartum" ||
    safeAge < 18;
  if (recommendedAdjustmentKcal < 0) {
    if (isNoDeficitStatus) {
      recommendedAdjustmentKcal = 0;
      adjustmentReasonKey = "nutritionSystem.calibration.reasons.onTrack";
    } else if (
      macros.weeklyAverageTargetKcal + recommendedAdjustmentKcal <
      macros.minSafeCalories
    ) {
      recommendedAdjustmentKcal = Math.min(
        0,
        macros.minSafeCalories - macros.weeklyAverageTargetKcal,
      );
      if (recommendedAdjustmentKcal === 0) {
        adjustmentReasonKey = "nutritionSystem.calibration.reasons.onTrack";
      }
    }
  }

  const lastReviewMs = parseIsoDayMs(
    calibration.lastComprehensiveReviewDate ||
      calibration.programStartDate ||
      referenceNowIso,
    refNowMs,
  );
  const nowMs = refNowMs;
  const weeksSinceLastReview = Math.max(
    0,
    Math.floor((nowMs - lastReviewMs) / (MS_PER_DAY * 7)),
  );
  const comprehensiveReviewDue = weeksSinceLastReview >= 4;
  const dietBreakRecommended =
    !isNoDeficitStatus &&
    profile.goal === "cut" &&
    calibration.weeksInDeficit >= 8;

  return {
    stability,
    totalTrackedDays: sorted.length,
    excludedShiftDays,
    analyzableDays: analyzableWindow.length,
    trueTdeeReady,
    trueTdeeKcal,
    estimatedVsTrueDeltaKcal,
    avgIntakeInWindowKcal,
    weightTrendKgPerWeek,
    recommendedAdjustmentKcal,
    adjustmentReasonKey,
    recalibrationIntervalWeeks: "2-3",
    comprehensiveReviewDue,
    weeksSinceLastReview,
    dietBreakRecommended,
  };
};
