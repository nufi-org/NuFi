import { _queryClient } from "@/src/query/QueryProvider";
import { resetAddonFoodCategoryRegistry } from "@/src/utils/addonManager/foodAddonAdapter";
import { clearReferenceLookupCache } from "@/src/utils/aiRecommendations/referenceLookup";
import { clearAIRecommendationCache } from "@/src/utils/services/aiRecommendationService";
import { clearUsdaDerivedCaches } from "@/src/utils/usda/usdaAssetAndChunkLoader";

export const invalidateAddonFoodCaches = (): void => {
  resetAddonFoodCategoryRegistry();
  clearUsdaDerivedCaches();
  clearAIRecommendationCache();
  clearReferenceLookupCache();
  const queryKeys: readonly (readonly string[])[] = [
    ["food", "preSearch"],
    ["food", "search"],
    ["foodDetails"],
    ["meals"],
    ["summary"],
    ["aiRecommendation"],
    ["photoSearch"],
  ];
  for (const queryKey of queryKeys) {
    void _queryClient.invalidateQueries({ queryKey });
  }
};
