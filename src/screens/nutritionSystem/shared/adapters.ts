import type {
  BodyCompositionResult,
  DayEnergyBreakdown,
  DayMacroAllocation,
  DayOfWeek,
  DayScheduleEntry,
  NutritionAuditReason,
  RecommendedTierSummary,
} from "@/src/types/nutritionSystem";
import { DAYS_OF_WEEK } from "@/src/utils/nutritionSystem";

const VALID_DAYS = new Set<string>(DAYS_OF_WEEK);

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

export function normalizeDayScheduleEntry(
  entry: Partial<DayScheduleEntry> | null | undefined,
  day: DayOfWeek,
): DayScheduleEntry {
  const exec = entry?.executionLog;
  const safeTags = Array.isArray(exec?.stateTags) ? exec.stateTags : [];
  return {
    day,
    exertionTier: entry?.exertionTier ?? "rest",
    workMovement: entry?.workMovement ?? "sedentary",
    nonExerciseSteps: safeNullableFiniteNumber(entry?.nonExerciseSteps) ?? 0,
    mandatoryWalkingMinutes:
      safeNullableFiniteNumber(entry?.mandatoryWalkingMinutes) ?? 0,
    walkingPace: entry?.walkingPace ?? "easy",
    hasTraining: Boolean(entry?.hasTraining),
    sportType: safeString(entry?.sportType),
    targetMuscles: safeString(entry?.targetMuscles),
    effortMethod: entry?.effortMethod ?? "controlled_endurance",
    setsCount: safeNullableFiniteNumber(entry?.setsCount) ?? 0,
    trainingDurationMinutes:
      safeNullableFiniteNumber(entry?.trainingDurationMinutes) ?? 0,
    workoutTiming: entry?.workoutTiming ?? "none",
    executionLog: {
      adherenceStatus: exec?.adherenceStatus ?? "as_planned",
      adjustmentNotes: safeString(exec?.adjustmentNotes),
      sleepHours: safeNullableFiniteNumber(exec?.sleepHours) ?? 0,
      sleepQuality: exec?.sleepQuality ?? 3,
      wakeFeeling: exec?.wakeFeeling ?? "neutral",
      energyLevel: exec?.energyLevel ?? 3,
      headachesOrSymptoms: safeString(exec?.headachesOrSymptoms),
      caffeineTiming: safeString(exec?.caffeineTiming),
      mealsCompleted: safeNullableFiniteNumber(exec?.mealsCompleted) ?? 0,
      mealTimingNotes: safeString(exec?.mealTimingNotes),
      overallDayQuality: exec?.overallDayQuality ?? 3,
      menstrualCyclePhase: exec?.menstrualCyclePhase ?? "not_applicable",
      usualBedtime: typeof exec?.usualBedtime === "string" ? exec.usualBedtime : null,
      stateTags: safeTags,
    },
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
  return {
    mifflinBmrKcal: safeFiniteNumber(summary?.mifflinBmrKcal, 0),
    lbmBmrKcal: safeFiniteNumber(summary?.lbmBmrKcal, 0),
    lbmEquationUsed: summary?.lbmEquationUsed ?? "katch_mcardle",
    combinedBmrKcal: safeFiniteNumber(summary?.combinedBmrKcal, 0),
    workNeatKcal: safeFiniteNumber(summary?.workNeatKcal, 0),
    exerciseDailyKcal: safeFiniteNumber(summary?.exerciseDailyKcal, 0),
    tdeeKcal: safeFiniteNumber(summary?.tdeeKcal, 0),
    goalDeltaKcal: safeFiniteNumber(summary?.goalDeltaKcal, 0),
    targetCalories: safeFiniteNumber(summary?.targetCalories, 0),
    estimatedWeeklyWeightChangeKg: safeFiniteNumber(
      summary?.estimatedWeeklyWeightChangeKg,
      0,
    ),
    proteinGrams: safeFiniteNumber(summary?.proteinGrams, 0),
    proteinBasis: summary?.proteinBasis ?? "lbm",
    proteinGramsPerKgBasis: safeFiniteNumber(
      summary?.proteinGramsPerKgBasis,
      0,
    ),
    proteinGramsPerKgWeight: safeFiniteNumber(
      summary?.proteinGramsPerKgWeight,
      0,
    ),
    fatGrams: safeFiniteNumber(summary?.fatGrams, 0),
    saturatedCapGrams: safeFiniteNumber(summary?.saturatedCapGrams, 0),
    saturatedTargetGrams: safeFiniteNumber(summary?.saturatedTargetGrams, 0),
    carbsGrams: safeFiniteNumber(summary?.carbsGrams, 0),
    fiberGrams: safeFiniteNumber(summary?.fiberGrams, 0),
    fiberRange: {
      min: safeFiniteNumber(summary?.fiberRange?.min, 0),
      max: safeFiniteNumber(summary?.fiberRange?.max, 0),
    },
    recommendedHydrationMl: safeFiniteNumber(summary?.recommendedHydrationMl, 0),
    bmi: safeFiniteNumber(summary?.bmi, 0),
    bmiCategoryKey: summary?.bmiCategoryKey ?? "normal",
    ffmi: safeFiniteNumber(summary?.ffmi, 0),
    waistRiskKey: summary?.waistRiskKey ?? null,
    dietInsightKey: safeString(
      summary?.dietInsightKey,
      "nutritionSystem.recommended.dietInsights.typical_mixed",
    ),
    medicalConsultationRequired: Boolean(summary?.medicalConsultationRequired),
    medicalConsultationReasons: Array.isArray(summary?.medicalConsultationReasons)
      ? summary.medicalConsultationReasons
      : [],
    safetyBoundsApplied: Boolean(summary?.safetyBoundsApplied),
    coreMicronutrients: Array.isArray(summary?.coreMicronutrients)
      ? summary.coreMicronutrients
      : [],
  };
}
