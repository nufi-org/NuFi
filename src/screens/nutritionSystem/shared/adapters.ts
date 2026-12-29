import type {
  BodyCompositionResult,
  DayEnergyBreakdown,
  DayMacroAllocation,
  DayOfWeek,
  DailyExecutionStateLog,
  DayScheduleEntry,
  NutritionAuditReason,
  RecommendedTierSummary,
} from "@/src/types/nutritionSystem";
import { DAYS_OF_WEEK } from "@/src/utils/nutritionSystem";

const VALID_DAYS = new Set<string>(DAYS_OF_WEEK);

const resolveDefault = <T,>(value: T | null | undefined, fallback: T): T =>
  value ?? fallback;

export function safeFiniteNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function safeNullableFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function safeString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

export function isDayOfWeek(value: unknown): value is DayOfWeek {
  return typeof value === "string" && VALID_DAYS.has(value);
}

export function normalizePendingConflicts(
  auditLog: readonly NutritionAuditReason[] | null | undefined,
): NutritionAuditReason[] {
  if (!Array.isArray(auditLog)) return [];
  return auditLog.filter(
    (entry): entry is NutritionAuditReason =>
      Boolean(entry) &&
      entry.status === "needs_confirmation" &&
      typeof entry.messageKey === "string",
  );
}

export function normalizeDayEnergy(
  energy: Partial<DayEnergyBreakdown> | null | undefined,
): Pick<
  DayEnergyBreakdown,
  "relativeWeight" | "adherenceMultiplier" | "totalDayTdeeKcal"
> {
  return {
    relativeWeight: safeFiniteNumber(energy?.relativeWeight, 1),
    adherenceMultiplier: safeFiniteNumber(energy?.adherenceMultiplier, 1),
    totalDayTdeeKcal: safeFiniteNumber(energy?.totalDayTdeeKcal, 0),
  };
}

export function normalizeDayMacros(
  macros: Partial<DayMacroAllocation> | null | undefined,
): Pick<DayMacroAllocation, "targetKcal" | "carbsGrams"> {
  return {
    targetKcal: safeFiniteNumber(macros?.targetKcal, 0),
    carbsGrams: safeFiniteNumber(macros?.carbsGrams, 0),
  };
}

const EMPTY_EXECUTION_LOG: DailyExecutionStateLog = {
  adherenceStatus: "as_planned",
  adjustmentNotes: "",
  stateTags: [],
  sleepHours: 0,
  sleepQuality: 3,
  wakeFeeling: "neutral",
  energyLevel: 3,
  mealsCompleted: 0,
  headachesOrSymptoms: "",
  overallDayQuality: 3,
  caffeineTiming: "",
  mealTimingNotes: "",
  menstrualCyclePhase: "not_applicable",
  usualBedtime: null,
};

const normalizeExecutionLog = ({
  executionLog,
}: {
  executionLog: Partial<DailyExecutionStateLog> | null | undefined;
}): DailyExecutionStateLog => {
  const exec = executionLog ?? EMPTY_EXECUTION_LOG;
  const usualBedtime =
    typeof exec.usualBedtime === "string" ? exec.usualBedtime : null;
  const stateTags = Array.isArray(exec.stateTags) ? exec.stateTags : [];
  return {
    adherenceStatus: resolveDefault(exec.adherenceStatus, "as_planned"),
    adjustmentNotes: safeString(exec.adjustmentNotes),
    stateTags,
    sleepHours: resolveDefault(safeNullableFiniteNumber(exec.sleepHours), 0),
    sleepQuality: resolveDefault(exec.sleepQuality, 3),
    wakeFeeling: resolveDefault(exec.wakeFeeling, "neutral"),
    energyLevel: resolveDefault(exec.energyLevel, 3),
    mealsCompleted: resolveDefault(
      safeNullableFiniteNumber(exec.mealsCompleted),
      0,
    ),
    headachesOrSymptoms: safeString(exec.headachesOrSymptoms),
    overallDayQuality: resolveDefault(exec.overallDayQuality, 3),
    caffeineTiming: safeString(exec.caffeineTiming),
    mealTimingNotes: safeString(exec.mealTimingNotes),
    menstrualCyclePhase: resolveDefault(
      exec.menstrualCyclePhase,
      "not_applicable",
    ),
    usualBedtime,
  };
};

