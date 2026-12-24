import type { AIRecommendation } from "@/src/query/hooks/useAIRecommendation";
import { toFiniteNumber } from "@/src/components/shared/formatters";
import { recordTelemetry } from "@/src/components/shared/telemetry";
import type { AiDegradationKind } from "./aiRecommendationTypes";

export const EXPECTED_AI_SCHEMA_VERSION = 1;

const ALLOWED_AI_KEYS = new Set<string>([
  "schemaVersion",
  "date",
  "scoreBreakdown",
  "foodQualitySummary",
  "targetsSnapshot",
  "recommendations",
  "activeScenarios",
  "foodImpacts",
  "historyInsights",
  "diagnostics",
  "dailyContext",
  "inputsActiveCount",
  "comments",
  "suggestions",
  "historySummary",
  "liveSync",
  "status",
  "overallScore",
  "pillars",
  "generatedAt",
]);

const reportAiSchemaDrift = (rawObj: Record<string, unknown>): void => {
  const unexpectedCount = Object.keys(rawObj).filter(
    (key) => !ALLOWED_AI_KEYS.has(key),
  ).length;
  const rawVersion = rawObj.schemaVersion;
  if (typeof rawVersion === "number" && rawVersion !== EXPECTED_AI_SCHEMA_VERSION) {
    recordTelemetry("schema.drift", {
      module: "ai",
      reason: "version_mismatch",
      schemaVersion: rawVersion,
      expectedVersion: EXPECTED_AI_SCHEMA_VERSION,
    });
  }
  if (unexpectedCount > 0) {
    recordTelemetry("schema.drift", {
      module: "ai",
      reason: "unexpected_fields",
      unexpectedCount,
    });
  }
};

export interface AdaptedRecommendation {
  data: AIRecommendation | null;
  isPartial: boolean;
  isEmptyPayload: boolean;
}

const DEFAULT_FOOD_QUALITY = {
  totalFoodItems: 0,
  wholeCaloriesPct: 0,
  moderateCaloriesPct: 0,
  processedCaloriesPct: 0,
  unverifiedCaloriesPct: 0,
  fiberPer1000Kcal: 0,
  freeSugarPctOfEnergy: 0,
  satFatPctOfEnergy: 0,
};

const DEFAULT_TARGETS = {
  caloriesConsumed: 0,
  caloriesTarget: 0,
  proteinConsumed: 0,
  proteinTarget: 0,
  carbsConsumed: 0,
  carbsTarget: 0,
  fatConsumed: 0,
  fatTarget: 0,
  fiberConsumed: 0,
  fiberTarget: 0,
  waterConsumedMl: 0,
  waterTargetMl: 0,
  caffeineMg: 0,
  caffeineLimitMg: 0,
};

const DEFAULT_SCORE_BREAKDOWN = {
  overall: null,
  macroAlignment: null,
  foodQuality: null,
  hydration: null,
  micronutrients: null,
  recoveryAndTiming: null,
};

export const adaptRecommendationPayload = (
  raw: AIRecommendation | Record<string, unknown> | null | undefined,
): AdaptedRecommendation => {
  if (!raw || typeof raw !== "object") {
    return { data: null, isPartial: false, isEmptyPayload: true };
  }
  reportAiSchemaDrift(raw as Record<string, unknown>);

  const candidate = raw as Partial<AIRecommendation>;
  let missingSections = 0;

  const scoreBreakdown = candidate.scoreBreakdown
    ? { ...DEFAULT_SCORE_BREAKDOWN, ...candidate.scoreBreakdown }
    : (missingSections++, DEFAULT_SCORE_BREAKDOWN);

  const foodQualitySummary = candidate.foodQualitySummary
    ? { ...DEFAULT_FOOD_QUALITY, ...candidate.foodQualitySummary }
    : (missingSections++, DEFAULT_FOOD_QUALITY);

  const targetsSnapshot = candidate.targetsSnapshot
    ? { ...DEFAULT_TARGETS, ...candidate.targetsSnapshot }
    : (missingSections++, DEFAULT_TARGETS);

  const recommendations = Array.isArray(candidate.recommendations)
    ? candidate.recommendations
    : (missingSections++, []);

  const activeScenarios = Array.isArray(candidate.activeScenarios)
    ? candidate.activeScenarios
    : [];

  const foodImpacts = Array.isArray(candidate.foodImpacts)
    ? candidate.foodImpacts
    : [];

  const historyInsights =
    candidate.historyInsights && Array.isArray(candidate.historyInsights.repeatedFoods)
      ? candidate.historyInsights
      : { repeatedFoods: [] };

  const diagnostics = candidate.diagnostics ?? {
    timeBindingApplied: false,
    dataGapsSummary: { lookupFailureCount: 0 },
  };

  const dailyContext = candidate.dailyContext ?? {
    loggedMealsCount: 0,
    targetsConfigured: false,
  };

  const adapted = {
    ...candidate,
    scoreBreakdown,
    foodQualitySummary,
    targetsSnapshot,
    recommendations,
    activeScenarios,
    foodImpacts,
    historyInsights,
    diagnostics,
    dailyContext,
    inputsActiveCount: toFiniteNumber(candidate.inputsActiveCount, 0),
    comments: typeof candidate.comments === "string" ? candidate.comments : "",
    suggestions: typeof candidate.suggestions === "string" ? candidate.suggestions : "",
    historySummary:
      typeof candidate.historySummary === "string" ? candidate.historySummary : "",
  } as AIRecommendation;

  const hasLookupFailures =
    toFiniteNumber(diagnostics.dataGapsSummary?.lookupFailureCount, 0) > 0;

  const isEmptyPayload =
    !adapted.comments &&
    !adapted.suggestions &&
    recommendations.length === 0 &&
    foodImpacts.length === 0 &&
    activeScenarios.length === 0 &&
    scoreBreakdown.overall === null &&
    missingSections >= 2;

  return {
    data: adapted,
    isPartial: missingSections > 0 || hasLookupFailures,
    isEmptyPayload,
  };
};

export const classifyErrorKind = (
  error: unknown,
): "timeout" | "network-error" => {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";
  if (/timeout|timed?\s*out|abort/i.test(message)) {
    return "timeout";
  }
  return "network-error";
};

export const resolveAiDegradationState = (params: {
  enabled: boolean;
  isLoading: boolean;
  isError: boolean;
  error?: unknown;
  adapted: AdaptedRecommendation;
}): AiDegradationKind => {
  const { enabled, isLoading, isError, error, adapted } = params;
  if (!enabled) return "disabled";
  if (isLoading && !adapted.data) return "loading";
  if (isError) return classifyErrorKind(error);
  if (!adapted.data || adapted.isEmptyPayload) return "empty";
  if (adapted.isPartial) return "partial";
  return "ready";
};
