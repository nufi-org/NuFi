import { normalizeArabicText } from "./foodSearchEngine";
import type { FoodItem } from "./voiceMatcher";

export const VOICE_PREVIEW_DURATION_MS = 1000;

export type VoiceMealUnit =
  | "piece"
  | "gram"
  | "serving"
  | "cup"
  | "plate"
  | "bowl"
  | "tablespoon";

export interface VoiceParsedAlternative {
  id: string;
  name: string;
  name_en?: string;
  name_ar?: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  score: number;
}

export interface VoiceParsedItem {
  raw_name: string;
  matched_meal_id: string | null;
  quantity: number;
  unit: VoiceMealUnit;
  is_default_quantity: boolean;
  confidence: number;
  quick_options: number[];
  alternatives: VoiceParsedAlternative[];
  /** Attached real catalog food when matched_meal_id !== null */
  matched_food?: FoodItem | null;
  /** True when the speaker revised this item in the same utterance */
  was_self_corrected?: boolean;
  /** True when quantity/binding should be verified by the user */
  needs_verification?: boolean;
}

export type VoiceParseStatus =
  | "ready_for_review"
  | "no_matches"
  | "empty_transcript";

export interface VoiceParseResult {
  transcript: string;
  preview_duration_ms: number;
  items: VoiceParsedItem[];
  unmatched_segments: string[];
  status: VoiceParseStatus;
}

const CATALOG_ALIASES: Record<string, string[]> = {
  "local-apple": ["apple", "apples", "تفاحة", "تفاحه", "تفاح", "تفاحتين"],
  "local-banana": ["banana", "bananas", "موز", "موزة", "موزه", "موزتين", "بنان"],
  "local-chicken": [
    "chicken breast",
    "chicken",
    "صدور دجاج",
    "صدر دجاج",
    "دجاج",
    "فراخ",
    "فرخة",
    "فرخه",
    "جاج",
  ],
  "local-brown-rice": [
    "brown rice",
    "rice",
    "ارز بني",
    "أرز بني",
    "رز بني",
    "ارز",
    "أرز",
    "رز",
    "تمن",
  ],
  "local-egg": [
    "egg",
    "eggs",
    "boiled egg",
    "بيض مسلوق",
    "بيض",
    "بيضة",
    "بيضه",
    "بيضتين",
    "دحي",
  ],
  "local-oats": [
    "oats",
    "oatmeal",
    "شوفان مطبوخ",
    "شوفان",
    "عصيدة شوفان",
    "خرطال",
  ],
};

const WEIGHT_DEFAULT_IDS = new Set([
  "local-chicken",
  "local-brown-rice",
  "local-oats",
]);

const COUNTABLE_HINT_TOKENS = new Set([
  "تفاح",
  "تفاحة",
  "تفاحه",
  "موز",
  "موزة",
  "موزه",
  "بيض",
  "بيضة",
  "بيضه",
  "شاورما",
  "ساندوتش",
  "سندوتش",
  "رغيف",
  "فلافل",
  "طعمية",
  "برجر",
  "قطعة",
  "apple",
  "banana",
  "egg",
  "shawarma",
  "sandwich",
  "burger",
]);

const WEIGHT_HINT_TOKENS = new Set([
  "دجاج",
  "فراخ",
  "رز",
  "ارز",
  "لحم",
  "لحمة",
  "سمك",
  "تونة",
  "شوفان",
  "مكرونة",
  "بطاطس",
  "سلطة",
  "جبنة",
  "chicken",
  "rice",
  "beef",
  "meat",
  "fish",
  "tuna",
  "oats",
  "pasta",
  "fries",
  "potato",
  "salad",
]);

const EASTERN_ARABIC_DIGITS: Record<string, string> = {
  "٠": "0",
  "١": "1",
  "٢": "2",
  "٣": "3",
  "٤": "4",
  "٥": "5",
  "٦": "6",
  "٧": "7",
  "٨": "8",
  "٩": "9",
  "٫": ".",
  "٬": "",
};

const convertDigits = (text: string): string =>
  text.replace(/[٠-٩٫٬]/g, (ch) => EASTERN_ARABIC_DIGITS[ch] ?? ch);

