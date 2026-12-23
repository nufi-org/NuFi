import type {
  ActivityFallbackNotices,
  IntegratedNutritionPlan,
  MicronutrientAnalyzedItem,
  MicronutrientInteractionAlert,
  MicronutrientsAnalysisResult,
  MicronutrientSeverityStatus,
  MicronutrientTarget,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import type {
  AppUsageSignals,
  DailyTrackedNutritionTotals,
} from "../capabilities";
import {
  computeMicronutrientsForLoad,
  MICRONUTRIENT_SCIENTIFIC_SPECS,
} from "../micronutrientsModel";
import {
  resolveMicronutrientDayContext,
  type ResolvedMicronutrientDayContext,
} from "./dayContext";
import {
  buildRollingWindowDates,
  computeMinPlausibleDayCalories,
  computeWeeklyTrend,
  didSupplementNutrientOnDay,
  getFoodNutrientValue,
  getSupplementalNutrientValue,
  hasAnySupplementEntry,
  isDayUnderlogged,
  isValidIsoDate,
  resolveIsoDateOrToday,
  roundTo,
  safeNonNegative,
} from "./primitivesAndWindows";
import { resolveTargetCaloriesMap } from "./sportAndTargets";
import { classifyStatus } from "./statusClassifier";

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

interface WindowLogSummary {
  windowDates: readonly string[];
  logsByDate: ReadonlyMap<string, DailyTrackedNutritionTotals>;
  microWindowLogs: readonly DailyTrackedNutritionTotals[];
  supplementOnlyWindowLogs: readonly DailyTrackedNutritionTotals[];
  loggedDaysCount: number;
  microLoggedDaysCount: number;
  supplementOnlyDaysCount: number;
  unloggedDaysCount: number;
  waterOnlyDaysCount: number;
  macroOnlyDaysCount: number;
  todayLog: DailyTrackedNutritionTotals | undefined;
  todayHasFoodLog: boolean;
  todayHasFoodMicroData: boolean;
  todayHasSupplementData: boolean;
  todayHasMicroData: boolean;
}

const buildWindowLogSummary = (
  windowDates: readonly string[],
  dailyLogs: readonly DailyTrackedNutritionTotals[] | undefined,
  selectedDate: string,
): WindowLogSummary => {
  const logsByDate = new Map<string, DailyTrackedNutritionTotals>();
  for (const log of dailyLogs ?? []) {
    if (log?.date && isValidIsoDate(log.date)) {
      logsByDate.set(log.date, log);
    }
  }

  let loggedDaysCount = 0;
  let microLoggedDaysCount = 0;
  let supplementOnlyDaysCount = 0;
  let unloggedDaysCount = 0;
  let waterOnlyDaysCount = 0;
  let macroOnlyDaysCount = 0;
  const microWindowLogs: DailyTrackedNutritionTotals[] = [];
  const supplementOnlyWindowLogs: DailyTrackedNutritionTotals[] = [];

  for (const date of windowDates) {
    const log = logsByDate.get(date);
    const foodMealsCount = log ? (log.foodMealsCount ?? log.mealsCount) : 0;
    const hasSupplement = hasAnySupplementEntry(log);
    const hasFoodMicros = Boolean(
      log && (log.hasFoodMicronutrientData ?? log.hasMicronutrientData),
    );

    if (!log || foodMealsCount <= 0) {
      unloggedDaysCount += 1;
      if (hasSupplement && log) {
        supplementOnlyDaysCount += 1;
        supplementOnlyWindowLogs.push(log);
      } else if (log && safeNonNegative(log.waterMl) > 0) {
        waterOnlyDaysCount += 1;
      }
      continue;
    }

    loggedDaysCount += 1;
    if (hasFoodMicros) {
      microLoggedDaysCount += 1;
      microWindowLogs.push(log);
    } else {
      macroOnlyDaysCount += 1;
      if (hasSupplement) {
        supplementOnlyWindowLogs.push(log);
      }
    }
  }

  const todayLog = logsByDate.get(selectedDate);
  const todayFoodMealsCount = todayLog
    ? (todayLog.foodMealsCount ?? todayLog.mealsCount)
    : 0;
  const todayHasFoodLog = todayFoodMealsCount > 0;
  const todayHasFoodMicroData = Boolean(
    todayHasFoodLog &&
      (todayLog?.hasFoodMicronutrientData ?? todayLog?.hasMicronutrientData),
  );
  const todayHasSupplementData = hasAnySupplementEntry(todayLog);

  return {
    windowDates,
    logsByDate,
    microWindowLogs,
    supplementOnlyWindowLogs,
    loggedDaysCount,
    microLoggedDaysCount,
    supplementOnlyDaysCount,
    unloggedDaysCount,
    waterOnlyDaysCount,
    macroOnlyDaysCount,
    todayLog,
    todayHasFoodLog,
    todayHasFoodMicroData,
    todayHasSupplementData,
    todayHasMicroData: todayHasFoodMicroData || todayHasSupplementData,
  };
};

interface NutrientWindowAggregates {
  nutrientLoggedDaysCount: number;
  weeklyAverageIntake: number | null;
  weeklyFoodAverageIntake: number | null;
  weeklySupplementalAverage: number;
  weeklyAverageRetinol: number | null;
  loggedZeroDays: number;
  dailyValues: number[];
}

const aggregateNutrientWindow = (
  targetId: string,
  decimals: number,
  summary: WindowLogSummary,
): NutrientWindowAggregates => {
  const nutrientWindowLogs = [
    ...summary.microWindowLogs,
    ...summary.supplementOnlyWindowLogs.filter((dayLog) =>
      didSupplementNutrientOnDay(dayLog, targetId),
    ),
  ];

  let weeklyFoodAverageIntake: number | null = null;
  if (summary.microLoggedDaysCount > 0) {
    const foodTotal = summary.microWindowLogs.reduce(
      (sum, dayLog) => sum + getFoodNutrientValue(dayLog, targetId),
      0,
    );
    weeklyFoodAverageIntake = roundTo(
      foodTotal / summary.microLoggedDaysCount,
      decimals,
    );
  }

  const count = nutrientWindowLogs.length;
  if (count === 0) {
    return {
      nutrientLoggedDaysCount: 0,
      weeklyAverageIntake: null,
      weeklyFoodAverageIntake,
      weeklySupplementalAverage: 0,
      weeklyAverageRetinol: null,
      loggedZeroDays: 0,
      dailyValues: [],
    };
  }

  let total = 0;
  let supTotal = 0;
  let loggedZeroDays = 0;
  let retinolSum = 0;
  let retinolDays = 0;
  const dailyValues: number[] = [];

  for (const dayLog of nutrientWindowLogs) {
    const val = safeNonNegative(dayLog.micronutrientTotals?.[targetId]);
    if (val === 0) loggedZeroDays += 1;
    total += val;
    supTotal += getSupplementalNutrientValue(dayLog, targetId);
    dailyValues.push(val);

    if (targetId === "vitamin_a" && dayLog.hasRetinolAssayData) {
      retinolSum += safeNonNegative(dayLog.preformedRetinolMcg);
      retinolDays += 1;
    }
  }

  return {
    nutrientLoggedDaysCount: count,
    weeklyAverageIntake: roundTo(total / count, decimals),
    weeklyFoodAverageIntake,
    weeklySupplementalAverage: roundTo(supTotal / count, decimals),
    weeklyAverageRetinol:
      targetId === "vitamin_a" && retinolDays > 0
        ? roundTo(retinolSum / retinolDays, decimals)
        : null,
    loggedZeroDays,
    dailyValues,
  };
};

const isIodineDataSparse = (params: {
  targetId: string;
  hasSelectedDayNutrientData: boolean;
  evaluatedIntake: number | null;
  todaySupplementedThis: boolean;
  evaluationMode: "cadence_default" | "selected_day_only";
  summary: WindowLogSummary;
}): boolean => {
  if (
    !params.hasSelectedDayNutrientData ||
    params.targetId !== "iodine" ||
    params.evaluatedIntake !== 0 ||
    params.todaySupplementedThis
  ) {
    return false;
  }
  if (params.evaluationMode === "selected_day_only") {
    return (params.summary.todayLog?.foodsWithMicroDataCount ?? 0) > 0;
  }
  return (
    params.summary.microLoggedDaysCount > 0 &&
    !params.summary.supplementOnlyWindowLogs.some((log) =>
      didSupplementNutrientOnDay(log, "iodine"),
    ) &&
    params.summary.microWindowLogs.some(
      (log) => (log.foodsWithMicroDataCount ?? 0) > 0,
    )
  );
};

const evaluateNutrientTarget = (
  target: MicronutrientTarget,
  summary: WindowLogSummary,
  evaluationMode: "cadence_default" | "selected_day_only",
): MicronutrientAnalyzedItem => {
  const spec = MICRONUTRIENT_SCIENTIFIC_SPECS[target.id];
  const cadence = target.cadence ?? spec?.cadence ?? "weekly_averaged";
  const ulScope = target.ulScope ?? spec?.ulScope ?? "total";
  const decimals = target.unit === "mg" && target.adjustedTarget < 10 ? 2 : 1;

  const todaySupplementedThis = didSupplementNutrientOnDay(
    summary.todayLog,
    target.id,
  );
  const todayHasNutrientData = summary.todayHasFoodMicroData || todaySupplementedThis;

  const todayIntake = todayHasNutrientData
    ? roundTo(
        safeNonNegative(summary.todayLog?.micronutrientTotals?.[target.id]),
        decimals,
      )
    : null;
  const todayFoodIntake = summary.todayHasFoodMicroData
    ? roundTo(getFoodNutrientValue(summary.todayLog, target.id), decimals)
    : null;
  const todaySupplementalIntake = todayHasNutrientData
    ? roundTo(getSupplementalNutrientValue(summary.todayLog, target.id), decimals)
    : 0;

  const todayRetinol =
    target.id === "vitamin_a" &&
    todayHasNutrientData &&
    summary.todayLog?.hasRetinolAssayData
      ? roundTo(safeNonNegative(summary.todayLog.preformedRetinolMcg), decimals)
      : null;

  const aggregates = aggregateNutrientWindow(target.id, decimals, summary);
  const hasSelectedDayNutrientData = todayIntake !== null;
  const useWeeklyPrimary =
    evaluationMode !== "selected_day_only" &&
    hasSelectedDayNutrientData &&
    cadence === "weekly_averaged" &&
    aggregates.nutrientLoggedDaysCount >= 2;

  const evaluatedIntake = !hasSelectedDayNutrientData
    ? null
    : useWeeklyPrimary
      ? aggregates.weeklyAverageIntake
      : todayIntake;
  const evaluatedFoodIntake = !hasSelectedDayNutrientData
    ? null
    : useWeeklyPrimary
      ? aggregates.weeklyFoodAverageIntake
      : todayFoodIntake;
  const evaluatedSupplementalIntake = !hasSelectedDayNutrientData
    ? 0
    : useWeeklyPrimary
      ? aggregates.weeklySupplementalAverage
      : todaySupplementalIntake;
  const evaluatedPreformedRetinol =
    target.id === "vitamin_a" && hasSelectedDayNutrientData
      ? useWeeklyPrimary
        ? aggregates.weeklyAverageRetinol
        : todayRetinol
      : null;

  const isIodineSparse = isIodineDataSparse({
    targetId: target.id,
    hasSelectedDayNutrientData,
    evaluatedIntake,
    todaySupplementedThis,
    evaluationMode,
    summary,
  });

  const { status, guidanceKey } = classifyStatus({
    target,
    evaluatedIntake,
    evaluatedSupplemental: evaluatedSupplementalIntake,
    evaluatedPreformedRetinol,
    isIodineSparse,
  });

  const delta =
    evaluatedIntake !== null
      ? roundTo(evaluatedIntake - target.adjustedTarget, decimals)
      : null;
  const deltaPct =
    delta !== null && target.adjustedTarget > 0
      ? Math.round((delta / target.adjustedTarget) * 100)
      : null;

  return {
    id: target.id,
    kind: target.kind,
    category: target.category,
    nameKey: target.nameKey,
    unit: target.unit,
    driType: target.driType,
    cadence,
    baseDri: target.baseDri,
    ear: target.ear ?? null,
    personalizedTarget: target.adjustedTarget,
    ul: target.ul,
    ulScope,
    todayIntake,
    todayFoodIntake,
    todaySupplementalIntake,
    weeklyAverageIntake: aggregates.weeklyAverageIntake,
    weeklyFoodAverageIntake: aggregates.weeklyFoodAverageIntake,
    weeklySupplementalAverage: aggregates.weeklySupplementalAverage,
    evaluatedIntake,
    evaluatedFoodIntake,
    evaluatedSupplementalIntake,
    delta,
    deltaPct,
    status,
    trendDirection: computeWeeklyTrend(aggregates.dailyValues),
    loggedDaysCount: aggregates.nutrientLoggedDaysCount,
    loggedZeroDays: aggregates.loggedZeroDays,
    unloggedDaysCount: summary.unloggedDaysCount,
    foodSourcesKey:
      spec?.foodSourcesKey ?? "nutritionSystem.micros.hub.sources.general",
    guidanceKey,
    exertionUpliftNoteKey: target.exertionUpliftNoteKey,
    bioavailabilityNoteKey: target.bioavailabilityNoteKey,
    nonExertionalNoticeKey: target.nonExertionalNoticeKey,
    isIodineSparse,
    targetShiftReasonKey: target.targetShiftReasonKey,
    targetShiftParams: target.targetShiftParams,
    isShiftedFromBaseline: target.isShiftedFromBaseline,
    shiftDelta: target.shiftDelta,
    shiftPercent: target.shiftPercent,
  };
};

const isLowStatus = (status: MicronutrientSeverityStatus): boolean =>
  status === "attention_low" || status === "critical_low";

const detectNutrientInteractions = (params: {
  items: readonly MicronutrientAnalyzedItem[];
  summary: WindowLogSummary;
  evaluationMode: "cadence_default" | "selected_day_only";
  plantIronBioavailabilityActive: boolean;
  menstrualPhaseActive: boolean;
  sunExposure: NutritionSystemState["profile"]["sunExposure"];
  veganOverride: boolean;
}): MicronutrientInteractionAlert[] => {
  if (!params.summary.todayHasMicroData) return [];

  const activeLogs =
    params.evaluationMode === "selected_day_only"
      ? params.summary.todayLog
        ? [params.summary.todayLog]
        : []
      : [
          ...params.summary.microWindowLogs,
          ...params.summary.supplementOnlyWindowLogs,
        ];

  const hasCoLoggedPair = (idA: string, idB: string): boolean =>
    activeLogs.some(
      (dayLog) =>
        Boolean(
          dayLog.coLoggedNutrientPairs?.[`${idA}_${idB}`] ||
            dayLog.coLoggedNutrientPairs?.[`${idB}_${idA}`],
        ) ||
        (safeNonNegative(dayLog.micronutrientTotals?.[idA]) > 0 &&
          safeNonNegative(dayLog.micronutrientTotals?.[idB]) > 0),
    );
  const hasIronWithCaffeine = activeLogs.some(
    (dayLog) =>
      safeNonNegative(dayLog.micronutrientTotals?.iron) > 0 &&
      safeNonNegative(dayLog.caffeineMg) >= 150,
  );

  const itemMap = new Map(params.items.map((item) => [item.id, item]));
  const iron = itemMap.get("iron");
  const vitC = itemMap.get("vitamin_c");
  const calcium = itemMap.get("calcium");
  const zinc = itemMap.get("zinc");
  const copper = itemMap.get("copper");
  const vitD = itemMap.get("vitamin_d");
  const b12 = itemMap.get("vitamin_b12");
  const folate = itemMap.get("folate");

  const interactions: MicronutrientInteractionAlert[] = [];
  const prefix = "nutritionSystem.micros.hub.interactions.";

  if (
    iron?.evaluatedIntake !== null &&
    iron !== undefined &&
    vitC?.evaluatedIntake !== null &&
    vitC !== undefined &&
    hasCoLoggedPair("iron", "vitamin_c") &&
    (params.plantIronBioavailabilityActive ||
      isLowStatus(iron.status) ||
      iron.evaluatedSupplementalIntake > 0)
  ) {
    interactions.push({
      id: "iron_vit_c_enhancer",
      severity: "info",
      titleKey: `${prefix}ironVitCTitle`,
      bodyKey: `${prefix}ironVitCBody`,
      nutrientIds: ["iron", "vitamin_c"],
    });
  }

  const calciumCoLoggedWithIron =
    hasCoLoggedPair("iron", "calcium") &&
    calcium?.evaluatedIntake !== null &&
    calcium !== undefined &&
    (calcium.evaluatedIntake >= 500 || calcium.evaluatedSupplementalIntake > 0);

  if (
    iron?.evaluatedIntake !== null &&
    iron !== undefined &&
    (calciumCoLoggedWithIron || hasIronWithCaffeine) &&
    (isLowStatus(iron.status) ||
      params.menstrualPhaseActive ||
      iron.evaluatedSupplementalIntake > 0 ||
      calciumCoLoggedWithIron)
  ) {
    interactions.push({
      id: "iron_inhibitors_timing",
      severity: "warning",
      titleKey: `${prefix}ironCalciumCaffeineTitle`,
      bodyKey: `${prefix}ironCalciumCaffeineBody`,
      nutrientIds: ["iron", "calcium"],
    });
  }

  if (
    zinc?.evaluatedIntake !== null &&
    zinc !== undefined &&
    copper !== undefined &&
    hasCoLoggedPair("zinc", "copper") &&
    zinc.evaluatedIntake >= 22 &&
    (copper.evaluatedIntake === null ||
      copper.evaluatedIntake < copper.personalizedTarget * 0.9)
  ) {
    interactions.push({
      id: "zinc_copper_antagonism",
      severity: "warning",
      titleKey: `${prefix}zincCopperTitle`,
      bodyKey: `${prefix}zincCopperBody`,
      nutrientIds: ["zinc", "copper"],
    });
  }

  if (
    vitD?.evaluatedIntake !== null &&
    vitD !== undefined &&
    calcium?.evaluatedIntake !== null &&
    calcium !== undefined &&
    hasCoLoggedPair("vitamin_d", "calcium") &&
    (params.sunExposure === "minimal" ||
      isLowStatus(vitD.status) ||
      isLowStatus(calcium.status))
  ) {
    interactions.push({
      id: "vit_d_sun_calcium",
      severity:
        vitD.status === "critical_low" || calcium.status === "critical_low"
          ? "warning"
          : "info",
      titleKey: `${prefix}vitDCalciumTitle`,
      bodyKey: `${prefix}vitDCalciumBody`,
      nutrientIds: ["vitamin_d", "calcium"],
    });
  }

  if (
    b12?.evaluatedIntake !== null &&
    b12 !== undefined &&
    folate?.evaluatedIntake !== null &&
    folate !== undefined &&
    hasCoLoggedPair("vitamin_b12", "folate") &&
    (isLowStatus(b12.status) || params.veganOverride) &&
    folate.evaluatedSupplementalIntake >= folate.personalizedTarget * 0.85
  ) {
    interactions.push({
      id: "b12_folate_masking",
      severity: "warning",
      titleKey: `${prefix}b12FolateTitle`,
      bodyKey: `${prefix}b12FolateBody`,
      nutrientIds: ["vitamin_b12", "folate"],
    });
  }

  return interactions;
};

const computeCompletenessAndMissingKeys = (
  state: NutritionSystemState,
  dayContext: ResolvedMicronutrientDayContext,
  summary: WindowLogSummary,
): { completenessScore: number; missingInputKeys: string[] } => {
  const missingInputKeys: string[] = [];
  let completeness = 0;

  const hasDemographics =
    Number.isFinite(state.profile.age) &&
    state.profile.age > 0 &&
    Number.isFinite(state.profile.weightKg) &&
    state.profile.weightKg > 0 &&
    (state.profile.sex === "male" || state.profile.sex === "female");
  if (hasDemographics) completeness += 25;
  else missingInputKeys.push("demographics");

  if (state.profile.sunExposure && state.profile.foodSources?.dietaryPattern) {
    completeness += 15;
  } else {
    missingInputKeys.push("diet_or_sun");
  }

  if (state.systemTier === "standard") {
    completeness += 10;
    missingInputKeys.push("tier1_activity_precision");
  } else if (state.systemTier === "recommended" || dayContext.hasScheduleSpecifics) {
    completeness += 25;
  } else {
    completeness += 15;
    missingInputKeys.push("tier3_day_schedule_details");
  }

  if (summary.microLoggedDaysCount >= 4) completeness += 35;
  else if (summary.microLoggedDaysCount >= 2) completeness += 25;
  else if (summary.microLoggedDaysCount >= 1) completeness += 15;
  else missingInputKeys.push("food_micro_logs");

  if (summary.macroOnlyDaysCount > 0) missingInputKeys.push("macro_only_days");
  if (state.profile.sex === "female" && state.profile.age < 14) {
    missingInputKeys.push("age_range_clamped");
  }

  const missingFlags: readonly [boolean, string][] = [
    [dayContext.missingInputs.missingSportType, "missing_sport_type"],
    [
      dayContext.missingInputs.missingExerciseIntensity,
      "missing_exercise_intensity",
    ],
    [dayContext.missingInputs.missingWorkLevel, "missing_work_level"],
    [dayContext.missingInputs.tier1StandardMode, "standard_baseline_mode"],
  ];
  for (const [isMissing, key] of missingFlags) {
    if (isMissing) missingInputKeys.push(key);
  }

  return {
    completenessScore: Math.min(100, Math.max(0, completeness)),
    missingInputKeys,
  };
};

const buildActivityFallbackNotices = (
  missingInputs: ResolvedMicronutrientDayContext["missingInputs"],
): ActivityFallbackNotices => ({
  hasMissingActivityInputs:
    missingInputs.missingSportType ||
    missingInputs.missingExerciseIntensity ||
    missingInputs.missingWorkLevel ||
    missingInputs.tier1StandardMode,
  missingSport: missingInputs.missingSportType,
  missingIntensity: missingInputs.missingExerciseIntensity,
  missingWork: missingInputs.missingWorkLevel,
  tier1StandardMode: missingInputs.tier1StandardMode,
});

const tallyStatusCounts = (
  items: readonly MicronutrientAnalyzedItem[],
): Record<MicronutrientSeverityStatus, number> => {
  const counts: Record<MicronutrientSeverityStatus, number> = {
    optimal: 0,
    attention_low: 0,
    attention_high: 0,
    critical_low: 0,
    critical_high: 0,
    no_data: 0,
  };
  for (const item of items) {
    counts[item.status] += 1;
  }
  return counts;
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

  // Stage A: Rolling-window classification & log indexing
  const windowDates = buildRollingWindowDates(selectedDate, 7);
  const summary = buildWindowLogSummary(
    windowDates,
    appSignals.dailyLogs,
    selectedDate,
  );
  const todayWaterMl = Math.round(
    safeNonNegative(summary.todayLog?.waterMl) ||
      (selectedDate === effectiveTodayIso
        ? safeNonNegative(
            appSignals.todayWaterMl ?? state.profile.dailyWaterLoggedMl,
          )
        : 0),
  );

  // Stage B: Food + supplement nutrient merging and per-target evaluation
  const allTargets: readonly MicronutrientTarget[] = [
    ...personalizedMicros.primaryExertion,
    ...personalizedMicros.secondaryReference,
  ];
  const items = allTargets.map((target) =>
    evaluateNutrientTarget(target, summary, evaluationMode),
  );
  const countsByStatus = tallyStatusCounts(items);

  // Stage C: Interactions, completeness, underlogged-window filtering & immutable assembly
  const interactions = detectNutrientInteractions({
    items,
    summary,
    evaluationMode,
    plantIronBioavailabilityActive:
      personalizedMicros.plantIronBioavailabilityActive,
    menstrualPhaseActive: dayContext.menstrualPhaseActive,
    sunExposure: state.profile.sunExposure,
    veganOverride,
  });
  const { completenessScore, missingInputKeys } =
    computeCompletenessAndMissingKeys(state, dayContext, summary);
  const requiresMedicalReview =
    countsByStatus.critical_low > 0 ||
    countsByStatus.critical_high > 0 ||
    state.profile.physiologicalStatus === "medical_condition";

  const targetCaloriesMap =
    dailyTargetCaloriesByDate ?? resolveTargetCaloriesMap(state, plan, windowDates);
  const dailyCalorieTarget = targetCaloriesMap.get(selectedDate) ?? 0;
  const minPlausibleDayCalories =
    computeMinPlausibleDayCalories(dailyCalorieTarget);
  const selectedDayCalories = Math.round(
    safeNonNegative(summary.todayLog?.calories),
  );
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
  };
};
