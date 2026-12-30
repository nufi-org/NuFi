import { useMemo, useState } from "react";
import type { NutritionFocusRouteParams } from "@/src/utils/navigation/focusTarget";
import { resolveNutritionFocusDestination } from "@/src/utils/navigation/focusTarget";
import type { NutritionSystemMode } from "@/src/types/nutritionSystem";
import {
  buildFocusRouteKey,
  resolveFocusSignature,
  resolveLatchedFocusTier,
  shouldCommitFocusTierLatch,
  type FocusTierLatch,
} from "./nutritionSystemControllerModel";

export interface NutritionFocusSearchParams {
  focusIntent?: string | string[];
  focusTab?: string | string[];
  focusSection?: string | string[];
  focusDay?: string | string[];
  focusExpand?: string | string[];
  focusTs?: string | string[];
}

export function useNutritionFocusResolution(params: {
  searchParams: NutritionFocusSearchParams;
  systemTier: NutritionSystemMode;
  contentReady: boolean;
}) {
  const { searchParams, systemTier, contentReady } = params;
  const [focusTierLatch, setFocusTierLatch] = useState<FocusTierLatch | null>(
    null,
  );
  const rawFocusParams = useMemo<NutritionFocusRouteParams>(
    () => ({
      focusIntent: searchParams.focusIntent,
      focusTab: searchParams.focusTab,
      focusSection: searchParams.focusSection,
      focusDay: searchParams.focusDay,
      focusExpand: searchParams.focusExpand,
      focusTs: searchParams.focusTs,
    }),
    [
      searchParams.focusIntent,
      searchParams.focusTab,
      searchParams.focusSection,
      searchParams.focusDay,
      searchParams.focusExpand,
      searchParams.focusTs,
    ],
  );
  const focusRouteKey = useMemo(
    () => buildFocusRouteKey(rawFocusParams),
    [rawFocusParams],
  );
  const focusTierResolution = resolveLatchedFocusTier({
    routeKey: focusRouteKey,
    contentReady,
    systemTier,
    latch: focusTierLatch,
  });
  const shouldCommitLatch = shouldCommitFocusTierLatch({
    contentReady,
    nextLatch: focusTierResolution.nextLatch,
    currentLatch: focusTierLatch,
  });
  if (shouldCommitLatch) {
    setFocusTierLatch(focusTierResolution.nextLatch);
  }
  const resolvedFocus = useMemo(
    () =>
      resolveNutritionFocusDestination(rawFocusParams, focusTierResolution.tier),
    [rawFocusParams, focusTierResolution.tier],
  );
  const focusSignature = useMemo(
    () => resolveFocusSignature(resolvedFocus),
    [resolvedFocus],
  );
  return { resolvedFocus, focusSignature };
}
