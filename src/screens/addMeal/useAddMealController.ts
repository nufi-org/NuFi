import { useCallback, useMemo } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { useModeTokens } from "@/src/modes/useModeTokens";
import type { Food as FoodType } from "@/src/query/hooks/useFoodSearch";
import {
  getFirstParam,
  resolveAddMealFocusSection,
} from "@/src/utils/navigation/focusTarget";
import { useProportionalScale } from "@/src/utils/scaling";
import type { MealTime } from "./constants";
import { getMealTimeMeta } from "./selectionUtils";
import { useAddMealDraftController } from "./useAddMealDraftController";
import { useAddMealFoodSelection } from "./useAddMealFoodSelection";

const buildAddMealControllerResult = (params: {
  isRTL: boolean;
  emptyAnimSize: number;
  resolvedFocusSection: ReturnType<typeof resolveAddMealFocusSection>;
  resolvedFocusNonce: string | null;
  isSupplementCategory: boolean;
  isQuickAddMode: boolean;
  mealMeta: ReturnType<typeof getMealTimeMeta>;
  selection: ReturnType<typeof useAddMealFoodSelection>;
  draft: ReturnType<typeof useAddMealDraftController>;
  handleLongPress: (food: FoodType) => void;
}) => {
  const { getSubmitPayload: _getSubmitPayload, ...draftFields } = params.draft;
  return {
    isRTL: params.isRTL,
    emptyAnimSize: params.emptyAnimSize,
    resolvedFocusSection: params.resolvedFocusSection,
    resolvedFocusNonce: params.resolvedFocusNonce,
    isSupplementCategory: params.isSupplementCategory,
    isQuickAddMode: params.isQuickAddMode,
    mealMeta: params.mealMeta,
    ...params.selection,
    ...draftFields,
    handleLongPress: params.handleLongPress,
  };
};

export const useAddMealController = () => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const { responsiveSize } = useProportionalScale();
  const tokens = useModeTokens();
  const emptyAnimSize = responsiveSize(200, { min: 140, max: 240 });
  const { mealTime, startDate, focusSection, focusTs, quickAdd } =
    useLocalSearchParams<{
      mealTime: MealTime;
      startDate: string;
      endDate: string;
      focusSection?: string | string[];
      focusTs?: string | string[];
      quickAdd?: string | string[];
    }>();
  const isQuickAddMode =
    tokens.quickAdd || getFirstParam(quickAdd) === "1";
  const resolvedFocusSection = resolveAddMealFocusSection(focusSection);
  const resolvedFocusNonce = getFirstParam(focusTs) ?? null;
  const isSupplementCategory = mealTime === "supplements";
  const mealMeta = useMemo(() => getMealTimeMeta(mealTime), [mealTime]);
  const isDrinkMode = mealMeta.mealTime === "drink";

  const selection = useAddMealFoodSelection({
    isSupplementCategory,
    isDrinkMode,
    mealMeta,
    language: i18n.language,
    t,
  });
  const draft = useAddMealDraftController({
    startDate,
    mealMeta,
    isSupplementCategory,
    selectedItems: selection.selectedItems,
    evaluatedNow: selection.evaluatedNow,
    language: i18n.language,
    t,
  });
  const { getSubmitPayload } = draft;
  const handleLongPress = useCallback(
    (food: FoodType) => {
      const payload = getSubmitPayload();
      router.push({
        pathname: "/measurement",
        params: {
          food: food.id,
          mealTime: mealMeta.mealTime,
          startDate: payload.day,
          preserveTimestamp: "1",
        },
      });
    },
    [getSubmitPayload, mealMeta.mealTime],
  );

  return buildAddMealControllerResult({
    isRTL,
    emptyAnimSize,
    resolvedFocusSection,
    resolvedFocusNonce,
    isSupplementCategory,
    isQuickAddMode,
    mealMeta,
    selection,
    draft,
    handleLongPress,
  });
};
