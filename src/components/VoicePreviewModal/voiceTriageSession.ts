import type { VoiceParsedItem } from "../../utils/voiceMealParser";
import {
  VOICE_LOW_CONFIDENCE_THRESHOLD,
  normalizeVoiceConfidence,
} from "../../utils/voiceTriageConfidence";
import {
  buildKeyedEntries,
  buildReconciledDisplayOrder,
  compareByConfidenceThenInputOrder,
  computeInitialBucketOrder,
  createItemKeyRemapper,
  partitionAddedTriageEntries,
  remapBooleanKeys,
  remapExpandedTriageKeys,
} from "./voiceTriageOrdering";
import {
  getDefaultExpandedKeys,
  getVoiceItemStableKeys,
  isVoiceItemNeedsReview,
  type VoiceTriageBucket,
  type VoiceTriageRow,
  type VoiceTriageSessionState,
} from "./voiceTriageTypes";

export const createVoiceTriageSession = (
  items: readonly VoiceParsedItem[],
  sessionKey = "default",
): VoiceTriageSessionState => {
  const keys = getVoiceItemStableKeys(items);
  const { displayOrder } = computeInitialBucketOrder({ items, keys, confirmedKeys: {}, pendingDemotionKeys: {}, demotedOrder: [] });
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
function resolveRemappedSessionState(
  state: VoiceTriageSessionState,
  nextKeys: readonly string[],
  nextKeySet: ReadonlySet<string>,
) {
  const remapKey = createItemKeyRemapper(state.displayOrder, nextKeys);
  return {
    remapKey,
    confirmedKeys: remapBooleanKeys(state.confirmedKeys, remapKey, nextKeySet),
    pendingDemotionKeys: remapBooleanKeys(state.pendingDemotionKeys, remapKey, nextKeySet),
    demotedOrder: state.demotedOrder.map(remapKey).filter((k) => nextKeySet.has(k)),
    expandedKeys: remapExpandedTriageKeys(state.expandedKeys, remapKey, nextKeySet, nextKeys),
    remappedDisplayOrder: state.displayOrder.map(remapKey).filter((k) => nextKeySet.has(k)),
  };
}

function resolveReconciledFocusedKey(params: {
  remappedFocusedKey: string | null;
  nextKeySet: ReadonlySet<string>;
  isInitialPopulation: boolean;
  displayOrder: string[];
}): string | null {
  const { remappedFocusedKey, nextKeySet, isInitialPopulation, displayOrder } = params;
  if (remappedFocusedKey && nextKeySet.has(remappedFocusedKey)) return remappedFocusedKey;
  if (isInitialPopulation) return displayOrder[0] ?? null;
  return null;
}

export const reconcileVoiceTriageSession = (
  state: VoiceTriageSessionState,
  items: readonly VoiceParsedItem[],
): VoiceTriageSessionState => {
  const nextKeys = getVoiceItemStableKeys(items);
  const nextKeySet = new Set(nextKeys);
  const entriesByKey = buildKeyedEntries(items, nextKeys);
  const remapped = resolveRemappedSessionState(state, nextKeys, nextKeySet);
  const demotedSet = new Set(remapped.demotedOrder);
  const survivingSet = new Set(remapped.remappedDisplayOrder);
  const { addedReview, addedResolved } = partitionAddedTriageEntries({
    nextKeys,
    survivingSet,
    entriesByKey,
    confirmedKeys: remapped.confirmedKeys,
    expandedKeys: remapped.expandedKeys,
  });
  addedReview.sort(compareByConfidenceThenInputOrder);
  addedResolved.sort(compareByConfidenceThenInputOrder);
  const isInitialPopulation = state.displayOrder.length === 0 && nextKeys.length > 0;
  const remappedActiveKey = state.activeInteractionKey
    ? remapped.remapKey(state.activeInteractionKey)
    : null;
  const hasActiveInteraction = Boolean(remappedActiveKey && nextKeySet.has(remappedActiveKey));
  const displayOrder = buildReconciledDisplayOrder({
    existingOrder: remapped.remappedDisplayOrder,
    addedReview,
    addedResolved,
    entriesByKey,
    demotedKeys: demotedSet,
    pendingDemotionKeys: remapped.pendingDemotionKeys,
    confirmedKeys: remapped.confirmedKeys,
    hasActiveInteraction,
  });
  const finalExpandedKeys = isInitialPopulation
    ? getDefaultExpandedKeys(displayOrder)
    : remapped.expandedKeys;
  const remappedFocusedKey = state.focusedKey ? remapped.remapKey(state.focusedKey) : null;
  const focusedKey = resolveReconciledFocusedKey({
    remappedFocusedKey,
    nextKeySet,
    isInitialPopulation,
    displayOrder,
  });
  return {
    ...state,
    displayOrder,
    confirmedKeys: remapped.confirmedKeys,
    pendingDemotionKeys: remapped.pendingDemotionKeys,
    demotedOrder: remapped.demotedOrder,
    expandedKeys: finalExpandedKeys,
    focusedKey,
    activeInteractionKey: hasActiveInteraction ? remappedActiveKey : null,
  };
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
