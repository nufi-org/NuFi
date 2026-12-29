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

type InteractionSeverity = MicronutrientInteractionAlert["severity"] | null;

const isIronEnhancerTriggered = ({
  ctx,
  iron,
}: {
  ctx: InteractionEvalContext;
  iron: MicronutrientAnalyzedItem & { evaluatedIntake: number };
}): boolean => {
  if (ctx.plantIronBioavailabilityActive) return true;
  if (isLowStatus(iron.status)) return true;
  return iron.evaluatedSupplementalIntake > 0;
};

const evaluateIronVitCInteraction = (
  ctx: InteractionEvalContext,
): InteractionSeverity => {
  const iron = ctx.itemMap.get("iron");
  if (!hasIntake(iron)) return null;
  const vitC = ctx.itemMap.get("vitamin_c");
  if (!hasIntake(vitC)) return null;
  if (!ctx.hasCoLoggedPair("iron", "vitamin_c")) return null;
  return isIronEnhancerTriggered({ ctx, iron }) ? "info" : null;
};

const isCalciumCoLoggedWithIron = ({
  ctx,
  calcium,
}: {
  ctx: InteractionEvalContext;
  calcium: MicronutrientAnalyzedItem | undefined;
}): boolean => {
  if (!ctx.hasCoLoggedPair("iron", "calcium")) return false;
  if (!hasIntake(calcium)) return false;
  if (calcium.evaluatedIntake >= 500) return true;
  return calcium.evaluatedSupplementalIntake > 0;
};

const shouldEvaluateIronInhibitor = ({
  calciumCoLoggedWithIron,
  hasIronWithCaffeine,
}: {
  calciumCoLoggedWithIron: boolean;
  hasIronWithCaffeine: boolean;
}): boolean => {
  if (calciumCoLoggedWithIron) return true;
  return hasIronWithCaffeine;
};

const isIronInhibitorTriggered = ({
  ctx,
  iron,
  calciumCoLoggedWithIron,
}: {
  ctx: InteractionEvalContext;
  iron: MicronutrientAnalyzedItem & { evaluatedIntake: number };
  calciumCoLoggedWithIron: boolean;
}): boolean => {
  if (isLowStatus(iron.status)) return true;
  if (ctx.menstrualPhaseActive) return true;
  if (iron.evaluatedSupplementalIntake > 0) return true;
  return calciumCoLoggedWithIron;
};

const evaluateIronInhibitorInteraction = (
  ctx: InteractionEvalContext,
): InteractionSeverity => {
  const iron = ctx.itemMap.get("iron");
  if (!hasIntake(iron)) return null;
  const calcium = ctx.itemMap.get("calcium");
  const calciumCoLoggedWithIron = isCalciumCoLoggedWithIron({ ctx, calcium });
  const shouldEvaluate = shouldEvaluateIronInhibitor({
    calciumCoLoggedWithIron,
    hasIronWithCaffeine: ctx.hasIronWithCaffeine,
  });
  if (!shouldEvaluate) return null;
  const triggered = isIronInhibitorTriggered({
    ctx,
    iron,
    calciumCoLoggedWithIron,
  });
  return triggered ? "warning" : null;
};

const isCopperLowForZincAntagonism = ({
  copper,
}: {
  copper: MicronutrientAnalyzedItem;
}): boolean => {
  if (copper.evaluatedIntake === null) return true;
  return copper.evaluatedIntake < copper.personalizedTarget * 0.9;
};

const evaluateZincCopperInteraction = (
  ctx: InteractionEvalContext,
): InteractionSeverity => {
  const zinc = ctx.itemMap.get("zinc");
  if (!hasIntake(zinc)) return null;
  const copper = ctx.itemMap.get("copper");
  if (!copper) return null;
  if (!ctx.hasCoLoggedPair("zinc", "copper")) return null;
  const lowCopper = isCopperLowForZincAntagonism({ copper });
  if (zinc.evaluatedIntake < 22) return null;
  return lowCopper ? "warning" : null;
};

const isVitaminDCalciumTriggered = ({
  ctx,
  vitD,
  calcium,
}: {
  ctx: InteractionEvalContext;
  vitD: MicronutrientAnalyzedItem;
  calcium: MicronutrientAnalyzedItem;
}): boolean => {
  if (ctx.sunExposure === "minimal") return true;
  if (isLowStatus(vitD.status)) return true;
  return isLowStatus(calcium.status);
};

