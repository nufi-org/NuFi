import type {
  CorePhysiologyProfile,
  NutritionAuditReason,
  SemanticParseProvenance,
  SemanticParseStatus,
  Tier2ExerciseType,
} from "@/src/types/nutritionSystem";

export type { SemanticParseProvenance, SemanticParseStatus };

export const SEMANTIC_PARSER_VERSION = "2026-12.v1";
export const NUTRITION_RULES_VERSION = "2026-12.v1";
export const DRIS_VERSION = "IOM-NASEM-2019-ODS-v1";
export const MAX_PARSER_CACHE_SIZE = 250;

export type SemanticFieldName =
  | "healthConditions"
  | "medications"
  | "labResults"
  | "foodSourcesNotes"
  | "adjustmentNotes"
  | "headachesOrSymptoms"
  | "caffeineTiming"
  | "mealTimingNotes"
  | "sportType"
  | "general";

export type PrecedenceTier = "P1" | "P2" | "P3" | "P4";

export type Polarity = "affirmed" | "negated" | "double_negated_affirmed" | "uncertain";

export interface SemanticSignal {
  category:
    | "allergy"
    | "religious_ethical"
    | "clinical"
    | "medication"
    | "day_context"
    | "practical"
    | "symptom_cue"
    | "caffeine"
    | "swap_request"
    | "sport";
  code: string;
  precedence: PrecedenceTier;
  polarity: Polarity;
  active: boolean;
  confidence: number; // 0..1
  matchedSpan: string;
  matchMethod: "exact" | "normalized" | "fuzzy" | "dialect";
  nonDiagnostic?: boolean;
}

export interface SemanticParseResult {
  raw_text: string;
  normalized_text: string;
  parser_version: string;
  field: SemanticFieldName;
  source: "semantic_local" | "disabled_fallback" | "empty";
  provenance: SemanticParseProvenance;
  status: SemanticParseStatus;
  cacheHit: boolean;
  fallbackUsed: boolean;
  signals: SemanticSignal[];
  activeCodes: Record<string, boolean>;
  negatedCodes: Record<string, boolean>;
  conflicts: NutritionAuditReason[];
  confidence: number;
}

export interface ParseNutritionTextOptions {
  field?: SemanticFieldName;
  enabled?: boolean;
  parserVersion?: string;
  useCache?: boolean;
  activeAllergies?: string[];
  activeReligiousRules?: string[];
  dietaryPattern?: CorePhysiologyProfile["foodSources"]["dietaryPattern"];
}

/* -------------------------------------------------------------------------- */
/* Local Date Helper (prevents UTC midnight drift)                             */
/* -------------------------------------------------------------------------- */

export const formatLocalIsoDate = (date: Date = new Date()): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

/* -------------------------------------------------------------------------- */
/* EN / AR Normalization + Abbreviation Expansion                              */
/* -------------------------------------------------------------------------- */

const ARABIC_INDIC_DIGIT_MAP: Record<string, string> = {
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
};

const ABBREVIATION_RULES: [RegExp, string][] = [
  [/\bt2d\b|\bt2dm\b/g, "type 2 diabetes"],
  [/\bt1d\b|\bt1dm\b/g, "type 1 diabetes"],
  [/\bhba1c\b/g, "hba1c"],
  [/\bhtn\b/g, "hypertension"],
  [/\bbp\b/g, "blood pressure"],
  [/\bchf\b/g, "heart failure"],
  [/\bckd\b/g, "kidney disease"],
  [/\bibs\b/g, "ibs"],
  [/\bgerd\b/g, "acid reflux"],
  [/\bnafld\b|\bmasld\b/g, "fatty liver"],
  [/\bpcos\b/g, "pcos"],
  [/\bvit\s*d\b/g, "vitamin d"],
  [/\bvit\s*b12\b/g, "vitamin b12"],
  [/\bvit\s*c\b/g, "vitamin c"],
  [/\bgf\b/g, "gluten free"],
  [/\bdf\b/g, "dairy free"],
  [/\bveggie\b|\bveg\b/g, "vegetarian"],
  [/\bwo\b/g, "workout"],
  [/\bbrkfst\b/g, "breakfast"],
  [/\bcaff\b/g, "caffeine"],
  [/\bmeds\b/g, "medications"],
  [/\bram\b|\brmdn\b/g, "ramadan"],
  [/\bsuh\b/g, "suhoor"],
  [/\biftr\b/g, "iftar"],
  [/\bintermit(?:tent)?\s*fast(?:ing)?\b|\b16\s*:\s*8\b|\bomad\b/g, "intermittent fasting"],
  [/\bم\.?\s*ليلي\b/g, "مناوبة ليلية"],
];

export const normalizeNutritionText = (raw: string): string => {
  if (typeof raw !== "string") return "";
  let s = raw.trim().toLowerCase();
  if (!s) return "";

  // Convert Arabic-Indic digits to ASCII
  s = s.replace(/[٠-٩]/g, (ch) => ARABIC_INDIC_DIGIT_MAP[ch] ?? ch);

  // Strip Arabic diacritics (tashkeel) and tatweel
  s = s.replace(/[\u064B-\u065F\u0670\u0640]/g, "");

  // Normalize Arabic letter variants
  s = s
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه");

  // Normalize common English typo-like elongated characters (e.g. "diabetesss" -> "diabetess")
  s = s.replace(/([a-z\u0621-\u064A])\1{2,}/g, "$1$1");

  // Normalize hyphens/underscores/slashes to spaces for token matching (keep times like 16:8 and 21:30)
  s = s.replace(/[-_/]+/g, " ");

  // Expand abbreviations
  for (const [re, replacement] of ABBREVIATION_RULES) {
    s = s.replace(re, replacement);
  }

  // Collapse whitespace
  s = s.replace(/\s+/g, " ").trim();
  return s;
};

/* -------------------------------------------------------------------------- */
/* Bounded Damerau-Levenshtein Fuzzy Matching                                  */
/* -------------------------------------------------------------------------- */

const damerauLevenshtein = (a: string, b: string, maxDist: number): number => {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  if (a === b) return 0;

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let val = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        val = Math.min(val, dp[i - 2][j - 2] + 1);
      }
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[m][n];
};

/* -------------------------------------------------------------------------- */
/* Clause Segmentation & Negation / Double-Negation Resolution                 */
/* -------------------------------------------------------------------------- */

const CLAUSE_SPLIT_RE =
  /[.;,،؛\n]+|\b(?:but|except|however|although|yet|while|whereas)\b|(?:^|\s)(?:لكن|ولكن|بس|إلا|الا|ماعدا|غير ان|رغم ان)(?=\s|$)/g;

