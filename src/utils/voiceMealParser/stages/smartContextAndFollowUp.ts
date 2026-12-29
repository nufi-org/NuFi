import type { FoodItem } from "../../voiceMatcher";
import { escapeRegexLiteral, mergeVoiceLocalePacks } from "../locales/registry";
import type { VoiceDetectedMealSlot } from "../locales/types";
import type {
  VoiceMealUnit,
  VoiceParsedItem,
  VoiceRepeatMealRequest,
} from "../schemas/contracts";
import {
  FOLLOW_UP_COMMANDS,
  MEAL_TIME_PHRASES,
  PREPARATION_CUE_RULES,
  REPEAT_MEAL_PHRASES,
  SHARED_DISH_RULES,
} from "../tables/lexicons";
import { withVoiceFoodParts } from "../tables/foodPartsCatalog";
import { buildItemFromSegment, hasValidNutritionData } from "./buildItem";
import { getQuickOptionsForUnit } from "./extractQuantityAndUnit";
import {
  computeTokenOverlapScore,
  getFoodCandidateNames,
  scoreFoodAgainstQuery,
} from "./matchAndScore";
import { normalizeForMatch } from "./normalizeAndSegment";

const hasPhraseBoundary = ({
  normalizedText,
  phrase,
}: {
  normalizedText: string;
  phrase: string;
}): boolean => {
  const normPhrase = normalizeForMatch(phrase);
  if (!normPhrase) return false;
  const regex = new RegExp(
    `(?:^|\\s)${escapeRegexLiteral(normPhrase)}(?:\\s|$)`,
  );
  return regex.test(normalizedText);
};

/**
 * Extracts explicit meal slot intention (e.g. "على الفطور", "after workout", "for lunch")
 * before filler stripping removes meal-time phrases.
 */
export const detectMealTimeFromTranscript = (
  rawTranscript: string,
): VoiceDetectedMealSlot | undefined => {
  const norm = normalizeForMatch(rawTranscript);
  if (!norm) return undefined;
  for (const rule of MEAL_TIME_PHRASES) {
    if (hasPhraseBoundary({ normalizedText: norm, phrase: rule.phrase })) {
      return rule.mealTime;
    }
  }
  return undefined;
};

/**
 * Detects repeat/routine meal intent such as "same as yesterday" or "فطوري المعتاد".
 */
export const detectRepeatMealIntent = (
  rawTranscript: string,
): VoiceRepeatMealRequest | undefined => {
  const norm = normalizeForMatch(rawTranscript);
  if (!norm) return undefined;
  for (const rule of REPEAT_MEAL_PHRASES) {
    if (hasPhraseBoundary({ normalizedText: norm, phrase: rule.phrase })) {
      return {
        scope: rule.scope,
        ...(rule.mealTime ? { mealTime: rule.mealTime } : {}),
      };
    }
  }
  return undefined;
};

export interface PendingHiddenCompanion {
  id: string;
  companionQuery: string;
  labelKey: string;
  defaultQuantity: number;
  defaultUnit: VoiceMealUnit;
}

const buildComparableItemText = ({
  item,
}: {
  item: VoiceParsedItem;
}): string =>
  normalizeForMatch(
    `${item.raw_name} ${item.matched_food?.name_en ?? ""} ${item.matched_food?.name_ar ?? ""}`,
  );

const buildCombinedItemText = ({
  items,
}: {
  items: readonly VoiceParsedItem[];
}): string =>
  normalizeForMatch(
    items
      .map((item) =>
        [
          item.raw_name,
          item.matched_food?.name,
          item.matched_food?.name_en,
          item.matched_food?.name_ar,
          ...(item.excluded_modifiers ?? []),
        ]
          .filter(Boolean)
          .join(" "),
      )
      .join(" "),
  );

const buildSpokenAndModifiersContext = ({
  rawTranscript,
  items,
}: {
  rawTranscript: string;
  items: readonly VoiceParsedItem[];
}): string =>
  normalizeForMatch(
    [
      rawTranscript,
      ...items.flatMap((item) => [
        item.raw_name,
        ...(item.excluded_modifiers ?? []),
      ]),
    ]
      .filter(Boolean)
      .join(" "),
  );

