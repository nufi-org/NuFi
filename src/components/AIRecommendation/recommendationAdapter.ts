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

const mergeSection = <T>(
  raw: T | undefined,
  defaults: T,
): { value: T; missing: boolean } => {
  if (!raw) return { value: defaults, missing: true };
  return { value: { ...defaults, ...raw }, missing: false };
};

const resolveRecommendationsSection = (
  raw: AIRecommendation["recommendations"] | undefined,
): { value: AIRecommendation["recommendations"]; missing: boolean } => {
  if (Array.isArray(raw)) return { value: raw, missing: false };
  return { value: [], missing: true };
};

const resolveArrayOrEmpty = <T>(raw: T[] | undefined): T[] => {
  if (Array.isArray(raw)) return raw;
  return [];
};

const resolveHistoryInsights = (
  raw: AIRecommendation["historyInsights"] | undefined,
): AIRecommendation["historyInsights"] => {
  if (!raw) return { repeatedFoods: [] } as unknown as AIRecommendation["historyInsights"];
  if (!Array.isArray(raw.repeatedFoods)) {
    return { repeatedFoods: [] } as unknown as AIRecommendation["historyInsights"];
  }
  return raw;
};

const normalizeAdaptedSections = (candidate: Partial<AIRecommendation>) => {
  const scoreBreakdown = mergeSection(
    candidate.scoreBreakdown,
    DEFAULT_SCORE_BREAKDOWN as unknown as AIRecommendation["scoreBreakdown"],
  );
  const foodQualitySummary = mergeSection(
    candidate.foodQualitySummary,
    DEFAULT_FOOD_QUALITY as unknown as AIRecommendation["foodQualitySummary"],
  );
  const targetsSnapshot = mergeSection(
    candidate.targetsSnapshot,
    DEFAULT_TARGETS as unknown as AIRecommendation["targetsSnapshot"],
  );
  const recommendations = resolveRecommendationsSection(candidate.recommendations);
  const activeScenarios = resolveArrayOrEmpty(candidate.activeScenarios);
  const foodImpacts = resolveArrayOrEmpty(candidate.foodImpacts);
  const historyInsights = resolveHistoryInsights(candidate.historyInsights);
  const missingSections = [
    scoreBreakdown.missing,
    foodQualitySummary.missing,
    targetsSnapshot.missing,
    recommendations.missing,
  ].filter(Boolean).length;
  return {
    missingSections,
    scoreBreakdown: scoreBreakdown.value,
    foodQualitySummary: foodQualitySummary.value,
    targetsSnapshot: targetsSnapshot.value,
    recommendations: recommendations.value,
    activeScenarios,
    foodImpacts,
    historyInsights,
  };
};

const resolveIsEmptyPayload = (
  candidate: Partial<AIRecommendation>,
  adapted: AIRecommendation,
  sections: ReturnType<typeof normalizeAdaptedSections>,
): boolean => {
  const hasContent = [
    Boolean(adapted.comments),
    Boolean(adapted.suggestions),
    sections.recommendations.length > 0,
    sections.foodImpacts.length > 0,
    sections.activeScenarios.length > 0,
    sections.scoreBreakdown.overall !== null,
  ].some(Boolean);
  if (hasContent) return false;
  return sections.missingSections >= 2;
};

export const adaptRecommendationPayload = (
  raw: AIRecommendation | Record<string, unknown> | null | undefined,
): AdaptedRecommendation => {
  if (!raw || typeof raw !== "object") {
    return { data: null, isPartial: false, isEmptyPayload: true };
  }
  reportAiSchemaDrift(raw as Record<string, unknown>);

  const candidate = raw as Partial<AIRecommendation>;
  const sections = normalizeAdaptedSections(candidate);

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
    scoreBreakdown: sections.scoreBreakdown,
    foodQualitySummary: sections.foodQualitySummary,
    targetsSnapshot: sections.targetsSnapshot,
    recommendations: sections.recommendations,
    activeScenarios: sections.activeScenarios,
    foodImpacts: sections.foodImpacts,
    historyInsights: sections.historyInsights,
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

  return {
    data: adapted,
    isPartial: sections.missingSections > 0 || hasLookupFailures,
    isEmptyPayload: resolveIsEmptyPayload(candidate, adapted, sections),
  };
};

const resolveErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "";
};

export const classifyErrorKind = (
  error: unknown,
): "timeout" | "network-error" => {
  if (/timeout|timed?\s*out|abort/i.test(resolveErrorMessage(error))) {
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
