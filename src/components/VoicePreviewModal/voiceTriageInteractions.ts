import type { VoiceParsedItem } from "../../utils/voiceMealParser";
import {
  buildKeyedEntries,
  compareByConfidenceThenInputOrder,
  computeInitialBucketOrder,
} from "./voiceTriageOrdering";
import {
  getVoiceItemStableKeys,
  type VoiceDemotionBoundary,
  type VoiceTriageSessionState,
} from "./voiceTriageTypes";

const SESSION_BOUNDARIES = new Set<VoiceDemotionBoundary>([
  "confirm_all",
  "resort",
  "save",
  "reopen",
]);

type VoiceKeyedEntry = ReturnType<typeof buildKeyedEntries>[string];

const partitionPendingDemotions = (
  state: VoiceTriageSessionState,
  entriesByKey: ReturnType<typeof buildKeyedEntries>,
  keySet: Set<string>,
  targetFilter: Set<string> | null,
): { toFlush: VoiceKeyedEntry[]; remainingPending: Record<string, boolean> } => {
  const toFlush: VoiceKeyedEntry[] = [];
  const remainingPending: Record<string, boolean> = {};
  for (const key of Object.keys(state.pendingDemotionKeys)) {
    if (!state.pendingDemotionKeys[key] || !keySet.has(key)) continue;
    if (!targetFilter || targetFilter.has(key)) {
      toFlush.push(entriesByKey[key]);
    } else {
      remainingPending[key] = true;
    }
  }
  return { toFlush, remainingPending };
};

const buildNextDemotedOrder = (
  state: VoiceTriageSessionState,
  toFlush: VoiceKeyedEntry[],
  keySet: Set<string>,
): { nextDemotedOrder: string[]; demotedFinalSet: Set<string> } => {
  toFlush.sort(compareByConfidenceThenInputOrder);
  const existingKeys = state.demotedOrder.filter((k) => keySet.has(k));
  const existingDemotedSet = new Set(existingKeys);
  const newlyFlushedKeys = toFlush
    .map((entry) => entry.key)
    .filter((key) => !existingDemotedSet.has(key));
  const nextDemotedOrder = [...existingKeys, ...newlyFlushedKeys];
  return { nextDemotedOrder, demotedFinalSet: new Set(nextDemotedOrder) };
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
  const isSessionBoundary = SESSION_BOUNDARIES.has(boundary);

  // Open picker / sheet / active edit blocks non-session demotion to prevent mid-gesture jumps.
  if (!isSessionBoundary && state.activeInteractionKey !== null) {
    return state;
  }

  const keys = getVoiceItemStableKeys(items);
  const keySet = new Set(keys);
  const entriesByKey = buildKeyedEntries(items, keys);
  const targetFilter = options?.targetKeys ? new Set(options.targetKeys) : null;
  const { toFlush, remainingPending } = partitionPendingDemotions(
    state,
    entriesByKey,
    keySet,
    targetFilter,
  );

  if (toFlush.length === 0 && !isSessionBoundary) {
    return state;
  }

  const { nextDemotedOrder, demotedFinalSet } = buildNextDemotedOrder(
    state,
    toFlush,
    keySet,
  );
  const { displayOrder } = computeInitialBucketOrder({
    items,
    keys,
    confirmedKeys: state.confirmedKeys,
    pendingDemotionKeys: remainingPending,
    demotedOrder: nextDemotedOrder,
  });

  // Preserve relative order of existing bottom-bucket items + demoted append order
  const topAndNaturalResolved = displayOrder.filter((key) => !demotedFinalSet.has(key));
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
  const { displayOrder } = computeInitialBucketOrder({
    items,
    keys,
    confirmedKeys: nextConfirmed,
    pendingDemotionKeys: nextPending,
    demotedOrder: nextDemotedOrder,
  });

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
