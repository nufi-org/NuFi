import type { FoodItem } from "../../utils/voiceMatcher";
import {
  getQuickOptionsForUnit,
  matchFoodPortion,
  type VoiceMealUnit,
  type VoiceParsedAlternative,
  type VoiceParsedItem,
} from "../../utils/voiceMealParser";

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
    const explicitId = item.item_id?.trim();
    const base = explicitId
      ? `id::${explicitId}`
      : `${item.matched_meal_id ?? "unmatched"}::${(item.raw_name ?? "")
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

const buildKeyedEntries = (
  items: readonly VoiceParsedItem[],
  keys: readonly string[],
): Record<string, KeyedEntry> => {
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
  return entriesByKey;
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
  const entriesByKey = buildKeyedEntries(items, keys);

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

const createItemKeyRemapper = (
  oldKeys: readonly string[],
  nextKeys: readonly string[],
): (key: string) => string => {
  if (oldKeys.length !== nextKeys.length || oldKeys.length === 0) {
    return (key) => key;
  }

  const nextKeySet = new Set(nextKeys);
  const missingOld = oldKeys.filter((key) => !nextKeySet.has(key));
  const oldKeySet = new Set(oldKeys);
  const addedNew = nextKeys.filter((key) => !oldKeySet.has(key));
  if (missingOld.length !== 1 || addedNew.length !== 1) {
    return (key) => key;
  }

  const replacement = addedNew[0];
  const replaced = missingOld[0];
  return (key) => (key === replaced ? replacement : key);
};

const remapBooleanKeys = (
  values: Record<string, boolean>,
  remapKey: (key: string) => string,
  validKeys: ReadonlySet<string>,
): Record<string, boolean> => {
  const result: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(values)) {
    const mapped = remapKey(key);
    if (value && validKeys.has(mapped)) result[mapped] = true;
  }
  return result;
};

const buildReconciledDisplayOrder = (
  existingOrder: readonly string[],
  addedReview: readonly KeyedEntry[],
  addedResolved: readonly KeyedEntry[],
  entriesByKey: Record<string, KeyedEntry>,
  demotedKeys: ReadonlySet<string>,
  pendingDemotionKeys: Record<string, boolean>,
  confirmedKeys: Record<string, boolean>,
  hasActiveInteraction: boolean,
): string[] => {
  if (hasActiveInteraction) {
    return [
      ...existingOrder,
      ...addedReview.map((entry) => entry.key),
      ...addedResolved.map((entry) => entry.key),
    ];
  }

  const survivingTop: string[] = [];
  const survivingBottom: string[] = [];
  for (const key of existingOrder) {
    const entry = entriesByKey[key];
    const isInBottom =
      demotedKeys.has(key) ||
      (!pendingDemotionKeys[key] &&
        !isVoiceItemNeedsReview(entry.item, Boolean(confirmedKeys[key])));
    (isInBottom ? survivingBottom : survivingTop).push(key);
  }
  return [
    ...survivingTop,
    ...addedReview.map((entry) => entry.key),
    ...survivingBottom,
    ...addedResolved.map((entry) => entry.key),
  ];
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
const remapExpandedTriageKeys = (
  expandedKeys: Record<string, boolean>,
  remapKey: (key: string) => string,
  nextKeySet: ReadonlySet<string>,
  nextKeys: readonly string[],
): Record<string, boolean> => {
  const remapped: Record<string, boolean> = {};
  for (const key of nextKeys) remapped[key] = false;
  for (const [rawKey, value] of Object.entries(expandedKeys)) {
    const mapped = remapKey(rawKey);
    if (nextKeySet.has(mapped)) remapped[mapped] = Boolean(value);
  }
  return remapped;
};

const partitionAddedTriageEntries = (
  nextKeys: readonly string[],
  survivingSet: ReadonlySet<string>,
  entriesByKey: Record<string, KeyedEntry>,
  confirmedKeys: Record<string, boolean>,
  expandedKeys: Record<string, boolean>,
): { addedReview: KeyedEntry[]; addedResolved: KeyedEntry[] } => {
  const addedReview: KeyedEntry[] = [];
  const addedResolved: KeyedEntry[] = [];
  for (const key of nextKeys) {
    if (survivingSet.has(key)) continue;
    const entry = entriesByKey[key];
    const needsReview = isVoiceItemNeedsReview(
      entry.item,
      Boolean(confirmedKeys[key]),
    );
    if (needsReview) addedReview.push(entry);
    else addedResolved.push(entry);
    expandedKeys[key] = needsReview;
  }
  return { addedReview, addedResolved };
};

export const reconcileVoiceTriageSession = (
  state: VoiceTriageSessionState,
  items: readonly VoiceParsedItem[],
): VoiceTriageSessionState => {
  const nextKeys = getVoiceItemStableKeys(items);
  const nextKeySet = new Set(nextKeys);
  const entriesByKey = buildKeyedEntries(items, nextKeys);

  // Detect a same-length single-index swap (e.g. picking an alternative changes matched_meal_id)
  // so expansion/confirmed/visual slot state stays anchored to the swapped row instead of resetting.
  const oldKeys = state.displayOrder;
  const remapKey = createItemKeyRemapper(oldKeys, nextKeys);
  const confirmedKeys = remapBooleanKeys(
    state.confirmedKeys,
    remapKey,
    nextKeySet,
  );
  const pendingDemotionKeys = remapBooleanKeys(
    state.pendingDemotionKeys,
    remapKey,
    nextKeySet,
  );

  const demotedOrder = state.demotedOrder
    .map(remapKey)
    .filter((k) => nextKeySet.has(k));
  const demotedSet = new Set(demotedOrder);

  const expandedKeys = remapExpandedTriageKeys(
    state.expandedKeys,
    remapKey,
    nextKeySet,
    nextKeys,
  );

  const remappedDisplayOrder = state.displayOrder
    .map(remapKey)
    .filter((k) => nextKeySet.has(k));

  // Keep existing surviving items in their current locked visual order.
  const survivingSet = new Set(remappedDisplayOrder);

  const { addedReview, addedResolved } = partitionAddedTriageEntries(
    nextKeys,
    survivingSet,
    entriesByKey,
    confirmedKeys,
    expandedKeys,
  );

  addedReview.sort(compareByConfidenceThenInputOrder);
  addedResolved.sort(compareByConfidenceThenInputOrder);

  const isInitialPopulation = state.displayOrder.length === 0 && nextKeys.length > 0;
  const remappedActiveKey = state.activeInteractionKey
    ? remapKey(state.activeInteractionKey)
    : null;
  const hasActiveInteraction = Boolean(
    remappedActiveKey && nextKeySet.has(remappedActiveKey),
  );
  // Keep active rows pinned and append arrivals; otherwise preserve survivor order
  // while restoring the needs-review/resolved buckets.
  const displayOrder = buildReconciledDisplayOrder(
    remappedDisplayOrder,
    addedReview,
    addedResolved,
    entriesByKey,
    demotedSet,
    pendingDemotionKeys,
    confirmedKeys,
    hasActiveInteraction,
  );

  const finalExpandedKeys = isInitialPopulation
    ? getDefaultExpandedKeys(displayOrder)
    : expandedKeys;

  const remappedFocusedKey = state.focusedKey ? remapKey(state.focusedKey) : null;

  return {
    ...state,
    displayOrder,
    confirmedKeys,
    pendingDemotionKeys,
    demotedOrder,
    expandedKeys: finalExpandedKeys,
    focusedKey:
      remappedFocusedKey && nextKeySet.has(remappedFocusedKey)
        ? remappedFocusedKey
        : isInitialPopulation
          ? (displayOrder[0] ?? null)
          : null,
    activeInteractionKey: hasActiveInteraction ? remappedActiveKey : null,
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
  const entriesByKey = buildKeyedEntries(items, keys);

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

/**
 * Returns a bounded inline list of top candidate matches (3–5) prioritized by
 * parent/sub-part context compatibility and match score.
 */
export const rankInlineCandidates = (
  item: VoiceParsedItem,
  maxCandidates = 5,
): VoiceParsedAlternative[] => {
  const limit = Math.max(1, Math.min(5, Math.floor(maxCandidates)));
  const candidates = item.alternatives ?? [];
  if (candidates.length === 0) return [];
  const parentHint = buildInlineParentHint(item.parent_context_id);
  const subPartHint = buildInlineSubPartHint(item.sub_part_key);
  const ranked = rankCandidateEntries(
    dedupeInlineCandidates(candidates, item.matched_meal_id),
    parentHint,
    subPartHint,
  );

  return ranked.slice(0, limit).map((entry) => entry.alt);
};

const buildInlineParentHint = (parentContextId?: string): string =>
  parentContextId
    ? parentContextId.replace(/^local-/, "").replace(/-/g, " ").toLocaleLowerCase()
    : "";

const buildInlineSubPartHint = (subPartKey?: string): string =>
  subPartKey ? subPartKey.replace(/_/g, " ").toLocaleLowerCase() : "";

const dedupeInlineCandidates = (
  candidates: readonly VoiceParsedAlternative[],
  matchedMealId: string | null,
): VoiceParsedAlternative[] => {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    if (!candidate.id || candidate.id === matchedMealId || seen.has(candidate.id)) {
      return false;
    }
    seen.add(candidate.id);
    return true;
  });
};

const rankCandidateEntries = (
  candidates: readonly VoiceParsedAlternative[],
  parentHint: string,
  subPartHint: string,
): { alt: VoiceParsedAlternative; index: number; effectiveScore: number }[] => {
  const ranked = candidates.map((candidate, index) => {
    const text = `${candidate.id} ${candidate.name ?? ""} ${candidate.name_en ?? ""} ${candidate.name_ar ?? ""}`.toLocaleLowerCase();
    const boost =
      (parentHint && text.includes(parentHint) ? 0.08 : 0) +
      (subPartHint && text.includes(subPartHint) ? 0.1 : 0);
    return {
      alt: candidate,
      index,
      effectiveScore: (Number.isFinite(candidate.score) ? candidate.score : 0) + boost,
    };
  });
  ranked.sort((left, right) => {
    const difference = right.effectiveScore - left.effectiveScore;
    if (Math.abs(difference) > 1e-6) return difference;
    return left.index - right.index;
  });
  return ranked;
};

/**
 * Collects unique meal slots represented across items in encounter order.
 */
export const getVoiceMealSlotsSummary = (
  items: readonly VoiceParsedItem[],
  fallbackSlot?: string,
  explicitDetectedSlots?: readonly string[],
): string[] => {
  const slots: string[] = [];
  const pushUnique = (value?: string | null) => {
    const trimmed = value?.trim();
    if (!trimmed || slots.includes(trimmed)) return;
    slots.push(trimmed);
  };

  for (const item of items) {
    pushUnique(item.meal_slot);
  }
  if (slots.length === 0 && explicitDetectedSlots && explicitDetectedSlots.length > 0) {
    for (const slot of explicitDetectedSlots) {
      pushUnique(slot);
    }
  }
  if (slots.length === 0 && fallbackSlot) {
    pushUnique(fallbackSlot);
  }
  return slots;
};

/**
 * Swaps an item's matched food while preserving valid quantity & meal-slot metadata
 * and safely falling back to the new food's default unit/size when incompatible.
 */
const MEASUREMENT_UNITS = new Set<VoiceMealUnit>([
  "piece",
  "cup",
  "slice",
  "plate",
  "bowl",
  "tablespoon",
  "teaspoon",
  "milliliter",
  "ounce",
  "scoop",
  "bottle",
  "can",
  "pack",
  "serving",
]);

const mapMeasurementTypeToUnit = (
  measurementType: string | undefined,
): VoiceMealUnit => {
  const mapped = measurementType?.toLowerCase();
  if (mapped === "gram" || mapped === "g") return "gram";
  if (mapped && MEASUREMENT_UNITS.has(mapped as VoiceMealUnit)) {
    return mapped as VoiceMealUnit;
  }
  return "serving";
};

const resolveCandidatePortion = (
  resolvedFood: FoodItem,
  item: VoiceParsedItem,
  previousUnit: VoiceMealUnit,
  hasValidQty: boolean,
): {
  quantity: number;
  unit: VoiceMealUnit;
  portion: VoiceParsedItem["matched_portion"];
} => {
  let quantity = hasValidQty ? item.quantity : 1;
  let unit = previousUnit;
  let portion = undefined as VoiceParsedItem["matched_portion"];
  const measurements = resolvedFood.measurements ?? [];
  if (measurements.length === 0) {
    return resolveCandidateWithoutMeasurements(
      quantity,
      unit,
      previousUnit,
      hasValidQty,
      item.quantity,
    );
  }
  const match = matchFoodPortion(
    resolvedFood,
    {
      quantity,
      unit: previousUnit,
      hasExplicitUnit: previousUnit !== "gram",
      isSizeModifier: false,
      foodTokens: [],
      hadLeadingQuantity: false,
      hadTrailingQuantity: false,
    },
    previousUnit,
  );
  if (match.portion) {
    portion = match.portion;
    unit = match.resolvedUnit ?? previousUnit;
    return { quantity, unit, portion };
  }
  const fallback =
    measurements.find((measurement) => measurement.type === "piece") ??
    measurements[0];
  if (!fallback) return { quantity, unit, portion };
  portion = fallback;
  unit = mapMeasurementTypeToUnit(fallback.type);
  if (unit === "gram" && previousUnit !== "gram") quantity = 100;
  if (previousUnit === "gram" && unit !== "gram") quantity = 1;
  return { quantity, unit, portion };
};

const resolveCandidateWithoutMeasurements = (
  quantity: number,
  unit: VoiceMealUnit,
  previousUnit: VoiceMealUnit,
  hasValidQty: boolean,
  itemQuantity: number,
): {
  quantity: number;
  unit: VoiceMealUnit;
  portion: VoiceParsedItem["matched_portion"];
} => ({
  quantity:
    previousUnit === "gram"
      ? (hasValidQty ? itemQuantity : 100)
      : quantity,
  unit,
  portion: undefined,
});

const hasValidResolvedNutrition = (food: FoodItem): boolean =>
  Number.isFinite(food.calories) &&
  food.calories >= 0 &&
  Number.isFinite(food.protein) &&
  food.protein >= 0 &&
  Number.isFinite(food.carbs) &&
  food.carbs >= 0 &&
  Number.isFinite(food.fat) &&
  food.fat >= 0;

export const swapVoiceItemCandidate = (
  item: VoiceParsedItem,
  resolvedFood: FoodItem,
): VoiceParsedItem => {
  const hasValidQty = Number.isFinite(item.quantity) && item.quantity > 0;
  const previousUnit: VoiceMealUnit = item.unit;
  const resolvedPortion = resolveCandidatePortion(
    resolvedFood,
    item,
    previousUnit,
    hasValidQty,
  );
  const nutritionValid = hasValidResolvedNutrition(resolvedFood);

  return {
    ...item,
    matched_meal_id: resolvedFood.id,
    matched_food: resolvedFood,
    quantity: resolvedPortion.quantity,
    unit: resolvedPortion.unit,
    quick_options: getQuickOptionsForUnit(resolvedPortion.unit),
    matched_portion: resolvedPortion.portion,
    confidence: Math.max(normalizeVoiceConfidence(item.confidence), 0.85),
    needs_verification: !nutritionValid || item.is_default_quantity,
    ...(item.meal_slot ? { meal_slot: item.meal_slot } : {}),
    ...(item.is_meal_slot_manual ? { is_meal_slot_manual: true } : {}),
  };
};
