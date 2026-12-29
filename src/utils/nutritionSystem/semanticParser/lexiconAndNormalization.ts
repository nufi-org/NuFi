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

export type SemanticFieldName =
  | "healthConditions"
  | "medications"
  | "labResults"
  | "foodSourcesNotes"
  | "adjustmentNotes"
  | "headachesOrSymptoms"
  | "caffeineTiming"
  | "mealTimingNotes"
  | "visualAssessmentNotes"
  | "performanceNotes"
  | "sportType"
  | "general";

export const MAX_VERBATIM_USER_TEXT_LENGTH = 2000;

export const MEDICAL_SEMANTIC_FIELDS: ReadonlySet<SemanticFieldName> = new Set([
  "healthConditions",
  "medications",
  "labResults",
]);

export interface UnmappedTextCue {
  field: SemanticFieldName;
  kind: "unmapped" | "ambiguous" | "partial_unmapped";
  verbatimText: string;
  normalizedText: string;
  precedence: PrecedenceTier;
  truncated?: boolean;
  reason: string;
}

/**
 * Safe dual-channel text guard: preserves verbatim user-authored text across
 * all scripts, slang, typos, and abbreviations while removing ASCII control
 * characters and bounding serialization length.
 */
export const sanitizeVerbatimUserText = (
  raw: string | null | undefined,
  maxLength: number = MAX_VERBATIM_USER_TEXT_LENGTH,
): { text: string; truncated: boolean } => {
  if (typeof raw !== "string") return { text: "", truncated: false };
  const cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  if (cleaned.length <= maxLength) {
    return { text: cleaned, truncated: false };
  }
  return { text: cleaned.slice(0, maxLength), truncated: true };
};

export type PrecedenceTier = "P1" | "P2" | "P3" | "P4";

export type Polarity =
  | "affirmed"
  | "negated"
  | "double_negated_affirmed"
  | "uncertain";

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
    | "sport"
    | "body_appearance"
    | "performance"
    | "unclassified_context";
  code: string;
  precedence: PrecedenceTier;
  polarity: Polarity;
  active: boolean;
  confidence: number;
  matchedSpan: string;
  matchMethod: "exact" | "normalized" | "fuzzy" | "dialect" | "fallback";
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
  /** Populated only when input text contains unmapped, ambiguous, or partial unrecognized cues. */
  unmappedTextCues?: UnmappedTextCue[];
  /** True only when low-confidence fuzzy, uncertain polarity, or unmapped content is present. */
  hasAmbiguousCues?: boolean;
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

export interface NormalizedClause {
  text: string;
  tokens: string[];
}

export interface CompiledTerm {
  term: string;
  regex: RegExp;
  method: "exact" | "normalized" | "dialect";
  confidence: number;
  requiresExclusionCue: boolean;
}

export interface LexiconRule {
  category: SemanticSignal["category"];
  code: string;
  precedence: PrecedenceTier;
  terms: string[];
  dialectTerms?: string[];
  fuzzyTokens?: string[];
  isExclusionRule?: boolean;
  nonDiagnostic?: boolean;
}

export interface CompiledLexiconRule {
  category: SemanticSignal["category"];
  code: string;
  precedence: PrecedenceTier;
  isExclusionRule: boolean;
  nonDiagnostic?: boolean;
  primaryTerms: CompiledTerm[];
  dialectTerms: CompiledTerm[];
  fuzzyTargets: string[];
}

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
  [
    /\bintermit(?:tent)?\s*fast(?:ing)?\b|\b16\s*:\s*8\b|\bomad\b/g,
    "intermittent fasting",
  ],
  [/\bم\.?\s*ليلي\b/g, "مناوبة ليلية"],
];

export const normalizeNutritionText = (raw: string): string => {
  if (typeof raw !== "string") return "";
  let s = raw.trim().toLowerCase();
  if (!s) return "";

  s = s.replace(/[٠-٩]/g, (ch) => ARABIC_INDIC_DIGIT_MAP[ch] ?? ch);
  s = s.replace(/[\u064B-\u065F\u0670\u0640]/g, "");
  s = s
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/ة/g, "ه");
  s = s.replace(/([a-z\u0621-\u064A])\1{2,}/g, "$1$1");
  s = s.replace(/[-_/]+/g, " ");

  for (const [re, replacement] of ABBREVIATION_RULES) {
    s = s.replace(re, replacement);
  }
  return s.replace(/\s+/g, " ").trim();
};

