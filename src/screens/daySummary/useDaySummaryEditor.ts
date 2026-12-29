import { useState } from "react";
import useMealMutations from "@/src/query/hooks/useMealMutations";
import type { MealTime } from "@/src/screens/home/types";
import type { EditableMealItem } from "./components/EditMealItemModal";
import {
  navigateToAddMeal,
  navigateToAiRecommendation,
  performDaySummaryDeleteItem,
  performDaySummaryReplaceItem,
  performDaySummarySaveEdit,
} from "./daySummaryEditHelpers";
import type {
  DaySummaryEditPayload,
  DaySummaryReplacementPayload,
} from "./daySummaryTypes";

export function useDaySummaryEditor(params: {
  effectiveStartDate: string;
  effectiveEndDate: string;
}) {
  const {
    updateQuantity,
    moveMealType,
    updateConsumedAt,
    replaceFood,
    deleteMealItem,
    isPending,
  } = useMealMutations();
  const [selectedItem, setSelectedItem] = useState<EditableMealItem | null>(
    null,
  );
  const [modalConfirmDelete, setModalConfirmDelete] = useState(false);

  const closeModal = () => {
    setSelectedItem(null);
    setModalConfirmDelete(false);
  };
  const openAddMeal = (mealTime: MealTime) => {
    navigateToAddMeal({
      mealTime,
      startDate: params.effectiveStartDate,
      endDate: params.effectiveEndDate,
    });
  };
  const openAiRecommendation = () => {
    navigateToAiRecommendation({
      startDate: params.effectiveStartDate,
      endDate: params.effectiveEndDate,
    });
  };
  const openItemEditor = (item: EditableMealItem, confirmDelete: boolean) => {
    setModalConfirmDelete(confirmDelete);
    setSelectedItem(item);
  };
  const handleSaveEdit = async (payload: DaySummaryEditPayload) => {
    const completed = await performDaySummarySaveEdit({
      selectedItem,
      payload,
      fallbackDay: params.effectiveStartDate,
      mutations: { updateQuantity, moveMealType, updateConsumedAt },
    });
    if (completed) closeModal();
  };
  const handleReplaceItem = async (payload: DaySummaryReplacementPayload) => {
    const completed = await performDaySummaryReplaceItem({
      selectedItem,
      replacementFood: payload.replacementFood,
      targetMealTime: payload.targetMealTime,
      fallbackDay: params.effectiveStartDate,
      replaceFood,
    });
    if (completed) closeModal();
  };
  const handleDeleteItem = async () => {
    const completed = await performDaySummaryDeleteItem({
      selectedItem,
      fallbackDay: params.effectiveStartDate,
      deleteMealItem,
    });
    if (completed) closeModal();
  };

  return {
    isPending,
    selectedItem,
    modalConfirmDelete,
    closeModal,
    openAddMeal,
    openAiRecommendation,
    openItemEditor,
    handleSaveEdit,
    handleReplaceItem,
    handleDeleteItem,
  };
}
