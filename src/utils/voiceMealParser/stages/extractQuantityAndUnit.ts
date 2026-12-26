import type { FoodItem, FoodMeasurement } from "../../voiceMatcher";
import type {
  ExtractedQuantity,
  VoiceMealUnit,
  VoiceParsedItem,
} from "../schemas/contracts";
import {
  COMPOUND_FRACTIONS,
  COUNTABLE_HINT_TOKENS,
  DUAL_FORMS,
  MULTIPLIER_SUFFIXES,
  MULTI_WORD_UNITS,
  QUANTITY_CONNECTORS,
  RANGE_CONNECTORS,
  SIZE_ALIASES_FOR_PORTION_MATCH,
  SIZE_MODIFIERS,
  UNIT_ALIASES_FOR_PORTION_MATCH,
  UNIT_KEYWORDS,
  UNIT_QUICK_OPTIONS,
  WEIGHT_DEFAULT_IDS,
  WEIGHT_HINT_TOKENS,
  WORD_QUANTITIES,
} from "../tables/lexicons";
import {
  COMPACT_RANGE_REGEX,
  COMPACT_UNIT_REGEX,
  SLASH_FRACTION_REGEX,
  UNSIGNED_DECIMAL_REGEX,
} from "../tables/normalizationRules";
import { convertDigits, normalizeForMatch } from "./normalizeAndSegment";

const OUNCE_TO_GRAMS = 28.3495;

export const getQuickOptionsForUnit = (unit: VoiceMealUnit): number[] => [
  ...(UNIT_QUICK_OPTIONS[unit] ?? UNIT_QUICK_OPTIONS.serving),
];

export const computeVoiceItemMultiplier = (
  item: Pick<VoiceParsedItem, "quantity" | "unit" | "matched_portion">,
): number => {
  const safeQty =
    Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 1;

  // If bound to a real database measurement/portion (gram weight per 1 unit),
  // compute exact per-100g multiplier matching the rest of the app!
  const portionGrams = item.matched_portion?.unit;
  if (
    item.matched_portion &&
    typeof portionGrams === "number" &&
    Number.isFinite(portionGrams) &&
    portionGrams > 0
  ) {
    return (safeQty * portionGrams) / 100;
  }

  if (item.unit === "gram" || item.unit === "milliliter") {
    return safeQty / 100;
  }
  if (item.unit === "ounce") {
    return (safeQty * OUNCE_TO_GRAMS) / 100;
  }
  return safeQty;
};

const parseSlashFraction = (token: string): number | null => {
  const match = token.match(SLASH_FRACTION_REGEX);
  if (!match) return null;
  const num = Number(match[1]);
  const den = Number(match[2]);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0 || num <= 0) {
    return null;
  }
  return Number((num / den).toFixed(3));
};

const parseCompactRange = (
  token: string,
): { min: number; max: number; mid: number } | null => {
  const match = token.match(COMPACT_RANGE_REGEX);
  if (!match) return null;
  const a = Number(match[1]);
  const b = Number(match[2]);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b <= 0) {
    return null;
  }
  const min = Math.min(a, b);
  const max = Math.max(a, b);
  return { min, max, mid: Number(((min + max) / 2).toFixed(2)) };
};