const isDamerauTransposition = ({
  a,
  b,
  i,
  j,
}: {
  a: string;
  b: string;
  i: number;
  j: number;
}): boolean => {
  if (i <= 1) return false;
  if (j <= 1) return false;
  if (a[i - 1] !== b[j - 2]) return false;
  return a[i - 2] === b[j - 1];
};

const computeDamerauCell = ({
  dp,
  a,
  b,
  i,
  j,
}: {
  dp: number[][];
  a: string;
  b: string;
  i: number;
  j: number;
}): number => {
  const cost = a[i - 1] === b[j - 1] ? 0 : 1;
  let val = Math.min(
    dp[i - 1][j] + 1,
    dp[i][j - 1] + 1,
    dp[i - 1][j - 1] + cost,
  );
  if (isDamerauTransposition({ a, b, i, j })) {
    val = Math.min(val, dp[i - 2][j - 2] + 1);
  }
  return val;
};

const createDistanceMatrix = ({
  rows,
  cols,
}: {
  rows: number;
  cols: number;
}): number[][] => {
  const dp: number[][] = Array.from({ length: rows + 1 }, () =>
    new Array<number>(cols + 1).fill(0),
  );
  for (let i = 0; i <= rows; i++) dp[i][0] = i;
  for (let j = 0; j <= cols; j++) dp[0][j] = j;
  return dp;
};

