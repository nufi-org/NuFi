import type { FoodItem } from "../voiceMatcher";
import {
  VOICE_PREVIEW_DURATION_MS,
  type VoiceParseResult,
  type VoiceParseStatus,
  type VoiceParsedItem,
} from "./schemas/contracts";
import {
  extractQuantityAndFood,
  getQuickOptionsForUnit,
  parseCompactUnit,
  parseNumericToken,
} from "./stages/extractQuantityAndUnit";
import { buildItemFromSegment } from "./stages/buildItem";
import {
  buildKnownFoodFirstTokens,
  computeTokenOverlapScore,
} from "./stages/matchAndScore";
import {
  convertDigits,
  normalizeForMatch,
  normalizeIdentityKey,
  splitByConjunctions,
  splitInlineMultiFoodWithNumber,
  stripFillers,
} from "./stages/normalizeAndSegment";
import { CORRECTION_MARKER_REGEX } from "./tables/normalizationRules";

const isQtyOrCompact = (token: string): boolean =>
  parseNumericToken(token) !== null || parseCompactUnit(token) !== null;

const isNumericToken = (token: string): boolean => parseNumericToken(token) !== null;

const applyQuantityOnlyCorrection = (
  part: string,
  items: VoiceParsedItem[],
): boolean => {
  if (items.length === 0) return false;
  const extracted = extractQuantityAndFood(part);
  if (extracted.foodTokens.length > 0 || extracted.quantity <= 0) {
    return false;
  }

  const lastItem = items[items.length - 1];
  const updatedUnit = extracted.hasExplicitUnit ? extracted.unit : lastItem.unit;
  items[items.length - 1] = {
    ...lastItem,
    quantity: extracted.quantity,
    unit: updatedUnit,
    is_default_quantity: false,
    quick_options: getQuickOptionsForUnit(updatedUnit),
    was_self_corrected: true,
    needs_verification: true,
    confidence: Number(Math.min(lastItem.confidence, 0.7).toFixed(2)),
  };
  return true;
};

const toCorrectedItem = (candidate: VoiceParsedItem): VoiceParsedItem => ({
  ...candidate,
  was_self_corrected: true,
  needs_verification: true,
  confidence: Number(Math.min(candidate.confidence, 0.7).toFixed(2)),
});

const mergeOrAppendItem = (
  candidate: VoiceParsedItem,
  items: VoiceParsedItem[],
  isCorrectionClause: boolean,
): void => {
  if (isCorrectionClause) {
    const key = normalizeIdentityKey(candidate);
    const existingIndex = items.findIndex(
      (item) => normalizeIdentityKey(item) === key,
    );
    if (existingIndex >= 0) {
      items[existingIndex] = toCorrectedItem(candidate);
      return;
    }

    if (items.length > 0) {
      const prev = items[items.length - 1];
      const overlap = computeTokenOverlapScore(
        normalizeForMatch(candidate.raw_name),
        normalizeForMatch(prev.raw_name),
      );
      if (overlap >= 0.55) {
        items[items.length - 1] = toCorrectedItem(candidate);
        return;
      }
    }
  }

  items.push(candidate);
};

const processClauseSegment = (
  rawSegment: string,
  catalogFoods: readonly FoodItem[],
  isCorrectionClause: boolean,
  items: VoiceParsedItem[],
): void => {
  const stripped = stripFillers(rawSegment);
  if (!stripped) return;

  const { parts, wasAmbiguous } = splitInlineMultiFoodWithNumber(
    stripped,
    isQtyOrCompact,
    isNumericToken,
  );

  for (const part of parts) {
    if (isCorrectionClause && applyQuantityOnlyCorrection(part, items)) {
      continue;
    }
    const candidate = buildItemFromSegment(part, catalogFoods, {
      wasSelfCorrected: isCorrectionClause,
      wasAmbiguous,
    });
    if (candidate) {
      mergeOrAppendItem(candidate, items, isCorrectionClause);
    }
  }
};

const resolveParseStatus = (
  items: readonly VoiceParsedItem[],
): VoiceParseStatus => {
  if (items.some((item) => item.matched_meal_id !== null)) {
    return "ready_for_review";
  }
  return items.length === 0 ? "empty_transcript" : "no_matches";
};

export const parseVoiceMealTranscript = (
  rawTranscript: string,
  catalogFoods: FoodItem[],
): VoiceParseResult => {
  const transcript = rawTranscript ?? "";
  const trimmed = transcript.trim();
  if (!trimmed) {
    return {
      transcript,
      preview_duration_ms: VOICE_PREVIEW_DURATION_MS,
      items: [],
      unmatched_segments: [],
      status: "empty_transcript",
    };
  }

  CORRECTION_MARKER_REGEX.lastIndex = 0;
  const correctionClauses = convertDigits(trimmed)
    .split(CORRECTION_MARKER_REGEX)
    .map((part) => part.trim())
    .filter(Boolean);

  const hasCorrectionMarkers = correctionClauses.length > 1;
  const knownFirstTokens = buildKnownFoodFirstTokens(catalogFoods);
  const items: VoiceParsedItem[] = [];

  for (let cIdx = 0; cIdx < correctionClauses.length; cIdx++) {
    const isCorrectionClause = hasCorrectionMarkers && cIdx > 0;
    const rawSegments = splitByConjunctions(
      correctionClauses[cIdx],
      knownFirstTokens,
    );
    for (const rawSeg of rawSegments) {
      processClauseSegment(rawSeg, catalogFoods, isCorrectionClause, items);
    }
  }

  const unmatchedSegments = items
    .filter((item) => item.matched_meal_id === null)
    .map((item) => item.raw_name);

  return {
    transcript,
    preview_duration_ms: VOICE_PREVIEW_DURATION_MS,
    items,
    unmatched_segments: unmatchedSegments,
    status: resolveParseStatus(items),
  };
};
