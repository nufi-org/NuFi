import { useCallback } from "react";
import { Keyboard } from "react-native";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type { NutritionSystemMode } from "@/src/types/nutritionSystem";
import { useNutritionSystemHydration } from "./useNutritionSystemHydration";
import { useNutritionSystemNavigation } from "./useNutritionSystemNavigation";
import { useNutritionSystemSummary } from "./useNutritionSystemSummary";

export type {
  SummaryStripItem,
  SystemTab,
} from "./nutritionSystemControllerModel";
export {
  NUTRITION_SYSTEM_TABS,
  resolveSummaryMetrics,
} from "./nutritionSystemControllerModel";

export function useNutritionSystemController() {
  const hydration = useNutritionSystemHydration();
  const systemTier = useNutritionSystemStore((s) => s.state.systemTier);
  const setSystemTier = useNutritionSystemStore((s) => s.setSystemTier);
  const navigation = useNutritionSystemNavigation({
    systemTier,
    contentReady: hydration.contentReady,
    tabGuardRef: hydration.tabGuardRef,
  });
  const { summaryItems, subtitle } = useNutritionSystemSummary(systemTier);
  const { tierGuardRef } = hydration;

  const handleSelectTier = useCallback(
    (tier: NutritionSystemMode) => {
      if (tier === systemTier) return;
      const token = tierGuardRef.current.next();
      Keyboard.dismiss();
      if (tierGuardRef.current.isLatest(token)) {
        setSystemTier(tier);
      }
    },
    [systemTier, setSystemTier, tierGuardRef],
  );

  return {
    systemTier,
    activeTab: navigation.activeTab,
    activeFocus: navigation.activeFocus,
    contentReady: hydration.contentReady,
    subtitle,
    summaryItems,
    handleSelectTier,
    handleSelectTab: navigation.handleSelectTab,
  };
}
