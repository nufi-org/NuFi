export const VOICE_LOW_CONFIDENCE_THRESHOLD = 0.5;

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
  if (rawConfidence === undefined) return 1;
  if (rawConfidence === null) return 1;
  if (!Number.isFinite(rawConfidence)) return 1;
  if (rawConfidence <= 0) return 0;
  if (rawConfidence <= 1) return Number(rawConfidence.toFixed(4));
  if (rawConfidence <= 100) return Number((rawConfidence / 100).toFixed(4));
  return 1;
};
