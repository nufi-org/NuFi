import type { VoiceMealUnit, VoiceTimeOfDayPeriod } from "../schemas/contracts";

export interface UnitLexiconEntry {
  readonly unit: VoiceMealUnit;
  readonly factor?: number;
}

export interface MultiWordUnitEntry {
  readonly phrase: string;
  readonly unit: VoiceMealUnit;
  readonly factor?: number;
  readonly portionHint?: string;
}

export interface DualFormEntry {
  readonly singular: string;
  readonly unit: VoiceMealUnit;
  readonly quantity?: number;
  readonly portionHint?: string;
}

export interface SizeModifierEntry {
  readonly quantity: number;
  readonly unit: VoiceMealUnit;
  readonly sizeTag: "small" | "medium" | "large" | "extra_large";
}

export interface CompoundFractionRule {
  readonly words: readonly string[];
  readonly delta: number;
  readonly mode?: "add" | "subtract";
}

export type VoiceDetectedMealSlot =
  | "breakfast"
  | "lunch"
  | "dinner"
  | "snack"
  | "quick_meal"
  | "pre_workout"
  | "post_workout"
  | "drink";

export interface MealTimePhraseRule {
  readonly phrase: string;
  readonly mealTime: VoiceDetectedMealSlot;
}

export interface RepeatMealPhraseRule {
  readonly phrase: string;
  readonly scope: "yesterday" | "usual";
  readonly mealTime?: VoiceDetectedMealSlot;
}

export interface PreparationCueRule {
  readonly id: string;
  readonly triggers: readonly string[];
  readonly companionQuery: string;
  readonly labelKey: string;
  readonly defaultQuantity: number;
  readonly defaultUnit: VoiceMealUnit;
  readonly blockedIfMentioned: readonly string[];
}

export interface FollowUpCommandMarkers {
  readonly addPrefixes: readonly string[];
  readonly removePrefixes: readonly string[];
}

export interface SharedDishBreakdownRule {
  readonly dishAliases: readonly string[];
  readonly components: readonly {
    readonly query: string;
    readonly defaultGrams: number;
  }[];
}

export interface SubPartBindingRule {
  readonly key: string;
  readonly tokens: readonly string[];
  readonly explicitPhrases: readonly string[];
  readonly parentIds: readonly string[];
  readonly targetId: string;
  readonly defaultUnit: VoiceMealUnit;
}

export interface TimeOfDayPhraseRule {
  readonly phrase: string;
  readonly period: VoiceTimeOfDayPeriod;
}

export interface VoiceLocalePack {
  readonly code: string;
  readonly digitMap?: Readonly<Record<string, string>>;
  readonly catalogAliases?: Readonly<Record<string, readonly string[]>>;
  readonly countableHints: readonly string[];
  readonly weightHints: readonly string[];
  readonly wordQuantities: Readonly<Record<string, number>>;
  readonly multiplierSuffixes?: Readonly<Record<string, number>>;
  readonly compoundFractions?: readonly CompoundFractionRule[];
  readonly dualForms: Readonly<Record<string, DualFormEntry>>;
  readonly unitKeywords: Readonly<Record<string, UnitLexiconEntry>>;
  readonly multiWordUnits: readonly MultiWordUnitEntry[];
  readonly sizeModifiers: Readonly<Record<string, SizeModifierEntry>>;
  readonly conjunctionWords: readonly string[];
  readonly correctionMarkers: readonly string[];
  readonly negationMarkers: readonly string[];
  readonly wholeNegationPhrases: readonly string[];
  readonly rangeConnectors: readonly string[];
  readonly numberJoiners: readonly string[];
  readonly multiWordFillers: readonly string[];
  readonly singleWordFillers: readonly string[];
  readonly quantityConnectors: readonly string[];
  readonly unitAliasesForPortionMatch: Readonly<Record<string, readonly string[]>>;
  readonly sizeAliasesForPortionMatch: Readonly<
    Record<"small" | "medium" | "large" | "extra_large", readonly string[]>
  >;
  readonly mealTimePhrases?: readonly MealTimePhraseRule[];
  readonly repeatMealPhrases?: readonly RepeatMealPhraseRule[];
  readonly preparationCueRules?: readonly PreparationCueRule[];
  readonly followUpCommands?: FollowUpCommandMarkers;
  readonly sharedDishRules?: readonly SharedDishBreakdownRule[];
  readonly subPartRules?: readonly SubPartBindingRule[];
  readonly timeOfDayPhrases?: readonly TimeOfDayPhraseRule[];
}
