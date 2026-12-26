import type { VoiceParsedItem } from "../../utils/voiceMealParser";

export const VOICE_LOW_CONFIDENCE_THRESHOLD = 0.5;

export type VoiceTriageBucket = "needs_review" | "resolved";

export type VoiceDemotionBoundary =
  | "collapse"
  | "focus_shift"
  | "confirm_all"
  | "resort"
  | "save"
  | "reopen";

export interface VoiceTriageSessionState {
  sessionKey: string;
  /** Visual order of stable item keys. Remains locked during active editing to prevent row thrashing. */
  displayOrder: string[];
  /** Item keys explicitly confirmed or resolved by the user during review. */
  confirmedKeys: Record<string, boolean>;
  /** Confirmed item keys still pinned at their current slot until a clean boundary occurs. */
  pendingDemotionKeys: Record<string, boolean>;
  /** Ordered list of item keys demoted to the end of the bottom bucket (preserves existing bottom order). */
  demotedOrder: string[];
  /** Expansion state per item key (`true` = full card, `false` = compact summary row). */
  expandedKeys: Record<string, boolean>;
  /** Most recently focused/interacted item key. */
  focusedKey: string | null;
  /** Item key that currently owns an open picker, sheet, modal, or unsubmitted edit (blocks demotion). */
  activeInteractionKey: string | null;
}

export interface VoiceTriageRow {
  key: string;
  originalIndex: number;
  item: VoiceParsedItem;
  normalizedConfidence: number;
  bucket: VoiceTriageBucket;
  isLowConfidence: boolean;
  needsReview: boolean;
  isConfirmed: boolean;
  isPendingDemotion: boolean;
  isExpanded: boolean;
  isFocused: boolean;
}

/**
 * Normalizes voice parser/match confidence to `[0, 1]`.
 *
 * Contract:
 * - Missing, null, undefined, or non-finite values default to `1` (`100%`) so
 *   explicit ambiguity/missing-match flags remain orthogonal to score absence.
 * - Values in `[0, 1]` stay on the unit scale.
 * - Values in `(1, 100]` are treated as percentages and divided by `100`.
 * - Values `< 0` clamp to `0`; values `> 100` clamp to `1`.
 */
export const normalizeVoiceConfidence = (rawConfidence?: number | null): number => {
  if (rawConfidence === undefined || rawConfidence === null || !Number.isFinite(rawConfidence)) {
    return 1;
  }
  if (rawConfidence <= 0) return 0;
  if (rawConfidence <= 1) return Number(rawConfidence.toFixed(4));
  if (rawConfidence <= 100) return Number((rawConfidence / 100).toFixed(4));
  return 1;
};

/**
 * Returns stable keys for each item using identity + occurrence counter so
 * reordering or demotion never relies on array index alone and duplicate items
 * keep distinct keys.
 */
export const getVoiceItemStableKeys = (
  items: readonly VoiceParsedItem[],
): string[] => {
  const counts: Record<string, number> = {};
  return items.map((item) => {
    const base = `${item.matched_meal_id ?? "unmatched"}::${(item.raw_name ?? "")
      .trim()
      .toLocaleLowerCase()}`;
    const occurrence = counts[base] ?? 0;
    counts[base] = occurrence + 1;
    return `${base}::${occurrence}`;
  });
};

/**
 * Determines whether an item has any review trigger (`< 50%` normalized
 * confidence, unmatched catalog food, default quantity, size/range/self-correction,
 * or explicit `needs_verification`).
 */
export const hasVoiceItemReviewSignals = (item: VoiceParsedItem): boolean => {
  const unmatched = !item.matched_meal_id || !item.matched_food;
  const lowConfidence =
    normalizeVoiceConfidence(item.confidence) < VOICE_LOW_CONFIDENCE_THRESHOLD;
  return Boolean(
    unmatched ||
      lowConfidence ||
      item.needs_verification ||
      item.is_default_quantity ||
      item.was_self_corrected ||
      item.quantity_range,
  );
};

export const isVoiceItemNeedsReview = (
  item: VoiceParsedItem,
  isConfirmed: boolean,
): boolean => {
  if (isConfirmed) return false;
  return hasVoiceItemReviewSignals(item);
};

/**
 * Default expansion rules by item count:
 * - 1-2 items: expand all items.
 * - 3 items: expand only the first item (lowest confidence / top review item); collapse the other 2.
 * - 4+ items: collapse all items by default.
 */