export function normalizeDayScheduleEntry(
  entry: Partial<DayScheduleEntry> | null | undefined,
  day: DayOfWeek,
): DayScheduleEntry {
  const source: Partial<DayScheduleEntry> = entry ?? {};
  return {
    day,
    exertionTier: resolveDefault(source.exertionTier, "rest"),
    workMovement: resolveDefault(source.workMovement, "sedentary"),
    nonExerciseSteps: resolveDefault(
      safeNullableFiniteNumber(source.nonExerciseSteps),
      0,
    ),
    mandatoryWalkingMinutes: resolveDefault(
      safeNullableFiniteNumber(source.mandatoryWalkingMinutes),
      0,
    ),
    walkingPace: resolveDefault(source.walkingPace, "easy"),
    hasTraining: Boolean(source.hasTraining),
    sportType: safeString(source.sportType),
    targetMuscles: safeString(source.targetMuscles),
    effortMethod: resolveDefault(source.effortMethod, "controlled_endurance"),
    setsCount: resolveDefault(safeNullableFiniteNumber(source.setsCount), 0),
    trainingDurationMinutes: resolveDefault(
      safeNullableFiniteNumber(source.trainingDurationMinutes),
      0,
    ),
    workoutTiming: resolveDefault(source.workoutTiming, "none"),
    executionLog: normalizeExecutionLog({
      executionLog: source.executionLog,
    }),
  };
}

export function normalizeBodyCompositionView(
  bodyComp: Partial<BodyCompositionResult> | null | undefined,
): Pick<
  BodyCompositionResult,
  | "lbmKg"
  | "fmKg"
  | "waistToHeightRatio"
  | "medicalConsultationRequired"
  | "medicalConsultationReasons"
> {
  return {
    lbmKg: safeFiniteNumber(bodyComp?.lbmKg, 0),
    fmKg: safeFiniteNumber(bodyComp?.fmKg, 0),
    waistToHeightRatio: safeNullableFiniteNumber(bodyComp?.waistToHeightRatio),
    medicalConsultationRequired: Boolean(bodyComp?.medicalConsultationRequired),
    medicalConsultationReasons: Array.isArray(bodyComp?.medicalConsultationReasons)
      ? bodyComp.medicalConsultationReasons
      : [],
  };
}

export function normalizeRecommendedSummaryView(
  summary: Partial<RecommendedTierSummary> | null | undefined,
): RecommendedTierSummary {
  const source = summary ?? {};
  return {
    mifflinBmrKcal: safeFiniteNumber(source.mifflinBmrKcal, 0),
    lbmBmrKcal: safeFiniteNumber(source.lbmBmrKcal, 0),
    lbmEquationUsed: resolveDefault(source.lbmEquationUsed, "katch_mcardle"),
    combinedBmrKcal: safeFiniteNumber(source.combinedBmrKcal, 0),
    workNeatKcal: safeFiniteNumber(source.workNeatKcal, 0),
    exerciseDailyKcal: safeFiniteNumber(source.exerciseDailyKcal, 0),
    tdeeKcal: safeFiniteNumber(source.tdeeKcal, 0),
    goalDeltaKcal: safeFiniteNumber(source.goalDeltaKcal, 0),
    targetCalories: safeFiniteNumber(source.targetCalories, 0),
    estimatedWeeklyWeightChangeKg: safeFiniteNumber(
      source.estimatedWeeklyWeightChangeKg,
      0,
    ),
    proteinGrams: safeFiniteNumber(source.proteinGrams, 0),
    proteinBasis: resolveDefault(source.proteinBasis, "lbm"),
    proteinGramsPerKgBasis: safeFiniteNumber(source.proteinGramsPerKgBasis, 0),
    proteinGramsPerKgWeight: safeFiniteNumber(source.proteinGramsPerKgWeight, 0),
    fatGrams: safeFiniteNumber(source.fatGrams, 0),
    saturatedCapGrams: safeFiniteNumber(source.saturatedCapGrams, 0),
    saturatedTargetGrams: safeFiniteNumber(source.saturatedTargetGrams, 0),
    carbsGrams: safeFiniteNumber(source.carbsGrams, 0),
    fiberGrams: safeFiniteNumber(source.fiberGrams, 0),
    fiberRange: {
      min: safeFiniteNumber(source.fiberRange?.min, 0),
      max: safeFiniteNumber(source.fiberRange?.max, 0),
    },
    recommendedHydrationMl: safeFiniteNumber(source.recommendedHydrationMl, 0),
    bmi: safeFiniteNumber(source.bmi, 0),
    bmiCategoryKey: resolveDefault(source.bmiCategoryKey, "normal"),
    ffmi: safeFiniteNumber(source.ffmi, 0),
    waistRiskKey: resolveDefault(source.waistRiskKey, null),
    dietInsightKey: safeString(
      source.dietInsightKey,
      "nutritionSystem.recommended.dietInsights.typical_mixed",
    ),
    medicalConsultationRequired: Boolean(source.medicalConsultationRequired),
    medicalConsultationReasons: Array.isArray(source.medicalConsultationReasons)
      ? source.medicalConsultationReasons
      : [],
    safetyBoundsApplied: Boolean(source.safetyBoundsApplied),
    coreMicronutrients: Array.isArray(source.coreMicronutrients)
      ? source.coreMicronutrients
      : [],
  };
}
