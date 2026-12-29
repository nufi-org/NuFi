import type { VoiceParsedItem } from "../../utils/voiceMealParser";
import { normalizeVoiceConfidence } from "../../utils/voiceTriageConfidence";
import { isVoiceItemNeedsReview } from "./voiceTriageTypes";

export interface KeyedEntry {
  key: string;
  originalIndex: number;
  item: VoiceParsedItem;
  confidence: number;
}

export const compareByConfidenceThenInputOrder = (a: KeyedEntry, b: KeyedEntry): number => {
  const diff = a.confidence - b.confidence;
  if (Math.abs(diff) > 1e-6) return diff;
  return a.originalIndex - b.originalIndex;
};

export const buildKeyedEntries = (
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

export const computeInitialBucketOrder = ({
  items,
  keys,
  confirmedKeys,
  pendingDemotionKeys,
  demotedOrder,
}: {
  items: readonly VoiceParsedItem[];
  keys: readonly string[];
  confirmedKeys: Record<string, boolean>;
  pendingDemotionKeys: Record<string, boolean>;
  demotedOrder: readonly string[];
}): {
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

export const createItemKeyRemapper = (
  oldKeys: readonly string[],
  nextKeys: readonly string[],
): ((key: string) => string) => {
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

export const remapBooleanKeys = (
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

export const remapExpandedTriageKeys = (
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

export const partitionAddedTriageEntries = ({
  nextKeys,
  survivingSet,
  entriesByKey,
  confirmedKeys,
  expandedKeys,
}: {
  nextKeys: readonly string[];
  survivingSet: ReadonlySet<string>;
  entriesByKey: Record<string, KeyedEntry>;
  confirmedKeys: Record<string, boolean>;
  expandedKeys: Record<string, boolean>;
}): { addedReview: KeyedEntry[]; addedResolved: KeyedEntry[] } => {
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

export const buildReconciledDisplayOrder = ({
  existingOrder,
  addedReview,
  addedResolved,
  entriesByKey,
  demotedKeys,
  pendingDemotionKeys,
  confirmedKeys,
  hasActiveInteraction,
}: {
  existingOrder: readonly string[];
  addedReview: readonly KeyedEntry[];
  addedResolved: readonly KeyedEntry[];
  entriesByKey: Record<string, KeyedEntry>;
  demotedKeys: ReadonlySet<string>;
  pendingDemotionKeys: Record<string, boolean>;
  confirmedKeys: Record<string, boolean>;
  hasActiveInteraction: boolean;
}): string[] => {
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
