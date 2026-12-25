// Comprehensive bilingual (AR/EN) lexicon, phrase translator, and colloquial alias builder
// for all 7,793 USDA SR Legacy foods, 28 categories, 122 measure units, and 149 nutrients.

import {
  USDA_CATEGORIES,
  USDA_MEASURE_UNITS,
  USDA_NUTRIENTS,
  COLLOQUIAL_ALIAS_RULES,
  PHRASE_MAP,
  WORD_MAP,
} from "./lexiconData/usdaLexiconData.mjs";

export {
  USDA_CATEGORIES,
  USDA_MEASURE_UNITS,
  USDA_NUTRIENTS,
  COLLOQUIAL_ALIAS_RULES,
};

const PORTION_ICON_RULES = [
  { pattern: /\bcup\b/, iconType: "cup" },
  { pattern: /\boz\b|\bounce\b|\blb\b/, iconType: "ounce" },
  { pattern: /\bslice\b|\bwedge\b|\bchop\b|\bsteak\b|\bfillet\b|\bstrip\b/, iconType: "slice" },
  { pattern: /\bbowl\b/, iconType: "bowl" },
  { pattern: /\bplate\b|\bpizza\b|\bsandwich\b|\btaco\b|\bburrito\b|\bpie\b|\bloaf\b/, iconType: "plate" },
  { pattern: /\bdozen\b/, iconType: "dozen" },
  { pattern: /\bgram\b|\bg\b/, iconType: "gram" },
  {
    pattern: /\bpiece\b|\bfruit\b|\begg\b|\bbanana\b|\bonion\b|\bcookie\b|\bmuffin\b|\bpatty\b|\bbar\b|\broll\b|\bwing\b|\bthigh\b|\bbreast\b|\bleg\b|\bdrumstick\b|\bnugget\b/,
    iconType: "piece",
  },
];