export const parseNumericToken = (token: string): number | null => {
  const clean = convertDigits(token).trim();
  const compactGram = clean.match(COMPACT_UNIT_REGEX);
  if (compactGram) {
    return Number(compactGram[1]);
  }
  const range = parseCompactRange(clean);
  if (range) {
    return range.mid;
  }
  const frac = parseSlashFraction(clean);
  if (frac !== null) {
    return frac;
  }
  if (UNSIGNED_DECIMAL_REGEX.test(clean)) {
    const num = Number(clean);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  return clean in WORD_QUANTITIES ? WORD_QUANTITIES[clean] : null;
};

export const parseCompactUnit = (
  token: string,
): { quantity: number; unit: VoiceMealUnit; rawUnitToken?: string } | null => {
  const match = convertDigits(token).trim().match(COMPACT_UNIT_REGEX);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const rawUnit = match[2].toLocaleLowerCase();
  const unitInfo = UNIT_KEYWORDS[rawUnit];
  if (!unitInfo) return null;
  return {
    quantity: num * (unitInfo.factor ?? 1),
    unit: unitInfo.unit,
    rawUnitToken: rawUnit,
  };
};

const MASS_PLURAL_AR_EXCEPTIONS: ReadonlySet<string> = new Set([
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

const MASS_PLURAL_EN_EXCEPTIONS: ReadonlySet<string> = new Set([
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

export const isPluralCountableToken = (rawToken: string): boolean => {
  const token = normalizeForMatch(rawToken);
  if (!token || token.length < 3) return false;
  if (
    WEIGHT_HINT_TOKENS.has(token) ||
    token in UNIT_KEYWORDS ||
    token in SIZE_MODIFIERS ||
    MASS_PLURAL_AR_EXCEPTIONS.has(token) ||
    MASS_PLURAL_EN_EXCEPTIONS.has(token)
  ) {
    return false;
  }

  // Explicit countable tokens that happen to be plural
  if (COUNTABLE_HINT_TOKENS.has(token) && (token.endsWith("ات") || token.endsWith("s"))) {
    return true;
  }

  // Arabic sound feminine plurals ("تفاحات", "كمثريات", "خوخات", "برتقالات")
  if (/[\u0600-\u06FF]/.test(token)) {
    if (token.length >= 5 && token.endsWith("ات")) {
      const bareStem = token.slice(0, -2);
      const femStem = `${bareStem}ه`;
      const femStemTa = `${bareStem}ة`;
      if (WEIGHT_HINT_TOKENS.has(bareStem) || WEIGHT_HINT_TOKENS.has(femStem)) {
        return false;
      }
      if (
        COUNTABLE_HINT_TOKENS.has(bareStem) ||
        COUNTABLE_HINT_TOKENS.has(femStem) ||
        COUNTABLE_HINT_TOKENS.has(femStemTa)
      ) {
        return true;
      }
      return true;
    }
    return false;
  }

  // English countable plurals ("apples", "figs", "peaches", "berries", "eggs")
  if (token.length >= 4 && token.endsWith("ies")) {
    const singular = `${token.slice(0, -3)}y`;
    return !WEIGHT_HINT_TOKENS.has(singular);
  }
  if (token.length >= 4 && token.endsWith("es") && !token.endsWith("ss")) {
    const singularEs = token.slice(0, -2);
    const singularS = token.slice(0, -1);
    return !WEIGHT_HINT_TOKENS.has(singularEs) && !WEIGHT_HINT_TOKENS.has(singularS);
  }
  if (
    token.length >= 4 &&
    token.endsWith("s") &&
    !token.endsWith("ss") &&
    !token.endsWith("us") &&
    !token.endsWith("is")
  ) {
    const singular = token.slice(0, -1);
    return !WEIGHT_HINT_TOKENS.has(singular);
  }

  return false;
};

export const inferDefaultUnit = (
  food: FoodItem | null,
  rawName: string,
  extracted?: Pick<
    ExtractedQuantity,
    "hasExplicitUnit" | "isSizeModifier" | "unit" | "usedNumberWord" | "hasFraction" | "hasPluralToken"
  >,
): VoiceMealUnit => {
  if (extracted?.hasExplicitUnit || extracted?.isSizeModifier) {
    return extracted.unit;
  }

  if (food && WEIGHT_DEFAULT_IDS.has(food.id)) {
    return "gram";
  }

  const tokens = rawName.split(/\s+/).filter(Boolean);
  if (tokens.some((t) => WEIGHT_HINT_TOKENS.has(t))) {
    return "gram";
  }

  // Deterministic countable precedence BEFORE any gram fallback:
  // explicit countable item, plural countable noun, spoken number word, or fraction.
  if (
    tokens.some((t) => COUNTABLE_HINT_TOKENS.has(t) || isPluralCountableToken(t)) ||
    extracted?.usedNumberWord ||
    extracted?.hasFraction ||
    extracted?.hasPluralToken
  ) {
    return "piece";
  }

  // Real database portion fallback before falling back to raw 100g
  if (food?.measurements && food.measurements.length > 0) {
    if (selectDefaultPiecePortion(food.measurements)) {
      return "piece";
    }
    const servingPortion = selectDefaultServingPortion(food.measurements);
    if (servingPortion) {
      return mapMeasurementTypeToVoiceUnit(servingPortion.type);
    }
  }

  return food ? "gram" : "piece";
};

const MEASUREMENT_TYPE_TO_VOICE_UNIT: Readonly<Record<string, VoiceMealUnit>> = {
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

export const mapMeasurementTypeToVoiceUnit = (
  measurementType?: string,
): VoiceMealUnit => {
  if (!measurementType) return "serving";
  return (
    MEASUREMENT_TYPE_TO_VOICE_UNIT[measurementType.toLowerCase()] ?? "serving"
  );
};

const scoreMeasurementMatch = (
  measurement: FoodMeasurement,
  extracted: ExtractedQuantity,
): number => {
  if (!Number.isFinite(measurement.unit) || measurement.unit <= 0) return 0;

  const isGeneric100 =
    measurement.id === "default-100g" ||
    measurement.id === "serving-100" ||
    Math.abs(measurement.unit - 100) < 0.01;
  const isGeneric1g =
    measurement.id === "default-1g" ||
    measurement.id === "gram-1" ||
    (measurement.type === "gram" && Math.abs(measurement.unit - 1) < 0.01);

  if (extracted.unit === "gram" && isGeneric1g) return 100;
  if (extracted.unit === "gram" && !extracted.isSizeModifier) return 0;

  const combinedText = normalizeForMatch(
    `${measurement.type} ${measurement.description_en ?? ""} ${measurement.description_ar ?? ""} ${measurement.description ?? ""}`,
  );
  let score = 0;

  if (extracted.portionHint) {
    const hintNorm = normalizeForMatch(extracted.portionHint);
    if (hintNorm && combinedText.includes(hintNorm)) {
      score += 65;
    }
  }

  if (extracted.rawUnitToken) {
    const rawNorm = normalizeForMatch(extracted.rawUnitToken);
    if (rawNorm && rawNorm.length >= 2 && combinedText.includes(rawNorm)) {
      score += 55;
    }
  }

  const unitAliases = UNIT_ALIASES_FOR_PORTION_MATCH[extracted.unit] ?? [];
  if (
    extracted.hasExplicitUnit &&
    unitAliases.some((alias) => combinedText.includes(normalizeForMatch(alias)))
  ) {
    score += 45;
  }

  if (
    extracted.hasExplicitUnit &&
    MEASUREMENT_TYPE_TO_VOICE_UNIT[measurement.type.toLowerCase()] ===
      extracted.unit
  ) {
    score += 30;
  }

  if (extracted.sizeTag) {
    const sizeAliases = SIZE_ALIASES_FOR_PORTION_MATCH[extracted.sizeTag] ?? [];
    if (sizeAliases.some((alias) => combinedText.includes(normalizeForMatch(alias)))) {
      score += 50;
    }
  }

  // Prefer specific household measurements over generic 100g fallback when scores tie
  if (score > 0 && !isGeneric100 && !isGeneric1g) {
    score += 5;
  }
  return score;
};

const GENERIC_NON_PIECE_PREP_REGEX =
  /\b(fl oz|chopped|sliced|mashed|crushed|cubed|diced|pureed|grated|shredded|minced)\b|مقطع|مهروس/i;

const GENERIC_SINGLE_PIECE_UNIT_REGEX =
  /\b(whole|piece|each|unit|serving|fruit|vegetable|link|patty|fillet|breast|thigh|pod|clove|berry|nut|bar|cookie|biscuit|muffin|roll|bun|tortilla|pita|wrap|scoop|capsule|tablet|item)\b/i;

const hasAliasPhrase = (
  normalizedDesc: string,
  aliases: readonly string[] | undefined,
): boolean => {
  if (!aliases || aliases.length === 0 || !normalizedDesc) return false;
  const padded = ` ${normalizedDesc} `;
  return aliases.some((alias) => {
    const norm = normalizeForMatch(alias);
    return norm.length > 0 && padded.includes(` ${norm} `);
  });
};

const isNonPieceDescription = (normalizedDesc: string): boolean => {
  if (GENERIC_NON_PIECE_PREP_REGEX.test(normalizedDesc)) return true;
  const nonPieceUnits: readonly VoiceMealUnit[] = [
    "cup",
    "tablespoon",
    "teaspoon",
    "milliliter",
  ];
  return nonPieceUnits.some((unit) =>
    hasAliasPhrase(normalizedDesc, UNIT_ALIASES_FOR_PORTION_MATCH[unit]),
  );
};

const isSinglePieceDescription = (normalizedDesc: string): boolean => {
  if (GENERIC_SINGLE_PIECE_UNIT_REGEX.test(normalizedDesc)) return true;
  if (hasAliasPhrase(normalizedDesc, UNIT_ALIASES_FOR_PORTION_MATCH.piece)) {
    return true;
  }
  return (["small", "medium", "large", "extra_large"] as const).some((tier) =>
    hasAliasPhrase(normalizedDesc, SIZE_ALIASES_FOR_PORTION_MATCH[tier]),
  );
};

const selectDefaultPiecePortion = (
  measurements: readonly FoodMeasurement[],
): FoodMeasurement | null => {
  let best: { measurement: FoodMeasurement; score: number } | null = null;
  for (const m of measurements) {
    if (!Number.isFinite(m.unit) || m.unit <= 0) continue;
    const isGeneric100 =
      m.id === "default-100g" ||
      m.id === "serving-100" ||
      (m.type === "serving" && Math.abs(m.unit - 100) < 0.01);
    const isGeneric1g =
      m.id === "default-1g" ||
      m.id === "gram-1" ||
      (m.type === "gram" && Math.abs(m.unit - 1) < 0.01);
    if (isGeneric100 || isGeneric1g) continue;

    const rawDesc = `${m.description_en ?? ""} ${m.description_ar ?? ""} ${m.description ?? ""}`;
    const normDesc = normalizeForMatch(rawDesc);
    if (isNonPieceDescription(normDesc)) continue;
    const mappedType = MEASUREMENT_TYPE_TO_VOICE_UNIT[m.type.toLowerCase()];
    if (
      mappedType === "cup" ||
      mappedType === "tablespoon" ||
      mappedType === "teaspoon" ||
      mappedType === "milliliter" ||
      mappedType === "gram"
    ) {
      continue;
    }

    let score = 0;
    if (mappedType === "piece") score += 40;
    if (isSinglePieceDescription(normDesc)) score += 25;
    if (hasAliasPhrase(normDesc, SIZE_ALIASES_FOR_PORTION_MATCH.medium)) score += 15;
    else if (hasAliasPhrase(normDesc, SIZE_ALIASES_FOR_PORTION_MATCH.large)) score += 10;
    if (/^\s*1\b/.test(rawDesc)) score += 5;

    if (score >= 25 && (!best || score > best.score)) {
      best = { measurement: m, score };
    }
  }
  return best?.measurement ?? null;
};

const selectDefaultServingPortion = (
  measurements: readonly FoodMeasurement[],
): FoodMeasurement | null => {
  for (const m of measurements) {
    if (!Number.isFinite(m.unit) || m.unit <= 0) continue;
    const isGeneric100 =
      m.id === "default-100g" ||
      m.id === "serving-100" ||
      (m.type === "serving" && Math.abs(m.unit - 100) < 0.01);
    const isGeneric1g =
      m.id === "default-1g" ||
      m.id === "gram-1" ||
      (m.type === "gram" && Math.abs(m.unit - 1) < 0.01);
    if (isGeneric100 || isGeneric1g) continue;
    const mapped = MEASUREMENT_TYPE_TO_VOICE_UNIT[m.type.toLowerCase()];
    if (mapped && mapped !== "gram") {
      return m;
    }
  }
  return null;
};

/**
 * Matches an extracted voice unit/size against the REAL measurements stored
 * on the food item in the app database (USDA / local catalog / addons).
 */
export const matchFoodPortion = (
  food: FoodItem | null,
  extracted: ExtractedQuantity,
  inferredUnit?: VoiceMealUnit,
): { portion: FoodMeasurement | null; resolvedUnit?: VoiceMealUnit } => {
  const measurements = food?.measurements;
  if (!measurements || measurements.length === 0) {
    return { portion: null };
  }
  if (!extracted.hasExplicitUnit && !extracted.isSizeModifier && !extracted.portionHint) {
    if (inferredUnit === "piece") {
      const piecePortion = selectDefaultPiecePortion(measurements);
      if (piecePortion) {
        return { portion: piecePortion, resolvedUnit: "piece" };
      }
      const fallbackServing = selectDefaultServingPortion(measurements);
      if (fallbackServing) {
        return {
          portion: fallbackServing,
          resolvedUnit: mapMeasurementTypeToVoiceUnit(fallbackServing.type),
        };
      }
    } else if (inferredUnit && inferredUnit !== "gram") {
      const servingPortion = selectDefaultServingPortion(measurements);
      if (servingPortion) {
        return {
          portion: servingPortion,
          resolvedUnit: mapMeasurementTypeToVoiceUnit(servingPortion.type),
        };
      }
    }
    return { portion: null };
  }

  let best: { measurement: FoodMeasurement; score: number } | null = null;
  for (const m of measurements) {
    const score = scoreMeasurementMatch(m, extracted);
    if (score >= 30 && (!best || score > best.score)) {
      best = { measurement: m, score };
    }
  }

  if (!best) return { portion: null };
  const mappedUnit =
    MEASUREMENT_TYPE_TO_VOICE_UNIT[best.measurement.type.toLowerCase()];
  return {
    portion: best.measurement,
    resolvedUnit: mappedUnit,
  };
};

interface MutableExtractionState {
  quantity: number | null;
  unit: VoiceMealUnit | null;
  hasExplicitUnit: boolean;
  isSizeModifier: boolean;
  usedNumberWord: boolean;
  hasFraction: boolean;
  hasPluralToken: boolean;
  sizeTag?: "small" | "medium" | "large" | "extra_large";
  portionHint?: string;
  rawUnitToken?: string;
  rangeMin?: number;
  rangeMax?: number;
  foodTokens: string[];
  hadLeadingQuantity: boolean;
  hadTrailingQuantity: boolean;
}

const matchMultiWordUnitAt = (
  tokens: readonly string[],
  index: number,
): {
  length: number;
  unit: VoiceMealUnit;
  factor?: number;
  portionHint?: string;
  rawPhrase: string;
} | null => {
  for (const entry of MULTI_WORD_UNITS) {
    const parts = entry.phrase.split(/\s+/);
    if (index + parts.length > tokens.length) continue;
    let matched = true;
    for (let j = 0; j < parts.length; j++) {
      if (tokens[index + j] !== parts[j]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return {
        length: parts.length,
        unit: entry.unit,
        factor: entry.factor,
        portionHint: entry.portionHint,
        rawPhrase: entry.phrase,
      };
    }
  }
  return null;
};

const matchCompoundFractionAt = (
  tokens: readonly string[],
  index: number,
): { length: number; delta: number; mode: "add" | "subtract" } | null => {
  for (const rule of COMPOUND_FRACTIONS) {
    const len = rule.words.length;
    if (index + len > tokens.length) continue;
    let matched = true;
    for (let j = 0; j < len; j++) {
      if (tokens[index + j] !== rule.words[j]) {
        matched = false;
        break;
      }
    }
    if (matched) {
      return { length: len, delta: rule.delta, mode: rule.mode ?? "add" };
    }
  }
  return null;
};

const applyNumericQuantity = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
  parsedNum: number,
): number => {
  if (index === 0) state.hadLeadingQuantity = true;
  if (index === tokens.length - 1) state.hadTrailingQuantity = true;

  let nextIndex = index;
  let value = parsedNum;

  // Handle spoken English multiplier suffixes ("two hundred", "three thousand")
  if (nextIndex + 1 < tokens.length) {
    const suffix = tokens[nextIndex + 1];
    if (suffix in MULTIPLIER_SUFFIXES) {
      value *= MULTIPLIER_SUFFIXES[suffix];
      nextIndex += 1;
    }
  }

  // Handle spoken ranges: "2 to 3", "150 or 200", "2 إلى 3"
  if (nextIndex + 2 < tokens.length) {
    const connector = tokens[nextIndex + 1];
    if (RANGE_CONNECTORS.has(connector)) {
      const upper = parseNumericToken(tokens[nextIndex + 2]);
      if (upper !== null) {
        const min = Math.min(value, upper);
        const max = Math.max(value, upper);
        state.rangeMin = min;
        state.rangeMax = max;
        value = Number(((min + max) / 2).toFixed(2));
        nextIndex += 2;
      }
    }
  }

  // Handle mixed fractions/compound numbers: "1 1/2", "1 and a half", "واحد ونص", "تلاتة إلا ربع"
  if (nextIndex + 1 < tokens.length) {
    const mixedSlash = parseSlashFraction(tokens[nextIndex + 1]);
    if (mixedSlash !== null) {
      state.hasFraction = true;
      value = Number((value + mixedSlash).toFixed(3));
      nextIndex += 1;
    } else {
      const frac = matchCompoundFractionAt(tokens, nextIndex + 1);
      if (frac) {
        state.hasFraction = true;
        value =
          frac.mode === "subtract"
            ? Math.max(0.1, Number((value - frac.delta).toFixed(3)))
            : Number((value + frac.delta).toFixed(3));
        nextIndex += frac.length;
      } else {
        const nextWordVal = parseNumericToken(tokens[nextIndex + 1]);
        // English compound tens ("twenty five" = 25) or hundreds ("two hundred fifty" = 250)
        if (
          nextWordVal !== null &&
          ((value >= 20 && value < 100 && nextWordVal > 0 && nextWordVal < 10) ||
            (value >= 100 && nextWordVal > 0 && nextWordVal < 100))
        ) {
          value += nextWordVal;
          nextIndex += 1;
        }
      }
    }
  }

  // Check multi-word unit right after the number ("2 ملعقة كبيرة", "1 fl oz", "2 table spoons")
  if (nextIndex + 1 < tokens.length) {
    const mwUnit = matchMultiWordUnitAt(tokens, nextIndex + 1);
    if (mwUnit) {
      nextIndex += mwUnit.length;
      state.unit = mwUnit.unit;
      state.hasExplicitUnit = true;
      state.rawUnitToken = mwUnit.rawPhrase;
      if (mwUnit.portionHint) state.portionHint = mwUnit.portionHint;
      state.quantity = value * (mwUnit.factor ?? 1);
      if (nextIndex === tokens.length - 1) state.hadTrailingQuantity = true;
      return nextIndex;
    }

    const nextToken = tokens[nextIndex + 1];
    const nextUnit = nextToken in UNIT_KEYWORDS ? UNIT_KEYWORDS[nextToken] : undefined;
    if (nextUnit) {
      nextIndex += 1;
      if (nextIndex === tokens.length - 1) state.hadTrailingQuantity = true;
      state.unit = nextUnit.unit;
      state.hasExplicitUnit = true;
      state.rawUnitToken = nextToken;
      state.quantity = value * (nextUnit.factor ?? 1);
      return nextIndex;
    }
  }

  state.quantity = value;
  return nextIndex;
};

const classifyAndApplyToken = (
  state: MutableExtractionState,
  tokens: readonly string[],
  index: number,
): number => {
  const token = tokens[index];

  // Skip connecting prepositions right after a quantity/unit ("cup of oats", "كوب من الشوفان")
  if (
    state.quantity !== null &&
    state.foodTokens.length === 0 &&
    QUANTITY_CONNECTORS.has(token)
  ) {
    return index;
  }

  // Skip indefinite article "a"/"an" after a fraction/quantity ("half of a banana", "quarter of a cup")
  if (
    state.quantity !== null &&
    state.foodTokens.length === 0 &&
    (token === "a" || token === "an")
  ) {
    return index;
  }

  // Trailing compound fraction after a quantity/unit ("كوبين ونص", "طبق وربع")
  if (state.quantity !== null) {
    const frac = matchCompoundFractionAt(tokens, index);
    if (frac) {
      state.hasFraction = true;
      state.quantity =
        frac.mode === "subtract"
          ? Math.max(0.1, Number((state.quantity - frac.delta).toFixed(3)))
          : Number((state.quantity + frac.delta).toFixed(3));
      return index + frac.length - 1;
    }
  }

  // Trailing attached/spaced fraction after a singular food with no explicit quantity ("تفاحة ونص", "تفاحة و نص")
  if (state.quantity === null && state.foodTokens.length > 0) {
    const frac = matchCompoundFractionAt(tokens, index);
    if (frac && frac.mode === "add") {
      state.hasFraction = true;
      state.quantity = Number((1 + frac.delta).toFixed(3));
      if (index + frac.length - 1 === tokens.length - 1) {
        state.hadTrailingQuantity = true;
      }
      return index + frac.length - 1;
    }
  }

  // Compact range ("2-3", "150-200")
  const compactRange = parseCompactRange(token);
  if (compactRange) {
    state.rangeMin = compactRange.min;
    state.rangeMax = compactRange.max;
    return applyNumericQuantity(state, tokens, index, compactRange.mid);
  }

  const compact = parseCompactUnit(token);
  if (compact) {
    if (index === 0) state.hadLeadingQuantity = true;
    if (index === tokens.length - 1) state.hadTrailingQuantity = true;
    state.quantity = compact.quantity;
    state.unit = compact.unit;
    state.hasExplicitUnit = true;
    state.rawUnitToken = compact.rawUnitToken;
    return index;
  }

  // Multi-word units standalone ("نص كيلو", "ملعقة صغيرة", "fl oz")
  const mwUnit = matchMultiWordUnitAt(tokens, index);
  if (mwUnit) {
    if (state.quantity === null && mwUnit.unit !== "gram") {
      state.quantity = mwUnit.factor ?? 1;
    } else if (state.quantity === null && mwUnit.factor) {
      state.quantity = mwUnit.factor;
    }
    state.unit = mwUnit.unit;
    state.hasExplicitUnit = true;
    state.rawUnitToken = mwUnit.rawPhrase;
    if (mwUnit.portionHint) state.portionHint = mwUnit.portionHint;
    return index + mwUnit.length - 1;
  }

  // Compound fractions standalone ("three quarters cup", "نص دستة", "تلات ارباع")
  if (state.quantity === null) {
    const frac = matchCompoundFractionAt(tokens, index);
    if (frac && frac.mode === "add") {
      state.hasFraction = true;
      return applyNumericQuantity(state, tokens, index + frac.length - 1, frac.delta);
    }
  }

  if (token in DUAL_FORMS) {
    const dual = DUAL_FORMS[token];
    state.quantity = dual.quantity ?? 2;
    state.unit = dual.unit;
    state.hasExplicitUnit = true;
    state.rawUnitToken = token;
    if (dual.portionHint) state.portionHint = dual.portionHint;
    if (dual.singular) state.foodTokens.push(dual.singular);
    return index;
  }

  if (token in SIZE_MODIFIERS) {
    const size = SIZE_MODIFIERS[token];
    state.sizeTag = size.sizeTag;
    if (state.quantity === null) {
      state.quantity = size.quantity;
      state.unit = size.unit;
      state.isSizeModifier = true;
      return index;
    }
    // Preserve sizeTag (e.g. "2 large eggs" / "تفاحتين كبار") while keeping explicit quantity!
    state.isSizeModifier = true;
    return index;
  }

  const parsedNum = parseNumericToken(token);
  if (parsedNum !== null) {
    const clean = convertDigits(token).trim();
    if (parseSlashFraction(clean) !== null) {
      state.hasFraction = true;
    }
    if (clean in WORD_QUANTITIES) {
      state.usedNumberWord = true;
      if (WORD_QUANTITIES[clean] < 1) {
        state.hasFraction = true;
      }
    }
    return applyNumericQuantity(state, tokens, index, parsedNum);
  }

  if (token in UNIT_KEYWORDS) {
    if (state.hasExplicitUnit) {
      state.foodTokens.push(token);
      if (isPluralCountableToken(token)) {
        state.hasPluralToken = true;
      }
      return index;
    }
    const unitInfo = UNIT_KEYWORDS[token];
    if (state.quantity === null && unitInfo.unit !== "gram") {
      state.quantity = 1;
    } else if (state.quantity === null && unitInfo.factor) {
      state.quantity = unitInfo.factor;
    }
    state.unit = unitInfo.unit;
    state.hasExplicitUnit = true;
    state.rawUnitToken = token;
    return index;
  }

  state.foodTokens.push(token);
  if (isPluralCountableToken(token)) {
    state.hasPluralToken = true;
  }
  return index;
};

export const extractQuantityAndFood = (rawSegment: string): ExtractedQuantity => {
  const tokens = rawSegment.split(/\s+/).filter(Boolean);
  const state: MutableExtractionState = {
    quantity: null,
    unit: null,
    hasExplicitUnit: false,
    isSizeModifier: false,
    usedNumberWord: false,
    hasFraction: false,
    hasPluralToken: false,
    foodTokens: [],
    hadLeadingQuantity: false,
    hadTrailingQuantity: false,
  };

  for (let i = 0; i < tokens.length; i++) {
    i = classifyAndApplyToken(state, tokens, i);
  }

  return {
    quantity: state.quantity ?? 0,
    unit: state.unit ?? "piece",
    hasExplicitUnit: state.hasExplicitUnit,
    isSizeModifier: state.isSizeModifier,
    ...(state.usedNumberWord ? { usedNumberWord: true } : {}),
    ...(state.hasFraction ? { hasFraction: true } : {}),
    ...(state.hasPluralToken ? { hasPluralToken: true } : {}),
    ...(state.sizeTag ? { sizeTag: state.sizeTag } : {}),
    ...(state.portionHint ? { portionHint: state.portionHint } : {}),
    ...(state.rawUnitToken ? { rawUnitToken: state.rawUnitToken } : {}),
    ...(state.rangeMin !== undefined ? { rangeMin: state.rangeMin } : {}),
    ...(state.rangeMax !== undefined ? { rangeMax: state.rangeMax } : {}),
    foodTokens: state.foodTokens,
    hadLeadingQuantity: state.hadLeadingQuantity,
    hadTrailingQuantity: state.hadTrailingQuantity,
  };
};
