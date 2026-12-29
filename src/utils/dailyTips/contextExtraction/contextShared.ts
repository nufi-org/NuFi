import type { DailyTipsCoachSnapshot } from "../types";

export const readDailyContext = ({
  aiRecommendation,
}: {
  aiRecommendation: DailyTipsCoachSnapshot | null;
}) => {
  if (!aiRecommendation) return undefined;
  return aiRecommendation.dailyContext;
};
