import type { MutableRefObject } from "react";
import type useMealMutations from "@/src/query/hooks/useMealMutations";
import {
  absorbDeltaFromSlot,
  incrementPostSaveMovesCount,
  recordCommittedMealRouting,
} from "@/src/screens/addMeal/mealRoutingStore";
import type { EditableMealItem } from "@/src/screens/daySummary/components/EditMealItemModal";
import type { MealTime } from "@/src/screens/home/types";
import {
  clearLiveMealSnapshotCache,
  inferServingBucket,
  normalizeItemKey,
  type LiveMealSnapshot,
} from "@/src/utils/nutritionSystem";
import type { LoggedMealItemRef } from "@/src/utils/services";

export type MealMutations = ReturnType<typeof useMealMutations>;

export const buildMealItemRef = (
  item: EditableMealItem,
  effectiveDate: string,
): LoggedMealItemRef => ({
  storedMealId: item.storedMealId,
  storedFoodIndex: item.storedFoodIndex,
  foodId: item.id,
  day: item.loggedDay ?? effectiveDate,
  mealTime: item.mealTime,
});

const resolveCurrentMultiplier = (item: EditableMealItem): number => {
  const multiplier = item.multiplier;
  if (typeof multiplier !== "number") return 1;
  if (multiplier <= 0) return 1;
  return multiplier;
};

const resolvePreviousMs = (item: EditableMealItem): number => {
  const prevTsRaw = item.consumedAt ?? item.loggedAt;
  if (!prevTsRaw) return Number.NaN;
  return Date.parse(prevTsRaw);
};

const shouldUpdateConsumedAt = (prevMs: number, consumedAt: Date): boolean => {
  if (!Number.isFinite(prevMs)) return true;
  return Math.abs(consumedAt.getTime() - prevMs) > 30_000;
};

const applyConsumedAtUpdate = async ({
  ref,
  consumedAt,
  updateConsumedAt,
}: {
  ref: LoggedMealItemRef;
  consumedAt: Date;
  updateConsumedAt: MealMutations["updateConsumedAt"];
}): Promise<LoggedMealItemRef> => {
  let nextRef = ref;
  const updated = await updateConsumedAt({ ref, consumedAt });
  const targetMealId = updated?.targetMealId;
  if (targetMealId) {
    if (targetMealId !== nextRef.storedMealId) {
      nextRef = { ...nextRef, storedMealId: targetMealId, storedFoodIndex: 0 };
    }
  }
  const nextDay = updated?.nextDay;
  if (nextDay) nextRef = { ...nextRef, day: nextDay };
  return nextRef;
};

const applyMealTypeMove = async ({
  ref,
  activeItem,
  mealTime,
  multiplier,
  consumedAt,
  moveMealType,
}: {
  ref: LoggedMealItemRef;
  activeItem: EditableMealItem;
  mealTime: MealTime;
  multiplier: number;
  consumedAt: Date;
  moveMealType: MealMutations["moveMealType"];
}): Promise<void> => {
  if (mealTime === activeItem.mealTime) return;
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
};

export const performSaveEdit = async ({
  activeItem,
  effectiveDate,
  multiplier,
  mealTime,
  consumedAt,
  mutations,
}: {
  activeItem: EditableMealItem;
  effectiveDate: string;
  multiplier: number;
  mealTime: MealTime;
  consumedAt: Date;
  mutations: Pick<MealMutations, "updateQuantity" | "updateConsumedAt" | "moveMealType">;
}): Promise<void> => {
  let ref = buildMealItemRef(activeItem, effectiveDate);
  const currentMultiplier = resolveCurrentMultiplier(activeItem);
  if (Math.abs(multiplier - currentMultiplier) > 0.001) {
    await mutations.updateQuantity({ ref, multiplier });
  }
  const prevMs = resolvePreviousMs(activeItem);
  if (shouldUpdateConsumedAt(prevMs, consumedAt)) {
    ref = await applyConsumedAtUpdate({
      ref,
      consumedAt,
      updateConsumedAt: mutations.updateConsumedAt,
    });
  }
  await applyMealTypeMove({
    ref,
    activeItem,
    mealTime,
    multiplier,
    consumedAt,
    moveMealType: mutations.moveMealType,
  });
};

export const resolveToggledSlotId = ({
  prevDate,
  prevSlotId,
  effectiveDate,
  slotId,
}: {
  prevDate: string;
  prevSlotId: string | null;
  effectiveDate: string;
  slotId: string;
}): string | null => {
  if (prevDate !== effectiveDate) return slotId;
  return prevSlotId === slotId ? null : slotId;
};

export const absorbSlotDeltaAction = ({
  slotId,
  deltaKcal,
  liveSnapshot,
}: {
  slotId: string;
  deltaKcal: number;
  liveSnapshot: LiveMealSnapshot;
}): void => {
  const currentTargets: Record<string, number> = {};
  liveSnapshot.slotBudgets.forEach((budget) => {
    currentTargets[budget.slotId] = budget.target;
  });
  absorbDeltaFromSlot({
    sourceSlotId: slotId,
    deltaKcal,
    dailyGoalKcal: liveSnapshot.referenceGoalKcal,
    slots: liveSnapshot.orderedSlots,
    currentTargets,
  });
};

export const runGuardedMealMutation = async ({
  getActiveItem,
  isMutatingRef,
  resetSelectedItem,
  execute,
}: {
  getActiveItem: () => EditableMealItem | null;
  isMutatingRef: MutableRefObject<boolean>;
  resetSelectedItem: () => void;
  execute: (activeItem: EditableMealItem) => Promise<void>;
}): Promise<void> => {
  const activeItem = getActiveItem();
  if (isMutatingRef.current) return;
  if (!activeItem) return;
  isMutatingRef.current = true;
  try {
    await execute(activeItem);
    clearLiveMealSnapshotCache();
    resetSelectedItem();
  } finally {
    isMutatingRef.current = false;
  }
};
