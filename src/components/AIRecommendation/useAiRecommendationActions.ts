import { useCallback, useEffect, useState } from "react";
import { router, type Href } from "expo-router";
import type { AIRecommendation } from "@/src/query/hooks/useAIRecommendation";
import type { NutritionSystemMode } from "@/src/types/nutritionSystem";
import { resolveAdvisorContextNavigationTarget } from "@/src/utils/navigation/advisorContextTarget";
import { registerJumpIntentFromTarget } from "@/src/utils/navigation/jumpIntent";
import { RequestLifecycleGuard } from "@/src/components/shared/asyncGuards";
import type { AiActionsModel } from "./aiRecommendationTypes";

function pushCompactRoute(effectiveDate: string): void {
  router.push({
    pathname: "/(auth)/(tabs)/(home)/aiRecommendation",
    params: { startDate: effectiveDate, endDate: effectiveDate },
  });
}

function pushLogMealRoute(effectiveDate: string): void {
  router.push({
    pathname: "/(auth)/(tabs)/(home)/addMeal",
    params: { mealTime: "breakfast", startDate: effectiveDate, endDate: effectiveDate },
  });
}

export function useAiRecommendationActions(params: {
  effectiveDate: string;
  systemTier: NutritionSystemMode;
  recommendation?: AIRecommendation;
  refetch: () => unknown;
}): {
  actionsModel: AiActionsModel;
  handleOpenContextBadgeSource: (badgeId: string) => void;
  handleRefetch: () => void;
  lastCorrelationId: string | null;
} {
  const { effectiveDate, systemTier, recommendation, refetch } = params;
  const [guard] = useState(() => new RequestLifecycleGuard("ai"));
  const [lastCorrelationId, setLastCorrelationId] = useState<string | null>(null);

  useEffect(() => {
    return () => guard.abortActive();
  }, [guard]);

  const handleOpenContextBadgeSource = useCallback(
    (badgeId: string) => {
      const target = resolveAdvisorContextNavigationTarget({
        badgeId,
        effectiveDate,
        systemTier,
        caffeineMg: recommendation?.targetsSnapshot.caffeineMg,
        caffeineLimitMg: recommendation?.targetsSnapshot.caffeineLimitMg,
      });
      registerJumpIntentFromTarget(target);
      router.push({ pathname: target.pathname, params: target.params } as Href);
    },
    [
      effectiveDate,
      recommendation?.targetsSnapshot.caffeineLimitMg,
      recommendation?.targetsSnapshot.caffeineMg,
      systemTier,
    ],
  );

  const handleOpenCompact = useCallback(() => {
    pushCompactRoute(effectiveDate);
  }, [effectiveDate]);

  const handleOpenLogMeal = useCallback(() => {
    pushLogMealRoute(effectiveDate);
  }, [effectiveDate]);

  const handleRefetch = useCallback(() => {
    const token = guard.begin();
    setLastCorrelationId(token.correlationId);
    void Promise.resolve(refetch()).catch(() => {
      // Stale or aborted refetches are guarded by RequestLifecycleGuard.
      guard.isCurrent(token);
    });
  }, [guard, refetch]);

  return {
    handleOpenContextBadgeSource,
    handleRefetch,
    lastCorrelationId,
    actionsModel: {
      onRefetch: handleRefetch,
      onOpenCompact: handleOpenCompact,
      onOpenLogMeal: handleOpenLogMeal,
      onOpenContextBadge: handleOpenContextBadgeSource,
    },
  };
}
