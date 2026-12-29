import type { VoiceParsedItem } from "../../utils/voiceMealParser";
import {
  VOICE_LOW_CONFIDENCE_THRESHOLD,
  normalizeVoiceConfidence,
} from "../../utils/voiceTriageConfidence";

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
