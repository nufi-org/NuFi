import type { Datum } from "@/src/query/hooks/useFoodSearch";
import { useFoodSearch } from "@/src/query/hooks/useFoodSearch";
import { MealTime } from "@/src/screens/home/types";
import {
  buildReplacementFoodPayload,
  type EditMealItemModalProps,
  type EditMealMode,
  resolveSteppedQtyInput,
} from "./editMealItemDraftModel";

interface DraftActionsParams {
  visible: boolean;
  isPending: boolean;
  errorText: string;
  mode: EditMealMode;
  debouncedSearch: string;
  draftMealTime: MealTime;
  draftConsumedAt: Date;
  isValidQty: boolean;
  effectiveQty: number;
  setMode: (mode: EditMealMode) => void;
  setQtyInput: (value: string) => void;
  setDraftConsumedAt: (value: Date) => void;
  setConfirmDelete: (value: boolean) => void;
  setErrorMessage: (value: string | null) => void;
  onSave: EditMealItemModalProps["onSave"];
  onReplace: EditMealItemModalProps["onReplace"];
  onDelete: EditMealItemModalProps["onDelete"];
}

function buildDraftHandlers(params: DraftActionsParams) {
  const {
    isValidQty,
    effectiveQty,
    setMode,
    setQtyInput,
    setDraftConsumedAt,
    setConfirmDelete,
    setErrorMessage,
  } = params;
  const clearError = () => setErrorMessage(null);
  const handleQtyTextChange = (text: string) => {
    setQtyInput(text);
    clearError();
  };
  const handleSelectPresetQty = (preset: number) => {
    setQtyInput(String(preset));
    clearError();
  };
  const handleStepQty = (delta: number) => {
    setQtyInput(resolveSteppedQtyInput({ isValidQty, effectiveQty, delta }));
    clearError();
  };
  const handleConsumedAtChange = (nextDate: Date) => {
    setDraftConsumedAt(nextDate);
    clearError();
  };
  const handleOpenReplaceMode = () => {
    setConfirmDelete(false);
    setMode("replace");
  };
  const handleCancelReplaceMode = () => setMode("edit");
  return {
    handleQtyTextChange,
    handleSelectPresetQty,
    handleStepQty,
    handleConsumedAtChange,
    handleOpenReplaceMode,
    handleCancelReplaceMode,
  };
}

function buildDraftAsyncHandlers(params: DraftActionsParams) {
  const { isPending, errorText, setErrorMessage } = params;
  const runGuarded = async (action: () => Promise<void>) => {
    if (isPending) return;
    setErrorMessage(null);
    try {
      await action();
    } catch {
      setErrorMessage(errorText);
    }
  };
  const handleSavePress = async () => {
    if (!params.isValidQty) return;
    await runGuarded(() =>
      params.onSave({
        multiplier: params.effectiveQty,
        mealTime: params.draftMealTime,
        consumedAt: params.draftConsumedAt,
      }),
    );
  };
  const handleDeletePress = () => runGuarded(() => params.onDelete());
  const handleSelectReplacement = (food: Datum) =>
    runGuarded(() =>
      params.onReplace({
        replacementFood: buildReplacementFoodPayload(food, params.effectiveQty),
        targetMealTime: params.draftMealTime,
      }),
    );
  return { handleSavePress, handleDeletePress, handleSelectReplacement };
}

export function useEditMealItemDraftActions(params: DraftActionsParams) {
  const replaceSearch = useFoodSearch({
    searchTerm: params.debouncedSearch,
    pageSize: 20,
    mealTime: params.draftMealTime,
    enabled: params.visible && params.mode === "replace",
  });
  const handlers = buildDraftHandlers(params);
  const asyncHandlers = buildDraftAsyncHandlers(params);
  return { replaceSearch, ...handlers, ...asyncHandlers };
}

export type EditMealItemDraftActions = ReturnType<
  typeof useEditMealItemDraftActions
>;
