import { useMemo, useState } from "react";
import { formatLocalDayKey } from "@/src/utils/consumedAt";
import type { FoodLogSelection } from "../logsManager";
import { addDaysToLocalDay } from "./helpers";

export type LogSelectionMode =
  | "day"
  | "last7"
  | "last30"
  | "custom"
  | "all";

interface BuildSelectionParams {
  mode: LogSelectionMode;
  today: string;
  day: string;
  startDay: string;
  endDay: string;
}

export const buildCleanupSelection = ({
  mode,
  today,
  day,
  startDay,
  endDay,
}: BuildSelectionParams): FoodLogSelection => {
  if (mode === "all") return { mode: "all" };
  if (mode === "day") return { mode: "day", day };
  if (mode === "last7") {
    return {
      mode: "range",
      startDay: addDaysToLocalDay(today, -6),
      endDay: today,
    };
  }
  if (mode === "last30") {
    return {
      mode: "range",
      startDay: addDaysToLocalDay(today, -29),
      endDay: today,
    };
  }
  return { mode: "range", startDay, endDay };
};

export const useDateRangeSelection = ({
  defaultMode,
  initialStartOffset,
}: {
  defaultMode: LogSelectionMode;
  initialStartOffset: number;
}) => {
  const today = useMemo(() => formatLocalDayKey(new Date()), []);
  const [mode, setMode] = useState<LogSelectionMode>(defaultMode);
  const [day, setDay] = useState(today);
  const [startDay, setStartDay] = useState(
    addDaysToLocalDay(today, initialStartOffset),
  );
  const [endDay, setEndDay] = useState(today);
  const selection = useMemo(
    () =>
      buildCleanupSelection({
        mode,
        today,
        day,
        startDay,
        endDay,
      }),
    [day, endDay, mode, startDay, today],
  );
  return {
    mode,
    setMode,
    day,
    setDay,
    startDay,
    setStartDay,
    endDay,
    setEndDay,
    selection,
  };
};
