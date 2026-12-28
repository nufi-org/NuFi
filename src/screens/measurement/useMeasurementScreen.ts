import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useColorScheme } from "nativewind";
import useFoodDetails from "@/src/query/hooks/useFoodDetails";
import useInsertMeal, {
  type InsertMealVariables,
} from "@/src/query/hooks/useInsertMeal";
import { useEntryTimestamp } from "@/src/context/EntryTimestampContext";
import { useCustomizationStore } from "@/src/store/customizationStore";
import type { NormalizedConsumedAt } from "@/src/utils/consumedAt";
import { getUsdaCategoryInfo } from "@/src/utils/usdaDatabase";
import {
  applyMeasurementAmountChange,
  buildMeasurementList,
  calculateMeasurementTotals,
  getParam,
  resolveCategoryIconName,
  type MeasurementRouteParams,
} from "./constants";

const HOME_ROUTE = "/(auth)/(tabs)/(home)";
const HAND_PORTION_WIDGET_ID = "nutrition.hand_portion_widget";

export const buildInsertMealVariables = (
  foodId: string,
  mealTime: string,
  multiplier: number,
  timestampPayload: NormalizedConsumedAt,
): InsertMealVariables => ({
  foods: [{ id: foodId, multiplier }],
  mealTime,
  date: timestampPayload.date,
  consumedAt: timestampPayload.consumedAt,
  timezone: timestampPayload.timezone,
  utcOffsetMinutes: timestampPayload.utcOffsetMinutes,
});

export type HandWidgetFood = {
  id: string;
  fdcId: number | null;
  categoryId: number;
  nameEn: string;
  nameAr: string;
  source?: "foundation" | "fndds" | "sr_legacy" | "addon";
};

