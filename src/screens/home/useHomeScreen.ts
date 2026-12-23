import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from "react";
import { View, type ScrollViewInstance } from "react-native";
import { format } from "date-fns";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import {
  getBuiltInWidgets,
  getUnifiedWidgetRegistry,
  type CustomizableWidget,
} from "@/src/screens/customization/builtInRegistry";
import {
  useCustomizationStore,
  type LayoutItem,
} from "@/src/store/customizationStore";
import {
  readAppUsageSignalsFromStorage,
  useNutritionSystemStore,
} from "@/src/store/nutritionSystemStore";
import {
  evaluateNutritionCapabilities,
  resolveActiveDailyTargets,
} from "@/src/utils/nutritionSystem";
import {
  getFirstParam,
  resolveHomeFocusSection,
} from "@/src/utils/navigation/focusTarget";
import type { HomeDailyTargetsSummary } from "./HomeWidgetRenderer";

type DateRange = {
  startDate: string;
  endDate: string;
};

const EMPTY_LAYOUT: LayoutItem[] = [];

export const useHomeScreen = () => {
  const { i18n } = useTranslation();
  const { customize, focusSection, focusTs } = useLocalSearchParams<{
    customize?: string;
    focusSection?: string | string[];
    focusTs?: string | string[];
  }>();

  const scrollViewRef = useRef<ScrollViewInstance | null>(null);
  const contentRef = useRef<ComponentRef<typeof View> | null>(null);

  const { initializeForDay } = useEntryTimestamp();
  const { colorScheme } = useColorScheme();
  const iconColor = colorScheme === "dark" ? "white" : "black";
  const chevronName: "chevron-back" | "chevron-forward" =
    i18n.dir() === "rtl" ? "chevron-back" : "chevron-forward";

  const resolvedFocusSection = resolveHomeFocusSection(focusSection);
  const resolvedFocusNonce =
    getFirstParam(focusTs) ?? (resolvedFocusSection ?? null);

  const isEditMode = customize === "1";
  const layout = useCustomizationStore((state) =>
    state.isEditing && isEditMode
      ? (state.draftLayouts?.home ?? state.layouts.home ?? EMPTY_LAYOUT)
      : (state.layouts.home ?? EMPTY_LAYOUT),
  );
  const removeItem = useCustomizationStore((state) => state.removeItem);

  const [widgets, setWidgets] = useState<CustomizableWidget[]>(() =>
    getBuiltInWidgets("home"),
  );

  const nutritionState = useNutritionSystemStore((state) => state.state);
  const nutritionPlan = useNutritionSystemStore((state) => state.plan);
  const usageSignalsRevision = useNutritionSystemStore(
    (state) => state.usageSignalsRevision,
  );
  const hydrateNutrition = useNutritionSystemStore((state) => state.hydrate);
  const syncUsageSignals = useNutritionSystemStore(
    (state) => state.syncUsageSignals,
  );

  useEffect(() => {
    hydrateNutrition();
  }, [hydrateNutrition]);

  useFocusEffect(
    useCallback(() => {
      hydrateNutrition();
      syncUsageSignals();
      let active = true;
      void getUnifiedWidgetRegistry("home").then(
        (loaded) => {
          if (active) {
            setWidgets(loaded);
          }
        },
        () => undefined,
      );
      return () => {
        active = false;
      };
    }, [hydrateNutrition, syncUsageSignals]),
  );

  const [selectedDateRange, setSelectedDateRange] = useState<DateRange>(() => {
    const initialDay = format(new Date(), "yyyy-MM-dd");
    return {
      startDate: initialDay,
      endDate: initialDay,
    };
  });

  const handleDateChange = useCallback(
    (date: Date) => {
      if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
        return;
      }
      const selectedDay = format(date, "yyyy-MM-dd");
      setSelectedDateRange((current) =>
        current.startDate === selectedDay && current.endDate === selectedDay
          ? current
          : {
              startDate: selectedDay,
              endDate: selectedDay,
            },
      );
      initializeForDay(selectedDay);
    },
    [initializeForDay],
  );

  const handleHideAddon = useCallback(
    (instanceId: string) => {
      removeItem("home", instanceId);
    },
    [removeItem],
  );

  const appSignals = useMemo(
    () => readAppUsageSignalsFromStorage(),
    // Re-read storage logs on state changes or meal/water signal updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nutritionState.updatedAt, usageSignalsRevision],
  );

  const nutritionEvaluation = useMemo(
    () =>
      evaluateNutritionCapabilities(
        nutritionState,
        nutritionPlan,
        selectedDateRange.startDate,
        appSignals,
      ),
    [nutritionState, nutritionPlan, selectedDateRange.startDate, appSignals],
  );

  const activeTargets = useMemo(
    () =>
      resolveActiveDailyTargets(
        nutritionState,
        nutritionPlan,
        selectedDateRange.startDate,
        nutritionEvaluation,
      ),
    [
      nutritionState,
      nutritionPlan,
      selectedDateRange.startDate,
      nutritionEvaluation,
    ],
  );

  const dailyTargets = useMemo<HomeDailyTargetsSummary>(
    () => ({
      tier: activeTargets.tier,
      tdeeKcal: activeTargets.tdeeKcal,
      bmrKcal: activeTargets.bmrKcal,
      isDayAdjusted: activeTargets.isDayAdjusted,
      dayOfWeek: activeTargets.dayOfWeek,
      hydrationTargetMl: activeTargets.hydrationTargetMl,
    }),
    [
      activeTargets.tier,
      activeTargets.tdeeKcal,
      activeTargets.bmrKcal,
      activeTargets.isDayAdjusted,
      activeTargets.dayOfWeek,
      activeTargets.hydrationTargetMl,
    ],
  );

  return {
    scrollViewRef,
    contentRef,
    isEditMode,
    resolvedFocusSection: resolvedFocusSection ?? null,
    resolvedFocusNonce,
    iconColor,
    chevronName,
    layout,
    widgets,
    selectedDateRange,
    dailyTargets,
    handleDateChange,
    handleHideAddon,
  };
};