const normalizeForMatch = (text: string): string =>
  normalizeArabicText(convertDigits(text))
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}.\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const WORD_QUANTITIES: Record<string, number> = {
  ربع: 0.25,
  quarter: 0.25,
  نص: 0.5,
  نصف: 0.5,
  half: 0.5,
  واحد: 1,
  واحدة: 1,
  واحده: 1,
  one: 1,
  اتنين: 2,
  اثنين: 2,
  اثنان: 2,
  two: 2,
  تلاتة: 3,
  تلاته: 3,
  ثلاثة: 3,
  ثلاثه: 3,
  تلات: 3,
  ثلاث: 3,
  three: 3,
  اربعة: 4,
  اربعه: 4,
  اربع: 4,
  four: 4,
  خمسة: 5,
  خمسه: 5,
  خمس: 5,
  five: 5,
  ستة: 6,
  سته: 6,
  ست: 6,
  six: 6,
  سبعة: 7,
  سبعه: 7,
  سبع: 7,
  seven: 7,
  تمنية: 8,
  تمنيه: 8,
  ثمانية: 8,
  ثمانيه: 8,
  تمن: 8,
  eight: 8,
  تسعة: 9,
  تسعه: 9,
  تسع: 9,
  nine: 9,
  عشرة: 10,
  عشره: 10,
  عشر: 10,
  ten: 10,
  مية: 100,
  ميه: 100,
  مئة: 100,
  مائة: 100,
  ميتين: 200,
  مائتين: 200,
  مئتين: 200,
  تلتمية: 300,
  ثلاثمائة: 300,
  ثلاثمئة: 300,
};

const DUAL_FORMS: Record<string, { singular: string; unit: VoiceMealUnit }> = {
  بيضتين: { singular: "بيض", unit: "piece" },
  تفاحتين: { singular: "تفاح", unit: "piece" },
  موزتين: { singular: "موز", unit: "piece" },
  ساندوتشين: { singular: "ساندوتش", unit: "piece" },
  سندوتشين: { singular: "ساندوتش", unit: "piece" },
  رغيفين: { singular: "رغيف", unit: "piece" },
  قطعتين: { singular: "", unit: "piece" },
  حبتين: { singular: "", unit: "piece" },
  كوبايتين: { singular: "", unit: "cup" },
  كوبين: { singular: "", unit: "cup" },
  طبقين: { singular: "", unit: "plate" },
  بولتين: { singular: "", unit: "bowl" },
  معلقتين: { singular: "", unit: "tablespoon" },
  ملعقتين: { singular: "", unit: "tablespoon" },
};

const UNIT_KEYWORDS: Record<string, { unit: VoiceMealUnit; factor?: number }> = {
  g: { unit: "gram" },
  gr: { unit: "gram" },
  gram: { unit: "gram" },
  grams: { unit: "gram" },
  جرام: { unit: "gram" },
  غرام: { unit: "gram" },
  جراما: { unit: "gram" },
  غراما: { unit: "gram" },
  جم: { unit: "gram" },
  غ: { unit: "gram" },
  kg: { unit: "gram", factor: 1000 },
  kilo: { unit: "gram", factor: 1000 },
  كيلو: { unit: "gram", factor: 1000 },
  كجم: { unit: "gram", factor: 1000 },
  piece: { unit: "piece" },
  pieces: { unit: "piece" },
  pcs: { unit: "piece" },
  قطعة: { unit: "piece" },
  قطعه: { unit: "piece" },
  قطع: { unit: "piece" },
  حبة: { unit: "piece" },
  حبه: { unit: "piece" },
  حبات: { unit: "piece" },
  حباية: { unit: "piece" },
  حبايه: { unit: "piece" },
  ساندوتش: { unit: "piece" },
  سندوتش: { unit: "piece" },
  رغيف: { unit: "piece" },
  cup: { unit: "cup" },
  cups: { unit: "cup" },
  كوب: { unit: "cup" },
  كوباية: { unit: "cup" },
  كوبايه: { unit: "cup" },
  اكواب: { unit: "cup" },
  كاس: { unit: "cup" },
  كأس: { unit: "cup" },
  plate: { unit: "plate" },
  plates: { unit: "plate" },
  طبق: { unit: "plate" },
  اطباق: { unit: "plate" },
  صحن: { unit: "plate" },
  bowl: { unit: "bowl" },
  bowls: { unit: "bowl" },
  بولة: { unit: "bowl" },
  بوله: { unit: "bowl" },
  سلطانية: { unit: "bowl" },
  tbsp: { unit: "tablespoon" },
  tablespoon: { unit: "tablespoon" },
  tablespoons: { unit: "tablespoon" },
  spoon: { unit: "tablespoon" },
  spoons: { unit: "tablespoon" },
  ملعقة: { unit: "tablespoon" },
  ملعقه: { unit: "tablespoon" },
  معلقة: { unit: "tablespoon" },
  معلقه: { unit: "tablespoon" },
  معالق: { unit: "tablespoon" },
  ملاعق: { unit: "tablespoon" },
  serving: { unit: "serving" },
  servings: { unit: "serving" },
  حصة: { unit: "serving" },
  حصه: { unit: "serving" },
  وجبة: { unit: "serving" },
  وجبه: { unit: "serving" },
};

