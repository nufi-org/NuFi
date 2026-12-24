import { useCallback, useMemo } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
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

export const useAddMealController = () => {
  const { t, i18n } = useTranslation();
  const isRTL = i18n.dir() === "rtl";
  const { responsiveSize } = useProportionalScale();
  const emptyAnimSize = responsiveSize(200, { min: 140, max: 240 });

  const { mealTime, startDate, focusSection, focusTs } = useLocalSearchParams<{
    mealTime: MealTime;
    startDate: string;
    endDate: string;
    focusSection?: string | string[];
    focusTs?: string | string[];
  }>();
  const resolvedFocusSection = resolveAddMealFocusSection(focusSection);
  const resolvedFocusNonce = getFirstParam(focusTs) ?? null;

  const isSupplementCategory = mealTime === "supplements";
  const mealMeta = useMemo(() => getMealTimeMeta(mealTime), [mealTime]);
  const isDrinkMode = mealMeta.mealTime === "drink";

  const {
    searchTerm,
    setSearchTerm,
    selectedItems,
    selectedQuantityMap,
    visibleCategories,
    excludedCategoryIds,
    handleToggleCategory,
    handleSelectAllCategories,
    handleClearAllCategories,
    handleVoiceSaved,
    listData,
    handleEndReached,
    evaluatedNow,
    allCategoriesHidden,
    isPreSearchMode,
    isError,
    isLoading,
    handleFoodPress,
    handleIncrementById,
    handleDecrementById,
    handleIncrementFood,
    handleDecrementFood,
    handleRemoveFood,
    handleClearAll,
  } = useAddMealFoodSelection({
    isSupplementCategory,
    isDrinkMode,
    mealMeta,
    language: i18n.language,
    t,
  });

  const {
    effectiveMealTime,
    mealLabelEmoji,
    mealShortName,
    formattedDateChip,
    liveSnapshot,
    routingDecision,
    primarySelectedKey,
    hasLearnedPrefForSelected,
    routingStore,
    targetDateKey,
    resolveSlotShortLabel,
    undoOverrideStack,
    handleSelectDestinationSlot,
    handleUndoDraft,
    handleToggleOffDay,
    handleToggleStrictNoOverflow,
    handleAbsorbDelta,
    isPending,
    effectiveSupplementSaveError,
    setSupplementSaveError,
    handleSave,
    handleSaveSupplements,
    handleInvalidSupplementDate,
    getSubmitPayload,
  } = useAddMealDraftController({
    startDate,
    mealMeta,
    isSupplementCategory,
    selectedItems,
    evaluatedNow,
    language: i18n.language,
    t,
  });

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

  return {
    isRTL,
    emptyAnimSize,
    resolvedFocusSection,
    resolvedFocusNonce,
    isSupplementCategory,
    mealMeta,
    effectiveMealTime,
    mealLabelEmoji,
    mealShortName,
    formattedDateChip,
    liveSnapshot,
    routingDecision,
    primarySelectedKey,
    hasLearnedPrefForSelected,
    undoOverrideStack,
    routingStore,
    targetDateKey,
    selectedItems,
    selectedQuantityMap,
    searchTerm,
    setSearchTerm,
    visibleCategories,
    excludedCategoryIds,
    handleToggleCategory,
    handleSelectAllCategories,
    handleClearAllCategories,
    handleVoiceSaved,
    listData,
    handleEndReached,
    allCategoriesHidden,
    isPreSearchMode,
    isError,
    isLoading,
    isPending,
    effectiveSupplementSaveError,
    setSupplementSaveError,
    handleInvalidSupplementDate,
    handleToggleOffDay,
    handleToggleStrictNoOverflow,
    handleAbsorbDelta,
    handleFoodPress,
    handleIncrementById,
    handleDecrementById,
    handleIncrementFood,
    handleDecrementFood,
    handleRemoveFood,
    handleClearAll,
    handleLongPress,
    handleSelectDestinationSlot,
    handleUndoDraft,
    handleSave,
    handleSaveSupplements,
    resolveSlotShortLabel,
  };
};
