const UNIT_ALIASES = new Map([
  ["ug", "µg"],
  ["mcg", "µg"],
  ["µg", "µg"],
  ["μg", "µg"],
  ["mg", "mg"],
  ["g", "g"],
  ["kcal", "kcal"],
  ["kj", "kJ"],
  ["iu", "IU"],
  ["sp gr", "sp gr"],
]);

const UNIT_CONVERSIONS = new Map([
  ["mg->µg", 1000],
  ["µg->mg", 1 / 1000],
  ["g->mg", 1000],
  ["mg->g", 1 / 1000],
  ["g->µg", 1_000_000],
  ["µg->g", 1 / 1_000_000],
  ["kJ->kcal", 1 / 4.184],
  ["kcal->kJ", 4.184],
]);

const ES_SINGULAR_ENDINGS = ["shes", "ches", "sses", "xes", "toes"];

export function roundNum(val, decimals = 2) {
  if (!Number.isFinite(val) || val <= 0) return 0;
  const factor = 10 ** decimals;
  const rounded = Math.round(val * factor) / factor;
  if (rounded > 0) return rounded;
  const sig = Number(val.toPrecision(2));
  return sig > 0 ? sig : 0;
}

export function singularize(word) {
  if (word.endsWith("ies") && word.length > 4) {
    return `${word.slice(0, -3)}y`;
  }
  if (
    word.endsWith("es") &&
    word.length > 3 &&
    ES_SINGULAR_ENDINGS.some((ending) => word.endsWith(ending))
  ) {
    return word.slice(0, -2);
  }
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 3) {
    return word.slice(0, -1);
  }
  return word;
}

/**
 * Strict canonical normalization:
 * lowercases, trims, cleans punctuation/whitespace, and applies singular/plural normalization
 * while keeping composite/prepared dishes distinct from plain raw or single-prep foods.
 */
export function normalizeCanonicalName(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^\w\s%]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map(singularize)
    .join(" ");
}

export function normalizeUnit(unitName) {
  const raw = String(unitName || "").trim();
  return UNIT_ALIASES.get(raw.toLowerCase()) ?? raw;
}

export function convertAmountToTargetUnit(amount, fromUnit, toUnit) {
  if (!Number.isFinite(amount) || amount <= 0) return 0;
  const src = normalizeUnit(fromUnit);
  const dst = normalizeUnit(toUnit);
  if (!dst || src === dst) return amount;
  const factor = UNIT_CONVERSIONS.get(`${src}->${dst}`);
  return factor !== undefined ? amount * factor : amount;
}

export function normalizePortionLabelForDedup(enLabel) {
  return String(enLabel || "")
    .replace(/\(\s*\d+(?:\.\d+)?\s*g\s*\)\s*$/i, "")
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
