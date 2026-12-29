import { MealTime } from "@/src/screens/home/types";
import {
  evaluateLearnedAffinity,
  type AffinityWeightingContext,
  type LearnedAffinityScore,
} from "./learnedPreferences";
import {
  DEFAULT_MIN_SLOT_CALORIE_FLOOR,
  LEARNED_HIGH_CONFIDENCE_THRESHOLD,
  isWeekendDate,
  normalizeItemKey,
  safeRound,
  type LearnedPreferenceEntry,
  type LiveFoodCandidate,
  type LiveSlotDescriptor,
  type RoutedItemDecision,
  type RoutingIntent,
  type RoutingNotice,
  type RoutingNoticeKind,
  type RoutingResolutionSource,
  type SemanticMealTag,
  type ServingBucket,
  type SlotBudgetSnapshot,
} from "./primitivesAndGuards";
import {
  classifySemanticTag,
  detectRapidFollowUpIntent,
  inferServingBucket,
} from "./slotClassification";

const orDefault = <T,>(value: T | null | undefined, fallback: T): T =>
  value ?? fallback;

const pickValue = <T,>({
  condition,
  truthy,
  falsy,
}: {
  condition: boolean;
  truthy: T;
  falsy: T;
}): T => (condition ? truthy : falsy);

const ROLE_WEIGHT: Readonly<Record<LiveSlotDescriptor["role"], number>> = {
  main: 0.28,
  snack: 0.11,
  beverage: 0.055,
  workout: 0.14,
  quick: 0.12,
  custom: 0.2,
  supplement: 0,
};

const BUILTIN_SLOT_WEIGHT: Readonly<Partial<Record<string, number>>> = {
  [MealTime.Breakfast]: 0.26,
  [MealTime.Lunch]: 0.34,
  [MealTime.Dinner]: 0.26,
  [MealTime.Meal4]: 0.18,
  [MealTime.Meal5]: 0.18,
  [MealTime.Meal6]: 0.16,
  [MealTime.Snack]: 0.11,
  [MealTime.Drink]: 0.055,
  [MealTime.PreWorkout]: 0.11,
  [MealTime.PostWorkout]: 0.14,
  [MealTime.QuickMeal]: 0.12,
  [MealTime.Supplements]: 0,
};

export interface RebalanceResult {
  targets: Record<string, number>;
  sum: number;
  hasLockedOverflow: boolean;
  lockedOverflowKcal: number;
  minFloorApplied: number;
}

