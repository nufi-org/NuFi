import {
  DEFAULT_UNIT_QUICK_OPTIONS,
  mergeVoiceLocalePacks,
} from "../locales/registry";

const DEFAULT_LEXICON = mergeVoiceLocalePacks();

export const CATALOG_ALIASES = DEFAULT_LEXICON.catalogAliases;

export const WEIGHT_DEFAULT_IDS: ReadonlySet<string> = new Set([
  "local-chicken",
  "local-brown-rice",
  "local-oats",
]);

export const COUNTABLE_HINT_TOKENS = DEFAULT_LEXICON.countableHints;
export const WEIGHT_HINT_TOKENS = DEFAULT_LEXICON.weightHints;
export const WORD_QUANTITIES = DEFAULT_LEXICON.wordQuantities;
export const MULTIPLIER_SUFFIXES = DEFAULT_LEXICON.multiplierSuffixes;
export const COMPOUND_FRACTIONS = DEFAULT_LEXICON.compoundFractions;
export const DUAL_FORMS = DEFAULT_LEXICON.dualForms;
export const UNIT_KEYWORDS = DEFAULT_LEXICON.unitKeywords;
export const MULTI_WORD_UNITS = DEFAULT_LEXICON.multiWordUnits;
export const UNIT_QUICK_OPTIONS = DEFAULT_UNIT_QUICK_OPTIONS;
export const SIZE_MODIFIERS = DEFAULT_LEXICON.sizeModifiers;
export const MULTI_WORD_FILLERS = DEFAULT_LEXICON.multiWordFillers;
export const SINGLE_WORD_FILLERS = DEFAULT_LEXICON.singleWordFillers;
export const RANGE_CONNECTORS = DEFAULT_LEXICON.rangeConnectors;
export const NUMBER_JOINERS = DEFAULT_LEXICON.numberJoiners;
export const QUANTITY_CONNECTORS = DEFAULT_LEXICON.quantityConnectors;
export const NEGATION_MARKERS = DEFAULT_LEXICON.negationMarkers;
export const WHOLE_NEGATION_PHRASES = DEFAULT_LEXICON.wholeNegationPhrases;
export const UNIT_ALIASES_FOR_PORTION_MATCH =
  DEFAULT_LEXICON.unitAliasesForPortionMatch;
export const SIZE_ALIASES_FOR_PORTION_MATCH =
  DEFAULT_LEXICON.sizeAliasesForPortionMatch;
export const DIGIT_MAP = DEFAULT_LEXICON.digitMap;
export const MEAL_TIME_PHRASES = DEFAULT_LEXICON.mealTimePhrases;
export const REPEAT_MEAL_PHRASES = DEFAULT_LEXICON.repeatMealPhrases;
export const PREPARATION_CUE_RULES = DEFAULT_LEXICON.preparationCueRules;
export const FOLLOW_UP_COMMANDS = DEFAULT_LEXICON.followUpCommands;
export const SHARED_DISH_RULES = DEFAULT_LEXICON.sharedDishRules;
export const SUB_PART_RULES = DEFAULT_LEXICON.subPartRules;
export const TIME_OF_DAY_PHRASES = DEFAULT_LEXICON.timeOfDayPhrases;
