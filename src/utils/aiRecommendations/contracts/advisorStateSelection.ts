import type {
  AIRecommendation,
  AdvisorDiagnostics,
  AdvisorTimeBasis,
  BudgetState,
  CompactSignalCounts,
  DataGapSummary,
  EvaluationScope,
  GroundingStatus,
  SurfaceConsumerScope,
  UnifiedAdvisorSelection,
} from "../types";
import { recordSecondaryShimUse } from "./cacheAndTelemetry";
import {
  orDefault,
  resolvePreferredValue,
  VALID_COARSE_GROUNDING,
  VALID_EVALUATION_SCOPES,
} from "./payloadContractHelpers";

type DailyContextFields = Partial<AIRecommendation["dailyContext"]>;
type DiagnosticFields = Partial<AdvisorDiagnostics>;

const readDailyContextFields = (ctx?: AIRecommendation["dailyContext"]): DailyContextFields =>
  orDefault<DailyContextFields>(ctx, {});

const readDiagnosticFields = (diag?: AdvisorDiagnostics): DiagnosticFields =>
  orDefault<DiagnosticFields>(diag, {});

const readFoodQualityGrounding = (
  recommendation: Partial<AIRecommendation>,
): GroundingStatus | undefined => {
  const summary = recommendation.foodQualitySummary;
  if (!summary) return undefined;
  return summary.groundingStatus;
};

const EMPTY_SIGNAL_COUNTS: CompactSignalCounts = {
  critical: 0,
  caution: 0,
  info: 0,
  dataGaps: 1,
  unverified: 1,
};

const isValidEvaluationScope = (raw: unknown): raw is EvaluationScope => {
  if (typeof raw !== "string") return false;
  return VALID_EVALUATION_SCOPES.has(raw as EvaluationScope);
};

const isValidGroundingStatus = (raw: unknown): raw is GroundingStatus => {
  if (typeof raw !== "string") return false;
  return VALID_COARSE_GROUNDING.has(raw as GroundingStatus);
};

const resolveInvalidContractReason = ({
  hasValidScope,
  hasValidGrounding,
}: {
  hasValidScope: boolean;
  hasValidGrounding: boolean;
}): NonNullable<UnifiedAdvisorSelection["downgradeReason"]> => {
  if (!hasValidScope && !hasValidGrounding) {
    return "missing_evaluationScope_and_groundingStatus";
  }
  if (!hasValidScope) return "missing_evaluationScope";
  return "missing_groundingStatus";
};

const buildDowngradedSelection = ({
  consumerScope,
  reason,
  groundingStatus,
  targetsConfigured,
  ctx,
  rulesetVersion,
}: {
  consumerScope: SurfaceConsumerScope;
  reason: NonNullable<UnifiedAdvisorSelection["downgradeReason"]>;
  groundingStatus: GroundingStatus | null;
  targetsConfigured: boolean;
  ctx?: AIRecommendation["dailyContext"];
  rulesetVersion?: string | null;
}): UnifiedAdvisorSelection => {
  const fields = readDailyContextFields(ctx);
  return {
    isUnifiedContractValid: false,
    downgradedToUnverified: true,
    downgradeReason: reason,
    consumerScope,
    evaluationScope: null,
    groundingStatus,
    timeBindingApplied: false,
    timeBasis: "time_unverified",
    budgetState: "unconfigured",
    targetsConfigured,
    signalCounts: orDefault(fields.signalCounts, { ...EMPTY_SIGNAL_COUNTS }),
    dataGapsSummary: orDefault(fields.dataGapsSummary, null),
    sourceBasisCaveats: orDefault(fields.sourceBasisCaveats, []),
    suppressedCaveats: orDefault(fields.suppressedCaveats, []),
    appliedPrecedenceOrder: orDefault(fields.appliedPrecedenceOrder, []),
    stateFlags: orDefault(fields.stateFlags, null),
    rulesetVersion: orDefault(rulesetVersion, null),
  };
};

const buildValidSelectionBase = ({
  consumerScope,
  rawScope,
  rawGrounding,
  ctx,
}: {
  consumerScope: SurfaceConsumerScope;
  rawScope: EvaluationScope;
  rawGrounding: GroundingStatus;
  ctx?: AIRecommendation["dailyContext"];
}) => {
  const fields = readDailyContextFields(ctx);
  return {
    isUnifiedContractValid: true,
    downgradedToUnverified: false,
    downgradeReason: null,
    consumerScope,
    evaluationScope: rawScope,
    groundingStatus: rawGrounding,
    timeBindingApplied: fields.timeBindingApplied === true,
  };
};

