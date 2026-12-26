import type { FoodItem } from "../voiceMatcher";
import {
  VOICE_PREVIEW_DURATION_MS,
  type VoiceConfiguredMealSlot,
  type VoiceParseResult,
  type VoiceParseStatus,
  type VoiceParsedItem,
} from "./schemas/contracts";
import {
  extractQuantityAndFood,
  getQuickOptionsForUnit,
  inferDefaultUnit,
  matchFoodPortion,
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
  extractNegationModifiers,
  isWholeNegationTranscript,
  normalizeForMatch,
  normalizeIdentityKey,
  splitByConjunctions,
  splitInlineMultiFoodWithNumber,
  stripFillers,
} from "./stages/normalizeAndSegment";
import {
  CORRECTION_MARKER_REGEX,
  MAX_PARSED_SEGMENTS,
  MAX_TRANSCRIPT_CHARS,
} from "./tables/normalizationRules";

import {
  applyVoiceFollowUpCommand,
  bindBidirectionalSubParts,
  detectRepeatMealIntent,
  findSharedDishBreakdown,
} from "./stages/smartContextAndFollowUp";
import {
  extractAllMealSlotsWithPositions,
  extractTimeOfDayFromTranscript,
  mapSemanticFallbackMealTime,
  stripMealReferenceAndClockTokens,
} from "./stages/mealSlotAndTime";
import { withVoiceFoodParts } from "./tables/foodPartsCatalog";

const isQtyOrCompact = (token: string): boolean =>
  parseNumericToken(token) !== null || parseCompactUnit(token) !== null;

const isNumericToken = (token: string): boolean => parseNumericToken(token) !== null;

const applyQuantityOnlyCorrection = (
  part: string,
  items: VoiceParsedItem[],
): boolean => {
  if (items.length === 0) return false;
  const extracted = extractQuantityAndFood(part);
  if (
    extracted.foodTokens.length > 0 ||
    (extracted.quantity <= 0 && !extracted.hasExplicitUnit)
  ) {
    return false;
  }

  const lastItem = items[items.length - 1];
  const portionMatch = matchFoodPortion(lastItem.matched_food ?? null, extracted);
  const inferredAfterCorrection =
    lastItem.unit === "gram" &&
    (extracted.usedNumberWord || extracted.hasFraction)
      ? inferDefaultUnit(
          lastItem.matched_food ?? null,
          lastItem.raw_name,
          extracted,
        )
      : lastItem.unit;
  const updatedUnit =
    portionMatch.resolvedUnit ??
    (extracted.hasExplicitUnit ? extracted.unit : inferredAfterCorrection);
  const updatedQty = extracted.quantity > 0 ? extracted.quantity : lastItem.quantity;

  items[items.length - 1] = {
    ...lastItem,
    quantity: updatedQty,
    unit: updatedUnit,
    is_default_quantity: false,
    quick_options: getQuickOptionsForUnit(updatedUnit),
    ...(portionMatch.portion ? { matched_portion: portionMatch.portion } : {}),
    ...(extracted.rangeMin !== undefined && extracted.rangeMax !== undefined
      ? { quantity_range: { min: extracted.rangeMin, max: extracted.rangeMax } }
      : {}),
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
      // Replace the immediately preceding item on food-swap corrections
      // (e.g. "apple no I mean banana" / "تفاحة لا قصدي موزة")
      items[items.length - 1] = toCorrectedItem(candidate);
      return;
    }
  }

  items.push(candidate);
};

