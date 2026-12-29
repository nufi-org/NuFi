import type { MutableRefObject } from "react";
import { useCallback } from "react";
import useMealMutations from "@/src/query/hooks/useMealMutations";
import type { EditableMealItem } from "@/src/screens/daySummary/components/EditMealItemModal";
import type { MealTime } from "@/src/screens/home/types";
import type { FoodToInsert } from "@/src/utils/services";
import {
  buildMealItemRef,
  performSaveEdit,
  runGuardedMealMutation,
} from "./mealsActionsHelpers";

type SaveEditInput = {
  multiplier: number;
  mealTime: MealTime;
  consumedAt: Date;
};

type ReplaceItemInput = {
  replacementFood: FoodToInsert;
  targetMealTime: MealTime;
};

type GuardDeps = {
  effectiveDate: string;
  getActiveSelectedItem: () => EditableMealItem | null;
  isMutatingRef: MutableRefObject<boolean>;
  mutations: ReturnType<typeof useMealMutations>;
};

const runSaveEditMutation = async ({
  input,
  effectiveDate,
  getActiveSelectedItem,
  isMutatingRef,
  resetSelectedItem,
  mutations,
}: GuardDeps & {
  input: SaveEditInput;
  resetSelectedItem: () => void;
  mutations: ReturnType<typeof useMealMutations>;
}) => {
  await runGuardedMealMutation({
    getActiveItem: getActiveSelectedItem,
    isMutatingRef,
    resetSelectedItem,
    execute: async (activeItem) => {
      await performSaveEdit({
        activeItem,
        effectiveDate,
        multiplier: input.multiplier,
        mealTime: input.mealTime,
        consumedAt: input.consumedAt,
        mutations,
      });
    },
  });
};

const runReplaceItemMutation = async ({
  input,
  effectiveDate,
  getActiveSelectedItem,
  isMutatingRef,
  resetSelectedItem,
  mutations,
}: GuardDeps & {
  input: ReplaceItemInput;
  resetSelectedItem: () => void;
  mutations: ReturnType<typeof useMealMutations>;
}) => {
  await runGuardedMealMutation({
    getActiveItem: getActiveSelectedItem,
    isMutatingRef,
    resetSelectedItem,
    execute: async (activeItem) => {
      const ref = buildMealItemRef(activeItem, effectiveDate);
      await mutations.replaceFood({
        ref,
        replacementFood: input.replacementFood,
        targetMealTime: input.targetMealTime,
      });
    },
  });
};

const runDeleteItemMutation = async ({
  effectiveDate,
  getActiveSelectedItem,
  isMutatingRef,
  resetSelectedItem,
  mutations,
}: GuardDeps & { resetSelectedItem: () => void }) => {
  await runGuardedMealMutation({
    getActiveItem: getActiveSelectedItem,
    isMutatingRef,
    resetSelectedItem,
    execute: async (activeItem) => {
      const ref = buildMealItemRef(activeItem, effectiveDate);
      await mutations.deleteMealItem({ ref });
    },
  });
};

export const useMealsEditActions = ({
  effectiveDate,
  getActiveSelectedItem,
  setSelectedItem,
  isMutatingRef,
}: {
  effectiveDate: string;
  getActiveSelectedItem: () => EditableMealItem | null;
  setSelectedItem: (next: EditableMealItem | null) => void;
  isMutatingRef: MutableRefObject<boolean>;
}) => {
  const mutations = useMealMutations();
  const resetSelectedItem = useCallback(
    () => setSelectedItem(null),
    [setSelectedItem],
  );
  const handleSaveEdit = useCallback(
    (input: SaveEditInput) =>
      runSaveEditMutation({
        effectiveDate, getActiveSelectedItem, isMutatingRef,
        resetSelectedItem, mutations, input,
      }),
    [effectiveDate, getActiveSelectedItem, isMutatingRef, mutations, resetSelectedItem],
  );
  const handleReplaceItem = useCallback(
    (input: ReplaceItemInput) =>
      runReplaceItemMutation({
        effectiveDate, getActiveSelectedItem, isMutatingRef,
        resetSelectedItem, mutations, input,
      }),
    [effectiveDate, getActiveSelectedItem, isMutatingRef, mutations, resetSelectedItem],
  );
  const handleDeleteItem = useCallback(
    () => runDeleteItemMutation({
      effectiveDate, getActiveSelectedItem, isMutatingRef,
      resetSelectedItem, mutations,
    }),
    [effectiveDate, getActiveSelectedItem, isMutatingRef, mutations, resetSelectedItem],
  );

  return {
    isPending: mutations.isPending,
    handleSaveEdit,
    handleReplaceItem,
    handleDeleteItem,
  };
};
