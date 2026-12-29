import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import type { NutritionSystemMode } from "@/src/types/nutritionSystem";
import {
  buildSummaryStripItems,
  resolveSummaryMetrics,
  resolveSummarySubtitle,
} from "./nutritionSystemControllerModel";

export function useNutritionSystemSummary(systemTier: NutritionSystemMode) {
  const { t } = useTranslation();
  const standardBmrKcal = useNutritionSystemStore((s) => s.plan.standard.bmrKcal);
  const standardTdeeKcal = useNutritionSystemStore(
    (s) => s.plan.standard.tdeeKcal,
  );
  const standardTargetKcal = useNutritionSystemStore(
    (s) => s.plan.standard.targetCalories,
  );
  const recommendedBmrKcal = useNutritionSystemStore(
    (s) => s.plan.recommended.combinedBmrKcal,
  );
  const recommendedTdeeKcal = useNutritionSystemStore(
    (s) => s.plan.recommended.tdeeKcal,
  );
  const recommendedTargetKcal = useNutritionSystemStore(
    (s) => s.plan.recommended.targetCalories,
  );
  const combinedBmrKcal = useNutritionSystemStore(
    (s) => s.plan.energy.combinedBmrKcal,
  );
  const weeklyAverageTdeeKcal = useNutritionSystemStore(
    (s) => s.plan.energy.weeklyAverageTdeeKcal,
  );
  const weeklyAverageTargetKcal = useNutritionSystemStore(
    (s) => s.plan.macros.weeklyAverageTargetKcal,
  );

  const summaryItems = useMemo(
    () =>
      buildSummaryStripItems({
        tier: systemTier,
        t,
        metrics: resolveSummaryMetrics({
          tier: systemTier,
          standardBmr: standardBmrKcal,
          standardTdee: standardTdeeKcal,
          standardTarget: standardTargetKcal,
          recommendedBmr: recommendedBmrKcal,
          recommendedTdee: recommendedTdeeKcal,
          recommendedTarget: recommendedTargetKcal,
          combinedBmr: combinedBmrKcal,
          weeklyTdee: weeklyAverageTdeeKcal,
          weeklyTarget: weeklyAverageTargetKcal,
        }),
      }),
    [
      systemTier,
      t,
      standardBmrKcal,
      standardTdeeKcal,
      standardTargetKcal,
      recommendedBmrKcal,
      recommendedTdeeKcal,
      recommendedTargetKcal,
      combinedBmrKcal,
      weeklyAverageTdeeKcal,
      weeklyAverageTargetKcal,
    ],
  );

  const subtitle = useMemo(
    () => resolveSummarySubtitle(systemTier, t),
    [systemTier, t],
  );

  return { summaryItems, subtitle };
}