const resolveVitaminDCalciumSeverity = ({
  vitD,
  calcium,
}: {
  vitD: MicronutrientAnalyzedItem;
  calcium: MicronutrientAnalyzedItem;
}): InteractionSeverity => {
  if (vitD.status === "critical_low") return "warning";
  if (calcium.status === "critical_low") return "warning";
  return "info";
};

const evaluateVitaminDCalciumInteraction = (
  ctx: InteractionEvalContext,
): InteractionSeverity => {
  const vitD = ctx.itemMap.get("vitamin_d");
  if (!hasIntake(vitD)) return null;
  const calcium = ctx.itemMap.get("calcium");
  if (!hasIntake(calcium)) return null;
  if (!ctx.hasCoLoggedPair("vitamin_d", "calcium")) return null;
  if (!isVitaminDCalciumTriggered({ ctx, vitD, calcium })) return null;
  return resolveVitaminDCalciumSeverity({ vitD, calcium });
};

const isB12FolateRiskProfile = ({
  ctx,
  b12,
}: {
  ctx: InteractionEvalContext;
  b12: MicronutrientAnalyzedItem;
}): boolean => {
  if (isLowStatus(b12.status)) return true;
  return ctx.veganOverride;
};

const evaluateB12FolateInteraction = (
  ctx: InteractionEvalContext,
): InteractionSeverity => {
  const b12 = ctx.itemMap.get("vitamin_b12");
  if (!hasIntake(b12)) return null;
  const folate = ctx.itemMap.get("folate");
  if (!hasIntake(folate)) return null;
  if (!ctx.hasCoLoggedPair("vitamin_b12", "folate")) return null;
  const riskProfile = isB12FolateRiskProfile({ ctx, b12 });
  if (!riskProfile) return null;
  const highFolateSupp =
    folate.evaluatedSupplementalIntake >= folate.personalizedTarget * 0.85;
  return highFolateSupp ? "warning" : null;
};

const INTERACTION_RULES: readonly InteractionRule[] = [
  {
    id: "iron_vit_c_enhancer",
    titleKey: `${INTERACTION_PREFIX}ironVitCTitle`,
    bodyKey: `${INTERACTION_PREFIX}ironVitCBody`,
    nutrientIds: ["iron", "vitamin_c"],
    evaluate: evaluateIronVitCInteraction,
  },
  {
    id: "iron_inhibitors_timing",
    titleKey: `${INTERACTION_PREFIX}ironCalciumCaffeineTitle`,
    bodyKey: `${INTERACTION_PREFIX}ironCalciumCaffeineBody`,
    nutrientIds: ["iron", "calcium"],
    evaluate: evaluateIronInhibitorInteraction,
  },
  {
    id: "zinc_copper_antagonism",
    titleKey: `${INTERACTION_PREFIX}zincCopperTitle`,
    bodyKey: `${INTERACTION_PREFIX}zincCopperBody`,
    nutrientIds: ["zinc", "copper"],
    evaluate: evaluateZincCopperInteraction,
  },
  {
    id: "vit_d_sun_calcium",
    titleKey: `${INTERACTION_PREFIX}vitDCalciumTitle`,
    bodyKey: `${INTERACTION_PREFIX}vitDCalciumBody`,
    nutrientIds: ["vitamin_d", "calcium"],
    evaluate: evaluateVitaminDCalciumInteraction,
  },
  {
    id: "b12_folate_masking",
    titleKey: `${INTERACTION_PREFIX}b12FolateTitle`,
    bodyKey: `${INTERACTION_PREFIX}b12FolateBody`,
    nutrientIds: ["vitamin_b12", "folate"],
    evaluate: evaluateB12FolateInteraction,
  },
];

const resolveInteractionActiveLogs = ({
  params,
}: {
  params: DetectInteractionsParams;
}): readonly DailyTrackedNutritionTotals[] => {
  if (params.evaluationMode !== "selected_day_only") {
    return [
      ...params.summary.microWindowLogs,
      ...params.summary.supplementOnlyWindowLogs,
    ];
  }
  const todayLog = params.summary.todayLog;
  return todayLog ? [todayLog] : [];
};

const hasCoLoggedPairForLog = ({
  dayLog,
  idA,
  idB,
}: {
  dayLog: DailyTrackedNutritionTotals;
  idA: string;
  idB: string;
}): boolean => {
  const pairs = dayLog.coLoggedNutrientPairs;
  if (pairs?.[`${idA}_${idB}`]) return true;
  if (pairs?.[`${idB}_${idA}`]) return true;
  const nutrientTotals = dayLog.micronutrientTotals;
  if (safeNonNegative(nutrientTotals?.[idA]) <= 0) return false;
  return safeNonNegative(nutrientTotals?.[idB]) > 0;
};

