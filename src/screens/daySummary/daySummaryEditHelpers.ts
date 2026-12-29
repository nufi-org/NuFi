import { router } from "expo-router";
import { MealTime } from "@/src/screens/home/types";
import {
  incrementPostSaveMovesCount,
  recordCommittedMealRouting,
} from "@/src/screens/addMeal/mealRoutingStore";
import {
  inferServingBucket,
  normalizeItemKey,
} from "@/src/utils/nutritionSystem";
import type { FoodToInsert, LoggedMealItemRef } from "@/src/utils/services";
import type { EditableMealItem } from "./components/EditMealItemModal";
import { buildItemRef, validateSaveEditPayload } from "./daySummaryItemModel";
import type { DaySummaryEditPayload } from "./daySummaryTypes";

export interface DaySummaryEditMutations {
  updateQuantity: (args: {
    ref: LoggedMealItemRef;
    multiplier: number;
  }) => Promise<unknown>;
  moveMealType: (args: {
    ref: LoggedMealItemRef;
    targetMealTime: MealTime;
  }) => Promise<unknown>;
  updateConsumedAt: (args: {
    ref: LoggedMealItemRef;
    consumedAt: Date;
  }) => Promise<
    | { targetMealId?: string | null; nextDay?: string | null }
    | null
    | undefined
  >;
}

function resolveCurrentMultiplier(item: EditableMealItem): number {
  if (typeof item.multiplier !== "number") return 1;
  if (item.multiplier <= 0) return 1;
  return item.multiplier;
}

function isMultiplierChanged(params: {
  current: number;
  next: number;
}): boolean {
  return Math.abs(params.next - params.current) > 0.001;
}

function resolveConsumedAtPrevMs(item: EditableMealItem): number {
  const raw = item.consumedAt ?? item.loggedAt;
  if (!raw) return Number.NaN;
  return Date.parse(raw);
}

function hasConsumedAtChanged(params: {
  item: EditableMealItem;
  next: Date;
}): boolean {
  const prevMs = resolveConsumedAtPrevMs(params.item);
  if (!Number.isFinite(prevMs)) return true;
  return Math.abs(params.next.getTime() - prevMs) > 30_000;
}

function buildUpdatedMealRef(params: {
  ref: LoggedMealItemRef;
  updated?: { targetMealId?: string | null; nextDay?: string | null } | null;
}): LoggedMealItemRef {
  let nextRef = params.ref;
  const targetMealId = params.updated?.targetMealId;
  if (targetMealId && targetMealId !== params.ref.storedMealId) {
    nextRef = { ...nextRef, storedMealId: targetMealId, storedFoodIndex: 0 };
  }
  if (params.updated?.nextDay) {
    nextRef = { ...nextRef, day: params.updated.nextDay };
  }
  return nextRef;
}

function buildCommittedRouting(params: {
  selectedItem: EditableMealItem;
  mealTime: MealTime;
  consumedAt: Date;
  multiplier: number;
}): Parameters<typeof recordCommittedMealRouting>[0] | null {
  const key = normalizeItemKey(params.selectedItem);
  if (!key) return null;
  return {
    itemKey: key,
    slotId: params.mealTime,
    timestampMs: params.consumedAt.getTime(),
    servingBucket: inferServingBucket(
      params.multiplier,
      params.selectedItem.energy,
    ),
    isPostSaveEdit: true,
  };
}

async function applyMealTypeMove(params: {
  selectedItem: EditableMealItem;
  validated: DaySummaryEditPayload;
  ref: LoggedMealItemRef;
  moveMealType: DaySummaryEditMutations["moveMealType"];
}): Promise<void> {
  if (params.validated.mealTime === params.selectedItem.mealTime) return;
  await params.moveMealType({
    ref: params.ref,
    targetMealTime: params.validated.mealTime,
  });
  const routing = buildCommittedRouting({
    selectedItem: params.selectedItem,
    mealTime: params.validated.mealTime,
    consumedAt: params.validated.consumedAt,
    multiplier: params.validated.multiplier,
  });
  if (routing) recordCommittedMealRouting(routing);
  incrementPostSaveMovesCount();
}

export async function performDaySummarySaveEdit(params: {
  selectedItem: EditableMealItem | null;
  payload: DaySummaryEditPayload;
  fallbackDay: string;
  mutations: DaySummaryEditMutations;
}): Promise<boolean> {
  const selectedItem = params.selectedItem;
  const validated = validateSaveEditPayload(selectedItem, params.payload);
  if (validated.status === "invalid") return false;
  if (!selectedItem) return false;

  let ref = buildItemRef(selectedItem, params.fallbackDay);
  const currentMultiplier = resolveCurrentMultiplier(selectedItem);
  if (
    isMultiplierChanged({
      current: currentMultiplier,
      next: validated.multiplier,
    })
  ) {
    await params.mutations.updateQuantity({
      ref,
      multiplier: validated.multiplier,
    });
  }
  if (
    hasConsumedAtChanged({
      item: selectedItem,
      next: validated.consumedAt,
    })
  ) {
    const updated = await params.mutations.updateConsumedAt({
      ref,
      consumedAt: validated.consumedAt,
    });
    ref = buildUpdatedMealRef({ ref, updated });
  }
  await applyMealTypeMove({
    selectedItem,
    validated,
    ref,
    moveMealType: params.mutations.moveMealType,
  });
  return true;
}

export async function performDaySummaryReplaceItem(params: {
  selectedItem: EditableMealItem | null;
  replacementFood: FoodToInsert;
  targetMealTime: MealTime;
  fallbackDay: string;
  replaceFood: (args: {
    ref: LoggedMealItemRef;
    replacementFood: FoodToInsert;
    targetMealTime: MealTime;
  }) => Promise<unknown>;
}): Promise<boolean> {
  if (!params.selectedItem) return false;
  if (!params.replacementFood?.id) return false;
  const ref = buildItemRef(params.selectedItem, params.fallbackDay);
  await params.replaceFood({
    ref,
    replacementFood: params.replacementFood,
    targetMealTime: params.targetMealTime,
  });
  return true;
}

export async function performDaySummaryDeleteItem(params: {
  selectedItem: EditableMealItem | null;
  fallbackDay: string;
  deleteMealItem: (args: { ref: LoggedMealItemRef }) => Promise<unknown>;
}): Promise<boolean> {
  if (!params.selectedItem) return false;
  const ref = buildItemRef(params.selectedItem, params.fallbackDay);
  await params.deleteMealItem({ ref });
  return true;
}

export function navigateToAddMeal(params: {
  mealTime: MealTime;
  startDate: string;
  endDate: string;
}): void {
  router.push({
    pathname: "/addMeal",
    params: {
      mealTime: params.mealTime,
      startDate: params.startDate,
      endDate: params.endDate,
    },
  });
}

export function navigateToAiRecommendation(params: {
  startDate: string;
  endDate: string;
}): void {
  router.push(
    `/aiRecommendation?startDate=${params.startDate}&endDate=${params.endDate}`,
  );
}