const buildBlockedCompanionQueries = ({
  spokenAndModifiersContext,
}: {
  spokenAndModifiersContext: string;
}): Set<string> => {
  const blocked = new Set<string>();
  for (const rule of PREPARATION_CUE_RULES) {
    const isBlocked = rule.blockedIfMentioned.some((blockedPhrase) =>
      hasPhraseBoundary({
        normalizedText: spokenAndModifiersContext,
        phrase: blockedPhrase,
      }),
    );
    if (isBlocked) blocked.add(rule.companionQuery);
  }
  return blocked;
};

const itemMentionsCompanion = ({
  items,
  companionQuery,
}: {
  items: readonly VoiceParsedItem[];
  companionQuery: string;
}): boolean =>
  items.some((item) =>
    hasPhraseBoundary({
      normalizedText: buildComparableItemText({ item }),
      phrase: companionQuery,
    }),
  );

const canSuggestCompanion = ({
  rule,
  fullContext,
  items,
  blockedCompanionQueries,
  seenCompanionQueries,
}: {
  rule: (typeof PREPARATION_CUE_RULES)[number];
  fullContext: string;
  items: readonly VoiceParsedItem[];
  blockedCompanionQueries: ReadonlySet<string>;
  seenCompanionQueries: ReadonlySet<string>;
}): boolean => {
  if (blockedCompanionQueries.has(rule.companionQuery)) return false;
  const triggered = rule.triggers.some((trigger) =>
    hasPhraseBoundary({ normalizedText: fullContext, phrase: trigger }),
  );
  if (!triggered) return false;
  if (
    itemMentionsCompanion({
      items,
      companionQuery: rule.companionQuery,
    })
  ) {
    return false;
  }
  return !seenCompanionQueries.has(rule.companionQuery);
};

const buildPreparationSuggestion = ({
  rule,
}: {
  rule: (typeof PREPARATION_CUE_RULES)[number];
}): PendingHiddenCompanion => ({
  id: rule.id,
  companionQuery: rule.companionQuery,
  labelKey: rule.labelKey,
  defaultQuantity: rule.defaultQuantity,
  defaultUnit: rule.defaultUnit,
});

const buildPreparationCueSuggestions = ({
  items,
  rawTranscript,
}: {
  items: readonly VoiceParsedItem[];
  rawTranscript: string;
}): PendingHiddenCompanion[] => {
  if (items.length === 0) return [];

  const transcriptNorm = normalizeForMatch(rawTranscript);
  const combinedItemText = buildCombinedItemText({ items });
  const spokenAndModifiersContext = buildSpokenAndModifiersContext({
    rawTranscript,
    items,
  });
  const fullContext = `${transcriptNorm} ${combinedItemText}`.trim();
  const blockedCompanionQueries = buildBlockedCompanionQueries({
    spokenAndModifiersContext,
  });

  const suggestions: PendingHiddenCompanion[] = [];
  const seenCompanionQueries = new Set<string>();
  for (const rule of PREPARATION_CUE_RULES) {
    if (
      !canSuggestCompanion({
        rule,
        fullContext,
        items,
        blockedCompanionQueries,
        seenCompanionQueries,
      })
    ) {
      continue;
    }
    seenCompanionQueries.add(rule.companionQuery);
    suggestions.push(buildPreparationSuggestion({ rule }));
  }
  return suggestions.slice(0, 2);
};

export const detectPreparationCueSuggestions = (
  ...args: [items: readonly VoiceParsedItem[], rawTranscript: string]
): PendingHiddenCompanion[] => {
  const [items, rawTranscript] = args;
  return buildPreparationCueSuggestions({ items, rawTranscript });
};

const resolveSafeDishScale = ({ quantity }: { quantity: number }): number => {
  if (!Number.isFinite(quantity)) return 1;
  if (quantity <= 0) return 1;
  if (quantity > 5) return 1;
  return quantity;
};