const SIZE_MODIFIERS: Record<string, { quantity: number; unit: VoiceMealUnit }> = {
  صغير: { quantity: 0.75, unit: "serving" },
  صغيرة: { quantity: 0.75, unit: "serving" },
  صغيره: { quantity: 0.75, unit: "serving" },
  small: { quantity: 0.75, unit: "serving" },
  وسط: { quantity: 1, unit: "serving" },
  متوسط: { quantity: 1, unit: "serving" },
  متوسطة: { quantity: 1, unit: "serving" },
  متوسطه: { quantity: 1, unit: "serving" },
  medium: { quantity: 1, unit: "serving" },
  كبير: { quantity: 1.5, unit: "serving" },
  كبيرة: { quantity: 1.5, unit: "serving" },
  كبيره: { quantity: 1.5, unit: "serving" },
  large: { quantity: 1.5, unit: "serving" },
};

const MULTI_WORD_FILLERS = [
  "لو سمحت",
  "من فضلك",
  "بعد اذنك",
  "يا ريت",
  "لو ممكن",
  "عايز اسجل",
  "عاوز اسجل",
  "عايز اضيف",
  "عاوز اضيف",
  "عايز اكلت",
  "i would like to log",
  "i would like to add",
  "i want to log",
  "i want to add",
  "please log",
  "please add",
  "i had",
  "i ate",
  "i want",
];

const SINGLE_WORD_FILLERS = new Set([
  "اريد",
  "عايز",
  "عاوز",
  "ابغي",
  "ابي",
  "سجل",
  "سجلي",
  "اضف",
  "ضف",
  "اكلت",
  "كلت",
  "شربت",
  "تناولت",
  "اتغديت",
  "اتعشيت",
  "فطرت",
  "اممم",
  "امم",
  "ممم",
  "اهم",
  "اه",
  "يعني",
  "تقريبا",
  "حوالي",
  "كده",
  "كدا",
  "بص",
  "طيب",
  "خلاص",
  "ممكن",
  "بس",
  "كمان",
  "برضو",
  "برضه",
  "ايضا",
  "please",
  "um",
  "umm",
  "uh",
  "uhh",
  "er",
  "like",
  "about",
  "around",
  "approximately",
  "roughly",
  "maybe",
  "just",
  "log",
  "add",
  "record",
]);

const CORRECTION_MARKER_REGEX =
  /(?:^|\s)(?:لا\s+خليها|خليها|لا\s+قصدي|لا\s+اقصد|قصدي|اقصد|بدلا\s+من|بدل|sorry\s+i\s+mean|no\s+make\s+it|i\s+mean|make\s+it|actually|instead)(?=\s|$)/gi;

