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

const evaluateTipRule = (
  rule: TipRuleSpec,
  ctx: DailyTipEvalContext,
  metrics: TipRuleMetrics,
): PersonalizedDailyTip | null => {
  if (rule.include && !rule.include(ctx, metrics)) return null;

  const isTimeSensitive =
    typeof rule.isTimeSensitive === "function"
      ? rule.isTimeSensitive(ctx, metrics)
      : Boolean(rule.isTimeSensitive);
  if (isTimeSensitive && ctx.isPastDay) return null;

  const tipParams = rule.params?.(ctx, metrics);
  return {
    id: rule.id,
    category: rule.category,
    priorityScore: clampCatalogScore(rule.score(ctx, metrics)),
    titleRef: {
      key: `dailyTips.tips.${rule.id}.title`,
      ...(tipParams ? { params: tipParams } : {}),
    },
    bodyRef: {
      key: `dailyTips.tips.${rule.id}.body`,
      ...(tipParams ? { params: tipParams } : {}),
    },
    whyRef: rule.why(ctx, metrics),
    sourceLabel: rule.sourceLabel,
    sourceYear: rule.sourceYear,
    studySummaryRef: {
      key: `dailyTips.tips.${rule.id}.study`,
      ...(tipParams ? { params: tipParams } : {}),
    },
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