const resolveSharedDishRule = ({ norm }: { norm: string }) =>
  SHARED_DISH_RULES.find((rule) =>
    rule.dishAliases.some((alias) =>
      hasPhraseBoundary({ normalizedText: norm, phrase: alias }),
    ),
  ) ?? null;

type ScoredFoodMatch = NonNullable<
  ReturnType<typeof scoreFoodAgainstQuery>["best"]
>;

const buildSharedDishComponentItem = ({
  comp,
  best,
  safeScale,
}: {
  comp: (typeof SHARED_DISH_RULES)[number]["components"][number];
  best: ScoredFoodMatch;
  safeScale: number;
}): VoiceParsedItem => {
  const grams = Math.round(comp.defaultGrams * safeScale);
  return {
    raw_name: comp.query,
    matched_meal_id: best.food.id,
    quantity: grams,
    unit: "gram",
    is_default_quantity: true,
    confidence: Number(Math.min(best.score, 0.72).toFixed(2)),
    quick_options: getQuickOptionsForUnit("gram"),
    alternatives: [],
    matched_food: best.food,
    was_self_corrected: false,
    needs_verification: true,
  };
};

const resolveSharedDishComponents = ({
  matchedRule,
  catalogFoods,
  safeScale,
}: {
  matchedRule: (typeof SHARED_DISH_RULES)[number];
  catalogFoods: readonly FoodItem[];
  safeScale: number;
}): VoiceParsedItem[] => {
  const resolved: VoiceParsedItem[] = [];
  for (const comp of matchedRule.components) {
    const { best } = scoreFoodAgainstQuery(
      normalizeForMatch(comp.query),
      catalogFoods,
    );
    if (!best) continue;
    resolved.push(buildSharedDishComponentItem({ comp, best, safeScale }));
  }
  return resolved;
};

/**
 * When a shared/composite dish (e.g. "كبسة" or "mansaf") is unmatched as a single item,
 * breaks it down into constituent catalog items scaled by the spoken fraction/quantity.
 */
export const findSharedDishBreakdown = (
  ...args: [
    rawName: string,
    quantity: number,
    catalogFoods: readonly FoodItem[],
  ]
): VoiceParsedItem[] | null => {
  const [rawName, quantity, catalogFoods] = args;
  const norm = normalizeForMatch(rawName);
  if (!norm) return null;
  if (catalogFoods.length === 0) return null;

  const matchedRule = resolveSharedDishRule({ norm });
  if (!matchedRule) return null;

  const safeScale = resolveSafeDishScale({ quantity });
  const resolved = resolveSharedDishComponents({
    matchedRule,
    catalogFoods,
    safeScale,
  });
  return resolved.length > 0 ? resolved : null;
};

const stripCommandPrefix = ({
  normalizedText,
  prefixes,
}: {
  normalizedText: string;
  prefixes: readonly string[];
}): string | null => {
  for (const prefix of prefixes) {
    const normPrefix = normalizeForMatch(prefix);
    if (!normPrefix) continue;
    if (normalizedText === normPrefix) return "";
    if (normalizedText.startsWith(`${normPrefix} `)) {
      return normalizedText.slice(normPrefix.length + 1).trim();
    }
  }
  return null;
};

const shouldRemoveItemForTarget = ({
  item,
  removeTarget,
}: {
  item: VoiceParsedItem;
  removeTarget: string;
}): boolean => {
  const candidateText = buildComparableItemText({ item });
  const overlap = computeTokenOverlapScore(removeTarget, candidateText);
  if (overlap >= 0.45) return true;
  return candidateText.includes(removeTarget);
};

const tryRemoveFollowUpItems = ({
  norm,
  currentItems,
}: {
  norm: string;
  currentItems: readonly VoiceParsedItem[];
}): VoiceParsedItem[] | null => {
  const removeTarget = stripCommandPrefix({
    normalizedText: norm,
    prefixes: FOLLOW_UP_COMMANDS.removePrefixes,
  });
  if (removeTarget === null) return null;
  if (removeTarget.length === 0) return null;
  const filtered = currentItems.filter(
    (item) => !shouldRemoveItemForTarget({ item, removeTarget }),
  );
  if (filtered.length < currentItems.length) return filtered;
  return null;
};

