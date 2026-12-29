import type { TFunction } from "i18next";
import type { MealHistoryFocusSectionId } from "@/src/utils/navigation/focusTarget";

export const resolveMealHistoryFocusSignature = ({
  dateParam,
  focusSectionParam,
  focusTsParam,
}: {
  dateParam?: string | null;
  focusSectionParam?: MealHistoryFocusSectionId | null;
  focusTsParam?: string | null;
}): string | null => {
  if (!dateParam && !focusSectionParam) return null;
  if (focusTsParam) return focusTsParam;
  return `${dateParam ?? ""}:${focusSectionParam ?? ""}`;
};

export const parseMealHistoryDateParam = (dateParam?: string | null): Date | null => {
  if (!dateParam) return null;
  const [y, m, d] = dateParam.split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const resolveMealHistorySelectedTab = ({
  dateParam,
  focusSignature,
  tabOverrideKey,
  fallbackTab,
}: {
  dateParam?: string | null;
  focusSignature: string | null;
  tabOverrideKey: string | null;
  fallbackTab: "daily" | "weekly" | "monthly";
}): "daily" | "weekly" | "monthly" => {
  if (!dateParam) return fallbackTab;
  if (!focusSignature) return fallbackTab;
  if (tabOverrideKey === focusSignature) return fallbackTab;
  return "daily";
};

export const resolveMealHistoryActiveFocus = ({
  focusSectionParam,
  focusSignature,
}: {
  focusSectionParam?: MealHistoryFocusSectionId | null;
  focusSignature: string | null;
}): { id: MealHistoryFocusSectionId; nonce: string } | null => {
  if (!focusSectionParam) return null;
  if (!focusSignature) return null;
  return { id: focusSectionParam, nonce: focusSignature };
};

export const resolveMealHistoryDisplayDate = (
  selectedTab: "daily" | "weekly" | "monthly",
  startDate: Date,
  currentDate: Date,
): Date => (selectedTab === "daily" ? startDate : currentDate);

export const resolveHasHistoricalLock = ({
  selectedDateKey,
  todayDateKey,
  targetSnapshotsByDate,
}: {
  selectedDateKey: string;
  todayDateKey: string;
  targetSnapshotsByDate: Record<string, unknown>;
}): boolean => {
  if (selectedDateKey >= todayDateKey) return false;
  return Boolean(targetSnapshotsByDate[selectedDateKey]);
};

export const shouldShowMealHistorySmoothingRow = (
  evaluatedDays: number,
  hasHistoricalLock: boolean,
): boolean => {
  if (evaluatedDays > 0) return true;
  return hasHistoricalLock;
};

export const resolveMealHistoryTrendText = ({
  t,
  trendStatus,
  overageStreakDays,
}: {
  t: TFunction;
  trendStatus: string;
  overageStreakDays: number;
}): string => {
  if (trendStatus === "multi_day_overage") {
    return t("mealHistory.trendMultiDayOverage", { days: overageStreakDays });
  }
  if (trendStatus === "mild_overage") return t("mealHistory.trendMildOverage");
  return t("mealHistory.trendBalanced");
};