export const getDefaultExpandedKeys = (
  orderedKeys: readonly string[],
): Record<string, boolean> => {
  const expanded: Record<string, boolean> = {};
  const count = orderedKeys.length;
  if (count <= 2) {
    for (const key of orderedKeys) {
      expanded[key] = true;
    }
    return expanded;
  }
  if (count === 3) {
    orderedKeys.forEach((key, index) => {
      expanded[key] = index === 0;
    });
    return expanded;
  }
  for (const key of orderedKeys) {
    expanded[key] = false;
  }
  return expanded;
};

interface KeyedEntry {
  key: string;
  originalIndex: number;
  item: VoiceParsedItem;
  confidence: number;
}

const compareByConfidenceThenInputOrder = (a: KeyedEntry, b: KeyedEntry): number => {
  const diff = a.confidence - b.confidence;
  if (Math.abs(diff) > 1e-6) return diff;
  return a.originalIndex - b.originalIndex;
};

const computeInitialBucketOrder = (
  items: readonly VoiceParsedItem[],
  keys: readonly string[],
  confirmedKeys: Record<string, boolean>,
  pendingDemotionKeys: Record<string, boolean>,
  demotedOrder: readonly string[],
): {
  topKeys: string[];
  resolvedNaturalKeys: string[];
  validDemotedKeys: string[];
  displayOrder: string[];
} => {
  const entriesByKey: Record<string, KeyedEntry> = {};
  keys.forEach((key, originalIndex) => {
    const item = items[originalIndex];
    entriesByKey[key] = {
      key,
      originalIndex,
      item,
      confidence: normalizeVoiceConfidence(item.confidence),
    };
  });

  const demotedSet = new Set(demotedOrder.filter((k) => k in entriesByKey));
  const validDemotedKeys = demotedOrder.filter((k) => k in entriesByKey);

  const topEntries: KeyedEntry[] = [];
  const resolvedNaturalEntries: KeyedEntry[] = [];

  for (const key of keys) {
    if (demotedSet.has(key)) continue;
    const entry = entriesByKey[key];
    const isConfirmed = Boolean(confirmedKeys[key]);
    const isPending = Boolean(pendingDemotionKeys[key]);

    // Confirmed items still pending demotion remain visually pinned in the top bucket
    // until a clean boundary moves them into demotedOrder.
    if (isPending || isVoiceItemNeedsReview(entry.item, isConfirmed)) {
      topEntries.push(entry);
    } else {
      resolvedNaturalEntries.push(entry);
    }
  }

  topEntries.sort(compareByConfidenceThenInputOrder);
  resolvedNaturalEntries.sort(compareByConfidenceThenInputOrder);

  const topKeys = topEntries.map((e) => e.key);
  const resolvedNaturalKeys = resolvedNaturalEntries.map((e) => e.key);

  return {
    topKeys,
    resolvedNaturalKeys,
    validDemotedKeys,
    displayOrder: [...topKeys, ...resolvedNaturalKeys, ...validDemotedKeys],
  };
};

export const createVoiceTriageSession = (
  items: readonly VoiceParsedItem[],
  sessionKey = "default",
): VoiceTriageSessionState => {
  const keys = getVoiceItemStableKeys(items);
  const { displayOrder } = computeInitialBucketOrder(items, keys, {}, {}, []);
  const expandedKeys = getDefaultExpandedKeys(displayOrder);

  return {
    sessionKey,
    displayOrder,
    confirmedKeys: {},
    pendingDemotionKeys: {},
    demotedOrder: [],
    expandedKeys,
    focusedKey: displayOrder[0] ?? null,
    activeInteractionKey: null,
  };
};

/**
 * Reconciles session state when items are edited (quantity/portion/alternative),
 * appended (companion/follow-up), or removed WITHOUT jumping rows unexpectedly
 * for remaining items.
 */
