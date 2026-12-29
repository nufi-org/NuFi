import { useCallback, useEffect, useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import type { TFunction } from "i18next";
import useInsertMeal from "@/src/query/hooks/useInsertMeal";
import type { FoodToInsert } from "@/src/utils/services";
import {
  recordCommittedMealRouting,
  saveHistoricalTargetSnapshot,
} from "./mealRoutingStore";
import {
  buildCommitMealDraftSummary,
  deriveMealDraftState,
  validateMealSaveDraft,
} from "./addMealDraftMachine";
import type { SelectedMealFood } from "./selectionUtils";

interface EntrySubmitPayload {
  date: Date;
  day: string;
  consumedAt: string;
  timezone?: string;
  utcOffsetMinutes?: number;
}

export interface UseAddMealSubmissionOptions {
  selectedItems: SelectedMealFood[];
  isSupplementCategory: boolean;
  effectiveMealTime: ReturnType<typeof deriveMealDraftState>["effectiveMealTime"];
  liveSnapshot: ReturnType<typeof deriveMealDraftState>["liveSnapshot"];
  entryConsumedAt: Date;
  getSubmitPayload: () => EntrySubmitPayload;
  resetToNow: () => void;
  todayDateKey: string;
  t: TFunction;
}

const HOME_ROUTE = "/(auth)/(tabs)/(home)";

const navigateAfterSave = () => {
  if (typeof router.canGoBack !== "function") {
    router.replace(HOME_ROUTE);
    return;
  }
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace(HOME_ROUTE);
};

const notifyMealSaveError = (options: {
  isSaveError: boolean;
  error: Error | null;
  isSupplementCategory: boolean;
  t: TFunction;
}) => {
  const { isSaveError, error, isSupplementCategory, t } = options;
  if (!isSaveError) return;
  if (!error) return;
  if (isSupplementCategory) return;
  Alert.alert(t("home.addMeal.ERROR_TITLE"), error.message);
};

const showMealValidationError = (options: {
  validation: ReturnType<typeof validateMealSaveDraft>;
  translate: TFunction;
}) => {
  const { validation, translate } = options;
  if (validation.ok) return;
  if (validation.reason !== "empty") return;
  Alert.alert(
    translate("home.addMeal.SELECT_FOOD_TITLE"),
    translate("home.addMeal.SELECT_FOOD_MESSAGE"),
  );
};

const commitMealSave = (options: {
  selectedItems: SelectedMealFood[];
  effectiveMealTime: UseAddMealSubmissionOptions["effectiveMealTime"];
  liveSnapshot: UseAddMealSubmissionOptions["liveSnapshot"];
  payload: EntrySubmitPayload;
  todayDateKey: string;
  insertMeal: (payload: ReturnType<typeof buildCommitMealDraftSummary>["insertPayload"]) => void;
}) => {
  const { selectedItems, effectiveMealTime, liveSnapshot, payload, todayDateKey, insertMeal } =
    options;
  const summary = buildCommitMealDraftSummary({
    selectedItems,
    effectiveMealTime,
    liveSnapshot,
    payload,
    todayDateKey,
    nowIso: new Date().toISOString(),
  });
  saveHistoricalTargetSnapshot(summary.historicalSnapshot, todayDateKey);
  for (const record of summary.routingRecords) {
    recordCommittedMealRouting(record);
  }
  insertMeal(summary.insertPayload);
};

const resolveEffectiveSupplementSaveError = (options: {
  supplementSaveError: string | null;
  isSupplementCategory: boolean;
  isSaveError: boolean;
  error: Error | null;
  translate: TFunction;
}): string | null => {
  const { supplementSaveError, isSupplementCategory, isSaveError, error, translate } =
    options;
  if (supplementSaveError) return supplementSaveError;
  if (!isSupplementCategory) return null;
  if (!isSaveError) return null;
  if (!error) return null;
  return error.message || translate("home.addMeal.ERROR_SAVE_SUPPLEMENT");
};

const buildSupplementInsertRequest = (options: {
  supplementFoods: FoodToInsert[];
  payload: EntrySubmitPayload;
}) => ({
  foods: options.supplementFoods,
  mealTime: "supplements" as const,
  date: options.payload.date,
  consumedAt: options.payload.consumedAt,
  timezone: options.payload.timezone,
  utcOffsetMinutes: options.payload.utcOffsetMinutes,
});

export const useAddMealSubmission = (options: UseAddMealSubmissionOptions) => {
  const { selectedItems, isSupplementCategory, effectiveMealTime, liveSnapshot, entryConsumedAt, getSubmitPayload, resetToNow, todayDateKey, t } =
    options;
  const [supplementSaveError, setSupplementSaveError] = useState<string | null>(null);
  const { insertMeal, isPending, isSuccess, isError: isSaveError, error } = useInsertMeal({
    foods: selectedItems.map((entry) => ({
      id: entry.food.id,
      multiplier: entry.quantity,
    })),
    mealTime: isSupplementCategory ? "supplements" : effectiveMealTime,
    date: entryConsumedAt,
  });

  useEffect(() => {
    if (!isSuccess) return;
    resetToNow();
    navigateAfterSave();
  }, [isSuccess, resetToNow]);
  useEffect(() => {
    notifyMealSaveError({ isSaveError, error, isSupplementCategory, t });
  }, [error, isSaveError, isSupplementCategory, t]);

  const handleSave = () => {
    const validation = validateMealSaveDraft(selectedItems, isPending);
    if (!validation.ok) {
      showMealValidationError({ validation, translate: t });
      return;
    }
    commitMealSave({
      selectedItems,
      effectiveMealTime,
      liveSnapshot,
      payload: getSubmitPayload(),
      todayDateKey,
      insertMeal,
    });
  };

  const handleSaveSupplements = useCallback(
    (supplementFoods: FoodToInsert[]) => {
      if (isPending) return;
      setSupplementSaveError(null);
      insertMeal(
        buildSupplementInsertRequest({
          supplementFoods,
          payload: getSubmitPayload(),
        }),
      );
    },
    [getSubmitPayload, insertMeal, isPending],
  );
  const handleInvalidSupplementDate = useCallback(() => {
    setSupplementSaveError(t("home.addMeal.INVALID_DATE"));
  }, [t]);
  const effectiveSupplementSaveError = resolveEffectiveSupplementSaveError({
    supplementSaveError,
    isSupplementCategory,
    isSaveError,
    error,
    translate: t,
  });

  return {
    isPending,
    effectiveSupplementSaveError,
    setSupplementSaveError,
    handleSave,
    handleSaveSupplements,
    handleInvalidSupplementDate,
  };
};
