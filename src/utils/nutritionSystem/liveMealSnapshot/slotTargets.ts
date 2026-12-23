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

function distributeDefaultRemainder(
  allocs: number[],
  initialDiff: number,
  effectiveFloor: number,
  slotCount: number,
): number {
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
  const remainingDiff = distributeDefaultRemainder(
    allocs,
    initialDiff,
    effectiveFloor,
    slots.length,
  );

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
    const empty: Record<string, number> = {};
    for (const slot of slots) empty[slot.id] = 0;
    return {
      targets: empty,
      sum: 0,
      hasLockedOverflow: false,
      lockedOverflowKcal: 0,
      minFloorApplied: 0,
    };
  }

  const base =
    params.baseTargets && Object.keys(params.baseTargets).length > 0
      ? params.baseTargets
      : computeRealisticDefaultSlotTargets(safeGoal, slots, params.minFloor);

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
  const requestedFloor = isValidOverride(params.minFloor)
    ? Math.floor(params.minFloor)
    : DEFAULT_MIN_SLOT_CALORIE_FLOOR;
  const effectiveFloor = hasLockedOverflow
    ? 0
    : Math.min(requestedFloor, Math.floor(remainingGoal / unlockedSlots.length));

  const unlockedWithOverride = unlockedSlots.filter((s) =>
    isValidOverride(overrides[s.id]),
  );
  const overrideIdSet = new Set(unlockedWithOverride.map((s) => s.id));
  const flexibleSlots = unlockedSlots.filter((s) => !overrideIdSet.has(s.id));

  if (flexibleSlots.length > 0 && unlockedWithOverride.length > 0) {
    allocateOverridesAndFlexibleSlots({
      targets,
      unlockedWithOverride,
      flexibleSlots,
      base,
      overrides,
      remainingGoal,
      effectiveFloor,
    });
  } else {
    allocateProportionally({
      targets,
      unlockedSlots,
      base,
      overrides,
      remainingGoal,
      effectiveFloor,
    });
  }

  const lastUnlocked = unlockedSlots[unlockedSlots.length - 1];
  const currentUnlockedSum = unlockedSlots.reduce(
    (acc, s) => acc + safeRound(targets[s.id] ?? 0),
    0,
  );
  const diff = remainingGoal - currentUnlockedSum;
  if (diff !== 0 && lastUnlocked) {
    targets[lastUnlocked.id] = Math.max(0, (targets[lastUnlocked.id] ?? 0) + diff);
  }

  const finalSum = slots.reduce((acc, s) => acc + (targets[s.id] ?? 0), 0);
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

function findNextOpenSlot(
  state: RoutingState,
  preferredExclude?: string,
): string | null {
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
    const rerouted = findNextOpenSlot(state, config.preferredSlotId);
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
    reasonCode: isFull ? config.keptReasonCode : config.routingSource,
    isSoftSuggestion: false,
    fallbackUsed: false,
    overCapWarning: isFull,
  });
}

