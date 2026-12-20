import { useMemo } from "react";
import useAIRecommendation from "@/src/query/hooks/useAIRecommendation";
import useMeals from "@/src/query/hooks/useMeals";
import useWater from "@/src/query/hooks/useWater";
import { useNutritionSystemStore } from "@/src/store/nutritionSystemStore";
import { formatLocalDateKey } from "@/src/utils/nutritionSystem";
import {
  generatePersonalizedDailyTips,
  type PersonalizedDailyTip,
} from "@/src/utils/dailyTips";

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

  const { meals, isLoading: mealsLoading } = useMeals({
    startDate: effectiveDate,
    endDate: effectiveDate,
  });
  const { water } = useWater({ date: effectiveDate });
  const { recommendation } = useAIRecommendation({ date: effectiveDate });

  const waterRecord = water as unknown as
    | { water?: unknown; amount?: unknown }
    | undefined;
  const waterMl =
    typeof waterRecord?.water === "number"
      ? waterRecord.water
      : typeof waterRecord?.amount === "number"
        ? waterRecord.amount
        : 0;

  const tips = useMemo(
    () =>
      generatePersonalizedDailyTips({
        date: effectiveDate,
        nutritionState,
        meals: meals ?? {},
        waterMl,
        aiRecommendation: recommendation ?? null,
        maxTips: 5,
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
    ],
  );

  return {
    tips,
    effectiveDate,
    isLoading: mealsLoading && tips.length === 0,
  };
};

export default useDailyTips;
