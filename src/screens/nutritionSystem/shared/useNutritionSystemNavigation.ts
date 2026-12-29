import { useCallback, useMemo, useState } from "react";
import { Keyboard } from "react-native";
import { useLocalSearchParams } from "expo-router";
import type { NutritionSystemMode } from "@/src/types/nutritionSystem";
import { resolveNutritionFocusDestination } from "@/src/utils/navigation/focusTarget";
import {
  resolveActiveFocus,
  resolveActiveTab,
  resolveFocusSignature,
  type SystemTab,
  type TabOverride,
} from "./nutritionSystemControllerModel";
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

  const resolvedFocus = useMemo(
    () =>
      resolveNutritionFocusDestination(
        {
          focusIntent: searchParams.focusIntent,
          focusTab: searchParams.focusTab,
          focusSection: searchParams.focusSection,
          focusDay: searchParams.focusDay,
          focusExpand: searchParams.focusExpand,
          focusTs: searchParams.focusTs,
        },
        params.systemTier,
      ),
    [
      searchParams.focusIntent,
      searchParams.focusTab,
      searchParams.focusSection,
      searchParams.focusDay,
      searchParams.focusExpand,
      searchParams.focusTs,
      params.systemTier,
    ],
  );

  const focusSignature = useMemo(
    () => resolveFocusSignature(resolvedFocus),
    [resolvedFocus],
  );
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