export const getQuickOptionsForUnit = (unit: VoiceMealUnit): number[] => {
  switch (unit) {
    case "gram":
      return [100, 200, 300];
    case "piece":
      return [0.5, 1, 2, 3];
    case "tablespoon":
      return [1, 2, 3, 4];
    case "cup":
    case "plate":
    case "bowl":
    case "serving":
    default:
      return [0.5, 1, 1.5, 2];
  }
};

export const computeVoiceItemMultiplier = (
  item: Pick<VoiceParsedItem, "quantity" | "unit">,
): number => {
  const safeQty = Number.isFinite(item.quantity) && item.quantity > 0 ? item.quantity : 1;
  if (item.unit === "gram") {
    return safeQty / 100;
  }
  return safeQty;
};

const stripFillers = (segment: string): string => {
  let cleaned = ` ${normalizeForMatch(segment)} `;
  for (const phrase of MULTI_WORD_FILLERS) {
    const normPhrase = normalizeForMatch(phrase);
    if (!normPhrase) continue;
    const escaped = normPhrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    cleaned = cleaned.replace(new RegExp(`\\s${escaped}(?=\\s)`, "g"), " ");
  }

  const tokens = cleaned
    .trim()
    .split(/\s+/)
    .filter((tok) => tok.length > 0 && !SINGLE_WORD_FILLERS.has(tok));

  return tokens.join(" ").trim();
};

const buildKnownFoodFirstTokens = (catalogFoods: FoodItem[]): Set<string> => {
  const known = new Set<string>();
  for (const key of Object.keys(WORD_QUANTITIES)) known.add(normalizeForMatch(key));
  for (const key of Object.keys(DUAL_FORMS)) known.add(normalizeForMatch(key));
  for (const key of Object.keys(UNIT_KEYWORDS)) known.add(normalizeForMatch(key));
  for (const key of Object.keys(SIZE_MODIFIERS)) known.add(normalizeForMatch(key));
  for (const tok of COUNTABLE_HINT_TOKENS) known.add(normalizeForMatch(tok));
  for (const tok of WEIGHT_HINT_TOKENS) known.add(normalizeForMatch(tok));
  for (const food of catalogFoods) {
    for (const candidate of getFoodCandidateNames(food)) {
      const first = normalizeForMatch(candidate).split(/\s+/)[0];
      if (first && first.length >= 2) {
        known.add(first);
      }
    }
  }
  return known;
};

const splitAttachedArabicWaw = (
  segment: string,
  knownFirstTokens: Set<string>,
): string => {
  const tokens = segment.split(/\s+/).filter(Boolean);
  if (tokens.length <= 1) return segment;

  const out: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (i > 0 && token.startsWith("و") && token.length >= 3) {
      const rest = token.slice(1);
      const normRest = normalizeForMatch(rest);
      const restWithoutAl =
        normRest.startsWith("ال") && normRest.length >= 4
          ? normRest.slice(2)
          : normRest;
      const matchesKnown =
        /^\d/.test(normRest) ||
        knownFirstTokens.has(normRest) ||
        knownFirstTokens.has(restWithoutAl) ||
        (normRest.endsWith("ه") &&
          knownFirstTokens.has(normRest.slice(0, -1))) ||
        (normRest.endsWith("ة") &&
          knownFirstTokens.has(normRest.slice(0, -1)));

      if (matchesKnown) {
        out.push("|", rest);
        continue;
      }
    }
    out.push(token);
  }
  return out.join(" ");
};

const splitByConjunctions = (
  text: string,
  catalogFoods: FoodItem[],
): string[] => {
  const knownFirstTokens = buildKnownFoodFirstTokens(catalogFoods);
  // Preserve "ورق عنب", "وجبة", etc. Split standalone conjunctions and attached "و<food/qty>"
  const normalized = convertDigits(text)
    .replace(/[،,;؛+]/g, " | ")
    .replace(/\s+(?:وكمان|وبعدين|ومع|ثم|مع|and\s+also|and|with|plus)\s+/gi, " | ")
    .replace(/(^|\s)و(?=\s|\d)/g, "$1 | ")
    .replace(/\s+و\s+/g, " | ");

  return normalized
    .split("|")
    .flatMap((part) => splitAttachedArabicWaw(part.trim(), knownFirstTokens).split("|"))
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
};

