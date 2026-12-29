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
import { buildKnownFoodFirstTokens } from "./stages/matchAndScore";
import {
  convertDigits,
  extractNegationModifiers,
  isWholeNegationTranscript,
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

type ExtractedQuantity = ReturnType<typeof extractQuantityAndFood>;
type PortionMatch = ReturnType<typeof matchFoodPortion>;
type MealSlotOption = string | VoiceConfiguredMealSlot;

const isQtyOrCompact = (token: string): boolean =>
  parseNumericToken(token) !== null || parseCompactUnit(token) !== null;

const isNumericToken = (token: string): boolean => parseNumericToken(token) !== null;

const isQuantityOnlyCorrection = (extracted: ExtractedQuantity): boolean => {
  if (extracted.foodTokens.length > 0) return false;
  if (extracted.quantity <= 0) return extracted.hasExplicitUnit;
  return true;
};

const shouldInferUnitAfterCorrection = (
  lastItem: VoiceParsedItem,
  extracted: ExtractedQuantity,
): boolean => {
  if (lastItem.unit !== "gram") return false;
  if (extracted.usedNumberWord) return true;
  return extracted.hasFraction === true;
};

const resolveCorrectedUnit = (
  lastItem: VoiceParsedItem,
  extracted: ExtractedQuantity,
  portionMatch: PortionMatch,
): VoiceParsedItem["unit"] => {
  if (portionMatch.resolvedUnit) return portionMatch.resolvedUnit;
  if (extracted.hasExplicitUnit) return extracted.unit;
  if (shouldInferUnitAfterCorrection(lastItem, extracted)) {
    return inferDefaultUnit(
      lastItem.matched_food ?? null,
      lastItem.raw_name,
      extracted,
    );
  }
  return lastItem.unit;
};

const resolveCorrectedQuantity = (
  lastItem: VoiceParsedItem,
  extracted: ExtractedQuantity,
): number => {
  if (extracted.quantity > 0) return extracted.quantity;
  return lastItem.quantity;
};

const resolvePortionField = (
  portion: PortionMatch["portion"],
): Partial<Pick<VoiceParsedItem, "matched_portion">> =>
  portion ? { matched_portion: portion } : {};

const resolveQuantityRangeField = (
  extracted: ExtractedQuantity,
): Partial<Pick<VoiceParsedItem, "quantity_range">> => {
  if (extracted.rangeMin === undefined) return {};
  if (extracted.rangeMax === undefined) return {};
  return {
    quantity_range: { min: extracted.rangeMin, max: extracted.rangeMax },
  };
};

const applyQuantityOnlyCorrection = (
  part: string,
  items: VoiceParsedItem[],
): boolean => {
  if (items.length === 0) return false;
  const extracted = extractQuantityAndFood(part);
  if (!isQuantityOnlyCorrection(extracted)) return false;

  const lastItem = items[items.length - 1];
  const portionMatch = matchFoodPortion(lastItem.matched_food ?? null, extracted);
  const updatedUnit = resolveCorrectedUnit(lastItem, extracted, portionMatch);
  const updatedQty = resolveCorrectedQuantity(lastItem, extracted);

  items[items.length - 1] = {
    ...lastItem,
    quantity: updatedQty,
    unit: updatedUnit,
    is_default_quantity: false,
    quick_options: getQuickOptionsForUnit(updatedUnit),
    ...resolvePortionField(portionMatch.portion),
    ...resolveQuantityRangeField(extracted),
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

const replaceCorrectionTarget = (
  candidate: VoiceParsedItem,
  items: VoiceParsedItem[],
): boolean => {
  const key = normalizeIdentityKey(candidate);
  const existingIndex = items.findIndex(
    (item) => normalizeIdentityKey(item) === key,
  );
  if (existingIndex >= 0) {
    items[existingIndex] = toCorrectedItem(candidate);
    return true;
  }
  if (items.length === 0) return false;
  // Replace the immediately preceding item on food-swap corrections
  // (e.g. "apple no I mean banana" / "تفاحة لا قصدي موزة")
  items[items.length - 1] = toCorrectedItem(candidate);
  return true;
};

const mergeOrAppendItem = (
  candidate: VoiceParsedItem,
  items: VoiceParsedItem[],
  isCorrectionClause: boolean,
): void => {
  if (isCorrectionClause && replaceCorrectionTarget(candidate, items)) return;
  items.push(candidate);
};

interface ClauseSegmentContext {
  catalogFoods: readonly FoodItem[];
  isCorrectionClause: boolean;
  items: VoiceParsedItem[];
  activeMealSlot?: string;
  configuredSlots?: readonly MealSlotOption[];
  maxAlternatives?: number;
}

const cleanClauseSegment = (
  rawSegment: string,
  configuredSlots: ClauseSegmentContext["configuredSlots"],
  catalogFoods: readonly FoodItem[],
) => {
  const { cleaned: withoutNegation, excludedModifiers } =
    extractNegationModifiers(rawSegment);
  if (!withoutNegation) return null;

  const withoutRefsAndClock = stripMealReferenceAndClockTokens(
    withoutNegation,
    configuredSlots,
    catalogFoods,
  );
  if (!withoutRefsAndClock) return null;

  const stripped = stripFillers(withoutRefsAndClock);
  if (!stripped) return null;

  return { stripped, excludedModifiers };
};

const tagWithMealSlot = (
  item: VoiceParsedItem,
  activeMealSlot?: string,
): VoiceParsedItem =>
  activeMealSlot ? { ...item, meal_slot: activeMealSlot } : item;

const appendDecomposedCandidate = (params: {
  candidate: VoiceParsedItem;
  context: ClauseSegmentContext;
}): boolean => {
  const { candidate, context } = params;
  const decomposed = findSharedDishBreakdown(
    candidate.raw_name,
    candidate.is_default_quantity ? 1 : candidate.quantity,
    context.catalogFoods,
  );
  if (!decomposed) return false;
  for (const partItem of decomposed) {
    mergeOrAppendItem(
      tagWithMealSlot(partItem, context.activeMealSlot),
      context.items,
      context.isCorrectionClause,
    );
  }
  return true;
};

const processParsedPart = (params: {
  part: string;
  partIndex: number;
  partsLength: number;
  wasAmbiguous: boolean;
  excludedModifiers: ReturnType<typeof extractNegationModifiers>["excludedModifiers"];
  context: ClauseSegmentContext;
}): void => {
  const { context, part } = params;
  if (
    context.isCorrectionClause &&
    applyQuantityOnlyCorrection(part, context.items)
  ) {
    return;
  }
  const candidate = buildItemFromSegment(part, context.catalogFoods, {
    wasSelfCorrected: context.isCorrectionClause,
    wasAmbiguous: params.wasAmbiguous,
    excludedModifiers:
      params.partIndex === params.partsLength - 1
        ? params.excludedModifiers
        : undefined,
    maxAlternatives: context.maxAlternatives,
  });
  if (!candidate) return;

  const taggedCandidate = tagWithMealSlot(candidate, context.activeMealSlot);
  if (taggedCandidate.matched_meal_id === null) {
    if (appendDecomposedCandidate({ candidate: taggedCandidate, context })) {
      return;
    }
  }
  mergeOrAppendItem(taggedCandidate, context.items, context.isCorrectionClause);
};

const processClauseSegment = (params: {
  rawSegment: string;
  catalogFoods: readonly FoodItem[];
  isCorrectionClause: boolean;
  items: VoiceParsedItem[];
  activeMealSlot?: string;
  configuredSlots?: readonly MealSlotOption[];
  maxAlternatives?: number;
}): void => {
  const cleaned = cleanClauseSegment(
    params.rawSegment,
    params.configuredSlots,
    params.catalogFoods,
  );
  if (!cleaned) return;

  const { parts, wasAmbiguous } = splitInlineMultiFoodWithNumber(
    cleaned.stripped,
    isQtyOrCompact,
    isNumericToken,
  );
  for (let pIdx = 0; pIdx < parts.length; pIdx++) {
    processParsedPart({
      part: parts[pIdx],
      partIndex: pIdx,
      partsLength: parts.length,
      wasAmbiguous,
      excludedModifiers: cleaned.excludedModifiers,
      context: params,
    });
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
  readonly configuredMealSlots?: readonly MealSlotOption[];
  readonly maxAlternatives?: number;
}

const createEmptyTranscriptResult = (transcript: string): VoiceParseResult => ({
  transcript,
  preview_duration_ms: VOICE_PREVIEW_DURATION_MS,
  items: [],
  unmatched_segments: [],
  status: "empty_transcript",
});

const boundTranscript = (trimmed: string): string => {
  if (trimmed.length > MAX_TRANSCRIPT_CHARS) {
    return trimmed.slice(0, MAX_TRANSCRIPT_CHARS);
  }
  return trimmed;
};

const resolveTranscriptMetadata = (
  bounded: string,
  options: ParseVoiceMealOptions,
) => {
  const slotSpans = extractAllMealSlotsWithPositions(
    bounded,
    options.configuredMealSlots,
  );
  const detectedMealTimes = Array.from(
    new Set(slotSpans.map((span) => span.slotId)),
  );
  const primarySlotId = detectedMealTimes[0];
  return {
    detectedMealTimes,
    primarySlotId,
    detectedMealTime: mapSemanticFallbackMealTime(
      primarySlotId,
      options.configuredMealSlots,
    ),
    detectedTime: extractTimeOfDayFromTranscript(bounded),
    repeatMealRequest: detectRepeatMealIntent(bounded),
  };
};

const splitCorrectionClauses = (bounded: string): string[] => {
  CORRECTION_MARKER_REGEX.lastIndex = 0;
  return convertDigits(bounded)
    .split(CORRECTION_MARKER_REGEX)
    .map((part) => part.trim())
    .filter(Boolean);
};

interface RawItemsProgress {
  processedSegments: number;
  currentMealSlot?: string;
}

const processClauseSegments = (params: {
  correctionClause: string;
  isCorrectionClause: boolean;
  effectiveCatalog: readonly FoodItem[];
  knownFirstTokens: ReturnType<typeof buildKnownFoodFirstTokens>;
  options: ParseVoiceMealOptions;
  detectedMealTimes: string[];
  primarySlotId?: string;
  rawItems: VoiceParsedItem[];
  progress: RawItemsProgress;
}): void => {
  const rawSegments = splitByConjunctions(
    params.correctionClause,
    params.knownFirstTokens,
  );
  for (const rawSeg of rawSegments) {
    if (params.progress.processedSegments >= MAX_PARSED_SEGMENTS) break;
    params.progress.processedSegments += 1;
    const segSlots = extractAllMealSlotsWithPositions(
      rawSeg,
      params.options.configuredMealSlots,
    );
    if (segSlots.length > 0) {
      params.progress.currentMealSlot = segSlots[segSlots.length - 1].slotId;
    }
    processClauseSegment({
      rawSegment: rawSeg,
      catalogFoods: params.effectiveCatalog,
      isCorrectionClause: params.isCorrectionClause,
      items: params.rawItems,
      activeMealSlot:
        params.detectedMealTimes.length > 1
          ? params.progress.currentMealSlot
          : params.primarySlotId,
      configuredSlots: params.options.configuredMealSlots,
      maxAlternatives: params.options.maxAlternatives,
    });
  }
};

const collectRawItems = (params: {
  correctionClauses: string[];
  effectiveCatalog: readonly FoodItem[];
  knownFirstTokens: ReturnType<typeof buildKnownFoodFirstTokens>;
  options: ParseVoiceMealOptions;
  detectedMealTimes: string[];
  primarySlotId?: string;
}): VoiceParsedItem[] => {
  const rawItems: VoiceParsedItem[] = [];
  const progress: RawItemsProgress = {
    processedSegments: 0,
    currentMealSlot: params.primarySlotId,
  };
  const hasCorrectionMarkers = params.correctionClauses.length > 1;
  for (let cIdx = 0; cIdx < params.correctionClauses.length; cIdx++) {
    if (progress.processedSegments >= MAX_PARSED_SEGMENTS) break;
    const isCorrectionClause = hasCorrectionMarkers && cIdx > 0;
    processClauseSegments({
      correctionClause: params.correctionClauses[cIdx],
      isCorrectionClause,
      effectiveCatalog: params.effectiveCatalog,
      knownFirstTokens: params.knownFirstTokens,
      options: params.options,
      detectedMealTimes: params.detectedMealTimes,
      primarySlotId: params.primarySlotId,
      rawItems,
      progress,
    });
  }
  return rawItems;
};

const buildDetectedMealFields = (
  detectedMealTime: ReturnType<typeof mapSemanticFallbackMealTime>,
  detectedMealTimes: string[],
) => ({
  ...(detectedMealTime ? { detected_meal_time: detectedMealTime } : {}),
  ...(detectedMealTimes.length > 0
    ? { detected_meal_times: detectedMealTimes }
    : {}),
});

const buildDetectedTimeFields = (
  detectedTime: ReturnType<typeof extractTimeOfDayFromTranscript>,
) => ({
  ...(detectedTime?.period
    ? { detected_time_of_day: detectedTime.period }
    : {}),
  ...(detectedTime?.clock
    ? { detected_time_clock: detectedTime.clock }
    : {}),
  ...(detectedTime?.rawLabel
    ? { detected_time_label: detectedTime.rawLabel }
    : {}),
});

const buildRepeatMealField = (
  repeatMealRequest: ReturnType<typeof detectRepeatMealIntent>,
) =>
  repeatMealRequest ? { repeat_meal_request: repeatMealRequest } : {};

export const parseVoiceMealTranscript = (
  rawTranscript: string,
  catalogFoods: readonly FoodItem[],
  _preferredLanguage?: string,
  options: ParseVoiceMealOptions = {},
): VoiceParseResult => {
  const transcript = rawTranscript ?? "";
  const trimmed = transcript.trim();
  if (!trimmed || isWholeNegationTranscript(trimmed)) {
    return createEmptyTranscriptResult(transcript);
  }

  const bounded = boundTranscript(trimmed);
  const effectiveCatalog = withVoiceFoodParts(catalogFoods);
  const metadata = resolveTranscriptMetadata(bounded, options);
  const correctionClauses = splitCorrectionClauses(bounded);
  const knownFirstTokens = buildKnownFoodFirstTokens(effectiveCatalog);
  const rawItems = collectRawItems({
    correctionClauses,
    effectiveCatalog,
    knownFirstTokens,
    options,
    detectedMealTimes: metadata.detectedMealTimes,
    primarySlotId: metadata.primarySlotId,
  });
  const items = bindBidirectionalSubParts(
    rawItems,
    effectiveCatalog,
    bounded,
    options.maxAlternatives ?? 5,
  );

  return {
    transcript,
    preview_duration_ms: VOICE_PREVIEW_DURATION_MS,
    items,
    unmatched_segments: items
      .filter((item) => item.matched_meal_id === null)
      .map((item) => item.raw_name),
    status: resolveParseStatus(items),
    ...buildDetectedMealFields(
      metadata.detectedMealTime,
      metadata.detectedMealTimes,
    ),
    ...buildDetectedTimeFields(metadata.detectedTime),
    ...buildRepeatMealField(metadata.repeatMealRequest),
  };
};

export const parseVoiceFollowUpEdit = (
  ...args: [
    commandText: string,
    currentItems: readonly VoiceParsedItem[],
    catalogFoods: readonly FoodItem[],
    preferredLanguage?: string,
    options?: ParseVoiceMealOptions,
  ]
) => {
  const [
    commandText,
    currentItems,
    catalogFoods,
    preferredLanguage,
    options = {},
  ] = args;
  return applyVoiceFollowUpCommand(
    commandText,
    currentItems,
    withVoiceFoodParts(catalogFoods),
    (text, catalog) =>
      parseVoiceMealTranscript(text, catalog, preferredLanguage, options).items,
  );
};
