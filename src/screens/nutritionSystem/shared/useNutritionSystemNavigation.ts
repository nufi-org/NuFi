import { useCallback, useMemo, useState } from "react";
import { Keyboard } from "react-native";
import { useLocalSearchParams } from "expo-router";
import type { NutritionSystemMode } from "@/src/types/nutritionSystem";
import {
  resolveActiveFocus,
  resolveActiveTab,
  type SystemTab,
  type TabOverride,
} from "./nutritionSystemControllerModel";
import { useNutritionFocusResolution } from "./useNutritionFocusResolution";
import type { RevisionGuard } from "./revisionGuard";

export function useNutritionSystemNavigation(params: {
  systemTier: NutritionSystemMode;
  contentReady: boolean;
  tabGuardRef: { current: RevisionGuard };
}) {
  const searchParams = useLocalSearchParams<{
    focusIntent?: string | string[];
    focusTab?: string | string[];
    focusSection?: string | string[];
    focusDay?: string | string[];
    focusExpand?: string | string[];
    focusTs?: string | string[];
  }>();
  const [tabOverride, setTabOverride] = useState<TabOverride | null>(null);
  const { resolvedFocus, focusSignature } = useNutritionFocusResolution({
    searchParams,
    systemTier: params.systemTier,
    contentReady: params.contentReady,
  });
  const activeTab = resolveActiveTab({
    tabOverride,
    focusSignature,
    resolvedFocusTab: resolvedFocus.tab,
  });
  const activeFocus = useMemo(
    () =>
      resolveActiveFocus({
        contentReady: params.contentReady,
        focusSignature,
        resolvedFocus,
      }),
    [params.contentReady, focusSignature, resolvedFocus],
  );

  const { tabGuardRef } = params;
  const handleSelectTab = useCallback(
    (tab: SystemTab) => {
      if (tab === activeTab) return;
      const token = tabGuardRef.current.next();
      Keyboard.dismiss();
      if (tabGuardRef.current.isLatest(token)) {
        setTabOverride({ sig: focusSignature, tab });
      }
    },
    [activeTab, focusSignature, tabGuardRef],
  );

  return { activeTab, activeFocus, handleSelectTab };
}
