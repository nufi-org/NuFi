import {
  PRIORITY_ORDER,
  URGENCY_BANDS,
  URGENCY_DEFAULT_TIER,
  type UrgencyBand,
  type UrgencyContext,
} from "./rules/urgencyRules";
import type { RecommendationActionItem } from "./types";

export type { UrgencyContext };

const matchesUrgencyBand = (
  band: UrgencyBand,
  rec: RecommendationActionItem,
  ctx: UrgencyContext,
): boolean => {
  if (band.exactIds?.has(rec.id)) return true;
  if (band.categories?.has(rec.category)) return true;
  if (band.idPrefixes?.some((prefix) => rec.id.startsWith(prefix))) return true;
  return band.matches ? band.matches(rec, ctx) : false;
};

export const getRecommendationUrgencyTier = (
  rec: RecommendationActionItem,
  context: UrgencyContext,
): number => {
  for (const band of URGENCY_BANDS) {
    if (matchesUrgencyBand(band, rec, context)) {
      return band.tier;
    }
  }
  return URGENCY_DEFAULT_TIER;
};

export interface PrioritizeRecommendationsOptions {
  isOffDayMode: boolean;
  isMeaningfullyOverCalories: boolean;
}

export const prioritizeRecommendations = (
  recommendations: readonly RecommendationActionItem[],
  urgencyCtx: UrgencyContext,
  options: PrioritizeRecommendationsOptions,
): RecommendationActionItem[] => {
  const sorted = [...recommendations].sort((a, b) => {
    const tierDiff =
      getRecommendationUrgencyTier(a, urgencyCtx) -
      getRecommendationUrgencyTier(b, urgencyCtx);
    if (tierDiff !== 0) return tierDiff;
    return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
  });

  const scoped = options.isOffDayMode
    ? sorted.filter((rec) => rec.id !== "calorie_surplus_alert")
    : sorted;

  if (!options.isMeaningfullyOverCalories) return scoped;

  return scoped.filter((rec, idx) => {
    const tier = getRecommendationUrgencyTier(rec, urgencyCtx);
    return tier <= 3 || idx < 5;
  });
};
