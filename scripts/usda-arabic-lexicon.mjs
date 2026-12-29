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

const TRANSLITERATION_PAIRS = [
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

const ARABIC_TRANSLITERATION_MAP = {
  a: "ا", b: "ب", c: "ك", d: "د", e: "ي", f: "ف", g: "ج", h: "ه",
  i: "ي", j: "ج", k: "ك", l: "ل", m: "م", n: "ن", o: "و", p: "ب",
  q: "ق", r: "ر", s: "س", t: "ت", u: "و", v: "ف", w: "و", x: "كس",
  y: "ي", z: "ز", "'": "", "’": "", "-": " ",
};

const GENERIC_PORTION_ICONS = new Set(["serving", "portion"]);

function singularizeToken({ word }) {
  if (word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (word.endsWith("es")) return word.slice(0, -2);
  if (word.endsWith("s")) return word.slice(0, -1);
  return word;
}

function translateSingleToken(word) {
  const clean = word.toLowerCase().replace(/['’]s$/i, "");
  if (WORD_MAP[clean] !== undefined) return WORD_MAP[clean];
  const singular = singularizeToken({ word: clean });
  if (WORD_MAP[singular] !== undefined) return WORD_MAP[singular];
  return transliterateToArabic(word);
}

function dedupeAdjacentTranslatedParts({ parts }) {
  const nonEmpty = parts.filter(Boolean);
  return nonEmpty.filter(
    (part, index) => index === 0 || nonEmpty[index - 1] !== part,
  );
}

/**
 * Translates a full USDA description (comma-separated clauses) into fluent Arabic
 * without leaving untranslated English food words.
 */
export function translateFoodNameToArabic(rawDescription) {
  if (!rawDescription) return "";
  const clauses = rawDescription.split(",").map((c) => c.trim()).filter(Boolean);
  const translatedClauses = clauses.map((clause) => translateClauseToArabic(clause));
  const deduped = dedupeAdjacentTranslatedParts({ parts: translatedClauses });
  return deduped.join("، ");
}

function normalizeFatSpecifications({ text }) {
  let result = text;
  result = result.replace(/\b0"\s*fat\b/gi, "مُزال الدهن بالكامل");
  result = result.replace(/\b1\/8"\s*fat\b/gi, "مُزال الدهن حتى ١/٨ بوصة");
  result = result.replace(/\b1\/4"\s*fat\b/gi, "مُزال الدهن حتى ١/٤ بوصة");
  return result;
}

function normalizePercentClaims({ text }) {
  let result = text;
  for (let percent = 0; percent <= 100; percent += 1) {
    result = result.split(`${percent}% lean`).join(`صافي بنسبة ${percent}%`);
    result = result.split(`${percent}% fat`).join(`دهون بنسبة ${percent}%`);
    result = result.split(`${percent}% milkfat`).join(`دهن حليب ${percent}%`);
  }
  return result;
}

function applyPhraseMap({ text }) {
  const sortedPhrases = [...PHRASE_MAP.entries()].sort((a, b) => b[0].length - a[0].length);
  let result = text;
  for (const [phrase, ar] of sortedPhrases) {
    result = result.split(phrase.toLowerCase()).join(` ${ar} `);
  }
  return result;
}

function translateAsciiWord({ word }) {
  const clean = word.toLowerCase().replace(/['’]s$/i, "");
  if (WORD_MAP[clean] !== undefined) return WORD_MAP[clean];
  if (!word.includes("-")) return translateSingleToken(word);
  return word
    .split("-")
    .filter(Boolean)
    .map((part) => translateSingleToken(part))
    .filter(Boolean)
    .join(" ");
}

function translateAsciiWords({ text }) {
  return text.replace(/[A-Za-z]+/g, (word) => translateAsciiWord({ word }));
}

function cleanupTranslatedClause({ text }) {
  return text
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .split(" ،")
    .join("،")
    .trim();
}

export function translateClauseToArabic(clause) {
  let text = normalizeFatSpecifications({ text: clause });
  text = normalizePercentClaims({ text });
  text = applyPhraseMap({ text });
  text = translateAsciiWords({ text });
  return cleanupTranslatedClause({ text });
}

function applyPhoneticPairs({ lower }) {
  let result = lower;
  for (const [en, ar] of TRANSLITERATION_PAIRS) {
    result = result.split(en).join(ar);
  }
  return result;
}

function isArabicOrDigitCharacter(character) {
  return /[\u0600-\u06FF0-9]/.test(character);
}

function transliterateCharacter({ character }) {
  if (isArabicOrDigitCharacter(character)) return character;
  return ARABIC_TRANSLITERATION_MAP[character] ?? "";
}

function mapTransliteratedCharacters({ value }) {
  let output = "";
  for (const character of value) {
    output += transliterateCharacter({ character });
  }
  return output;
}

/**
 * Generates phonetic Arabic transliteration for rare proper nouns/brand codes
 * so no raw Latin text remains in Arabic food names.
 */
function transliterateToArabic(word) {
  if (/^\d+$/.test(word)) return word;
  const lower = word.toLowerCase();
  const translatedPairs = applyPhoneticPairs({ lower });
  return mapTransliteratedCharacters({ value: translatedPairs }).trim();
}

function collectRuleAliases({ nameEn }) {
  const aliases = [];
  for (const rule of COLLOQUIAL_ALIAS_RULES) {
    if (!rule.match.test(nameEn)) continue;
    for (const alias of rule.aliases) aliases.push(alias);
  }
  return aliases;
}

function addCategoryAliases({ aliasSet, categoryId }) {
  const category = USDA_CATEGORIES[categoryId];
  if (!category) return;
  aliasSet.add(category.ar);
  aliasSet.add(category.en);
}

export function generateFoodAliases(nameEn, nameAr, categoryId) {
  const aliasSet = new Set(collectRuleAliases({ nameEn }));
  addCategoryAliases({ aliasSet, categoryId });
  return [...aliasSet];
}

function isSpecificIconType(iconType) {
  if (!iconType) return false;
  return !GENERIC_PORTION_ICONS.has(iconType);
}

export function resolvePortionIconType(measureUnitId, modifier, portionDescription) {
  const unitInfo = USDA_MEASURE_UNITS[measureUnitId];
  if (isSpecificIconType(unitInfo?.iconType)) {
    return unitInfo.iconType;
  }
  const text = `${modifier || ""} ${portionDescription || ""}`.toLowerCase();
  const match = PORTION_ICON_RULES.find(({ pattern }) => pattern.test(text));
  return match?.iconType ?? unitInfo?.iconType ?? "serving";
}

function isPortionContextObject(value) {
  return value !== null && typeof value === "object";
}

function resolvePortionContext(contextOrAmount, legacyArguments) {
  if (isPortionContextObject(contextOrAmount)) return contextOrAmount;
  return {
    amount: contextOrAmount,
    measureUnitId: legacyArguments[0],
    portionDescription: legacyArguments[1],
    modifier: legacyArguments[2],
    gramWeight: legacyArguments[3],
  };
}

function formatPortionQuantity(amount) {
  if (amount === 1) return "1";
  return amount ? String(amount) : "";
}

function resolvePortionDetailRaw({ description, modifier, unitEn }) {
  return String([description, modifier, unitEn, "serving"].find(Boolean)).trim();
}

function shouldTranslateDetail({ rawDetail, unitEn }) {
  if (!rawDetail) return false;
  return rawDetail !== unitEn;
}

function formatPortionLabel({ qty, detail, weight, gramSuffix }) {
  const base = [qty, detail].filter(Boolean).join(" ");
  if (!weight) return base;
  return `${base} (${weight} ${gramSuffix})`;
}

export function translatePortionLabel(
  contextOrAmount,
  ...legacyArguments
) {
  const context = resolvePortionContext(contextOrAmount, legacyArguments);
  const {
    amount,
    measureUnitId: unitId,
    portionDescription: description,
    modifier: portionModifier,
    gramWeight: weight,
  } = context;
  const unitInfo = USDA_MEASURE_UNITS[unitId];
  const qty = formatPortionQuantity(amount);
  const rawEnDetail = resolvePortionDetailRaw({
    description,
    modifier: portionModifier,
    unitEn: unitInfo?.en,
  });
  const unitAr = unitInfo?.ar || "حصة";
  const detailAr = shouldTranslateDetail({
    rawDetail: rawEnDetail,
    unitEn: unitInfo?.en,
  })
    ? translateClauseToArabic(rawEnDetail)
    : unitAr;
  const enLabel = formatPortionLabel({
    qty,
    detail: rawEnDetail,
    weight,
    gramSuffix: "g",
  });
  const arLabel = formatPortionLabel({
    qty,
    detail: detailAr,
    weight,
    gramSuffix: "غ",
  });
  return { enLabel, arLabel };
}
