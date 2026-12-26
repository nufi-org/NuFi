import type { FoodItem } from "../../voiceMatcher";
import { escapeRegexLiteral } from "../locales/registry";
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
import { buildItemFromSegment } from "./buildItem";
import { getQuickOptionsForUnit } from "./extractQuantityAndUnit";
import { computeTokenOverlapScore, scoreFoodAgainstQuery } from "./matchAndScore";
import { normalizeForMatch } from "./normalizeAndSegment";

const hasPhraseBoundary = (normalizedText: string, phrase: string): boolean => {
  const normPhrase = normalizeForMatch(phrase);
  if (!normPhrase) return false;
  const regex = new RegExp(`(?:^|\\s)${escapeRegexLiteral(normPhrase)}(?:\\s|$)`);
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
    if (hasPhraseBoundary(norm, rule.phrase)) {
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
    if (hasPhraseBoundary(norm, rule.phrase)) {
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

/**
 * Detects cooking fats, dressings, or drink sweeteners likely omitted in speech
 * while respecting explicit negations ("without sugar", "بدون زيت") and existing items.
 */
export const detectPreparationCueSuggestions = (
  items: readonly VoiceParsedItem[],
  rawTranscript: string,
): PendingHiddenCompanion[] => {
  if (items.length === 0) return [];

  const transcriptNorm = normalizeForMatch(rawTranscript);
  const combinedItemText = normalizeForMatch(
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
  const spokenAndModifiersContext = normalizeForMatch(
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
  const fullContext = `${transcriptNorm} ${combinedItemText}`.trim();

  const blockedCompanionQueries = new Set<string>();
  for (const rule of PREPARATION_CUE_RULES) {
    if (
      rule.blockedIfMentioned.some((b) =>
        hasPhraseBoundary(spokenAndModifiersContext, b),
      )
    ) {
      blockedCompanionQueries.add(rule.companionQuery);
    }
  }

  const suggestions: PendingHiddenCompanion[] = [];
  const seenCompanionQueries = new Set<string>();

  for (const rule of PREPARATION_CUE_RULES) {
    if (blockedCompanionQueries.has(rule.companionQuery)) continue;

    const triggered = rule.triggers.some((t) => hasPhraseBoundary(fullContext, t));
    if (!triggered) continue;

    const alreadyHasCompanion = items.some((item) => {
      const nameNorm = normalizeForMatch(
        `${item.raw_name} ${item.matched_food?.name_en ?? ""} ${item.matched_food?.name_ar ?? ""}`,
      );
      return hasPhraseBoundary(nameNorm, rule.companionQuery);
    });
    if (alreadyHasCompanion) continue;

    if (seenCompanionQueries.has(rule.companionQuery)) continue;
    seenCompanionQueries.add(rule.companionQuery);

    suggestions.push({
      id: rule.id,
      companionQuery: rule.companionQuery,
      labelKey: rule.labelKey,
      defaultQuantity: rule.defaultQuantity,
      defaultUnit: rule.defaultUnit,
    });
    if (suggestions.length >= 2) break;
  }

  return suggestions;
};

/**
 * When a shared/composite dish (e.g. "كبسة" or "mansaf") is unmatched as a single item,
 * breaks it down into constituent catalog items scaled by the spoken fraction/quantity.
 */
export const findSharedDishBreakdown = (
  rawName: string,
  quantity: number,
  catalogFoods: readonly FoodItem[],
): VoiceParsedItem[] | null => {
  const norm = normalizeForMatch(rawName);
  if (!norm || catalogFoods.length === 0) return null;

  const matchedRule = SHARED_DISH_RULES.find((rule) =>
    rule.dishAliases.some((alias) => hasPhraseBoundary(norm, alias)),
  );
  if (!matchedRule) return null;

  const safeScale = Number.isFinite(quantity) && quantity > 0 && quantity <= 5 ? quantity : 1;
  const resolved: VoiceParsedItem[] = [];

  for (const comp of matchedRule.components) {
    const { best } = scoreFoodAgainstQuery(normalizeForMatch(comp.query), catalogFoods);
    if (!best) continue;
    const grams = Math.round(comp.defaultGrams * safeScale);
    resolved.push({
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
    });
  }

  return resolved.length > 0 ? resolved : null;
};

const stripCommandPrefix = (
  normalizedText: string,
  prefixes: readonly string[],
): string | null => {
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

/**
 * Supports incremental voice edits during review ("add 1 banana", "أضف كوب حليب",
 * "remove eggs", "احذف البيض") without forcing full re-dictation.
 */
export const applyVoiceFollowUpCommand = (
  commandText: string,
  currentItems: readonly VoiceParsedItem[],
  catalogFoods: readonly FoodItem[],
  parseClauseFn: (text: string, catalog: readonly FoodItem[]) => VoiceParsedItem[],
): {
  items: VoiceParsedItem[];
  action: "added" | "removed" | "none";
  detectedMealTime?: VoiceDetectedMealSlot;
} => {
  const norm = normalizeForMatch(commandText);
  const detectedMealTime = detectMealTimeFromTranscript(commandText);
  if (!norm) {
    return { items: [...currentItems], action: "none", detectedMealTime };
  }

  const removeTarget = stripCommandPrefix(norm, FOLLOW_UP_COMMANDS.removePrefixes);
  if (removeTarget !== null && removeTarget.length > 0) {
    const filtered = currentItems.filter((item) => {
      const candidateText = normalizeForMatch(
        `${item.raw_name} ${item.matched_food?.name_en ?? ""} ${item.matched_food?.name_ar ?? ""}`,
      );
      const overlap = computeTokenOverlapScore(removeTarget, candidateText);
      return overlap < 0.45 && !candidateText.includes(removeTarget);
    });
    if (filtered.length < currentItems.length) {
      return { items: filtered, action: "removed", detectedMealTime };
    }
  }

  const addRemainder = stripCommandPrefix(norm, FOLLOW_UP_COMMANDS.addPrefixes);
  if (addRemainder !== null && addRemainder.length > 0) {
    const added = parseClauseFn(addRemainder, catalogFoods);
    if (added.length > 0) {
      return {
        items: [...currentItems, ...added],
        action: "added",
        detectedMealTime,
      };
    }
  }

  // Fallback: single short item phrased directly as addition ("+ banana")
  const fallback = buildItemFromSegment(norm, catalogFoods);
  if (fallback && fallback.matched_meal_id) {
    return {
      items: [...currentItems, fallback],
      action: "added",
      detectedMealTime,
    };
  }

  return { items: [...currentItems], action: "none", detectedMealTime };
};
