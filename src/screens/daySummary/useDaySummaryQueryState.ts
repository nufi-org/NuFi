import { format } from "date-fns";
import { getDateLocale } from "@/src/i18n/dateLocale";
import useMeals from "@/src/query/hooks/useMeals";
import useWater from "@/src/query/hooks/useWater";
import {
  parseLocalDateKey,
  resolveEffectiveEndDate,
  resolveEffectiveStartDate,
} from "./daySummaryItemModel";

export function useDaySummaryQueryState(params: {
  startDate: string;
  endDate: string;
  language: string;
}) {
  const effectiveStartDate = resolveEffectiveStartDate(params.startDate);
  const effectiveEndDate = resolveEffectiveEndDate(
    params.endDate,
    effectiveStartDate,
  );
  const formattedDate = format(parseLocalDateKey(effectiveStartDate), "PPP", {
    locale: getDateLocale(params.language),
  });
  const { meals } = useMeals({
    startDate: effectiveStartDate,
    endDate: effectiveEndDate,
  });
  const { water } = useWater({ date: effectiveStartDate });
  return { effectiveStartDate, effectiveEndDate, formattedDate, meals, water };
}
