import type { VoiceMealUnit } from "../schemas/contracts";
import { AR_VOICE_LOCALE } from "./ar";
import { EN_VOICE_LOCALE } from "./en";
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

export const mergeVoiceLocalePacks = (
  packs: readonly VoiceLocalePack[] = getRegisteredVoiceLocalePacks(),
): MergedVoiceLexicon => {
  const digitMap: Record<string, string> = {};
  const catalogAliases: Record<string, string[]> = {};
  const countableHints = new Set<string>();
  const weightHints = new Set<string>();
  const wordQuantities: Record<string, number> = {};
  const multiplierSuffixes: Record<string, number> = {};
  const compoundFractions: CompoundFractionRule[] = [];
  const dualForms: Record<string, DualFormEntry> = {};
  const unitKeywords: Record<string, UnitLexiconEntry> = {};
  const multiWordUnits: MultiWordUnitEntry[] = [];
  const sizeModifiers: Record<string, SizeModifierEntry> = {};
  const conjunctionWords: string[] = [];
  const correctionMarkers: string[] = [];
  const negationMarkers: string[] = [];
  const wholeNegationPhrases: string[] = [];
  const rangeConnectors = new Set<string>();
  const numberJoiners = new Set<string>();
  const multiWordFillers: string[] = [];
  const singleWordFillers = new Set<string>();
  const quantityConnectors = new Set<string>();
  const unitAliasesForPortionMatch: Record<string, string[]> = {};
  const sizeAliasesForPortionMatch: Record<
    "small" | "medium" | "large" | "extra_large",
    string[]
  > = {
    small: [],
    medium: [],
    large: [],
    extra_large: [],
  };
  const mealTimePhrases: import("./types").MealTimePhraseRule[] = [];
  const repeatMealPhrases: import("./types").RepeatMealPhraseRule[] = [];
  const preparationCueRules: import("./types").PreparationCueRule[] = [];
  const addPrefixes: string[] = [];
  const removePrefixes: string[] = [];
  const sharedDishRules: import("./types").SharedDishBreakdownRule[] = [];
  const subPartRules: import("./types").SubPartBindingRule[] = [];
  const timeOfDayPhrases: import("./types").TimeOfDayPhraseRule[] = [];

  for (const pack of packs) {
    if (pack.digitMap) {
      Object.assign(digitMap, pack.digitMap);
    }
    if (pack.catalogAliases) {
      for (const [foodId, aliases] of Object.entries(pack.catalogAliases)) {
        const list = catalogAliases[foodId] ?? [];
        for (const alias of aliases) {
          if (!list.includes(alias)) list.push(alias);
        }
        catalogAliases[foodId] = list;
      }
    }
    pack.countableHints.forEach((h) => countableHints.add(h));
    pack.weightHints.forEach((h) => weightHints.add(h));
    Object.assign(wordQuantities, pack.wordQuantities);
    if (pack.multiplierSuffixes) {
      Object.assign(multiplierSuffixes, pack.multiplierSuffixes);
    }
    if (pack.compoundFractions) {
      compoundFractions.push(...pack.compoundFractions);
    }
    Object.assign(dualForms, pack.dualForms);
    Object.assign(unitKeywords, pack.unitKeywords);
    multiWordUnits.push(...pack.multiWordUnits);
    Object.assign(sizeModifiers, pack.sizeModifiers);
    conjunctionWords.push(...pack.conjunctionWords);
    correctionMarkers.push(...pack.correctionMarkers);
    negationMarkers.push(...pack.negationMarkers);
    wholeNegationPhrases.push(...pack.wholeNegationPhrases);
    pack.rangeConnectors.forEach((c) => rangeConnectors.add(c));
    pack.numberJoiners.forEach((c) => numberJoiners.add(c));
    multiWordFillers.push(...pack.multiWordFillers);
    pack.singleWordFillers.forEach((f) => singleWordFillers.add(f));
    pack.quantityConnectors.forEach((c) => quantityConnectors.add(c));
    for (const [unit, aliases] of Object.entries(pack.unitAliasesForPortionMatch)) {
      const list = unitAliasesForPortionMatch[unit] ?? [];
      for (const alias of aliases) {
        if (!list.includes(alias)) list.push(alias);
      }
      unitAliasesForPortionMatch[unit] = list;
    }
    for (const key of ["small", "medium", "large", "extra_large"] as const) {
      for (const alias of pack.sizeAliasesForPortionMatch[key]) {
        if (!sizeAliasesForPortionMatch[key].includes(alias)) {
          sizeAliasesForPortionMatch[key].push(alias);
        }
      }
    }
    if (pack.mealTimePhrases) {
      mealTimePhrases.push(...pack.mealTimePhrases);
    }
    if (pack.repeatMealPhrases) {
      repeatMealPhrases.push(...pack.repeatMealPhrases);
    }
    if (pack.preparationCueRules) {
      preparationCueRules.push(...pack.preparationCueRules);
    }
    if (pack.followUpCommands) {
      addPrefixes.push(...pack.followUpCommands.addPrefixes);
      removePrefixes.push(...pack.followUpCommands.removePrefixes);
    }
    if (pack.sharedDishRules) {
      sharedDishRules.push(...pack.sharedDishRules);
    }
    if (pack.subPartRules) {
      subPartRules.push(...pack.subPartRules);
    }
    if (pack.timeOfDayPhrases) {
      timeOfDayPhrases.push(...pack.timeOfDayPhrases);
    }
  }

  // Sort multi-word lists longest-first so specific phrases win before shorter prefixes
  multiWordUnits.sort((a, b) => b.phrase.length - a.phrase.length);
  compoundFractions.sort((a, b) => b.words.length - a.words.length);
  mealTimePhrases.sort((a, b) => b.phrase.length - a.phrase.length);
  repeatMealPhrases.sort((a, b) => b.phrase.length - a.phrase.length);
  timeOfDayPhrases.sort((a, b) => b.phrase.length - a.phrase.length);

  return {
    digitMap,
    catalogAliases,
    countableHints,
    weightHints,
    wordQuantities,
    multiplierSuffixes,
    compoundFractions,
    dualForms,
    unitKeywords,
    multiWordUnits,
    sizeModifiers,
    conjunctionWords: dedupeSortedLongestFirst(conjunctionWords),
    correctionMarkers: dedupeSortedLongestFirst(correctionMarkers),
    negationMarkers: dedupeSortedLongestFirst(negationMarkers),
    wholeNegationPhrases: dedupeSortedLongestFirst(wholeNegationPhrases),
    rangeConnectors,
    numberJoiners,
    multiWordFillers: dedupeSortedLongestFirst(multiWordFillers),
    singleWordFillers,
    quantityConnectors,
    unitAliasesForPortionMatch,
    sizeAliasesForPortionMatch,
    mealTimePhrases,
    repeatMealPhrases,
    preparationCueRules,
    followUpCommands: {
      addPrefixes: dedupeSortedLongestFirst(addPrefixes),
      removePrefixes: dedupeSortedLongestFirst(removePrefixes),
    },
    sharedDishRules,
    subPartRules,
    timeOfDayPhrases,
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