interface ExtractedQuantity {
  quantity: number;
  unit: VoiceMealUnit;
  hasExplicitUnit: boolean;
  isSizeModifier: boolean;
  foodTokens: string[];
  hadLeadingQuantity: boolean;
  hadTrailingQuantity: boolean;
}

const parseNumericToken = (token: string): number | null => {
  const clean = convertDigits(token).trim();
  const compactGram = clean.match(/^(\d+(?:\.\d+)?)\s*(g|gr|gram|grams|kg|غ|جم|جرام|غرام|كيلو)$/i);
  if (compactGram) {
    return Number(compactGram[1]);
  }
  if (/^\d+(?:\.\d+)?$/.test(clean)) {
    const num = Number(clean);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  if (clean in WORD_QUANTITIES) {
    return WORD_QUANTITIES[clean];
  }
  return null;
};

const parseCompactUnit = (token: string): { quantity: number; unit: VoiceMealUnit } | null => {
  const match = convertDigits(token)
    .trim()
    .match(/^(\d+(?:\.\d+)?)\s*(g|gr|gram|grams|kg|غ|جم|جرام|غرام|كيلو)$/i);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const unitInfo = UNIT_KEYWORDS[match[2].toLocaleLowerCase()];
  if (!unitInfo) return null;
  return {
    quantity: num * (unitInfo.factor ?? 1),
    unit: unitInfo.unit,
  };
};

const extractQuantityAndFood = (rawSegment: string): ExtractedQuantity => {
  const tokens = rawSegment.split(/\s+/).filter(Boolean);
  const foodTokens: string[] = [];
  let quantity: number | null = null;
  let unit: VoiceMealUnit | null = null;
  let hasExplicitUnit = false;
  let isSizeModifier = false;
  let hadLeadingQuantity = false;
  let hadTrailingQuantity = false;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];

    // Check compact weight token like "200g" or "200جم"
    const compact = parseCompactUnit(token);
    if (compact) {
      if (i === 0) hadLeadingQuantity = true;
      if (i === tokens.length - 1) hadTrailingQuantity = true;
      quantity = compact.quantity;
      unit = compact.unit;
      hasExplicitUnit = true;
      continue;
    }

    // Check Arabic dual form like "بيضتين", "تفاحتين"
    if (token in DUAL_FORMS) {
      const dual = DUAL_FORMS[token];
      quantity = 2;
      unit = dual.unit;
      hasExplicitUnit = true;
      if (dual.singular) {
        foodTokens.push(dual.singular);
      }
      continue;
    }

    // Check size modifier like "وسط", "كبير", "medium"
    if (token in SIZE_MODIFIERS && quantity === null) {
      const size = SIZE_MODIFIERS[token];
      quantity = size.quantity;
      unit = size.unit;
      isSizeModifier = true;
      continue;
    }

    // Check numeric or word quantity
    const parsedNum = parseNumericToken(token);
    if (parsedNum !== null) {
      if (i === 0) hadLeadingQuantity = true;
      if (i === tokens.length - 1) hadTrailingQuantity = true;
      let nextUnit: { unit: VoiceMealUnit; factor?: number } | undefined;
      if (i + 1 < tokens.length && tokens[i + 1] in UNIT_KEYWORDS) {
        nextUnit = UNIT_KEYWORDS[tokens[i + 1]];
        i += 1;
        if (i === tokens.length - 1) hadTrailingQuantity = true;
      }
      quantity = parsedNum * (nextUnit?.factor ?? 1);
      if (nextUnit) {
        unit = nextUnit.unit;
        hasExplicitUnit = true;
      }
      continue;
    }

    // Standalone unit word without explicit number (e.g., "طبق رز", "كوب شوفان")
    if (token in UNIT_KEYWORDS) {
      const unitInfo = UNIT_KEYWORDS[token];
      if (quantity === null && unitInfo.unit !== "gram") {
        quantity = 1;
      }
      unit = unitInfo.unit;
      hasExplicitUnit = true;
      continue;
    }

    foodTokens.push(token);
  }

  return {
    quantity: quantity ?? 0,
    unit: unit ?? "piece",
    hasExplicitUnit,
    isSizeModifier,
    foodTokens,
    hadLeadingQuantity,
    hadTrailingQuantity,
  };
};

