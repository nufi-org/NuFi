import type { InsightsCardViewModel } from "./insightsCardViewModel";
import {
  buildHomeInsightsResult,
  useHomeInsightsBanners,
  useHomeInsightsData,
  useHomeInsightsNavigation,
} from "./homeNutritionInsightsParts";

export function useHomeNutritionInsightsModel(
  startDate?: string,
): InsightsCardViewModel {
  const data = useHomeInsightsData(startDate);
  const banners = useHomeInsightsBanners(data);
  const navigation = useHomeInsightsNavigation(startDate, data.effectiveDate);
  return buildHomeInsightsResult({ data, banners, navigation, t: data.t });
}
