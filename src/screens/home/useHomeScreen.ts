import { useCallback, useRef, type ComponentRef } from "react";
import { View, type ScrollViewInstance } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useColorScheme } from "nativewind";
import { useTranslation } from "react-i18next";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import { useCustomizationStore, type LayoutItem } from "@/src/store/customizationStore";
import {
  getFirstParam,
  resolveHomeFocusSection,
} from "@/src/utils/navigation/focusTarget";
import {
  useHomeDateRange,
  useHomeTargetsModel,
  useHomeWidgetsRegistry,
} from "./useHomeScreenParts";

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
  const widgetsModel = useHomeWidgetsRegistry();
  const { selectedDateRange, handleDateChange } =
    useHomeDateRange(initializeForDay);
  const { dailyTargets } = useHomeTargetsModel({
    nutritionState: widgetsModel.nutritionState,
    nutritionPlan: widgetsModel.nutritionPlan,
    startDate: selectedDateRange.startDate,
    usageSignalsRevision: widgetsModel.usageSignalsRevision,
  });
  const handleHideAddon = useCallback(
    (instanceId: string) => removeItem("home", instanceId),
    [removeItem],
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
    widgets: widgetsModel.widgets,
    selectedDateRange,
    dailyTargets,
    handleDateChange,
    handleHideAddon,
  };
};
