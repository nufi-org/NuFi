import type { EditableMealItem } from "@/src/screens/daySummary/components/EditMealItemModal";
import { useCallback, useEffect, useRef, useState } from "react";

export type ScopedEditorState = {
  date: string;
  slotId: string | null;
};

export type ScopedSelectedItemState = {
  date: string;
  item: EditableMealItem | null;
};

export const useMealsEditorState = (effectiveDate: string) => {
  const [editorState, setEditorState] = useState<ScopedEditorState>({
    date: effectiveDate,
    slotId: null,
  });
  const [selectedState, setSelectedState] = useState<ScopedSelectedItemState>({
    date: effectiveDate,
    item: null,
  });

  const openEditorSlotId =
    editorState.date === effectiveDate ? editorState.slotId : null;
  const selectedItem =
    selectedState.date === effectiveDate ? selectedState.item : null;

  const selectedRef = useRef<ScopedSelectedItemState>({
    date: effectiveDate,
    item: null,
  });
  const isMountedRef = useRef(true);
  const isMutatingRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const setSelectedItem = useCallback(
    (next: EditableMealItem | null) => {
      const nextScoped: ScopedSelectedItemState = {
        date: effectiveDate,
        item: next,
      };
      selectedRef.current = nextScoped;
      if (!isMountedRef.current) return;
      setSelectedState(nextScoped);
    },
    [effectiveDate],
  );

  const getActiveSelectedItem = useCallback((): EditableMealItem | null => {
    if (selectedRef.current.date !== effectiveDate) return null;
    return selectedRef.current.item;
  }, [effectiveDate]);

  return {
    editorState,
    setEditorState,
    openEditorSlotId,
    selectedItem,
    setSelectedItem,
    getActiveSelectedItem,
    isMutatingRef,
  };
};
