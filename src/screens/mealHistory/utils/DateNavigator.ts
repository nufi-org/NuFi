import { useState } from "react";
import {
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  addDays,
  subDays,
  addWeeks,
  subWeeks,
  addMonths,
  subMonths,
  eachDayOfInterval,
} from "date-fns";

interface DateRangeOverride {
  key: string | null;
  date: Date | null;
}

function useDateRange(
  mode: "daily" | "weekly" | "monthly",
  override?: DateRangeOverride,
) {
  const overrideKey = override?.key ?? null;
  const overrideDate = override?.date ?? null;
  const [dateState, setDateState] = useState<{
    key: string | null;
    date: Date;
  }>(() => ({
    key: overrideDate ? overrideKey : null,
    date: overrideDate ?? new Date(),
  }));

  const currentDate =
    overrideKey !== null && overrideDate !== null && dateState.key !== overrideKey
      ? overrideDate
      : dateState.date;

  const setCurrentDate = (updater: Date | ((prev: Date) => Date)) => {
    setDateState((prev) => {
      const base =
        overrideKey !== null && overrideDate !== null && prev.key !== overrideKey
          ? overrideDate
          : prev.date;
      const nextDate = typeof updater === "function" ? updater(base) : updater;
      return { key: overrideKey, date: nextDate };
    });
  };

  const getDateRange = (date: Date) => {
    let startDate;
    let endDate;

    switch (mode) {
      case "daily":
        startDate = startOfDay(date);
        endDate = endOfDay(date);
        break;
      case "weekly":
        startDate = startOfWeek(date, { weekStartsOn: 1 }); // 1 = Monday
        endDate = endOfWeek(date, { weekStartsOn: 1 }); // 1 = Monday
        break;
      case "monthly":
        startDate = startOfMonth(date);
        endDate = endOfMonth(date);
        break;
      default:
        throw new Error("Invalid mode");
    }

    return { startDate, endDate };
  };

  const { startDate, endDate } = getDateRange(currentDate);

  const days = eachDayOfInterval({ start: startDate, end: endDate });

  const next = () => {
    setCurrentDate((prevDate) => {
      switch (mode) {
        case "daily":
          return addDays(prevDate, 1);
        case "weekly":
          return addWeeks(prevDate, 1);
        case "monthly":
          return addMonths(prevDate, 1);
        default:
          return prevDate;
      }
    });
  };

  const prev = () => {
    setCurrentDate((prevDate) => {
      switch (mode) {
        case "daily":
          return subDays(prevDate, 1);
        case "weekly":
          return subWeeks(prevDate, 1);
        case "monthly":
          return subMonths(prevDate, 1);
        default:
          return prevDate;
      }
    });
  };

  return { currentDate, setCurrentDate, startDate, endDate, days, next, prev };
}

export default useDateRange;