const tryParseAddedFollowUpItems = ({
  norm,
  catalogFoods,
  parseClauseFn,
}: {
  norm: string;
  catalogFoods: readonly FoodItem[];
  parseClauseFn: (
    text: string,
    catalog: readonly FoodItem[],
  ) => VoiceParsedItem[];
}): VoiceParsedItem[] | null => {
  const addRemainder = stripCommandPrefix({
    normalizedText: norm,
    prefixes: FOLLOW_UP_COMMANDS.addPrefixes,
  });
  if (addRemainder === null) return null;
  if (addRemainder.length === 0) return null;
  const added = parseClauseFn(addRemainder, catalogFoods);
  if (added.length === 0) return null;
  return added;
};

const resolveFallbackFollowUpItem = ({
  norm,
  catalogFoods,
}: {
  norm: string;
  catalogFoods: readonly FoodItem[];
}): VoiceParsedItem | null => {
  const fallback = buildItemFromSegment(norm, catalogFoods);
  if (!fallback) return null;
  if (!fallback.matched_meal_id) return null;
  return fallback;
};

/**
 * Supports incremental voice edits during review ("add 1 banana", "أضف كوب حليب",
 * "remove eggs", "احذف البيض") without forcing full re-dictation.
 */
export const applyVoiceFollowUpCommand = (
  ...args: [
    commandText: string,
    currentItems: readonly VoiceParsedItem[],
    catalogFoods: readonly FoodItem[],
    parseClauseFn: (
      text: string,
      catalog: readonly FoodItem[],
    ) => VoiceParsedItem[],
  ]
): {
  items: VoiceParsedItem[];
  action: "added" | "removed" | "none";
  detectedMealTime?: VoiceDetectedMealSlot;
} => {
  const [commandText, currentItems, catalogFoods, parseClauseFn] = args;
  const norm = normalizeForMatch(commandText);
  const detectedMealTime = detectMealTimeFromTranscript(commandText);
  if (!norm) {
    return { items: [...currentItems], action: "none", detectedMealTime };
  }

  const removedItems = tryRemoveFollowUpItems({ norm, currentItems });
  if (removedItems) {
    return { items: removedItems, action: "removed", detectedMealTime };
  }

  const addedItems = tryParseAddedFollowUpItems({
    norm,
    catalogFoods,
    parseClauseFn,
  });
  if (addedItems) {
    return {
      items: [...currentItems, ...addedItems],
      action: "added",
      detectedMealTime,
    };
  }

  const fallback = resolveFallbackFollowUpItem({ norm, catalogFoods });
  if (fallback) {
    return {
      items: [...currentItems, fallback],
      action: "added",
      detectedMealTime,
    };
  }

  return { items: [...currentItems], action: "none", detectedMealTime };
};

const findSiblingParentId = ({
  items,
  index,
  parentSet,
}: {
  items: readonly VoiceParsedItem[];
  index: number;
  parentSet: ReadonlySet<string>;
}): string | undefined => {
  if (index < 0) return undefined;
  if (index >= items.length) return undefined;
  const candidateId = items[index].matched_meal_id;
  if (!candidateId) return undefined;
  if (!parentSet.has(candidateId)) return undefined;
  return candidateId;
};

const findParentAtOffset = ({
  items,
  itemIndex,
  offset,
  parentSet,
}: {
  items: readonly VoiceParsedItem[];
  itemIndex: number;
  offset: number;
  parentSet: ReadonlySet<string>;
}): string | undefined => {
  const prevId = findSiblingParentId({
    items,
    index: itemIndex - offset,
    parentSet,
  });
  if (prevId) return prevId;
  return findSiblingParentId({
    items,
    index: itemIndex + offset,
    parentSet,
  });
};

