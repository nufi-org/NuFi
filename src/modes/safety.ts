import type { ModeTokens } from "./types";

export const resolveFocusRingStyle = (
  tokens: Pick<ModeTokens, "focusRing" | "isDark">,
): Record<string, unknown> =>
  tokens.focusRing
    ? {
        outlineStyle: "solid",
        outlineWidth: 2,
        outlineOffset: 2,
        outlineColor: tokens.isDark ? "#34d399" : "#047857",
      }
    : {};

export const resolveManualNutrientConfirmation = (
  tokens: Pick<ModeTokens, "autoConfirmNutrients">,
): boolean => !tokens.autoConfirmNutrients;

export const resolveNonDragAlternativesEnabled = (
  tokens: Pick<ModeTokens, "nonDragAlternatives">,
): boolean => tokens.nonDragAlternatives;

export const resolveZeroRedundantEntryEnabled = (
  tokens: Pick<ModeTokens, "zeroRedundantEntry">,
): boolean => tokens.zeroRedundantEntry;