export const useMeasurementScreen = () => {
  const params = useLocalSearchParams<MeasurementRouteParams>();
  const food = getParam(params.food);
  const mealTime = getParam(params.mealTime) ?? "breakfast";
  const startDate = getParam(params.startDate);
  const preserveTimestamp = getParam(params.preserveTimestamp) === "1";

  const { initializeForDay, getSubmitPayload, resetToNow } =
    useEntryTimestamp();
  const { colorScheme } = useColorScheme();
  const { foodDetails } = useFoodDetails(food);
  const { t, i18n } = useTranslation();
  const isArabic = Boolean(i18n.language?.startsWith("ar"));

  const isMountedRef = useRef(true);
  const pendingSubmitRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!preserveTimestamp) {
      initializeForDay(startDate);
    }
  }, [initializeForDay, preserveTimestamp, startDate]);

  const [amountsByFood, setAmountsByFood] = useState<
    Record<string, Record<string, number>>
  >({});
  const [handOverrideByFood, setHandOverrideByFood] = useState<
    Record<string, number | null>
  >({});

  const foodKey = food ?? "";
  const amounts = useMemo(
    () => amountsByFood[foodKey] ?? {},
    [amountsByFood, foodKey],
  );
  const activeHandOverrideGrams = handOverrideByFood[foodKey] ?? null;

  const measurementLayout = useCustomizationStore(
    (state) => state.layouts.measurement,
  );
  const handWidgetLayoutItem = measurementLayout?.find(
    (item) => item.widgetId === HAND_PORTION_WIDGET_ID,
  );
  const isHandWidgetVisible = handWidgetLayoutItem
    ? handWidgetLayoutItem.visible
    : true;
  const handWidgetSize = handWidgetLayoutItem?.size ?? "full";

  const measurements = useMemo(
    () => buildMeasurementList(foodDetails?.measurements, amounts),
    [foodDetails?.measurements, amounts],
  );

  const { rawWeight, totalWeight, totalCalories, multiplier } = useMemo(
    () =>
      calculateMeasurementTotals(
        measurements,
        activeHandOverrideGrams,
        foodDetails?.energy ?? 0,
      ),
    [measurements, activeHandOverrideGrams, foodDetails?.energy],
  );

  const initialVariables = useMemo(
    () =>
      buildInsertMealVariables(
        foodKey,
        mealTime,
        multiplier,
        getSubmitPayload(),
      ),
    [foodKey, mealTime, multiplier, getSubmitPayload],
  );

  const { insertMeal, isPending, isSuccess, isError } =
    useInsertMeal(initialVariables);

  useEffect(() => {
    if (!pendingSubmitRef.current) return;
    if (isSuccess) {
      pendingSubmitRef.current = false;
      resetToNow();
      if (isMountedRef.current) {
        router.replace(HOME_ROUTE);
      }
      return;
    }
    if (isError) {
      pendingSubmitRef.current = false;
    }
  }, [isSuccess, isError, resetToNow]);

  const handleAmountChange = useCallback(
    (key: string, delta: number) => {
      setHandOverrideByFood((prev) => ({
        ...prev,
        [foodKey]: null,
      }));
      setAmountsByFood((previousByFood) =>
        applyMeasurementAmountChange(previousByFood, foodKey, key, delta),
      );
    },
    [foodKey],
  );

  const handleApplyHandEstimate = useCallback(
    (grams: number) => {
      setHandOverrideByFood((prev) => ({
        ...prev,
        [foodKey]: grams,
      }));
    },
    [foodKey],
  );

  const handleSwitchToGrams = useCallback(() => {
    setHandOverrideByFood((prev) => ({
      ...prev,
      [foodKey]: null,
    }));
  }, [foodKey]);

  const handleSubmitMeal = useCallback((): boolean => {
    if (isPending || pendingSubmitRef.current) {
      return false;
    }

    if (rawWeight <= 0 || multiplier <= 0) {
      Alert.alert(t("home.addMeal.MEASUREMENTS.NO_MEASUREMENT"));
      return false;
    }

    const freshTimestampPayload = getSubmitPayload();
    const submitVariables = buildInsertMealVariables(
      foodKey,
      mealTime,
      multiplier,
      freshTimestampPayload,
    );
    pendingSubmitRef.current = true;
    insertMeal(submitVariables);
    return true;
  }, [
    isPending,
    rawWeight,
    multiplier,
    t,
    getSubmitPayload,
    foodKey,
    mealTime,
    insertMeal,
  ]);

  const displayName = isArabic
    ? foodDetails?.name_ar || foodDetails?.name || foodDetails?.foodName || ""
    : foodDetails?.name_en || foodDetails?.name || foodDetails?.foodName || "";

  const categoryInfo = useMemo(
    () =>
      getUsdaCategoryInfo(
        foodDetails?.category_id ?? foodDetails?.wweia_category_number,
        i18n.language,
      ),
    [foodDetails?.category_id, foodDetails?.wweia_category_number, i18n.language],
  );

  const categoryIconName = useMemo(
    () => resolveCategoryIconName(categoryInfo.icon),
    [categoryInfo.icon],
  );

  const categoryTitle = isArabic
    ? foodDetails?.category_ar ||
      categoryInfo.name ||
      foodDetails?.category_description
    : foodDetails?.category_description ||
      categoryInfo.name ||
      foodDetails?.category_ar;

  const handWidgetFood = useMemo<HandWidgetFood | null>(() => {
    if (!foodDetails) return null;
    const numericId = foodKey.startsWith("usda-")
      ? Number(foodKey.slice(5))
      : NaN;
    return {
      id: foodKey,
      fdcId:
        foodKey.startsWith("usda-") &&
        Number.isSafeInteger(numericId) &&
        numericId > 0
          ? numericId
          : null,
      categoryId:
        foodDetails.category_id ?? foodDetails.wweia_category_number ?? 0,
      nameEn:
        foodDetails.name_en || foodDetails.name || foodDetails.foodName || "",
      nameAr: foodDetails.name_ar || "",
      source:
        foodDetails.food_source === "foundation" ||
        foodDetails.food_source === "fndds" ||
        foodDetails.food_source === "sr_legacy" ||
        foodDetails.food_source === "addon"
          ? foodDetails.food_source
          : undefined,
    };
  }, [foodDetails, foodKey]);

  return {
    t,
    isArabic,
    colorScheme,
    displayName,
    highResImage: foodDetails?.highResImage,
    categoryIconName,
    categoryTitle,
    measurements,
    totalWeight,
    totalCalories,
    isHandWidgetVisible,
    handWidgetSize,
    handWidgetFood,
    activeHandOverrideGrams,
    isSubmitting: isPending,
    handleAmountChange,
    handleApplyHandEstimate,
    handleSwitchToGrams,
    handleSubmitMeal,
  };
};