const DOUBLE_NEG_RE =
  /\b(?:not\s+without|not\s+free\s+(?:of|from)|not\s+non|never\s+without|cant?\s+deny|cannot\s+deny|not\s+un|no\s+lack\s+of|not\s+cancel(?:ing|ling)?|don'?t\s+(?:cancel|remove|drop|override|ignore)|do\s+not\s+(?:cancel|remove|drop|override|ignore)|refus(?:e|es|ed|ing)\s+to\s+(?:cancel|remove|drop|override|ignore)|never\s+(?:cancel|remove|drop|override|ignore)|won'?t\s+(?:cancel|remove|drop|override|ignore)|will\s+not\s+(?:cancel|remove|drop|override|ignore))\b|(?:^|\s)(?:مش\s+بدون|مو\s+بدون|ليس\s+بدون|لست\s+بدون|ما\s*انكر|لا\s+انكر|مش\s+خالي\s+من|غير\s+خالي\s+من|مو\s+خالي\s+من|لا\s+اخلو\s+من|لا\s+الغي|لن\s+الغي|مش\s+هلغي|مو\s+هلغي|ما\s+الغي|ارفض\s+الغاء|رفض\s+الغاء|لا\s+تحذف|لا\s+تلغي|لا\s+توقف)(?=\s|$)/;

const NEGATION_CUES_RE =
  /\b(?:no|not|never|without|none|free\s+of|free\s+from|deny|denies|negative\s+for|resolved|stopped|stop|no\s+longer|avoid|avoiding|dont|don't|doesnt|doesn't|didnt|didn't|wont|won't|isnt|isn't|arent|aren't)\b|(?:^|\s)(?:لا|ما|مش|مو|ليس|ليست|لست|بدون|من\s+غير|بلا|خالي\s+من|خاليه\s+من|سلبي|توقفت\s+عن|بطلت|ما\s*عندي|ماعندي|معنديش|مافي|ما\s*في|مفيش|لا\s+يوجد|ما\s+اعاني|لا\s+اعاني|ما\s+اشرب|لا\s+اشرب|ما\s+اسهر|لا\s+اسهر|ما\s+اتمرن|لا\s+اتمرن|تجنب|اتجنب)(?=\s|$)/;

// Specifically for "dairy free" / "gluten free" / "excluding dairy" / "بدون حليب" which mean exclusion ACTIVE
const EXCLUSION_FREE_RE =
  /\b(?:dairy\s*free|gluten\s*free|nut\s*free|soy\s*free|egg\s*free|shellfish\s*free|sesame\s*free|pork\s*free|alcohol\s*free|meat\s*free|wheat\s*free|milk\s*free|peanut\s*free|fish\s*free|free\s+of|free\s+from|without|avoid|avoiding|exclude|excluding|ban|banned|no\s+dairy|no\s+milk|no\s+gluten|no\s+wheat|no\s+nuts|no\s+peanuts|no\s+shellfish|no\s+fish|no\s+soy|no\s+eggs?|no\s+sesame|no\s+pork|no\s+alcohol)\b|(?:^|\s)(?:خالي\s+من|خاليه\s+من|بدون|من\s+غير|ممنوع|اتجنب|تجنب|استبعاد|استبعد|بلا)(?=\s|$)/;

