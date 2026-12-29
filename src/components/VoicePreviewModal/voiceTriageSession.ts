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
