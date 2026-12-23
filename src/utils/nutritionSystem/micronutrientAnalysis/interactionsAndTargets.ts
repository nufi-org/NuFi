import type {
  ActivityFallbackNotices,
  MicronutrientAnalyzedItem,
  MicronutrientInteractionAlert,
  MicronutrientSeverityStatus,
  MicronutrientTarget,
  NutritionSystemState,
} from "@/src/types/nutritionSystem";
import type { DailyTrackedNutritionTotals } from "../capabilities";
import { MICRONUTRIENT_SCIENTIFIC_SPECS } from "../micronutrientsModel";
import type { ResolvedMicronutrientDayContext } from "./dayContext";
import {
  computeWeeklyTrend,
  didSupplementNutrientOnDay,
  getFoodNutrientValue,
  getSupplementalNutrientValue,
  roundTo,
  safeNonNegative,
} from "./primitivesAndWindows";
import { classifyStatus } from "./statusClassifier";
import {
  aggregateNutrientWindow,
  isIodineDataSparse,
  type WindowLogSummary,
} from "./windowAggregation";

export const isLowStatus = (status: MicronutrientSeverityStatus): boolean =>
  status === "attention_low" || status === "critical_low";

export const buildActivityFallbackNotices = (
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

export const tallyStatusCounts = (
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

export interface DetectInteractionsParams {
  items: readonly MicronutrientAnalyzedItem[];
  summary: WindowLogSummary;
  evaluationMode: "cadence_default" | "selected_day_only";
  plantIronBioavailabilityActive: boolean;
  menstrualPhaseActive: boolean;
  sunExposure: NutritionSystemState["profile"]["sunExposure"];
  veganOverride: boolean;
}

interface InteractionEvalContext extends DetectInteractionsParams {
  itemMap: ReadonlyMap<string, MicronutrientAnalyzedItem>;
  activeLogs: readonly DailyTrackedNutritionTotals[];
  hasCoLoggedPair: (idA: string, idB: string) => boolean;
  hasIronWithCaffeine: boolean;
}

interface InteractionRule {
  id: string;
  titleKey: string;
  bodyKey: string;
  nutrientIds: readonly [string, string];
  evaluate: (ctx: InteractionEvalContext) => MicronutrientInteractionAlert["severity"] | null;
}

const INTERACTION_PREFIX = "nutritionSystem.micros.hub.interactions.";

const hasIntake = (
  item: MicronutrientAnalyzedItem | undefined,
): item is MicronutrientAnalyzedItem & { evaluatedIntake: number } =>
  item !== undefined && item.evaluatedIntake !== null;

const INTERACTION_RULES: readonly InteractionRule[] = [
  {
    id: "iron_vit_c_enhancer",
    titleKey: `${INTERACTION_PREFIX}ironVitCTitle`,
    bodyKey: `${INTERACTION_PREFIX}ironVitCBody`,
    nutrientIds: ["iron", "vitamin_c"],
    evaluate: (ctx) => {
      const iron = ctx.itemMap.get("iron");
      const vitC = ctx.itemMap.get("vitamin_c");
      if (!hasIntake(iron) || !hasIntake(vitC) || !ctx.hasCoLoggedPair("iron", "vitamin_c")) {
        return null;
      }
      const triggered =
        ctx.plantIronBioavailabilityActive ||
        isLowStatus(iron.status) ||
        iron.evaluatedSupplementalIntake > 0;
      return triggered ? "info" : null;
    },
  },
  {
    id: "iron_inhibitors_timing",
    titleKey: `${INTERACTION_PREFIX}ironCalciumCaffeineTitle`,
    bodyKey: `${INTERACTION_PREFIX}ironCalciumCaffeineBody`,
    nutrientIds: ["iron", "calcium"],
    evaluate: (ctx) => {
      const iron = ctx.itemMap.get("iron");
      const calcium = ctx.itemMap.get("calcium");
      if (!hasIntake(iron)) return null;
      const calciumCoLoggedWithIron =
        ctx.hasCoLoggedPair("iron", "calcium") &&
        hasIntake(calcium) &&
        (calcium.evaluatedIntake >= 500 || calcium.evaluatedSupplementalIntake > 0);
      if (!calciumCoLoggedWithIron && !ctx.hasIronWithCaffeine) return null;
      const triggered =
        isLowStatus(iron.status) ||
        ctx.menstrualPhaseActive ||
        iron.evaluatedSupplementalIntake > 0 ||
        calciumCoLoggedWithIron;
      return triggered ? "warning" : null;
    },
  },
  {
    id: "zinc_copper_antagonism",
    titleKey: `${INTERACTION_PREFIX}zincCopperTitle`,
    bodyKey: `${INTERACTION_PREFIX}zincCopperBody`,
    nutrientIds: ["zinc", "copper"],
    evaluate: (ctx) => {
      const zinc = ctx.itemMap.get("zinc");
      const copper = ctx.itemMap.get("copper");
      if (!hasIntake(zinc) || !copper || !ctx.hasCoLoggedPair("zinc", "copper")) {
        return null;
      }
      const lowCopper =
        copper.evaluatedIntake === null ||
        copper.evaluatedIntake < copper.personalizedTarget * 0.9;
      return zinc.evaluatedIntake >= 22 && lowCopper ? "warning" : null;
    },
  },
  {
    id: "vit_d_sun_calcium",
    titleKey: `${INTERACTION_PREFIX}vitDCalciumTitle`,
    bodyKey: `${INTERACTION_PREFIX}vitDCalciumBody`,
    nutrientIds: ["vitamin_d", "calcium"],
    evaluate: (ctx) => {
      const vitD = ctx.itemMap.get("vitamin_d");
      const calcium = ctx.itemMap.get("calcium");
      if (!hasIntake(vitD) || !hasIntake(calcium) || !ctx.hasCoLoggedPair("vitamin_d", "calcium")) {
        return null;
      }
      const triggered =
        ctx.sunExposure === "minimal" ||
        isLowStatus(vitD.status) ||
        isLowStatus(calcium.status);
      if (!triggered) return null;
      return vitD.status === "critical_low" || calcium.status === "critical_low"
        ? "warning"
        : "info";
    },
  },
  {
    id: "b12_folate_masking",
    titleKey: `${INTERACTION_PREFIX}b12FolateTitle`,
    bodyKey: `${INTERACTION_PREFIX}b12FolateBody`,
    nutrientIds: ["vitamin_b12", "folate"],
    evaluate: (ctx) => {
      const b12 = ctx.itemMap.get("vitamin_b12");
      const folate = ctx.itemMap.get("folate");
      if (!hasIntake(b12) || !hasIntake(folate) || !ctx.hasCoLoggedPair("vitamin_b12", "folate")) {
        return null;
      }
      const riskProfile = isLowStatus(b12.status) || ctx.veganOverride;
      const highFolateSupp =
        folate.evaluatedSupplementalIntake >= folate.personalizedTarget * 0.85;
      return riskProfile && highFolateSupp ? "warning" : null;
    },
  },
];

export const detectNutrientInteractions = (
  params: DetectInteractionsParams,
): MicronutrientInteractionAlert[] => {
  if (!params.summary.todayHasMicroData) return [];

  const activeLogs: readonly DailyTrackedNutritionTotals[] =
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

  const evalCtx: InteractionEvalContext = {
    ...params,
    itemMap: new Map(params.items.map((item) => [item.id, item])),
    activeLogs,
    hasCoLoggedPair,
    hasIronWithCaffeine,
  };

  const alerts: MicronutrientInteractionAlert[] = [];
  for (const rule of INTERACTION_RULES) {
    const severity = rule.evaluate(evalCtx);
    if (severity) {
      alerts.push({
        id: rule.id,
        severity,
        titleKey: rule.titleKey,
        bodyKey: rule.bodyKey,
        nutrientIds: [...rule.nutrientIds],
      });
    }
  }
  return alerts;
};

export const evaluateNutrientTarget = (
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
    ? roundTo(safeNonNegative(summary.todayLog?.micronutrientTotals?.[target.id]), decimals)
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