// Explicit cue required before a bare food word (e.g., "milk", "pork", "peanut") activates an exclusion rule
const EXCLUSION_CUE_RE =
  /\b(?:allerg(?:y|ic|ies)|intoleran(?:ce|t)|celiac|coeliac|free|without|avoid(?:ing)?|exclud(?:e|ing|ed)|ban(?:ned)?|cut\s+out|eliminate|sensitiv(?:e|ity)|cannot\s+eat|can'?t\s+eat|no\s+(?:dairy|milk|cheese|yogurt|gluten|wheat|bread|nuts?|almonds?|walnuts?|cashews?|peanuts?|shellfish|shrimp|fish|soy|eggs?|sesame|pork|bacon|ham|alcohol))\b|(?:^|\s)(?:حساسيه|تحسس|سيلياك|السيلياك|بدون|من\s+غير|خالي|خاليه|ممنوع|تجنب|اتجنب|استبعاد|استبعد|بلا|لا\s+اكل|ما\s+اكل|مش\s+باكل)(?=\s|$)/;

const ALLERGY_NEGATED_RE =
  /\b(?:not\s+allergic|no\s+allergy|no\s+allergies|not\s+intolerant|no\s+intolerance|no\s+longer\s+allergic|outgrew)\b|(?:^|\s)(?:ما\s*عندي\s+حساسيه|ماعندي\s+حساسيه|معنديش\s+حساسيه|لا\s+اعاني\s+من\s+حساسيه|ليست\s+لدي\s+حساسيه|مش\s+عندي\s+حساسيه|مو\s+عندي\s+حساسيه)(?=\s|$)/;

const splitClauses = (normalized: string): string[] =>
  normalized
    .split(CLAUSE_SPLIT_RE)
    .map((c) => c.trim())
    .filter(Boolean);

const resolveClausePolarity = (
  clause: string,
  matchIndex: number,
  matchedSpan: string,
  isExclusionRule: boolean,
): Polarity => {
  // Strictly look backward for negation/prefix cues so sibling tokens do not bleed
  const prefix = clause.slice(Math.max(0, matchIndex - 42), matchIndex);
  const prefixAndSpan = clause.slice(
    Math.max(0, matchIndex - 42),
    matchIndex + matchedSpan.length,
  );
  const suffix = clause.slice(
    matchIndex + matchedSpan.length,
    matchIndex + matchedSpan.length + 12,
  );
  const hasAdjacentFree = /^\s*free\b/.test(suffix);

  // Double negation flips back to affirmed (including refusal-to-cancel-allergy phrases)
  if (DOUBLE_NEG_RE.test(prefix) || DOUBLE_NEG_RE.test(clause)) {
    return "double_negated_affirmed";
  }

  if (isExclusionRule) {
    // Explicit "not allergic to nuts" / "no intolerance" cancels the exclusion
    if (ALLERGY_NEGATED_RE.test(prefix) || ALLERGY_NEGATED_RE.test(prefixAndSpan)) {
      return "negated";
    }
    // "dairy-free", "without pork", "no nuts", "avoid gluten", "excluding dairy" -> exclusion IS affirmed
    if (
      hasAdjacentFree ||
      EXCLUSION_FREE_RE.test(prefix) ||
      EXCLUSION_FREE_RE.test(prefixAndSpan)
    ) {
      return "affirmed";
    }
    // "not vegan" / "مش نباتي" -> negated
    if (NEGATION_CUES_RE.test(prefix)) {
      return "negated";
    }
    return "affirmed";
  }

  // Standard clinical / symptom / context / caffeine rule: negation precedes term
  const strictPrefix = clause.slice(Math.max(0, matchIndex - 38), matchIndex);
  if (NEGATION_CUES_RE.test(strictPrefix)) {
    return "negated";
  }

  return "affirmed";
};

/* -------------------------------------------------------------------------- */
/* Canonical Lexicon                                                           */
/* -------------------------------------------------------------------------- */

interface LexiconRule {
  category: SemanticSignal["category"];
  code: string;
  precedence: PrecedenceTier;
  terms: string[];
  dialectTerms?: string[];
  fuzzyTokens?: string[];
  isExclusionRule?: boolean;
  nonDiagnostic?: boolean;
}

const LEXICON_RULES: LexiconRule[] = [
  /* ---- P1: Allergies & Food Intolerances (FDA Big 9 + cross-contact) ---- */
  {
    category: "allergy",
    code: "allergy_dairy",
    precedence: "P1",
    isExclusionRule: true,
    terms: [
      "dairy allergy",
      "milk allergy",
      "casein",
      "whey allergy",
      "dairy free",
      "no dairy",
      "no milk",
      "حساسيه الحليب",
      "حساسيه الالبان",
      "حساسيه لبن",
      "بدون حليب",
      "بدون البان",
      "خالي من الالبان",
      "خالي من الحليب",
    ],
    dialectTerms: ["dairy", "milk", "حليب", "البان", "لبن", "زبادي", "جبن", "جبنه"],
    fuzzyTokens: ["dairey", "allerggy"],
  },
  {
    category: "allergy",
    code: "allergy_eggs",
    precedence: "P1",
    isExclusionRule: true,
    terms: ["egg allergy", "egg free", "no egg", "no eggs", "حساسيه البيض", "بدون بيض", "خالي من البيض"],
    dialectTerms: ["eggs", "egg", "بيض"],
  },
  {
    category: "allergy",
    code: "allergy_fish",
    precedence: "P1",
    isExclusionRule: true,
    terms: ["fish allergy", "fish free", "no fish", "حساسيه السمك", "بدون سمك", "خالي من السمك"],
    dialectTerms: ["fish", "سمك", "تونه", "سلمون"],
  },
  {
    category: "allergy",
    code: "allergy_shellfish",
    precedence: "P1",
    isExclusionRule: true,
    terms: [
      "shellfish allergy",
      "shrimp allergy",
      "crustacean",
      "shellfish",
      "shellfish free",
      "no shellfish",
      "حساسيه القشريات",
      "حساسيه المحار",
      "حساسيه الجمبري",
      "بدون جمبري",
      "بدون محار",
    ],
    dialectTerms: ["shrimp", "prawn", "crab", "lobster", "جمبري", "روبيان", "محار", "قشريات"],
    fuzzyTokens: ["shelfish", "shrim"],
  },
  {
    category: "allergy",
    code: "allergy_tree_nuts",
    precedence: "P1",
    isExclusionRule: true,
    terms: [
      "tree nut",
      "tree nuts",
      "nut allergy",
      "nut free",
      "no nuts",
      "almond allergy",
      "walnut allergy",
      "cashew allergy",
      "حساسيه المكسرات",
      "بدون مكسرات",
      "خالي من المكسرات",
    ],
    dialectTerms: ["nuts", "almond", "almonds", "walnut", "cashew", "pistachio", "مكسرات", "لوز", "جوز", "كاجو", "فستق"],
  },
  {
    category: "allergy",
    code: "allergy_peanuts",
    precedence: "P1",
    isExclusionRule: true,
    terms: [
      "peanut allergy",
      "peanut free",
      "no peanut",
      "no peanuts",
      "peanut",
      "peanuts",
      "حساسيه الفول السوداني",
      "بدون فول سوداني",
      "فول سوداني",
    ],
    dialectTerms: ["pb", "زبدة فول سوداني", "زبده الفول السوداني", "سوداني"],
    fuzzyTokens: ["peanutt", "peenut"],
  },
  {
    category: "allergy",
    code: "allergy_gluten",
    precedence: "P1",
    isExclusionRule: true,
    terms: [
      "gluten allergy",
      "gluten free",
      "gluten intolerance",
      "wheat allergy",
      "no gluten",
      "no wheat",
      "celiac",
      "coeliac",
      "حساسيه الجلوتين",
      "حساسيه القمح",
      "خالي من الجلوتين",
      "بدون جلوتين",
      "سيلياك",
      "السيلياك",
    ],
    dialectTerms: ["gluten", "wheat", "جلوتين", "غلوتين", "قمح"],
    fuzzyTokens: ["gluteen", "glutin", "celaic", "cealiac"],
  },
  {
    category: "allergy",
    code: "allergy_soy",
    precedence: "P1",
    isExclusionRule: true,
    terms: ["soy allergy", "soy free", "no soy", "soya", "حساسيه الصويا", "بدون صويا", "خالي من الصويا"],
    dialectTerms: ["soy", "tofu", "edamame", "صويا", "توفو"],
  },
  {
    category: "allergy",
    code: "allergy_sesame",
    precedence: "P1",
    isExclusionRule: true,
    terms: ["sesame allergy", "sesame free", "no sesame", "tahini allergy", "حساسيه السمسم", "بدون سمسم"],
    dialectTerms: ["sesame", "tahini", "سمسم", "طحينه"],
  },
  {
    category: "allergy",
    code: "cross_contact_severe",
    precedence: "P1",
    isExclusionRule: true,
    terms: [
      "cross contact",
      "cross contamination",
      "anaphylaxis",
      "anaphylactic",
      "epipen",
      "trace amounts",
      "severe allergy",
      "تلوث متقاطع",
      "صدمه تحسسيه",
      "حساسيه شديده",
    ],
  },

  /* ---- P2: Religious / Ethical Dietary Rules ---- */
  {
    category: "religious_ethical",
    code: "halal",
    precedence: "P2",
    isExclusionRule: true,
    terms: ["halal", "no pork", "pork free", "no alcohol", "حلال", "بدون خنزير", "بدون كحول", "لا اكل الخنزير"],
    dialectTerms: ["pork", "bacon", "ham", "lard", "خنزير", "لحم خنزير"],
  },
  {
    category: "religious_ethical",
    code: "kosher",
    precedence: "P2",
    isExclusionRule: true,
    terms: ["kosher", "كوشير", "كوشر"],
  },
  {
    category: "religious_ethical",
    code: "vegan",
    precedence: "P2",
    isExclusionRule: true,
    terms: ["vegan", "plant based", "نباتي صرف", "فيجان", "نباتي بالكامل"],
    fuzzyTokens: ["vegen", "vegann"],
  },
  {
    category: "religious_ethical",
    code: "vegetarian",
    precedence: "P2",
    isExclusionRule: true,
    terms: ["vegetarian", "meat free", "no meat", "نباتي", "بدون لحم", "بدون لحوم"],
    fuzzyTokens: ["vegeterian", "vegiterian"],
  },
  {
    category: "religious_ethical",
    code: "pescatarian",
    precedence: "P2",
    isExclusionRule: true,
    terms: ["pescatarian", "pescetarian", "بيسكاتيريان", "اسماك فقط"],
  },

  /* ---- P1: Clinical / GI / Medications / Labs ---- */
  {
    category: "clinical",
    code: "diabetesOrInsulinResistance",
    precedence: "P1",
    terms: [
      "diabetes",
      "diabetic",
      "prediabetes",
      "prediabetic",
      "type 2 diabetes",
      "type 1 diabetes",
      "insulin resistance",
      "hba1c",
      "a1c",
      "glucose",
      "blood sugar",
      "metformin",
      "glucophage",
      "insulin",
      "سكري",
      "السكري",
      "السكر",
      "مقاومه انسولين",
      "مقاومه الانسولين",
      "تراكمي",
      "جلوكوز",
      "ميتفورمين",
      "جلوكوفاج",
      "انسولين",
    ],
    fuzzyTokens: ["diabetis", "diabetese", "insuln", "prediabtes"],
  },
  {
    category: "clinical",
    code: "hypertension",
    precedence: "P1",
    terms: [
      "hypertension",
      "high blood pressure",
      "blood pressure",
      "amlodipine",
      "lisinopril",
      "losartan",
      "valsartan",
      "bisoprolol",
      "concor",
      "ضغط",
      "ارتفاع الضغط",
      "الضغط المرتفع",
      "كونكور",
      "ضغطي عالي",
    ],
    fuzzyTokens: ["hypertention", "hypertenshion"],
  },
  {
    category: "clinical",
    code: "dyslipidemia",
    precedence: "P1",
    terms: [
      "cholesterol",
      "ldl",
      "triglyceride",
      "triglycerides",
      "hyperlipidemia",
      "dyslipidemia",
      "statin",
      "atorvastatin",
      "rosuvastatin",
      "lipitor",
      "crestor",
      "كوليسترول",
      "كولسترول",
      "دهون ثلاثيه",
      "الدهون الثلاثيه",
      "ستاتين",
    ],
    fuzzyTokens: ["cholestrol", "cholesteral"],
  },
  {
    category: "clinical",
    code: "anemiaOrLowIron",
    precedence: "P1",
    terms: [
      "anemia",
      "anaemia",
      "iron deficiency",
      "low iron",
      "ferritin",
      "hemoglobin",
      "ferrous",
      "انيميا",
      "فقر دم",
      "فقر الدم",
      "نقص حديد",
      "نقص الحديد",
      "فيريتين",
      "هيموجلوبين",
      "الحديد نازل",
    ],
    fuzzyTokens: ["anemea", "feritin", "hemogloben"],
  },
  {
    category: "clinical",
    code: "kidneyCaution",
    precedence: "P1",
    terms: [
      "kidney disease",
      "renal disease",
      "renal failure",
      "creatinine",
      "egfr",
      "nephropathy",
      "فشل كلوي",
      "مرض الكلي",
      "قصور كلوي",
      "كلوي",
      "كرياتينين",
    ],
  },
  {
    category: "clinical",
    code: "kidneyStones",
    precedence: "P1",
    terms: [
      "kidney stone",
      "kidney stones",
      "renal stone",
      "nephrolithiasis",
      "oxalate",
      "حصوه",
      "حصوات",
      "حصي الكلي",
      "اوكسالات",
    ],
  },
  {
    category: "clinical",
    code: "gout",
    precedence: "P1",
    terms: ["gout", "uric acid", "hyperuricemia", "نقرس", "النقرس", "حمض اليوريك", "املاح النقرس"],
  },
  {
    category: "clinical",
    code: "thyroid",
    precedence: "P1",
    terms: [
      "thyroid",
      "hypothyroid",
      "hyperthyroid",
      "hashimoto",
      "tsh",
      "levothyroxine",
      "euthyrox",
      "synthroid",
      "غده درقيه",
      "الغده الدرقيه",
      "خمول الغده",
      "ثايروكسين",
      "يوثيروكس",
    ],
    fuzzyTokens: ["thyriod", "hypothyriod"],
  },
  {
    category: "clinical",
    code: "celiac",
    precedence: "P1",
    terms: [
      "celiac",
      "coeliac",
      "gluten intolerance",
      "gluten allergy",
      "gluten free",
      "سيلياك",
      "السيلياك",
      "حساسيه الجلوتين",
      "حساسيه القمح",
      "خالي من الجلوتين",
    ],
  },
  {
    category: "clinical",
    code: "lactoseIntolerance",
    precedence: "P1",
    terms: [
      "lactose",
      "lactose intolerant",
      "milk intolerance",
      "dairy intolerance",
      "لاكتوز",
      "حساسيه اللاكتوز",
      "حساسيه الحليب",
      "عدم تحمل الحليب",
      "عدم تحمل اللاكتوز",
    ],
    fuzzyTokens: ["lactos", "lactosee"],
  },
  {
    category: "clinical",
    code: "giRefluxOrIbs",
    precedence: "P1",
    terms: [
      "acid reflux",
      "reflux",
      "gastritis",
      "ulcer",
      "ibs",
      "bloating",
      "constipation",
      "diarrhea",
      "fodmap",
      "ارتجاع",
      "معده",
      "حموضه",
      "قولون",
      "القولون العصبي",
      "انتفاخ",
      "امساك",
      "اسهال",
      "غثيان",
    ],
    fuzzyTokens: ["refluxe", "bloeting", "diarhea", "constipaton"],
  },
  {
    category: "clinical",
    code: "fattyLiver",
    precedence: "P1",
    terms: [
      "fatty liver",
      "nash",
      "steatosis",
      "elevated alt",
      "elevated ast",
      "دهون الكبد",
      "كبد دهني",
      "الكبد الدهني",
      "تشحم الكبد",
    ],
  },
  {
    category: "clinical",
    code: "osteoporosis",
    precedence: "P1",
    terms: ["osteoporosis", "osteopenia", "low bone density", "bone loss", "هشاشه العظام", "هشاشه", "نقص كثافه العظام"],
  },
  {
    category: "clinical",
    code: "migraine",
    precedence: "P1",
    terms: ["migraine", "chronic headache", "cluster headache", "شقيقه", "الشقيقه", "صداع نصفي", "الصداع النصفي"],
  },
  {
    category: "clinical",
    code: "heartFailure",
    precedence: "P1",
    terms: [
      "heart failure",
      "edema",
      "oedema",
      "fluid retention",
      "water retention",
      "قصور القلب",
      "فشل القلب",
      "احتباس السوائل",
      "تورم",
      "وذمه",
    ],
  },
  {
    category: "clinical",
    code: "gallbladderCare",
    precedence: "P1",
    terms: ["gallstone", "gallstones", "gallbladder", "cholecystectomy", "biliary", "مراره", "المراره", "حصوات المراره", "استئصال المراره"],
  },
  {
    category: "clinical",
    code: "pcos",
    precedence: "P1",
    terms: ["pcos", "polycystic ovary", "polycystic", "تكيس المبايض", "تكيسات"],
  },
  {
    category: "clinical",
    code: "vitaminDLow",
    precedence: "P1",
    terms: ["vitamin d", "25 oh", "low vit d", "فيتامين د", "نقص فيتامين د"],
  },
  {
    category: "medication",
    code: "glp1Medication",
    precedence: "P1",
    terms: [
      "ozempic",
      "wegovy",
      "mounjaro",
      "zepbound",
      "saxenda",
      "rybelsus",
      "semaglutide",
      "tirzepatide",
      "liraglutide",
      "glp 1",
      "glp1",
      "اوزمبيك",
      "ويغوفي",
      "مونجارو",
      "ساكسيندا",
      "سيماجلوتايد",
      "تيرزيباتايد",
    ],
  },
  {
    category: "medication",
    code: "warfarinOrAnticoagulant",
    precedence: "P1",
    terms: ["warfarin", "coumadin", "marevan", "وارفارين", "كومادين", "ماريفان"],
  },
  {
    category: "medication",
    code: "corticosteroids",
    precedence: "P1",
    terms: [
      "prednisone",
      "prednisolone",
      "cortisone",
      "dexamethasone",
      "hydrocortisone",
      "steroid",
      "كورتيزون",
      "بريدنيزون",
      "بريدنيزولون",
      "ديكساميثازون",
      "ستيرويد",
    ],
  },
  {
    category: "medication",
    code: "ppiOrMetforminB12",
    precedence: "P1",
    terms: [
      "omeprazole",
      "pantoprazole",
      "esomeprazole",
      "lansoprazole",
      "nexium",
      "losec",
      "controloc",
      "ppi",
      "metformin",
      "glucophage",
      "اوميبرازول",
      "بانتوبرازول",
      "ايزوميبرازول",
      "نكسيوم",
      "كونترولوك",
      "ميتفورمين",
      "جلوكوفاج",
    ],
  },
  {
    category: "medication",
    code: "grapefruitSensitiveMed",
    precedence: "P1",
    terms: [
      "atorvastatin",
      "simvastatin",
      "lovastatin",
      "lipitor",
      "zocor",
      "nifedipine",
      "felodipine",
      "amlodipine",
      "cyclosporine",
      "tacrolimus",
      "اتورفاستاتين",
      "سيمفاستاتين",
      "ليبيتور",
      "نيفيديبين",
      "املوديبين",
    ],
  },
  {
    category: "medication",
    code: "antibiotics",
    precedence: "P1",
    terms: [
      "antibiotic",
      "antibiotics",
      "amoxicillin",
      "azithromycin",
      "ciprofloxacin",
      "levofloxacin",
      "doxycycline",
      "tetracycline",
      "augmentin",
      "clarithromycin",
      "مضاد حيوي",
      "مضادات حيويه",
      "اوغمنتين",
      "اموكسيسيلين",
      "سيبروفلوكساسين",
      "دوكسيسيكلين",
      "ازيثروميسين",
    ],
  },

  /* ---- Day / Workload / Schedule Context ---- */
  {
    category: "day_context",
    code: "ramadanFasting",
    precedence: "P2",
    terms: [
      "ramadan",
      "suhoor",
      "suhur",
      "sahoor",
      "iftar",
      "رمضان",
      "سحور",
      "افطار صائم",
      "صيام رمضان",
      "صائم",
      "صيام اسلامي",
      "فطور صائم",
      "صايم",
    ],
    fuzzyTokens: ["ramdan", "ramadhan", "suhoor"],
  },
  {
    category: "day_context",
    code: "intermittentFasting",
    precedence: "P3",
    terms: ["intermittent fasting", "fasting window", "fasting", "صيام متقطع", "صيام"],
  },
  {
    category: "day_context",
    code: "nightShift",
    precedence: "P3",
    terms: [
      "night shift",
      "shift work",
      "graveyard shift",
      "overnight shift",
      "مناوبه ليليه",
      "شفت ليلي",
      "عمل ليلي",
      "دوام ليلي",
      "ورديه ليليه",
    ],
  },
  {
    category: "day_context",
    code: "heavyLateDinnerNote",
    precedence: "P4",
    terms: [
      "late dinner",
      "heavy dinner",
      "midnight",
      "night dinner",
      "late meal",
      "عشاء ثقيل",
      "عشاء متاخر",
      "اكل متاخر",
      "تعشيت متاخر",
    ],
  },
  {
    category: "day_context",
    code: "heavyTraining",
    precedence: "P3",
    terms: [
      "heavy training",
      "extra session",
      "double session",
      "leg day",
      "heavy labor",
      "long run",
      "تمرين ثقيل",
      "حصه اضافيه",
      "تمرينين",
      "شغل ثقيل",
      "مجهود عالي",
    ],
  },
  {
    category: "day_context",
    code: "travel",
    precedence: "P4",
    terms: ["travel", "traveling", "flight", "airport", "road trip", "سفر", "مسافر", "رحله", "مطار"],
  },
  {
    category: "day_context",
    code: "deload",
    precedence: "P3",
    terms: ["deload", "recovery week", "light week", "rest week", "تخفيف", "اسبوع استشفاء", "اسبوع راحه"],
  },
  {
    category: "day_context",
    code: "sleepDebt",
    precedence: "P3",
    terms: ["sleep debt", "poor sleep", "insomnia", "no sleep", "قله نوم", "ارق", "ما نمت", "سهران"],
  },
  {
    category: "day_context",
    code: "highStress",
    precedence: "P3",
    terms: ["high stress", "stressed", "burnout", "anxious", "توتر", "ضغط نفسي", "مضغوط"],
  },

  /* ---- Practical Constraints ---- */
  {
    category: "practical",
    code: "budgetConstraint",
    precedence: "P4",
    terms: ["budget", "cheap", "affordable", "low cost", "ميزانيه", "اقتصادي", "رخيص"],
  },
  {
    category: "practical",
    code: "lowPrepTime",
    precedence: "P4",
    terms: ["no time", "quick meal", "ready meal", "prep time", "meal prep", "جاهز", "سريع", "ما عندي وقت", "وجبات جاهزه"],
  },

  /* ---- Non-diagnostic Symptom / Micronutrient Cues ---- */
  {
    category: "symptom_cue",
    code: "dehydrationSymptom",
    precedence: "P1",
    nonDiagnostic: true,
    terms: ["dehydration", "dehydrated", "thirst", "thirsty", "dry mouth", "جفاف", "عطش", "عطشان", "فم جاف"],
    fuzzyTokens: ["dehydrat", "dehydrted"],
  },
  {
    category: "symptom_cue",
    code: "dizzinessSymptom",
    precedence: "P1",
    nonDiagnostic: true,
    terms: ["dizzy", "dizziness", "vertigo", "lightheaded", "lightheadedness", "دوار", "دوخه", "دايخ"],
    fuzzyTokens: ["dizzines", "dizzyness"],
  },
  {
    category: "symptom_cue",
    code: "fatigueCue",
    precedence: "P3",
    nonDiagnostic: true,
    terms: ["fatigue", "fatigued", "exhausted", "tired", "weakness", "ارهاق", "تعب", "تعبان", "خمول", "هزل"],
  },
  {
    category: "symptom_cue",
    code: "crampsCue",
    precedence: "P3",
    nonDiagnostic: true,
    terms: ["cramp", "cramps", "muscle cramp", "spasm", "تشنج", "شد عضلي", "تقلصات"],
  },
  {
    category: "symptom_cue",
    code: "pallorCue",
    precedence: "P3",
    nonDiagnostic: true,
    terms: ["pale", "pallor", "شحوب", "شاحب"],
  },
  {
    category: "symptom_cue",
    code: "headacheCue",
    precedence: "P1",
    nonDiagnostic: true,
    terms: ["headache", "migraine", "صداع", "شقيقه", "راسي يوجعني"],
  },
  {
    category: "symptom_cue",
    code: "giSymptomsCue",
    precedence: "P1",
    nonDiagnostic: true,
    terms: [
      "stomach",
      "nausea",
      "bloating",
      "bloat",
      "reflux",
      "diarrhea",
      "constipation",
      "gi",
      "معده",
      "غثيان",
      "انتفاخ",
      "ارتجاع",
      "اسهال",
      "امساك",
      "قولون",
      "بطني",
    ],
  },
  {
    category: "symptom_cue",
    code: "suspectedDeficiencyCue",
    precedence: "P3",
    nonDiagnostic: true,
    terms: ["deficiency", "deficient", "low b12", "low iron", "low zinc", "low magnesium", "نقص فيتامين", "نقص معدن", "نقص حديد", "نقص زنك", "نقص مغنيسيوم"],
  },

  /* ---- Caffeine cues ---- */
  {
    category: "caffeine",
    code: "lateCaffeineText",
    precedence: "P3",
    terms: [
      "evening",
      "night",
      "late",
      "after dinner",
      "مساء",
      "ليل",
      "متاخر",
      "العشاء",
      "بالليل",
      "بليل",
    ],
  },

  /* ---- Swap / Addition cues (for conflict checking against P1/P2) ---- */
  {
    category: "swap_request",
    code: "request_add_dairy",
    precedence: "P4",
    terms: ["add milk", "add cheese", "add yogurt", "swap for milk", "swap with cheese", "whey protein", "ضيف حليب", "اضف حليب", "ضيف جبن", "استبدل بزبادي", "واي بروتين", "شربت حليب", "اكله جبن"],
  },
  {
    category: "swap_request",
    code: "request_add_gluten",
    precedence: "P4",
    terms: ["add bread", "add wheat", "add pasta", "swap for bread", "ضيف خبز", "اضف خبز", "ضيف مكرونه", "استبدل بخبز"],
  },
  {
    category: "swap_request",
    code: "request_add_peanuts",
    precedence: "P4",
    terms: ["add peanut", "add peanut butter", "swap for peanut", "ضيف فول سوداني", "اضف فول سوداني", "زبده الفول السوداني"],
  },
  {
    category: "swap_request",
    code: "request_add_nuts",
    precedence: "P4",
    terms: ["add almond", "add almonds", "add nuts", "add walnut", "add cashew", "ضيف مكسرات", "اضف لوز", "ضيف كاجو"],
  },
  {
    category: "swap_request",
    code: "request_add_shellfish",
    precedence: "P4",
    terms: ["add shrimp", "add shellfish", "swap for shrimp", "ضيف جمبري", "اضف روبيان", "ضيف محار"],
  },
  {
    category: "swap_request",
    code: "request_add_pork",
    precedence: "P4",
    terms: ["add pork", "add bacon", "add ham", "ضيف لحم خنزير", "اضف خنزير"],
  },
];

/* -------------------------------------------------------------------------- */
/* Conflict Detection (P1 / P2 ALWAYS block silent P3/P4 swaps/overrides)      */
/* -------------------------------------------------------------------------- */

const CONFLICT_MAP: {
  requestCode: string;
  guardCodes: string[];
  guardPrecedence: PrecedenceTier;
  reasonKey: string;
  detail: string;
}[] = [
  {
    requestCode: "request_add_dairy",
    guardCodes: ["allergy_dairy", "lactoseIntolerance", "vegan"],
    guardPrecedence: "P1",
    reasonKey: "nutritionSystem.conflicts.dairyBlocked",
    detail: "Requested dairy addition conflicts with active dairy exclusion/allergy/vegan rule.",
  },
  {
    requestCode: "request_add_gluten",
    guardCodes: ["allergy_gluten", "celiac"],
    guardPrecedence: "P1",
    reasonKey: "nutritionSystem.conflicts.glutenBlocked",
    detail: "Requested wheat/gluten addition conflicts with active gluten/celiac exclusion.",
  },
  {
    requestCode: "request_add_peanuts",
    guardCodes: ["allergy_peanuts"],
    guardPrecedence: "P1",
    reasonKey: "nutritionSystem.conflicts.peanutsBlocked",
    detail: "Requested peanut addition conflicts with active peanut allergy.",
  },
  {
    requestCode: "request_add_nuts",
    guardCodes: ["allergy_tree_nuts"],
    guardPrecedence: "P1",
    reasonKey: "nutritionSystem.conflicts.nutsBlocked",
    detail: "Requested tree nut addition conflicts with active tree nut allergy.",
  },
  {
    requestCode: "request_add_shellfish",
    guardCodes: ["allergy_shellfish"],
    guardPrecedence: "P1",
    reasonKey: "nutritionSystem.conflicts.shellfishBlocked",
    detail: "Requested shellfish addition conflicts with active shellfish allergy.",
  },
  {
    requestCode: "request_add_pork",
    guardCodes: ["halal", "kosher", "vegan", "vegetarian"],
    guardPrecedence: "P2",
    reasonKey: "nutritionSystem.conflicts.porkBlocked",
    detail: "Requested pork addition conflicts with religious/ethical dietary rule.",
  },
];

export const detectPrecedenceConflicts = (
  activeCodes: Record<string, boolean>,
  rawText: string,
  options?: {
    activeAllergies?: string[];
    activeReligiousRules?: string[];
    dietaryPattern?: CorePhysiologyProfile["foodSources"]["dietaryPattern"];
  },
): NutritionAuditReason[] => {
  const combinedGuards: Record<string, boolean> = { ...activeCodes };

  for (const a of options?.activeAllergies ?? []) {
    const k = normalizeNutritionText(a);
    if (k.includes("dairy") || k.includes("milk") || k.includes("حليب")) {
      combinedGuards.allergy_dairy = true;
    }
    if (k.includes("gluten") || k.includes("wheat") || k.includes("جلوتين")) {
      combinedGuards.allergy_gluten = true;
    }
    if (k.includes("peanut") || k.includes("سوداني")) {
      combinedGuards.allergy_peanuts = true;
    }
    if (k.includes("nut") || k.includes("مكسرات")) {
      combinedGuards.allergy_tree_nuts = true;
    }
    if (k.includes("shellfish") || k.includes("shrimp") || k.includes("جمبري") || k.includes("محار")) {
      combinedGuards.allergy_shellfish = true;
    }
    if (k.includes("egg") || k.includes("بيض")) combinedGuards.allergy_eggs = true;
    if (k.includes("fish") || k.includes("سمك")) combinedGuards.allergy_fish = true;
    if (k.includes("soy") || k.includes("صويا")) combinedGuards.allergy_soy = true;
    if (k.includes("sesame") || k.includes("سمسم")) combinedGuards.allergy_sesame = true;
  }

  for (const r of options?.activeReligiousRules ?? []) {
    const k = normalizeNutritionText(r);
    if (k.includes("halal") || k.includes("حلال")) combinedGuards.halal = true;
    if (k.includes("kosher") || k.includes("كوش")) combinedGuards.kosher = true;
  }

  if (options?.dietaryPattern === "vegan") combinedGuards.vegan = true;
  if (options?.dietaryPattern === "vegetarian") combinedGuards.vegetarian = true;

  const conflicts: NutritionAuditReason[] = [];
  const nowIso = new Date().toISOString();

  for (const rule of CONFLICT_MAP) {
    if (!activeCodes[rule.requestCode]) continue;
    const matchedGuard = rule.guardCodes.find((g) => combinedGuards[g]);
    if (matchedGuard) {
      conflicts.push({
        id: `conflict_${rule.requestCode}_${matchedGuard}`,
        code: `${rule.requestCode}_vs_${matchedGuard}`,
        status: "needs_confirmation",
        precedence: rule.guardPrecedence,
        messageKey: rule.reasonKey,
        detail: rule.detail,
        rawText: rawText.slice(0, 160),
        parserVersion: SEMANTIC_PARSER_VERSION,
        timestamp: nowIso,
      });
    }
  }

  return conflicts;
};

/* -------------------------------------------------------------------------- */
/* Bounded LRU Cache                                                           */
/* -------------------------------------------------------------------------- */

const parserCache = new Map<string, SemanticParseResult>();
let parserCacheHits = 0;
let parserCacheMisses = 0;

export const clearSemanticParserCache = (): void => {
  parserCache.clear();
  parserCacheHits = 0;
  parserCacheMisses = 0;
};

export const getSemanticParserCacheStats = (): {
  size: number;
  maxSize: number;
  hits: number;
  misses: number;
} => ({
  size: parserCache.size,
  maxSize: MAX_PARSER_CACHE_SIZE,
  hits: parserCacheHits,
  misses: parserCacheMisses,
});

const setBoundedCache = (key: string, value: SemanticParseResult): void => {
  if (parserCache.has(key)) {
    parserCache.delete(key);
  } else if (parserCache.size >= MAX_PARSER_CACHE_SIZE) {
    const oldestKey = parserCache.keys().next().value;
    if (oldestKey !== undefined) parserCache.delete(oldestKey);
  }
  parserCache.set(key, value);
};

/* -------------------------------------------------------------------------- */
/* Term Matcher                                                                */
/* -------------------------------------------------------------------------- */

const BARE_FOOD_EXCLUSION_TERMS = new Set<string>([
  "peanut",
  "peanuts",
  "فول سوداني",
  "shellfish",
]);

const findTermInClause = (
  clause: string,
  clauseTokens: string[],
  rule: LexiconRule,
): {
  matchedSpan: string;
  index: number;
  method: SemanticSignal["matchMethod"];
  confidence: number;
  requiresExclusionCue: boolean;
} | null => {
  // 1. Exact/normalized multi-word or phrase search
  for (const rawTerm of rule.terms) {
    const term = normalizeNutritionText(rawTerm);
    if (!term) continue;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const isAscii = /^[a-z0-9 ]+$/.test(term);
    const re = isAscii
      ? new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`)
      : new RegExp(escaped);
    const match = re.exec(clause);
    if (match) {
      const leadingSpace = match[0].startsWith(" ") ? 1 : 0;
      return {
        matchedSpan: term,
        index: match.index + leadingSpace,
        method: rawTerm === term ? "exact" : "normalized",
        confidence: isAscii ? 0.94 : 0.92,
        requiresExclusionCue:
          Boolean(rule.isExclusionRule) && BARE_FOOD_EXCLUSION_TERMS.has(term),
      };
    }
  }

  // 2. Dialect terms (for exclusion rules, bare food dialect terms require an explicit exclusion cue)
  if (rule.dialectTerms) {
    for (const rawTerm of rule.dialectTerms) {
      const term = normalizeNutritionText(rawTerm);
      if (!term) continue;
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const isAscii = /^[a-z0-9 ]+$/.test(term);
      const re = isAscii
        ? new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`)
        : new RegExp(escaped);
      const match = re.exec(clause);
      if (match) {
        const leadingSpace = match[0].startsWith(" ") ? 1 : 0;
        return {
          matchedSpan: term,
          index: match.index + leadingSpace,
          method: "dialect",
          confidence: 0.82,
          requiresExclusionCue: Boolean(rule.isExclusionRule),
        };
      }
    }
  }

  // 3. Fuzzy typo matching on individual tokens
  if (rule.fuzzyTokens && rule.fuzzyTokens.length > 0) {
    const targets = [
      ...rule.fuzzyTokens.map(normalizeNutritionText),
      ...rule.terms
        .map(normalizeNutritionText)
        .filter((t) => !t.includes(" ") && t.length >= 6),
    ];
    for (let i = 0; i < clauseTokens.length; i++) {
      const tok = clauseTokens[i];
      if (tok.length < 5) continue;
      const maxDist = tok.length >= 8 ? 2 : 1;
      for (const target of targets) {
        if (target.length < 5) continue;
        if (damerauLevenshtein(tok, target, maxDist) <= maxDist) {
          return {
            matchedSpan: tok,
            index: Math.max(0, clause.indexOf(tok)),
            method: "fuzzy",
            confidence: maxDist === 1 ? 0.78 : 0.68,
            requiresExclusionCue: false,
          };
        }
      }
    }
  }

  return null;
};