const findParentInContext = ({
  items,
  itemIndex,
  parentIds,
}: {
  items: readonly VoiceParsedItem[];
  itemIndex: number;
  parentIds: readonly string[];
}): string | undefined => {
  const parentSet = new Set(parentIds);
  for (let offset = 1; offset < items.length; offset++) {
    const found = findParentAtOffset({ items, itemIndex, offset, parentSet });
    if (found) return found;
  }
  return undefined;
};

type SubPartRule = ReturnType<typeof mergeVoiceLocalePacks>["subPartRules"][number];

interface SubPartBindContext {
  activeSubPartRules: ReturnType<typeof mergeVoiceLocalePacks>["subPartRules"];
  extendedCatalog: FoodItem[];
  catalogById: Map<string, FoodItem>;
  transcriptNorm: string;
  transcriptTokens: string[];
}

const matchesExplicitSubPartPhrase = ({
  rule,
  rawNorm,
}: {
  rule: SubPartRule;
  rawNorm: string;
}): boolean =>
  rule.explicitPhrases.some((phrase) =>
    hasPhraseBoundary({ normalizedText: rawNorm, phrase }),
  );

const matchesSubPartTokens = ({
  rule,
  rawTokens,
}: {
  rule: SubPartRule;
  rawTokens: readonly string[];
}): boolean => {
  if (rawTokens.length === 0) return false;
  const ruleTokenSet = new Set(rule.tokens.map((tok) => normalizeForMatch(tok)));
  return rawTokens.every((tok) => ruleTokenSet.has(tok));
};

const findSubPartRuleMatch = ({
  activeSubPartRules,
  rawNorm,
  rawTokens,
}: {
  activeSubPartRules: readonly SubPartRule[];
  rawNorm: string;
  rawTokens: readonly string[];
}): { rule: SubPartRule; explicitMatch: boolean } | null => {
  for (const rule of activeSubPartRules) {
    if (matchesExplicitSubPartPhrase({ rule, rawNorm })) {
      return { rule, explicitMatch: true };
    }
    if (matchesSubPartTokens({ rule, rawTokens })) {
      return { rule, explicitMatch: false };
    }
  }
  return null;
};

const parentNameMatchesTranscript = ({
  name,
  transcriptNorm,
  transcriptTokens,
}: {
  name: string;
  transcriptNorm: string;
  transcriptTokens: readonly string[];
}): boolean => {
  const normName = normalizeForMatch(name);
  if (!normName) return false;
  if (hasPhraseBoundary({ normalizedText: transcriptNorm, phrase: normName })) {
    return true;
  }
  return transcriptTokens.some(
    (tok) => computeTokenOverlapScore(tok, normName) >= 0.85,
  );
};

const transcriptMentionsParent = ({
  rule,
  context,
}: {
  rule: SubPartRule;
  context: SubPartBindContext;
}): boolean => {
  if (context.transcriptNorm.length === 0) return false;
  return rule.parentIds.some((pid) => {
    const parentFood = context.catalogById.get(pid);
    if (!parentFood) return false;
    const names = getFoodCandidateNames(parentFood);
    return names.some((name) =>
      parentNameMatchesTranscript({
        name,
        transcriptNorm: context.transcriptNorm,
        transcriptTokens: context.transcriptTokens,
      }),
    );
  });
};

const resolveSubPartParentId = ({
  rule,
  idx,
  items,
  context,
}: {
  rule: SubPartRule;
  idx: number;
  items: readonly VoiceParsedItem[];
  context: SubPartBindContext;
}): string | undefined => {
  const directParentId = findParentInContext({
    items,
    itemIndex: idx,
    parentIds: rule.parentIds,
  });
  if (directParentId) return directParentId;
  if (!transcriptMentionsParent({ rule, context })) return undefined;
  return rule.parentIds[0];
};

const shouldBindSubPart = ({
  explicitMatch,
  resolvedParentId,
}: {
  explicitMatch: boolean;
  resolvedParentId: string | undefined;
}): boolean => {
  if (explicitMatch) return true;
  return Boolean(resolvedParentId);
};

