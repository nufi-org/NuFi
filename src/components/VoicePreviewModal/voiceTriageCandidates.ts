import type {
  VoiceParsedAlternative,
  VoiceParsedItem,
} from "../../utils/voiceMealParser";

const buildInlineParentHint = (parentContextId?: string): string =>
  parentContextId
    ? parentContextId.replace(/^local-/, "").replace(/-/g, " ").toLocaleLowerCase()
    : "";

const buildInlineSubPartHint = (subPartKey?: string): string =>
  subPartKey ? subPartKey.replace(/_/g, " ").toLocaleLowerCase() : "";

const isInlineCandidateAllowed = (
  candidate: VoiceParsedAlternative,
  matchedMealId: string | null,
  seen: ReadonlySet<string>,
): boolean => {
  if (!candidate.id) return false;
  if (candidate.id === matchedMealId) return false;
  return !seen.has(candidate.id);
};

const dedupeInlineCandidates = (
  candidates: readonly VoiceParsedAlternative[],
  matchedMealId: string | null,
): VoiceParsedAlternative[] => {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    if (!isInlineCandidateAllowed(candidate, matchedMealId, seen)) return false;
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

/**
 * Collects unique meal slots represented across items in encounter order.
 */
const pushUniqueSlot = (slots: string[], value?: string | null): void => {
  const trimmed = value?.trim();
  if (!trimmed) return;
  if (slots.includes(trimmed)) return;
  slots.push(trimmed);
};

const collectFallbackSlots = (
  slots: string[],
  explicitDetectedSlots: readonly string[] | undefined,
  fallbackSlot: string | undefined,
): void => {
  if (slots.length > 0) return;
  for (const slot of explicitDetectedSlots ?? []) {
    pushUniqueSlot(slots, slot);
  }
  if (slots.length === 0) pushUniqueSlot(slots, fallbackSlot);
};

export const getVoiceMealSlotsSummary = (
  items: readonly VoiceParsedItem[],
  fallbackSlot?: string,
  explicitDetectedSlots?: readonly string[],
): string[] => {
  const slots: string[] = [];
  for (const item of items) {
    pushUniqueSlot(slots, item.meal_slot);
  }
  collectFallbackSlots(slots, explicitDetectedSlots, fallbackSlot);
  return slots;
};