/* -------------------------------------------------------------------------- */
/* Primary Entrypoint                                                          */
/* -------------------------------------------------------------------------- */

export const parseNutritionText = (
  rawText: string | null | undefined,
  options: ParseNutritionTextOptions = {},
): SemanticParseResult => {
  const safeRaw = typeof rawText === "string" ? rawText : "";
  const field: SemanticFieldName = options.field ?? "general";
  const parserVersion = options.parserVersion ?? SEMANTIC_PARSER_VERSION;
  const enabled = options.enabled !== false;
  const useCache = options.useCache !== false;

  if (!enabled) {
    return {
      raw_text: safeRaw,
      normalized_text: normalizeNutritionText(safeRaw),
      parser_version: parserVersion,
      field,
      source: "disabled_fallback",
      provenance: "disabled_fallback",
      status: "fallback",
      cacheHit: false,
      fallbackUsed: true,
      signals: [],
      activeCodes: {},
      negatedCodes: {},
      conflicts: [],
      confidence: 0,
    };
  }

  const normalized = normalizeNutritionText(safeRaw);
  if (!normalized) {
    return {
      raw_text: safeRaw,
      normalized_text: "",
      parser_version: parserVersion,
      field,
      source: "empty",
      provenance: "empty",
      status: "empty",
      cacheHit: false,
      fallbackUsed: false,
      signals: [],
      activeCodes: {},
      negatedCodes: {},
      conflicts: [],
      confidence: 1,
    };
  }

  const cacheKey = `${parserVersion}::${field}::${normalized}`;
  const hasConflictGuards =
    (options.activeAllergies?.length ?? 0) > 0 ||
    (options.activeReligiousRules?.length ?? 0) > 0 ||
    Boolean(options.dietaryPattern);

  if (useCache && !hasConflictGuards && parserCache.has(cacheKey)) {
    parserCacheHits += 1;
    const cached = parserCache.get(cacheKey)!;
    // Refresh LRU position
    parserCache.delete(cacheKey);
    parserCache.set(cacheKey, cached);
    return {
      ...cached,
      raw_text: safeRaw,
      cacheHit: true,
    };
  }

  if (useCache && !hasConflictGuards) {
    parserCacheMisses += 1;
  }

  const clauses = splitClauses(normalized);
  const signals: SemanticSignal[] = [];
  const activeCodes: Record<string, boolean> = {};
  const negatedCodes: Record<string, boolean> = {};

  for (const clause of clauses) {
    const tokens = clause.split(/\s+/).filter(Boolean);
    for (const rule of LEXICON_RULES) {
      const hit = findTermInClause(clause, tokens, rule);
      if (!hit) continue;

      // Avoid false-positive self-conflicts: bare food words (e.g. "add milk", "add pork bacon",
      // "ate peanut butter") must NOT self-activate an allergy/halal exclusion unless an explicit
      // exclusion/allergy/negation/double-negation cue exists in the same clause.
      if (
        hit.requiresExclusionCue &&
        !EXCLUSION_CUE_RE.test(clause) &&
        !ALLERGY_NEGATED_RE.test(clause) &&
        !DOUBLE_NEG_RE.test(clause)
      ) {
        continue;
      }

      // Avoid treating "empty stomach" as a GI symptom cue
      if (
        rule.code === "giSymptomsCue" &&
        hit.matchedSpan === "stomach" &&
        /\bempty\s+stomach\b/.test(clause)
      ) {
        continue;
      }

      const polarity = resolveClausePolarity(
        clause,
        hit.index,
        hit.matchedSpan,
        Boolean(rule.isExclusionRule),
      );
      const isActive = polarity !== "negated";

      // If an allergy/exclusion is explicitly negated in its clause, record as negated;
      // otherwise active takes priority over prior weaker negation across clauses.
      if (isActive) {
        activeCodes[rule.code] = true;
      } else if (!activeCodes[rule.code]) {
        negatedCodes[rule.code] = true;
      }

      signals.push({
        category: rule.category,
        code: rule.code,
        precedence: rule.precedence,
        polarity,
        active: isActive,
        confidence: hit.confidence,
        matchedSpan: hit.matchedSpan,
        matchMethod: hit.method,
        nonDiagnostic: rule.nonDiagnostic,
      });
    }
  }

  // Handle plain kidney mention without kidney stones
  if (
    !activeCodes.kidneyCaution &&
    !activeCodes.kidneyStones &&
    !negatedCodes.kidneyCaution &&
    /(?:^|\s)(?:kidney|كلي|الكلي)(?=\s|$)/.test(normalized) &&
    !/(?:stone|stones|حصو|حصي)/.test(normalized)
  ) {
    activeCodes.kidneyCaution = true;
    signals.push({
      category: "clinical",
      code: "kidneyCaution",
      precedence: "P1",
      polarity: "affirmed",
      active: true,
      confidence: 0.72,
      matchedSpan: "kidney",
      matchMethod: "normalized",
    });
  }

  const conflicts = detectPrecedenceConflicts(activeCodes, safeRaw, {
    activeAllergies: options.activeAllergies,
    activeReligiousRules: options.activeReligiousRules,
    dietaryPattern: options.dietaryPattern,
  });

  const avgConfidence =
    signals.length > 0
      ? Math.round(
          (signals.reduce((s, sig) => s + sig.confidence, 0) / signals.length) *
            100,
        ) / 100
      : 0;

  const result: SemanticParseResult = {
    raw_text: safeRaw,
    normalized_text: normalized,
    parser_version: parserVersion,
    field,
    source: "semantic_local",
    provenance: "local_semantic_lexicon",
    status: conflicts.length > 0 ? "needs_confirmation" : "ok",
    cacheHit: false,
    fallbackUsed: false,
    signals,
    activeCodes,
    negatedCodes,
    conflicts,
    confidence: avgConfidence,
  };

  if (useCache && !hasConflictGuards) {
    setBoundedCache(cacheKey, result);
  }

  return result;
};