const dayHasIronWithCaffeine = (
  dayLog: DailyTrackedNutritionTotals,
): boolean => {
  if (safeNonNegative(dayLog.micronutrientTotals?.iron) <= 0) return false;
  return safeNonNegative(dayLog.caffeineMg) >= 150;
};

export const detectNutrientInteractions = (
  params: DetectInteractionsParams,
): MicronutrientInteractionAlert[] => {
  if (!params.summary.todayHasMicroData) return [];

  const activeLogs = resolveInteractionActiveLogs({ params });
  const hasCoLoggedPair = (idA: string, idB: string): boolean =>
    activeLogs.some((dayLog) =>
      hasCoLoggedPairForLog({ dayLog, idA, idB }),
    );
  const hasIronWithCaffeine = activeLogs.some(dayHasIronWithCaffeine);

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
    if (!severity) continue;
    alerts.push({
      id: rule.id,
      severity,
      titleKey: rule.titleKey,
      bodyKey: rule.bodyKey,
      nutrientIds: [...rule.nutrientIds],
    });
  }
  return alerts;
};

const resolveTargetSpecDefaults = ({
  target,
}: {
  target: MicronutrientTarget;
}) => {
  const spec = MICRONUTRIENT_SCIENTIFIC_SPECS[target.id];
  const cadence: NonNullable<MicronutrientTarget["cadence"]> =
    target.cadence ?? spec?.cadence ?? "weekly_averaged";
  const ulScope: NonNullable<MicronutrientTarget["ulScope"]> =
    target.ulScope ?? spec?.ulScope ?? "total";
  return { spec, cadence, ulScope };
};

const resolveTargetDecimals = ({
  target,
}: {
  target: MicronutrientTarget;
}): number => {
  if (target.unit !== "mg") return 1;
  if (target.adjustedTarget < 10) return 2;
  return 1;
};

const hasTodayNutrientData = ({
  summary,
  todaySupplementedThis,
}: {
  summary: WindowLogSummary;
  todaySupplementedThis: boolean;
}): boolean => {
  if (summary.todayHasFoodMicroData) return true;
  return todaySupplementedThis;
};

const resolveTodayIntake = ({
  target,
  summary,
  decimals,
  todayHasNutrientData,
}: {
  target: MicronutrientTarget;
  summary: WindowLogSummary;
  decimals: number;
  todayHasNutrientData: boolean;
}): number | null => {
  if (!todayHasNutrientData) return null;
  return roundTo(
    safeNonNegative(summary.todayLog?.micronutrientTotals?.[target.id]),
    decimals,
  );
};

const resolveTodayFoodIntake = ({
  target,
  summary,
  decimals,
}: {
  target: MicronutrientTarget;
  summary: WindowLogSummary;
  decimals: number;
}): number | null => {
  if (!summary.todayHasFoodMicroData) return null;
  return roundTo(getFoodNutrientValue(summary.todayLog, target.id), decimals);
};

const resolveTodaySupplementalIntake = ({
  target,
  summary,
  decimals,
  todayHasNutrientData,
}: {
  target: MicronutrientTarget;
  summary: WindowLogSummary;
  decimals: number;
  todayHasNutrientData: boolean;
}): number => {
  if (!todayHasNutrientData) return 0;
  return roundTo(
    getSupplementalNutrientValue(summary.todayLog, target.id),
    decimals,
  );
};

const resolveTodayRetinol = ({
  target,
  summary,
  decimals,
  todayHasNutrientData,
}: {
  target: MicronutrientTarget;
  summary: WindowLogSummary;
  decimals: number;
  todayHasNutrientData: boolean;
}): number | null => {
  if (target.id !== "vitamin_a") return null;
  if (!todayHasNutrientData) return null;
  if (!summary.todayLog?.hasRetinolAssayData) return null;
  return roundTo(
    safeNonNegative(summary.todayLog.preformedRetinolMcg),
    decimals,
  );
};

const shouldUseWeeklyPrimary = ({
  evaluationMode,
  hasSelectedDayNutrientData,
  cadence,
  aggregates,
}: {
  evaluationMode: "cadence_default" | "selected_day_only";
  hasSelectedDayNutrientData: boolean;
  cadence: string;
  aggregates: ReturnType<typeof aggregateNutrientWindow>;
}): boolean => {
  if (evaluationMode === "selected_day_only") return false;
  if (!hasSelectedDayNutrientData) return false;
  if (cadence !== "weekly_averaged") return false;
  return aggregates.nutrientLoggedDaysCount >= 2;
};

