import { useMemo, useState } from "react";
import useDebounce from "@/src/hooks/useDebounce";
import { MealTime } from "@/src/screens/home/types";
import { formatMultiplierText } from "@/src/utils/portionQuantity";
import {
  type EditableMealItem,
  type EditMealMode,
  resolveDraftQuantityState,
  resolveInitialDraftConsumedAt,
  resolveInitialDraftQty,
} from "./editMealItemDraftModel";

export function useEditMealItemDraftState(params: {
  item: EditableMealItem;
  initialConfirmDelete: boolean;
}) {
  const { item, initialConfirmDelete } = params;
  const [mode, setMode] = useState<EditMealMode>("edit");
  const [qtyInput, setQtyInput] = useState(() =>
    formatMultiplierText(resolveInitialDraftQty(item.multiplier)),
  );
  const [draftMealTime, setDraftMealTime] = useState<MealTime>(item.mealTime);
  const [draftConsumedAt, setDraftConsumedAt] = useState<Date>(() =>
    resolveInitialDraftConsumedAt(item),
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(
    Boolean(initialConfirmDelete),
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const debouncedSearch = useDebounce(searchTerm, 220);
  const quantity = useMemo(
    () => resolveDraftQuantityState(qtyInput),
    [qtyInput],
  );

  return {
    mode,
    setMode,
    qtyInput,
    setQtyInput,
    draftMealTime,
    setDraftMealTime,
    draftConsumedAt,
    setDraftConsumedAt,
    searchTerm,
    setSearchTerm,
    confirmDelete,
    setConfirmDelete,
    errorMessage,
    setErrorMessage,
    debouncedSearch,
    isValidQty: quantity.isValidQty,
    effectiveQty: quantity.effectiveQty,
  };
}

export type EditMealItemDraftState = ReturnType<
  typeof useEditMealItemDraftState
>;