/* -------------------------------------------------------------------------- */
/* Semantic Sport Classifier (EN / AR / dialects / typos)                      */
/* -------------------------------------------------------------------------- */

const SPORT_KEYWORDS: { type: Tier2ExerciseType; patterns: string[] }[] = [
  {
    type: "endurance",
    patterns: [
      "run",
      "running",
      "jog",
      "marathon",
      "swim",
      "swimming",
      "cycl",
      "bike",
      "rowing",
      "cardio",
      "walk",
      "hiking",
      "جري",
      "ركض",
      "ماراثون",
      "سباحه",
      "دراجه",
      "كارديو",
      "تجديف",
      "مشي",
    ],
  },
  {
    type: "resistance",
    patterns: [
      "gym",
      "lift",
      "lifting",
      "weights",
      "strength",
      "resistance",
      "bodybuilding",
      "powerlifting",
      "calisthenics",
      "hypertrophy",
      "حديد",
      "جيم",
      "مقاومه",
      "اثقال",
      "كمال اجسام",
      "باورلفتنج",
      "كاليسثنكس",
    ],
  },
  {
    type: "explosive",
    patterns: [
      "sprint",
      "plyo",
      "hiit",
      "crossfit",
      "boxing",
      "mma",
      "kickboxing",
      "karate",
      "taekwondo",
      "muay thai",
      "ملاكمه",
      "كروس فت",
      "هيت",
      "سبرنت",
      "قتال",
      "كيك بوكسينج",
      "فنون قتاليه",
    ],
  },
  {
    type: "mixed",
    patterns: [
      "football",
      "soccer",
      "basketball",
      "tennis",
      "padel",
      "volleyball",
      "handball",
      "squash",
      "circuit",
      "كره قدم",
      "كوره",
      "سله",
      "تنس",
      "بادل",
      "طائره",
      "يد",
      "سكواش",
    ],
  },
  {
    type: "mobility",
    patterns: [
      "yoga",
      "pilates",
      "stretch",
      "stretching",
      "mobility",
      "recovery",
      "يوجا",
      "يوغا",
      "بيلاتس",
      "اطاله",
      "مرونه",
      "استشفاء",
    ],
  },
];