export const reconcileVoiceTriageSession = (
  state: VoiceTriageSessionState,
  items: readonly VoiceParsedItem[],
): VoiceTriageSessionState => {
  const nextKeys = getVoiceItemStableKeys(items);
  const nextKeySet = new Set(nextKeys);
  const entriesByKey: Record<string, KeyedEntry> = {};
  nextKeys.forEach((key, originalIndex) => {
    const item = items[originalIndex];
    entriesByKey[key] = {
      key,
      originalIndex,
      item,
      confidence: normalizeVoiceConfidence(item.confidence),
    };
  });

  const confirmedKeys: Record<string, boolean> = {};
  for (const key of nextKeys) {
    if (state.confirmedKeys[key]) confirmedKeys[key] = true;
  }

  const pendingDemotionKeys: Record<string, boolean> = {};
  for (const key of nextKeys) {
    if (state.pendingDemotionKeys[key]) pendingDemotionKeys[key] = true;
  }

  const demotedOrder = state.demotedOrder.filter((k) => nextKeySet.has(k));
  const demotedSet = new Set(demotedOrder);

  const expandedKeys: Record<string, boolean> = {};
  for (const key of nextKeys) {
    expandedKeys[key] = key in state.expandedKeys ? Boolean(state.expandedKeys[key]) : false;
  }

  // Keep existing surviving items in their current locked visual order.
  const surviving = state.displayOrder.filter((k) => nextKeySet.has(k));
  const survivingSet = new Set(surviving);

  const addedReview: KeyedEntry[] = [];
  const addedResolved: KeyedEntry[] = [];
  for (const key of nextKeys) {
    if (survivingSet.has(key)) continue;
    const entry = entriesByKey[key];
    if (isVoiceItemNeedsReview(entry.item, Boolean(confirmedKeys[key]))) {
      addedReview.push(entry);
    } else {
      addedResolved.push(entry);
    }
    expandedKeys[key] = isVoiceItemNeedsReview(entry.item, Boolean(confirmedKeys[key]));
  }

  addedReview.sort(compareByConfidenceThenInputOrder);
  addedResolved.sort(compareByConfidenceThenInputOrder);

  // Split surviving into top-side (needs review or pending demotion) and bottom-side (already resolved/demoted)
  // while strictly preserving the exact relative visual order of surviving items!
  const survivingTop: string[] = [];
  const survivingBottom: string[] = [];
  for (const key of surviving) {
    const entry = entriesByKey[key];
    const inBottom =
      demotedSet.has(key) ||
      (!pendingDemotionKeys[key] &&
        !isVoiceItemNeedsReview(entry.item, Boolean(confirmedKeys[key])));
    if (inBottom) {
      survivingBottom.push(key);
    } else {
      survivingTop.push(key);
    }
  }

  const isInitialPopulation = state.displayOrder.length === 0 && nextKeys.length > 0;

  const displayOrder = [
    ...survivingTop,
    ...addedReview.map((e) => e.key),
    ...survivingBottom,
    ...addedResolved.map((e) => e.key),
  ];

  const finalExpandedKeys = isInitialPopulation
    ? getDefaultExpandedKeys(displayOrder)
    : expandedKeys;

  return {
    ...state,
    displayOrder,
    confirmedKeys,
    pendingDemotionKeys,
    demotedOrder,
    expandedKeys: finalExpandedKeys,
    focusedKey:
      state.focusedKey && nextKeySet.has(state.focusedKey)
        ? state.focusedKey
        : isInitialPopulation
          ? (displayOrder[0] ?? null)
          : null,
    activeInteractionKey:
      state.activeInteractionKey && nextKeySet.has(state.activeInteractionKey)
        ? state.activeInteractionKey
        : null,
  };
};

/**
 * Demotes pending confirmed items ONLY at clean boundaries, appending flushed
 * items to the end of the bottom bucket so existing bottom-bucket items never jump.
 */