const buildValidSelectionTiming = ({
  ctx,
  diag,
}: {
  ctx?: AIRecommendation["dailyContext"];
  diag?: AdvisorDiagnostics;
}) => {
  const ctxFields = readDailyContextFields(ctx);
  const diagFields = readDiagnosticFields(diag);
  return {
    timeBasis: resolvePreferredValue<AdvisorTimeBasis>({
      values: [ctxFields.timeBasis, diagFields.timeBasis],
      fallback: "time_unverified",
    }),
    budgetState: resolvePreferredValue<BudgetState>({
      values: [ctxFields.budgetState, diagFields.budgetState],
      fallback: "unconfigured",
    }),
    targetsConfigured: ctxFields.targetsConfigured === true,
  };
};

const buildValidSelectionPrimarySignals = ({
  ctx,
  diag,
}: {
  ctx?: AIRecommendation["dailyContext"];
  diag?: AdvisorDiagnostics;
}) => {
  const ctxFields = readDailyContextFields(ctx);
  const diagFields = readDiagnosticFields(diag);
  return {
    signalCounts: resolvePreferredValue<CompactSignalCounts>({
      values: [ctxFields.signalCounts, diagFields.signalCounts],
      fallback: { ...EMPTY_SIGNAL_COUNTS },
    }),
    dataGapsSummary: resolvePreferredValue<DataGapSummary | null>({
      values: [ctxFields.dataGapsSummary, diagFields.dataGapsSummary],
      fallback: null,
    }),
    sourceBasisCaveats: resolvePreferredValue<
      AdvisorDiagnostics["sourceBasisCaveats"]
    >({
      values: [ctxFields.sourceBasisCaveats, diagFields.sourceBasisCaveats],
      fallback: [],
    }),
  };
};

const buildValidSelectionSecondarySignals = ({
  ctx,
  diag,
  recommendation,
}: {
  ctx?: AIRecommendation["dailyContext"];
  diag?: AdvisorDiagnostics;
  recommendation: Partial<AIRecommendation>;
}) => {
  const ctxFields = readDailyContextFields(ctx);
  const diagFields = readDiagnosticFields(diag);
  return {
    suppressedCaveats: resolvePreferredValue<
      AdvisorDiagnostics["suppressedCaveats"]
    >({
      values: [ctxFields.suppressedCaveats, diagFields.suppressedCaveats],
      fallback: [],
    }),
    appliedPrecedenceOrder: resolvePreferredValue<string[]>({
      values: [ctxFields.appliedPrecedenceOrder, diagFields.appliedPrecedenceOrder],
      fallback: [],
    }),
    stateFlags: orDefault(ctxFields.stateFlags, null),
    rulesetVersion: resolvePreferredValue<string | null>({
      values: [recommendation.rulesetVersion, diagFields.rulesetVersion],
      fallback: null,
    }),
  };
};

const buildValidSelection = ({
  consumerScope,
  rawScope,
  rawGrounding,
  recommendation,
  ctx,
  diag,
}: {
  consumerScope: SurfaceConsumerScope;
  rawScope: EvaluationScope;
  rawGrounding: GroundingStatus;
  recommendation: Partial<AIRecommendation>;
  ctx?: AIRecommendation["dailyContext"];
  diag?: AdvisorDiagnostics;
}): UnifiedAdvisorSelection => ({
  ...buildValidSelectionBase({
    consumerScope,
    rawScope,
    rawGrounding,
    ctx,
  }),
  ...buildValidSelectionTiming({ ctx, diag }),
  ...buildValidSelectionPrimarySignals({ ctx, diag }),
  ...buildValidSelectionSecondarySignals({ ctx, diag, recommendation }),
});

export const selectUnifiedAdvisorState = (
  recommendation: Partial<AIRecommendation> | null | undefined,
  consumerScope: SurfaceConsumerScope = "secondary_unknown",
): UnifiedAdvisorSelection => {
  if (!recommendation) {
    const reason = "missing_recommendation_payload";
    recordSecondaryShimUse(consumerScope, reason);
    return buildDowngradedSelection({
      consumerScope,
      reason,
      groundingStatus: null,
      targetsConfigured: false,
    });
  }

  const ctx = recommendation.dailyContext;
  const diag = recommendation.diagnostics;
  const ctxFields = readDailyContextFields(ctx);
  const rawScope = orDefault(recommendation.evaluationScope, ctxFields.evaluationScope);
  const rawGrounding = orDefault(
    readDiagnosticFields(diag).groundingStatus,
    readFoodQualityGrounding(recommendation),
  );
  const hasValidScope = isValidEvaluationScope(rawScope);
  const hasValidGrounding = isValidGroundingStatus(rawGrounding);

  if (!hasValidScope || !hasValidGrounding) {
    const reason = resolveInvalidContractReason({
      hasValidScope,
      hasValidGrounding,
    });
    recordSecondaryShimUse(consumerScope, reason);
    return buildDowngradedSelection({
      consumerScope,
      reason,
      groundingStatus: "unverified",
      targetsConfigured: ctxFields.targetsConfigured === true,
      ctx,
      rulesetVersion: recommendation.rulesetVersion,
    });
  }

  return buildValidSelection({
    consumerScope,
    rawScope,
    rawGrounding,
    recommendation,
    ctx,
    diag,
  });
};