const resolveEvaluatedRetinol = ({
  target,
  useWeeklyPrimary,
  aggregates,
  todayRetinol,
}: {
  target: MicronutrientTarget;
  useWeeklyPrimary: boolean;
  aggregates: ReturnType<typeof aggregateNutrientWindow>;
  todayRetinol: number | null;
}): number | null => {
  if (target.id !== "vitamin_a") return null;
  if (!useWeeklyPrimary) return todayRetinol;
  return aggregates.weeklyAverageRetinol;
};

const resolveEvaluatedMetrics = ({
  target,
  hasSelectedDayNutrientData,
  useWeeklyPrimary,
  todayIntake,
  todayFoodIntake,
  todaySupplementalIntake,
  todayRetinol,
  aggregates,
}: {
  target: MicronutrientTarget;
  hasSelectedDayNutrientData: boolean;
  useWeeklyPrimary: boolean;
  todayIntake: number | null;
  todayFoodIntake: number | null;
  todaySupplementalIntake: number;
  todayRetinol: number | null;
  aggregates: ReturnType<typeof aggregateNutrientWindow>;
}) => {
  if (!hasSelectedDayNutrientData) {
    return {
      evaluatedIntake: null,
      evaluatedFoodIntake: null,
      evaluatedSupplementalIntake: 0,
      evaluatedPreformedRetinol: null,
    };
  }
  return {
    evaluatedIntake: useWeeklyPrimary
      ? aggregates.weeklyAverageIntake
      : todayIntake,
    evaluatedFoodIntake: useWeeklyPrimary
      ? aggregates.weeklyFoodAverageIntake
      : todayFoodIntake,
    evaluatedSupplementalIntake: useWeeklyPrimary
      ? aggregates.weeklySupplementalAverage
      : todaySupplementalIntake,
    evaluatedPreformedRetinol: resolveEvaluatedRetinol({
      target,
      useWeeklyPrimary,
      aggregates,
      todayRetinol,
    }),
  };
};

const computeEvaluatedDelta = ({
  evaluatedIntake,
  target,
  decimals,
}: {
  evaluatedIntake: number | null;
  target: MicronutrientTarget;
  decimals: number;
}): { delta: number | null; deltaPct: number | null } => {
  if (evaluatedIntake === null) return { delta: null, deltaPct: null };
  const delta = roundTo(evaluatedIntake - target.adjustedTarget, decimals);
  if (target.adjustedTarget <= 0) return { delta, deltaPct: null };
  return {
    delta,
    deltaPct: Math.round((delta / target.adjustedTarget) * 100),
  };
};

const buildBaseTargetFields = ({
  target,
  cadence,
  ulScope,
}: {
  target: MicronutrientTarget;
  cadence: NonNullable<MicronutrientTarget["cadence"]>;
  ulScope: NonNullable<MicronutrientTarget["ulScope"]>;
}) => ({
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
});

const buildIntakeFields = ({
  todayIntake,
  todayFoodIntake,
  todaySupplementalIntake,
  aggregates,
  evaluatedIntake,
  evaluatedFoodIntake,
  evaluatedSupplementalIntake,
  delta,
  deltaPct,
  status,
}: {
  todayIntake: number | null;
  todayFoodIntake: number | null;
  todaySupplementalIntake: number;
  aggregates: ReturnType<typeof aggregateNutrientWindow>;
  evaluatedIntake: number | null;
  evaluatedFoodIntake: number | null;
  evaluatedSupplementalIntake: number;
  delta: number | null;
  deltaPct: number | null;
  status: MicronutrientSeverityStatus;
}) => ({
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
});

const buildStatusMetaFields = ({
  summary,
  aggregates,
  spec,
  target,
  guidanceKey,
  isIodineSparse,
}: {
  summary: WindowLogSummary;
  aggregates: ReturnType<typeof aggregateNutrientWindow>;
  spec: (typeof MICRONUTRIENT_SCIENTIFIC_SPECS)[string] | undefined;
  target: MicronutrientTarget;
  guidanceKey: string | null;
  isIodineSparse: boolean;
}) => ({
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
});

interface ResolvedTodayFields {
  todayIntake: number | null;
  todayFoodIntake: number | null;
  todaySupplementalIntake: number;
  todayRetinol: number | null;
}