const computeDamerauDistance = ({
  a,
  b,
  maxDist,
  dp,
}: {
  a: string;
  b: string;
  maxDist: number;
  dp: number[][];
}): number => {
  const m = a.length;
  const n = b.length;
  for (let i = 1; i <= m; i++) {
    let rowMin = maxDist + 1;
    for (let j = 1; j <= n; j++) {
      const val = computeDamerauCell({ dp, a, b, i, j });
      dp[i][j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
  }
  return dp[m][n];
};

export const damerauLevenshtein = (
  a: string,
  b: string,
  maxDist: number,
): number => {
  if (Math.abs(a.length - b.length) > maxDist) return maxDist + 1;
  if (a === b) return 0;
  const dp = createDistanceMatrix({ rows: a.length, cols: b.length });
  return computeDamerauDistance({ a, b, maxDist, dp });
};

export const CLAUSE_SPLIT_RE =
  /[.;,،؛\n]+|\b(?:but|except|however|although|yet|while|whereas)\b|(?:^|\s)(?:لكن|ولكن|بس|إلا|الا|ماعدا|غير ان|رغم ان)(?=\s|$)/g;

export const DOUBLE_NEG_RE =
  /\b(?:not\s+without|not\s+free\s+(?:of|from)|not\s+non|never\s+without|cant?\s+deny|cannot\s+deny|not\s+un|no\s+lack\s+of|not\s+cancel(?:ing|ling)?|don'?t\s+(?:cancel|remove|drop|override|ignore)|do\s+not\s+(?:cancel|remove|drop|override|ignore)|refus(?:e|es|ed|ing)\s+to\s+(?:cancel|remove|drop|override|ignore)|never\s+(?:cancel|remove|drop|override|ignore)|won'?t\s+(?:cancel|remove|drop|override|ignore)|will\s+not\s+(?:cancel|remove|drop|override|ignore))\b|(?:^|\s)(?:مش\s+بدون|مو\s+بدون|ليس\s+بدون|لست\s+بدون|ما\s*انكر|لا\s+انكر|مش\s+خالي\s+من|غير\s+خالي\s+من|مو\s+خالي\s+من|لا\s+اخلو\s+من|لا\s+الغي|لن\s+الغي|مش\s+هلغي|مو\s+هلغي|ما\s+الغي|ارفض\s+الغاء|رفض\s+الغاء|لا\s+تحذف|لا\s+تلغي|لا\s+توقف)(?=\s|$)/;

export const NEGATION_CUES_RE =
  /\b(?:no|not|never|without|none|free\s+of|free\s+from|deny|denies|negative\s+for|resolved|stopped|stop|no\s+longer|avoid|avoiding|dont|don't|doesnt|doesn't|didnt|didn't|wont|won't|isnt|isn't|arent|aren't)\b|(?:^|\s)(?:لا|ما|مش|مو|ليس|ليست|لست|بدون|من\s+غير|بلا|خالي\s+من|خاليه\s+من|سلبي|توقفت\s+عن|بطلت|ما\s*عندي|ماعندي|معنديش|مافي|ما\s*في|مفيش|لا\s+يوجد|ما\s+اعاني|لا\s+اعاني|ما\s+اشرب|لا\s+اشرب|ما\s+اسهر|لا\s+اسهر|ما\s+اتمرن|لا\s+اتمرن|تجنب|اتجنب)(?=\s|$)/;

export const EXCLUSION_FREE_RE =
  /\b(?:dairy\s*free|gluten\s*free|nut\s*free|soy\s*free|egg\s*free|shellfish\s*free|sesame\s*free|pork\s*free|alcohol\s*free|meat\s*free|wheat\s*free|milk\s*free|peanut\s*free|fish\s*free|free\s+of|free\s+from|without|avoid|avoiding|exclude|excluding|ban|banned|no\s+dairy|no\s+milk|no\s+gluten|no\s+wheat|no\s+nuts|no\s+peanuts|no\s+shellfish|no\s+fish|no\s+soy|no\s+eggs?|no\s+sesame|no\s+pork|no\s+alcohol)\b|(?:^|\s)(?:خالي\s+من|خاليه\s+من|بدون|من\s+غير|ممنوع|اتجنب|تجنب|استبعاد|استبعد|بلا)(?=\s|$)/;

export const EXCLUSION_CUE_RE =
  /\b(?:allerg(?:y|ic|ies)|intoleran(?:ce|t)|celiac|coeliac|free|without|avoid(?:ing)?|exclud(?:e|ing|ed)|ban(?:ned)?|cut\s+out|eliminate|sensitiv(?:e|ity)|cannot\s+eat|can'?t\s+eat|no\s+(?:dairy|milk|cheese|yogurt|gluten|wheat|bread|nuts?|almonds?|walnuts?|cashews?|peanuts?|shellfish|shrimp|fish|soy|eggs?|sesame|pork|bacon|ham|alcohol))\b|(?:^|\s)(?:حساسيه|تحسس|سيلياك|السيلياك|بدون|من\s+غير|خالي|خاليه|ممنوع|تجنب|اتجنب|استبعاد|استبعد|بلا|لا\s+اكل|ما\s+اكل|مش\s+باكل)(?=\s|$)/;

export const ALLERGY_NEGATED_RE =
  /\b(?:not\s+allergic|no\s+allergy|no\s+allergies|not\s+intolerant|no\s+intolerance|no\s+longer\s+allergic|outgrew)\b|(?:^|\s)(?:ما\s*عندي\s+حساسيه|ماعندي\s+حساسيه|معنديش\s+حساسيه|لا\s+اعاني\s+من\s+حساسيه|ليست\s+لدي\s+حساسيه|مش\s+عندي\s+حساسيه|مو\s+عندي\s+حساسيه)(?=\s|$)/;

export const BARE_FOOD_EXCLUSION_TERMS = new Set<string>([
  "peanut",
  "peanuts",
  "فول سوداني",
  "shellfish",
]);

export const splitClauses = (normalized: string): NormalizedClause[] =>
  normalized
    .split(CLAUSE_SPLIT_RE)
    .map((c) => c.trim())
    .filter(Boolean)
    .map((text) => ({
      text,
      tokens: text.split(/\s+/).filter(Boolean),
    }));

const escapeRegex = ({ value }: { value: string }): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const ASCII_TERM_RE = /^[a-z0-9 ]+$/;

const resolveTermMethod = ({
  rawTerm,
  term,
  kind,
}: {
  rawTerm: string;
  term: string;
  kind: "primary" | "dialect";
}): "exact" | "normalized" | "dialect" => {
  if (kind === "dialect") return "dialect";
  if (rawTerm === term) return "exact";
  return "normalized";
};

const resolveTermConfidence = ({
  kind,
  isAscii,
}: {
  kind: "primary" | "dialect";
  isAscii: boolean;
}): number => {
  if (kind === "dialect") return 0.82;
  return isAscii ? 0.94 : 0.92;
};

const resolveExclusionRequirement = ({
  kind,
  isExclusionRule,
  term,
}: {
  kind: "primary" | "dialect";
  isExclusionRule: boolean;
  term: string;
}): boolean => {
  if (kind === "dialect") return isExclusionRule;
  return isExclusionRule && BARE_FOOD_EXCLUSION_TERMS.has(term);
};

const compileTerm = ({
  rawTerm,
  kind,
  isExclusionRule,
}: {
  rawTerm: string;
  kind: "primary" | "dialect";
  isExclusionRule: boolean;
}): CompiledTerm | null => {
  const term = normalizeNutritionText(rawTerm);
  if (!term) return null;
  const escaped = escapeRegex({ value: term });
  const isAscii = ASCII_TERM_RE.test(term);
  const regex = isAscii
    ? new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`)
    : new RegExp(escaped);
  return {
    term,
    regex,
    method: resolveTermMethod({ rawTerm, term, kind }),
    confidence: resolveTermConfidence({ kind, isAscii }),
    requiresExclusionCue: resolveExclusionRequirement({
      kind,
      isExclusionRule,
      term,
    }),
  };
};

export const LEXICON_RULES: LexiconRule[] = [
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
      "hypertensive",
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
      "anemic",
      "anaemic",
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
      "kidney failure",
      "renal disease",
      "renal failure",
      "renal insufficiency",
      "renal impairment",
      "renal dysfunction",
      "kidney impairment",
      "kidney dysfunction",
      "nephrotic",
      "nephritic",
      "esrd",
      "dialysis",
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
      "renal stones",
      "urinary stone",
      "urinary stones",
      "urolithiasis",
      "kidney calculi",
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
    terms: ["gout", "gouty arthritis", "uric acid", "hyperuricemia", "نقرس", "النقرس", "حمض اليوريك", "املاح النقرس"],
  },
  {
    category: "clinical",
    code: "thyroid",
    precedence: "P1",
    terms: [
      "thyroid",
      "hypothyroid",
      "hyperthyroid",
      "hypothyroidism",
      "hyperthyroidism",
      "underactive thyroid",
      "overactive thyroid",
      "thyroid disease",
      "thyroid disorder",
      "thyroiditis",
      "goiter",
      "graves disease",
      "hashimoto",
      "hashimoto's",
      "tsh",
      "levothyroxine",
      "euthyrox",
      "synthroid",
      "غده درقيه",
      "الغده الدرقيه",
      "خمول الغده",
      "خمول الغده الدرقيه",
      "قصور الغده",
      "قصور الغده الدرقيه",
      "فرط نشاط الغده",
      "فرط نشاط الغده الدرقيه",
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
      "ulcers",
      "peptic ulcer",
      "gastric ulcer",
      "duodenal ulcer",
      "ulcerative colitis",
      "crohns",
      "crohn's",
      "gastroesophageal reflux",
      "heartburn",
      "dyspepsia",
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
      "hepatic steatosis",
      "liver steatosis",
      "كبد دهني",
      "الكبد الدهني",
      "تشحم الكبد",
    ],
  },
  {
    category: "clinical",
    code: "osteoporosis",
    precedence: "P1",
    terms: ["osteoporosis", "osteopenia", "osteopenic", "low bone density", "low bone mass", "bone loss", "هشاشه العظام", "هشاشه", "نقص كثافه العظام"],
  },
  {
    category: "clinical",
    code: "migraine",
    precedence: "P1",
    terms: ["migraine", "migraines", "migraine headache", "migraine headaches", "chronic headache", "cluster headache", "شقيقه", "الشقيقه", "صداع نصفي", "الصداع النصفي"],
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
    terms: ["gallstone", "gallstones", "gallbladder", "cholecystectomy", "cholecystitis", "biliary", "مراره", "المراره", "حصوات المراره", "استئصال المراره"],
  },
  {
    category: "clinical",
    code: "pcos",
    precedence: "P1",
    terms: ["pcos", "polycystic ovary", "polycystic ovary syndrome", "polycystic ovarian", "polycystic", "تكيس المبايض", "تكيسات"],
  },
  {
    category: "clinical",
    code: "vitaminDLow",
    precedence: "P1",
    terms: ["vitamin d", "vitamin d deficiency", "25 oh", "25 hydroxy vitamin d", "low vit d", "فيتامين د", "نقص فيتامين د"],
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
    terms: ["warfarin", "coumadin", "marevan", "anticoagulant", "anticoagulants", "blood thinner", "blood thinners", "apixaban", "rivaroxaban", "edoxaban", "dabigatran", "eliquis", "xarelto", "pradaxa", "lovenox", "enoxaparin", "heparin", "وارفارين", "كومادين", "ماريفان", "مميع الدم", "مسيل الدم", "سيوله الدم"],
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
      "methylprednisolone",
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
      "rabeprazole",
      "proton pump inhibitor",
      "proton pump inhibitors",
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
      "penicillin",
      "مضاد حيوي",
      "مضادات حيويه",
      "اوغمنتين",
      "اموكسيسيلين",
      "سيبروفلوكساسين",
      "دوكسيسيكلين",
      "ازيثروميسين",
    ],
  },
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
  {
    category: "swap_request",
    code: "request_add_dairy",
    precedence: "P4",
    terms: ["add milk", "add cheese", "add yogurt", "add dairy", "add milk products", "swap for milk", "swap with milk", "swap for cheese", "swap with cheese", "swap for yogurt", "swap with yogurt", "whey protein", "ضيف حليب", "اضف حليب", "ضيف جبن", "اضف جبن", "ضيف جبنه", "اضف جبنه", "ضيف زبادي", "اضف زبادي", "ضيف البان", "اضف البان", "استبدل بزبادي", "استبدل بالحليب", "واي بروتين", "شربت حليب", "اكله جبن"],
  },
  {
    category: "swap_request",
    code: "request_add_gluten",
    precedence: "P4",
    terms: ["add bread", "add wheat", "add gluten", "add pasta", "swap for bread", "swap with bread", "swap for wheat", "swap for pasta", "swap with pasta", "ضيف خبز", "اضف خبز", "ضيف مكرونه", "اضف مكرونه", "ضيف قمح", "اضف قمح", "ضيف جلوتين", "اضف جلوتين", "استبدل بخبز", "استبدل بالمكرونه", "استبدل بالقمح"],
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
    terms: ["add shrimp", "add prawn", "add shellfish", "swap for shrimp", "swap for shellfish", "ضيف جمبري", "اضف جمبري", "اضف روبيان", "ضيف محار", "اضف محار"],
  },
  {
    category: "swap_request",
    code: "request_add_pork",
    precedence: "P4",
    terms: ["add pork", "add bacon", "add ham", "swap for pork", "ضيف لحم خنزير", "اضف لحم خنزير", "اضف خنزير", "ضيف خنزير"],
  },
  {
    category: "body_appearance",
    code: "bodyLeanerCue",
    precedence: "P4",
    nonDiagnostic: true,
    terms: [
      "leaner",
      "more defined",
      "definition",
      "vascular",
      "tighter waist",
      "looser fit",
      "انشف",
      "تنشيف واضح",
      "تحديد عضلي",
      "الخصر اقل",
      "اوصف",
      "مشدود اكثر",
    ],
  },
  {
    category: "body_appearance",
    code: "bodyGainOrFullnessCue",
    precedence: "P4",
    nonDiagnostic: true,
    terms: [
      "fuller",
      "puffy",
      "softer midsection",
      "tighter clothes",
      "waist wider",
      "وزن زايد",
      "الخصر زاد",
      "امتلاء",
      "انتفاخ الجسم",
      "الدهون زادت",
    ],
  },
  {
    category: "body_appearance",
    code: "symmetryPostureCue",
    precedence: "P4",
    nonDiagnostic: true,
    terms: [
      "symmetry",
      "imbalance",
      "posture",
      "proportion",
      "تناسق",
      "عدم تناسق",
      "قوام",
      "وضعية الجسم",
    ],
  },
  {
    category: "performance",
    code: "strengthProgressCue",
    precedence: "P4",
    nonDiagnostic: true,
    terms: [
      "pr",
      "personal record",
      "stronger",
      "progressive overload",
      "heavy lift",
      "compound lifts",
      "rep max",
      "رقم قياسي",
      "اقوي",
      "زياده اوزان",
      "تطور القوه",
      "رفع اثقل",
    ],
  },
  {
    category: "performance",
    code: "enduranceProgressCue",
    precedence: "P4",
    nonDiagnostic: true,
    terms: [
      "faster pace",
      "better stamina",
      "endurance",
      "cardio improved",
      "longer run",
      "تحمل افضل",
      "لياقه اعلي",
      "نفس اطول",
      "سرعه افضل",
    ],
  },
  {
    category: "performance",
    code: "performanceDipCue",
    precedence: "P3",
    nonDiagnostic: true,
    terms: [
      "strength drop",
      "weaker",
      "plateau",
      "stalled",
      "flat session",
      "sluggish",
      "هبوط الاداء",
      "ضعف في التمرين",
      "ثبات الاوزان",
      "اداء منخفض",
      "ثقل بالتمرين",
    ],
  },
  {
    category: "performance",
    code: "jointOrSorenessCue",
    precedence: "P3",
    nonDiagnostic: true,
    terms: [
      "soreness",
      "doms",
      "joint pain",
      "knee pain",
      "shoulder pain",
      "lower back pain",
      "injury",
      "strain",
      "الم مفاصل",
      "اصابه",
      "اجهاد عضلي",
      "شد في الظهر",
      "وجع ركبه",
      "وجع كتف",
    ],
  },
];

export const COMPILED_LEXICON_RULES: readonly CompiledLexiconRule[] =
  LEXICON_RULES.map((rule) => {
    const isExclusionRule = Boolean(rule.isExclusionRule);
    const primaryTerms = rule.terms
      .map((t) =>
        compileTerm({ rawTerm: t, kind: "primary", isExclusionRule }),
      )
      .filter((t): t is CompiledTerm => t !== null);
    const dialectTerms = (rule.dialectTerms ?? [])
      .map((t) =>
        compileTerm({ rawTerm: t, kind: "dialect", isExclusionRule }),
      )
      .filter((t): t is CompiledTerm => t !== null);
    const fuzzyTargets =
      rule.fuzzyTokens && rule.fuzzyTokens.length > 0
        ? [
            ...rule.fuzzyTokens.map(normalizeNutritionText),
            ...rule.terms
              .map(normalizeNutritionText)
              .filter((t) => !t.includes(" ") && t.length >= 6),
          ].filter((t) => t.length >= 5)
        : [];

    return {
      category: rule.category,
      code: rule.code,
      precedence: rule.precedence,
      isExclusionRule,
      nonDiagnostic: rule.nonDiagnostic,
      primaryTerms,
      dialectTerms,
      fuzzyTargets,
    };
  });

export interface ConflictRule {
  requestCode: string;
  guardCodes: string[];
  guardPrecedence: PrecedenceTier;
  reasonKey: string;
  detail: string;
}

export const CONFLICT_MAP: readonly ConflictRule[] = [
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

export const ALLERGY_GUARD_KEYWORDS: readonly [string, readonly string[]][] = [
  ["allergy_dairy", ["dairy", "milk", "حليب"]],
  ["allergy_gluten", ["gluten", "wheat", "جلوتين"]],
  ["allergy_peanuts", ["peanut", "سوداني"]],
  ["allergy_tree_nuts", ["nut", "مكسرات"]],
  ["allergy_shellfish", ["shellfish", "shrimp", "جمبري", "محار"]],
  ["allergy_eggs", ["egg", "بيض"]],
  ["allergy_fish", ["fish", "سمك"]],
  ["allergy_soy", ["soy", "صويا"]],
  ["allergy_sesame", ["sesame", "سمسم"]],
];

export const RELIGIOUS_GUARD_KEYWORDS: readonly [string, readonly string[]][] = [
  ["halal", ["halal", "حلال"]],
  ["kosher", ["kosher", "كوش"]],
];

export const SPORT_KEYWORDS: readonly {
  type: Tier2ExerciseType;
  patterns: readonly string[];
}[] = [
  {
    type: "endurance",
    patterns: [
      "run", "running", "jog", "jogging", "marathon", "swim", "swimming", "cycl",
      "bike", "biking", "rowing", "cardio", "walk", "walking", "hiking", "جري",
      "ركض", "ماراثون", "سباحه", "سباح", "دراجه", "دراج", "كارديو", "تجديف", "مشي",
    ],
  },
  {
    type: "resistance",
    patterns: [
      "gym", "lift", "lifting", "weightlifting", "weight lifting", "weights",
      "strength", "resistance", "bodybuilding", "powerlifting", "calisthenics",
      "hypertrophy", "upper body", "lower body", "push pull", "push day",
      "pull day", "leg day", "full body", "حديد",
      "جيم", "مقاومه", "مقاوم", "اثقال", "اوزان", "قوه", "كمال اجسام", "باورلفتنج", "كاليسثنكس",
    ],
  },
  {
    type: "explosive",
    patterns: [
      "sprint", "plyo", "hiit", "crossfit", "boxing", "mma", "kickboxing",
      "karate", "taekwondo", "muay thai", "ملاكمه", "كروس فت", "هيت", "سبرنت",
      "قتال", "كيك بوكسينج", "فنون قتاليه",
    ],
  },
  {
    type: "mixed",
    patterns: [
      "football", "soccer", "basketball", "tennis", "padel", "volleyball",
      "handball", "squash", "circuit", "كره قدم", "كره", "قدم", "كوره", "سله", "تنس", "بادل",
      "طائره", "يد", "سكواش",
    ],
  },
  {
    type: "mobility",
    patterns: [
      "yoga", "pilates", "stretch", "stretching", "mobility", "recovery",
      "يوجا", "يوغا", "بيلاتس", "اطاله", "استطاله", "مرونه", "استشفاء",
    ],
  },
];

const SPORT_PREFIX_STEMS = new Set(["cycl", "plyo", "stretch"]);

export interface CompiledSportEntry {
  type: Tier2ExerciseType;
  regexes: readonly RegExp[];
  fuzzyPatterns: readonly string[];
}

const usesExactSportBoundary = (pat: string): boolean => {
  if (ASCII_TERM_RE.test(pat)) return true;
  if (pat.length <= 2) return true;
  return pat.includes(" ");
};

const buildSportRegex = ({ pat }: { pat: string }): RegExp => {
  const escaped = escapeRegex({ value: pat });
  if (SPORT_PREFIX_STEMS.has(pat)) {
    return new RegExp(`(?:^|\\s)${escaped}`);
  }
  if (usesExactSportBoundary(pat)) {
    return new RegExp(`(?:^|\\s)${escaped}(?=\\s|$)`);
  }
  return new RegExp(`(?:^|\\s)(?:ال)?${escaped}(?=\\s|$)`);
};

const compileSportEntry = (
  entry: (typeof SPORT_KEYWORDS)[number],
): CompiledSportEntry => {
  const normalizedPatterns = entry.patterns
    .map(normalizeNutritionText)
    .filter(Boolean);
  return {
    type: entry.type,
    regexes: normalizedPatterns.map((pat) => buildSportRegex({ pat })),
    fuzzyPatterns: entry.patterns.filter(
      (pat) => !pat.includes(" ") && pat.length >= 5,
    ),
  };
};

export const COMPILED_SPORT_KEYWORDS: readonly CompiledSportEntry[] =
  SPORT_KEYWORDS.map(compileSportEntry);

export const sportPatternMatches = (
  normalized: string,
  rawPattern: string,
): boolean => {
  const pat = normalizeNutritionText(rawPattern);
  return pat ? buildSportRegex({ pat }).test(normalized) : false;
};