export const flushPendingDemotions = (
  state: VoiceTriageSessionState,
  items: readonly VoiceParsedItem[],
  boundary: VoiceDemotionBoundary,
  options?: { targetKeys?: readonly string[] },
): VoiceTriageSessionState => {
  const isSessionBoundary =
    boundary === "confirm_all" ||
    boundary === "resort" ||
    boundary === "save" ||
    boundary === "reopen";

  // Open picker / sheet / active edit blocks non-session demotion to prevent mid-gesture jumps.
  if (!isSessionBoundary && state.activeInteractionKey !== null) {
    return state;
  }

  const keys = getVoiceItemStableKeys(items);
  const keySet = new Set(keys);
  const entriesByKey: Record<string, KeyedEntry> = {};
  keys.forEach((key, originalIndex) => {
    entriesByKey[key] = {
      key,
      originalIndex,
      item: items[originalIndex],
      confidence: normalizeVoiceConfidence(items[originalIndex].confidence),
    };
  });

  const targetFilter = options?.targetKeys ? new Set(options.targetKeys) : null;
  const toFlush: KeyedEntry[] = [];
  const remainingPending: Record<string, boolean> = {};

  for (const key of Object.keys(state.pendingDemotionKeys)) {
    if (!state.pendingDemotionKeys[key] || !keySet.has(key)) continue;
    if (!targetFilter || targetFilter.has(key)) {
      toFlush.push(entriesByKey[key]);
    } else {
      remainingPending[key] = true;
    }
  }

  if (toFlush.length === 0 && !isSessionBoundary) {
    return state;
  }

  toFlush.sort(compareByConfidenceThenInputOrder);
  const existingDemotedSet = new Set(state.demotedOrder.filter((k) => keySet.has(k)));
  const nextDemotedOrder = [
    ...state.demotedOrder.filter((k) => keySet.has(k)),
    ...toFlush.map((e) => e.key).filter((k) => !existingDemotedSet.has(k)),
  ];

  const { displayOrder } = computeInitialBucketOrder(
    items,
    keys,
    state.confirmedKeys,
    remainingPending,
    nextDemotedOrder,
  );

  // Preserve relative order of existing bottom-bucket items + demoted append order
  const demotedFinalSet = new Set(nextDemotedOrder);
  const topAndNaturalResolved = displayOrder.filter((k) => !demotedFinalSet.has(k));
  const finalDisplayOrder = [...topAndNaturalResolved, ...nextDemotedOrder];

  return {
    ...state,
    displayOrder: finalDisplayOrder,
    pendingDemotionKeys: remainingPending,
    demotedOrder: nextDemotedOrder,
    activeInteractionKey: isSessionBoundary ? null : state.activeInteractionKey,
  };
};

export const confirmVoiceTriageItem = (
  state: VoiceTriageSessionState,
  itemKey: string,
): VoiceTriageSessionState => {
  const demotedSet = new Set(state.demotedOrder);
  const nextConfirmed = { ...state.confirmedKeys, [itemKey]: true };
  // If already demoted to bottom, keep it settled there; otherwise pin in place until boundary.
  const nextPending = demotedSet.has(itemKey)
    ? state.pendingDemotionKeys
    : { ...state.pendingDemotionKeys, [itemKey]: true };

  return {
    ...state,
    confirmedKeys: nextConfirmed,
    pendingDemotionKeys: nextPending,
    focusedKey: itemKey,
  };
};

export const unconfirmVoiceTriageItem = (
  state: VoiceTriageSessionState,
  itemKey: string,
  items: readonly VoiceParsedItem[],
): VoiceTriageSessionState => {
  const nextConfirmed = { ...state.confirmedKeys };
  delete nextConfirmed[itemKey];

  const nextPending = { ...state.pendingDemotionKeys };
  const wasPendingOnly = Boolean(nextPending[itemKey]);
  delete nextPending[itemKey];

  const wasDemoted = state.demotedOrder.includes(itemKey);
  const nextDemotedOrder = state.demotedOrder.filter((k) => k !== itemKey);

  // If it was still pinned in place, unconfirming never jumps rows!
  if (wasPendingOnly && !wasDemoted) {
    return {
      ...state,
      confirmedKeys: nextConfirmed,
      pendingDemotionKeys: nextPending,
    };
  }

  // If it was already demoted to the bottom and item still needs review (or user explicitly unconfirmed),
  // restore ordering cleanly without disturbing other demoted items.
  const keys = getVoiceItemStableKeys(items);
  const { displayOrder } = computeInitialBucketOrder(
    items,
    keys,
    nextConfirmed,
    nextPending,
    nextDemotedOrder,
  );

  return {
    ...state,
    displayOrder,
    confirmedKeys: nextConfirmed,
    pendingDemotionKeys: nextPending,
    demotedOrder: nextDemotedOrder,
  };
};

export const setVoiceTriagePickerActive = (
  state: VoiceTriageSessionState,
  itemKey: string | null,
): VoiceTriageSessionState => ({
  ...state,
  activeInteractionKey: itemKey,
  ...(itemKey ? { focusedKey: itemKey } : {}),
});

