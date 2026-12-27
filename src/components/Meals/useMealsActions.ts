import useMealMutations from "@/src/query/hooks/useMealMutations";
import {
  absorbDeltaFromSlot,
  incrementPostSaveMovesCount,
  recordCommittedMealRouting,
  setSlotTargetOverride,
} from "@/src/screens/addMeal/mealRoutingStore";
import type { EditableMealItem } from "@/src/screens/daySummary/components/EditMealItemModal";
import type { MealTime } from "@/src/screens/home/types";
import {
  clearLiveMealSnapshotCache,
  inferServingBucket,
  normalizeItemKey,
  type LiveMealSnapshot,
} from "@/src/utils/nutritionSystem";
import type { FoodToInsert, LoggedMealItemRef } from "@/src/utils/services";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

type UseMealsActionsParams = {
  effectiveDate: string;
  startDate: string;
  endDate: string;
  liveSnapshot: LiveMealSnapshot;
};

type ScopedEditorState = {
  date: string;
  slotId: string | null;
};

type ScopedSelectedItemState = {
  date: string;
  item: EditableMealItem | null;
};

export const useMealsActions = ({
  effectiveDate,
  startDate,
  endDate,
  liveSnapshot,
}: UseMealsActionsParams) => {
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
      if (isMountedRef.current) {
        setSelectedState(nextScoped);
      }
    },
    [effectiveDate],
  );

  const {
    updateQuantity,
    moveMealType,
    updateConsumedAt,
    replaceFood,
    deleteMealItem,
    isPending,
  } = useMealMutations();

  const handleOpenQuickSlot = useCallback(
    (mealTime: MealTime) => {
      router.push({
        pathname: `/addMeal`,
        params: { mealTime, startDate, endDate },
      });
    },
    [endDate, startDate],
  );

  const handleToggleEditor = useCallback(
    (slotId: string) => {
      setEditorState((prev) => ({
        date: effectiveDate,
        slotId: prev.date === effectiveDate && prev.slotId === slotId ? null : slotId,
      }));
    },
    [effectiveDate],
  );

  const handleApplySlotTarget = useCallback(
    (slotId: string, nextTarget: number) => {
      setSlotTargetOverride(slotId, nextTarget);
      setEditorState({ date: effectiveDate, slotId: null });
    },
    [effectiveDate],
  );

  const handleAbsorbSlotDelta = useCallback(
    (slotId: string, deltaKcal: number) => {
      const currentTargets: Record<string, number> = {};
      liveSnapshot.slotBudgets.forEach((b) => {
        currentTargets[b.slotId] = b.target;
      });
      absorbDeltaFromSlot({
        sourceSlotId: slotId,
        deltaKcal,
        dailyGoalKcal: liveSnapshot.referenceGoalKcal,
        slots: liveSnapshot.orderedSlots,
        currentTargets,
      });
      setEditorState({ date: effectiveDate, slotId: null });
    },
    [effectiveDate, liveSnapshot],
  );

  const buildItemRef = useCallback(
    (item: EditableMealItem): LoggedMealItemRef => ({
      storedMealId: item.storedMealId,
      storedFoodIndex: item.storedFoodIndex,
      foodId: item.id,
      day: item.loggedDay ?? effectiveDate,
      mealTime: item.mealTime,
    }),
    [effectiveDate],
  );

  const getActiveSelectedItem = useCallback((): EditableMealItem | null => {
    return selectedRef.current.date === effectiveDate
      ? selectedRef.current.item
      : null;
  }, [effectiveDate]);

  const handleSaveEdit = useCallback(
    async ({
      multiplier,
      mealTime,
      consumedAt,
    }: {
      multiplier: number;
      mealTime: MealTime;
      consumedAt: Date;
    }) => {
      const activeItem = getActiveSelectedItem();
      if (!activeItem || isMutatingRef.current) return;

      isMutatingRef.current = true;
      try {
        let ref = buildItemRef(activeItem);
        const currentMultiplier =
          typeof activeItem.multiplier === "number" &&
          activeItem.multiplier > 0
            ? activeItem.multiplier
            : 1;

        if (Math.abs(multiplier - currentMultiplier) > 0.001) {
          await updateQuantity({ ref, multiplier });
        }

        const prevTsRaw = activeItem.consumedAt ?? activeItem.loggedAt;
        const prevMs = prevTsRaw ? Date.parse(prevTsRaw) : Number.NaN;
        if (
          !Number.isFinite(prevMs) ||
          Math.abs(consumedAt.getTime() - prevMs) > 30_000
        ) {
          const updated = await updateConsumedAt({
            ref,
            consumedAt,
          });
          if (
            updated?.targetMealId &&
            updated.targetMealId !== ref.storedMealId
          ) {
            ref = {
              ...ref,
              storedMealId: updated.targetMealId,
              storedFoodIndex: 0,
            };
          }
          if (updated?.nextDay) {
            ref = { ...ref, day: updated.nextDay };
          }
        }

        if (mealTime !== activeItem.mealTime) {
          await moveMealType({ ref, targetMealTime: mealTime });
          const key = normalizeItemKey(activeItem);
          if (key) {
            recordCommittedMealRouting({
              itemKey: key,
              slotId: mealTime,
              timestampMs: consumedAt.getTime(),
              servingBucket: inferServingBucket(multiplier, activeItem.energy),
              isPostSaveEdit: true,
            });
          }
          incrementPostSaveMovesCount();
        }

        clearLiveMealSnapshotCache();
        setSelectedItem(null);
      } finally {
        isMutatingRef.current = false;
      }
    },
    [
      buildItemRef,
      getActiveSelectedItem,
      moveMealType,
      setSelectedItem,
      updateConsumedAt,
      updateQuantity,
    ],
  );

  const handleReplaceItem = useCallback(
    async ({
      replacementFood,
      targetMealTime,
    }: {
      replacementFood: FoodToInsert;
      targetMealTime: MealTime;
    }) => {
      const activeItem = getActiveSelectedItem();
      if (!activeItem || isMutatingRef.current) return;

      isMutatingRef.current = true;
      try {
        const ref = buildItemRef(activeItem);
        await replaceFood({ ref, replacementFood, targetMealTime });
        clearLiveMealSnapshotCache();
        setSelectedItem(null);
      } finally {
        isMutatingRef.current = false;
      }
    },
    [buildItemRef, getActiveSelectedItem, replaceFood, setSelectedItem],
  );

  const handleDeleteItem = useCallback(async () => {
    const activeItem = getActiveSelectedItem();
    if (!activeItem || isMutatingRef.current) return;

    isMutatingRef.current = true;
    try {
      const ref = buildItemRef(activeItem);
      await deleteMealItem({ ref });
      clearLiveMealSnapshotCache();
      setSelectedItem(null);
    } finally {
      isMutatingRef.current = false;
    }
  }, [buildItemRef, deleteMealItem, getActiveSelectedItem, setSelectedItem]);

  return {
    openEditorSlotId,
    selectedItem,
    setSelectedItem,
    isPending,
    handleOpenQuickSlot,
    handleToggleEditor,
    handleApplySlotTarget,
    handleAbsorbSlotDelta,
    handleSaveEdit,
    handleReplaceItem,
    handleDeleteItem,
  };
};