function isValidOverride(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function distributeDefaultRemainder({
  allocs,
  initialDiff,
  effectiveFloor,
  slotCount,
}: {
  allocs: number[];
  initialDiff: number;
  effectiveFloor: number;
  slotCount: number;
}): number {
  let diff = initialDiff;
  let guard = 0;

  while (diff !== 0 && guard < slotCount * 4) {
    guard += 1;
    let progressed = false;
    for (let i = allocs.length - 1; i >= 0 && diff !== 0; i -= 1) {
      if (diff > 0) {
        allocs[i] += 1;
        diff -= 1;
        progressed = true;
      } else if (allocs[i] > effectiveFloor) {
        allocs[i] -= 1;
        diff += 1;
        progressed = true;
      }
    }
    if (!progressed) break;
  }

  return diff;
}

export const computeRealisticDefaultSlotTargets = (
  dailyGoalKcal: number,
  slots: readonly LiveSlotDescriptor[],
  minFloor: number = DEFAULT_MIN_SLOT_CALORIE_FLOOR,
): Record<string, number> => {
  const result: Record<string, number> = {};
  const safeGoal = safeRound(dailyGoalKcal);
  if (slots.length === 0 || safeGoal <= 0) {
    for (const slot of slots) result[slot.id] = 0;
    return result;
  }

  const effectiveFloor = Math.min(
    Math.max(0, Math.floor(minFloor)),
    Math.floor(safeGoal / slots.length),
  );
  const positiveWeights = slots.map((slot) => {
    const raw = BUILTIN_SLOT_WEIGHT[slot.id] ?? ROLE_WEIGHT[slot.role] ?? 0.2;
    return raw > 0 ? raw : 0.05;
  });
  const weightSum = positiveWeights.reduce((acc, w) => acc + w, 0) || 1;
  const allocs = positiveWeights.map((w) =>
    Math.max(effectiveFloor, Math.round((safeGoal * w) / weightSum)),
  );
  const initialDiff = safeGoal - allocs.reduce((acc, v) => acc + v, 0);
  const remainingDiff = distributeDefaultRemainder({
    allocs,
    initialDiff,
    effectiveFloor,
    slotCount: slots.length,
  });

  if (remainingDiff !== 0 && allocs.length > 0) {
    allocs[allocs.length - 1] = Math.max(0, allocs[allocs.length - 1] + remainingDiff);
  }

  slots.forEach((slot, idx) => {
    result[slot.id] = allocs[idx];
  });
  return result;
};

function applyLockedSlots(
  slots: readonly LiveSlotDescriptor[],
  lockedSet: ReadonlySet<string>,
  base: Readonly<Record<string, number>>,
  overrides: Readonly<Record<string, number>>,
): { targets: Record<string, number>; lockedSum: number } {
  const targets: Record<string, number> = {};
  let lockedSum = 0;
  for (const slot of slots) {
    if (!lockedSet.has(slot.id)) continue;
    const overrideVal = overrides[slot.id];
    const value = isValidOverride(overrideVal)
      ? Math.round(overrideVal)
      : safeRound(base[slot.id] ?? 0);
    targets[slot.id] = value;
    lockedSum += value;
  }
  return { targets, lockedSum };
}

function allocateOverridesAndFlexibleSlots(params: {
  targets: Record<string, number>;
  unlockedWithOverride: readonly LiveSlotDescriptor[];
  flexibleSlots: readonly LiveSlotDescriptor[];
  base: Readonly<Record<string, number>>;
  overrides: Readonly<Record<string, number>>;
  remainingGoal: number;
  effectiveFloor: number;
}): void {
  const {
    targets,
    unlockedWithOverride,
    flexibleSlots,
    base,
    overrides,
    remainingGoal,
    effectiveFloor,
  } = params;

  const maxForOverrides = Math.max(0, remainingGoal - effectiveFloor * flexibleSlots.length);
  let overrideSum = unlockedWithOverride.reduce(
    (acc, s) => acc + Math.max(effectiveFloor, Math.round(overrides[s.id])),
    0,
  );

  if (overrideSum <= maxForOverrides) {
    for (const slot of unlockedWithOverride) {
      targets[slot.id] = Math.max(effectiveFloor, Math.round(overrides[slot.id]));
    }
  } else {
    const scale = overrideSum > 0 ? maxForOverrides / overrideSum : 0;
    overrideSum = 0;
    unlockedWithOverride.forEach((slot, idx) => {
      const rawVal = Math.max(effectiveFloor, Math.round(overrides[slot.id]));
      const scaled =
        idx === unlockedWithOverride.length - 1
          ? Math.max(effectiveFloor, maxForOverrides - overrideSum)
          : Math.max(effectiveFloor, Math.round(rawVal * scale));
      targets[slot.id] = scaled;
      overrideSum += scaled;
    });
  }

  const flexPool = Math.max(0, remainingGoal - overrideSum);
  const flexBaseSum =
    flexibleSlots.reduce((acc, s) => acc + Math.max(1, safeRound(base[s.id] ?? 1)), 0) ||
    1;
  let allocatedFlex = 0;
  flexibleSlots.forEach((slot, idx) => {
    if (idx === flexibleSlots.length - 1) {
      targets[slot.id] = Math.max(0, flexPool - allocatedFlex);
      return;
    }
    const weight = Math.max(1, safeRound(base[slot.id] ?? 1)) / flexBaseSum;
    const value = Math.max(effectiveFloor, Math.round(flexPool * weight));
    targets[slot.id] = value;
    allocatedFlex += value;
  });
}

function allocateProportionally(params: {
  targets: Record<string, number>;
  unlockedSlots: readonly LiveSlotDescriptor[];
  base: Readonly<Record<string, number>>;
  overrides: Readonly<Record<string, number>>;
  remainingGoal: number;
  effectiveFloor: number;
}): void {
  const { targets, unlockedSlots, base, overrides, remainingGoal, effectiveFloor } =
    params;
  const sourceWeights = unlockedSlots.map((slot) => {
    const ov = overrides[slot.id];
    if (isValidOverride(ov)) return Math.max(1, ov);
    return Math.max(1, safeRound(base[slot.id] ?? 1));
  });
  const sumWeights = sourceWeights.reduce((acc, w) => acc + w, 0) || 1;
  let allocated = 0;

  unlockedSlots.forEach((slot, idx) => {
    if (idx === unlockedSlots.length - 1) {
      targets[slot.id] = Math.max(0, remainingGoal - allocated);
      return;
    }
    const value = Math.max(
      effectiveFloor,
      Math.round((remainingGoal * sourceWeights[idx]) / sumWeights),
    );
    targets[slot.id] = value;
    allocated += value;
  });
}

const buildEmptyRebalanceResult = (
  slots: readonly LiveSlotDescriptor[],
): RebalanceResult => {
  const empty: Record<string, number> = {};
  for (const slot of slots) empty[slot.id] = 0;
  return {
    targets: empty,
    sum: 0,
    hasLockedOverflow: false,
    lockedOverflowKcal: 0,
    minFloorApplied: 0,
  };
};

const resolveRebalanceBaseTargets = ({
  baseTargets,
  safeGoal,
  slots,
  minFloor,
}: {
  baseTargets?: Readonly<Record<string, number>>;
  safeGoal: number;
  slots: readonly LiveSlotDescriptor[];
  minFloor?: number;
}): Readonly<Record<string, number>> => {
  if (baseTargets && Object.keys(baseTargets).length > 0) return baseTargets;
  return computeRealisticDefaultSlotTargets(safeGoal, slots, minFloor);
};

const resolveRequestedFloor = (minFloor: number | undefined): number => {
  if (isValidOverride(minFloor)) return Math.floor(minFloor);
  return DEFAULT_MIN_SLOT_CALORIE_FLOOR;
};

const resolveEffectiveFloor = ({
  minFloor,
  hasLockedOverflow,
  remainingGoal,
  unlockedCount,
}: {
  minFloor: number | undefined;
  hasLockedOverflow: boolean;
  remainingGoal: number;
  unlockedCount: number;
}): number => {
  if (hasLockedOverflow) return 0;
  const requestedFloor = resolveRequestedFloor(minFloor);
  return Math.min(requestedFloor, Math.floor(remainingGoal / unlockedCount));
};

const allocateUnlockedTargets = (params: {
  targets: Record<string, number>;
  unlockedSlots: readonly LiveSlotDescriptor[];
  base: Readonly<Record<string, number>>;
  overrides: Readonly<Record<string, number>>;
  remainingGoal: number;
  effectiveFloor: number;
}): void => {
  const { unlockedSlots, overrides } = params;
  const unlockedWithOverride = unlockedSlots.filter((s) =>
    isValidOverride(overrides[s.id]),
  );
  const overrideIdSet = new Set(unlockedWithOverride.map((s) => s.id));
  const flexibleSlots = unlockedSlots.filter((s) => !overrideIdSet.has(s.id));
  if (flexibleSlots.length > 0 && unlockedWithOverride.length > 0) {
    allocateOverridesAndFlexibleSlots({
      targets: params.targets,
      unlockedWithOverride,
      flexibleSlots,
      base: params.base,
      overrides: params.overrides,
      remainingGoal: params.remainingGoal,
      effectiveFloor: params.effectiveFloor,
    });
    return;
  }
  allocateProportionally({
    targets: params.targets,
    unlockedSlots,
    base: params.base,
    overrides: params.overrides,
    remainingGoal: params.remainingGoal,
    effectiveFloor: params.effectiveFloor,
  });
};

const applyUnlockedRemainderDiff = ({
  targets,
  unlockedSlots,
  remainingGoal,
}: {
  targets: Record<string, number>;
  unlockedSlots: readonly LiveSlotDescriptor[];
  remainingGoal: number;
}): void => {
  const lastUnlocked = unlockedSlots[unlockedSlots.length - 1];
  const currentUnlockedSum = unlockedSlots.reduce(
    (acc, s) => acc + safeRound(orDefault(targets[s.id], 0)),
    0,
  );
  const diff = remainingGoal - currentUnlockedSum;
  if (diff === 0) return;
  if (!lastUnlocked) return;
  targets[lastUnlocked.id] = Math.max(
    0,
    orDefault(targets[lastUnlocked.id], 0) + diff,
  );
};

export const rebalanceSlotTargets = (params: {
  dailyGoalKcal: number;
  slots: readonly LiveSlotDescriptor[];
  baseTargets?: Readonly<Record<string, number>>;
  overrides?: Readonly<Record<string, number>>;
  lockedSlotIds?: readonly string[];
  minFloor?: number;
}): RebalanceResult => {
  const safeGoal = safeRound(params.dailyGoalKcal);
  const { slots, overrides = {}, lockedSlotIds = [] } = params;
  if (slots.length === 0 || safeGoal <= 0) {
    return buildEmptyRebalanceResult(slots);
  }

  const base = resolveRebalanceBaseTargets({
    baseTargets: params.baseTargets,
    safeGoal,
    slots,
    minFloor: params.minFloor,
  });
  const liveIdSet = new Set(slots.map((s) => s.id));
  const lockedSet = new Set(lockedSlotIds.filter((id) => liveIdSet.has(id)));
  const { targets, lockedSum } = applyLockedSlots(slots, lockedSet, base, overrides);
  const unlockedSlots = slots.filter((s) => !lockedSet.has(s.id));
  const lockedOverflowKcal = Math.max(0, lockedSum - safeGoal);
  const hasLockedOverflow = lockedOverflowKcal > 0;
  if (unlockedSlots.length === 0) {
    return {
      targets,
      sum: lockedSum,
      hasLockedOverflow,
      lockedOverflowKcal,
      minFloorApplied: 0,
    };
  }

  const remainingGoal = Math.max(0, safeGoal - lockedSum);
  const effectiveFloor = resolveEffectiveFloor({
    minFloor: params.minFloor,
    hasLockedOverflow,
    remainingGoal,
    unlockedCount: unlockedSlots.length,
  });
  allocateUnlockedTargets({
    targets,
    unlockedSlots,
    base,
    overrides,
    remainingGoal,
    effectiveFloor,
  });
  applyUnlockedRemainderDiff({ targets, unlockedSlots, remainingGoal });
  const finalSum = slots.reduce(
    (acc, s) => acc + orDefault(targets[s.id], 0),
    0,
  );
  return {
    targets,
    sum: finalSum,
    hasLockedOverflow,
    lockedOverflowKcal,
    minFloorApplied: effectiveFloor,
  };
};

export const absorbDeltaAcrossUnlockedSlots = (params: {
  sourceSlotId: string;
  deltaKcal: number;
  dailyGoalKcal: number;
  slots: readonly LiveSlotDescriptor[];
  currentTargets: Readonly<Record<string, number>>;
  lockedSlotIds?: readonly string[];
  minFloor?: number;
}): RebalanceResult => {
  const safeDelta = Number.isFinite(params.deltaKcal)
    ? Math.round(params.deltaKcal)
    : 0;
  const currentSource = safeRound(params.currentTargets[params.sourceSlotId] ?? 0);
  const nextSource = Math.max(0, currentSource + safeDelta);
  const nextLocked = Array.from(
    new Set([...(params.lockedSlotIds ?? []), params.sourceSlotId]),
  );

  return rebalanceSlotTargets({
    dailyGoalKcal: params.dailyGoalKcal,
    slots: params.slots,
    baseTargets: params.currentTargets,
    overrides: { ...params.currentTargets, [params.sourceSlotId]: nextSource },
    lockedSlotIds: nextLocked,
    minFloor: params.minFloor,
  });
};

interface RoutingState {
  itemKey: string;
  actualTime: string;
  semanticTag: SemanticMealTag;
  intent: RoutingIntent;
  servingBucket: ServingBucket;
  liveSlots: readonly LiveSlotDescriptor[];
  liveIds: ReadonlySet<string>;
  budgetById: ReadonlyMap<string, SlotBudgetSnapshot>;
  firstLiveSlot: string;
  beverageSlot: string | null;
  snackSlot: string | null;
  offDayMode: boolean;
  strictNoOverflow: boolean;
  lastMainMealSlotId?: string | null;
  notices: RoutingNotice[];
  slotDeletedOrRenamedFallback: boolean;
}

function findNextOpenSlot({
  state,
  preferredExclude,
}: {
  state: RoutingState;
  preferredExclude?: string;
}): string | null {
  for (const slot of state.liveSlots) {
    if (preferredExclude && slot.id === preferredExclude) continue;
    if (slot.role === "supplement") continue;
    const budget = state.budgetById.get(slot.id);
    if (!budget || !budget.isReached) return slot.id;
  }
  return null;
}

function buildDecision(
  state: RoutingState,
  overrides: {
    destinationSlot: string;
    routingSource: RoutingResolutionSource;
    confidence: number;
    reasonCode: RoutingNoticeKind | RoutingResolutionSource;
    isSoftSuggestion: boolean;
    fallbackUsed: boolean;
    overCapWarning: boolean;
    suggestedAlternateSlot?: string;
  },
): RoutedItemDecision {
  return {
    itemKey: state.itemKey,
    destinationSlot: overrides.destinationSlot,
    actualTime: state.actualTime,
    semanticTag: state.semanticTag,
    routingSource: overrides.routingSource,
    intent: state.intent,
    servingBucket: state.servingBucket,
    confidence: overrides.confidence,
    reasonCode: overrides.reasonCode,
    isSoftSuggestion: overrides.isSoftSuggestion,
    ...("suggestedAlternateSlot" in overrides
      ? { suggestedAlternateSlot: overrides.suggestedAlternateSlot }
      : {}),
    fallbackUsed: overrides.fallbackUsed,
    overCapWarning: overrides.overCapWarning,
    slotDeletedOrRenamedFallback: state.slotDeletedOrRenamedFallback,
    notices: state.notices,
  };
}

function resolvePreferredSlotWithCapPolicy(
  state: RoutingState,
  config: {
    preferredSlotId: string;
    routingSource: RoutingResolutionSource;
    confidence: number;
    rerouteConfidence: number;
    strictNoticeId: string;
    overCapNoticeId: string;
    keptReasonCode: RoutingNoticeKind | RoutingResolutionSource;
  },
): RoutedItemDecision {
  const budget = state.budgetById.get(config.preferredSlotId);
  const isFull = Boolean(budget && budget.isReached);

  if (isFull && state.strictNoOverflow) {
    const rerouted = findNextOpenSlot({
      state,
      preferredExclude: config.preferredSlotId,
    });
    if (rerouted) {
      state.notices.push({
        id: config.strictNoticeId,
        kind: "strict_overflow_rerouted",
        severity: "warning",
        slotId: config.preferredSlotId,
        suggestedSlotId: rerouted,
      });
      return buildDecision(state, {
        destinationSlot: rerouted,
        routingSource: "sequential_live_scan",
        confidence: config.rerouteConfidence,
        reasonCode: "strict_overflow_rerouted",
        isSoftSuggestion: false,
        suggestedAlternateSlot: config.preferredSlotId,
        fallbackUsed: true,
        overCapWarning: false,
      });
    }
  }

  if (isFull) {
    state.notices.push({
      id: config.overCapNoticeId,
      kind: "over_cap_learned_kept",
      severity: "warning",
      slotId: config.preferredSlotId,
    });
  }

  return buildDecision(state, {
    destinationSlot: config.preferredSlotId,
    routingSource: config.routingSource,
    confidence: config.confidence,
    reasonCode: pickValue({
      condition: isFull,
      truthy: config.keptReasonCode,
      falsy: config.routingSource,
    }),
    isSoftSuggestion: false,
    fallbackUsed: false,
    overCapWarning: isFull,
  });
}

function appendAffinityNotices({
  state,
  affinity,
  prefSlotId,
}: {
  state: RoutingState;
  affinity: LearnedAffinityScore;
  prefSlotId?: string;
}): void {
  if (affinity.usedFallbackForMissingSlot) {
    state.slotDeletedOrRenamedFallback = true;
    state.notices.push({
      id: `notice-pref-missing-${state.itemKey}`,
      kind: "slot_missing_fallback",
      severity: "warning",
      slotId: prefSlotId,
    });
  }
  if (affinity.switchCostHeld) {
    state.notices.push({
      id: `notice-switch-held-${state.itemKey}`,
      kind: "switch_cost_held",
      severity: "info",
      slotId: affinity.bestSlotId ?? undefined,
    });
  }
  if (affinity.antiThrashHeld) {
    state.notices.push({
      id: `notice-antithrash-${state.itemKey}`,
      kind: "anti_thrash_held",
      severity: "info",
      slotId: affinity.bestSlotId ?? undefined,
    });
  }
}

function resolveSemanticMatch(state: RoutingState): RoutedItemDecision | null {
  if (state.semanticTag === "beverage" && state.beverageSlot) {
    return resolvePreferredSlotWithCapPolicy(state, {
      preferredSlotId: state.beverageSlot,
      routingSource: "semantic_beverage",
      confidence: 0.86,
      rerouteConfidence: 0.72,
      strictNoticeId: `notice-strict-bev-${state.itemKey}`,
      overCapNoticeId: `notice-overcap-bev-${state.beverageSlot}`,
      keptReasonCode: "semantic_beverage",
    });
  }
  if (state.semanticTag === "fruit_snack" && state.snackSlot) {
    return resolvePreferredSlotWithCapPolicy(state, {
      preferredSlotId: state.snackSlot,
      routingSource: "semantic_snack",
      confidence: 0.82,
      rerouteConfidence: 0.7,
      strictNoticeId: `notice-strict-snack-${state.itemKey}`,
      overCapNoticeId: `notice-overcap-snack-${state.snackSlot}`,
      keptReasonCode: "semantic_snack",
    });
  }
  return null;
}

const isLowConfidenceSuggestion = (affinity: LearnedAffinityScore): boolean => {
  if (affinity.bestSlotId === null) return false;
  if (affinity.confidence <= 0) return false;
  return affinity.confidence < LEARNED_HIGH_CONFIDENCE_THRESHOLD;
};

const appendLowConfidenceNoticeIfNeeded = ({
  state,
  affinity,
  isLowConfidence,
}: {
  state: RoutingState;
  affinity: LearnedAffinityScore;
  isLowConfidence: boolean;
}): void => {
  if (!isLowConfidence) return;
  state.notices.push({
    id: `notice-lowconf-${state.itemKey}`,
    kind: "low_confidence_suggestion",
    severity: "info",
    suggestedSlotId: affinity.bestSlotId ?? undefined,
  });
};

const buildOpenSlotDecision = ({
  state,
  openSlot,
  affinity,
  isLowConfidence,
}: {
  state: RoutingState;
  openSlot: string;
  affinity: LearnedAffinityScore;
  isLowConfidence: boolean;
}): RoutedItemDecision => {
  appendLowConfidenceNoticeIfNeeded({ state, affinity, isLowConfidence });
  return buildDecision(state, {
    destinationSlot: openSlot,
    routingSource: pickValue({
      condition: isLowConfidence,
      truthy: "low_confidence_suggestion",
      falsy: "sequential_live_scan",
    }) as RoutingResolutionSource,
    confidence: pickValue({
      condition: isLowConfidence,
      truthy: affinity.confidence,
      falsy: 0.65,
    }),
    reasonCode: pickValue({
      condition: isLowConfidence,
      truthy: "low_confidence_suggestion",
      falsy: "sequential_live_scan",
    }) as RoutingNoticeKind | RoutingResolutionSource,
    isSoftSuggestion: isLowConfidence,
    suggestedAlternateSlot: pickValue({
      condition: isLowConfidence,
      truthy: affinity.bestSlotId ?? undefined,
      falsy: undefined,
    }),
    fallbackUsed: false,
    overCapWarning: false,
  });
};

const isLiveAffinitySlot = ({
  affinity,
  liveIds,
}: {
  affinity: LearnedAffinityScore;
  liveIds: ReadonlySet<string>;
}): boolean => {
  if (!affinity.bestSlotId) return false;
  return liveIds.has(affinity.bestSlotId);
};

const resolveAllFullFallbackSlot = ({
  state,
  affinity,
}: {
  state: RoutingState;
  affinity: LearnedAffinityScore;
}): string => {
  if (isLiveAffinitySlot({ affinity, liveIds: state.liveIds })) {
    return affinity.bestSlotId!;
  }
  return state.firstLiveSlot;
};

const buildAllFullFallbackDecision = ({
  state,
  affinity,
}: {
  state: RoutingState;
  affinity: LearnedAffinityScore;
}): RoutedItemDecision => {
  const fallbackSlot = resolveAllFullFallbackSlot({ state, affinity });
  state.notices.push({
    id: `notice-all-full-${fallbackSlot}`,
    kind: "all_slots_full_fallback",
    severity: "warning",
    slotId: fallbackSlot,
  });
  return buildDecision(state, {
    destinationSlot: fallbackSlot,
    routingSource: "soft_fallback",
    confidence: 0.4,
    reasonCode: "all_slots_full_fallback",
    isSoftSuggestion: true,
    fallbackUsed: true,
    overCapWarning: true,
  });
};

function resolveSequentialOrFallback(
  state: RoutingState,
  affinity: LearnedAffinityScore,
): RoutedItemDecision {
  const openSlot = findNextOpenSlot({ state });
  if (openSlot) {
    const isLowConfidence = isLowConfidenceSuggestion(affinity);
    return buildOpenSlotDecision({
      state,
      openSlot,
      affinity,
      isLowConfidence,
    });
  }
  return buildAllFullFallbackDecision({ state, affinity });
}

const createRoutingState = ({
  itemKey,
  actualTimeIso,
  semanticTag,
  intent,
  servingBucket,
  liveSlots,
  slotBudgets,
  offDayMode,
  strictNoOverflow,
  lastMainMealSlotId,
  now,
}: {
  itemKey: string;
  actualTimeIso?: string;
  semanticTag: SemanticMealTag;
  intent: RoutingIntent;
  servingBucket: ServingBucket;
  liveSlots: readonly LiveSlotDescriptor[];
  slotBudgets: readonly SlotBudgetSnapshot[];
  offDayMode: boolean;
  strictNoOverflow: boolean;
  lastMainMealSlotId?: string | null;
  now: Date;
}): RoutingState => ({
  itemKey,
  actualTime: orDefault(actualTimeIso, now.toISOString()),
  semanticTag,
  intent,
  servingBucket,
  liveSlots,
  liveIds: new Set(liveSlots.map((s) => s.id)),
  budgetById: new Map(slotBudgets.map((b) => [b.slotId, b])),
  firstLiveSlot: orDefault(liveSlots[0]?.id, MealTime.Breakfast),
  beverageSlot: orDefault(
    liveSlots.find((s) => s.role === "beverage")?.id,
    null,
  ),
  snackSlot: orDefault(liveSlots.find((s) => s.role === "snack")?.id, null),
  offDayMode,
  strictNoOverflow,
  lastMainMealSlotId,
  notices: [],
  slotDeletedOrRenamedFallback: false,
});

const isFollowUpHintApplicable = ({
  intent,
  lastMainMealSlotId,
  liveIds,
}: {
  intent: RoutingIntent;
  lastMainMealSlotId?: string | null;
  liveIds: ReadonlySet<string>;
}): boolean => {
  if (intent !== "follow_up_addon") return false;
  if (!lastMainMealSlotId) return false;
  return liveIds.has(lastMainMealSlotId);
};

const appendInitialRoutingNotices = ({
  state,
  intent,
  lastMainMealSlotId,
  offDayMode,
}: {
  state: RoutingState;
  intent: RoutingIntent;
  lastMainMealSlotId?: string | null;
  offDayMode: boolean;
}): void => {
  if (offDayMode) {
    state.notices.push({
      id: "notice-off-day",
      kind: "off_day_active",
      severity: "info",
    });
  }
  if (
    isFollowUpHintApplicable({
      intent,
      lastMainMealSlotId,
      liveIds: state.liveIds,
    })
  ) {
    state.notices.push({
      id: `notice-followup-${state.itemKey}`,
      kind: "follow_up_addon_hint",
      severity: "info",
      suggestedSlotId: lastMainMealSlotId!,
    });
  }
};

const resolveManualOverrideDecision = ({
  state,
  explicitOverrideSlotId,
  offDayMode,
}: {
  state: RoutingState;
  explicitOverrideSlotId?: string | null;
  offDayMode: boolean;
}): RoutedItemDecision | null => {
  if (!explicitOverrideSlotId) return null;
  if (!state.liveIds.has(explicitOverrideSlotId)) return null;
  const budget = state.budgetById.get(explicitOverrideSlotId);
  const overCapWarning = Boolean(
    !offDayMode && budget && budget.isReached,
  );
  return buildDecision(state, {
    destinationSlot: explicitOverrideSlotId,
    routingSource: "manual_override",
    confidence: 1,
    reasonCode: "manual_override",
    isSoftSuggestion: false,
    fallbackUsed: false,
    overCapWarning,
  });
};

const appendMissingOverrideNotice = ({
  state,
  explicitOverrideSlotId,
}: {
  state: RoutingState;
  explicitOverrideSlotId?: string | null;
}): void => {
  if (!explicitOverrideSlotId) return;
  if (state.liveIds.has(explicitOverrideSlotId)) return;
  state.slotDeletedOrRenamedFallback = true;
  state.notices.push({
    id: `notice-missing-slot-${explicitOverrideSlotId}`,
    kind: "slot_missing_fallback",
    severity: "warning",
    slotId: explicitOverrideSlotId,
  });
};

const resolveOffDayTarget = ({
  state,
  semanticTag,
  lastMainMealSlotId,
}: {
  state: RoutingState;
  semanticTag: SemanticMealTag;
  lastMainMealSlotId?: string | null;
}): string => {
  if (semanticTag === "beverage" && state.beverageSlot) {
    return state.beverageSlot;
  }
  if (semanticTag === "fruit_snack" && state.snackSlot) {
    return state.snackSlot;
  }
  if (lastMainMealSlotId && state.liveIds.has(lastMainMealSlotId)) {
    return lastMainMealSlotId;
  }
  return state.firstLiveSlot;
};

const buildOffDayDecision = ({
  state,
  semanticTag,
  lastMainMealSlotId,
}: {
  state: RoutingState;
  semanticTag: SemanticMealTag;
  lastMainMealSlotId?: string | null;
}): RoutedItemDecision => {
  const target = resolveOffDayTarget({
    state,
    semanticTag,
    lastMainMealSlotId,
  });
  return buildDecision(state, {
    destinationSlot: target,
    routingSource: "off_day_logged",
    confidence: 1,
    reasonCode: "off_day_active",
    isSoftSuggestion: false,
    fallbackUsed: false,
    overCapWarning: false,
  });
};

const isHighConfidenceLiveAffinity = ({
  affinity,
  liveIds,
}: {
  affinity: LearnedAffinityScore;
  liveIds: ReadonlySet<string>;
}): boolean => {
  if (!affinity.bestSlotId) return false;
  if (affinity.confidence < LEARNED_HIGH_CONFIDENCE_THRESHOLD) return false;
  return liveIds.has(affinity.bestSlotId);
};

const resolveHighConfidenceAffinityDecision = ({
  state,
  affinity,
  itemKey,
}: {
  state: RoutingState;
  affinity: LearnedAffinityScore;
  itemKey: string;
}): RoutedItemDecision | null => {
  if (
    !isHighConfidenceLiveAffinity({ affinity, liveIds: state.liveIds })
  ) {
    return null;
  }
  const bestSlotId = affinity.bestSlotId!;
  return resolvePreferredSlotWithCapPolicy(state, {
    preferredSlotId: bestSlotId,
    routingSource: "learned_preference",
    confidence: affinity.confidence,
    rerouteConfidence: affinity.confidence,
    strictNoticeId: `notice-strict-reroute-${itemKey}`,
    overCapNoticeId: `notice-overcap-kept-${bestSlotId}`,
    keptReasonCode: "over_cap_learned_kept",
  });
};

const buildWeightingContext = ({
  now,
  servingBucket,
}: {
  now: Date;
  servingBucket: ServingBucket;
}): AffinityWeightingContext => ({
  nowMs: now.getTime(),
  isWeekend: isWeekendDate(now),
  currentHour: now.getHours() + now.getMinutes() / 60,
  servingBucket,
});

function createTargetSlotContext(params: Parameters<typeof resolveTargetSlot>[0]) {
  const {
    food, liveSlots, slotBudgets, learnedPreferences = {},
    explicitOverrideSlotId, lastMainMealTimestampMs, lastMainMealSlotId,
    now = new Date(), offDayMode = false, strictNoOverflow = false,
  } = params;
  const itemKey = normalizeItemKey(food);
  const servingBucket = inferServingBucket(food.multiplier ?? food.quantity, food.energy);
  const semanticTag = classifySemanticTag(food);
  const intent = detectRapidFollowUpIntent({
    semanticTag,
    nowMs: now.getTime(),
    lastMainMealTimestampMs,
  });
  const state = createRoutingState({
    itemKey,
    actualTimeIso: params.actualTimeIso,
    semanticTag,
    intent,
    servingBucket,
    liveSlots,
    slotBudgets,
    offDayMode,
    strictNoOverflow,
    lastMainMealSlotId,
    now,
  });
  return { itemKey, servingBucket, semanticTag, intent, state, now };
}

function resolveEarlyTargetSlotDecision(params: {
  state: ReturnType<typeof createRoutingState>;
  semanticTag: ReturnType<typeof classifySemanticTag>;
  explicitOverrideSlotId?: string | null;
  offDayMode: boolean;
  lastMainMealSlotId?: string | null;
  intent: ReturnType<typeof detectRapidFollowUpIntent>;
}): RoutedItemDecision | null {
  const { state, semanticTag, explicitOverrideSlotId, offDayMode, lastMainMealSlotId, intent } = params;
  appendInitialRoutingNotices({ state, intent, lastMainMealSlotId, offDayMode });
  const manualDecision = resolveManualOverrideDecision({ state, explicitOverrideSlotId, offDayMode });
  if (manualDecision) return manualDecision;
  appendMissingOverrideNotice({ state, explicitOverrideSlotId });
  if (!offDayMode) return null;
  return buildOffDayDecision({ state, semanticTag, lastMainMealSlotId });
}

export const resolveTargetSlot = (params: {
  food: LiveFoodCandidate;
  liveSlots: readonly LiveSlotDescriptor[];
  slotBudgets: readonly SlotBudgetSnapshot[];
  learnedPreferences?: Readonly<Record<string, LearnedPreferenceEntry>>;
  explicitOverrideSlotId?: string | null;
  lastMainMealTimestampMs?: number | null;
  lastMainMealSlotId?: string | null;
  actualTimeIso?: string;
  now?: Date;
  offDayMode?: boolean;
  strictNoOverflow?: boolean;
}): RoutedItemDecision => {
  const { learnedPreferences = {}, explicitOverrideSlotId, lastMainMealSlotId, offDayMode = false } = params;
  const ctx = createTargetSlotContext(params);
  const earlyDecision = resolveEarlyTargetSlotDecision({
    state: ctx.state,
    semanticTag: ctx.semanticTag,
    explicitOverrideSlotId,
    offDayMode,
    lastMainMealSlotId,
    intent: ctx.intent,
  });
  if (earlyDecision) return earlyDecision;
  const prefEntry = ctx.itemKey ? learnedPreferences[ctx.itemKey] : undefined;
  const affinity = evaluateLearnedAffinity({
    entry: prefEntry,
    liveSlots: params.liveSlots,
    now: ctx.now,
    servingBucket: ctx.servingBucket,
    currentSlotId: prefEntry?.slotId ?? null,
    weightingContext: buildWeightingContext({ now: ctx.now, servingBucket: ctx.servingBucket }),
  });
  appendAffinityNotices({ state: ctx.state, affinity, prefSlotId: prefEntry?.slotId });
  const highConfidenceDecision = resolveHighConfidenceAffinityDecision({
    state: ctx.state,
    affinity,
    itemKey: ctx.itemKey,
  });
  if (highConfidenceDecision) return highConfidenceDecision;
  return resolveSemanticMatch(ctx.state) ?? resolveSequentialOrFallback(ctx.state, affinity);
};