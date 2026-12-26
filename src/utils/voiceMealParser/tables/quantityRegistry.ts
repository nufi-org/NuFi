import type { VoiceMealUnit } from "../schemas/contracts";

export const OUNCE_TO_GRAMS = 28.3495;

export const MASS_PLURAL_AR_EXCEPTIONS: ReadonlySet<string> = new Set([
  "مكسرات",
  "خضروات",
  "خضراوات",
  "سعرات",
  "بروتينات",
  "كربوهيدرات",
  "دهون",
  "معادن",
  "فيتامينات",
  "مشروبات",
  "حلويات",
  "مخبوزات",
  "مقبلات",
  "سلطات",
  "بطاطس",
  "مكرونات",
  "شوفانات",
]);

export const MASS_PLURAL_EN_EXCEPTIONS: ReadonlySet<string> = new Set([
  "oats",
  "fries",
  "beans",
  "lentils",
  "peas",
  "greens",
  "herbs",
  "spices",
  "noodles",
  "spaghetti",
  "chips",
  "crisps",
  "nachos",
  "nuts",
  "raisins",
  "grits",
]);

export const MEASUREMENT_TYPE_TO_VOICE_UNIT: Readonly<
  Record<string, VoiceMealUnit>
> = {
  gram: "gram",
  g: "gram",
  cup: "cup",
  ml: "milliliter",
  milliliter: "milliliter",
  ounce: "ounce",
  oz: "ounce",
  slice: "slice",
  piece: "piece",
  plate: "plate",
  bowl: "bowl",
  tablespoon: "tablespoon",
  tbsp: "tablespoon",
  teaspoon: "teaspoon",
  tsp: "teaspoon",
  scoop: "scoop",
  bottle: "bottle",
  can: "can",
  pack: "pack",
  serving: "serving",
  portion: "serving",
};

export const GENERIC_NON_PIECE_PREP_REGEX =
  /\b(fl oz|chopped|sliced|mashed|crushed|cubed|diced|pureed|grated|shredded|minced)\b|مقطع|مهروس/i;

export const GENERIC_SINGLE_PIECE_UNIT_REGEX =
  /\b(whole|piece|each|unit|serving|fruit|vegetable|link|patty|fillet|breast|thigh|pod|clove|berry|nut|bar|cookie|biscuit|muffin|roll|bun|tortilla|pita|wrap|scoop|capsule|tablet|item)\b/i;

export const NON_PIECE_UNITS: readonly VoiceMealUnit[] = [
  "cup",
  "tablespoon",
  "teaspoon",
  "milliliter",
];

export const PIECE_SIZE_TIERS = ["small", "medium", "large", "extra_large"] as const;
