import type {
  FoodVisualAssetKey,
  FoodVisualInput,
  PureFoodVisualResolution,
} from "./types";

type RawTermRule = {
  key: FoodVisualAssetKey;
  terms: readonly string[];
};

type CompiledTermRule = {
  key: FoodVisualAssetKey;
  latinRegex: RegExp | null;
  arabicTerms: readonly string[];
};

const ARABIC_DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;
const ARABIC_LETTER = /[\u0600-\u06FF]/;
const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g;

export const normalizeFoodVisualText = (value: string): string =>
  value
    .toLowerCase()
    .replace(ARABIC_DIACRITICS, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");

const compileTerms = (terms: readonly string[]): Pick<
  CompiledTermRule,
  "latinRegex" | "arabicTerms"
> => {
  const latin: string[] = [];
  const arabic: string[] = [];
  for (const term of terms) {
    const normalized = normalizeFoodVisualText(term);
    if (!normalized) continue;
    if (ARABIC_LETTER.test(normalized)) {
      arabic.push(normalized);
    } else {
      latin.push(normalized.replace(REGEX_SPECIAL, "\\$&"));
    }
  }
  return {
    latinRegex:
      latin.length > 0 ? new RegExp(`\\b(?:${latin.join("|")})\\b`) : null,
    arabicTerms: arabic,
  };
};

const compileRules = (
  rules: readonly RawTermRule[],
): readonly CompiledTermRule[] =>
  rules.map((rule) => ({ key: rule.key, ...compileTerms(rule.terms) }));

const CANONICAL_RULES: readonly CompiledTermRule[] = compileRules([
  { key: "dish_bread", terms: ["bread", "toast", "خبز", "توست"] },
  { key: "dish_apple", terms: ["apple", "apples", "تفاح", "تفاحة"] },
  { key: "dish_banana", terms: ["banana", "bananas", "موز", "موزة"] },
  { key: "dish_egg", terms: ["egg", "eggs", "بيض", "بيضة"] },
  { key: "dish_chicken", terms: ["chicken", "دجاج", "دجاجة"] },
  { key: "dish_rice", terms: ["rice", "أرز", "رز"] },
  { key: "dish_oats", terms: ["oats", "oat", "oatmeal", "شوفان"] },
  { key: "dish_milk", terms: ["milk", "حليب"] },
  {
    key: "dish_fish",
    terms: ["fish", "salmon", "tuna", "cod", "sardine", "سمك", "سلمون", "تونة"],
  },
  { key: "dish_beef", terms: ["beef", "steak", "لحم بقري", "ستيك"] },
]);

const EXACT_ID_KEYS: Readonly<Record<string, FoodVisualAssetKey>> = {
  "local-apple": "dish_apple",
  "local-banana": "dish_banana",
  "local-chicken": "dish_chicken",
  "local-brown-rice": "dish_rice",
  "local-egg": "dish_egg",
  "local-oats": "dish_oats",
  "usda-171688": "dish_apple",
  "usda-173944": "dish_banana",
  "usda-171477": "dish_chicken",
  "usda-169704": "dish_rice",
  "usda-173424": "dish_egg",
  "usda-173905": "dish_oats",
};

const CATEGORY_KEYS: Readonly<Record<number, FoodVisualAssetKey>> = {
  1: "cat_dairy",
  2: "cat_vegetables",
  4: "cat_fats_oils",
  5: "cat_meat_poultry",
  6: "cat_prepared_meals",
  7: "cat_meat_poultry",
  8: "cat_grains",
  9: "cat_fruits",
  10: "cat_meat_poultry",
  11: "cat_vegetables",
  12: "cat_legumes_nuts",
  13: "cat_meat_poultry",
  14: "cat_beverage",
  15: "cat_seafood",
  16: "cat_legumes_nuts",
  17: "cat_meat_poultry",
  18: "cat_bakery",
  19: "cat_snacks_sweets",
  20: "cat_grains",
  21: "cat_prepared_meals",
  22: "cat_prepared_meals",
  23: "cat_snacks_sweets",
  25: "cat_prepared_meals",
};

const PREPARATION_RULES: readonly CompiledTermRule[] = compileRules([
  {
    key: "cat_beverage",
    terms: [
      "juice", "nectar", "smoothie", "shake", "drink", "beverage", "soda",
      "coffee", "espresso", "latte", "tea", "عصير", "مشروب", "قهوة", "شاي",
    ],
  },
  {
    key: "cat_prepared_meals",
    terms: [
      "soup", "broth", "sauce", "gravy", "stew", "curry", "chowder", "chili",
      "pizza", "burger", "sandwich", "شوربة", "حساء", "صلصة", "مرق", "يخنة",
      "كاري", "بيتزا", "برجر", "ساندويتش",
    ],
  },
  {
    key: "cat_bakery",
    terms: [
      "pie", "cake", "cookie", "cookies", "muffin", "donut", "pastry",
      "croissant", "brownie", "pancake", "waffle", "كعكة", "كوكيز", "فطيرة",
      "دونات", "معجنات",
    ],
  },
  {
    key: "cat_snacks_sweets",
    terms: [
      "chips", "crisps", "candy", "chocolate", "popcorn", "cracker",
      "crackers", "ice cream", "شيبس", "حلوى", "شوكولاتة", "مقرمشات",
    ],
  },
  {
    key: "cat_vegetables",
    terms: ["salad", "سلطة"],
  },
]);

const MICRONUTRIENT_TERMS = compileTerms([
  "supplement", "supplements", "vitamin", "vitamins", "multivitamin",
  "mineral", "minerals", "probiotic", "probiotics", "capsule", "capsules",
  "tablet", "tablets", "مكمل", "مكملات", "فيتامين", "فيتامينات", "معادن",
  "بروبيوتيك", "كبسولة", "كبسولات", "حبوب",
]);

const PACKAGED_TERMS = compileTerms([
  "packaged", "package", "branded", "brand", "instant", "canned", "bottled",
  "boxed", "ready-to-eat", "ready to eat", "frozen meal", "meal replacement",
  "protein powder", "barcode", "pack", "معلب", "معلبة", "مغلف", "مغلفة",
  "جاهز", "جاهزة", "باركود", "عبوة", "علبة", "علامة تجارية",
]);

const matchesCompiledTerms = (
  normalized: string,
  compiled: Pick<CompiledTermRule, "latinRegex" | "arabicTerms">,
): boolean => {
  if (compiled.latinRegex?.test(normalized)) return true;
  if (compiled.arabicTerms.length === 0) return false;
  const padded = ` ${normalized} `;
  return compiled.arabicTerms.some((term) => padded.includes(` ${term} `));
};

const collectNormalizedNames = (input: FoodVisualInput): string[] => {
  const names = [input.name, input.name_en, input.name_ar, ...(input.aliases ?? [])]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .map(normalizeFoodVisualText)
    .filter(Boolean);
  return Array.from(new Set(names));
};

const resolveExact = (
  input: FoodVisualInput,
): PureFoodVisualResolution | null => {
  const image = typeof input.image === "string" ? input.image.trim() : "";
  if (image.length > 0 && !/^\s*javascript:/i.test(image)) {
    return { tier: "exact", key: null, imageUri: image, symbolic: false };
  }
  const idKey = input.id ? EXACT_ID_KEYS[input.id] : undefined;
  if (idKey) {
    return { tier: "exact", key: idKey, symbolic: false };
  }
  return null;
};

const findMatchingRuleKey = (
  names: readonly string[],
  rules: readonly CompiledTermRule[],
): FoodVisualAssetKey | null => {
  for (const name of names) {
    const match = rules.find((rule) => matchesCompiledTerms(name, rule));
    if (match) return match.key;
  }
  return null;
};

const matchesAnyTerm = (
  names: readonly string[],
  terms: Pick<CompiledTermRule, "latinRegex" | "arabicTerms">,
): boolean => names.some((name) => matchesCompiledTerms(name, terms));

const resolveCategoryId = (categoryId: unknown): FoodVisualAssetKey | null => {
  const numeric = typeof categoryId === "number" ? categoryId : Number(categoryId);
  if (!Number.isFinite(numeric)) return null;
  return CATEGORY_KEYS[numeric] ?? null;
};

const isPackagedInput = (
  input: FoodVisualInput,
  names: readonly string[],
): boolean => {
  if (Number(input.categoryId) === 26) return true;
  return matchesAnyTerm(names, PACKAGED_TERMS);
};

const blocksCanonicalMatch = (
  preparation: FoodVisualAssetKey | null,
  isMicronutrient: boolean,
  isPackaged: boolean,
): boolean => {
  if (preparation) return true;
  if (isMicronutrient) return true;
  return isPackaged;
};

const resolveCanonicalTier = (
  names: readonly string[],
  blocked: boolean,
): PureFoodVisualResolution | null => {
  if (blocked) return null;
  const key = findMatchingRuleKey(names, CANONICAL_RULES);
  if (!key) return null;
  return { tier: "canonical", key, symbolic: false };
};

const resolveCategoryTier = (
  input: FoodVisualInput,
  preparation: FoodVisualAssetKey | null,
  isMicronutrient: boolean,
  isPackaged: boolean,
): PureFoodVisualResolution | null => {
  if (isMicronutrient) return null;
  if (isPackaged) return null;
  const key = preparation ?? resolveCategoryId(input.categoryId);
  if (!key) return null;
  return { tier: "category", key, symbolic: false };
};

const resolveSymbolicTier = (
  isMicronutrient: boolean,
  isPackaged: boolean,
): PureFoodVisualResolution => {
  if (isMicronutrient) {
    return {
      tier: "micronutrient",
      key: "badge_micronutrient",
      symbolic: true,
    };
  }
  if (isPackaged) {
    return { tier: "packaged", key: "indicator_packaged", symbolic: true };
  }
  return { tier: "fallback", key: null, symbolic: true };
};

export const resolvePureFoodVisual = (
  input: FoodVisualInput,
): PureFoodVisualResolution => {
  const exact = resolveExact(input);
  if (exact) return exact;

  const names = collectNormalizedNames(input);
  const isMicronutrient = matchesAnyTerm(names, MICRONUTRIENT_TERMS);
  const isPackaged = isPackagedInput(input, names);
  const preparation = findMatchingRuleKey(names, PREPARATION_RULES);
  const canonical = resolveCanonicalTier(
    names,
    blocksCanonicalMatch(preparation, isMicronutrient, isPackaged),
  );
  if (canonical) return canonical;

  const category = resolveCategoryTier(
    input,
    preparation,
    isMicronutrient,
    isPackaged,
  );
  if (category) return category;
  return resolveSymbolicTier(isMicronutrient, isPackaged);
};