const buildPreferredSubPartIds = ({
  targetFood,
  rule,
  activeSubPartRules,
}: {
  targetFood: FoodItem;
  rule: SubPartRule;
  activeSubPartRules: readonly SubPartRule[];
}): string[] => [
  targetFood.id,
  ...rule.parentIds,
  ...activeSubPartRules
    .filter((candidateRule) =>
      candidateRule.parentIds.some((pid) => rule.parentIds.includes(pid)),
    )
    .map((candidateRule) => candidateRule.targetId),
];

const resolveSubPartDefaultPortion = ({
  item,
  alreadyMatchedTarget,
  targetFood,
  rule,
}: {
  item: VoiceParsedItem;
  alreadyMatchedTarget: boolean;
  targetFood: FoodItem;
  rule: SubPartRule;
}) => {
  if (item.matched_portion && alreadyMatchedTarget) return item.matched_portion;
  const matchingMeasurements = targetFood.measurements?.find(
    (measurement) => measurement.type === rule.defaultUnit,
  );
  if (matchingMeasurements) return matchingMeasurements;
  return targetFood.measurements?.[0];
};

const resolveSubPartResolvedUnit = ({
  item,
  rule,
}: {
  item: VoiceParsedItem;
  rule: SubPartRule;
}): VoiceMealUnit => {
  if (item.unit !== "gram") return item.unit;
  if (item.raw_unit_text) return item.unit;
  return rule.defaultUnit;
};

const resolveSubPartBaseConfidence = ({
  explicitMatch,
}: {
  explicitMatch: boolean;
}): number => (explicitMatch ? 0.94 : 0.88);

const resolveSubPartPrimaryConfidence = ({
  item,
  alreadyMatchedTarget,
  baseConfidence,
}: {
  item: VoiceParsedItem;
  alreadyMatchedTarget: boolean;
  baseConfidence: number;
}): number => {
  if (item.confidence >= 0.8 && alreadyMatchedTarget) return item.confidence;
  return baseConfidence;
};

const resolveSubPartConfidence = ({
  item,
  alreadyMatchedTarget,
  explicitMatch,
}: {
  item: VoiceParsedItem;
  alreadyMatchedTarget: boolean;
  explicitMatch: boolean;
}): number => {
  const baseConfidence = resolveSubPartBaseConfidence({ explicitMatch });
  const primaryConfidence = resolveSubPartPrimaryConfidence({
    item,
    alreadyMatchedTarget,
    baseConfidence,
  });
  const secondaryConfidence = item.is_default_quantity
    ? 0.72
    : baseConfidence;
  const confidence = Number(
    Math.max(primaryConfidence, secondaryConfidence).toFixed(2),
  );
  if (item.is_default_quantity) return Math.min(confidence, 0.72);
  return confidence;
};

const resolveSubPartNeedsVerification = ({
  nutritionValid,
  item,
  finalConfidence,
}: {
  nutritionValid: boolean;
  item: VoiceParsedItem;
  finalConfidence: number;
}): boolean => {
  if (!nutritionValid) return true;
  if (item.is_default_quantity) return true;
  if (item.was_self_corrected) return true;
  if (item.quantity_range) return true;
  return finalConfidence < 0.8;
};