function translateSingleToken(word) {
  const clean = word.toLowerCase().replace(/['’]s$/i, "");
  if (WORD_MAP[clean] !== undefined) return WORD_MAP[clean];
  const singular = clean.endsWith("ies")
    ? clean.slice(0, -3) + "y"
    : clean.endsWith("es")
      ? clean.slice(0, -2)
      : clean.endsWith("s")
        ? clean.slice(0, -1)
        : clean;
  if (WORD_MAP[singular] !== undefined) return WORD_MAP[singular];
  return transliterateToArabic(word);
}

/**
 * Translates a full USDA description (comma-separated clauses) into fluent Arabic
 * without leaving untranslated English food words.
 */
export function translateFoodNameToArabic(rawDescription) {
  if (!rawDescription) return "";

  const clauses = rawDescription.split(",").map((c) => c.trim()).filter(Boolean);
  const translatedClauses = clauses.map((clause) => translateClauseToArabic(clause));

  // Deduplicate adjacent identical fragments
  const deduped = [];
  for (const part of translatedClauses) {
    if (!part) continue;
    if (deduped.length === 0 || deduped[deduped.length - 1] !== part) {
      deduped.push(part);
    }
  }
  return deduped.join("، ");
}

export function translateClauseToArabic(clause) {
  let text = clause;

  // Preserve fraction specs cleanly in Arabic text (e.g. 1/8", 0", 1%, 2%)
  text = text.replace(/\b0"\s*fat\b/gi, "مُزال الدهن بالكامل");
  text = text.replace(/\b1\/8"\s*fat\b/gi, "مُزال الدهن حتى ١/٨ بوصة");
  text = text.replace(/\b1\/4"\s*fat\b/gi, "مُزال الدهن حتى ١/٤ بوصة");
  text = text.replace(/(\d+)\s*%\s*lean/gi, "صافي بنسبة $1%");
  text = text.replace(/(\d+)\s*%\s*fat/gi, "دهون بنسبة $1%");
  text = text.replace(/(\d+)\s*%\s*milkfat/gi, "دهن حليب $1%");

  // Apply longest-first multi-word phrases
  const sortedPhrases = [...PHRASE_MAP.entries()].sort((a, b) => b[0].length - a[0].length);
  for (const [phrase, ar] of sortedPhrases) {
    const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`, "gi");
    text = text.replace(regex, ` ${ar} `);
  }

  // Translate remaining English words using WORD_MAP (splitting hyphenated compounds when needed)
  text = text.replace(/[A-Za-z][A-Za-z0-9'’-]*/g, (word) => {
    const clean = word.toLowerCase().replace(/['’]s$/i, "");
    if (WORD_MAP[clean] !== undefined) return WORD_MAP[clean];
    if (word.includes("-")) {
      return word
        .split("-")
        .filter(Boolean)
        .map((part) => translateSingleToken(part))
        .filter(Boolean)
        .join(" ");
    }
    return translateSingleToken(word);
  });

  // Clean up parentheses & whitespace
  text = text
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .replace(/\s+،/g, "،")
    .trim();

  return text;
}

/**
 * Generates phonetic Arabic transliteration for rare proper nouns/brand codes
 * so no raw Latin text remains in Arabic food names.
 */
function transliterateToArabic(word) {
  if (/^\d+$/.test(word)) return word;
  const lower = word.toLowerCase();
  const pairs = [
    ["tion", "شن"],
    ["sion", "جن"],
    ["ch", "تش"],
    ["sh", "ش"],
    ["th", "ث"],
    ["ph", "ف"],
    ["qu", "كو"],
    ["ck", "ك"],
    ["ee", "ي"],
    ["oo", "و"],
    ["ou", "او"],
    ["au", "او"],
    ["ai", "اي"],
    ["ay", "اي"],
    ["gh", "غ"],
  ];
  let s = lower;
  for (const [en, ar] of pairs) {
    s = s.split(en).join(ar);
  }
  const charMap = {
    a: "ا", b: "ب", c: "ك", d: "د", e: "ي", f: "ف", g: "ج", h: "ه",
    i: "ي", j: "ج", k: "ك", l: "ل", m: "م", n: "ن", o: "و", p: "ب",
    q: "ق", r: "ر", s: "س", t: "ت", u: "و", v: "ف", w: "و", x: "كس",
    y: "ي", z: "ز", "'": "", "’": "", "-": " ",
  };
  let out = "";
  for (const ch of s) {
    if (/[\u0600-\u06FF0-9]/.test(ch)) out += ch;
    else if (charMap[ch] !== undefined) out += charMap[ch];
  }
  return out.trim() || "";
}

export function generateFoodAliases(nameEn, nameAr, categoryId) {
  const aliasSet = new Set();
  for (const rule of COLLOQUIAL_ALIAS_RULES) {
    if (rule.match.test(nameEn)) {
      for (const alias of rule.aliases) {
        aliasSet.add(alias);
      }
    }
  }
  const cat = USDA_CATEGORIES[categoryId];
  if (cat) {
    aliasSet.add(cat.ar);
    aliasSet.add(cat.en);
  }
  // Remove duplicates already cleanly contained as full name
  return [...aliasSet];
}

export function resolvePortionIconType(measureUnitId, modifier, portionDescription) {
  const unitInfo = USDA_MEASURE_UNITS[measureUnitId];
  if (unitInfo?.iconType && unitInfo.iconType !== "serving" && unitInfo.iconType !== "portion") {
    return unitInfo.iconType;
  }
  const text = `${modifier || ""} ${portionDescription || ""}`.toLowerCase();
  const match = PORTION_ICON_RULES.find(({ pattern }) => pattern.test(text));
  return match?.iconType ?? unitInfo?.iconType ?? "serving";
}

export function translatePortionLabel(
  contextOrAmount,
  ...legacyArguments
) {
  const context =
    contextOrAmount !== null && typeof contextOrAmount === "object"
      ? contextOrAmount
      : {
          amount: contextOrAmount,
          measureUnitId: legacyArguments[0],
          portionDescription: legacyArguments[1],
          modifier: legacyArguments[2],
          gramWeight: legacyArguments[3],
        };
  const {
    amount,
    measureUnitId: unitId,
    portionDescription: description,
    modifier: portionModifier,
    gramWeight: weight,
  } = context;
  const unitInfo = USDA_MEASURE_UNITS[unitId];
  const qty = amount && amount !== 1 ? String(amount) : amount === 1 ? "1" : "";
  const rawEnDetail = (description || portionModifier || unitInfo?.en || "serving").trim();
  const unitAr = unitInfo?.ar || "حصة";
  const detailAr = rawEnDetail && rawEnDetail !== unitInfo?.en
    ? translateClauseToArabic(rawEnDetail)
    : unitAr;
  const enLabel = [qty, rawEnDetail].filter(Boolean).join(" ") + (weight ? ` (${weight} g)` : "");
  const arLabel = [qty, detailAr].filter(Boolean).join(" ") + (weight ? ` (${weight} غ)` : "");
  return { enLabel, arLabel };
}
