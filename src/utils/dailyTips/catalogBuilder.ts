import { ADAPTIVE_CONTEXT_RULES } from "./catalogRules/adaptiveContexts";
import { BIOAVAILABILITY_AND_FOOD_RULES } from "./catalogRules/bioavailabilityAndFood";
import { RECOVERY_AND_PREP_RULES } from "./catalogRules/recoveryAndPrep";
import { TIMING_AND_BEHAVIOR_RULES } from "./catalogRules/timingAndBehavior";
import {
  DAILY_TIPS_CATALOG_COUNT,
  buildTipMetrics,
  defaultWhyForContext,
  type DailyTipEvalContext,
  type TipRuleMetrics,
  type TipRuleSpec,
} from "./catalogTypes";
import type { PersonalizedDailyTip } from "./types";

export { DAILY_TIPS_CATALOG_COUNT, defaultWhyForContext };

export const CATALOG_TIP_RULES: readonly TipRuleSpec[] = [
  ...BIOAVAILABILITY_AND_FOOD_RULES,
  ...TIMING_AND_BEHAVIOR_RULES,
  ...RECOVERY_AND_PREP_RULES,
  ...ADAPTIVE_CONTEXT_RULES,
];

const clampCatalogScore = (raw: number): number =>
  Math.max(20, Math.min(94, Math.round(raw)));

const resolveTimeSensitive = (
  rule: TipRuleSpec,
  ctx: DailyTipEvalContext,
  metrics: TipRuleMetrics,
): boolean => {
  if (typeof rule.isTimeSensitive === "function") {
    return rule.isTimeSensitive(ctx, metrics);
  }
  return Boolean(rule.isTimeSensitive);
};

const buildTipRef = (
  key: string,
  params: Record<string, string | number> | undefined,
) => (params ? { key, params } : { key });

const evaluateTipRule = (
  rule: TipRuleSpec,
  ctx: DailyTipEvalContext,
  metrics: TipRuleMetrics,
): PersonalizedDailyTip | null => {
  if (rule.include && !rule.include(ctx, metrics)) return null;

  const isTimeSensitive = resolveTimeSensitive(rule, ctx, metrics);
  if (isTimeSensitive && ctx.isPastDay) return null;

  const tipParams = rule.params?.(ctx, metrics);
  return {
    id: rule.id,
    category: rule.category,
    priorityScore: clampCatalogScore(rule.score(ctx, metrics)),
    titleRef: buildTipRef(`dailyTips.tips.${rule.id}.title`, tipParams),
    bodyRef: buildTipRef(`dailyTips.tips.${rule.id}.body`, tipParams),
    whyRef: rule.why(ctx, metrics),
    sourceLabel: rule.sourceLabel,
    sourceYear: rule.sourceYear,
    studySummaryRef: buildTipRef(`dailyTips.tips.${rule.id}.study`, tipParams),
    actionTagRef: { key: `dailyTips.actions.${rule.actionKey}` },
    isTimeSensitive,
  };
};

export const buildCatalogDailyTips = (
  ctx: DailyTipEvalContext,
): PersonalizedDailyTip[] => {
  const metrics = buildTipMetrics(ctx);
  const tips: PersonalizedDailyTip[] = [];
  for (const rule of CATALOG_TIP_RULES) {
    const tip = evaluateTipRule(rule, ctx, metrics);
    if (tip) tips.push(tip);
  }
  return tips;
};
