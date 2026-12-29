import type { VoiceMealUnit } from "../schemas/contracts";
import { AR_VOICE_LOCALE } from "./ar";
import { EN_VOICE_LOCALE } from "./en";
import {
  createVoiceLocaleAccumulator,
  mergePackIntoAccumulator,
} from "./localePackMerge";
import type {
  CompoundFractionRule,
  DualFormEntry,
  MultiWordUnitEntry,
  SizeModifierEntry,
  UnitLexiconEntry,
  VoiceLocalePack,
} from "./types";

const REGISTERED_LOCALE_PACKS: readonly VoiceLocalePack[] = [
  EN_VOICE_LOCALE,
  AR_VOICE_LOCALE,
];

const PACKS_BY_CODE = new Map<string, VoiceLocalePack>(
  REGISTERED_LOCALE_PACKS.map((pack) => [pack.code.toLowerCase(), pack]),
);

/**
 * Allows registering additional language packs at runtime without modifying
 * core parsing stages.
 */
export const registerVoiceLocalePack = (pack: VoiceLocalePack): void => {
  PACKS_BY_CODE.set(pack.code.toLowerCase(), pack);
};

export const getRegisteredVoiceLocalePacks = (): readonly VoiceLocalePack[] =>
  Array.from(PACKS_BY_CODE.values());

export const resolveLocalePacks = (
  preferredLanguage?: string,
): readonly VoiceLocalePack[] => {
  const all = getRegisteredVoiceLocalePacks();
  if (!preferredLanguage) return all;
  const base = preferredLanguage.toLowerCase().split(/[-_]/)[0];
  const preferred = PACKS_BY_CODE.get(base);
  if (!preferred) return all;
  // Always keep all packs active so code-switching (e.g. Arabic + English) works cleanly,
  // with the preferred locale first for tie-breaking.
  return [preferred, ...all.filter((p) => p.code !== preferred.code)];
};

export interface MergedVoiceLexicon {
  readonly digitMap: Record<string, string>;
  readonly catalogAliases: Record<string, string[]>;
  readonly countableHints: Set<string>;
  readonly weightHints: Set<string>;
  readonly wordQuantities: Record<string, number>;
  readonly multiplierSuffixes: Record<string, number>;
  readonly compoundFractions: CompoundFractionRule[];
  readonly dualForms: Record<string, DualFormEntry>;
  readonly unitKeywords: Record<string, UnitLexiconEntry>;
  readonly multiWordUnits: MultiWordUnitEntry[];
  readonly sizeModifiers: Record<string, SizeModifierEntry>;
  readonly conjunctionWords: string[];
  readonly correctionMarkers: string[];
  readonly negationMarkers: string[];
  readonly wholeNegationPhrases: string[];
  readonly rangeConnectors: Set<string>;
  readonly numberJoiners: Set<string>;
  readonly multiWordFillers: string[];
  readonly singleWordFillers: Set<string>;
  readonly quantityConnectors: Set<string>;
  readonly unitAliasesForPortionMatch: Record<string, string[]>;
  readonly sizeAliasesForPortionMatch: Record<
    "small" | "medium" | "large" | "extra_large",
    string[]
  >;
  readonly mealTimePhrases: import("./types").MealTimePhraseRule[];
  readonly repeatMealPhrases: import("./types").RepeatMealPhraseRule[];
  readonly preparationCueRules: import("./types").PreparationCueRule[];
  readonly followUpCommands: import("./types").FollowUpCommandMarkers;
  readonly sharedDishRules: import("./types").SharedDishBreakdownRule[];
  readonly subPartRules: import("./types").SubPartBindingRule[];
  readonly timeOfDayPhrases: import("./types").TimeOfDayPhraseRule[];
}

const dedupeSortedLongestFirst = (items: readonly string[]): string[] =>
  Array.from(new Set(items.filter(Boolean))).sort((a, b) => b.length - a.length);

const multiWordUnitsSort = (acc: ReturnType<typeof createVoiceLocaleAccumulator>): void => {
  acc.multiWordUnits.sort((a, b) => b.phrase.length - a.phrase.length);
  acc.compoundFractions.sort((a, b) => b.words.length - a.words.length);
  acc.mealTimePhrases.sort((a, b) => b.phrase.length - a.phrase.length);
  acc.repeatMealPhrases.sort((a, b) => b.phrase.length - a.phrase.length);
  acc.timeOfDayPhrases.sort((a, b) => b.phrase.length - a.phrase.length);
};

export const mergeVoiceLocalePacks = (
  packs: readonly VoiceLocalePack[] = getRegisteredVoiceLocalePacks(),
): MergedVoiceLexicon => {
  const acc = createVoiceLocaleAccumulator();
  for (const pack of packs) mergePackIntoAccumulator(acc, pack);
  multiWordUnitsSort(acc);
  return {
    digitMap: acc.digitMap,
    catalogAliases: acc.catalogAliases,
    countableHints: acc.countableHints,
    weightHints: acc.weightHints,
    wordQuantities: acc.wordQuantities,
    multiplierSuffixes: acc.multiplierSuffixes,
    compoundFractions: acc.compoundFractions,
    dualForms: acc.dualForms,
    unitKeywords: acc.unitKeywords,
    multiWordUnits: acc.multiWordUnits,
    sizeModifiers: acc.sizeModifiers,
    conjunctionWords: dedupeSortedLongestFirst(acc.conjunctionWords),
    correctionMarkers: dedupeSortedLongestFirst(acc.correctionMarkers),
    negationMarkers: dedupeSortedLongestFirst(acc.negationMarkers),
    wholeNegationPhrases: dedupeSortedLongestFirst(acc.wholeNegationPhrases),
    rangeConnectors: acc.rangeConnectors,
    numberJoiners: acc.numberJoiners,
    multiWordFillers: dedupeSortedLongestFirst(acc.multiWordFillers),
    singleWordFillers: acc.singleWordFillers,
    quantityConnectors: acc.quantityConnectors,
    unitAliasesForPortionMatch: acc.unitAliasesForPortionMatch,
    sizeAliasesForPortionMatch: acc.sizeAliasesForPortionMatch,
    mealTimePhrases: acc.mealTimePhrases,
    repeatMealPhrases: acc.repeatMealPhrases,
    preparationCueRules: acc.preparationCueRules,
    followUpCommands: {
      addPrefixes: dedupeSortedLongestFirst(acc.addPrefixes),
      removePrefixes: dedupeSortedLongestFirst(acc.removePrefixes),
    },
    sharedDishRules: acc.sharedDishRules,
    subPartRules: acc.subPartRules,
    timeOfDayPhrases: acc.timeOfDayPhrases,
  };
};

export const escapeRegexLiteral = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export const DEFAULT_UNIT_QUICK_OPTIONS: Readonly<
  Record<VoiceMealUnit, readonly number[]>
> = {
  gram: [100, 200, 300],
  milliliter: [100, 200, 250, 500],
  ounce: [1, 2, 4, 6, 8],
  piece: [0.5, 1, 2, 3],
  slice: [1, 2, 3, 4],
  tablespoon: [1, 2, 3, 4],
  teaspoon: [0.5, 1, 2, 3],
  cup: [0.5, 1, 1.5, 2],
  plate: [0.5, 1, 1.5, 2],
  bowl: [0.5, 1, 1.5, 2],
  scoop: [0.5, 1, 2, 3],
  bottle: [0.5, 1, 2],
  can: [0.5, 1, 2],
  pack: [0.5, 1, 2],
  serving: [0.5, 1, 1.5, 2],
};
