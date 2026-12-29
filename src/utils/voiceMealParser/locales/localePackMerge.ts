import type {
  CompoundFractionRule,
  DualFormEntry,
  FollowUpCommandMarkers,
  MealTimePhraseRule,
  MultiWordUnitEntry,
  PreparationCueRule,
  RepeatMealPhraseRule,
  SharedDishBreakdownRule,
  SizeModifierEntry,
  SubPartBindingRule,
  TimeOfDayPhraseRule,
  UnitLexiconEntry,
  VoiceLocalePack,
} from "./types";

export interface VoiceLocaleAccumulator {
  digitMap: Record<string, string>;
  catalogAliases: Record<string, string[]>;
  countableHints: Set<string>;
  weightHints: Set<string>;
  wordQuantities: Record<string, number>;
  multiplierSuffixes: Record<string, number>;
  compoundFractions: CompoundFractionRule[];
  dualForms: Record<string, DualFormEntry>;
  unitKeywords: Record<string, UnitLexiconEntry>;
  multiWordUnits: MultiWordUnitEntry[];
  sizeModifiers: Record<string, SizeModifierEntry>;
  conjunctionWords: string[];
  correctionMarkers: string[];
  negationMarkers: string[];
  wholeNegationPhrases: string[];
  rangeConnectors: Set<string>;
  numberJoiners: Set<string>;
  multiWordFillers: string[];
  singleWordFillers: Set<string>;
  quantityConnectors: Set<string>;
  unitAliasesForPortionMatch: Record<string, string[]>;
  sizeAliasesForPortionMatch: Record<
    "small" | "medium" | "large" | "extra_large",
    string[]
  >;
  mealTimePhrases: MealTimePhraseRule[];
  repeatMealPhrases: RepeatMealPhraseRule[];
  preparationCueRules: PreparationCueRule[];
  addPrefixes: string[];
  removePrefixes: string[];
  sharedDishRules: SharedDishBreakdownRule[];
  subPartRules: SubPartBindingRule[];
  timeOfDayPhrases: TimeOfDayPhraseRule[];
  followUpCommands?: FollowUpCommandMarkers;
}

export const createVoiceLocaleAccumulator = (): VoiceLocaleAccumulator => ({
  digitMap: {},
  catalogAliases: {},
  countableHints: new Set(),
  weightHints: new Set(),
  wordQuantities: {},
  multiplierSuffixes: {},
  compoundFractions: [],
  dualForms: {},
  unitKeywords: {},
  multiWordUnits: [],
  sizeModifiers: {},
  conjunctionWords: [],
  correctionMarkers: [],
  negationMarkers: [],
  wholeNegationPhrases: [],
  rangeConnectors: new Set(),
  numberJoiners: new Set(),
  multiWordFillers: [],
  singleWordFillers: new Set(),
  quantityConnectors: new Set(),
  unitAliasesForPortionMatch: {},
  sizeAliasesForPortionMatch: { small: [], medium: [], large: [], extra_large: [] },
  mealTimePhrases: [],
  repeatMealPhrases: [],
  preparationCueRules: [],
  addPrefixes: [],
  removePrefixes: [],
  sharedDishRules: [],
  subPartRules: [],
  timeOfDayPhrases: [],
});

const assignIfPresent = <T extends object>(target: T, source: Partial<T> | undefined): void => {
  if (source) Object.assign(target, source);
};

const pushIfPresent = <T>(target: T[], source: readonly T[] | undefined): void => {
  if (source) target.push(...source);
};

const addAllToSet = <T>(target: Set<T>, values: readonly T[]): void => {
  values.forEach((value) => target.add(value));
};

const appendUniqueAliases = (
  target: Record<string, string[]>,
  source: Readonly<Record<string, readonly string[]>> | undefined,
): void => {
  if (!source) return;
  for (const [key, aliases] of Object.entries(source)) {
    const list = target[key] ?? [];
    for (const alias of aliases) {
      if (!list.includes(alias)) list.push(alias);
    }
    target[key] = list;
  }
};

const mergeCoreLexicon = (acc: VoiceLocaleAccumulator, pack: VoiceLocalePack): void => {
  assignIfPresent(acc.digitMap, pack.digitMap);
  appendUniqueAliases(acc.catalogAliases, pack.catalogAliases);
  addAllToSet(acc.countableHints, pack.countableHints);
  addAllToSet(acc.weightHints, pack.weightHints);
  assignIfPresent(acc.wordQuantities, pack.wordQuantities);
  assignIfPresent(acc.multiplierSuffixes, pack.multiplierSuffixes);
  pushIfPresent(acc.compoundFractions, pack.compoundFractions);
  assignIfPresent(acc.dualForms, pack.dualForms);
  assignIfPresent(acc.unitKeywords, pack.unitKeywords);
  pushIfPresent(acc.multiWordUnits, pack.multiWordUnits);
  assignIfPresent(acc.sizeModifiers, pack.sizeModifiers);
};

const mergeWordLists = (acc: VoiceLocaleAccumulator, pack: VoiceLocalePack): void => {
  pushIfPresent(acc.conjunctionWords, pack.conjunctionWords);
  pushIfPresent(acc.correctionMarkers, pack.correctionMarkers);
  pushIfPresent(acc.negationMarkers, pack.negationMarkers);
  pushIfPresent(acc.wholeNegationPhrases, pack.wholeNegationPhrases);
  addAllToSet(acc.rangeConnectors, pack.rangeConnectors);
  addAllToSet(acc.numberJoiners, pack.numberJoiners);
  pushIfPresent(acc.multiWordFillers, pack.multiWordFillers);
  addAllToSet(acc.singleWordFillers, pack.singleWordFillers);
  addAllToSet(acc.quantityConnectors, pack.quantityConnectors);
};

const mergePortionAliases = (acc: VoiceLocaleAccumulator, pack: VoiceLocalePack): void => {
  appendUniqueAliases(acc.unitAliasesForPortionMatch, pack.unitAliasesForPortionMatch);
  for (const key of ["small", "medium", "large", "extra_large"] as const) {
    for (const alias of pack.sizeAliasesForPortionMatch[key]) {
      if (!acc.sizeAliasesForPortionMatch[key].includes(alias)) {
        acc.sizeAliasesForPortionMatch[key].push(alias);
      }
    }
  }
};

const mergeOptionalRules = (acc: VoiceLocaleAccumulator, pack: VoiceLocalePack): void => {
  pushIfPresent(acc.mealTimePhrases, pack.mealTimePhrases);
  pushIfPresent(acc.repeatMealPhrases, pack.repeatMealPhrases);
  pushIfPresent(acc.preparationCueRules, pack.preparationCueRules);
  if (pack.followUpCommands) {
    pushIfPresent(acc.addPrefixes, pack.followUpCommands.addPrefixes);
    pushIfPresent(acc.removePrefixes, pack.followUpCommands.removePrefixes);
  }
  pushIfPresent(acc.sharedDishRules, pack.sharedDishRules);
  pushIfPresent(acc.subPartRules, pack.subPartRules);
  pushIfPresent(acc.timeOfDayPhrases, pack.timeOfDayPhrases);
};

export const mergePackIntoAccumulator = (
  acc: VoiceLocaleAccumulator,
  pack: VoiceLocalePack,
): void => {
  mergeCoreLexicon(acc, pack);
  mergeWordLists(acc, pack);
  mergePortionAliases(acc, pack);
  mergeOptionalRules(acc, pack);
};
