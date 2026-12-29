import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import {
  DAYS_OF_WEEK,
  evaluateNutritionCapabilities,
  type CapabilityId,
} from "@/src/utils/nutritionSystem";
import { FocusHighlight } from "@/src/components/FocusHighlight";
import {
  CapabilitiesLockedSection,
  CapabilitiesProgressionNudge,
  CapabilitiesUnlockedSection,
} from "./CapabilitiesInsightsSections";

const CapabilitiesInsightsCard = memo(function CapabilitiesInsightsCard() {
  const { t } = useTranslation();
  const state = useNutritionSystemStore((s) => s.state);
  const plan = useNutritionSystemStore((s) => s.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );
  const setSystemTier = useNutritionSystemStore((s) => s.setSystemTier);
  const dismissProgressionNudge = useNutritionSystemStore(
    (s) => s.dismissProgressionNudge,
  );

  const appSignals = useMemo(
    () => readAppUsageSignalsFromStorage(),
    // Re-read app usage signals when nutrition state updates or meals/water are logged
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [state.updatedAt, usageSignalsRevision],
  );

  const evaluation = useMemo(
    () => evaluateNutritionCapabilities(state, plan, undefined, appSignals),
    [state, plan, appSignals],
  );

  const tier = state.systemTier;
  const unlockedForCurrentView = useMemo(() => {
    if (tier === "standard") return evaluation.unlockedCapabilities;
    if (tier === "recommended") {
      return evaluation.unlockedCapabilities.filter(
        (c) => c.sourceTier === "advanced",
      );
    }
    return [];
  }, [evaluation.unlockedCapabilities, tier]);

  const carbValues = useMemo(
    () => DAYS_OF_WEEK.map((d) => plan.macros.days[d].carbsGrams),
    [plan.macros.days],
  );
  const minCarbs = Math.min(...carbValues);
  const maxCarbs = Math.max(...carbValues);

  const unlockedMap = useMemo(() => {
    const map = new Set<CapabilityId>();
    for (const item of unlockedForCurrentView) {
      map.add(item.id);
    }
    return map;
  }, [unlockedForCurrentView]);

  const showUnlockedCard =
    tier !== "advanced" && unlockedForCurrentView.length > 0;
  const hasLocked = evaluation.lockedCapabilities.length > 0;
  const nudge = evaluation.progressionNudge;
  const progressText = t("nutritionSystem.capabilities.progressCount", {
    unlocked: evaluation.unlockedCount,
    total: evaluation.totalCount,
  });

  return (
    <FocusHighlight id="capabilities" className="gap-4">
      {showUnlockedCard ? (
        <CapabilitiesUnlockedSection
          unlockedMap={unlockedMap}
          plan={plan}
          minCarbs={minCarbs}
          maxCarbs={maxCarbs}
          unlockedCount={evaluation.unlockedCount}
          totalCount={evaluation.totalCount}
        />
      ) : null}

      {hasLocked ? (
        <CapabilitiesLockedSection
          lockedCapabilities={evaluation.lockedCapabilities}
          progressText={progressText}
          defaultExpanded={tier === "standard" && unlockedForCurrentView.length === 0}
        />
      ) : null}

      {nudge ? (
        <CapabilitiesProgressionNudge
          nudge={nudge}
          onAccept={() => setSystemTier(nudge.targetTier)}
          onDismiss={() => dismissProgressionNudge(nudge.targetTier)}
        />
      ) : null}
    </FocusHighlight>
  );
});

export default CapabilitiesInsightsCard;
