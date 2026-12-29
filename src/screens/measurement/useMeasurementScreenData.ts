import { useEffect, useMemo, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import useFoodDetails from "@/src/query/hooks/useFoodDetails";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import { useCustomizationStore } from "@/src/store/customizationStore";
import {
  buildMeasurementList,
  calculateMeasurementTotals,
  getParam,
  type MeasurementRouteParams,
} from "./constants";
import { resolveMeasurementDisplayMeta } from "./measurementScreenDisplay";

const HAND_PORTION_WIDGET_ID = "nutrition.hand_portion_widget";

const resolveRouteParams = (params: MeasurementRouteParams) => ({
  foodKey: getParam(params.food) ?? "",
  mealTime: getParam(params.mealTime) ?? "breakfast",
  startDate: getParam(params.startDate),
  preserveTimestamp: getParam(params.preserveTimestamp) === "1",
});

const useMeasurementAmounts = (foodKey: string) => {
  const [amountsByFood, setAmountsByFood] = useState<
    Record<string, Record<string, number>>
  >({});
  const [handOverrideByFood, setHandOverrideByFood] = useState<
    Record<string, number | null>
  >({});
  const amounts = useMemo(
    () => amountsByFood[foodKey] ?? {},
    [amountsByFood, foodKey],
  );
  const activeHandOverrideGrams = handOverrideByFood[foodKey] ?? null;
  return {
    amounts,
    activeHandOverrideGrams,
    setAmountsByFood,
    setHandOverrideByFood,
  };
};

const useMeasurementLayoutState = () => {
  const measurementLayout = useCustomizationStore((state) => state.layouts.measurement);
  const handWidgetLayoutItem = measurementLayout?.find(
    (item) => item.widgetId === HAND_PORTION_WIDGET_ID,
  );
  return {
    isHandWidgetVisible: handWidgetLayoutItem ? handWidgetLayoutItem.visible : true,
    handWidgetSize: handWidgetLayoutItem?.size ?? "full",
  };
};

export const useMeasurementScreenData = () => {
  const params = useLocalSearchParams<MeasurementRouteParams>();
  const { foodKey, mealTime, startDate, preserveTimestamp } = resolveRouteParams(params);
  const timestamp = useEntryTimestamp();
  const { initializeForDay } = timestamp;
  const { colorScheme } = useColorScheme();
  const { foodDetails } = useFoodDetails(foodKey);
  const { t, i18n } = useTranslation();
  const isArabic = Boolean(i18n.language?.startsWith("ar"));

  useEffect(() => {
    if (!preserveTimestamp) initializeForDay(startDate);
  }, [preserveTimestamp, startDate, initializeForDay]);

  const {
    amounts,
    activeHandOverrideGrams,
    setAmountsByFood,
    setHandOverrideByFood,
  } = useMeasurementAmounts(foodKey);
  const { isHandWidgetVisible, handWidgetSize } = useMeasurementLayoutState();

  const measurements = useMemo(
    () => buildMeasurementList(foodDetails?.measurements, amounts),
    [foodDetails?.measurements, amounts],
  );
  const totals = useMemo(
    () => calculateMeasurementTotals(measurements, activeHandOverrideGrams, foodDetails?.energy ?? 0),
    [measurements, activeHandOverrideGrams, foodDetails?.energy],
  );
  const displayMeta = useMemo(
    () => resolveMeasurementDisplayMeta({
      foodKey,
      foodDetails,
      isArabic,
      language: i18n.language,
    }),
    [foodDetails, foodKey, i18n.language, isArabic],
  );

  return {
    t,
    isArabic,
    colorScheme,
    foodKey,
    mealTime,
    foodDetails,
    timestamp,
    setAmountsByFood,
    setHandOverrideByFood,
    activeHandOverrideGrams,
    measurements,
    totals,
    isHandWidgetVisible,
    handWidgetSize,
    ...displayMeta,
  };
};