const resolveTodayFields = ({
  target,
  summary,
  decimals,
  todayHasNutrientData,
}: {
  target: MicronutrientTarget;
  summary: WindowLogSummary;
  decimals: number;
  todayHasNutrientData: boolean;
}): ResolvedTodayFields => ({
  todayIntake: resolveTodayIntake({
    target,
    summary,
    decimals,
    todayHasNutrientData,
  }),
  todayFoodIntake: resolveTodayFoodIntake({ target, summary, decimals }),
  todaySupplementalIntake: resolveTodaySupplementalIntake({
    target,
    summary,
    decimals,
    todayHasNutrientData,
  }),
  todayRetinol: resolveTodayRetinol({
    target,
    summary,
    decimals,
    todayHasNutrientData,
  }),
});

const resolveTargetEvaluationState = ({
  target,
  summary,
  evaluationMode,
  cadence,
  decimals,
  todaySupplementedThis,
  todayFields,
}: {
  target: MicronutrientTarget;
  summary: WindowLogSummary;
  evaluationMode: "cadence_default" | "selected_day_only";
  cadence: NonNullable<MicronutrientTarget["cadence"]>;
  decimals: number;
  todaySupplementedThis: boolean;
  todayFields: ResolvedTodayFields;
}) => {
  const aggregates = aggregateNutrientWindow(target.id, decimals, summary);
  const hasSelectedDayNutrientData = todayFields.todayIntake !== null;
  const useWeeklyPrimary = shouldUseWeeklyPrimary({
    evaluationMode,
    hasSelectedDayNutrientData,
    cadence,
    aggregates,
  });
  const evaluated = resolveEvaluatedMetrics({
    target,
    hasSelectedDayNutrientData,
    useWeeklyPrimary,
    todayIntake: todayFields.todayIntake,
    todayFoodIntake: todayFields.todayFoodIntake,
    todaySupplementalIntake: todayFields.todaySupplementalIntake,
    todayRetinol: todayFields.todayRetinol,
    aggregates,
  });
  const isIodineSparse = isIodineDataSparse({
    targetId: target.id,
    hasSelectedDayNutrientData,
    evaluatedIntake: evaluated.evaluatedIntake,
    todaySupplementedThis,
    evaluationMode,
    summary,
  });
  const { status, guidanceKey } = classifyStatus({
    target,
    evaluatedIntake: evaluated.evaluatedIntake,
    evaluatedSupplemental: evaluated.evaluatedSupplementalIntake,
    evaluatedPreformedRetinol: evaluated.evaluatedPreformedRetinol,
    isIodineSparse,
  });
  const { delta, deltaPct } = computeEvaluatedDelta({
    evaluatedIntake: evaluated.evaluatedIntake,
    target,
    decimals,
  });
  return {
    aggregates,
    evaluated,
    isIodineSparse,
    status,
    guidanceKey,
    delta,
    deltaPct,
  };
};

export const evaluateNutrientTarget = (
  target: MicronutrientTarget,
  summary: WindowLogSummary,
  evaluationMode: "cadence_default" | "selected_day_only",
): MicronutrientAnalyzedItem => {
  const { spec, cadence, ulScope } = resolveTargetSpecDefaults({ target });
  const decimals = resolveTargetDecimals({ target });
  const todaySupplementedThis = didSupplementNutrientOnDay(
    summary.todayLog,
    target.id,
  );
  const todayHasNutrientData = hasTodayNutrientData({
    summary,
    todaySupplementedThis,
  });
  const todayFields = resolveTodayFields({
    target,
    summary,
    decimals,
    todayHasNutrientData,
  });
  const state = resolveTargetEvaluationState({
    target,
    summary,
    evaluationMode,
    cadence,
    decimals,
    todaySupplementedThis,
    todayFields,
  });
  return {
    ...buildBaseTargetFields({ target, cadence, ulScope }),
    ...buildIntakeFields({
      ...todayFields,
      aggregates: state.aggregates,
      evaluatedIntake: state.evaluated.evaluatedIntake,
      evaluatedFoodIntake: state.evaluated.evaluatedFoodIntake,
      evaluatedSupplementalIntake: state.evaluated.evaluatedSupplementalIntake,
      delta: state.delta,
      deltaPct: state.deltaPct,
      status: state.status,
    }),
    ...buildStatusMetaFields({
      summary,
      aggregates: state.aggregates,
      spec,
      target,
      guidanceKey: state.guidanceKey,
      isIodineSparse: state.isIodineSparse,
    }),
  };
};
