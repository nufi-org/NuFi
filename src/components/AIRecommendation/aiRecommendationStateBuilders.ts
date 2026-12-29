import type { TFunction } from "i18next";
import type { AIRecommendation } from "@/src/query/hooks/useAIRecommendation";
import type { ScoreBreakdown } from "@/src/utils/aiRecommendations";
import { resolveNonMealScenarioKey } from "./aiRecommendationTone";
import type {
  AiDegradationKind,
  AiPillarsModel,
  AiStatusModel,
  NonMealKey,
  ScoreToneContext,
} from "./aiRecommendationTypes";

export type PillarRowDef = {
  key: keyof Omit<ScoreBreakdown, "overall">;
  label: string;
};

export interface DerivedAiScopeState {
  scoreValue: number | null;
  hasScore: boolean;
  isDayPlan: boolean;
  isEarlyDayFocus: boolean;
  nonMealScenarioKey: NonMealKey | null;
  hasNonMealState: boolean;
  toneContext: ScoreToneContext;
}

function resolveEvaluationScope(recommendation: AIRecommendation | undefined): string {
  if (!recommendation) return "partial_day";
  if (recommendation.evaluationScope) return recommendation.evaluationScope;
  const dailyContext = recommendation.dailyContext;
  if (!dailyContext) return "partial_day";
  if (dailyContext.evaluationScope) return dailyContext.evaluationScope;
  return dailyContext.loggedMealsCount === 0 ? "day_plan" : "partial_day";
}

function buildToneContext(params: {
  hasScore: boolean;
  scoreValue: number | null;
  hasNonMealState: boolean;
  nonMealScenarioKey: NonMealKey | null;
  isDayPlan: boolean;
  isEarlyDayFocus: boolean;
}): ScoreToneContext {
  return { ...params };
}

export function deriveAiScopeState(
  recommendation: AIRecommendation | undefined,
): DerivedAiScopeState {
  const scoreValue = recommendation?.scoreBreakdown.overall ?? null;
  const hasScore = typeof scoreValue === "number";
  const evaluationScope = resolveEvaluationScope(recommendation);
  const isDayPlan = evaluationScope === "day_plan";
  const suppressVerdict = Boolean(recommendation?.dailyContext?.suppressDayVerdict);
  const isEarlyDayFocus = suppressVerdict || evaluationScope === "partial_day";
  const nonMealScenarioKey = resolveNonMealScenarioKey(recommendation);
  const hasNonMealState = !hasScore && nonMealScenarioKey !== null;
  return {
    scoreValue,
    hasScore,
    isDayPlan,
    isEarlyDayFocus,
    nonMealScenarioKey,
    hasNonMealState,
    toneContext: buildToneContext({
      hasScore,
      scoreValue,
      hasNonMealState,
      nonMealScenarioKey,
      isDayPlan,
      isEarlyDayFocus,
    }),
  };
}

export function buildAiStatusModel(
  t: TFunction,
  degradationKind: AiDegradationKind,
): AiStatusModel {
  const errorLabel =
    degradationKind === "timeout"
      ? t("aiRecommendation.ui.timeoutState")
      : degradationKind === "network-error"
        ? t("aiRecommendation.ui.networkErrorState")
        : t("aiRecommendation.ui.errorState");

  const kind: AiStatusModel["kind"] =
    degradationKind === "timeout" || degradationKind === "network-error"
      ? "error"
      : degradationKind;

  return {
    kind,
    degradationKind,
    loadingLabel: t("aiRecommendation.ui.loadingState"),
    errorLabel,
    retryLabel: t("aiRecommendation.ui.refreshButton"),
    emptyTitle: t("aiRecommendation.ui.emptyStateTitle"),
    emptyBody: t("aiRecommendation.ui.emptyStateBody"),
    disabledTitle: t("aiRecommendation.ui.disabledStateTitle"),
    disabledBody: t("aiRecommendation.ui.disabledStateBody"),
    partialNotice: t("aiRecommendation.ui.partialStateNotice"),
    isPartial: degradationKind === "partial",
  };
}

export function buildAiPillarRowDefs(t: TFunction): PillarRowDef[] {
  return [
    { key: "macroAlignment", label: t("aiRecommendation.pillars.macroAlignment") },
    { key: "foodQuality", label: t("aiRecommendation.pillars.foodQuality") },
    { key: "hydration", label: t("aiRecommendation.pillars.hydration") },
    { key: "micronutrients", label: t("aiRecommendation.pillars.micronutrients") },
    { key: "recoveryAndTiming", label: t("aiRecommendation.pillars.recoveryAndTiming") },
  ];
}

export function buildAiPillarsModel(params: {
  t: TFunction;
  recommendation: AIRecommendation | undefined;
  pillarRows: PillarRowDef[];
  hasNonMealState: boolean;
}): AiPillarsModel | null {
  const { t, recommendation, pillarRows, hasNonMealState } = params;
  if (!recommendation) return null;
  const sb = recommendation.scoreBreakdown;
  return {
    title: t("aiRecommendation.ui.scoreBreakdownTitle"),
    partialHint: hasNonMealState ? t("aiRecommendation.ui.pillarsPartialHint") : null,
    rows: pillarRows.map((row) => {
      const value = sb[row.key];
      return {
        key: row.key,
        label: row.label,
        value,
        outOfTenText:
          value === null
            ? t("aiRecommendation.ui.noPillarData")
            : t("aiRecommendation.ui.scoreOutOfTen", { score: value }),
      };
    }),
    microNote: sb.micronutrients !== null ? t("aiRecommendation.ui.microPillarTodayNote") : null,
  };
}
