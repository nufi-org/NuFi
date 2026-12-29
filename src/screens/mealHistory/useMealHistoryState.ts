import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import {
  getFirstParam,
  isValidIsoDateParam,
  resolveMealHistoryFocusSection,
} from "@/src/utils/navigation/focusTarget";
import useDateRange from "./utils/DateNavigator";
import {
  parseMealHistoryDateParam,
  resolveMealHistoryActiveFocus,
  resolveMealHistoryFocusSignature,
  resolveMealHistorySelectedTab,
} from "./mealHistoryModel";

type HistoryTabMode = "daily" | "weekly" | "monthly";

export const useMealHistoryState = () => {
  const params = useLocalSearchParams<{
    date?: string | string[];
    focusSection?: string | string[];
    focusTs?: string | string[];
  }>();
  const dateParam = isValidIsoDateParam(params.date);
  const focusSectionParam = resolveMealHistoryFocusSection(params.focusSection);
  const focusTsParam = getFirstParam(params.focusTs);
  const focusSignature = resolveMealHistoryFocusSignature({
    dateParam,
    focusSectionParam,
    focusTsParam,
  });
  const parsedDateParam = parseMealHistoryDateParam(dateParam);
  const [tabOverride, setTabOverride] = useState<{
    key: string | null;
    tab: HistoryTabMode;
  }>({ key: null, tab: "weekly" });

  const selectedTab = resolveMealHistorySelectedTab({
    dateParam,
    focusSignature,
    tabOverrideKey: tabOverride.key,
    fallbackTab: tabOverride.tab,
  });
  const setSelectedTab = (tab: HistoryTabMode) => {
    setTabOverride({ key: focusSignature, tab });
  };
  const activeFocus = resolveMealHistoryActiveFocus({
    focusSectionParam,
    focusSignature,
  });
  const dateRange = useDateRange(selectedTab, {
    key: focusSignature,
    date: parsedDateParam,
  });

  return {
    selectedTab,
    setSelectedTab,
    activeFocus,
    ...dateRange,
  };
};