export const focusVoiceTriageItem = (
  state: VoiceTriageSessionState,
  nextKey: string | null,
  items: readonly VoiceParsedItem[],
): VoiceTriageSessionState => {
  if (!nextKey || nextKey === state.focusedKey) {
    return { ...state, focusedKey: nextKey };
  }
  if (state.activeInteractionKey !== null) {
    return { ...state, focusedKey: nextKey };
  }
  const pendingOtherKeys = Object.keys(state.pendingDemotionKeys).filter(
    (k) => state.pendingDemotionKeys[k] && k !== nextKey,
  );
  if (pendingOtherKeys.length === 0) {
    return { ...state, focusedKey: nextKey };
  }
  const flushed = flushPendingDemotions(state, items, "focus_shift", {
    targetKeys: pendingOtherKeys,
  });
  return { ...flushed, focusedKey: nextKey };
};

export const toggleVoiceTriageExpand = (
  state: VoiceTriageSessionState,
  itemKey: string,
  items: readonly VoiceParsedItem[],
): VoiceTriageSessionState => {
  const isCurrentlyExpanded = Boolean(state.expandedKeys[itemKey]);
  const nextExpandedKeys: Record<string, boolean> = {
    ...state.expandedKeys,
    [itemKey]: !isCurrentlyExpanded,
  };

  let nextState: VoiceTriageSessionState = {
    ...state,
    expandedKeys: nextExpandedKeys,
  };

  // Collapsing a confirmed pending-demotion item cleanly demotes that item to bottom.
  if (isCurrentlyExpanded) {
    nextState = { ...nextState, focusedKey: itemKey };
    if (nextState.pendingDemotionKeys[itemKey] && nextState.activeInteractionKey !== itemKey) {
      nextState = flushPendingDemotions(nextState, items, "collapse", {
        targetKeys: [itemKey],
      });
    }
    return nextState;
  }

  // Expanding a different item shifts settled focus and demotes previously confirmed items (if no picker open).
  return focusVoiceTriageItem(nextState, itemKey, items);
};

export const confirmAllVoiceTriageItems = (
  state: VoiceTriageSessionState,
  items: readonly VoiceParsedItem[],
): VoiceTriageSessionState => {
  const keys = getVoiceItemStableKeys(items);
  const confirmedKeys = { ...state.confirmedKeys };
  const pendingDemotionKeys = { ...state.pendingDemotionKeys };
  const demotedSet = new Set(state.demotedOrder);

  for (const key of keys) {
    confirmedKeys[key] = true;
    if (!demotedSet.has(key)) {
      pendingDemotionKeys[key] = true;
    }
  }

  return flushPendingDemotions(
    {
      ...state,
      confirmedKeys,
      pendingDemotionKeys,
    },
    items,
    "confirm_all",
  );
};

export const getOrderedVoiceTriageRows = (
  state: VoiceTriageSessionState,
  items: readonly VoiceParsedItem[],
): VoiceTriageRow[] => {
  const reconciled = reconcileVoiceTriageSession(state, items);
  const keys = getVoiceItemStableKeys(items);
  const indexByKey: Record<string, number> = {};
  keys.forEach((key, idx) => {
    indexByKey[key] = idx;
  });

  return reconciled.displayOrder
    .map((key): VoiceTriageRow | null => {
      const originalIndex = indexByKey[key];
      if (originalIndex === undefined) return null;
      const item = items[originalIndex];
      const normalizedConfidence = normalizeVoiceConfidence(item.confidence);
      const isConfirmed = Boolean(reconciled.confirmedKeys[key]);
      const isPendingDemotion = Boolean(reconciled.pendingDemotionKeys[key]);
      const needsReview = isVoiceItemNeedsReview(item, isConfirmed);
      const bucket: VoiceTriageBucket =
        needsReview || isPendingDemotion ? "needs_review" : "resolved";

      return {
        key,
        originalIndex,
        item,
        normalizedConfidence,
        bucket,
        isLowConfidence: normalizedConfidence < VOICE_LOW_CONFIDENCE_THRESHOLD,
        needsReview,
        isConfirmed,
        isPendingDemotion,
        isExpanded: Boolean(reconciled.expandedKeys[key]),
        isFocused: reconciled.focusedKey === key,
      };
    })
    .filter((row): row is VoiceTriageRow => row !== null);
};