function appendAffinityNotices(
  state: RoutingState,
  affinity: LearnedAffinityScore,
  prefSlotId?: string,
): void {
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

function resolveSequentialOrFallback(
  state: RoutingState,
  affinity: LearnedAffinityScore,
): RoutedItemDecision {
  const openSlot = findNextOpenSlot(state);
  if (openSlot) {
    const isLowConfidenceSuggestion =
      affinity.bestSlotId !== null &&
      affinity.confidence > 0 &&
      affinity.confidence < LEARNED_HIGH_CONFIDENCE_THRESHOLD;
    if (isLowConfidenceSuggestion) {
      state.notices.push({
        id: `notice-lowconf-${state.itemKey}`,
        kind: "low_confidence_suggestion",
        severity: "info",
        suggestedSlotId: affinity.bestSlotId ?? undefined,
      });
    }
    return buildDecision(state, {
      destinationSlot: openSlot,
      routingSource: "sequential_live_scan",
      confidence: isLowConfidenceSuggestion ? affinity.confidence : 0.65,
      reasonCode: isLowConfidenceSuggestion
        ? "low_confidence_suggestion"
        : "sequential_live_scan",
      isSoftSuggestion: isLowConfidenceSuggestion,
      suggestedAlternateSlot: isLowConfidenceSuggestion
        ? (affinity.bestSlotId ?? undefined)
        : undefined,
      fallbackUsed: false,
      overCapWarning: false,
    });
  }

  const fallbackSlot =
    affinity.bestSlotId && state.liveIds.has(affinity.bestSlotId)
      ? affinity.bestSlotId
      : state.firstLiveSlot;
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
  const {
    food,
    liveSlots,
    slotBudgets,
    learnedPreferences = {},
    explicitOverrideSlotId,
    lastMainMealTimestampMs,
    lastMainMealSlotId,
    now = new Date(),
    offDayMode = false,
    strictNoOverflow = false,
  } = params;

  const itemKey = normalizeItemKey(food);
  const servingBucket = inferServingBucket(
    food.multiplier ?? food.quantity,
    food.energy,
  );
  const semanticTag = classifySemanticTag(food);
  const intent = detectRapidFollowUpIntent({
    semanticTag,
    nowMs: now.getTime(),
    lastMainMealTimestampMs,
  });

  const state: RoutingState = {
    itemKey,
    actualTime: params.actualTimeIso ?? now.toISOString(),
    semanticTag,
    intent,
    servingBucket,
    liveSlots,
    liveIds: new Set(liveSlots.map((s) => s.id)),
    budgetById: new Map(slotBudgets.map((b) => [b.slotId, b])),
    firstLiveSlot: liveSlots[0]?.id ?? MealTime.Breakfast,
    beverageSlot: liveSlots.find((s) => s.role === "beverage")?.id ?? null,
    snackSlot: liveSlots.find((s) => s.role === "snack")?.id ?? null,
    offDayMode,
    strictNoOverflow,
    lastMainMealSlotId,
    notices: [],
    slotDeletedOrRenamedFallback: false,
  };

  if (offDayMode) {
    state.notices.push({
      id: "notice-off-day",
      kind: "off_day_active",
      severity: "info",
    });
  }
  if (
    intent === "follow_up_addon" &&
    lastMainMealSlotId &&
    state.liveIds.has(lastMainMealSlotId)
  ) {
    state.notices.push({
      id: `notice-followup-${itemKey}`,
      kind: "follow_up_addon_hint",
      severity: "info",
      suggestedSlotId: lastMainMealSlotId,
    });
  }

  if (explicitOverrideSlotId && state.liveIds.has(explicitOverrideSlotId)) {
    const budget = state.budgetById.get(explicitOverrideSlotId);
    return buildDecision(state, {
      destinationSlot: explicitOverrideSlotId,
      routingSource: "manual_override",
      confidence: 1,
      reasonCode: "manual_override",
      isSoftSuggestion: false,
      fallbackUsed: false,
      overCapWarning: Boolean(!offDayMode && budget && budget.isReached),
    });
  }

  if (explicitOverrideSlotId && !state.liveIds.has(explicitOverrideSlotId)) {
    state.slotDeletedOrRenamedFallback = true;
    state.notices.push({
      id: `notice-missing-slot-${explicitOverrideSlotId}`,
      kind: "slot_missing_fallback",
      severity: "warning",
      slotId: explicitOverrideSlotId,
    });
  }

  if (offDayMode) {
    const target =
      (semanticTag === "beverage" && state.beverageSlot) ||
      (semanticTag === "fruit_snack" && state.snackSlot) ||
      (lastMainMealSlotId && state.liveIds.has(lastMainMealSlotId)
        ? lastMainMealSlotId
        : state.firstLiveSlot);
    return buildDecision(state, {
      destinationSlot: target,
      routingSource: "off_day_logged",
      confidence: 1,
      reasonCode: "off_day_active",
      isSoftSuggestion: false,
      fallbackUsed: false,
      overCapWarning: false,
    });
  }

  const prefEntry = itemKey ? learnedPreferences[itemKey] : undefined;
  const weightingContext: AffinityWeightingContext = {
    nowMs: now.getTime(),
    isWeekend: isWeekendDate(now),
    currentHour: now.getHours() + now.getMinutes() / 60,
    servingBucket,
  };
  const affinity = evaluateLearnedAffinity({
    entry: prefEntry,
    liveSlots,
    now,
    servingBucket,
    currentSlotId: prefEntry?.slotId ?? null,
    weightingContext,
  });
  appendAffinityNotices(state, affinity, prefEntry?.slotId);

  if (
    affinity.bestSlotId &&
    affinity.confidence >= LEARNED_HIGH_CONFIDENCE_THRESHOLD &&
    state.liveIds.has(affinity.bestSlotId)
  ) {
    return resolvePreferredSlotWithCapPolicy(state, {
      preferredSlotId: affinity.bestSlotId,
      routingSource: "learned_preference",
      confidence: affinity.confidence,
      rerouteConfidence: affinity.confidence,
      strictNoticeId: `notice-strict-reroute-${itemKey}`,
      overCapNoticeId: `notice-overcap-kept-${affinity.bestSlotId}`,
      keptReasonCode: "over_cap_learned_kept",
    });
  }

  return (
    resolveSemanticMatch(state) ?? resolveSequentialOrFallback(state, affinity)
  );
};
