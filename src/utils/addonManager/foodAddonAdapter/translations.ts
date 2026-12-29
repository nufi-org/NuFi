import type { UnknownRecord } from "./types";
import { isRecord, normalizeText, pickString } from "./primitives";

export interface TranslationNodeParams {
  translations: unknown;
  language: string;
  translationKey?: string;
  itemId?: string;
  itemName?: string;
}

const ARABIC_LANGUAGE_KEYS = ["ar", "ar-SA", "ar_SA", "ar-sa"];
const ENGLISH_LANGUAGE_KEYS = ["en", "en-US", "en_US", "en-us"];

const languageDictionaryKeys = (language: string): string[] =>
  language === "ar" ? ARABIC_LANGUAGE_KEYS : ENGLISH_LANGUAGE_KEYS;

const resolveLanguageDictionary = (
  translations: UnknownRecord,
  language: string,
): UnknownRecord | undefined => {
  const preferred = languageDictionaryKeys(language)
    .map((key) => translations[key])
    .find((value) => isRecord(value));
  if (preferred) return preferred;
  const fallback =
    translations[language] ?? translations.en ?? translations.ar;
  if (!isRecord(fallback)) return undefined;
  return fallback;
};

const getNestedPath = (root: unknown, path: string): unknown => {
  let current: unknown = root;
  for (const part of path.split(".")) {
    if (!isRecord(current)) return undefined;
    current = current[part];
  }
  return current;
};

const buildTranslationKeyCandidates = (translationKey: string): string[] => [
  translationKey,
  translationKey.replace(/^\$\{?addonId\}?\.?/, ""),
  translationKey.replace(/^@/, ""),
];

const findTranslationByPath = (
  translations: UnknownRecord,
  languageDict: UnknownRecord,
  candidate: string,
): unknown => {
  const direct = getNestedPath(languageDict, candidate);
  if (direct !== undefined) return direct;
  for (const dict of Object.values(translations)) {
    if (!isRecord(dict)) continue;
    const alt = getNestedPath(dict, candidate);
    if (alt !== undefined) return alt;
  }
  return undefined;
};

const findTranslationByKey = (
  translations: UnknownRecord,
  languageDict: UnknownRecord,
  translationKey: string,
): unknown => {
  for (const candidate of buildTranslationKeyCandidates(translationKey)) {
    const found = findTranslationByPath(
      translations,
      languageDict,
      candidate,
    );
    if (found !== undefined) return found;
  }
  return undefined;
};

const collectTargetKeys = (
  itemId: string | undefined,
  itemName: string | undefined,
): string[] =>
  [itemId, itemName]
    .map((value) => normalizeText(value).toLowerCase())
    .filter(Boolean);

interface NodeMatchResult {
  found: boolean;
  value?: unknown;
}

const findMatchingChild = (
  current: UnknownRecord,
  targetKeys: readonly string[],
  queue: [unknown, number][],
  depth: number,
): NodeMatchResult => {
  for (const [key, value] of Object.entries(current)) {
    if (targetKeys.includes(key.toLowerCase())) return { found: true, value };
    if (isRecord(value)) queue.push([value, depth + 1]);
  }
  return { found: false };
};

const isTraversableNode = (params: {
  node: unknown;
  depth: number;
  seen: WeakSet<object>;
}): boolean => {
  if (params.depth > 6) return false;
  if (!isRecord(params.node)) return false;
  return !params.seen.has(params.node);
};

const findNodeByTargetKeys = (
  languageDict: UnknownRecord,
  targetKeys: readonly string[],
): unknown => {
  const queue: [unknown, number][] = [[languageDict, 0]];
  const seen = new WeakSet<object>();
  while (queue.length > 0) {
    const [current, depth] = queue.shift()!;
    if (!isTraversableNode({ node: current, depth, seen })) continue;
    const node = current as UnknownRecord;
    seen.add(node);
    const result = findMatchingChild(node, targetKeys, queue, depth);
    if (result.found) return result.value;
  }
  return undefined;
};