const inferDefaultUnit = (food: FoodItem | null, rawName: string): VoiceMealUnit => {
  if (food && WEIGHT_DEFAULT_IDS.has(food.id)) {
    return "gram";
  }
  const tokens = rawName.split(/\s+/);
  if (tokens.some((t) => WEIGHT_HINT_TOKENS.has(t))) {
    return "gram";
  }
  if (tokens.some((t) => COUNTABLE_HINT_TOKENS.has(t))) {
    return "piece";
  }
  return food ? "gram" : "piece";
};

const computeTokenOverlapScore = (queryNorm: string, candidateNorm: string): number => {
  if (!queryNorm || !candidateNorm) return 0;
  if (queryNorm === candidateNorm) return 0.98;
  if (candidateNorm.includes(queryNorm) && queryNorm.length >= 2) {
    return Math.min(0.92, 0.72 + (queryNorm.length / candidateNorm.length) * 0.2);
  }
  if (queryNorm.includes(candidateNorm) && candidateNorm.length >= 2) {
    return Math.min(0.92, 0.72 + (candidateNorm.length / queryNorm.length) * 0.2);
  }

  const qTokens = queryNorm.split(/\s+/).filter((t) => t.length >= 2);
  const cTokens = candidateNorm.split(/\s+/).filter((t) => t.length >= 2);
  if (qTokens.length === 0 || cTokens.length === 0) return 0;

  let matches = 0;
  for (const qt of qTokens) {
    if (cTokens.some((ct) => ct === qt || ct.startsWith(qt) || qt.startsWith(ct))) {
      matches += 1;
    } else if (
      cTokens.some((ct) => levenshteinDistance(qt, ct) <= (qt.length >= 5 ? 2 : 1))
    ) {
      matches += 0.75;
    }
  }
  if (matches === 0) return 0;
  return Math.min(0.86, (matches / Math.max(qTokens.length, cTokens.length)) * 0.85);
};

const levenshteinDistance = (a: string, b: string): number => {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const dp: number[] = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
};

const getFoodCandidateNames = (food: FoodItem): string[] => [
  food.name,
  ...(food.name_en ? [food.name_en] : []),
  ...(food.name_ar ? [food.name_ar] : []),
  ...(CATALOG_ALIASES[food.id] ?? []),
];

