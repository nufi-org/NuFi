import { useEffect, useMemo, useState } from "react";
import useAIRecommendation from "@/src/query/hooks/useAIRecommendation";
import useMeals from "@/src/query/hooks/useMeals";
import useWater from "@/src/query/hooks/useWater";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem";
import {
  generatePersonalizedDailyTips,
  type PersonalizedDailyTip,
} from "@/src/utils/dailyTips";
import {
  readRetiredDailyTipIds,
  subscribeRetiredDailyTips,
} from "@/src/utils/dailyTips/retiredTipsStorage";
import { computeMealSnapshotHash } from "@/src/utils/aiRecommendations";

export interface UseDailyTipsResult {
  tips: PersonalizedDailyTip[];
  effectiveDate: string;
  isLoading: boolean;
}

const useDailyTips = (date?: string): UseDailyTipsResult => {
  const effectiveDate =
    date && /^\d{4}-\d{2}-\d{2}/.test(date)
      ? date.slice(0, 10)
      : formatLocalDateKey(new Date());

  const nutritionState = useNutritionSystemStore((s) => s.state);
  const usageSignalsRevision = useNutritionSystemStore(
    (s) => s.usageSignalsRevision,
  );
  const [retiredTipIds, setRetiredTipIds] = useState<string[]>(() =>
    readRetiredDailyTipIds(),
  );

  useEffect(() => {
    return subscribeRetiredDailyTips(() => {
      setRetiredTipIds(readRetiredDailyTipIds());
    });
  }, []);

  const { meals, isLoading: mealsLoading } = useMeals({
    startDate: effectiveDate,
    endDate: effectiveDate,
  });
  const { water } = useWater({ date: effectiveDate });

  const waterRecord = water as unknown as
    | { water?: unknown; amount?: unknown }
    | undefined;
  const waterMl =
    typeof waterRecord?.water === "number"
      ? waterRecord.water
      : typeof waterRecord?.amount === "number"
        ? waterRecord.amount
        : 0;

  const mealSnapshotHash = useMemo(
    () => computeMealSnapshotHash(meals ?? {}, waterMl),
    [meals, waterMl],
  );

  const { recommendation } = useAIRecommendation({
    date: effectiveDate,
    surfaceScope: "daily_tips",
    mealSnapshotHash,
  });

  const tips = useMemo(
    () =>
      generatePersonalizedDailyTips({
        date: effectiveDate,
        nutritionState,
        meals: meals ?? {},
        waterMl,
        aiRecommendation: recommendation ?? null,
        maxTips: 5,
        retiredTipIds,
      }),
    // usageSignalsRevision ensures immediate recompute when meals/water/preferences change
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      effectiveDate,
      nutritionState,
      meals,
      waterMl,
      recommendation,
      usageSignalsRevision,
      retiredTipIds,
    ],
  );

  return {
    tips,
    effectiveDate,
    isLoading: mealsLoading && tips.length === 0,
  };
};

export default useDailyTips;