const SPORT_PREFIX_STEMS = new Set(["cycl", "plyo", "stretch"]);

const sportPatternMatches = (normalized: string, rawPattern: string): boolean => {
  const pat = normalizeNutritionText(rawPattern);
  if (!pat) return false;
  const escaped = pat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (SPORT_PREFIX_STEMS.has(pat)) {
    return new RegExp(`(?:^|\\s)${escaped}`).test(normalized);
  }
  const isAscii = /^[a-z0-9 ]+$/.test(pat);
  if (isAscii) {
    return new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`).test(normalized);
  }
  // Short Arabic tokens (e.g. "يد") require strict token boundaries so words like "تزيد"/"حديد" never collide
  if (pat.length <= 2 || pat.includes(" ")) {
    return new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`).test(normalized);
  }
  return new RegExp(`(?:^|\\s)(?:ال)?${escaped}(?=\\s|$)`).test(normalized);
};

export const classifySportTypeSemantic = (
  rawSport: string | null | undefined,
  enabled = true,
): Tier2ExerciseType | null => {
  if (!rawSport || typeof rawSport !== "string") return null;
  const normalized = normalizeNutritionText(rawSport);
  if (!normalized) return null;

  for (const entry of SPORT_KEYWORDS) {
    for (const pat of entry.patterns) {
      if (sportPatternMatches(normalized, pat)) {
        return entry.type;
      }
    }
  }

  if (!enabled) return null;

  // Fuzzy fallback for typos on longer sport tokens
  const tokens = normalized.split(/\s+/).filter((t) => t.length >= 5);
  for (const tok of tokens) {
    for (const entry of SPORT_KEYWORDS) {
      for (const pat of entry.patterns) {
        if (!pat.includes(" ") && pat.length >= 5) {
          if (damerauLevenshtein(tok, pat, 1) <= 1) {
            return entry.type;
          }
        }
      }
    }
  }

  return null;
};