const scoreFoodAgainstQuery = (
  queryNorm: string,
  catalogFoods: FoodItem[],
): { best: { food: FoodItem; score: number } | null; alternatives: VoiceParsedAlternative[] } => {
  if (!queryNorm || catalogFoods.length === 0) {
    return { best: null, alternatives: [] };
  }

  const scored: { food: FoodItem; score: number }[] = [];
  for (const food of catalogFoods) {
    let bestScore = 0;
    for (const candidate of getFoodCandidateNames(food)) {
      const normCandidate = normalizeForMatch(candidate);
      const score = computeTokenOverlapScore(queryNorm, normCandidate);
      if (score > bestScore) {
        bestScore = score;
      }
    }
    if (bestScore >= 0.28) {
      scored.push({ food, score: Number(bestScore.toFixed(2)) });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const topMatch = scored[0] && scored[0].score >= 0.55 ? scored[0] : null;
  const altSource = topMatch ? scored.slice(1, 4) : scored.slice(0, 3);

  const alternatives: VoiceParsedAlternative[] = altSource.map(({ food, score }) => ({
    id: food.id,
    name: food.name,
    name_en: food.name_en,
    name_ar: food.name_ar,
    calories: food.calories,
    protein: food.protein,
    carbs: food.carbs,
    fat: food.fat,
    score,
  }));

  return { best: topMatch, alternatives };
};

const splitInlineMultiFoodWithNumber = (segment: string): { parts: string[]; wasAmbiguous: boolean } => {
  const tokens = segment.split(/\s+/).filter(Boolean);
  if (tokens.length < 3) {
    return { parts: [segment], wasAmbiguous: false };
  }

  // Handle ambiguous unseparated sequences like "بطاطس وسط 3 شاورما"
  const parts: string[] = [];
  let cursor = 0;
  let wasAmbiguous = false;

  for (let i = 1; i < tokens.length - 1; i++) {
    const isNum = parseNumericToken(tokens[i]) !== null || parseCompactUnit(tokens[i]) !== null;
    const prevToken = tokens[i - 1];
    const prevIsSize = prevToken in SIZE_MODIFIERS;
    const prevIsUnit = prevToken in UNIT_KEYWORDS;
    const prevIsNum = parseNumericToken(prevToken) !== null;
    const nextIsUnit = tokens[i + 1] in UNIT_KEYWORDS;
    const nextIsNum = parseNumericToken(tokens[i + 1]) !== null;

    if (isNum && !prevIsNum && !nextIsUnit && !nextIsNum && prevIsSize) {
      parts.push(tokens.slice(cursor, i).join(" "));
      cursor = i;
      wasAmbiguous = true;
    } else if (isNum && !prevIsNum && !prevIsUnit && !nextIsUnit && i - cursor >= 2) {
      parts.push(tokens.slice(cursor, i).join(" "));
      cursor = i;
      wasAmbiguous = true;
    }
  }

  parts.push(tokens.slice(cursor).join(" "));
  return { parts: parts.filter(Boolean), wasAmbiguous };
};

const normalizeIdentityKey = (item: VoiceParsedItem): string =>
  item.matched_meal_id ?? normalizeForMatch(item.raw_name);

const buildItemFromSegment = (
  cleanedSegment: string,
  catalogFoods: FoodItem[],
  options: {
    wasSelfCorrected?: boolean;
    wasAmbiguous?: boolean;
  } = {},
): VoiceParsedItem | null => {
  if (!cleanedSegment) return null;

  const extracted = extractQuantityAndFood(cleanedSegment);
  const rawFoodName = extracted.foodTokens.join(" ").trim();
  if (!rawFoodName) return null;

  const { best, alternatives } = scoreFoodAgainstQuery(
    normalizeForMatch(rawFoodName),
    catalogFoods,
  );
  const matchedFood = best?.food ?? null;
  const hasExplicitQuantity = extracted.quantity > 0;
  const resolvedUnit: VoiceMealUnit =
    extracted.hasExplicitUnit || extracted.isSizeModifier
      ? extracted.unit
      : inferDefaultUnit(matchedFood, rawFoodName);

  const isDefaultQuantity = !hasExplicitQuantity;
  const resolvedQuantity = hasExplicitQuantity
    ? extracted.quantity
    : resolvedUnit === "gram"
      ? 100
      : 1;

  let confidence = matchedFood ? (best?.score ?? 0.75) : 0.25;
  if (isDefaultQuantity) {
    confidence = Math.min(confidence, 0.72);
  }
  if (extracted.isSizeModifier) {
    confidence = Math.min(confidence, 0.76);
  }
  if (options.wasAmbiguous) {
    confidence = Math.min(confidence, 0.65);
  }
  if (options.wasSelfCorrected) {
    confidence = Math.min(confidence, 0.7);
  }

  confidence = Number(Math.max(0.1, Math.min(0.99, confidence)).toFixed(2));
  const needsVerification =
    isDefaultQuantity ||
    Boolean(options.wasSelfCorrected) ||
    Boolean(options.wasAmbiguous) ||
    extracted.isSizeModifier ||
    confidence < 0.8;

  return {
    raw_name: rawFoodName,
    matched_meal_id: matchedFood?.id ?? null,
    quantity: resolvedQuantity,
    unit: resolvedUnit,
    is_default_quantity: isDefaultQuantity,
    confidence,
    quick_options: getQuickOptionsForUnit(resolvedUnit),
    alternatives,
    matched_food: matchedFood,
    was_self_corrected: Boolean(options.wasSelfCorrected),
    needs_verification: needsVerification,
  };
};

export const parseVoiceMealTranscript = (
  rawTranscript: string,
  catalogFoods: FoodItem[],
): VoiceParseResult => {
  const transcript = rawTranscript ?? "";
  const trimmed = transcript.trim();

  if (!trimmed) {
    return {
      transcript,
      preview_duration_ms: VOICE_PREVIEW_DURATION_MS,
      items: [],
      unmatched_segments: [],
      status: "empty_transcript",
    };
  }

  const normalizedDigits = convertDigits(trimmed);
  const correctionClauses = normalizedDigits
    .split(CORRECTION_MARKER_REGEX)
    .map((part) => part.trim())
    .filter(Boolean);

  const hasCorrectionMarkers = correctionClauses.length > 1;
  const items: VoiceParsedItem[] = [];
  const unmatchedSegments: string[] = [];

  for (let cIdx = 0; cIdx < correctionClauses.length; cIdx++) {
    const clause = correctionClauses[cIdx];
    const isCorrectionClause = hasCorrectionMarkers && cIdx > 0;
    const rawSegments = splitByConjunctions(clause, catalogFoods);

    for (const rawSeg of rawSegments) {
      const stripped = stripFillers(rawSeg);
      if (!stripped) continue;

      const { parts, wasAmbiguous } = splitInlineMultiFoodWithNumber(stripped);

      for (const part of parts) {
        const extractedCheck = extractQuantityAndFood(part);

        // Quantity-only self-correction (e.g. "2 تفاح لا خليها 3")
        if (
          isCorrectionClause &&
          extractedCheck.foodTokens.length === 0 &&
          extractedCheck.quantity > 0 &&
          items.length > 0
        ) {
          const lastItem = items[items.length - 1];
          const updatedUnit = extractedCheck.hasExplicitUnit
            ? extractedCheck.unit
            : lastItem.unit;
          items[items.length - 1] = {
            ...lastItem,
            quantity: extractedCheck.quantity,
            unit: updatedUnit,
            is_default_quantity: false,
            quick_options: getQuickOptionsForUnit(updatedUnit),
            was_self_corrected: true,
            needs_verification: true,
            confidence: Number(Math.min(lastItem.confidence, 0.7).toFixed(2)),
          };
          continue;
        }

        const candidate = buildItemFromSegment(part, catalogFoods, {
          wasSelfCorrected: isCorrectionClause,
          wasAmbiguous,
        });
        if (!candidate) continue;

        const key = normalizeIdentityKey(candidate);
        const existingIndex = items.findIndex(
          (item) => normalizeIdentityKey(item) === key,
        );

        if (isCorrectionClause && existingIndex >= 0) {
          // Adopt latest value on self-correction and flag for review
          items[existingIndex] = {
            ...candidate,
            was_self_corrected: true,
            needs_verification: true,
            confidence: Number(Math.min(candidate.confidence, 0.7).toFixed(2)),
          };
          continue;
        }

        if (isCorrectionClause && items.length > 0 && existingIndex === -1) {
          // If the earlier clause had an unmatched/different item right before a correction
          // of the same meal count, keep separate unless names overlap heavily.
          const prev = items[items.length - 1];
          const overlap = computeTokenOverlapScore(
            normalizeForMatch(candidate.raw_name),
            normalizeForMatch(prev.raw_name),
          );
          if (overlap >= 0.55) {
            items[items.length - 1] = {
              ...candidate,
              was_self_corrected: true,
              needs_verification: true,
              confidence: Number(Math.min(candidate.confidence, 0.7).toFixed(2)),
            };
            continue;
          }
        }

        items.push(candidate);
      }
    }
  }

  for (const item of items) {
    if (item.matched_meal_id === null) {
      unmatchedSegments.push(item.raw_name);
    }
  }

  const hasAnyCatalogMatch = items.some((item) => item.matched_meal_id !== null);
  const status: VoiceParseStatus = hasAnyCatalogMatch
    ? "ready_for_review"
    : items.length === 0
      ? "empty_transcript"
      : "no_matches";

  return {
    transcript,
    preview_duration_ms: VOICE_PREVIEW_DURATION_MS,
    items,
    unmatched_segments: unmatchedSegments,
    status,
  };
};
