import type { DailyTipRotationState } from "./types";

export const MIN_BACKGROUND_DURATION_FOR_ADVANCE_MS = 1000;

export const normalizeTipIndex = (index: number, totalTips: number): number => {
  if (!Number.isFinite(totalTips) || totalTips <= 0) return 0;
  const safeInt = Number.isFinite(index) ? Math.trunc(index) : 0;
  return ((safeInt % totalTips) + totalTips) % totalTips;
};

/**
 * Resolves which tip index should be displayed when the user enters or
 * re-enters the app.
 * - First visit (no stored state): show index 0.
 * - User manually moved the tip during the previous stay: preserve that exact
 *   position on return, and reset `userMoved` so a future untouched exit/re-entry
 *   resumes advancing automatically.
 * - User did not manually move the tip: advance to the next tip in the deck
 *   without regenerating or altering the tips themselves.
 */
export const resolveTipIndexOnAppEntry = (
  stored: DailyTipRotationState | null | undefined,
  totalTips: number,
): { index: number; nextState: DailyTipRotationState } => {
  if (!Number.isFinite(totalTips) || totalTips <= 1) {
    return { index: 0, nextState: { index: 0, userMoved: false } };
  }

  if (!stored) {
    return { index: 0, nextState: { index: 0, userMoved: false } };
  }

  const currentIndex = normalizeTipIndex(stored.index, totalTips);
  if (stored.userMoved) {
    return {
      index: currentIndex,
      nextState: { index: currentIndex, userMoved: false },
    };
  }

  const nextIndex = (currentIndex + 1) % totalTips;
  return {
    index: nextIndex,
    nextState: { index: nextIndex, userMoved: false },
  };
};

/**
 * Updates rotation state when the user explicitly moves the tip (prev/next or
 * mark done auto-skip), marking `userMoved: true` so the app will not jump
 * away from the chosen tip upon return.
 */
export const resolveTipIndexOnManualMove = (
  currentIndex: number,
  delta: number,
  totalTips: number,
): { index: number; nextState: DailyTipRotationState } => {
  const nextIndex = normalizeTipIndex(currentIndex + delta, totalTips);
  return {
    index: nextIndex,
    nextState: { index: nextIndex, userMoved: true },
  };
};

export const resolveTipIndexOnDirectSelect = (
  targetIndex: number,
  totalTips: number,
): { index: number; nextState: DailyTipRotationState } => {
  const nextIndex = normalizeTipIndex(targetIndex, totalTips);
  return {
    index: nextIndex,
    nextState: { index: nextIndex, userMoved: true },
  };
};

export const shouldAdvanceOnForeground = (elapsedMs: number): boolean =>
  Number.isFinite(elapsedMs) &&
  elapsedMs >= MIN_BACKGROUND_DURATION_FOR_ADVANCE_MS;