export const resolveTranslationNode = (
  params: TranslationNodeParams,
): unknown => {
  if (!isRecord(params.translations)) return undefined;
  const languageDict = resolveLanguageDictionary(
    params.translations,
    params.language,
  );
  if (!languageDict) return undefined;

  if (params.translationKey) {
    const found = findTranslationByKey(
      params.translations,
      languageDict,
      params.translationKey,
    );
    if (found !== undefined) return found;
  }

  const targetKeys = collectTargetKeys(params.itemId, params.itemName);
  if (targetKeys.length === 0) return undefined;
  return findNodeByTargetKeys(languageDict, targetKeys);
};

const LOCALIZED_LANGUAGE_KEYS: Record<"en" | "ar", readonly string[]> = {
  ar: ["ar", "ar-SA", "ar_SA", "ar-sa", "en"],
  en: ["en", "en-US", "en_US", "en-us", "ar"],
};

const resolveLocalizedCandidate = (nested: unknown): string | undefined => {
  if (typeof nested === "string") {
    const trimmed = nested.trim();
    return trimmed || undefined;
  }
  if (!isRecord(nested)) return undefined;
  return pickString(
    nested.name,
    nested.title,
    nested.label,
    nested.value,
    nested.text,
  );
};

export const readLocalizedField = (
  value: unknown,
  language: "en" | "ar",
): string | undefined => {
  if (typeof value === "string") return value.trim() || undefined;
  if (!isRecord(value)) return undefined;
  for (const key of LOCALIZED_LANGUAGE_KEYS[language]) {
    const resolved = resolveLocalizedCandidate(value[key]);
    if (resolved) return resolved;
  }
  return pickString(
    value.name,
    value.title,
    value.label,
    value.text,
    value.description,
  );
};

const isNameLikeField = (fieldCandidates: readonly string[]): boolean => {
  if (fieldCandidates.includes("name")) return true;
  return fieldCandidates.includes("title");
};

const findFirstTranslatedField = (
  node: UnknownRecord,
  fieldCandidates: readonly string[],
  language: "en" | "ar",
): string | undefined => {
  for (const field of fieldCandidates) {
    if (!(field in node)) continue;
    const resolved = readLocalizedField(node[field], language);
    if (resolved) return resolved;
  }
  return undefined;
};

export const extractTranslationText = (
  node: unknown,
  fieldCandidates: string[],
  language: "en" | "ar",
): string | undefined => {
  if (typeof node === "string") {
    if (!isNameLikeField(fieldCandidates)) return undefined;
    return node.trim() || undefined;
  }
  if (!isRecord(node)) return undefined;
  return findFirstTranslatedField(node, fieldCandidates, language);
};

export const extractNames = (
  record: UnknownRecord,
  translationNodeEn: unknown,
  translationNodeAr: unknown,
): {
  nameEn?: string;
  nameAr?: string;
  name: string;
} => {
  const directNameRaw = record.name;
  const nameEn = pickString(
    readLocalizedField(record.name_en, "en"),
    record.name_en,
    readLocalizedField(directNameRaw, "en"),
    extractTranslationText(
      translationNodeEn,
      ["name", "title", "foodName", "label"],
      "en",
    ),
    readLocalizedField(record.foodName, "en"),
    readLocalizedField(record.title, "en"),
    typeof directNameRaw === "string" ? directNameRaw : undefined,
    extractTranslationText(translationNodeEn, ["description"], "en"),
  );
  const nameAr = pickString(
    readLocalizedField(record.name_ar, "ar"),
    record.name_ar,
    readLocalizedField(directNameRaw, "ar"),
    extractTranslationText(
      translationNodeAr,
      ["name", "title", "foodName", "label"],
      "ar",
    ),
    readLocalizedField(record.foodName, "ar"),
    readLocalizedField(record.title, "ar"),
    typeof directNameRaw === "string" ? directNameRaw : undefined,
    nameEn,
  );
  const resolvedEn = nameEn ?? nameAr;
  const resolvedAr = nameAr ?? resolvedEn;
  if (!resolvedEn || !resolvedAr) {
    return { nameEn, nameAr, name: "" };
  }
  return { nameEn: resolvedEn, nameAr: resolvedAr, name: resolvedEn };
};

export const extractFoodNameFromTranslationKey = (
  translationKey: string | undefined,
  id: string | undefined,
): string => {
  const source = translationKey || id || "";
  const segment = source.split(".").filter(Boolean).pop() ?? "";
  return segment
    .replace(/[_\-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim();
};
