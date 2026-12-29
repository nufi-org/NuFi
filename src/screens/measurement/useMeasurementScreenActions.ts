import { useCallback, useEffect, useMemo, useRef } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import type { TFunction } from "i18next";
import useInsertMeal from "@/src/query/hooks/useInsertMeal";
import { applyMeasurementAmountChange } from "./constants";
import { buildInsertMealVariables, resolveHomeRoute } from "./measurementScreenDisplay";

interface MeasurementActionOptions {
  foodKey: string;
  mealTime: string;
  multiplier: number;
  rawWeight: number;
  t: TFunction;
  getSubmitPayload: ReturnType<typeof import("@/src/context/EntryTimestampContext").useEntryTimestamp>["getSubmitPayload"];
  resetToNow: () => void;
  setAmountsByFood: React.Dispatch<React.SetStateAction<Record<string, Record<string, number>>>>;
  setHandOverrideByFood: React.Dispatch<React.SetStateAction<Record<string, number | null>>>;
}

interface PendingSubmitOptions {
  isSuccess: boolean;
  isError: boolean;
  pendingSubmitRef: React.MutableRefObject<boolean>;
  isMountedRef: React.MutableRefObject<boolean>;
  resetToNow: () => void;
}

const usePendingSubmitCompletion = (options: PendingSubmitOptions) => {
  const { isSuccess, isError, pendingSubmitRef, isMountedRef, resetToNow } = options;
  useEffect(() => {
    if (!pendingSubmitRef.current) return;
    if (isSuccess) {
      pendingSubmitRef.current = false;
      resetToNow();
      if (isMountedRef.current) router.replace(resolveHomeRoute());
      return;
    }
    if (isError) pendingSubmitRef.current = false;
  }, [isSuccess, isError, resetToNow, pendingSubmitRef, isMountedRef]);
};

interface SubmitInsertion {
  insertMeal: (variables: ReturnType<typeof buildInsertMealVariables>) => void;
  isPending: boolean;
}

const useMeasurementHandlers = (
  options: MeasurementActionOptions,
  submitState: {
    insertMeal: SubmitInsertion["insertMeal"];
    isPending: boolean;
    pendingSubmitRef: React.MutableRefObject<boolean>;
  },
) => {
  const {
    foodKey, mealTime, multiplier, rawWeight, t, getSubmitPayload,
    setAmountsByFood, setHandOverrideByFood,
  } = options;
  const { insertMeal, isPending, pendingSubmitRef } = submitState;

  const clearHandOverride = useCallback(() => {
    setHandOverrideByFood((prev) => ({ ...prev, [foodKey]: null }));
  }, [foodKey, setHandOverrideByFood]);

  const handleAmountChange = useCallback(
    (key: string, delta: number) => {
      clearHandOverride();
      setAmountsByFood((previousByFood) =>
        applyMeasurementAmountChange(previousByFood, foodKey, key, delta),
      );
    },
    [clearHandOverride, foodKey, setAmountsByFood],
  );
  const handleApplyHandEstimate = useCallback(
    (grams: number) => setHandOverrideByFood((prev) => ({ ...prev, [foodKey]: grams })),
    [foodKey, setHandOverrideByFood],
  );
  const handleSwitchToGrams = useCallback(() => clearHandOverride(), [clearHandOverride]);

  const handleSubmitMeal = useCallback((): boolean => {
    if (isPending || pendingSubmitRef.current) return false;
    if (rawWeight <= 0 || multiplier <= 0) {
      Alert.alert(t("home.addMeal.MEASUREMENTS.NO_MEASUREMENT"));
      return false;
    }
    const submitVariables = buildInsertMealVariables(
      foodKey,
      mealTime,
      multiplier,
      getSubmitPayload(),
    );
    pendingSubmitRef.current = true;
    insertMeal(submitVariables);
    return true;
  }, [isPending, rawWeight, multiplier, t, getSubmitPayload, foodKey, mealTime, insertMeal, pendingSubmitRef]);

  return { handleAmountChange, handleApplyHandEstimate, handleSwitchToGrams, handleSubmitMeal };
};

export const useMeasurementScreenActions = (options: MeasurementActionOptions) => {
  const { foodKey, mealTime, multiplier, getSubmitPayload, resetToNow } = options;
  const isMountedRef = useRef(true);
  const pendingSubmitRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const initialVariables = useMemo(
    () => buildInsertMealVariables(foodKey, mealTime, multiplier, getSubmitPayload()),
    [foodKey, mealTime, multiplier, getSubmitPayload],
  );
  const insertion = useInsertMeal(initialVariables);
  usePendingSubmitCompletion({
    isSuccess: insertion.isSuccess,
    isError: insertion.isError,
    pendingSubmitRef,
    isMountedRef,
    resetToNow,
  });
  const handlers = useMeasurementHandlers(options, {
    insertMeal: insertion.insertMeal,
    isPending: insertion.isPending,
    pendingSubmitRef,
  });

  return { isSubmitting: insertion.isPending, ...handlers };
};