const buildBoundSubPartItem = ({
  item,
  rule,
  targetFood,
  explicitMatch,
  resolvedParentId,
  rawNorm,
  maxAlternatives,
  context,
}: {
  item: VoiceParsedItem;
  rule: SubPartRule;
  targetFood: FoodItem;
  explicitMatch: boolean;
  resolvedParentId: string | undefined;
  rawNorm: string;
  maxAlternatives: number;
  context: SubPartBindContext;
}): VoiceParsedItem => {
  const alreadyMatchedTarget = item.matched_meal_id === targetFood.id;
  const preferredIds = buildPreferredSubPartIds({
    targetFood,
    rule,
    activeSubPartRules: context.activeSubPartRules,
  });
  const { alternatives } = scoreFoodAgainstQuery(
    rawNorm,
    context.extendedCatalog,
    {
      maxAlternatives,
      parentContextId: resolvedParentId ?? rule.parentIds[0],
      subPartKey: rule.key,
      preferredIds,
    },
  );
  const defaultPortion = resolveSubPartDefaultPortion({
    item,
    alreadyMatchedTarget,
    targetFood,
    rule,
  });
  const resolvedUnit = resolveSubPartResolvedUnit({ item, rule });
  const nutritionValid = hasValidNutritionData(targetFood);
  const finalConfidence = resolveSubPartConfidence({
    item,
    alreadyMatchedTarget,
    explicitMatch,
  });

  return {
    ...item,
    matched_meal_id: targetFood.id,
    matched_food: targetFood,
    unit: resolvedUnit,
    quick_options: getQuickOptionsForUnit(resolvedUnit),
    ...(defaultPortion ? { matched_portion: defaultPortion } : {}),
    alternatives: alternatives
      .filter((alt) => alt.id !== targetFood.id)
      .slice(0, maxAlternatives),
    confidence: finalConfidence,
    needs_verification: resolveSubPartNeedsVerification({
      nutritionValid,
      item,
      finalConfidence,
    }),
    ...(resolvedParentId ? { parent_context_id: resolvedParentId } : {}),
    sub_part_key: rule.key,
    resolved_from_context: Boolean(resolvedParentId || !alreadyMatchedTarget),
  };
};

const resolveBoundSubPartItem = ({
  item,
  idx,
  items,
  context,
  maxAlternatives,
}: {
  item: VoiceParsedItem;
  idx: number;
  items: readonly VoiceParsedItem[];
  context: SubPartBindContext;
  maxAlternatives: number;
}): VoiceParsedItem => {
  const rawNorm = normalizeForMatch(item.raw_name);
  if (!rawNorm) return item;
  const rawTokens = rawNorm.split(/\s+/).filter(Boolean);

  for (const rule of context.activeSubPartRules) {
    const match = findSubPartRuleMatch({
      activeSubPartRules: [rule],
      rawNorm,
      rawTokens,
    });
    if (!match) continue;
    const resolvedParentId = resolveSubPartParentId({
      rule,
      idx,
      items,
      context,
    });
    if (
      !shouldBindSubPart({
        explicitMatch: match.explicitMatch,
        resolvedParentId,
      })
    ) {
      continue;
    }
    const targetFood = context.catalogById.get(rule.targetId);
    if (!targetFood) continue;
    return buildBoundSubPartItem({
      item,
      rule,
      targetFood,
      explicitMatch: match.explicitMatch,
      resolvedParentId,
      rawNorm,
      maxAlternatives,
      context,
    });
  }
  return item;
};

/**
 * Resolves dependent sub-part expressions (e.g. "بيضة و 1 بياض و3 صفار" or
 * "1 white and 3 yolks and 1 egg") bidirectionally across both preceding and
 * following sibling tokens while keeping each sub-part as an independent reviewable item.
 */
export const bindBidirectionalSubParts = (
  ...args: [
    items: readonly VoiceParsedItem[],
    catalogFoods: readonly FoodItem[],
    rawTranscript?: string,
    maxAlternatives?: number,
  ]
): VoiceParsedItem[] => {
  const [items, catalogFoods, rawTranscript = "", maxAlternatives = 5] = args;
  const activeSubPartRules = mergeVoiceLocalePacks().subPartRules;
  if (items.length === 0 || activeSubPartRules.length === 0) {
    return [...items];
  }

  const extendedCatalog = withVoiceFoodParts(catalogFoods);
  const transcriptNorm = normalizeForMatch(rawTranscript);
  const context: SubPartBindContext = {
    activeSubPartRules,
    extendedCatalog,
    catalogById: new Map(extendedCatalog.map((food) => [food.id, food])),
    transcriptNorm,
    transcriptTokens: transcriptNorm
      .split(/\s+/)
      .filter((tok) => tok.length >= 2),
  };

  return items.map((item, idx) =>
    resolveBoundSubPartItem({
      item,
      idx,
      items,
      context,
      maxAlternatives,
    }),
  );
};