const processClauseSegment = (
  rawSegment: string,
  catalogFoods: readonly FoodItem[],
  isCorrectionClause: boolean,
  items: VoiceParsedItem[],
  activeMealSlot?: string,
  configuredSlots?: readonly (string | VoiceConfiguredMealSlot)[],
  maxAlternatives?: number,
): void => {
  const { cleaned: withoutNegation, excludedModifiers } =
    extractNegationModifiers(rawSegment);
  if (!withoutNegation) return;

  const withoutRefsAndClock = stripMealReferenceAndClockTokens(
    withoutNegation,
    configuredSlots,
    catalogFoods,
  );
  if (!withoutRefsAndClock) return;

  const stripped = stripFillers(withoutRefsAndClock);
  if (!stripped) return;

  const { parts, wasAmbiguous } = splitInlineMultiFoodWithNumber(
    stripped,
    isQtyOrCompact,
    isNumericToken,
  );

  for (let pIdx = 0; pIdx < parts.length; pIdx++) {
    const part = parts[pIdx];
    if (isCorrectionClause && applyQuantityOnlyCorrection(part, items)) {
      continue;
    }
    const candidate = buildItemFromSegment(part, catalogFoods, {
      wasSelfCorrected: isCorrectionClause,
      wasAmbiguous,
      excludedModifiers: pIdx === parts.length - 1 ? excludedModifiers : undefined,
      maxAlternatives,
    });
    if (candidate) {
      const taggedCandidate: VoiceParsedItem = activeMealSlot
        ? { ...candidate, meal_slot: activeMealSlot }
        : candidate;
      if (taggedCandidate.matched_meal_id === null) {
        const decomposed = findSharedDishBreakdown(
          taggedCandidate.raw_name,
          taggedCandidate.is_default_quantity ? 1 : taggedCandidate.quantity,
          catalogFoods,
        );
        if (decomposed) {
          for (const partItem of decomposed) {
            const taggedPart = activeMealSlot
              ? { ...partItem, meal_slot: activeMealSlot }
              : partItem;
            mergeOrAppendItem(taggedPart, items, isCorrectionClause);
          }
          continue;
        }
      }
      mergeOrAppendItem(taggedCandidate, items, isCorrectionClause);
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

export interface ParseVoiceMealOptions {
  readonly configuredMealSlots?: readonly (string | VoiceConfiguredMealSlot)[];
  readonly maxAlternatives?: number;
}

export const parseVoiceMealTranscript = (
  rawTranscript: string,
  catalogFoods: readonly FoodItem[],
  _preferredLanguage?: string,
  options: ParseVoiceMealOptions = {},
): VoiceParseResult => {
  const transcript = rawTranscript ?? "";
  const trimmed = transcript.trim();
  if (!trimmed || isWholeNegationTranscript(trimmed)) {
    return {
      transcript,
      preview_duration_ms: VOICE_PREVIEW_DURATION_MS,
      items: [],
      unmatched_segments: [],
      status: "empty_transcript",
    };
  }

  const bounded =
    trimmed.length > MAX_TRANSCRIPT_CHARS
      ? trimmed.slice(0, MAX_TRANSCRIPT_CHARS)
      : trimmed;

  const effectiveCatalog = withVoiceFoodParts(catalogFoods);
  const slotSpans = extractAllMealSlotsWithPositions(
    bounded,
    options.configuredMealSlots,
  );
  const detectedMealTimes = Array.from(
    new Set(slotSpans.map((span) => span.slotId)),
  );
  const primarySlotId = detectedMealTimes[0];
  const detectedMealTime = mapSemanticFallbackMealTime(
    primarySlotId,
    options.configuredMealSlots,
  );
  const detectedTime = extractTimeOfDayFromTranscript(bounded);
  const repeatMealRequest = detectRepeatMealIntent(bounded);

  CORRECTION_MARKER_REGEX.lastIndex = 0;
  const correctionClauses = convertDigits(bounded)
    .split(CORRECTION_MARKER_REGEX)
    .map((part) => part.trim())
    .filter(Boolean);

  const hasCorrectionMarkers = correctionClauses.length > 1;
  const knownFirstTokens = buildKnownFoodFirstTokens(effectiveCatalog);
  const rawItems: VoiceParsedItem[] = [];
  let processedSegments = 0;
  let currentMealSlot: string | undefined = primarySlotId;

  for (let cIdx = 0; cIdx < correctionClauses.length; cIdx++) {
    if (processedSegments >= MAX_PARSED_SEGMENTS) break;
    const isCorrectionClause = hasCorrectionMarkers && cIdx > 0;
    const rawSegments = splitByConjunctions(
      correctionClauses[cIdx],
      knownFirstTokens,
    );
    for (const rawSeg of rawSegments) {
      if (processedSegments >= MAX_PARSED_SEGMENTS) break;
      processedSegments += 1;
      const segSlots = extractAllMealSlotsWithPositions(
        rawSeg,
        options.configuredMealSlots,
      );
      if (segSlots.length > 0) {
        currentMealSlot = segSlots[segSlots.length - 1].slotId;
      }
      processClauseSegment(
        rawSeg,
        effectiveCatalog,
        isCorrectionClause,
        rawItems,
        detectedMealTimes.length > 1 ? currentMealSlot : primarySlotId,
        options.configuredMealSlots,
        options.maxAlternatives,
      );
    }
  }

  const items = bindBidirectionalSubParts(
    rawItems,
    effectiveCatalog,
    bounded,
    options.maxAlternatives ?? 5,
  );

  const unmatchedSegments = items
    .filter((item) => item.matched_meal_id === null)
    .map((item) => item.raw_name);

  return {
    transcript,
    preview_duration_ms: VOICE_PREVIEW_DURATION_MS,
    items,
    unmatched_segments: unmatchedSegments,
    status: resolveParseStatus(items),
    ...(detectedMealTime ? { detected_meal_time: detectedMealTime } : {}),
    ...(detectedMealTimes.length > 0 ? { detected_meal_times: detectedMealTimes } : {}),
    ...(detectedTime?.period ? { detected_time_of_day: detectedTime.period } : {}),
    ...(detectedTime?.clock ? { detected_time_clock: detectedTime.clock } : {}),
    ...(detectedTime?.rawLabel ? { detected_time_label: detectedTime.rawLabel } : {}),
    ...(repeatMealRequest ? { repeat_meal_request: repeatMealRequest } : {}),
  };
};

export const parseVoiceFollowUpEdit = (
  commandText: string,
  currentItems: readonly VoiceParsedItem[],
  catalogFoods: readonly FoodItem[],
  preferredLanguage?: string,
  options: ParseVoiceMealOptions = {},
) =>
  applyVoiceFollowUpCommand(
    commandText,
    currentItems,
    withVoiceFoodParts(catalogFoods),
    (text, catalog) =>
      parseVoiceMealTranscript(text, catalog, preferredLanguage, options).items,
  );
